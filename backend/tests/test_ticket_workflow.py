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


def _ticket(client, ocpp=None):
    if ocpp:
        client.post('/api/cmc/chargers', json={'ocpp_id': ocpp, 'cmc_status': 'Active'})
    r = client.post('/api/tickets', json={'title': 'T', 'description': 'D', 'ocpp_id': ocpp})
    return r.get_json()['ticket_no']


def test_followup_once_per_day(client):
    tn = _ticket(client)
    r1 = client.post(f'/api/tickets/{tn}/followup', json={'remarks': 'Called customer'})
    assert r1.status_code == 200 and r1.get_json()['followup_no'] == 1
    r2 = client.post(f'/api/tickets/{tn}/followup', json={'remarks': 'again'})
    assert r2.status_code == 409  # one per day


def test_followup_requires_remarks(client):
    tn = _ticket(client)
    assert client.post(f'/api/tickets/{tn}/followup', json={'remarks': ''}).status_code == 400


def test_get_ticket_includes_followups(client):
    tn = _ticket(client)
    client.post(f'/api/tickets/{tn}/followup', json={'remarks': 'note'})
    j = client.get(f'/api/tickets/{tn}').get_json()
    assert j['latest_followup_no'] == 1
    assert len(j['followups']) == 1


def test_cmc_payment_posts_and_updates_charger(client):
    tn = _ticket(client, ocpp='CHG-PAY')
    r = client.post(f'/api/tickets/{tn}/cmc-payment', json={
        'amount_received': 5000, 'payment_type': 'Full', 'payment_source': 'PO',
        'payment_reference': 'PO-123', 'purpose': 'PO Received',
        'new_cmc_start': '2026-04-01', 'new_cmc_end': '2028-03-31'})
    assert r.status_code == 200 and r.get_json()['payment_id']
    # payment landed
    pays = client.get('/api/cmc/payments').get_json()
    assert any(p['invoice_no'] == 'PO-123' for p in pays)
    # charger CMC dates rolled forward
    ch = client.get('/api/cmc/chargers/CHG-PAY').get_json()
    assert ch['cmc_end_date'] == '2028-03-31'


def test_cmc_payment_role_gated(client):
    # role with tickets access but NO cmc permission
    client.post('/api/admin/roles', json={'role_name': 'TixOnly'})
    client.post('/api/admin/roles/TixOnly/permissions',
                json=[{'module': 'tickets', 'can_view': 1, 'can_create': 1, 'can_edit': 1}])
    tn = _ticket(client, ocpp='CHG-Z')
    client.post('/api/admin/users', json={'username': 'tix', 'name': 'T', 'email': 't@x.com',
                                          'password': 'Tix@12345', 'role': 'TixOnly', 'status': 'Active'})
    client.post('/api/auth/logout')
    client.post('/api/auth/login', json={'username': 'tix', 'password': 'Tix@12345'})
    r = client.post(f'/api/tickets/{tn}/cmc-payment', json={'amount_received': 1})
    assert r.status_code == 403


def test_archive_admin_only_and_closed_only(client):
    tn = _ticket(client)
    # not closed -> skipped
    r = client.post('/api/tickets/archive', json={'ticket_nos': [tn]})
    assert r.get_json()['archived'] == 0 and r.get_json()['skipped'] == 1
    # close then archive
    client.put(f'/api/tickets/{tn}', json={'status': 'Closed'})
    r2 = client.post('/api/tickets/archive', json={'ticket_nos': [tn]})
    assert r2.get_json()['archived'] == 1
    # archived hidden by default, visible with ?archived=1
    assert all(t['ticket_no'] != tn for t in client.get('/api/tickets').get_json())
    assert any(t['ticket_no'] == tn for t in client.get('/api/tickets?archived=1').get_json())


def test_archive_forbidden_for_non_admin(client):
    client.post('/api/admin/roles', json={'role_name': 'TixOnly2'})
    client.post('/api/admin/roles/TixOnly2/permissions',
                json=[{'module': 'tickets', 'can_view': 1, 'can_create': 1, 'can_edit': 1}])
    client.post('/api/admin/users', json={'username': 'tix2', 'name': 'T', 'email': 't2@x.com',
                                          'password': 'Tix@12345', 'role': 'TixOnly2', 'status': 'Active'})
    client.post('/api/auth/logout')
    client.post('/api/auth/login', json={'username': 'tix2', 'password': 'Tix@12345'})
    assert client.post('/api/tickets/archive', json={'ticket_nos': ['X']}).status_code == 403
