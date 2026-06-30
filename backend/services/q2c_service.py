"""Quotation-to-Cash (Q2C) Phase 1 service.

Linked pipeline: Quotation → Purchase Order → Order Acceptance →
Proforma Invoice → Tax Invoice → Payment. Q2C invoices/payments are kept
separate from the CMC payments module.
"""
import datetime
import json
import re
from database.db import query, execute, now

GST_DEFAULT = 18.0

QUOTE_STATUSES = {'Draft', 'Submitted', 'Negotiating', 'Approved', 'Rejected'}
PO_STATUSES    = {'Received', 'Validated', 'Accepted', 'Rejected'}

QUOTE_FIELDS = ['ticket_no', 'customer_name', 'contact_email', 'scope', 'pricing_model',
                'amount', 'currency', 'timeline', 'payment_terms', 'validity_until',
                'site', 'enquiry_type', 'freight_terms', 'submitted_to',
                'signatory', 'signatory_phone', 'signatory_email']


def _seq_no(prefix, table, col):
    """Generate PREFIX-YYYY-#### sequential per calendar year. table/col are constants."""
    yr = datetime.date.today().year
    n = query(f'SELECT COUNT(*) AS c FROM {table} WHERE {col} LIKE ?', (f'{prefix}-{yr}-%',))[0]['c']
    return f'{prefix}-{yr}-{n + 1:04d}'


def _gst(amount, pct):
    amount = float(amount or 0)
    pct = float(pct if pct is not None else GST_DEFAULT)
    ga = round(amount * pct / 100, 2)
    return amount, pct, ga, round(amount + ga, 2)


# ── QUOTATIONS ───────────────────────────────────────────────────────────────
def _snapshot(quote_no, version, fields, note, actor):
    execute('INSERT INTO quotation_versions(quote_no,version,snapshot,note,changed_by,created_at) VALUES(?,?,?,?,?,?)',
            (quote_no, version, json.dumps(fields, default=str), note, actor, now()))


def _save_items(quote_no, items):
    """Replace line items for a quotation. Returns the computed amount (sum qty*price)."""
    execute('DELETE FROM quotation_items WHERE quote_no=?', (quote_no,))
    total = 0.0
    for i, it in enumerate(items or [], start=1):
        desc = (it.get('description') or '').strip()
        if not desc:
            continue
        qty = float(it.get('qty') or 1)
        price = float(it.get('unit_price') or 0)
        total += qty * price
        execute('INSERT INTO quotation_items(quote_no,sr_no,description,qty,unit_price) VALUES(?,?,?,?,?)',
                (quote_no, i, desc, qty, price))
    return round(total, 2)


def create_quotation(data, actor='system'):
    qn = _seq_no('QTN', 'quotations', 'quote_no')
    fields = {k: data.get(k) for k in QUOTE_FIELDS}
    cols = ['quote_no'] + list(fields.keys()) + ['version', 'status', 'created_by']
    vals = [qn] + list(fields.values()) + [1, 'Draft', actor]
    execute(f"INSERT INTO quotations({','.join(cols)}) VALUES({','.join('?' * len(cols))})", vals)
    items = data.get('items') or []
    if items:
        total = _save_items(qn, items)
        execute('UPDATE quotations SET amount=? WHERE quote_no=?', (total, qn))
        fields['amount'] = total
    _snapshot(qn, 1, fields, 'Created', actor)
    return qn


def revise_quotation(quote_no, data, actor='system', note=''):
    rows = query('SELECT * FROM quotations WHERE quote_no=?', (quote_no,))
    if not rows:
        raise ValueError('Quotation not found')
    newv = (rows[0]['version'] or 1) + 1
    upd = {k: data[k] for k in QUOTE_FIELDS if k in data and data[k] is not None}
    if 'items' in data:
        total = _save_items(quote_no, data.get('items') or [])
        upd['amount'] = total
    upd['version'] = newv
    upd['status'] = 'Negotiating'
    upd['updated_at'] = now()
    set_clause = ','.join(f'{k}=?' for k in upd)
    execute(f'UPDATE quotations SET {set_clause} WHERE quote_no=?', list(upd.values()) + [quote_no])
    merged = query('SELECT * FROM quotations WHERE quote_no=?', (quote_no,))[0]
    _snapshot(quote_no, newv, {k: merged[k] for k in QUOTE_FIELDS}, note or f'Revised to v{newv}', actor)
    return newv


