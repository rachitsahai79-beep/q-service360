import datetime
from database.db import query, execute, now


# ── CHARGER MASTER ─────────────────────────────────────────────────────────

CHARGER_FIELDS = [
    'ocpp_id','charger_serial_no','customer_name','cpo_oem','end_customer',
    'address','city','state','zone','pin_code','latitude','longitude',
    'capacity_kw','charger_type','access_type','city_type',
    'commissioning_date','warranty_valid_till','warranty_status',
    'cmc_status','cmc_start_date','cmc_end_date',
    'sales_price','cmc_cost','noc_activated','spoc_name',
    'last_pm_date','next_pm_date','remarks'
]


def upsert_charger(row: dict, actor: str = 'system') -> str:
    """Insert or update charger_master. Returns ocpp_id."""
    ocpp_id = (row.get('ocpp_id') or '').strip()
    if not ocpp_id:
        raise ValueError('ocpp_id is required')

    existing = query('SELECT id FROM charger_master WHERE ocpp_id=?', (ocpp_id,))
    fields = {k: row[k] for k in CHARGER_FIELDS if k in row and row[k] is not None and row[k] != ''}

    if existing:
        set_clause = ', '.join(f'{k}=?' for k in fields if k != 'ocpp_id')
        vals = [fields[k] for k in fields if k != 'ocpp_id'] + [now(), ocpp_id]
        execute(f'UPDATE charger_master SET {set_clause}, updated_at=? WHERE ocpp_id=?', vals)
    else:
        cols = list(fields.keys())
        placeholders = ','.join('?' for _ in cols)
        execute(
            f'INSERT INTO charger_master({",".join(cols)}) VALUES({placeholders})',
            [fields[c] for c in cols]
        )
    return ocpp_id


# ── PAYMENT RULES ──────────────────────────────────────────────────────────

def calc_payment_status(invoice_amount: float, received_amount: float, due_date: str) -> str:
    """Determine payment status from PRD §6.5 rules."""
    invoice_amount = float(invoice_amount or 0)
    received_amount = float(received_amount or 0)
    pending = max(0, invoice_amount - received_amount)

    if pending == 0:
        return 'Full Paid'
    if received_amount > 0:
        return 'Partial'
    # No payment — check overdue
    try:
        due = datetime.date.fromisoformat(due_date)
        if due < datetime.date.today():
            return 'Overdue'
    except (ValueError, TypeError):
        pass
    return 'Pending'


# ── CMC PAYMENTS ───────────────────────────────────────────────────────────

PAYMENT_FIELDS = [
    'invoice_no','ocpp_id','cmc_id','invoice_date','due_date',
    'invoice_amount','received_amount','payment_mode',
    'payment_reference','payment_date','remarks'
]


def upsert_payment(row: dict, actor: str = 'system') -> int:
    """Insert or update cmc_payments. Returns record id."""
    invoice_no = (row.get('invoice_no') or '').strip()
    if not invoice_no:
        raise ValueError('invoice_no is required')

    invoice_amount  = float(row.get('invoice_amount') or 0)
    received_amount = float(row.get('received_amount') or 0)
    due_date        = row.get('due_date') or ''
    pending_amount  = max(0, invoice_amount - received_amount)
    status          = calc_payment_status(invoice_amount, received_amount, due_date)

    existing = query('SELECT id FROM cmc_payments WHERE invoice_no=?', (invoice_no,))
    fields = {k: row[k] for k in PAYMENT_FIELDS if k in row and row[k] is not None and row[k] != ''}
    fields['pending_amount'] = pending_amount
    fields['payment_status'] = status

    if existing:
        set_clause = ', '.join(f'{k}=?' for k in fields if k != 'invoice_no')
        vals = [fields[k] for k in fields if k != 'invoice_no'] + [now(), invoice_no]
        execute(f'UPDATE cmc_payments SET {set_clause}, updated_at=? WHERE invoice_no=?', vals)
        return existing[0]['id']
    else:
        cols = list(fields.keys())
        return execute(
            f'INSERT INTO cmc_payments({",".join(cols)}) VALUES({",".join("?" for _ in cols)})',
            [fields[c] for c in cols]
        )


