from flask import Blueprint, request, jsonify, session
from middleware.auth import require_role
from database.db import query, audit
from services.integration_service import sync_chargers, upsert_external_list

bp = Blueprint('integration', __name__, url_prefix='/api/integration')


@bp.post('/chargers/sync')
@require_role('Admin')
def sync_now():
    """Manual PULL: fetch from the external API and upsert chargers."""
    try:
        res = sync_chargers(actor=session.get('username', 'admin'))
    except Exception as e:
        return jsonify(ok=False, error=str(e)), 400
    audit(session.get('username', 'admin'), 'SYNC', 'charger_master',
          new_value=res, ip_address=request.remote_addr)
    return jsonify(ok=True, **res)


@bp.get('/chargers/status')
@require_role('Admin')
def status():
    url = query("SELECT config_value FROM admin_config WHERE config_key='charger_sync_url'")
    last = query("SELECT config_value, updated_at FROM admin_config WHERE config_key='charger_sync_last_run'")
    return jsonify(
        configured=bool(url and (url[0]['config_value'] or '').strip()),
        last_run=(last[0]['config_value'] if last else None),
        last_run_at=(last[0]['updated_at'] if last else None),
    )


@bp.post('/chargers/webhook')
def webhook():
    """Inbound real-time trigger. Secured by a shared secret header.

    Exempt from the session/permission hook (see permissions._EXEMPT_PREFIXES).
    If the body contains a 'chargers' list, those records are applied directly
    (push); otherwise a PULL from the configured external API is triggered.
    """
    row = query("SELECT config_value FROM admin_config WHERE config_key='charger_sync_webhook_secret'")
    secret = (row[0]['config_value'] if row else '') or ''
    if not secret or request.headers.get('X-Webhook-Secret', '') != secret:
        return jsonify(error='Unauthorised'), 401
    body = request.get_json(silent=True) or {}
    try:
        if isinstance(body.get('chargers'), list):
            res = upsert_external_list(body['chargers'], actor='webhook')
        else:
            res = sync_chargers(actor='webhook')
    except Exception as e:
        return jsonify(ok=False, error=str(e)), 400
    audit('webhook', 'SYNC', 'charger_master', new_value=res, ip_address=request.remote_addr)
    return jsonify(ok=True, **res)
