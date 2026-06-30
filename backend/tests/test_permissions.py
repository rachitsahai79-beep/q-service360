import pytest, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@pytest.fixture
def client(tmp_path, monkeypatch):
    import config
    monkeypatch.setattr(config, 'DB_PATH', tmp_path / 'test.db')
    import importlib
    import database.db as db
    importlib.reload(db)
    db.init_db()
    import app as app_module
    importlib.reload(app_module)
    application = app_module.create_app()
    application.config['TESTING'] = True
    application.config['SECRET_KEY'] = 'test-secret'
    with application.test_client() as c:
        yield c


def _login_admin(c):
    c.post('/api/auth/seed-admin')
    c.post('/api/auth/login', json={'username': 'admin', 'password': 'Admin@1234'})


def _make_role_user(c, role, perms, username='limuser', password='Lim@12345'):
    """As admin: create role, set its permissions, create an active user on it."""
    c.post('/api/admin/roles', json={'role_name': role, 'description': 'test'})
    c.post(f'/api/admin/roles/{role}/permissions', json=perms)
    c.post('/api/admin/users', json={
        'username': username, 'name': 'Lim', 'email': f'{username}@x.com',
        'password': password, 'role': role, 'status': 'Active'})
    return username, password


# ── catalog + /me ─────────────────────────────────────────────────────────────
def test_catalog_endpoint(client):
    _login_admin(client)
    cat = client.get('/api/admin/permissions/catalog').get_json()
    assert {m['key'] for m in cat['modules']} >= {'tickets', 'cmc', 'admin'}
    assert cat['actions'] == ['view', 'create', 'edit', 'delete', 'export']


def test_me_includes_permissions(client):
    _login_admin(client)
    me = client.get('/api/auth/me').get_json()
    assert 'permissions' in me
    assert me['permissions']['admin']['view'] is True  # admin = full


# ── enforcement ───────────────────────────────────────────────────────────────
def test_view_permission_allows_get(client):
    _login_admin(client)
    u, p = _make_role_user(client, 'TicketViewer', [{'module': 'tickets', 'can_view': 1}])
    client.post('/api/auth/logout')
    client.post('/api/auth/login', json={'username': u, 'password': p})
    assert client.get('/api/tickets').status_code == 200


def test_missing_module_is_forbidden(client):
    _login_admin(client)
    u, p = _make_role_user(client, 'TicketViewer', [{'module': 'tickets', 'can_view': 1}])
    client.post('/api/auth/logout')
    client.post('/api/auth/login', json={'username': u, 'password': p})
    # No CMC permission at all -> blocked
    assert client.get('/api/cmc/dashboard').status_code == 403


def test_write_without_create_is_forbidden(client):
    _login_admin(client)
    u, p = _make_role_user(client, 'TicketViewer', [{'module': 'tickets', 'can_view': 1}])
    client.post('/api/auth/logout')
    client.post('/api/auth/login', json={'username': u, 'password': p})
    r = client.post('/api/tickets', json={'title': 'X', 'description': 'Y'})
    assert r.status_code == 403


def test_write_with_create_is_allowed(client):
    _login_admin(client)
    u, p = _make_role_user(client, 'TicketAuthor',
                           [{'module': 'tickets', 'can_view': 1, 'can_create': 1}])
    client.post('/api/auth/logout')
    client.post('/api/auth/login', json={'username': u, 'password': p})
    r = client.post('/api/tickets', json={'title': 'X', 'description': 'Y'})
    assert r.status_code == 200
    assert r.get_json().get('ticket_no')


def test_permission_change_takes_effect_without_relogin(client):
    _login_admin(client)
    u, p = _make_role_user(client, 'GrowRole', [{'module': 'tickets', 'can_view': 1}])
    client.post('/api/auth/login', json={'username': u, 'password': p})  # switch to user
    assert client.post('/api/tickets', json={'title': 'X', 'description': 'Y'}).status_code == 403
    # Admin grants create...
    client.post('/api/auth/logout')
    _login_admin(client)
    client.post('/api/admin/roles/GrowRole/permissions',
                json=[{'module': 'tickets', 'can_view': 1, 'can_create': 1}])
    client.post('/api/auth/logout')
    client.post('/api/auth/login', json={'username': u, 'password': p})
    assert client.post('/api/tickets', json={'title': 'X2', 'description': 'Y2'}).status_code == 200


def test_admin_bypasses_everything(client):
    _login_admin(client)
    assert client.get('/api/cmc/dashboard').status_code == 200
    assert client.get('/api/tickets').status_code == 200


def test_matrix_reflects_saved_permissions(client):
    _login_admin(client)
    _make_role_user(client, 'MatrixRole',
                    [{'module': 'cmc', 'can_view': 1, 'can_export': 1}])
    grid = client.get('/api/admin/roles/MatrixRole/matrix').get_json()
    assert grid['cmc']['view'] is True
    assert grid['cmc']['export'] is True
    assert grid['cmc']['delete'] is False
    assert grid['tickets']['view'] is False
