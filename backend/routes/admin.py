from flask import Blueprint, request, jsonify, session, Response
from middleware.auth import require_role
from database.db import query, execute, now, audit, DB_PATH, migrate_db
from permissions import MODULES, ACTIONS, permissions_for_role
import bcrypt, io, zipfile, datetime
from config import DATA_DIR, UPLOADS_DIR, BACKUPS_DIR

bp = Blueprint('admin', __name__, url_prefix='/api/admin')


def _actor():
    return session.get('username', 'system')


@bp.get('/users')
@require_role('Admin')
def list_users():
    return jsonify(query('SELECT id,name,username,email,role,department,designation,status,last_login,created_at FROM users ORDER BY name'))


@bp.post('/users')
@require_role('Admin')
def create_or_update_user():
    data     = request.get_json(force=True)
    username = (data.get('username') or '').strip()
    if not username:
        return jsonify(error='username required'), 400
    existing = query('SELECT id,role FROM users WHERE username=?', (username,))
    password = (data.get('password') or '').strip()
    if existing:
        if existing[0]['role'] == 'Admin' and data.get('status') == 'Inactive':
            return jsonify(error='Cannot deactivate the Admin user'), 400
        updates = {}
        for f in ['name','email','role','department','designation','reporting_manager','status']:
            if f in data and data[f] is not None:
                updates[f] = data[f]
        if password:
            updates['password_hash'] = bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()
        if updates:
            set_clause = ','.join(f'{k}=?' for k in updates)
            execute(f'UPDATE users SET {set_clause}, updated_at=? WHERE username=?', list(updates.values()) + [now(), username])
        audit(_actor(), 'UPDATE', 'users', record_id=username,
              new_value={k: ('***' if k == 'password_hash' else v) for k, v in updates.items()},
              ip_address=request.remote_addr)
        return jsonify(query('SELECT id,name,username,email,role,status FROM users WHERE username=?', (username,))[0])
    else:
        if not password:
            return jsonify(error='password required for new user'), 400
        if not data.get('email'):
            return jsonify(error='email required'), 400
        ph = bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()
        execute(
            'INSERT INTO users(name,username,email,password_hash,role,department,designation,status) VALUES(?,?,?,?,?,?,?,?)',
            (data.get('name',''), username, data['email'], ph,
             data.get('role','Viewer'), data.get('department',''), data.get('designation',''), data.get('status','Active'))
        )
        audit(_actor(), 'CREATE', 'users', record_id=username,
              new_value={'role': data.get('role', 'Viewer'), 'email': data['email']},
              ip_address=request.remote_addr)
        return jsonify(query('SELECT id,name,username,email,role,status FROM users WHERE username=?', (username,))[0])


@bp.post('/users/<username>/deactivate')
@require_role('Admin')
def deactivate_user(username):
    rows = query('SELECT role FROM users WHERE username=?', (username,))
    if not rows: return jsonify(error='User not found'), 404
    if rows[0]['role'] == 'Admin': return jsonify(error='Cannot deactivate Admin user'), 400
    execute('UPDATE users SET status=?,updated_at=? WHERE username=?', ('Inactive', now(), username))
    audit(_actor(), 'DEACTIVATE', 'users', record_id=username, ip_address=request.remote_addr)
    return jsonify(ok=True)


@bp.get('/roles')
@require_role('Admin')
def list_roles():
    return jsonify(query('SELECT * FROM roles ORDER BY role_name'))


@bp.post('/roles')
@require_role('Admin')
def create_or_update_role():
    data = request.get_json(force=True)
    role_name = (data.get('role_name') or '').strip()
    if not role_name: return jsonify(error='role_name required'), 400
    existing = query('SELECT id,is_protected FROM roles WHERE role_name=?', (role_name,))
    if existing:
        if existing[0]['is_protected']: return jsonify(error='Protected role cannot be modified'), 400
        execute('UPDATE roles SET description=?,status=?,updated_at=? WHERE role_name=?',
                (data.get('description',''), data.get('status','Active'), now(), role_name))
        audit(_actor(), 'UPDATE', 'roles', record_id=role_name, ip_address=request.remote_addr)
    else:
        execute('INSERT INTO roles(role_name,description,status) VALUES(?,?,?)',
                (role_name, data.get('description',''), data.get('status','Active')))
        audit(_actor(), 'CREATE', 'roles', record_id=role_name, ip_address=request.remote_addr)
    return jsonify(query('SELECT * FROM roles WHERE role_name=?', (role_name,))[0])


@bp.get('/permissions/catalog')
@require_role('Admin')
def permissions_catalog():
    """Module + action catalog for building the permission matrix UI."""
    return jsonify(modules=MODULES, actions=ACTIONS)


@bp.get('/roles/<role_name>/matrix')
@require_role('Admin')
def role_matrix(role_name):
    """Full {module: {action: bool}} grid for a role (defaults filled in)."""
    return jsonify(permissions_for_role(role_name))


@bp.get('/roles/<role_name>/permissions')
@require_role('Admin')
def role_permissions(role_name):
    return jsonify(query('SELECT * FROM role_permissions WHERE role_name=?', (role_name,)))


