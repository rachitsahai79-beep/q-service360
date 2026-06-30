import pytest, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from database.db import query, execute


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


def test_create_ticket_manual(client):
    """Test creating a manual ticket."""
    resp = client.post('/api/tickets', json={
        'title': 'Test Ticket Manual',
        'description': 'Test description',
        'priority': 'High'
    })
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['title'] == 'Test Ticket Manual'
    assert data['status'] == 'Open'
    assert data['ticket_no'] is not None


def test_update_ticket(client):
    """Test updating a ticket's status and priority."""
    # Create ticket first
    resp = client.post('/api/tickets', json={
        'title': 'Ticket to Update',
        'description': 'Test',
        'priority': 'Medium'
    })
    ticket_no = resp.get_json()['ticket_no']

    # Update it
    resp = client.put(f'/api/tickets/{ticket_no}', json={
        'status': 'In Progress',
        'priority': 'Critical',
        'resolution_notes': 'Working on it'
    })
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['status'] == 'In Progress'
    assert data['priority'] == 'Critical'
    assert data['resolution_notes'] == 'Working on it'


def test_update_ticket_not_found(client):
    """Test updating a non-existent ticket returns 404."""
    resp = client.put('/api/tickets/NOTFOUND-999', json={
        'status': 'Closed'
    })
    assert resp.status_code == 404


def test_list_tickets(client):
    """Test listing all tickets."""
    # Create a few tickets
    for i in range(3):
        client.post('/api/tickets', json={
            'title': f'Ticket {i}',
            'description': 'Test'
        })

    resp = client.get('/api/tickets')
    assert resp.status_code == 200
    data = resp.get_json()
    assert isinstance(data, list)
    assert len(data) >= 3
