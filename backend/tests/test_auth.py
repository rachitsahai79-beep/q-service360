import pytest
import sys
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


def test_seed_admin(client):
    r = client.post('/api/auth/seed-admin')
    assert r.status_code == 200
    assert r.get_json()['ok'] is True


def test_login_success(client):
    client.post('/api/auth/seed-admin')
    r = client.post('/api/auth/login',
                    json={'username': 'admin', 'password': 'Admin@1234'})
    assert r.status_code == 200
    assert r.get_json()['role'] == 'Admin'


def test_login_bad_password(client):
    client.post('/api/auth/seed-admin')
    r = client.post('/api/auth/login',
                    json={'username': 'admin', 'password': 'wrong'})
    assert r.status_code == 401


def test_me_requires_login(client):
    r = client.get('/api/auth/me')
    assert r.status_code == 401


def test_me_after_login(client):
    client.post('/api/auth/seed-admin')
    client.post('/api/auth/login', json={'username': 'admin', 'password': 'Admin@1234'})
    r = client.get('/api/auth/me')
    assert r.status_code == 200
    assert r.get_json()['username'] == 'admin'


def test_logout(client):
    client.post('/api/auth/seed-admin')
    client.post('/api/auth/login', json={'username': 'admin', 'password': 'Admin@1234'})
    client.post('/api/auth/logout')
    r = client.get('/api/auth/me')
    assert r.status_code == 401