# ── COMBINED CSV UPLOAD ────────────────────────────────────────────────────

def process_combined_upload(rows: list, actor: str) -> dict:
    """
    Process combined CMC master + payment CSV rows.
    Returns {'success': int, 'failed': int, 'errors': list}.
    """
    success, failed, errors = 0, 0, []

    for i, row in enumerate(rows, start=1):
        try:
            if row.get('ocpp_id'):
                upsert_charger(row, actor)
            if row.get('invoice_no'):
                upsert_payment(row, actor)
            success += 1
        except Exception as e:
            failed += 1
            errors.append({'row': i, 'ocpp_id': row.get('ocpp_id', ''), 'error': str(e)})

    return {'success': success, 'failed': failed, 'errors': errors}


# ── DASHBOARD ─────────────────────────────────────────────────────────────

def get_dashboard() -> dict:
    total      = query('SELECT COUNT(*) AS n FROM charger_master')[0]['n']
    active     = query("SELECT COUNT(*) AS n FROM charger_master WHERE cmc_status='Active'")[0]['n']
    not_active = query("SELECT COUNT(*) AS n FROM charger_master WHERE cmc_status='Not Active'")[0]['n']
    renewal    = get_renewal_due(30)
    pending_q  = query("""
        SELECT COALESCE(SUM(pending_amount),0) AS total
        FROM cmc_payments WHERE payment_status IN ('Pending','Partial','Overdue')
    """)
    open_tickets = query("SELECT COUNT(*) AS n FROM tickets WHERE status='Open'")[0]['n']
    return {
        'total_chargers':     total,
        'active_cmc':         active,
        'not_active_cmc':     not_active,
        'renewal_due':        len(renewal),
        'pending_collection': pending_q[0]['total'],
        'open_tickets':       open_tickets,
    }


# ── RENEWAL ────────────────────────────────────────────────────────────────

def get_renewal_due(days: int = 30) -> list:
    cutoff = (datetime.date.today() + datetime.timedelta(days=days)).isoformat()
    return query(
        """SELECT ocpp_id, customer_name, cmc_end_date, cmc_status
           FROM charger_master
           WHERE cmc_end_date <= ? AND cmc_status='Active'
           ORDER BY cmc_end_date""",
        (cutoff,)
    )


# ── CHARGER LIST ───────────────────────────────────────────────────────────

def get_chargers(filters: dict = None) -> list:
    """Get chargers with optional filters, excluding excluded_from_cmc by default."""
    filters = filters or {}
    where, params = ['1=1'], []

    # Default: exclude excluded chargers unless explicitly shown
    show_excluded = filters.get('show_excluded', False)
    if not show_excluded:
        where.append('excluded_from_cmc = 0')

    if filters.get('customer'):
        where.append('customer_name LIKE ?')
        params.append(f"%{filters['customer']}%")
    if filters.get('cmc_status'):
        where.append('cmc_status = ?')
        params.append(filters['cmc_status'])
    if filters.get('city'):
        where.append('city = ?')
        params.append(filters['city'])
    if filters.get('state'):
        where.append('state = ?')
        params.append(filters['state'])

    sql = f'SELECT * FROM charger_master WHERE {" AND ".join(where)} ORDER BY created_at DESC'
    return query(sql, params)


# ── CSV TEMPLATE ───────────────────────────────────────────────────────────