def set_quotation_status(quote_no, status, comment='', actor='system'):
    if status not in QUOTE_STATUSES:
        raise ValueError(f'Invalid status. One of: {", ".join(sorted(QUOTE_STATUSES))}')
    rows = query('SELECT version FROM quotations WHERE quote_no=?', (quote_no,))
    if not rows:
        raise ValueError('Quotation not found')
    execute('UPDATE quotations SET status=?, updated_at=? WHERE quote_no=?', (status, now(), quote_no))
    note = f'Status -> {status}' + (f': {comment}' if comment else '')
    execute('INSERT INTO quotation_versions(quote_no,version,snapshot,note,changed_by,created_at) VALUES(?,?,?,?,?,?)',
            (quote_no, rows[0]['version'] or 1, json.dumps({'status': status, 'comment': comment}), note, actor, now()))


def delete_quotation(quote_no):
    if not query('SELECT id FROM quotations WHERE quote_no=?', (quote_no,)):
        raise ValueError('Quotation not found')
    execute('DELETE FROM quotation_items WHERE quote_no=?', (quote_no,))
    execute('DELETE FROM quotation_versions WHERE quote_no=?', (quote_no,))
    execute('DELETE FROM quotations WHERE quote_no=?', (quote_no,))


def extract_text_from_pdf(path, ocr_pages=3):
    """Return (text, source). Uses the PDF text layer; falls back to OCR for
    scanned/image PDFs. source is 'text' | 'ocr' | 'none'."""
    text = ''
    try:
        from pypdf import PdfReader
        text = '\n'.join((pg.extract_text() or '') for pg in PdfReader(path).pages)
    except Exception:
        text = ''
    if len(text.strip()) >= 40:
        return text, 'text'
    # Scanned PDF -> OCR (requires Tesseract + Poppler installed on the host)
    try:
        import os as _os
        from pdf2image import convert_from_path
        import pytesseract
        # Windows: point to the binaries via env vars if they are not on PATH.
        tcmd = _os.environ.get('QS360_TESSERACT_CMD')
        if tcmd:
            pytesseract.pytesseract.tesseract_cmd = tcmd
        poppler = _os.environ.get('QS360_POPPLER_PATH') or None
        imgs = convert_from_path(path, dpi=200, first_page=1, last_page=ocr_pages, poppler_path=poppler)
        otext = '\n'.join(pytesseract.image_to_string(im) for im in imgs)
        if otext.strip():
            return otext, 'ocr'
    except Exception:
        pass
    return text, ('none' if not text.strip() else 'text')


def _conf(val, source, strong=True):
    if not val:
        return 'none'
    if source == 'ocr':
        return 'medium'
    return 'high' if strong else 'medium'


def extract_po_fields(text, source='text'):
    """Best-effort extraction from a PO PDF's text. Returns values + per-field confidence."""
    t = ' '.join((text or '').split())

    def find(pat):
        m = re.search(pat, t, re.I)
        return m.group(1).strip() if m else None

    po_strong = find(r'Order\s*Number\s*[:\-]?\s*([0-9]{5,})')
    po_number = po_strong or find(r'\bP\.?O\.?\s*(?:No\.?|Number|#)?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]{3,})')
    order_date = find(r'Order\s*Date\s*[:\-]?\s*([0-9]{1,2}[/\-][0-9]{1,2}[/\-][0-9]{2,4})')
    payment_terms = find(r'Payment\s*Terms?\s*[:\-]?\s*([A-Za-z0-9 ,\.]+?)(?=\s+Total|\s+Reg|\s+Remarks|\s+CGST|$)')
    vendor_code = find(r'Vendor\s*Code\s*[:\-]?\s*([0-9A-Z]{4,})')
    gstin = find(r'GST(?:IN|\s*TIN\s*No)\.?\s*[:\-]?\s*([0-9A-Z]{15})')
    totals = re.findall(r'Total[^0-9]{0,20}([0-9][0-9,]*\.[0-9]{2})', t, re.I)
    amount = totals[-1].replace(',', '') if totals else None
    vals = {'po_number': po_number, 'order_date': order_date, 'amount': amount,
            'payment_terms': payment_terms, 'vendor_code': vendor_code, 'gstin': gstin}
    conf = {
        'po_number': _conf(po_number, source, strong=bool(po_strong)),
        'order_date': _conf(order_date, source),
        'amount': _conf(amount, source, strong=False),
        'payment_terms': _conf(payment_terms, source),
        'vendor_code': _conf(vendor_code, source),
        'gstin': _conf(gstin, source),
    }
    vals['_confidence'] = conf
    vals['_source'] = source
    return vals


