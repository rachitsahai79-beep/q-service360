import pytest
import sys
import json
import io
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


# ============================================================================
# Core CRUD Tests
# ============================================================================

def test_list_contacts(client):
    """Test GET /api/contacts returns paginated contacts."""
    # Create test contact
    execute(
        'INSERT INTO customers(customer_name, contact_person, mobile_no) VALUES(?,?,?)',
        ('Test Customer', 'John Doe', '9876543210')
    )
    resp = client.get('/api/contacts')
    assert resp.status_code == 200
    data = resp.get_json()
    assert 'contacts' in data
    assert 'total' in data
    assert 'page' in data
    assert 'limit' in data
    assert data['total'] >= 1
    assert len(data['contacts']) >= 1


def test_list_contacts_pagination(client):
    """Test pagination in list contacts."""
    for i in range(5):
        execute(
            'INSERT INTO customers(customer_name) VALUES(?)',
            (f'Customer {i}',)
        )

    resp = client.get('/api/contacts?page=1')
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['page'] == 1
    assert data['total'] == 5


def test_create_contact(client):
    """Test POST /api/contacts creates new contact."""
    resp = client.post('/api/contacts', json={
        'customer_name': 'New Customer',
        'contact_person': 'Jane Doe',
        'email': 'jane@example.com',
        'mobile_no': '9876543210'
    })
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['customer_name'] == 'New Customer'
    assert data['contact_person'] == 'Jane Doe'
    assert data['email'] == 'jane@example.com'
    assert data['mobile_no'] == '9876543210'
    assert data['id'] is not None


def test_create_contact_minimal(client):
    """Test POST /api/contacts with minimal required fields."""
    resp = client.post('/api/contacts', json={
        'customer_name': 'Minimal Customer'
    })
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['customer_name'] == 'Minimal Customer'
    assert data['id'] is not None


def test_create_contact_with_all_fields(client):
    """Test POST /api/contacts with all available fields."""
    resp = client.post('/api/contacts', json={
        'customer_name': 'Full Contact',
        'contact_person': 'John Smith',
        'designation': 'Manager',
        'mobile_no': '9876543210',
        'email': 'john@example.com',
        'city': 'Pune',
        'state': 'Maharashtra',
        'customer_type': 'Fleet Operator',
        'assigned_spoc': 'Ravi Kumar',
        'preferred_contact_method': 'Email',
        'remarks': 'Key account'
    })
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['customer_name'] == 'Full Contact'
    assert data['designation'] == 'Manager'
    assert data['city'] == 'Pune'
    assert data['state'] == 'Maharashtra'
    assert data['customer_type'] == 'Fleet Operator'


def test_get_contact(client):
    """Test GET /api/contacts/<id> retrieves single contact."""
    execute(
        'INSERT INTO customers(customer_name, email) VALUES(?,?)',
        ('Get Test', 'test@example.com')
    )
    contacts = query('SELECT id FROM customers WHERE customer_name=?', ('Get Test',))
    contact_id = contacts[0]['id']

    resp = client.get(f'/api/contacts/{contact_id}')
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['customer_name'] == 'Get Test'
    assert data['email'] == 'test@example.com'
    assert data['id'] == contact_id


def test_get_contact_not_found(client):
    """Test GET /api/contacts/<id> returns 404 for non-existent contact."""
    resp = client.get('/api/contacts/99999')
    assert resp.status_code == 404
    data = resp.get_json()
    assert 'error' in data


def test_update_contact(client):
    """Test PUT /api/contacts/<id> updates contact."""
    cid = client.post('/api/contacts', json={'customer_name': 'Update Test'}).get_json()['id']

    resp = client.put(f'/api/contacts/{cid}', json={
        'email': 'new@example.com',
        'mobile_no': '1234567890',
        'city': 'Mumbai'
    })
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['email'] == 'new@example.com'
    assert data['mobile_no'] == '1234567890'
    assert data['city'] == 'Mumbai'
    assert data['customer_name'] == 'Update Test'  # unchanged


