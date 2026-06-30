from flask import Blueprint, request, jsonify
from middleware.auth import require_login
from database.db import query

bp = Blueprint('monitoring', __name__, url_prefix='/api/monitoring')


def _server_metrics():
    try:
        import psutil
        cpu  = psutil.cpu_percent(interval=0.1)
        mem  = psutil.virtual_memory()
        disk = psutil.disk_usage('/')
        return {
            'cpu_percent':  round(cpu, 1),
            'mem_percent':  round(mem.percent, 1),
            'mem_used_gb':  round(mem.used/1e9, 2),
            'mem_total_gb': round(mem.total/1e9, 2),
            'disk_percent': round(disk.percent, 1),
            'disk_used_gb': round(disk.used/1e9, 2),
            'disk_total_gb':round(disk.total/1e9, 2),
        }
    except Exception:
        return {'cpu_percent':0,'mem_percent':0,'mem_used_gb':0,'mem_total_gb':0,
                'disk_percent':0,'disk_used_gb':0,'disk_total_gb':0}


@bp.get('/overview')
@require_login
def overview():
    metrics        = _server_metrics()
    charger_total  = query('SELECT COUNT(*) AS n FROM charger_master')[0]['n']
    charger_online = query("SELECT COUNT(*) AS n FROM charger_master WHERE noc_activated='Yes'")[0]['n']
    open_tickets   = query("SELECT COUNT(*) AS n FROM tickets WHERE status='Open'")[0]['n']
    critical_tix   = query("SELECT COUNT(*) AS n FROM tickets WHERE status='Open' AND priority='High'")[0]['n']
    return jsonify({**metrics, 'charger_total':charger_total, 'charger_online':charger_online,
                    'open_tickets':open_tickets, 'critical_tickets':critical_tix})


@bp.get('/alerts')
@require_login
def alerts():
    status = request.args.get('status')
    where, params = ['1=1'], []
    if status: where.append('status=?'); params.append(status)
    return jsonify(query(
        f'SELECT * FROM tickets WHERE {" AND ".join(where)} ORDER BY created_at DESC LIMIT 200', params))


@bp.get('/chargers')
@require_login
def charger_health():
    return jsonify(query("""
        SELECT c.ocpp_id, c.customer_name, c.city, c.state,
               c.cmc_status, c.noc_activated, c.warranty_status,
               (SELECT COUNT(*) FROM tickets t WHERE t.ocpp_id=c.ocpp_id AND t.status='Open') AS open_tickets
        FROM charger_master c ORDER BY c.customer_name LIMIT 200
    """))
