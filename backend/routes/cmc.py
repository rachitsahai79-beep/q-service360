from flask import Blueprint, request, jsonify, session, Response
from middleware.auth import require_login
from services.cmc_service import (
    get_dashboard, get_chargers, upsert_charger,
    upsert_payment, process_combined_upload, get_renewal_due
)
from database.db import query, execute, now, audit
import csv, io, json

bp = Blueprint('cmc', __name__, url_prefix='/api/cmc')


def _paginate(rows, page, page_size):
    total = len(rows)
    start = (page - 1) * page_size
    pages = (total + page_size - 1) // page_size if page_size else 1
    return {'data': rows[start:start + page_size], 'total': total,
            'page': page, 'page_size': page_size, 'pages': pages}


def _page_args(default_size=50, max_size=500):
    """Return (page, page_size) or raise ValueError. page is None if not paginating."""
    raw = request.args.get('page')
    if raw is None:
        return None, None
    page = max(1, int(raw))
    page_size = max(1, min(int(request.args.get('page_size', default_size)), max_size))
    return page, page_size


@bp.get('/dashboard')
@require_login
def dashboard():
    return jsonify(get_dashboard())


@bp.get('/dashboard/summary')
@require_login
def dashboard_summary():
    from services.cmc_service import get_payment_summary
    return jsonify(get_payment_summary())


@bp.get('/chargers')
@require_login
def chargers():
    filters = {
        'customer':   request.args.get('customer'),
        'cmc_status': request.args.get('cmc_status'),
        'city':       request.args.get('city'),
        'state':      request.args.get('state'),
    }
    rows = get_chargers({k: v for k, v in filters.items() if v})
    try:
        page, page_size = _page_args()
    except ValueError:
        return jsonify(error='page and page_size must be integers'), 400
    if page is None:
        return jsonify(rows)  # backward-compatible: full array
    return jsonify(_paginate(rows, page, page_size))


@bp.get('/chargers/<ocpp_id>')
@require_login
def charger_detail(ocpp_id):
    rows = query('SELECT * FROM charger_master WHERE ocpp_id=?', (ocpp_id,))
    if not rows:
        return jsonify(error='Not found'), 404
    charger = dict(rows[0])
    charger['payments'] = query(
        'SELECT * FROM cmc_payments WHERE ocpp_id=? ORDER BY created_at DESC', (ocpp_id,))
    charger['tickets'] = query(
        'SELECT * FROM tickets WHERE ocpp_id=? ORDER BY created_at DESC LIMIT 5', (ocpp_id,))
    return jsonify(charger)


@bp.post('/chargers')
@require_login
def create_charger():
    data = request.get_json(force=True)
    try:
        ocpp_id = upsert_charger(data, actor=session.get('username', 'system'))
        audit(session.get('username', 'system'), 'UPSERT', 'charger_master',
              record_id=ocpp_id, ip_address=request.remote_addr)
        return jsonify(ok=True, ocpp_id=ocpp_id)
    except ValueError as e:
        return jsonify(error=str(e)), 400


@bp.put('/chargers/<ocpp_id>/exclude')
@require_login
def exclude_charger(ocpp_id):
    data = request.get_json(force=True)
    excluded = data.get('excluded', False)
    reason = (data.get('reason') or '').strip()

    if excluded:
        execute(
            'UPDATE charger_master SET excluded_from_cmc=1, excluded_reason=?, excluded_date=? WHERE ocpp_id=?',
            (reason, now(), ocpp_id)
        )
    else:
        execute(
            'UPDATE charger_master SET excluded_from_cmc=0, excluded_reason=NULL, excluded_date=NULL WHERE ocpp_id=?',
            (ocpp_id,)
        )
    audit(session.get('username', 'system'),
          'EXCLUDE' if excluded else 'INCLUDE', 'charger_master',
          record_id=ocpp_id, new_value={'reason': reason} if excluded else None,
          ip_address=request.remote_addr)

    rows = query('SELECT * FROM charger_master WHERE ocpp_id=?', (ocpp_id,))
    return jsonify(rows[0] if rows else {'error': 'Not found'}), 200 if rows else 404


@bp.get('/payments')
@require_login
def payments():
    status = request.args.get('status')
    where, params = [], []
    if status:
        where.append('payment_status=?')
        params.append(status)
    wsql = (' WHERE ' + ' AND '.join(where)) if where else ''
    try:
        page, page_size = _page_args()
    except ValueError:
        return jsonify(error='page and page_size must be integers'), 400
    if page is None:
        rows = query(
            f'SELECT * FROM cmc_payments{wsql} ORDER BY created_at DESC LIMIT 200', params)
        return jsonify(rows)  # backward-compatible: array
    total = query(f'SELECT COUNT(*) AS n FROM cmc_payments{wsql}', params)[0]['n']
    offset = (page - 1) * page_size
    rows = query(
        f'SELECT * FROM cmc_payments{wsql} ORDER BY created_at DESC LIMIT ? OFFSET ?',
        params + [page_size, offset])
    pages = (total + page_size - 1) // page_size if page_size else 1
    return jsonify(data=rows, total=total, page=page, page_size=page_size, pages=pages)


