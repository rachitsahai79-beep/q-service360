from flask import Blueprint, request, jsonify, session
from middleware.auth import require_login
from database.db import query, execute, now, audit

bp = Blueprint('map', __name__, url_prefix='/api/map')


@bp.get('/chargers')
@require_login
def map_chargers():
    rows = query("""
        SELECT c.ocpp_id, c.charger_serial_no, c.customer_name, c.cpo_oem,
               c.address, c.city, c.state, c.zone, c.pin_code,
               c.latitude, c.longitude, c.capacity_kw, c.charger_type,
               c.cmc_status, c.cmc_start_date, c.cmc_end_date,
               c.warranty_status, c.warranty_valid_till,
               c.noc_activated, c.spoc_name,
               c.last_pm_date, c.next_pm_date,
               (SELECT COUNT(*) FROM tickets t
                WHERE t.ocpp_id = c.ocpp_id AND t.status = 'Open') AS open_ticket_count
        FROM charger_master c
        ORDER BY c.customer_name
    """)
    return jsonify(rows)


@bp.get('/missing-coordinates')
@require_login
def missing_coordinates():
    rows = query("""
        SELECT ocpp_id, charger_serial_no, customer_name, city, state, address,
               latitude, longitude
        FROM charger_master
        WHERE latitude IS NULL OR longitude IS NULL
           OR latitude = 0 OR longitude = 0
        ORDER BY customer_name
    """)
    return jsonify(rows)


@bp.post('/update-coordinates')
@require_login
def update_coordinates():
    data    = request.get_json(force=True)
    ocpp_id = (data.get('ocpp_id') or '').strip()
    lat     = data.get('latitude')
    lng     = data.get('longitude')
    if not ocpp_id:
        return jsonify(error='ocpp_id required'), 400
    try:
        lat = float(lat)
        lng = float(lng)
    except (TypeError, ValueError):
        return jsonify(error='latitude and longitude must be numbers'), 400
    rows = query('SELECT id FROM charger_master WHERE ocpp_id=?', (ocpp_id,))
    if not rows:
        return jsonify(error='Charger not found'), 404
    execute(
        'UPDATE charger_master SET latitude=?, longitude=?, updated_at=? WHERE ocpp_id=?',
        (lat, lng, now(), ocpp_id)
    )
    audit(session.get('username', 'system'), 'UPDATE_COORDS', 'charger_master',
          record_id=ocpp_id, new_value={'latitude': lat, 'longitude': lng},
          ip_address=request.remote_addr)
    return jsonify(ok=True, ocpp_id=ocpp_id, latitude=lat, longitude=lng)
