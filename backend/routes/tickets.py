from flask import Blueprint, request, jsonify, session
from database.db import query, execute, now, audit
from middleware.auth import require_login, require_role
from permissions import permissions_for_role
import uuid, datetime

bp = Blueprint('tickets', __name__, url_prefix='/api/tickets')

VALID_STATUSES = {'Open', 'In Progress', 'Resolved', 'Closed'}


@bp.post('')
@require_login
def create_ticket():
    data = request.get_json(force=True)

    title = (data.get('title') or '').strip()
    description = (data.get('description') or '').strip()
    if not title or not description:
        return jsonify(error='title and description required'), 400

    ticket_no = str(uuid.uuid4())[:12].upper()

    execute(
        '''INSERT INTO tickets
           (ticket_no, ocpp_id, customer_name, title, description, priority, status, assigned_to, created_by, ticket_type)
           VALUES (?,?,?,?,?,?,?,?,?,?)''',
        (ticket_no, data.get('ocpp_id'), data.get('customer_name'), title, description,
         data.get('priority', 'Medium'), 'Open', data.get('assigned_to'),
         session.get('username', 'system'), 'Manual')
    )
    audit(session.get('username', 'system'), 'CREATE', 'tickets',
          record_id=ticket_no, new_value={'title': title, 'priority': data.get('priority', 'Medium')},
          ip_address=request.remote_addr)

    created = query('SELECT * FROM tickets WHERE ticket_no=?', (ticket_no,))
    return jsonify(created[0] if created else {'error': 'Failed to create'})


@bp.get('')
@require_login
def list_tickets():
    status      = request.args.get('status')
    ticket_type = request.args.get('type')
    ocpp_id     = request.args.get('ocpp_id')

    where, params = ['1=1'], []
    if status:
        where.append('status=?')
        params.append(status)
    if ticket_type:
        where.append('ticket_type=?')
        params.append(ticket_type)
    if ocpp_id:
        where.append('ocpp_id=?')
        params.append(ocpp_id)
    if request.args.get('archived') == '1':
        where.append('COALESCE(archived,0)=1')
    elif request.args.get('include_archived') != '1':
        where.append('COALESCE(archived,0)=0')

    rows = query(
        f'SELECT * FROM tickets WHERE {" AND ".join(where)} ORDER BY created_at DESC LIMIT 200',
        params
    )
    return jsonify(rows)


@bp.put('/<ticket_no>')
@require_login
def update_ticket(ticket_no):
    data = request.get_json(force=True)

    rows = query('SELECT * FROM tickets WHERE ticket_no=?', (ticket_no,))
    if not rows:
        return jsonify(error='Ticket not found'), 404

    updates = {}
    editable_fields = ['status', 'priority', 'title', 'description', 'assigned_to',
                       'resolution_notes', 'task_type', 'assign_to_role']
    for f in editable_fields:
        if f in data and data[f] is not None:
            if f == 'status' and data[f] not in VALID_STATUSES:
                return jsonify(error=f'Invalid status. Must be one of: {", ".join(sorted(VALID_STATUSES))}'), 400
            updates[f] = data[f]

    if updates:
        updates['updated_at'] = now()
        set_clause = ','.join(f'{k}=?' for k in updates.keys())
        execute(
            f'UPDATE tickets SET {set_clause} WHERE ticket_no=?',
            list(updates.values()) + [ticket_no]
        )
        audit(session.get('username', 'system'), 'UPDATE', 'tickets',
              record_id=ticket_no, new_value=updates, ip_address=request.remote_addr)

    updated = query('SELECT * FROM tickets WHERE ticket_no=?', (ticket_no,))
    return jsonify(updated[0] if updated else {'error': 'Not found'})


# Keep old endpoint for backward compatibility
@bp.post('/<ticket_no>/status')
@require_login
def update_status(ticket_no):
    data       = request.get_json(force=True)
    new_status = (data.get('status') or '').strip()
    comment    = (data.get('comment') or '').strip()

    if new_status not in VALID_STATUSES:
        return jsonify(error=f'Invalid status. Must be one of: {", ".join(sorted(VALID_STATUSES))}'), 400

    rows = query('SELECT id, status FROM tickets WHERE ticket_no=?', (ticket_no,))
    if not rows:
        return jsonify(error='Ticket not found'), 404

    old_status = rows[0]['status']
    execute(
        'UPDATE tickets SET status=?, updated_at=? WHERE ticket_no=?',
        (new_status, now(), ticket_no)
    )

    if comment:
        execute(
            '''INSERT INTO workweave_comments
               (object_type, object_key, comment_text, old_status, new_status, created_by)
               VALUES (?,?,?,?,?,?)''',
            ('ticket', ticket_no, comment, old_status, new_status,
             session.get('username', 'system'))
        )
    audit(session.get('username', 'system'), 'STATUS_CHANGE', 'tickets',
          record_id=ticket_no, old_value=old_status, new_value=new_status,
          ip_address=request.remote_addr)

    updated = query('SELECT * FROM tickets WHERE ticket_no=?', (ticket_no,))
    return jsonify(updated[0])


