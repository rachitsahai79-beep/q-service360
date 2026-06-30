from flask import Blueprint, request, jsonify, session, Response
from middleware.auth import require_login
from database.db import audit, query, execute
from config import UPLOADS_DIR
import os, uuid, csv, io
from werkzeug.utils import secure_filename
from services import q2c_service as q

bp = Blueprint('q2c', __name__, url_prefix='/api/q2c')


def _actor():
    return session.get('username', 'system')


def _pdf(data, fname):
    return Response(data, mimetype='application/pdf',
                    headers={'Content-Disposition': f'attachment; filename={fname}'})


@bp.get('/summary')
@require_login
def summary():
    return jsonify(q.pipeline_summary())


# ── Quotations ───────────────────────────────────────────────────────────────
@bp.get('/quotations')
@require_login
def quotations():
    return jsonify(q.list_quotations(request.args.get('status')))


@bp.post('/quotations')
@require_login
def create_quotation():
    data = request.get_json(force=True)
    qn = q.create_quotation(data, _actor())
    audit(_actor(), 'CREATE', 'quotations', record_id=qn, ip_address=request.remote_addr)
    return jsonify(ok=True, quote_no=qn)


@bp.get('/quotations/<quote_no>')
@require_login
def get_quotation(quote_no):
    qd = q.get_quotation(quote_no)
    return (jsonify(qd) if qd else (jsonify(error='Not found'), 404))


@bp.post('/quotations/<quote_no>/revise')
@require_login
def revise_quotation(quote_no):
    data = request.get_json(force=True)
    try:
        v = q.revise_quotation(quote_no, data, _actor(), data.get('note', ''))
    except ValueError as e:
        return jsonify(error=str(e)), 400
    audit(_actor(), 'REVISE', 'quotations', record_id=quote_no, new_value={'version': v}, ip_address=request.remote_addr)
    return jsonify(ok=True, version=v)


@bp.post('/quotations/<quote_no>/status')
@require_login
def quotation_status(quote_no):
    data = request.get_json(force=True)
    comment = (data.get('comment') or '').strip()
    if not comment:
        return jsonify(error='A comment is required when changing the status'), 400
    try:
        q.set_quotation_status(quote_no, (data.get('status') or '').strip(), comment, _actor())
    except ValueError as e:
        return jsonify(error=str(e)), 400
    audit(_actor(), 'STATUS', 'quotations', record_id=quote_no,
          new_value={'status': data.get('status'), 'comment': comment}, ip_address=request.remote_addr)
    return jsonify(ok=True)


@bp.get('/quotations/<quote_no>/pdf')
@require_login
def quotation_pdf_dl(quote_no):
    qd = q.get_quotation(quote_no)
    if not qd:
        return jsonify(error='Not found'), 404
    from services.q2c_pdf import quotation_pdf
    return _pdf(quotation_pdf(qd), f'{quote_no}.pdf')


# ── Purchase Orders ──────────────────────────────────────────────────────────
@bp.get('/purchase-orders')
@require_login
def purchase_orders():
    return jsonify(q.list_pos(request.args.get('status')))


@bp.post('/purchase-orders')
@require_login
def create_po():
    data = request.get_json(force=True)
    try:
        po = q.create_po(data, _actor())
    except ValueError as e:
        return jsonify(error=str(e)), 400
    audit(_actor(), 'CREATE', 'purchase_orders', record_id=po, ip_address=request.remote_addr)
    return jsonify(ok=True, po_number=po)


@bp.post('/purchase-orders/<po_number>/status')
@require_login
def po_status(po_number):
    data = request.get_json(force=True)
    try:
        q.set_po_status(po_number, (data.get('status') or '').strip(), _actor())
    except ValueError as e:
        return jsonify(error=str(e)), 400
    audit(_actor(), 'STATUS', 'purchase_orders', record_id=po_number, new_value=data.get('status'), ip_address=request.remote_addr)
    return jsonify(ok=True)


# ── Order Acceptance ─────────────────────────────────────────────────────────
@bp.get('/order-acceptance')
@require_login
def order_acceptance():
    return jsonify(q.list_oa())


