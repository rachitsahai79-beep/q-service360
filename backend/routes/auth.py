from flask import Blueprint, request, jsonify, session
import bcrypt
from database.db import query, execute, now, audit
from middleware.auth import require_login, require_role
from permissions import permissions_for_role

bp = Blueprint('auth', __name__, url_prefix='/api/auth')


def _hash(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def _check(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode(), hashed.encode())


@bp.post('/login')
def login():
    data = request.get_json(force=True)
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''
    if not username or not password:
        return jsonify(error='Username and password required'), 400

    rows = query(
        'SELECT * FROM users WHERE (username=? OR email=?) AND status="Active"',
        (username, username)
    )
    if not rows:
        audit(username, 'LOGIN_FAILED', 'auth', record_id=username, ip_address=request.remote_addr)
        return jsonify(error='Invalid credentials'), 401
    user = rows[0]
    if not _check(password, user['password_hash']):
        audit(username, 'LOGIN_FAILED', 'auth', record_id=username, ip_address=request.remote_addr)
        return jsonify(error='Invalid credentials'), 401

    session['user_id'] = user['id']
    session['username'] = user['username']
    session['role'] = user['role']
    session['name'] = user['name']

    execute('UPDATE users SET last_login=? WHERE id=?', (now(), user['id']))
    audit(user['username'], 'LOGIN', 'auth', record_id=user['id'], ip_address=request.remote_addr)
    return jsonify(
        id=user['id'], name=user['name'], username=user['username'],
        role=user['role'], email=user['email'],
        permissions=permissions_for_role(user['role']),
    )


@bp.post('/logout')
@require_login
def logout():
    audit(session.get('username'), 'LOGOUT', 'auth',
          record_id=session.get('user_id'), ip_address=request.remote_addr)
    session.clear()
    return jsonify(ok=True)


@bp.get('/me')
@require_login
def me():
    rows = query('SELECT id,name,username,email,role,department FROM users WHERE id=?',
                 (session['user_id'],))
    if not rows:
        return jsonify(error='User not found'), 404
    data = dict(rows[0])
    data['permissions'] = permissions_for_role(data.get('role', ''))
    return jsonify(data)


@bp.post('/seed-admin')
def seed_admin():
    """One-time bootstrap: creates the admin user only if no admin exists."""
    existing = query('SELECT id FROM users WHERE role="Admin"')
    if existing:
        return jsonify(error='Admin already exists'), 409
    execute(
        '''INSERT INTO users(name,username,email,password_hash,role,status)
           VALUES(?,?,?,?,?,?)''',
        ('Administrator', 'admin', 'admin@qservice360.local',
         _hash('Admin@1234'), 'Admin', 'Active')
    )
    audit('system', 'SEED_ADMIN', 'users', record_id='admin', ip_address=request.remote_addr)
    return jsonify(ok=True, message='Admin created. Username: admin  Password: Admin@1234')


@bp.post('/reset-admin')
@require_role('Admin')
def reset_admin():
    """Reset the admin password back to Admin@1234. Admin-only."""
    rows = query('SELECT id FROM users WHERE username="admin"')
    if not rows:
        return jsonify(error='No admin user — call /seed-admin first'), 404
    execute('UPDATE users SET password_hash=?, status="Active" WHERE username="admin"',
            (_hash('Admin@1234'),))
    audit(session.get('username'), 'RESET_ADMIN_PASSWORD', 'users',
          record_id='admin', ip_address=request.remote_addr)
    return jsonify(ok=True, message='Admin password reset to Admin@1234')