def extract_invoice_fields(text, source='text'):
    """Best-effort extraction from a tax-invoice PDF. Returns values + per-field confidence."""
    t = ' '.join((text or '').split())

    def find(pat):
        m = re.search(pat, t, re.I)
        return m.group(1).strip() if m else None

    invoice_no = find(r'(?:Tax\s*Invoice|Invoice|Bill)\s*(?:No\.?|Number|#)?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]{2,})')
    inv_date = find(r'(?:Invoice\s*Date|Date)\s*[:\-]?\s*([0-9]{1,2}[/\-][0-9]{1,2}[/\-][0-9]{2,4})')
    po_number = find(r'\bP\.?O\.?\s*(?:No\.?|Number|#)?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]{3,})')
    gst_percent = find(r'GST\s*@?\s*([0-9]{1,2})\s*%')
    totals = re.findall(r'(?:Grand\s*Total|Total)[^0-9]{0,20}([0-9][0-9,]*\.[0-9]{2})', t, re.I)
    total = totals[-1].replace(',', '') if totals else None
    vals = {'invoice_no': invoice_no, 'date': inv_date, 'po_number': po_number,
            'gst_percent': gst_percent, 'total': total}
    vals['_confidence'] = {
        'invoice_no': _conf(invoice_no, source),
        'date': _conf(inv_date, source),
        'po_number': _conf(po_number, source),
        'gst_percent': _conf(gst_percent, source),
        'total': _conf(total, source, strong=False),
    }
    vals['_source'] = source
    return vals


def list_quotations(status=None):
    if status:
        return query('SELECT * FROM quotations WHERE status=? ORDER BY created_at DESC', (status,))
    return query('SELECT * FROM quotations ORDER BY created_at DESC LIMIT 500')


def get_quotation(quote_no):
    rows = query('SELECT * FROM quotations WHERE quote_no=?', (quote_no,))
    if not rows:
        return None
    q = dict(rows[0])
    q['versions'] = query('SELECT * FROM quotation_versions WHERE quote_no=? ORDER BY version DESC', (quote_no,))
    q['items'] = query('SELECT * FROM quotation_items WHERE quote_no=? ORDER BY sr_no', (quote_no,))
    return q


# ── PURCHASE ORDERS ──────────────────────────────────────────────────────────
def create_po(data, actor='system'):
    po = (data.get('po_number') or '').strip()
    if not po:
        raise ValueError('po_number is required')
    execute('''INSERT INTO purchase_orders(po_number,quote_no,customer_name,amount,scope_ref,payment_terms,status,file_path,created_by)
               VALUES(?,?,?,?,?,?,?,?,?)''',
            (po, data.get('quote_no'), data.get('customer_name'), float(data.get('amount') or 0),
             data.get('scope_ref'), data.get('payment_terms'), 'Received', data.get('file_path'), actor))
    return po


def set_po_status(po_number, status, actor='system'):
    if status not in PO_STATUSES:
        raise ValueError(f'Invalid PO status. One of: {", ".join(sorted(PO_STATUSES))}')
    rows = query('SELECT id FROM purchase_orders WHERE po_number=?', (po_number,))
    if not rows:
        raise ValueError('PO not found')
    execute('UPDATE purchase_orders SET status=?, validated_by=?, updated_at=? WHERE po_number=?',
            (status, actor, now(), po_number))


def list_pos(status=None):
    if status:
        return query('SELECT * FROM purchase_orders WHERE status=? ORDER BY created_at DESC', (status,))
    return query('SELECT * FROM purchase_orders ORDER BY created_at DESC LIMIT 500')


# ── ORDER ACCEPTANCE ─────────────────────────────────────────────────────────
def create_oa(data, actor='system'):
    oan = _seq_no('OA', 'order_acceptance', 'oa_no')
    # Project ID is mandatory and auto-populated; a linked Project is always created.
    project_id = (data.get('project_id') or '').strip() or f"PRJ-{(data.get('po_number') or oan)}"
    try:
        from services.project_service import upsert_project
        upsert_project({
            'project_id': project_id,
            'project_name': data.get('project_name') or f'Q2C Order {oan}',
            'owner': data.get('owner'),
            'status': 'Active',
            'group_dept': 'Q2C',
        }, actor=actor)
    except Exception:
        pass
    execute('''INSERT INTO order_acceptance(oa_no,po_number,quote_no,project_id,customer_name,billing_schedule,milestones,created_by)
               VALUES(?,?,?,?,?,?,?,?)''',
            (oan, data.get('po_number'), data.get('quote_no'), project_id,
             data.get('customer_name'), data.get('billing_schedule'), data.get('milestones'), actor))
    return oan