@bp.post('/order-acceptance')
@require_login
def create_oa():
    data = request.get_json(force=True)
    oan = q.create_oa(data, _actor())
    audit(_actor(), 'CREATE', 'order_acceptance', record_id=oan, ip_address=request.remote_addr)
    return jsonify(ok=True, oa_no=oan)


# ── Proforma Invoices ────────────────────────────────────────────────────────
@bp.get('/proforma')
@require_login
def proforma():
    return jsonify(q.list_pi())


@bp.post('/proforma')
@require_login
def create_pi():
    data = request.get_json(force=True)
    pin = q.create_pi(data, _actor())
    audit(_actor(), 'CREATE', 'proforma_invoices', record_id=pin, ip_address=request.remote_addr)
    return jsonify(ok=True, pi_no=pin)


@bp.post('/proforma/<pi_no>/send')
@require_login
def send_pi(pi_no):
    try:
        q.mark_pi_sent(pi_no)
    except ValueError as e:
        return jsonify(error=str(e)), 400
    return jsonify(ok=True)


@bp.get('/proforma/<pi_no>/pdf')
@require_login
def proforma_pdf_dl(pi_no):
    pi = q.get_pi(pi_no)
    if not pi:
        return jsonify(error='Not found'), 404
    from services.q2c_pdf import proforma_pdf
    return _pdf(proforma_pdf(pi), f'{pi_no}.pdf')


# ── Tax Invoices ─────────────────────────────────────────────────────────────
@bp.get('/invoices')
@require_login
def invoices():
    return jsonify(q.list_invoices(request.args.get('status')))


@bp.post('/invoices')
@require_login
def create_invoice():
    data = request.get_json(force=True)
    inv = q.create_invoice(data, _actor())
    sf = (data.get('source_file') or '').strip()
    if sf:
        execute('INSERT INTO q2c_documents(entity_type,entity_ref,file_name,file_path,uploaded_by) VALUES(?,?,?,?,?)',
                ('invoice', inv, os.path.basename(sf), sf, _actor()))
    audit(_actor(), 'CREATE', 'q2c_invoices', record_id=inv, ip_address=request.remote_addr)
    return jsonify(ok=True, invoice_no=inv)


@bp.get('/invoices/<invoice_no>')
@require_login
def get_invoice(invoice_no):
    iv = q.get_invoice(invoice_no)
    return (jsonify(iv) if iv else (jsonify(error='Not found'), 404))


@bp.post('/invoices/<invoice_no>/send')
@require_login
def send_invoice(invoice_no):
    try:
        q.mark_invoice_sent(invoice_no)
    except ValueError as e:
        return jsonify(error=str(e)), 400
    return jsonify(ok=True)


@bp.post('/invoices/<invoice_no>/payment')
@require_login
def invoice_payment(invoice_no):
    data = request.get_json(force=True)
    try:
        res = q.record_invoice_payment(invoice_no, data, _actor())
    except ValueError as e:
        return jsonify(error=str(e)), 400
    audit(_actor(), 'PAYMENT', 'q2c_invoices', record_id=invoice_no, new_value=res, ip_address=request.remote_addr)
    return jsonify(ok=True, **res)


@bp.get('/invoices/<invoice_no>/pdf')
@require_login
def invoice_pdf_dl(invoice_no):
    iv = q.get_invoice(invoice_no)
    if not iv:
        return jsonify(error='Not found'), 404
    from services.q2c_pdf import invoice_pdf
    return _pdf(invoice_pdf(iv), f'{invoice_no}.pdf')


@bp.delete('/quotations/<quote_no>')
@require_login
def delete_quotation(quote_no):
    """Delete a quotation (gated to roles with q2c delete; Admin always)."""
    try:
        q.delete_quotation(quote_no)
    except ValueError as e:
        return jsonify(error=str(e)), 404
    audit(_actor(), 'DELETE', 'quotations', record_id=quote_no, ip_address=request.remote_addr)
    return jsonify(ok=True)


