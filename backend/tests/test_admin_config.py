import pytest, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@pytest.fixture
def client(tmp_path, monkeypatch):
    import config
    monkeypatch.setattr(config, 'DB_PATH', tmp_path / 'test.db')
    import importlib, database.db as db
    importlib.reload(db); db.init_db()
    import app as app_module; importlib.reload(app_module)
    application = app_module.create_app()
    application.config['TESTING'] = True
    with application.test_client() as c:
        c.post('/api/auth/seed-admin')
        c.post('/api/auth/login', json={'username': 'admin', 'password': 'Admin@1234'})
        yield c


def test_get_config_has_defaults(client):
    rows = client.get('/api/admin/config').get_json()
    keys = {r['config_key'] for r in rows}
    assert 'auto_ticket_enabled' in keys
    assert 'followup_days_threshold' in keys


def test_update_config(client):
    r = client.put('/api/admin/config/followup_days_threshold', json={'config_value': '45'})
    assert r.status_code == 200
    assert r.get_json()['config_value'] == '45'


def test_update_unknown_key_404(client):
    assert client.put('/api/admin/config/nope', json={'config_value': '1'}).status_code == 404


def test_get_nonexistent_config(client):
    r = client.get('/api/admin/config/nonexistent_key_12345')
    assert r.status_code == 404
    assert 'error' in r.get_json()
