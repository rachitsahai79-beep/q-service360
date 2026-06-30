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


def _login_admin(client):
    client.post('/api/auth/seed-admin')
    return client.post('/api/auth/login', json={'username': 'admin', 'password': 'Admin@1234'})


def _make_viewer(client):
    """As admin, create an active Viewer user; returns its credentials."""
    client.post('/api/admin/users', json={
        'username': 'viewer1', 'name': 'View Er', 'email': 'v@x.com',
        'password': 'Viewer@123', 'role': 'Viewer', 'status': 'Active'})
    return ('viewer1', 'Viewer@123')


# ── access control ──────────────────────────────────────────────────────────
def test_admin_route_allows_admin(client):
    _login_admin(client)
    r = client.get('/api/admin/users')
    assert r.status_code == 200


def test_admin_route_forbidden_for_viewer(client):
    _login_admin(client)
    u, p = _make_viewer(client)
    client.post('/api/auth/logout')
    client.post('/api/auth/login', json={'username': u, 'password': p})
    r = client.get('/api/admin/users')
    assert r.status_code == 403


def test_admin_route_requires_login(client):
    r = client.get('/api/admin/users')
    assert r.status_code == 401


# ── removed / guarded auth endpoints ─────────────────────────────────────────
def test_debug_endpoint_removed(client):
    r = client.get('/api/auth/debug')
    assert r.status_code == 404


def test_reset_admin_requires_login(client):
    r = client.post('/api/auth/reset-admin')
    assert r.status_code == 401


def test_reset_admin_forbidden_for_viewer(client):
    _login_admin(client)
    u, p = _make_viewer(client)
    client.post('/api/auth/logout')
    client.post('/api/auth/login', json={'username': u, 'password': p})
    r = client.post('/api/auth/reset-admin')
    assert r.status_code == 403


# ── health ───────────────────────────────────────────────────────────────────
def test_health_ok(client):
    r = client.get('/api/health')
    assert r.status_code == 200
    assert r.get_json()['status'] == 'ok'


# ── audit logging ─────────────────────────────────────────────────────────────
def test_login_is_audited(client):
    _login_admin(client)
    r = client.get('/api/admin/audit-logs')
    assert r.status_code == 200
    actions = {row['action'] for row in r.get_json()}
    assert 'LOGIN' in actions


def test_charger_upsert_is_audited(client):
    _login_admin(client)
    client.post('/api/cmc/chargers', json={'ocpp_id': 'AUD001', 'customer_name': 'Co'})
    r = client.get('/api/admin/audit-logs?entity=charger_master')
    assert any(row['record_id'] == 'AUD001' for row in r.get_json())


# ── pagination ────────────────────────────────────────────────────────────────
def test_chargers_pagination_envelope(client):
    _login_admin(client)
    for i in range(5):
        client.post('/api/cmc/chargers', json={'ocpp_id': f'PG{i:03d}', 'customer_name': 'Co'})
    r = client.get('/api/cmc/chargers?page=1&page_size=2')
    body = r.get_json()
    assert body['total'] == 5
    assert body['page'] == 1
    assert body['page_size'] == 2
    assert body['pages'] == 3
    assert len(body['data']) == 2


def test_chargers_no_page_returns_array(client):
    _login_admin(client)
    client.post('/api/cmc/chargers', json={'ocpp_id': 'ARR001', 'customer_name': 'Co'})
    r = client.get('/api/cmc/chargers')
    assert isinstance(r.get_json(), list)


def test_chargers_bad_page_is_400(client):
    _login_admin(client)
    r = client.get('/api/cmc/chargers?page=abc')
    assert r.status_code == 400