CSV_TEMPLATE_COLUMNS = [
    'ocpp_id', 'charger_serial_no', 'customer_name', 'cpo_oem', 'end_customer',
    'address', 'city', 'state', 'zone', 'pin_code', 'latitude', 'longitude',
    'capacity_kw', 'charger_type', 'access_type', 'cmc_status',
    'cmc_start_date', 'cmc_end_date', 'warranty_valid_till', 'warranty_status',
    'noc_activated', 'invoice_no', 'invoice_date', 'due_date',
    'invoice_amount', 'received_amount', 'payment_mode',
    'payment_reference', 'payment_date', 'remarks',
]

CSV_TEMPLATE_EXAMPLE = {
    'ocpp_id': 'CHG-MH-001',
    'charger_serial_no': 'SN-123456',
    'customer_name': 'Mahindra Logistics',
    'cpo_oem': 'Quench',
    'end_customer': 'Mahindra',
    'address': 'Plot 12, MIDC',
    'city': 'Pune',
    'state': 'Maharashtra',
    'zone': 'West',
    'pin_code': '411001',
    'latitude': '18.5204',
    'longitude': '73.8567',
    'capacity_kw': '60',
    'charger_type': 'DC',
    'access_type': 'Private',
    'cmc_status': 'Active',
    'cmc_start_date': '01-Apr-24',
    'cmc_end_date': '31-Mar-25',
    'warranty_valid_till': '31-Mar-26',
    'warranty_status': 'Active',
    'noc_activated': 'Yes',
    'invoice_no': 'INV-2024-001',
    'invoice_date': '2024-04-01',
    'due_date': '2024-04-30',
    'invoice_amount': '45000',
    'received_amount': '45000',
    'payment_mode': 'NEFT',
    'payment_reference': 'REF123456',
    'payment_date': '2024-04-15',
    'remarks': 'Full payment received',
}


def get_csv_template_row() -> dict:
    """Return the template column headers with one example row."""
    return {col: CSV_TEMPLATE_EXAMPLE.get(col, '') for col in CSV_TEMPLATE_COLUMNS}


# ── AUTO-TICKET CREATION ───────────────────────────────────────────────────

def _next_ticket_no() -> str:
    """Generate next ticket number: TKT-YYYYMMDD-NNNN."""
    today = datetime.date.today().strftime('%Y%m%d')
    rows = query(
        "SELECT ticket_no FROM tickets WHERE ticket_no LIKE ? ORDER BY ticket_no DESC LIMIT 1",
        (f'TKT-{today}-%',)
    )
    if rows:
        last = rows[0]['ticket_no']
        seq = int(last.split('-')[-1]) + 1
    else:
        seq = 1
    return f'TKT-{today}-{seq:04d}'