def test_update_contact_partial(client):
    """Test PUT /api/contacts/<id> with partial update."""
    cid = client.post('/api/contacts', json={
        'customer_name': 'Partial Update',
        'email': 'old@example.com',
        'mobile_no': '9999999999'
    }).get_json()['id']

    resp = client.put(f'/api/contacts/{cid}', json={'email': 'new@example.com'})
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['email'] == 'new@example.com'
    assert data['mobile_no'] == '9999999999'  # unchanged


def test_update_nonexistent_contact(client):
    """Test PUT /api/contacts/<id> returns 404 for non-existent contact."""
    resp = client.put('/api/contacts/99999', json={'email': 'test@example.com'})
    assert resp.status_code == 404
    data = resp.get_json()
    assert 'error' in data


def test_delete_contact(client):
    """Test DELETE /api/contacts/<id> deletes contact."""
    cid = client.post('/api/contacts', json={'customer_name': 'Delete Test'}).get_json()['id']

    resp = client.delete(f'/api/contacts/{cid}')
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['ok'] is True

    # Verify deleted
    remaining = query('SELECT id FROM customers WHERE id=?', (cid,))
    assert len(remaining) == 0


def test_delete_nonexistent_contact(client):
    """Test DELETE /api/contacts/<id> returns 404 for non-existent contact."""
    resp = client.delete('/api/contacts/99999')
    assert resp.status_code == 404
    data = resp.get_json()
    assert 'error' in data


# ============================================================================
# Search Tests
# ============================================================================

def test_search_contacts_by_name(client):
    """Test GET /api/contacts/search searches by customer name."""
    execute(
        'INSERT INTO customers(customer_name, mobile_no) VALUES(?,?)',
        ('Search Test Company', '9999999999')
    )
    resp = client.get('/api/contacts/search?q=Search')
    assert resp.status_code == 200
    data = resp.get_json()
    assert len(data) >= 1
    assert any('Search' in c['customer_name'] for c in data)


def test_search_contacts_by_phone(client):
    """Test GET /api/contacts/search searches by mobile number."""
    execute(
        'INSERT INTO customers(customer_name, mobile_no) VALUES(?,?)',
        ('Phone Test', '9123456789')
    )
    resp = client.get('/api/contacts/search?q=9123456789')
    assert resp.status_code == 200
    data = resp.get_json()
    assert len(data) >= 1


def test_search_contacts_by_email(client):
    """Test GET /api/contacts/search searches by email."""
    execute(
        'INSERT INTO customers(customer_name, email) VALUES(?,?)',
        ('Email Test', 'unique@example.com')
    )
    resp = client.get('/api/contacts/search?q=unique@example.com')
    assert resp.status_code == 200
    data = resp.get_json()
    assert len(data) >= 1
    assert any(c['email'] == 'unique@example.com' for c in data)


def test_search_contacts_empty_query(client):
    """Test GET /api/contacts/search with empty query returns empty list."""
    execute(
        'INSERT INTO customers(customer_name) VALUES(?)',
        ('Some Customer',)
    )
    resp = client.get('/api/contacts/search?q=')
    assert resp.status_code == 200
    data = resp.get_json()
    assert data == []


def test_search_contacts_no_matches(client):
    """Test GET /api/contacts/search with no matches returns empty list."""
    execute(
        'INSERT INTO customers(customer_name) VALUES(?)',
        ('Some Customer',)
    )
    resp = client.get('/api/contacts/search?q=NonExistent')
    assert resp.status_code == 200
    data = resp.get_json()
    assert len(data) == 0


# ============================================================================
# Missing Data & Import Tests
# ============================================================================

