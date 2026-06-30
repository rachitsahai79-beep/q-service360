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


def test_quotation_lifecycle_and_pdf(client):
    r = client.post('/api/q2c/quotations', json={'customer_name': 'Acme', 'pricing_model': 'Fixed', 'amount': 100000})
    qn = r.get_json()['quote_no']
    assert qn.startswith('QTN-')
    g = client.get(f'/api/q2c/quotations/{qn}').get_json()
    assert g['version'] == 1 and len(g['versions']) == 1
    rv = client.post(f'/api/q2c/quotations/{qn}/revise', json={'amount': 90000})
    assert rv.get_json()['version'] == 2
    assert client.get(f'/api/q2c/quotations/{qn}').get_json()['status'] == 'Negotiating'
    client.post(f'/api/q2c/quotations/{qn}/status', json={'status': 'Approved', 'comment': 'accepted'})
    assert client.get(f'/api/q2c/quotations/{qn}').get_json()['status'] == 'Approved'
    pdf = client.get(f'/api/q2c/quotations/{qn}/pdf')
    assert pdf.status_code == 200 and pdf.content_type == 'application/pdf'
    assert pdf.get_data()[:5] == b'%PDF-'


def test_invalid_quotation_status(client):
    qn = client.post('/api/q2c/quotations', json={'customer_name': 'X'}).get_json()['quote_no']
    assert client.post(f'/api/q2c/quotations/{qn}/status', json={'status': 'Bogus'}).status_code == 400


def test_po_and_order_acceptance(client):
    client.post('/api/q2c/purchase-orders', json={'po_number': 'PO-9001', 'customer_name': 'Acme', 'amount': 118000})
    client.post('/api/q2c/purchase-orders/PO-9001/status', json={'status': 'Accepted'})
    pos = client.get('/api/q2c/purchase-orders').get_json()
    assert any(p['po_number'] == 'PO-9001' and p['status'] == 'Accepted' for p in pos)
    oa = client.post('/api/q2c/order-acceptance', json={'po_number': 'PO-9001', 'customer_name': 'Acme'})
    assert oa.get_json()['oa_no'].startswith('OA-')


def test_po_requires_number(client):
    assert client.post('/api/q2c/purchase-orders', json={'customer_name': 'X'}).status_code == 400


def test_proforma_gst_and_pdf(client):
    r = client.post('/api/q2c/proforma', json={'customer_name': 'Acme', 'amount': 100000, 'gst_percent': 18})
    pin = r.get_json()['pi_no']
    pdf = client.get(f'/api/q2c/proforma/{pin}/pdf')
    assert pdf.status_code == 200 and pdf.get_data()[:5] == b'%PDF-'
    assert client.post(f'/api/q2c/proforma/{pin}/send').status_code == 200


def test_invoice_gst_payment_lifecycle(client):
    r = client.post('/api/q2c/invoices', json={'customer_name': 'Acme', 'po_number': 'PO-9001',
                                               'amount': 100000, 'gst_percent': 18, 'due_date': '2026-07-31'})
    inv = r.get_json()['invoice_no']
    iv = client.get(f'/api/q2c/invoices/{inv}').get_json()
    assert iv['gst_amount'] == 18000 and iv['total_amount'] == 118000 and iv['status'] == 'Raised'
    p1 = client.post(f'/api/q2c/invoices/{inv}/payment', json={'amount': 50000})
    assert p1.get_json()['status'] == 'Partial'
    p2 = client.post(f'/api/q2c/invoices/{inv}/payment', json={'amount': 68000})
    assert p2.get_json()['status'] == 'Paid'
    assert client.get(f'/api/q2c/invoices/{inv}/pdf').status_code == 200


def test_summary(client):
    client.post('/api/q2c/invoices', json={'customer_name': 'A', 'amount': 100000, 'gst_percent': 0})
    s = client.get('/api/q2c/summary').get_json()
    assert s['total_invoiced'] == 100000 and 'quotations' in s and 'outstanding' in s


