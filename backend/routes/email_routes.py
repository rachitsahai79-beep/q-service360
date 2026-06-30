from flask import Blueprint, request, jsonify
from middleware.auth import require_login
from database.db import query, execute, now
from services.email_service import get_settings, send_email

bp = Blueprint('email', __name__, url_prefix='/api/email')


@bp.get('/settings')
@require_login
def get_email_settings():
    s = get_settings()
    if s and s.get('app_password'):
        s = dict(s); s['app_password'] = '••••••••'
    return jsonify(s or {})


@bp.put('/settings')
@require_login
def save_email_settings():
    data = request.get_json(force=True)
    existing = query('SELECT id FROM email_settings LIMIT 1')
    fields = ['smtp_server','smtp_port','sender_email','sender_name','reply_to','use_tls',
              'enabled','max_per_hour','max_per_minute','max_retry_attempts',
              'digest_enabled','digest_frequency','digest_time','digest_timezone','digest_recipients']
    if data.get('app_password') and data['app_password'] != '••••••••':
        # Strip the spaces Gmail shows in displayed App Passwords (e.g.
        # "wdef jysz qpkf izae") so the DB stores the clean 16-char value.
        data['app_password'] = ''.join(str(data['app_password']).split())
        fields.append('app_password')
    row = {f: data[f] for f in fields if f in data}
    if existing:
        set_clause = ','.join(f'{k}=?' for k in row)
        execute(f'UPDATE email_settings SET {set_clause},updated_at=? WHERE id=?',
                list(row.values()) + [now(), existing[0]['id']])
    else:
        cols = list(row.keys())
        execute(f'INSERT INTO email_settings({",".join(cols)}) VALUES({",".join("?" for _ in cols)})',
                list(row.values()))
    return jsonify(ok=True)


@bp.post('/test')
@require_login
def send_test():
    data      = request.get_json(force=True)
    recipient = (data.get('recipient') or '').strip()
    if not recipient:
        return jsonify(ok=False, error='Recipient email required'), 400
    settings = get_settings()
    if not settings:
        return jsonify(ok=False, error='Email settings not configured. Go to Email Notifications and save SMTP settings first.'), 400
    try:
        result = send_email(
            recipient,
            'Q-Service360 Test Email',
            f'This is a test email from Q-Service360.\n\nIf you received this, SMTP is configured correctly.\n\nSent to: {recipient}',
            settings
        )
        return jsonify(result)
    except Exception as e:
        return jsonify(ok=False, error=f'Server error: {str(e)}')


@bp.get('/events')
@require_login
def get_events():
    return jsonify(query('SELECT * FROM email_event_settings ORDER BY module, event_label'))


@bp.put('/events/<event_key>')
@require_login
def update_event(event_key):
    data = request.get_json(force=True)
    rows = query('SELECT id FROM email_event_settings WHERE event_key=?', (event_key,))
    if not rows: return jsonify(error='Event not found'), 404
    execute('UPDATE email_event_settings SET enabled=?,template_name=?,updated_at=? WHERE event_key=?',
            (int(data.get('enabled',1)), data.get('template_name',''), now(), event_key))
    return jsonify(ok=True)


@bp.post('/digest')
@require_login
def send_digest():
    """Build and send the digest now (manual trigger)."""
    from services.email_service import build_and_send_digest
    result = build_and_send_digest()
    status = 200 if (result.get('ok') or result.get('sent', 0)) else 400
    return jsonify(result), status


@bp.get('/outbox')
@require_login
def outbox():
    return jsonify(query('SELECT * FROM email_outbox ORDER BY created_at DESC LIMIT 100'))