@bp.post('/purchase-orders/upload')
@require_login
def upload_po():
    """Upload a PO PDF; auto-capture fields and create the PO record."""
    if 'file' not in request.files:
        return jsonify(error='No file uploaded'), 400
    f = request.files['file']
    if not f.filename.lower().endswith('.pdf'):
        return jsonify(error='Only PDF files accepted'), 400
    qdir = UPLOADS_DIR / 'q2c'
    qdir.mkdir(parents=True, exist_ok=True)
    safe = secure_filename(f.filename or 'po.pdf')
    stored = f'{uuid.uuid4().hex[:8]}_{safe}'
    path = qdir / stored
    f.save(str(path))
    text, source = q.extract_text_from_pdf(str(path))
    fields = q.extract_po_fields(text, source)
    po_number = fields.get('po_number') or f'PO-UP-{uuid.uuid4().hex[:6].upper()}'
    try:
        q.create_po({'po_number': po_number, 'amount': fields.get('amount') or 0,
                     'payment_terms': fields.get('payment_terms'),
                     'scope_ref': 'Auto-captured from uploaded PO'}, _actor())
    except ValueError:
        pass
    execute('UPDATE purchase_orders SET file_path=? WHERE po_number=?', (str(path), po_number))
    audit(_actor(), 'UPLOAD_PO', 'purchase_orders', record_id=po_number, new_value=fields, ip_address=request.remote_addr)
    return jsonify(ok=True, po_number=po_number, extracted=fields)


def _save_pdf_and_text(f):
    qdir = UPLOADS_DIR / 'q2c'
    qdir.mkdir(parents=True, exist_ok=True)
    safe = secure_filename(f.filename or 'doc.pdf')
    stored = f'{uuid.uuid4().hex[:8]}_{safe}'
    path = qdir / stored
    f.save(str(path))
    text, source = q.extract_text_from_pdf(str(path))  # OCR fallback for scanned PDFs
    return str(path), text, source


@bp.post('/purchase-orders/parse')
@require_login
def parse_po():
    """Read a PO PDF and return captured fields for the user to validate (no record created)."""
    if 'file' not in request.files:
        return jsonify(error='No file uploaded'), 400
    f = request.files['file']
    if not f.filename.lower().endswith('.pdf'):
        return jsonify(error='Only PDF files accepted'), 400
    path, text, source = _save_pdf_and_text(f)
    return jsonify(ok=True, file_path=path, source=source, extracted=q.extract_po_fields(text, source))


@bp.post('/invoices/parse')
@require_login
def parse_invoice():
    """Read a tax-invoice PDF and return captured fields for the user to validate."""
    if 'file' not in request.files:
        return jsonify(error='No file uploaded'), 400
    f = request.files['file']
    if not f.filename.lower().endswith('.pdf'):
        return jsonify(error='Only PDF files accepted'), 400
    path, text, source = _save_pdf_and_text(f)
    return jsonify(ok=True, file_path=path, source=source, extracted=q.extract_invoice_fields(text, source))


def _in_date(s):
    import datetime as _dt
    if not s:
        return ''
    try:
        return _dt.datetime.strptime(str(s)[:10], '%Y-%m-%d').strftime('%d/%m/%Y')
    except Exception:
        return str(s)[:10]


@bp.get('/quotations/report.csv')
@require_login
def quotations_report():
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(['Quote No', 'Customer', 'Site', 'Pricing', 'Amount', 'Status', 'Version', 'Created'])
    for r in q.list_quotations():
        w.writerow([r.get('quote_no'), r.get('customer_name', ''), r.get('site', ''),
                    r.get('pricing_model', ''), r.get('amount', 0), r.get('status'),
                    r.get('version', 1), _in_date(r.get('created_at'))])
    return Response(out.getvalue(), mimetype='text/csv',
                    headers={'Content-Disposition': 'attachment; filename=quotations_report.csv'})


@bp.get('/invoices/report.csv')
@require_login
def invoices_report():
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(['Invoice No', 'PO No', 'Customer', 'Amount', 'GST', 'Total', 'Received', 'Status', 'Due Date', 'Created'])
    for r in q.list_invoices():
        w.writerow([r.get('invoice_no'), r.get('po_number', ''), r.get('customer_name', ''),
                    r.get('amount', 0), r.get('gst_amount', 0), r.get('total_amount', 0),
                    r.get('received_amount', 0), r.get('status'), _in_date(r.get('due_date')),
                    _in_date(r.get('created_at'))])
    return Response(out.getvalue(), mimetype='text/csv',
                    headers={'Content-Disposition': 'attachment; filename=invoices_report.csv'})