def test_q2c_blocked_without_permission(client):
    client.post('/api/admin/roles', json={'role_name': 'TixOnlyQ'})
    client.post('/api/admin/roles/TixOnlyQ/permissions', json=[{'module': 'tickets', 'can_view': 1}])
    client.post('/api/admin/users', json={'username': 'tq', 'name': 'T', 'email': 'tq@x.com',
                                          'password': 'Tq@12345', 'role': 'TixOnlyQ', 'status': 'Active'})
    client.post('/api/auth/logout')
    client.post('/api/auth/login', json={'username': 'tq', 'password': 'Tq@12345'})
    assert client.get('/api/q2c/quotations').status_code == 403


# ── Phase 2: email submission, documents, OA→project ─────────────────────────
def test_email_quotation_updates_status(client, monkeypatch):
    monkeypatch.setattr('services.email_service.send_email',
                        lambda *a, **k: {'ok': True, 'message': 'Email sent'})
    qn = client.post('/api/q2c/quotations', json={'customer_name': 'Acme'}).get_json()['quote_no']
    r = client.post(f'/api/q2c/quotations/{qn}/email', json={'recipient': 'client@acme.com'})
    assert r.status_code == 200 and r.get_json()['ok'] is True
    assert client.get(f'/api/q2c/quotations/{qn}').get_json()['status'] == 'Submitted'


def test_email_without_recipient_errors(client, monkeypatch):
    monkeypatch.setattr('services.email_service.send_email', lambda *a, **k: {'ok': True})
    qn = client.post('/api/q2c/quotations', json={'customer_name': 'NoEmailCo'}).get_json()['quote_no']
    r = client.post(f'/api/q2c/quotations/{qn}/email', json={})
    assert r.status_code == 400  # no contact email, no recipient, no customer email


def test_email_invoice_attaches_and_sends(client, monkeypatch):
    captured = {}
    def fake_send(recipient, subject, body, settings=None, attachments=None):
        captured['recipient'] = recipient
        captured['attachments'] = attachments
        return {'ok': True, 'message': 'sent'}
    monkeypatch.setattr('services.email_service.send_email', fake_send)
    inv = client.post('/api/q2c/invoices', json={'customer_name': 'Acme', 'amount': 1000}).get_json()['invoice_no']
    r = client.post(f'/api/q2c/invoices/{inv}/email', json={'recipient': 'fin@acme.com'})
    assert r.status_code == 200
    assert captured['recipient'] == 'fin@acme.com'
    assert captured['attachments'] and captured['attachments'][0]['filename'] == f'{inv}.pdf'
    assert captured['attachments'][0]['content'][:5] == b'%PDF-'


def test_documents_upload_list_download(client, monkeypatch, tmp_path):
    import io
    monkeypatch.setattr('routes.q2c.UPLOADS_DIR', tmp_path)
    r = client.post('/api/q2c/documents',
                    data={'entity_type': 'quotation', 'entity_ref': 'QTN-DOC',
                          'file': (io.BytesIO(b'signed-doc'), 'signed.txt')},
                    content_type='multipart/form-data')
    assert r.get_json()['ok'] is True
    docs = client.get('/api/q2c/documents?entity_type=quotation&entity_ref=QTN-DOC').get_json()
    assert len(docs) == 1
    dl = client.get(f"/api/q2c/documents/{docs[0]['id']}/download")
    assert dl.status_code == 200 and dl.get_data() == b'signed-doc'


def test_oa_creates_linked_project(client):
    client.post('/api/q2c/purchase-orders', json={'po_number': 'PO-OA1', 'customer_name': 'Acme'})
    r = client.post('/api/q2c/order-acceptance',
                    json={'po_number': 'PO-OA1', 'customer_name': 'Acme',
                          'project_id': 'PRJ-Q2C-1', 'create_project': True, 'project_name': 'Acme Build'})
    assert r.get_json()['oa_no'].startswith('OA-')
    assert client.get('/api/projects/PRJ-Q2C-1').status_code == 200