def list_oa():
    return query('SELECT * FROM order_acceptance ORDER BY created_at DESC LIMIT 500')


# ── PROFORMA INVOICES ────────────────────────────────────────────────────────
def create_pi(data, actor='system'):
    pin = _seq_no('PI', 'proforma_invoices', 'pi_no')
    amount, pct, ga, total = _gst(data.get('amount'), data.get('gst_percent'))
    execute('''INSERT INTO proforma_invoices(pi_no,po_number,oa_no,customer_name,amount,gst_percent,gst_amount,total_amount,status,created_by)
               VALUES(?,?,?,?,?,?,?,?,?,?)''',
            (pin, data.get('po_number'), data.get('oa_no'), data.get('customer_name'),
             amount, pct, ga, total, 'Generated', actor))
    return pin


def mark_pi_sent(pi_no):
    if not query('SELECT id FROM proforma_invoices WHERE pi_no=?', (pi_no,)):
        raise ValueError('Proforma not found')
    execute('UPDATE proforma_invoices SET status=?, sent_at=? WHERE pi_no=?', ('Sent', now(), pi_no))


def get_pi(pi_no):
    rows = query('SELECT * FROM proforma_invoices WHERE pi_no=?', (pi_no,))
    return dict(rows[0]) if rows else None


def list_pi():
    return query('SELECT * FROM proforma_invoices ORDER BY created_at DESC LIMIT 500')


# ── TAX INVOICES ─────────────────────────────────────────────────────────────
def create_invoice(data, actor='system'):
    inv = _seq_no('INV', 'q2c_invoices', 'invoice_no')
    amount, pct, ga, total = _gst(data.get('amount'), data.get('gst_percent'))
    execute('''INSERT INTO q2c_invoices(invoice_no,po_number,oa_no,customer_name,milestone_label,amount,gst_percent,gst_amount,total_amount,due_date,status,created_by)
               VALUES(?,?,?,?,?,?,?,?,?,?,?,?)''',
            (inv, data.get('po_number'), data.get('oa_no'), data.get('customer_name'),
             data.get('milestone_label'), amount, pct, ga, total, data.get('due_date'), 'Raised', actor))
    return inv


def get_invoice(invoice_no):
    rows = query('SELECT * FROM q2c_invoices WHERE invoice_no=?', (invoice_no,))
    if not rows:
        return None
    iv = dict(rows[0])
    iv['payments'] = query('SELECT * FROM q2c_payments WHERE invoice_no=? ORDER BY created_at DESC', (invoice_no,))
    return iv


def list_invoices(status=None):
    if status:
        return query('SELECT * FROM q2c_invoices WHERE status=? ORDER BY created_at DESC', (status,))
    return query('SELECT * FROM q2c_invoices ORDER BY created_at DESC LIMIT 500')


def mark_invoice_sent(invoice_no):
    if not query('SELECT id FROM q2c_invoices WHERE invoice_no=?', (invoice_no,)):
        raise ValueError('Invoice not found')
    execute('UPDATE q2c_invoices SET status=?, sent_at=?, updated_at=? WHERE invoice_no=?',
            ('Submitted', now(), now(), invoice_no))


def record_invoice_payment(invoice_no, data, actor='system'):
    rows = query('SELECT * FROM q2c_invoices WHERE invoice_no=?', (invoice_no,))
    if not rows:
        raise ValueError('Invoice not found')
    iv = rows[0]
    amt = float(data.get('amount') or 0)
    if amt <= 0:
        raise ValueError('Payment amount must be greater than 0')
    execute('''INSERT INTO q2c_payments(invoice_no,amount,payment_mode,reference,received_at,remarks,created_by)
               VALUES(?,?,?,?,?,?,?)''',
            (invoice_no, amt, data.get('payment_mode'), data.get('reference'),
             data.get('received_at') or now(), data.get('remarks'), actor))
    received = float(iv['received_amount'] or 0) + amt
    status = 'Paid' if received >= float(iv['total_amount'] or 0) else 'Partial'
    execute('UPDATE q2c_invoices SET received_amount=?, status=?, updated_at=? WHERE invoice_no=?',
            (received, status, now(), invoice_no))
    return {'received_amount': received, 'status': status}