def test_missing_data_stats(client):
    """Test GET /api/contacts/missing-data returns contact completeness stats."""
    # Create some chargers
    execute(
        'INSERT INTO charger_master(ocpp_id, customer_name) VALUES(?,?)',
        ('CH001', 'Test Charger Co')
    )

    resp = client.get('/api/contacts/missing-data')
    assert resp.status_code == 200
    data = resp.get_json()
    assert 'total_chargers' in data
    assert 'with_contact_info' in data
    assert 'missing' in data
    assert 'missing_percent' in data
    assert isinstance(data['total_chargers'], int)
    assert isinstance(data['with_contact_info'], int)
    assert isinstance(data['missing'], int)
    assert isinstance(data['missing_percent'], (int, float))


def test_missing_data_with_contacts(client):
    """Test missing_data stats when contacts exist."""
    # Create charger
    execute(
        'INSERT INTO charger_master(ocpp_id, customer_name) VALUES(?,?)',
        ('CH002', 'Matching Company')
    )
    # Create matching contact
    execute(
        'INSERT INTO customers(customer_name) VALUES(?)',
        ('Matching Company',)
    )

    resp = client.get('/api/contacts/missing-data')
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['with_contact_info'] >= 1


def test_import_missing_from_chargers(client):
    """Test POST /api/contacts/import-from-chargers imports missing contacts."""
    # Create chargers with no matching contacts
    execute(
        'INSERT INTO charger_master(ocpp_id, customer_name) VALUES(?,?)',
        ('CH003', 'Import Test Co A')
    )
    execute(
        'INSERT INTO charger_master(ocpp_id, customer_name) VALUES(?,?)',
        ('CH004', 'Import Test Co B')
    )

    resp = client.post('/api/contacts/import-from-chargers')
    assert resp.status_code == 200
    data = resp.get_json()
    assert 'imported' in data
    assert isinstance(data['imported'], int)
    assert data['imported'] >= 1


def test_import_missing_duplicate_charger_names(client):
    """Test import handles duplicate charger names correctly."""
    # Create multiple chargers with same customer name
    execute(
        'INSERT INTO charger_master(ocpp_id, customer_name) VALUES(?,?)',
        ('CH005', 'Same Company')
    )
    execute(
        'INSERT INTO charger_master(ocpp_id, customer_name) VALUES(?,?)',
        ('CH006', 'Same Company')
    )

    resp = client.post('/api/contacts/import-from-chargers')
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['imported'] >= 1

    # Verify only one contact created
    contacts = query('SELECT COUNT(*) as cnt FROM customers WHERE customer_name=?',
                    ('Same Company',))
    assert contacts[0]['cnt'] == 1


# ============================================================================
# Validation & Error Handling
# ============================================================================

def test_create_contact_missing_name(client):
    """Test POST /api/contacts without customer_name returns 400."""
    resp = client.post('/api/contacts', json={
        'contact_person': 'Jane Doe',
        'email': 'jane@example.com'
    })
    assert resp.status_code == 400
    data = resp.get_json()
    assert 'error' in data
    assert 'customer_name' in data['error'].lower()


def test_create_contact_empty_name(client):
    """Test POST /api/contacts with empty customer_name returns 400."""
    resp = client.post('/api/contacts', json={
        'customer_name': '',
        'email': 'test@example.com'
    })
    assert resp.status_code == 400


def test_create_contact_duplicate_name(client):
    """Test POST /api/contacts with duplicate name returns error."""
    client.post('/api/contacts', json={'customer_name': 'Unique Co'})
    resp = client.post('/api/contacts', json={'customer_name': 'Unique Co'})
    assert resp.status_code == 400
    data = resp.get_json()
    assert 'error' in data


# ============================================================================
# CSV Import/Export Tests
# ============================================================================

def test_contacts_csv_template(client):
    """Test GET /api/contacts/csv-template returns CSV template."""
    r = client.get('/api/contacts/csv-template')
    assert r.status_code == 200
    content = r.get_data(as_text=True)
    assert 'customer_name' in content
    assert 'contact_person' in content
    assert 'mobile_no' in content
    assert 'email' in content