@bp.get('/<ticket_no>')
@require_login
def get_ticket(ticket_no):
    rows = query('SELECT * FROM tickets WHERE ticket_no=?', (ticket_no,))
    if not rows:
        return jsonify(error='Ticket not found'), 404
    t = dict(rows[0])
    fu = query('SELECT * FROM ticket_followups WHERE ticket_no=? ORDER BY followup_no DESC', (ticket_no,))
    t['followups'] = fu
    t['latest_followup_no'] = fu[0]['followup_no'] if fu else 0
    t['last_followup'] = fu[0] if fu else None
    return jsonify(t)


@bp.post('/<ticket_no>/followup')
@require_login
def ticket_followup(ticket_no):
    if not query('SELECT id FROM tickets WHERE ticket_no=?', (ticket_no,)):
        return jsonify(error='Ticket not found'), 404
    data = request.get_json(force=True)
    remarks = (data.get('remarks') or '').strip()
    if not remarks:
        return jsonify(error='Follow-up remarks required'), 400
    today = datetime.date.today().isoformat()
    if query("SELECT id FROM ticket_followups WHERE ticket_no=? AND substr(created_at,1,10)=?", (ticket_no, today)):
        return jsonify(error='A follow-up has already been captured for this ticket today'), 409
    last = query('SELECT COALESCE(MAX(followup_no),0) AS n FROM ticket_followups WHERE ticket_no=?', (ticket_no,))[0]['n']
    no = last + 1
    execute('INSERT INTO ticket_followups(ticket_no,followup_no,remarks,created_by,created_at) VALUES(?,?,?,?,?)',
            (ticket_no, no, remarks, session.get('username', 'system'), now()))
    audit(session.get('username', 'system'), 'FOLLOWUP', 'tickets', record_id=ticket_no,
          new_value={'followup_no': no}, ip_address=request.remote_addr)
    return jsonify(ok=True, followup_no=no)


def _can_save_payment():
    role = session.get('role', '')
    if role == 'Admin':
        return True
    p = permissions_for_role(role).get('cmc', {})
    return bool(p.get('create') or p.get('edit'))


@bp.post('/<ticket_no>/cmc-payment')
@require_login
def ticket_cmc_payment(ticket_no):
    if not _can_save_payment():
        return jsonify(error='Only Admin and CMC roles can save payment details'), 403
    rows = query('SELECT * FROM tickets WHERE ticket_no=?', (ticket_no,))
    if not rows:
        return jsonify(error='Ticket not found'), 404
    ticket = rows[0]
    ocpp_id = ticket.get('ocpp_id')
    if not ocpp_id:
        return jsonify(error='Ticket has no linked charger (ocpp_id) to apply payment to'), 400
    data = request.get_json(force=True)
    amount = float(data.get('amount_received') or 0)
    ref = (data.get('payment_reference') or '').strip()
    new_start = (data.get('new_cmc_start') or '').strip()
    new_end = (data.get('new_cmc_end') or '').strip()
    invoice_no = ref or f'TKT-{ticket_no}'
    pay = {
        'invoice_no': invoice_no, 'ocpp_id': ocpp_id,
        'invoice_amount': data.get('invoice_amount') or amount,
        'received_amount': amount,
        'payment_mode': (data.get('payment_source') or ''),
        'payment_reference': ref, 'payment_date': now(), 'due_date': new_end,
        'remarks': f"Ticket {ticket_no} | {data.get('purpose','')} | {data.get('payment_type','')}",
    }
    from services.cmc_service import upsert_payment
    try:
        pid = upsert_payment(pay, actor=session.get('username', 'system'))
    except ValueError as e:
        return jsonify(error=str(e)), 400
    sets, vals = [], []
    if new_start:
        sets.append('cmc_start_date=?'); vals.append(new_start)
    if new_end:
        sets.append('cmc_end_date=?'); vals.append(new_end)
        sets.append("cmc_status='Active'")
    if sets:
        sets.append('updated_at=?'); vals.append(now()); vals.append(ocpp_id)
        execute(f'UPDATE charger_master SET {", ".join(sets)} WHERE ocpp_id=?', vals)
    audit(session.get('username', 'system'), 'CMC_PAYMENT', 'tickets', record_id=ticket_no,
          new_value={'payment_id': pid, 'amount': amount, 'new_end': new_end},
          ip_address=request.remote_addr)
    return jsonify(ok=True, payment_id=pid, message='Payment recorded and CMC dates updated')


@bp.post('/archive')
@require_role('Admin')
def archive_tickets():
    data = request.get_json(force=True)
    nos = data.get('ticket_nos') or []
    if not isinstance(nos, list) or not nos:
        return jsonify(error='ticket_nos list required'), 400
    archived = skipped = 0
    for tn in nos:
        r = query('SELECT status FROM tickets WHERE ticket_no=?', (tn,))
        if not r or r[0]['status'] != 'Closed':
            skipped += 1
            continue
        execute('UPDATE tickets SET archived=1, archived_at=?, archived_by=? WHERE ticket_no=?',
                (now(), session.get('username', 'system'), tn))
        archived += 1
    audit(session.get('username', 'system'), 'ARCHIVE', 'tickets',
          new_value={'count': archived}, ip_address=request.remote_addr)
    return jsonify(ok=True, archived=archived, skipped=skipped)
