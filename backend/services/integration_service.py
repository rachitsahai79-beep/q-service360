"""External charger-master integration (PULL).

Fetches charger records from another system's API and upserts them into
charger_master. Configuration lives in admin_config (editable via Admin →
Configuration):

    charger_sync_url             - external API endpoint returning charger JSON
    charger_sync_token           - Bearer token sent as Authorization header
    charger_sync_webhook_secret  - shared secret for the inbound webhook

The external response may be a bare JSON array or an object with a
'chargers' / 'data' / 'results' list. Edit map_external_charger() to match
the source system's field names.
"""
import json
import urllib.request
import urllib.error
from database.db import query, execute, now
from services.cmc_service import upsert_charger


def _cfg(key, default=''):
    r = query('SELECT config_value FROM admin_config WHERE config_key=?', (key,))
    return (r[0]['config_value'] if r and r[0]['config_value'] is not None else default)


def fetch_external_chargers(timeout=20):
    """GET the configured external API and return a list of raw records."""
    url = (_cfg('charger_sync_url') or '').strip()
    if not url:
        raise ValueError('charger_sync_url is not configured (Admin → Configuration)')
    token = (_cfg('charger_sync_token') or '').strip()
    req = urllib.request.Request(url, headers={'Accept': 'application/json'})
    if token:
        req.add_header('Authorization', f'Bearer {token}')
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode('utf-8')
    except urllib.error.HTTPError as e:
        raise ValueError(f'External API returned HTTP {e.code}')
    except urllib.error.URLError as e:
        raise ValueError(f'Could not reach external API: {e.reason}')
    data = json.loads(raw)
    if isinstance(data, dict):
        data = data.get('chargers') or data.get('data') or data.get('results') or []
    return data if isinstance(data, list) else []


def map_external_charger(ext):
    """Map ONE external record -> charger_master fields.

    ↓↓↓  EDIT the source keys on the right to match your external system  ↓↓↓
    Each field tries several common key spellings and takes the first present.
    """
    def g(*keys):
        for k in keys:
            if k in ext and ext[k] not in (None, ''):
                return ext[k]
        return ''
    return {
        'ocpp_id':           g('ocpp_id', 'ocppId', 'charge_point_id', 'chargePointId', 'id'),
        'charger_serial_no': g('charger_serial_no', 'serial_no', 'serialNumber'),
        'customer_name':     g('customer_name', 'customer', 'endCustomer', 'end_customer_name'),
        'cpo_oem':           g('cpo_oem', 'cpo', 'oem', 'operator'),
        'city':              g('city', 'town', 'City/Town'),
        'state':             g('state', 'State'),
        'capacity_kw':       g('capacity_kw', 'capacity', 'powerKw', 'power'),
        'charger_type':      g('charger_type', 'connectorType', 'type'),
        'latitude':          g('latitude', 'lat'),
        'longitude':         g('longitude', 'lng', 'lon'),
        'noc_activated':     g('noc_activated', 'activated', 'online'),
        'cmc_status':        g('cmc_status', 'cmcStatus'),
        'cmc_start_date':    g('cmc_start_date', 'cmcStart'),
        'cmc_end_date':      g('cmc_end_date', 'cmcEnd'),
    }


def _apply_records(records, actor):
    created = updated = failed = 0
    errors = []
    for i, ext in enumerate(records):
        try:
            m = map_external_charger(ext) if isinstance(ext, dict) else {}
            ocpp = (str(m.get('ocpp_id') or '')).strip()
            if not ocpp:
                failed += 1
                errors.append({'index': i, 'error': 'missing ocpp_id'})
                continue
            existing = query('SELECT id FROM charger_master WHERE ocpp_id=?', (ocpp,))
            upsert_charger(m, actor=actor)
            if existing:
                updated += 1
            else:
                created += 1
        except Exception as e:
            failed += 1
            errors.append({'index': i, 'error': str(e)})
    _record_last_run(f'{created} created, {updated} updated, {failed} failed', actor)
    return {'fetched': len(records), 'created': created, 'updated': updated,
            'failed': failed, 'errors': errors[:50]}


def _record_last_run(summary, actor):
    try:
        if query("SELECT id FROM admin_config WHERE config_key='charger_sync_last_run'"):
            execute("UPDATE admin_config SET config_value=?, updated_by=?, updated_at=? WHERE config_key='charger_sync_last_run'",
                    (summary, actor, now()))
        else:
            execute("INSERT INTO admin_config(config_key,config_value,config_type,description,updated_by,updated_at) VALUES('charger_sync_last_run',?,?,?,?,?)",
                    (summary, 'text', 'Last charger sync result', actor, now()))
    except Exception:
        pass


def sync_chargers(actor='integration'):
    """PULL: fetch from the external API and upsert into charger_master."""
    return _apply_records(fetch_external_chargers(), actor)


def upsert_external_list(records, actor='webhook'):
    """PUSH variant: apply records supplied directly (e.g. in a webhook body)."""
    return _apply_records(records or [], actor)