def test_contacts_csv_upload_creates_contacts(client):
    """Test POST /api/contacts/upload-csv imports new contacts."""
    data = 'customer_name,contact_person,mobile_no,city,state\nAcme Corp,Jane Doe,9000000000,Pune,MH\nBeta Inc,John Smith,9111111111,Mumbai,MH\n'
    r = client.post('/api/contacts/upload-csv',
                    data={'file': (io.BytesIO(data.encode()), 'c.csv')},
                    content_type='multipart/form-data')
    assert r.status_code == 200
    json_data = r.get_json()
    assert json_data['created'] == 2
    assert json_data['updated'] == 0


def test_contacts_csv_upload_updates_contacts(client):
    """Test POST /api/contacts/upload-csv updates existing contacts."""
    # First import
    data = 'customer_name,city\nAcme,Pune\n'
    client.post('/api/contacts/upload-csv',
                data={'file': (io.BytesIO(data.encode()), 'c.csv')},
                content_type='multipart/form-data')

    # Second import with updated data
    updated_data = 'customer_name,city\nAcme,Mumbai\n'
    r = client.post('/api/contacts/upload-csv',
                    data={'file': (io.BytesIO(updated_data.encode()), 'c.csv')},
                    content_type='multipart/form-data')
    assert r.status_code == 200
    json_data = r.get_json()
    assert json_data['updated'] == 1


def test_contacts_csv_upload_no_file(client):
    """Test POST /api/contacts/upload-csv without file returns error."""
    r = client.post('/api/contacts/upload-csv',
                    content_type='multipart/form-data')
    assert r.status_code == 400
    assert 'error' in r.get_json()


def test_contacts_csv_upload_non_csv_file(client):
    """Test POST /api/contacts/upload-csv with non-CSV file returns error."""
    r = client.post('/api/contacts/upload-csv',
                    data={'file': (io.BytesIO(b'some text'), 'file.txt')},
                    content_type='multipart/form-data')
    assert r.status_code == 400
    data = r.get_json()
    assert 'CSV' in data['error']


def test_contacts_csv_upload_empty_file(client):
    """Test POST /api/contacts/upload-csv with empty CSV returns error."""
    r = client.post('/api/contacts/upload-csv',
                    data={'file': (io.BytesIO(b''), 'empty.csv')},
                    content_type='multipart/form-data')
    assert r.status_code == 400
    data = r.get_json()
    assert 'error' in data


def test_contacts_csv_upload_missing_customer_name(client):
    """Test CSV upload with rows missing customer_name are skipped."""
    data = 'customer_name,city\n,Pune\nValidCo,Mumbai\n'
    r = client.post('/api/contacts/upload-csv',
                    data={'file': (io.BytesIO(data.encode()), 'c.csv')},
                    content_type='multipart/form-data')
    assert r.status_code == 200
    json_data = r.get_json()
    assert json_data['created'] == 1
    assert json_data['failed'] == 1


def test_contacts_csv_upload_partial_failure(client):
    """Test CSV upload tracks errors for failed rows."""
    data = 'customer_name,city\nValidCo,Pune\n,Mumbai\nAnotherCo,Delhi\n'
    r = client.post('/api/contacts/upload-csv',
                    data={'file': (io.BytesIO(data.encode()), 'c.csv')},
                    content_type='multipart/form-data')
    assert r.status_code == 200
    json_data = r.get_json()
    assert json_data['created'] >= 1
    assert json_data['failed'] >= 1
    assert 'errors' in json_data


# ============================================================================
# Backward Compatibility Tests (existing test suite)
# ============================================================================

def test_create_and_get_contact(client):
    """Backward compatibility test."""
    r = client.post('/api/contacts', json={'customer_name': 'Acme', 'mobile_no': '9000000000', 'email': 'a@acme.com'})
    assert r.status_code == 200
    cid = r.get_json()['id']
    g = client.get(f'/api/contacts/{cid}')
    assert g.get_json()['customer_name'] == 'Acme'


def test_create_requires_name(client):
    """Backward compatibility test."""
    r = client.post('/api/contacts', json={'mobile_no': '9'})
    assert r.status_code == 400
