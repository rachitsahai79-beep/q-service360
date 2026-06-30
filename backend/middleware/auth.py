from functools import wraps
from flask import session, jsonify
from database.db import query


def require_login(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify(error='Unauthorised'), 401
        return f(*args, **kwargs)
    return decorated


def require_role(*roles):
    """Allow the listed roles. Admin is always allowed (super-user)."""
    def decorator(f):
        @wraps(f)
        def decorated(*args, **kwargs):
            if 'user_id' not in session:
                return jsonify(error='Unauthorised'), 401
            role = session.get('role', '')
            if role != 'Admin' and role not in roles:
                return jsonify(error='Forbidden'), 403
            return f(*args, **kwargs)
        return decorated
    return decorator


def current_user():
    uid = session.get('user_id')
    if not uid:
        return None
    rows = query('SELECT * FROM users WHERE id=?', (uid,))
    return rows[0] if rows else None