def check_auto_tickets() -> dict:
    """
    Create tickets for:
      Rule A: Active chargers with CMC expiring within 30 days -> CMC_RENEWAL_DUE
      Rule B: Chargers with Overdue/Partial payments -> CMC_PAYMENT_PENDING
    Excluded chargers are always skipped.
    Returns {'created': int, 'skipped': int}.
    """
    created = skipped = 0

    # ── Rule A: CMC renewal due ────────────────────────────────────────────
    cutoff = (datetime.date.today() + datetime.timedelta(days=30)).isoformat()
    renewal_chargers = query(
        """SELECT ocpp_id, customer_name, cmc_end_date
           FROM charger_master
           WHERE cmc_status = 'Active'
             AND cmc_end_date IS NOT NULL
             AND cmc_end_date <= ?""",
        (cutoff,)
    )
    for ch in renewal_chargers:
        existing = query(
            "SELECT 1 FROM tickets WHERE ocpp_id=? AND ticket_type='CMC_RENEWAL_DUE' AND status='Open'",
            (ch['ocpp_id'],)
        )
        if existing:
            skipped += 1
            continue
        execute(
            """INSERT INTO tickets
               (ticket_no, ocpp_id, customer_name, title, description,
                ticket_type, priority, status, created_by)
               VALUES (?,?,?,?,?,?,?,?,?)""",
            (
                _next_ticket_no(),
                ch['ocpp_id'],
                ch['customer_name'] or '',
                f"CMC Renewal Due — {ch['ocpp_id']}",
                f"CMC contract expires on {ch['cmc_end_date']}. Renewal action required.",
                'CMC_RENEWAL_DUE',
                'High',
                'Open',
                'system',
            )
        )
        created += 1

    # ── Rule B: Overdue/Partial payments ──────────────────────────────────
    pending_payments = query(
        """SELECT p.ocpp_id, p.invoice_no, p.pending_amount, p.payment_status,
                  c.customer_name, c.cmc_status
           FROM cmc_payments p
           LEFT JOIN charger_master c ON c.ocpp_id = p.ocpp_id
           WHERE p.payment_status IN ('Overdue', 'Partial')
             AND (c.cmc_status IS NULL OR c.cmc_status != 'Excluded')"""
    )
    for pay in pending_payments:
        ocpp_id = pay['ocpp_id'] or 'UNKNOWN'
        existing = query(
            "SELECT 1 FROM tickets WHERE ocpp_id=? AND ticket_type='CMC_PAYMENT_PENDING' AND status='Open'",
            (ocpp_id,)
        )
        if existing:
            skipped += 1
            continue
        execute(
            """INSERT INTO tickets
               (ticket_no, ocpp_id, customer_name, title, description,
                ticket_type, priority, status, created_by)
               VALUES (?,?,?,?,?,?,?,?,?)""",
            (
                _next_ticket_no(),
                ocpp_id,
                pay['customer_name'] or '',
                f"Payment Pending — {pay['invoice_no']}",
                f"Invoice {pay['invoice_no']}: pending amount outstanding. Status: {pay.get('payment_status', '')}.",
                'CMC_PAYMENT_PENDING',
                'High',
                'Open',
                'system',
            )
        )
        created += 1

    return {'created': created, 'skipped': skipped}


# ── PAYMENT SUMMARY ────────────────────────────────────────────────────────

def get_payment_summary() -> dict:
    """Return payment status cards and need-followup count."""
    # Get config threshold
    config = query('SELECT config_value FROM admin_config WHERE config_key = "followup_days_threshold"')
    threshold = int(config[0]['config_value']) if config else 30

    # Fully paid
    fully_paid = query('''
        SELECT COUNT(*) as cnt, COALESCE(SUM(invoice_amount), 0) as amount
        FROM cmc_payments
        WHERE payment_status = 'Full Paid'
    ''')[0]

    # Overdue
    overdue = query('''
        SELECT COUNT(*) as cnt, COALESCE(SUM(pending_amount), 0) as amount
        FROM cmc_payments
        WHERE payment_status = 'Overdue' AND due_date < date('now')
    ''')[0]

    # Pending
    pending = query('''
        SELECT COUNT(*) as cnt, COALESCE(SUM(pending_amount), 0) as amount
        FROM cmc_payments
        WHERE payment_status IN ('Pending', 'Partial') AND pending_amount > 0
    ''')[0]

    # Need followup (warranty or CMC expiring within threshold days)
    need_followup = query(f'''
        SELECT COUNT(*) as cnt, COALESCE(SUM(cm.cmc_cost), 0) as amount
        FROM charger_master cm
        WHERE (cm.warranty_valid_till IS NOT NULL
               AND cm.warranty_valid_till <= date('now', '+{threshold} days'))
           OR (cm.cmc_end_date IS NOT NULL
               AND cm.cmc_end_date <= date('now', '+{threshold} days'))
    ''')[0]

    return {
        'fully_paid': {'count': fully_paid['cnt'], 'amount': fully_paid['amount']},
        'overdue': {'count': overdue['cnt'], 'amount': overdue['amount']},
        'pending': {'count': pending['cnt'], 'amount': pending['amount']},
        'need_followup': {'count': need_followup['cnt'], 'amount': need_followup['amount'], 'threshold_days': threshold}
    }