# ── Quotation line items + Quench proposal format ────────────────────────────
def test_quotation_with_line_items_and_pdf(client):
    r = client.post('/api/q2c/quotations', json={
        'customer_name': 'Mahindra', 'submitted_to': 'Mr. Selva',
        'site': 'Mahindra SUV Proving Track, Cheyyar', 'enquiry_type': 'Email & Discussions',
        'signatory': 'Pauleule RIAMME',
        'items': [
            {'description': 'APPLICATION BOARD', 'qty': 1, 'unit_price': 36186},
            {'description': 'Service Per Visit Charges', 'qty': 1, 'unit_price': 5000},
        ]})
    qn = r.get_json()['quote_no']
    q = client.get(f'/api/q2c/quotations/{qn}').get_json()
    assert q['amount'] == 41186
    assert len(q['items']) == 2 and q['items'][0]['description'] == 'APPLICATION BOARD'
    pdf = client.get(f'/api/q2c/quotations/{qn}/pdf')
    assert pdf.status_code == 200 and pdf.get_data()[:5] == b'%PDF-'


def test_quotation_revise_items_recomputes_amount(client):
    qn = client.post('/api/q2c/quotations', json={
        'customer_name': 'X', 'items': [{'description': 'A', 'qty': 1, 'unit_price': 100}]}).get_json()['quote_no']
    client.post(f'/api/q2c/quotations/{qn}/revise', json={
        'items': [{'description': 'A', 'qty': 2, 'unit_price': 100}, {'description': 'B', 'qty': 1, 'unit_price': 50}]})
    q = client.get(f'/api/q2c/quotations/{qn}').get_json()
    assert q['amount'] == 250 and q['version'] == 2 and len(q['items']) == 2


# ── delete, status-comment, reports, PO auto-capture ─────────────────────────
def test_admin_can_delete_quotation(client):
    qn = client.post('/api/q2c/quotations', json={'customer_name': 'X'}).get_json()['quote_no']
    assert client.delete(f'/api/q2c/quotations/{qn}').status_code == 200
    assert client.get(f'/api/q2c/quotations/{qn}').status_code == 404


def test_non_admin_cannot_delete_quotation(client):
    qn = client.post('/api/q2c/quotations', json={'customer_name': 'X'}).get_json()['quote_no']
    client.post('/api/admin/roles', json={'role_name': 'Q2CViewer'})
    client.post('/api/admin/roles/Q2CViewer/permissions',
                json=[{'module': 'q2c', 'can_view': 1, 'can_create': 1, 'can_edit': 1}])
    client.post('/api/admin/users', json={'username': 'q2v', 'name': 'V', 'email': 'q2v@x.com',
                                          'password': 'Q2v@12345', 'role': 'Q2CViewer', 'status': 'Active'})
    client.post('/api/auth/logout')
    client.post('/api/auth/login', json={'username': 'q2v', 'password': 'Q2v@12345'})
    assert client.delete(f'/api/q2c/quotations/{qn}').status_code == 403


def test_status_change_requires_comment(client):
    qn = client.post('/api/q2c/quotations', json={'customer_name': 'X'}).get_json()['quote_no']
    assert client.post(f'/api/q2c/quotations/{qn}/status', json={'status': 'Approved'}).status_code == 400
    assert client.post(f'/api/q2c/quotations/{qn}/status',
                       json={'status': 'Approved', 'comment': 'client signed off'}).status_code == 200
    q = client.get(f'/api/q2c/quotations/{qn}').get_json()
    assert q['status'] == 'Approved'
    assert any('client signed off' in (v.get('note') or '') for v in q['versions'])


def test_reports_csv(client):
    client.post('/api/q2c/quotations', json={'customer_name': 'X',
                                             'items': [{'description': 'A', 'qty': 1, 'unit_price': 100}]})
    r = client.get('/api/q2c/quotations/report.csv')
    assert r.status_code == 200 and 'text/csv' in r.content_type and b'Quote No' in r.get_data()
    assert client.get('/api/q2c/invoices/report.csv').status_code == 200


def test_po_upload_autocapture(client, monkeypatch, tmp_path):
    monkeypatch.setattr('routes.q2c.UPLOADS_DIR', tmp_path)
    import io
    from fpdf import FPDF
    pdf = FPDF(); pdf.add_page(); pdf.set_font('Helvetica', size=11)
    pdf.multi_cell(0, 6, 'Order Number 1100000297  Order Date 05/28/2026  '
                         'Payment Terms : within 30 days Due net  Total 4,297.56')
    data = bytes(pdf.output())
    r = client.post('/api/q2c/purchase-orders/upload',
                    data={'file': (io.BytesIO(data), 'PO.pdf')},
                    content_type='multipart/form-data')
    j = r.get_json()
    assert j['ok'] is True and j['po_number'] == '1100000297'
    assert j['extracted']['amount'] == '4297.56'
    assert any(p['po_number'] == '1100000297' for p in client.get('/api/q2c/purchase-orders').get_json())