@bp.post('/roles/<role_name>/permissions')
@require_role('Admin')
def set_role_permissions(role_name):
    perms = request.get_json(force=True)
    if not isinstance(perms, list): return jsonify(error='Expected list'), 400
    for p in perms:
        execute(
            '''INSERT INTO role_permissions(role_name,module,can_view,can_create,can_edit,can_delete,can_approve,can_export)
               VALUES(?,?,?,?,?,?,?,?)
               ON CONFLICT(role_name,module) DO UPDATE SET
               can_view=excluded.can_view,can_create=excluded.can_create,
               can_edit=excluded.can_edit,can_delete=excluded.can_delete,
               can_approve=excluded.can_approve,can_export=excluded.can_export''',
            (role_name, p.get('module',''),
             int(p.get('can_view',0)), int(p.get('can_create',0)),
             int(p.get('can_edit',0)), int(p.get('can_delete',0)),
             int(p.get('can_approve',0)), int(p.get('can_export',0)))
        )
    audit(_actor(), 'SET_PERMISSIONS', 'role_permissions', record_id=role_name,
          new_value={'modules': len(perms)}, ip_address=request.remote_addr)
    return jsonify(ok=True, count=len(perms))


@bp.get('/audit-logs')
@require_role('Admin')
def audit_logs():
    try:
        limit  = max(1, min(int(request.args.get('limit', 200)), 1000))
        offset = max(0, int(request.args.get('offset', 0)))
    except (TypeError, ValueError):
        return jsonify(error='limit and offset must be integers'), 400
    entity = request.args.get('entity')
    actor  = request.args.get('actor')
    where, params = ['1=1'], []
    if entity: where.append('entity=?'); params.append(entity)
    if actor:  where.append('actor LIKE ?'); params.append(f'%{actor}%')
    return jsonify(query(
        f'SELECT * FROM audit_logs WHERE {" AND ".join(where)} ORDER BY created_at DESC LIMIT ? OFFSET ?',
        params + [limit, offset]
    ))


@bp.get('/backup')
@require_role('Admin')
def backup():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zf:
        if DB_PATH.exists():
            zf.write(DB_PATH, 'data/qservice360.db')
        for f in UPLOADS_DIR.rglob('*'):
            if f.is_file():
                zf.write(f, f'uploads/{f.relative_to(UPLOADS_DIR)}')
    buf.seek(0)
    audit(_actor(), 'BACKUP', 'database', ip_address=request.remote_addr)
    fname = f'qservice360_backup_{datetime.date.today().isoformat()}.zip'
    return Response(buf.getvalue(), mimetype='application/zip',
                    headers={'Content-Disposition': f'attachment; filename={fname}'})


@bp.post('/restore')
@require_role('Admin')
def restore():
    if 'file' not in request.files: return jsonify(error='No file uploaded'), 400
    f = request.files['file']
    if not f.filename.lower().endswith('.zip'): return jsonify(error='Only ZIP files accepted'), 400
    content = f.read()
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as zf:
            if 'data/qservice360.db' not in zf.namelist():
                return jsonify(error='Invalid backup: missing data/qservice360.db'), 400
            if DB_PATH.exists():
                import shutil
                pre = BACKUPS_DIR / f'pre_restore_{datetime.datetime.now().strftime("%Y%m%d_%H%M%S")}.db'
                shutil.copy2(DB_PATH, pre)
            zf.extract('data/qservice360.db', str(DATA_DIR.parent))
    except zipfile.BadZipFile:
        return jsonify(error='Corrupt ZIP file'), 400
    try: migrate_db()
    except Exception: pass
    audit(_actor(), 'RESTORE', 'database', new_value={'file': f.filename}, ip_address=request.remote_addr)
    return jsonify(ok=True, message='Database restored successfully. Please restart the server.')


@bp.get('/config')
@require_role('Admin')
def get_config():
    """Return all admin configuration settings."""
    return jsonify(query('SELECT * FROM admin_config ORDER BY config_key'))


@bp.get('/config/<config_key>')
@require_role('Admin')
def get_single_config(config_key):
    """Return a single admin configuration setting."""
    rows = query('SELECT * FROM admin_config WHERE config_key=?', (config_key,))
    if not rows:
        return jsonify(error='Config key not found'), 404
    return jsonify(rows[0])


@bp.put('/config/<config_key>')
@require_role('Admin')
def update_config(config_key):
    """Update a single admin configuration value."""
    data = request.get_json(force=True)
    if 'config_value' not in data:
        return jsonify(error='config_value required'), 400
    rows = query('SELECT id FROM admin_config WHERE config_key=?', (config_key,))
    if not rows:
        return jsonify(error='Unknown config key'), 404
    execute('UPDATE admin_config SET config_value=?, updated_by=?, updated_at=? WHERE config_key=?',
            (str(data['config_value']), _actor(), now(), config_key))
    audit(_actor(), 'UPDATE', 'admin_config', record_id=config_key,
          new_value={'value': data['config_value']}, ip_address=request.remote_addr)
    return jsonify(query('SELECT * FROM admin_config WHERE config_key=?', (config_key,))[0])
