"""Role-based module permissions: catalog, lookup, enforcement and defaults.

The permission model is a matrix of MODULE x ACTION stored in role_permissions
(one row per role+module). Enforcement is centralised in `enforce_permissions`,
registered as a Flask before_request hook, so individual routes don't need
per-endpoint decorators. The Admin role always bypasses all checks.
"""
from flask import session, request, jsonify
from database.db import query, execute

# Ordered module catalog. `key` doubles as the API-prefix module and the
# top-level NAV id the frontend uses to show/hide modules.
MODULES = [
    {'key': 'dashboard',  'label': 'Dashboard'},
    {'key': 'tickets',    'label': 'Tickets'},
    {'key': 'cmc',        'label': 'CMC / CMS'},
    {'key': 'q2c',        'label': 'Quotation-to-Cash'},
    {'key': 'projects',   'label': 'Project Portfolio'},
    {'key': 'gismap',     'label': 'GIS Map'},
    {'key': 'monitoring', 'label': 'Monitoring'},
    {'key': 'upload',     'label': 'Upload Center'},
    {'key': 'email',      'label': 'Email Notifications'},
    {'key': 'admin',      'label': 'Admin'},
]
MODULE_KEYS = [m['key'] for m in MODULES]
ACTIONS = ['view', 'create', 'edit', 'delete', 'export']

# Map an API URL path to a module key.
_PREFIX_MODULE = [
    ('/api/tickets',    'tickets'),
    ('/api/cmc',        'cmc'),
    ('/api/q2c',        'q2c'),
    ('/api/contacts',   'cmc'),
    ('/api/projects',   'projects'),
    ('/api/map',        'gismap'),
    ('/api/monitoring', 'monitoring'),
    ('/api/email',      'email'),
    ('/api/admin',      'admin'),
]
# /api paths that never require a permission check (handled elsewhere / public).
_EXEMPT_PREFIXES = ('/api/auth', '/api/health', '/api/public', '/api/integration/chargers/webhook')


def module_for_path(path):
    for prefix, mod in _PREFIX_MODULE:
        if path == prefix or path.startswith(prefix + '/'):
            return mod
    return None


def action_for_method(method):
    if method in ('GET', 'HEAD', 'OPTIONS'):
        return 'view'
    if method == 'DELETE':
        return 'delete'
    return 'write'  # POST/PUT/PATCH — satisfied by create OR edit


def permissions_for_role(role):
    """Return {module: {action: bool}} for a role. Admin gets everything."""
    grid = {m: {a: False for a in ACTIONS} for m in MODULE_KEYS}
    if role == 'Admin':
        return {m: {a: True for a in ACTIONS} for m in MODULE_KEYS}
    for r in query('SELECT * FROM role_permissions WHERE role_name=?', (role,)):
        m = r['module']
        if m in grid:
            grid[m] = {
                'view':   bool(r['can_view']),
                'create': bool(r['can_create']),
                'edit':   bool(r['can_edit']),
                'delete': bool(r['can_delete']),
                'export': bool(r['can_export']),
            }
    return grid


def _allowed(grid, module, action):
    perms = grid.get(module, {})
    if action == 'write':
        return perms.get('create', False) or perms.get('edit', False)
    return perms.get(action, False)


def enforce_permissions():
    """before_request hook: gate /api/* by the session role's permissions."""
    path = request.path
    if not path.startswith('/api/'):
        return None
    for ex in _EXEMPT_PREFIXES:
        if path == ex or path.startswith(ex + '/'):
            return None
    if 'user_id' not in session:
        return jsonify(error='Unauthorised'), 401
    role = session.get('role', '')
    if role == 'Admin':
        return None  # super-user bypass
    module = module_for_path(path)
    if module is None:
        return None  # unmapped API — let the route's own guard handle it
    grid = permissions_for_role(role)
    if not _allowed(grid, module, action_for_method(request.method)):
        return jsonify(error='Forbidden — your role lacks permission for this action'), 403
    return None


# ── default permission profiles (used to backfill roles with no perms) ────────
def _p(view=0, create=0, edit=0, delete=0, export=0):
    return {'can_view': view, 'can_create': create, 'can_edit': edit,
            'can_delete': delete, 'can_export': export}

_OPERATIONAL = ['dashboard', 'tickets', 'cmc', 'q2c', 'projects', 'gismap', 'monitoring', 'upload', 'email']


def default_perms_for_role(role_name):
    """Default {module: perm-dict} for a role that has no explicit permissions."""
    grid, name = {}, (role_name or '').lower()
    if 'viewer' in name:
        for m in _OPERATIONAL:
            grid[m] = _p(view=1)
    elif 'cmc' in name:
        grid['cmc'] = _p(1, 1, 1, 0, 1)
        grid['tickets'] = _p(1, 1, 1, 0, 0)
        for m in ['dashboard', 'gismap', 'monitoring', 'email']:
            grid[m] = _p(view=1)
    elif 'pmo' in name or 'project' in name:
        grid['projects'] = _p(1, 1, 1, 0, 1)
        grid['tickets'] = _p(1, 1, 1, 0, 0)
        for m in ['dashboard', 'monitoring']:
            grid[m] = _p(view=1)
    elif 'workweave' in name:
        grid['projects'] = _p(1, 1, 1, 0, 0)
        grid['tickets'] = _p(1, 1, 1, 0, 0)
        grid['dashboard'] = _p(view=1)
    else:
        for m in _OPERATIONAL:
            grid[m] = _p(view=1)
    return grid


def seed_role_permissions():
    """Backfill default permission rows for existing roles that have none.

    Idempotent. Does NOT touch roles that already have any permission row, and
    never seeds Admin (which bypasses checks anyway). New roles created by an
    admin start with no permissions (deny-by-default) until configured.
    """
    try:
        roles = query('SELECT role_name FROM roles')
    except Exception:
        return
    for r in roles:
        rn = r['role_name']
        if rn == 'Admin':
            continue
        if query('SELECT COUNT(*) AS n FROM role_permissions WHERE role_name=?', (rn,))[0]['n']:
            continue
        for module, p in default_perms_for_role(rn).items():
            try:
                execute(
                    '''INSERT INTO role_permissions
                       (role_name,module,can_view,can_create,can_edit,can_delete,can_approve,can_export)
                       VALUES(?,?,?,?,?,?,0,?)''',
                    (rn, module, p['can_view'], p['can_create'], p['can_edit'],
                     p['can_delete'], p['can_export'])
                )
            except Exception:
                pass