# ── OA auto-project + parse/validate flow ────────────────────────────────────
def test_oa_auto_creates_project_when_id_missing(client):
    client.post('/api/q2c/purchase-orders', json={'po_number': 'PO-AUTO', 'customer_name': 'Acme'})
    r = client.post('/api/q2c/order-acceptance', json={'po_number': 'PO-AUTO', 'customer_name': 'Acme'})
    assert r.get_json()['oa_no'].startswith('OA-')
    assert client.get('/api/projects/PRJ-PO-AUTO').status_code == 200


def test_po_parse_does_not_create_then_save(client, monkeypatch, tmp_path):
    monkeypatch.setattr('routes.q2c.UPLOADS_DIR', tmp_path)
    import io
    from fpdf import FPDF
    pdf = FPDF(); pdf.add_page(); pdf.set_font('Helvetica', size=11)
    pdf.multi_cell(0, 6, 'Order Number 1100000999 Order Date 05/28/2026 '
                         'Payment Terms : within 30 days Due net Total 4,297.56')
    r = client.post('/api/q2c/purchase-orders/parse',
                    data={'file': (io.BytesIO(bytes(pdf.output())), 'PO.pdf')},
                    content_type='multipart/form-data')
    j = r.get_json()
    assert j['ok'] and j['extracted']['po_number'] == '1100000999' and j['file_path']
    assert not any(p['po_number'] == '1100000999' for p in client.get('/api/q2c/purchase-orders').get_json())
    client.post('/api/q2c/purchase-orders',
                json={'po_number': '1100000999', 'amount': 4297.56, 'file_path': j['file_path']})
    pos = client.get('/api/q2c/purchase-orders').get_json()
    assert any(p['po_number'] == '1100000999' and p['file_path'] for p in pos)


def test_invoice_parse_and_source_file_attached(client, monkeypatch, tmp_path):
    monkeypatch.setattr('routes.q2c.UPLOADS_DIR', tmp_path)
    import io
    from fpdf import FPDF
    pdf = FPDF(); pdf.add_page(); pdf.set_font('Helvetica', size=11)
    pdf.multi_cell(0, 6, 'Tax Invoice No QC-INV-200 Invoice Date 01/06/2026 GST @ 18% Grand Total 11,800.00')
    r = client.post('/api/q2c/invoices/parse',
                    data={'file': (io.BytesIO(bytes(pdf.output())), 'INV.pdf')},
                    content_type='multipart/form-data')
    j = r.get_json()
    assert j['ok'] and j['extracted']['total'] == '11800.00'
    inv = client.post('/api/q2c/invoices',
                      json={'customer_name': 'Acme', 'amount': 10000, 'source_file': j['file_path']}).get_json()['invoice_no']
    docs = client.get(f'/api/q2c/documents?entity_type=invoice&entity_ref={inv}').get_json()
    assert len(docs) == 1


def test_po_parse_returns_source_and_confidence(client, monkeypatch, tmp_path):
    monkeypatch.setattr('routes.q2c.UPLOADS_DIR', tmp_path)
    import io
    from fpdf import FPDF
    pdf = FPDF(); pdf.add_page(); pdf.set_font('Helvetica', size=11)
    pdf.multi_cell(0, 6, 'Order Number 1100000297 Order Date 05/28/2026 '
                         'Payment Terms : within 30 days Due net Total 4,297.56')
    r = client.post('/api/q2c/purchase-orders/parse',
                    data={'file': (io.BytesIO(bytes(pdf.output())), 'PO.pdf')},
                    content_type='multipart/form-data')
    j = r.get_json()
    assert j['source'] == 'text'
    conf = j['extracted']['_confidence']
    assert conf['po_number'] == 'high'
    assert conf['gstin'] == 'none'