# ── PIPELINE SUMMARY ─────────────────────────────────────────────────────────
def pipeline_summary():
    def counts(table, col='status'):
        return {r[col]: r['n'] for r in query(f'SELECT {col}, COUNT(*) AS n FROM {table} GROUP BY {col}')}
    total_invoiced = query('SELECT COALESCE(SUM(total_amount),0) AS t FROM q2c_invoices')[0]['t']
    total_received = query('SELECT COALESCE(SUM(received_amount),0) AS t FROM q2c_invoices')[0]['t']
    quoted = query('SELECT COUNT(*) AS n, COALESCE(SUM(amount),0) AS v FROM quotations')[0]
    approved = query("SELECT COUNT(*) AS n FROM quotations WHERE status='Approved'")[0]['n']
    return {
        'quotations_total': quoted['n'],
        'quoted_value': quoted['v'],
        'quotations_approved': approved,
        'quotations': counts('quotations'),
        'purchase_orders': counts('purchase_orders'),
        'invoices': counts('q2c_invoices'),
        'order_acceptance': query('SELECT COUNT(*) AS n FROM order_acceptance')[0]['n'],
        'proforma': query('SELECT COUNT(*) AS n FROM proforma_invoices')[0]['n'],
        'total_invoiced': total_invoiced,
        'total_received': total_received,
        'outstanding': round(float(total_invoiced) - float(total_received), 2),
    }


# ── EMAIL SUBMISSION (attaches the generated PDF, updates status) ─────────────
def _customer_email(customer_name):
    if not customer_name:
        return None
    rows = query('SELECT email FROM customers WHERE LOWER(customer_name)=LOWER(?) AND email IS NOT NULL AND email!=""',
                 (customer_name,))
    return rows[0]['email'] if rows else None


def email_quotation(quote_no, recipient=None, actor='system'):
    from services.email_service import send_email
    from services.q2c_pdf import quotation_pdf
    q = get_quotation(quote_no)
    if not q:
        raise ValueError('Quotation not found')
    to = (recipient or q.get('contact_email') or _customer_email(q.get('customer_name')) or '').strip()
    if not to:
        raise ValueError('No recipient email. Set the quotation contact email or pass a recipient.')
    res = send_email(
        to, f'Quotation {quote_no} from Quench Chargers',
        f"Dear {q.get('customer_name') or 'Customer'},\n\nPlease find attached our quotation {quote_no}.\n\nRegards,\nQuench Chargers",
        attachments=[{'filename': f'{quote_no}.pdf', 'content': quotation_pdf(q), 'mime': 'application/pdf'}])
    if res.get('ok'):
        set_quotation_status(quote_no, 'Submitted')
    return {**res, 'recipient': to}


def email_proforma(pi_no, recipient=None, actor='system'):
    from services.email_service import send_email
    from services.q2c_pdf import proforma_pdf
    pi = get_pi(pi_no)
    if not pi:
        raise ValueError('Proforma not found')
    to = (recipient or _customer_email(pi.get('customer_name')) or '').strip()
    if not to:
        raise ValueError('No recipient email. Pass a recipient or add the customer email in Contacts.')
    res = send_email(
        to, f'Proforma Invoice {pi_no} from Quench Chargers',
        f"Dear {pi.get('customer_name') or 'Customer'},\n\nPlease find attached proforma invoice {pi_no} for payment.\n\nRegards,\nQuench Chargers",
        attachments=[{'filename': f'{pi_no}.pdf', 'content': proforma_pdf(pi), 'mime': 'application/pdf'}])
    if res.get('ok'):
        mark_pi_sent(pi_no)
    return {**res, 'recipient': to}


def email_invoice(invoice_no, recipient=None, actor='system'):
    from services.email_service import send_email
    from services.q2c_pdf import invoice_pdf
    iv = get_invoice(invoice_no)
    if not iv:
        raise ValueError('Invoice not found')
    to = (recipient or _customer_email(iv.get('customer_name')) or '').strip()
    if not to:
        raise ValueError('No recipient email. Pass a recipient or add the customer email in Contacts.')
    res = send_email(
        to, f'Tax Invoice {invoice_no} from Quench Chargers',
        f"Dear {iv.get('customer_name') or 'Customer'},\n\nPlease find attached tax invoice {invoice_no}. PO: {iv.get('po_number') or '-'}.\n\nRegards,\nQuench Chargers",
        attachments=[{'filename': f'{invoice_no}.pdf', 'content': invoice_pdf(iv), 'mime': 'application/pdf'}])
    if res.get('ok'):
        mark_invoice_sent(invoice_no)
    return {**res, 'recipient': to}
