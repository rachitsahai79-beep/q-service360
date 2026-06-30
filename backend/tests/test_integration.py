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


def test_pull_sync_maps_and_upserts(client, monkeypatch):
    import services.integration_service as isv
    monkeypatch.setattr(isv, 'fetch_external_chargers', lambda timeout=20: [
        {'ocpp_id': 'EXT1', 'customer': 'Acme', 'city': 'Pune', 'cmcStatus': 'Active'},
        {'ocppId': 'EXT2', 'endCustomer': 'Beta'},
        {'no_id': 'x'},  # missing ocpp_id -> failed
    ])
    r = client.post('/api/integration/chargers/sync')
    j = r.get_json()
    assert r.status_code == 200
    assert j['created'] == 2 and j['failed'] == 1
    assert client.get('/api/cmc/chargers/EXT1').get_json()['customer_name'] == 'Acme'


def test_sync_unconfigured_url_returns_400(client):
    r = client.post('/api/integration/chargers/sync')  # charger_sync_url is empty
    assert r.status_code == 400


def test_status_endpoint(client):
    j = client.get('/api/integration/chargers/status').get_json()
    assert j['configured'] is False


def test_webhook_requires_secret(client):
    client.put('/api/admin/config/charger_sync_webhook_secret', json={'config_value': 's3cret'})
    assert client.post('/api/integration/chargers/webhook',
                       headers={'X-Webhook-Secret': 'nope'}, json={}).status_code == 401


def test_webhook_push_applies_records(client):
    client.put('/api/admin/config/charger_sync_webhook_secret', json={'config_value': 's3cret'})
    r = client.post('/api/integration/chargers/webhook',
                    headers={'X-Webhook-Secret': 's3cret'},
                    json={'chargers': [{'ocpp_id': 'WH1', 'customer': 'Hook Co'}]})
    assert r.get_json()['created'] == 1
    assert client.get('/api/cmc/chargers/WH1').get_json()['customer_name'] == 'Hook Co'