# ── EMAIL SUBMISSION (attaches PDF, reuses email module) ─────────────────────
@bp.post('/quotations/<quote_no>/email')
@require_login
def email_quotation_route(quote_no):
    data = request.get_json(silent=True) or {}
    try:
        res = q.email_quotation(quote_no, data.get('recipient'), _actor())
    except ValueError as e:
        return jsonify(error=str(e)), 400
    audit(_actor(), 'EMAIL', 'quotations', record_id=quote_no, new_value={'to': res.get('recipient')}, ip_address=request.remote_addr)
    return jsonify(res), (200 if res.get('ok') else 400)


@bp.post('/proforma/<pi_no>/email')
@require_login
def email_proforma_route(pi_no):
    data = request.get_json(silent=True) or {}
    try:
        res = q.email_proforma(pi_no, data.get('recipient'), _actor())
    except ValueError as e:
        return jsonify(error=str(e)), 400
    audit(_actor(), 'EMAIL', 'proforma_invoices', record_id=pi_no, new_value={'to': res.get('recipient')}, ip_address=request.remote_addr)
    return jsonify(res), (200 if res.get('ok') else 400)


@bp.post('/invoices/<invoice_no>/email')
@require_login
def email_invoice_route(invoice_no):
    data = request.get_json(silent=True) or {}
    try:
        res = q.email_invoice(invoice_no, data.get('recipient'), _actor())
    except ValueError as e:
        return jsonify(error=str(e)), 400
    audit(_actor(), 'EMAIL', 'q2c_invoices', record_id=invoice_no, new_value={'to': res.get('recipient')}, ip_address=request.remote_addr)
    return jsonify(res), (200 if res.get('ok') else 400)


# ── DOCUMENT ATTACHMENTS ─────────────────────────────────────────────────────
@bp.post('/documents')
@require_login
def upload_document():
    if 'file' not in request.files:
        return jsonify(error='No file uploaded'), 400
    f = request.files['file']
    entity_type = (request.form.get('entity_type') or '').strip()
    entity_ref = (request.form.get('entity_ref') or '').strip()
    if not entity_type or not entity_ref:
        return jsonify(error='entity_type and entity_ref are required'), 400
    qdir = UPLOADS_DIR / 'q2c'
    qdir.mkdir(parents=True, exist_ok=True)
    safe = secure_filename(f.filename or 'file')
    stored = f'{uuid.uuid4().hex[:8]}_{safe}'
    f.save(str(qdir / stored))
    execute('INSERT INTO q2c_documents(entity_type,entity_ref,file_name,file_path,uploaded_by) VALUES(?,?,?,?,?)',
            (entity_type, entity_ref, safe, str(qdir / stored), _actor()))
    audit(_actor(), 'UPLOAD', 'q2c_documents', record_id=f'{entity_type}:{entity_ref}',
          new_value={'file': safe}, ip_address=request.remote_addr)
    return jsonify(ok=True, file_name=safe)


@bp.get('/documents')
@require_login
def list_documents():
    et = request.args.get('entity_type')
    er = request.args.get('entity_ref')
    if not et or not er:
        return jsonify(error='entity_type and entity_ref required'), 400
    return jsonify(query('SELECT id,entity_type,entity_ref,file_name,uploaded_by,created_at FROM q2c_documents WHERE entity_type=? AND entity_ref=? ORDER BY created_at DESC', (et, er)))


@bp.get('/documents/<int:doc_id>/download')
@require_login
def download_document(doc_id):
    rows = query('SELECT * FROM q2c_documents WHERE id=?', (doc_id,))
    if not rows:
        return jsonify(error='Not found'), 404
    d = rows[0]
    try:
        with open(d['file_path'], 'rb') as fh:
            data = fh.read()
    except Exception:
        return jsonify(error='File missing on disk'), 404
    return Response(data, headers={'Content-Disposition': f'attachment; filename={d["file_name"]}'})