@bp.post('/payments')
@require_login
def create_payment():
    data = request.get_json(force=True)
    try:
        rid = upsert_payment(data, actor=session.get('username', 'system'))
        audit(session.get('username', 'system'), 'UPSERT', 'cmc_payments',
              record_id=rid, ip_address=request.remote_addr)
        return jsonify(ok=True, id=rid)
    except ValueError as e:
        return jsonify(error=str(e)), 400


@bp.post('/payments/<int:payment_id>/edit')
@require_login
def edit_payment(payment_id):
    data = request.get_json(force=True)

    rows = query('SELECT * FROM cmc_payments WHERE id=?', (payment_id,))
    if not rows:
        return jsonify(error='Payment not found'), 404

    updates = {}
    editable_fields = [
        'customer_invoice_no', 'invoice_amount', 'received_amount', 'pending_amount',
        'cmc_start_date', 'cmc_end_date', 'payment_status', 'payment_date', 'payment_mode',
        'payment_reference', 'remarks'
    ]
    for f in editable_fields:
        if f in data and data[f] is not None:
            updates[f] = data[f]

    if updates:
        updates['updated_at'] = now()
        set_clause = ','.join(f'{k}=?' for k in updates.keys())
        execute(
            f'UPDATE cmc_payments SET {set_clause} WHERE id=?',
            list(updates.values()) + [payment_id]
        )
        audit(session.get('username', 'system'), 'EDIT', 'cmc_payments',
              record_id=payment_id, new_value=updates, ip_address=request.remote_addr)

    updated = query('SELECT * FROM cmc_payments WHERE id=?', (payment_id,))
    return jsonify(updated[0] if updated else {'error': 'Not found'})


@bp.get('/renewal-due')
@require_login
def renewal_due():
    try:
        days = int(request.args.get('days', 30))
    except (TypeError, ValueError):
        return jsonify(error='days must be an integer'), 400
    return jsonify(get_renewal_due(days))


@bp.post('/combined-upload')
@require_login
def combined_upload():
    if 'file' not in request.files:
        return jsonify(error='No file uploaded'), 400
    f = request.files['file']
    if not f.filename.lower().endswith('.csv'):
        return jsonify(error='Only CSV files accepted'), 400

    content = f.read().decode('utf-8-sig')
    reader = csv.DictReader(io.StringIO(content))
    rows = [dict(r) for r in reader]

    if not rows:
        return jsonify(error='Empty file'), 400

    actor = session.get('username', 'system')
    result = process_combined_upload(rows, actor)

    execute(
        '''INSERT INTO cmc_upload_logs
           (file_name, uploaded_by, total_rows, success_rows, failed_rows, error_details)
           VALUES (?,?,?,?,?,?)''',
        (f.filename, actor, len(rows),
         result['success'], result['failed'], json.dumps(result['errors']))
    )
    audit(actor, 'UPLOAD', 'cmc_payments', record_id=f.filename,
          new_value={'total': len(rows), 'success': result['success'], 'failed': result['failed']},
          ip_address=request.remote_addr)
    return jsonify(result)


@bp.get('/upload-logs')
@require_login
def upload_logs():
    rows = query('SELECT * FROM cmc_upload_logs ORDER BY uploaded_at DESC LIMIT 50')
    return jsonify(rows)


@bp.get('/contracts')
@require_login
def contracts():
    rows = query('SELECT * FROM cmc_contracts ORDER BY end_date')
    return jsonify(rows)


@bp.get('/csv-template')
@require_login
def csv_template():
    """Download a CSV template with all supported columns + one example row."""
    from services.cmc_service import CSV_TEMPLATE_COLUMNS, CSV_TEMPLATE_EXAMPLE
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(CSV_TEMPLATE_COLUMNS)
    writer.writerow([CSV_TEMPLATE_EXAMPLE.get(c, '') for c in CSV_TEMPLATE_COLUMNS])
    output.seek(0)
    return Response(
        output.getvalue(),
        mimetype='text/csv',
        headers={'Content-Disposition': 'attachment; filename=cmc_upload_template.csv'}
    )


@bp.post('/check-auto-tickets')
@require_login
def check_auto_tickets_route():
    from services.cmc_service import check_auto_tickets
    result = check_auto_tickets()
    return jsonify(result)
