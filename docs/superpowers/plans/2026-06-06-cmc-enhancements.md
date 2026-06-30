# CMC Enhancements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 7 enhancements to the CMC module: remove upload button from dashboard, CMC Exclusion status, inline payment editing, dashboard auto-sync, CSV template download, auto-ticket creation, and a Ticket Kanban board.

**Architecture:** All backend changes go to `cmc_service.py` and `cmc.py` (new helpers + endpoints) plus a new `routes/tickets.py` blueprint. Frontend changes are isolated to `cmc.js` and a new `tickets.js`. A lightweight DB migration adds `ticket_type` column to the existing `tickets` table.

**Tech Stack:** Python Flask, SQLite3, vanilla JS ES modules, existing CSS design system.

---

## File Map

| File | Change |
|---|---|
| `backend/database/db.py` | Add `migrate_db()` for safe ALTER TABLE migrations |
| `backend/services/cmc_service.py` | Add `check_auto_tickets()`, `get_csv_template_row()`, update `get_dashboard()` + `get_renewal_due()` for Excluded |
| `backend/routes/cmc.py` | Add `GET /api/cmc/csv-template`, `POST /api/cmc/check-auto-tickets` |
| `backend/routes/tickets.py` | New: `GET /api/tickets`, `POST /api/tickets/<no>/status` |
| `backend/app.py` | Register tickets blueprint |
| `backend/tests/test_cmc_enhancements.py` | Tests for all new backend logic |
| `frontend/js/cmc.js` | Remove upload btn, add `_refreshKpis()`, edit payment prefill, Excluded pill, template btn |
| `frontend/js/tickets.js` | New: Ticket Kanban board (`ticket-dashboard` page) |

---

## Task 1: DB migration helper + ticket_type column

**Files:**
- Modify: `backend/database/db.py`
- Modify: `backend/database/schema.sql`
- Test: `backend/tests/test_cmc_enhancements.py`

- [ ] **Step 1: Add migrate_db() to db.py**

Open `backend/database/db.py` and add this function after `init_db()`:

```python
def migrate_db():
    """Run additive migrations — safe to call on every startup."""
    migrations = [
        # Add ticket_type column if missing
        "ALTER TABLE tickets ADD COLUMN ticket_type TEXT",
        # Add ticket_type index
        "CREATE INDEX IF NOT EXISTS idx_tickets_type_status ON tickets(ticket_type, status)",
    ]
    with get_db() as con:
        for sql in migrations:
            try:
                con.execute(sql)
                con.commit()
            except Exception:
                pass  # Column/index already exists — safe to ignore
```

- [ ] **Step 2: Call migrate_db() in app.py after init_db()**

Open `backend/app.py`. Find:
```python
    init_db()
```
Replace with:
```python
    init_db()
    from database.db import migrate_db
    migrate_db()
```

- [ ] **Step 3: Write failing test**

Create `backend/tests/test_cmc_enhancements.py`:

```python
import pytest, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@pytest.fixture
def db(tmp_path, monkeypatch):
    import config
    monkeypatch.setattr(config, 'DB_PATH', tmp_path / 'test.db')
    import importlib
    import database.db as dbmod
    importlib.reload(dbmod)
    dbmod.init_db()
    dbmod.migrate_db()
    return dbmod


def test_migrate_db_adds_ticket_type(db):
    """ticket_type column must exist after migration."""
    cols = db.query("PRAGMA table_info(tickets)")
    names = {c['name'] for c in cols}
    assert 'ticket_type' in names


def test_migrate_db_idempotent(db):
    """Calling migrate_db() twice must not raise."""
    db.migrate_db()  # second call — must be silent
```

- [ ] **Step 4: Run test — expect PASS**

```bash
cd backend && python -m pytest tests/test_cmc_enhancements.py::test_migrate_db_adds_ticket_type tests/test_cmc_enhancements.py::test_migrate_db_idempotent -v
```

Expected: 2 PASSED

- [ ] **Step 5: Commit**

```bash
git add backend/database/db.py backend/app.py backend/tests/test_cmc_enhancements.py
git commit -m "feat: db migration helper + ticket_type column"
```

---

## Task 2: CMC service — Exclusion filter + CSV template + auto-tickets

**Files:**
- Modify: `backend/services/cmc_service.py`
- Modify: `backend/tests/test_cmc_enhancements.py`

- [ ] **Step 1: Write failing tests**

Append to `backend/tests/test_cmc_enhancements.py`:

```python
def test_excluded_charger_not_in_active_cmc(db):
    from services.cmc_service import upsert_charger, get_dashboard
    upsert_charger({'ocpp_id': 'EXC001', 'cmc_status': 'Excluded'}, actor='test')
    upsert_charger({'ocpp_id': 'ACT001', 'cmc_status': 'Active'}, actor='test')
    dash = get_dashboard()
    assert dash['active_cmc'] == 1
    assert dash['not_active_cmc'] == 0  # Excluded should not count as Not Active


def test_excluded_not_in_renewal_due(db):
    import datetime
    from services.cmc_service import upsert_charger, get_renewal_due
    soon = (datetime.date.today() + datetime.timedelta(days=10)).isoformat()
    upsert_charger({'ocpp_id': 'EXC002', 'cmc_status': 'Excluded', 'cmc_end_date': soon}, actor='test')
    due = get_renewal_due(30)
    assert not any(r['ocpp_id'] == 'EXC002' for r in due)


def test_csv_template_has_required_columns(db):
    from services.cmc_service import get_csv_template_row
    row = get_csv_template_row()
    for col in ['ocpp_id', 'customer_name', 'invoice_no', 'invoice_amount', 'cmc_status']:
        assert col in row


def test_auto_ticket_creates_for_renewal(db):
    import datetime
    from services.cmc_service import upsert_charger, check_auto_tickets
    soon = (datetime.date.today() + datetime.timedelta(days=15)).isoformat()
    upsert_charger({'ocpp_id': 'REN001', 'cmc_status': 'Active',
                    'cmc_end_date': soon, 'customer_name': 'Test Co'}, actor='test')
    result = check_auto_tickets()
    assert result['created'] >= 1
    tickets = db.query("SELECT * FROM tickets WHERE ocpp_id='REN001' AND status='Open'")
    assert len(tickets) == 1
    assert tickets[0]['ticket_type'] == 'CMC_RENEWAL_DUE'


def test_auto_ticket_no_duplicate(db):
    import datetime
    from services.cmc_service import upsert_charger, check_auto_tickets
    soon = (datetime.date.today() + datetime.timedelta(days=15)).isoformat()
    upsert_charger({'ocpp_id': 'REN002', 'cmc_status': 'Active',
                    'cmc_end_date': soon, 'customer_name': 'Test Co'}, actor='test')
    check_auto_tickets()
    result2 = check_auto_tickets()  # second run
    tickets = db.query("SELECT * FROM tickets WHERE ocpp_id='REN002' AND status='Open'")
    assert len(tickets) == 1  # still only one ticket
    assert result2['skipped'] >= 1


def test_auto_ticket_creates_for_overdue_payment(db):
    from services.cmc_service import upsert_charger, upsert_payment, check_auto_tickets
    upsert_charger({'ocpp_id': 'PAY001', 'cmc_status': 'Active',
                    'customer_name': 'Pay Co'}, actor='test')
    upsert_payment({'invoice_no': 'INV-PAY001', 'ocpp_id': 'PAY001',
                    'invoice_amount': 1000, 'received_amount': 0,
                    'due_date': '2020-01-01'}, actor='test')  # overdue
    result = check_auto_tickets()
    assert result['created'] >= 1
    tickets = db.query("SELECT * FROM tickets WHERE ocpp_id='PAY001' AND ticket_type='CMC_PAYMENT_PENDING'")
    assert len(tickets) == 1


def test_excluded_skipped_in_auto_tickets(db):
    import datetime
    from services.cmc_service import upsert_charger, check_auto_tickets
    soon = (datetime.date.today() + datetime.timedelta(days=5)).isoformat()
    upsert_charger({'ocpp_id': 'EXC003', 'cmc_status': 'Excluded',
                    'cmc_end_date': soon}, actor='test')
    result = check_auto_tickets()
    tickets = db.query("SELECT * FROM tickets WHERE ocpp_id='EXC003'")
    assert len(tickets) == 0
```

- [ ] **Step 2: Run — expect FAIL**

```bash
cd backend && python -m pytest tests/test_cmc_enhancements.py -v -k "excluded or csv_template or auto_ticket"
```

Expected: multiple FAILED (functions not yet defined)

- [ ] **Step 3: Update cmc_service.py**

Open `backend/services/cmc_service.py`.

**3a — Update `get_dashboard()`:** find and replace the existing function:

```python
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
```

**3b — Update `get_renewal_due()`:** find and replace:

```python
def get_renewal_due(days: int = 30) -> list:
    cutoff = (datetime.date.today() + datetime.timedelta(days=days)).isoformat()
    return query(
        """SELECT ocpp_id, customer_name, cmc_end_date, cmc_status
           FROM charger_master
           WHERE cmc_end_date <= ? AND cmc_status='Active'
           ORDER BY cmc_end_date""",
        (cutoff,)
    )
```

**3c — Add new functions at the end of the file:**

```python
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
      Rule A: Active chargers with CMC expiring within 30 days → CMC_RENEWAL_DUE
      Rule B: Chargers with Overdue/Partial payments → CMC_PAYMENT_PENDING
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
             AND cmc_end_date <= ?
             AND cmc_status != 'Excluded'""",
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
        """SELECT p.ocpp_id, p.invoice_no, p.pending_amount, c.customer_name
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
                f"Invoice {pay['invoice_no']}: ₹{pay['pending_amount']} pending. Status: {pay.get('payment_status','')}.",
                'CMC_PAYMENT_PENDING',
                'High',
                'Open',
                'system',
            )
        )
        created += 1

    return {'created': created, 'skipped': skipped}
```

- [ ] **Step 4: Run all enhancement tests — expect PASS**

```bash
cd backend && python -m pytest tests/test_cmc_enhancements.py -v
```

Expected: 9 PASSED

- [ ] **Step 5: Run full test suite — no regressions**

```bash
cd backend && python -m pytest tests/ -v
```

Expected: all tests PASS (9 new + 8 cmc + 7 auth/db = 24 total)

- [ ] **Step 6: Commit**

```bash
git add backend/services/cmc_service.py backend/tests/test_cmc_enhancements.py
git commit -m "feat: CMC exclusion filter, CSV template, auto-ticket creation"
```

---

## Task 3: CMC API — csv-template + check-auto-tickets endpoints

**Files:**
- Modify: `backend/routes/cmc.py`

- [ ] **Step 1: Add two new routes to routes/cmc.py**

Open `backend/routes/cmc.py`. At the top, ensure `csv` and `io` are imported (they already are from Phase 2). Add these two routes at the bottom of the file:

```python
@bp.get('/csv-template')
@require_login
def csv_template():
    """Download a CSV template with all supported columns + one example row."""
    from services.cmc_service import CSV_TEMPLATE_COLUMNS, CSV_TEMPLATE_EXAMPLE
    import io as _io
    output = _io.StringIO()
    writer = csv.writer(output)
    writer.writerow(CSV_TEMPLATE_COLUMNS)
    writer.writerow([CSV_TEMPLATE_EXAMPLE.get(c, '') for c in CSV_TEMPLATE_COLUMNS])
    output.seek(0)
    from flask import Response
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
```

- [ ] **Step 2: Verify endpoints register**

```bash
cd backend && python -c "
from app import create_app
app = create_app()
rules = [str(r) for r in app.url_map.iter_rules() if 'cmc' in str(r)]
for r in sorted(rules): print(r)
"
```

Expected output includes: `/api/cmc/csv-template` and `/api/cmc/check-auto-tickets`

- [ ] **Step 3: Verify csv-template returns CSV**

```bash
cd backend && python -c "
from app import create_app
app = create_app()
app.config['TESTING'] = True
with app.test_client() as c:
    c.post('/api/auth/seed-admin')
    c.post('/api/auth/login', json={'username':'admin','password':'Admin@1234'})
    r = c.get('/api/cmc/csv-template')
    assert r.status_code == 200
    assert r.content_type == 'text/csv; charset=utf-8'
    lines = r.data.decode().strip().split('\n')
    assert 'ocpp_id' in lines[0]
    assert 'CHG-MH-001' in lines[1]
    print('csv-template OK:', lines[0][:60])
"
```

- [ ] **Step 4: Commit**

```bash
git add backend/routes/cmc.py
git commit -m "feat: GET /api/cmc/csv-template and POST /api/cmc/check-auto-tickets"
```

---

## Task 4: Tickets blueprint

**Files:**
- Create: `backend/routes/tickets.py`
- Modify: `backend/app.py`

- [ ] **Step 1: Create backend/routes/tickets.py**

```python
from flask import Blueprint, request, jsonify, session
from database.db import query, execute, now
from middleware.auth import require_login

bp = Blueprint('tickets', __name__, url_prefix='/api/tickets')

VALID_STATUSES = {'Open', 'In Progress', 'Resolved', 'Closed'}


@bp.get('')
@require_login
def list_tickets():
    status = request.args.get('status')
    ticket_type = request.args.get('type')
    ocpp_id = request.args.get('ocpp_id')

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

    rows = query(
        f'SELECT * FROM tickets WHERE {" AND ".join(where)} ORDER BY created_at DESC LIMIT 200',
        params
    )
    return jsonify(rows)


@bp.post('/<ticket_no>/status')
@require_login
def update_status(ticket_no):
    data = request.get_json(force=True)
    new_status = (data.get('status') or '').strip()
    comment = (data.get('comment') or '').strip()

    if new_status not in VALID_STATUSES:
        return jsonify(error=f'Invalid status. Must be one of: {", ".join(sorted(VALID_STATUSES))}'), 400

    rows = query('SELECT id FROM tickets WHERE ticket_no=?', (ticket_no,))
    if not rows:
        return jsonify(error='Ticket not found'), 404

    execute(
        'UPDATE tickets SET status=?, updated_at=? WHERE ticket_no=?',
        (new_status, now(), ticket_no)
    )

    # Log the status change as a comment
    if comment:
        execute(
            '''INSERT INTO workweave_comments
               (object_type, object_key, comment_text, old_status, new_status, created_by)
               VALUES (?,?,?,?,?,?)''',
            ('ticket', ticket_no, comment,
             rows[0].get('status', ''), new_status,
             session.get('username', 'system'))
        )

    updated = query('SELECT * FROM tickets WHERE ticket_no=?', (ticket_no,))
    return jsonify(updated[0])
```

- [ ] **Step 2: Register tickets blueprint in app.py**

Open `backend/app.py`. Find:
```python
    from routes.cmc import bp as cmc_bp
    app.register_blueprint(cmc_bp)
```

Add immediately after:
```python
    from routes.tickets import bp as tickets_bp
    app.register_blueprint(tickets_bp)
```

- [ ] **Step 3: Verify tickets endpoints**

```bash
cd backend && python -c "
from app import create_app
app = create_app()
app.config['TESTING'] = True
with app.test_client() as c:
    c.post('/api/auth/seed-admin')
    c.post('/api/auth/login', json={'username':'admin','password':'Admin@1234'})
    r = c.get('/api/tickets')
    assert r.status_code == 200
    print('GET /api/tickets OK, count:', len(r.get_json()))
    # Create a ticket then update status
    from database.db import execute, now
    execute('''INSERT INTO tickets(ticket_no,title,ticket_type,priority,status,created_by)
               VALUES(?,?,?,?,?,?)''',
            ('TKT-TEST-0001','Test ticket','CMC_RENEWAL_DUE','High','Open','test'))
    r2 = c.post('/api/tickets/TKT-TEST-0001/status',
                json={'status':'In Progress','comment':'Acknowledged'})
    assert r2.status_code == 200
    assert r2.get_json()['status'] == 'In Progress'
    print('POST /api/tickets/:no/status OK')
"
```

- [ ] **Step 4: Commit**

```bash
git add backend/routes/tickets.py backend/app.py
git commit -m "feat: tickets blueprint (list + status update)"
```

---

## Task 5: Frontend — cmc.js enhancements

**Files:**
- Modify: `frontend/js/cmc.js`

- [ ] **Step 1: Add `_refreshKpis()` helper**

Open `frontend/js/cmc.js`. Inside the `CMC = {` object, add this method **before** `renderDashboard`:

```javascript
  // ── INTERNAL: refresh KPI cards if on dashboard ──────────────────────
  async _refreshKpis() {
    const kpiEl = document.getElementById('cmcKpi');
    if (!kpiEl) return; // not on dashboard page, skip
    const dash = await App.api('GET', '/cmc/dashboard');
    if (!dash) return;
    kpiEl.innerHTML = `
      <div class="kpi-card"><div class="kpi-label">Total Chargers</div><div class="kpi-value kv-blue">${dash.total_chargers}</div></div>
      <div class="kpi-card"><div class="kpi-label">Active CMC</div><div class="kpi-value kv-green">${dash.active_cmc}</div></div>
      <div class="kpi-card"><div class="kpi-label">Renewal Due</div><div class="kpi-value kv-amber">${dash.renewal_due}</div><div class="kpi-sub">Within 30 days</div></div>
      <div class="kpi-card"><div class="kpi-label">Pending ₹</div><div class="kpi-value kv-red">₹${fmt(dash.pending_collection)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Open Tickets</div><div class="kpi-value kv-slate">${dash.open_tickets}</div></div>`;
  },
```

- [ ] **Step 2: Remove Upload CSV button from dashboard, add auto-ticket trigger**

In `renderDashboard`, find and replace the card-header line:

```javascript
        <div class="card-header">
          <div class="card-title">Recent Payments</div>
          <button class="btn btn-primary btn-sm" onclick="App.navigate('cmc-upload')">↑ Upload CSV</button>
        </div>
```

Replace with:

```javascript
        <div class="card-header">
          <div class="card-title">Recent Payments</div>
        </div>
```

Then at the **end** of `renderDashboard`, after the KPI and payments renders, add:

```javascript
    // Silently trigger auto-ticket check
    App.api('POST', '/cmc/check-auto-tickets').catch(() => {});
```

- [ ] **Step 3: Update `pill()` — add Excluded (grey)**

Find the `pill()` function and replace it:

```javascript
function pill(status) {
  const map = {
    'Full Paid': 'green', 'Active': 'green', 'Active CMC': 'green',
    'Partial': 'amber', 'Renewal Due': 'amber', 'Pending': 'blue',
    'Overdue': 'red', 'Not Active': 'red', 'Expired': 'red',
    'Excluded': 'slate',
    'Open': 'red', 'In Progress': 'amber', 'Resolved': 'green', 'Closed': 'slate',
  };
  const cls = map[status] || 'slate';
  return `<span class="pill pill-${cls}"><span class="pill-dot"></span>${status || '—'}</span>`;
}
```

- [ ] **Step 4: Update `rsBar()` — add Excluded**

```javascript
function rsBar(status) {
  const map = {
    'Full Paid':'green', 'Active CMC':'green', 'Active':'green',
    'Renewal Due':'amber', 'Partial':'amber',
    'Overdue':'red', 'Not Active':'red',
    'Excluded':'slate',
  };
  const cls = map[status] || 'slate';
  return `<td class="row-status-cell"><div class="row-status-bar rs-${cls}"></div></td>`;
}
```

- [ ] **Step 5: Add Excluded to charger modal + update `savePayment()` to call `_refreshKpis()`**

In `showAddCharger()`, find the CMC Status select options:
```html
                <option>Not Active</option>
                <option>Active</option>
                <option>Renewal Due</option>
                <option>Expired</option>
```
Replace with:
```html
                <option>Not Active</option>
                <option>Active</option>
                <option>Renewal Due</option>
                <option>Expired</option>
                <option>Excluded</option>
```

In `savePayment()`, find:
```javascript
      document.getElementById('addPayModal')?.remove();
      CMC.loadPayments('');
```
Replace with:
```javascript
      document.getElementById('addPayModal')?.remove();
      CMC.loadPayments('');
      CMC._refreshKpis();
      App.api('POST', '/cmc/check-auto-tickets').catch(() => {});
```

- [ ] **Step 6: Add Edit button to payment rows + pre-fill modal**

In `renderPayments`, find the table header row and add an `<th>Actions</th>` column:

```javascript
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>Invoice No</th><th>OCPP ID</th><th>Invoice Date</th>
            <th>Due Date</th><th>Amount Due</th><th>Received</th>
            <th>Pending</th><th>Status</th><th>Reference</th>
            <th>Actions</th>
          </tr></thead>
```

In `loadPayments`, find the row template and add an Edit button as the last `<td>`:

```javascript
        <td>
          <button class="btn btn-outline btn-sm"
                  onclick='CMC.showAddPayment(${JSON.stringify(p)})'>✎ Edit</button>
        </td>
```

Update `showAddPayment(prefill = null)` — change the function signature and add pre-fill logic. Find `showAddPayment()` and replace it entirely with:

```javascript
  showAddPayment(prefill = null) {
    const existing = document.getElementById('addPayModal');
    if (existing) existing.remove();
    const isEdit = prefill && prefill.invoice_no;
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-backdrop open" id="addPayModal">
        <div class="modal">
          <div class="modal-header">
            <div class="modal-title">${isEdit ? 'Update Payment' : 'Add Payment'}</div>
            <button class="modal-close" onclick="document.getElementById('addPayModal').remove()">✕</button>
          </div>
          <div class="form-grid-2">
            <div class="form-group">
              <label class="form-label">Invoice No *</label>
              <input class="form-input" id="ap_inv" placeholder="e.g. INV-2024-001"
                     value="${prefill?.invoice_no || ''}" ${isEdit ? 'readonly style="opacity:.6"' : ''}>
            </div>
            <div class="form-group">
              <label class="form-label">OCPP ID</label>
              <input class="form-input" id="ap_ocpp" value="${prefill?.ocpp_id || ''}">
            </div>
            <div class="form-group">
              <label class="form-label">Invoice Date</label>
              <input class="form-input" type="date" id="ap_idate" value="${prefill?.invoice_date || ''}">
            </div>
            <div class="form-group">
              <label class="form-label">Due Date</label>
              <input class="form-input" type="date" id="ap_due" value="${prefill?.due_date || ''}">
            </div>
            <div class="form-group">
              <label class="form-label">Invoice Amount (₹)</label>
              <input class="form-input" type="number" min="0" step="0.01" id="ap_amount"
                     value="${prefill?.invoice_amount || 0}">
            </div>
            <div class="form-group">
              <label class="form-label">Received Amount (₹)</label>
              <input class="form-input" type="number" min="0" step="0.01" id="ap_received"
                     value="${prefill?.received_amount || 0}">
            </div>
            <div class="form-group">
              <label class="form-label">Payment Mode</label>
              <select class="form-select" id="ap_mode">
                <option value="">Select</option>
                ${['NEFT','RTGS','Cheque','UPI','Cash'].map(m =>
                  `<option ${prefill?.payment_mode === m ? 'selected' : ''}>${m}</option>`
                ).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Payment Reference</label>
              <input class="form-input" id="ap_ref" value="${prefill?.payment_reference || ''}">
            </div>
            <div class="form-group">
              <label class="form-label">Payment Date</label>
              <input class="form-input" type="date" id="ap_pdate" value="${prefill?.payment_date || ''}">
            </div>
            <div class="form-group">
              <label class="form-label">Remarks</label>
              <input class="form-input" id="ap_remarks" value="${prefill?.remarks || ''}">
            </div>
          </div>
          <div id="apError" style="color:var(--red);font-size:12px;margin-top:8px;min-height:18px"></div>
          <div class="modal-footer">
            <button class="btn btn-outline" onclick="document.getElementById('addPayModal').remove()">Cancel</button>
            <button class="btn btn-primary" onclick="CMC.savePayment()">Save Payment</button>
          </div>
        </div>
      </div>`);
  },
```

- [ ] **Step 7: Add Download Template button to Upload page**

In `renderUpload`, find:
```javascript
        <button class="btn btn-primary" onclick="CMC.submitUpload()">↑ Upload &amp; Process</button>
```
Replace with:
```javascript
        <div style="display:flex;gap:10px;align-items:center">
          <button class="btn btn-primary" onclick="CMC.submitUpload()">↑ Upload &amp; Process</button>
          <a class="btn btn-outline" href="/api/cmc/csv-template" download="cmc_upload_template.csv">↓ Download Template</a>
        </div>
```

Also add auto-ticket trigger after `submitUpload()` success. Find in `submitUpload()`:
```javascript
        this.loadUploadLogs();
```
Replace with:
```javascript
        CMC.loadUploadLogs();
        CMC._refreshKpis();
        App.api('POST', '/cmc/check-auto-tickets').catch(() => {});
```

- [ ] **Step 8: Verify JS syntax**

```bash
node --check D:\Q-Service360\frontend\js\cmc.js && echo "JS OK"
```

Expected: `JS OK`

- [ ] **Step 9: Commit**

```bash
git add frontend/js/cmc.js
git commit -m "feat: CMC frontend — exclusion pill, edit payment, refresh KPIs, template download, auto-ticket trigger"
```

---

## Task 6: Ticket Kanban board (frontend/js/tickets.js)

**Files:**
- Create: `frontend/js/tickets.js`

- [ ] **Step 1: Create frontend/js/tickets.js**

```javascript
'use strict';

const TICKET_COLUMNS = [
  { key: 'Open',        label: 'Open',        color: 'var(--red)'   },
  { key: 'In Progress', label: 'In Progress', color: 'var(--amber)' },
  { key: 'Resolved',    label: 'Resolved',    color: 'var(--green)' },
  { key: 'Closed',      label: 'Closed',      color: 'var(--text-3)'},
];

const TICKET_TYPE_LABELS = {
  CMC_RENEWAL_DUE:    'CMC Renewal',
  CMC_PAYMENT_PENDING:'Payment Pending',
};

function ticketCard(t) {
  const typeLabel = TICKET_TYPE_LABELS[t.ticket_type] || t.ticket_type || 'General';
  const priorityClass = t.priority === 'High' ? 'pill-red'
                      : t.priority === 'Medium' ? 'pill-amber' : 'pill-blue';
  const canAck     = t.status === 'Open';
  const canResolve = t.status === 'Open' || t.status === 'In Progress';

  return `
    <div class="ticket-card" id="tcard-${t.ticket_no}">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:6px">
        <span style="font-size:11px;font-weight:700;color:var(--text-1)">${t.ticket_no}</span>
        <span class="pill ${priorityClass}" style="font-size:9px;padding:2px 7px">
          <span class="pill-dot"></span>${t.priority}
        </span>
      </div>
      <div style="font-size:12px;font-weight:600;color:var(--text-1);margin-bottom:4px;line-height:1.3">
        ${t.title || '—'}
      </div>
      <div style="font-size:10.5px;color:var(--text-3);margin-bottom:6px">
        ${t.ocpp_id || ''}${t.customer_name ? ' · ' + t.customer_name : ''}
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
        <span class="pill pill-blue" style="font-size:9px;padding:2px 7px">${typeLabel}</span>
        <span style="font-size:10px;color:var(--text-3)">${(t.created_at || '').slice(0,10)}</span>
      </div>
      <div style="display:flex;gap:6px">
        ${canAck ? `<button class="btn btn-outline btn-sm" style="flex:1"
          onclick="Tickets.updateStatus('${t.ticket_no}','In Progress')">Ack</button>` : ''}
        ${canResolve ? `<button class="btn btn-primary btn-sm" style="flex:1"
          onclick="Tickets.updateStatus('${t.ticket_no}','Resolved')">Resolve</button>` : ''}
        ${!canAck && !canResolve ? `<span style="font-size:10px;color:var(--text-3);margin:auto">${t.status}</span>` : ''}
      </div>
    </div>`;
}

const Tickets = {
  _data: [],

  async renderDashboard(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div>
          <div class="page-title">Ticket Dashboard</div>
          <div class="page-desc">CMC renewal and payment tickets — Kanban view</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <select class="form-select" id="tFilterType" style="width:160px" onchange="Tickets.applyFilter()">
            <option value="">All Types</option>
            <option value="CMC_RENEWAL_DUE">CMC Renewal</option>
            <option value="CMC_PAYMENT_PENDING">Payment Pending</option>
          </select>
          <button class="btn btn-outline btn-sm" onclick="Tickets.load()">↻ Refresh</button>
        </div>
      </div>

      <div id="kanbanBoard" style="display:grid;grid-template-columns:repeat(4,1fr);gap:14px;align-items:start">
        ${TICKET_COLUMNS.map(col => `
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;padding-bottom:8px;
                        border-bottom:2px solid ${col.color}">
              <span style="font-size:12px;font-weight:700;color:var(--text-1)">${col.label}</span>
              <span id="tcnt-${col.key.replace(' ','-')}" class="badge badge-blue"
                    style="min-width:22px;text-align:center">—</span>
            </div>
            <div id="tcol-${col.key.replace(' ','-')}" style="display:flex;flex-direction:column;gap:10px;min-height:80px">
              <div style="color:var(--text-3);font-size:12px;text-align:center;padding:20px">Loading…</div>
            </div>
          </div>`).join('')}
      </div>`;

    await Tickets.load();
  },

  async load() {
    const rows = await App.api('GET', '/tickets');
    if (!rows) return;
    Tickets._data = rows;
    Tickets.applyFilter();
  },

  applyFilter() {
    const typeFilter = document.getElementById('tFilterType')?.value || '';
    const filtered = typeFilter
      ? Tickets._data.filter(t => t.ticket_type === typeFilter)
      : Tickets._data;

    TICKET_COLUMNS.forEach(col => {
      const safeKey = col.key.replace(' ', '-');
      const colEl  = document.getElementById(`tcol-${safeKey}`);
      const cntEl  = document.getElementById(`tcnt-${safeKey}`);
      if (!colEl) return;

      const cards = filtered.filter(t => t.status === col.key);
      if (cntEl) cntEl.textContent = cards.length;
      colEl.innerHTML = cards.length
        ? cards.map(ticketCard).join('')
        : `<div style="color:var(--text-3);font-size:11px;text-align:center;padding:16px;
                       border:1px dashed var(--card-border);border-radius:8px">No tickets</div>`;
    });
  },

  async updateStatus(ticketNo, newStatus) {
    try {
      await App.api('POST', `/tickets/${ticketNo}/status`, { status: newStatus, comment: '' });
      // Update local data
      const t = Tickets._data.find(x => x.ticket_no === ticketNo);
      if (t) t.status = newStatus;
      Tickets.applyFilter();
    } catch (e) {
      alert(`Failed to update ticket: ${e.message}`);
    }
  },
};

window.Tickets = Tickets;

export default {
  'ticket-dashboard': { render: (c) => Tickets.renderDashboard(c) },
};
```

- [ ] **Step 2: Add tickets.js to app.js MODULE_MAP**

Open `frontend/js/app.js`. Find `MODULE_MAP` object. Add:

```javascript
      'ticket-dashboard': '/js/tickets.js',
```

- [ ] **Step 3: Add Ticket Dashboard CSS**

Open `frontend/css/components.css`. Append at the end:

```css
/* ── TICKET KANBAN ── */
.ticket-card {
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: 10px;
  padding: 14px;
  transition: box-shadow .15s, transform .1s;
}
.ticket-card:hover {
  box-shadow: 0 4px 16px rgba(0,0,0,.1);
  transform: translateY(-1px);
}
[data-theme="dark"] .ticket-card:hover {
  box-shadow: 0 4px 16px rgba(0,0,0,.35);
}
```

- [ ] **Step 4: Verify JS syntax**

```bash
node --check D:\Q-Service360\frontend\js\tickets.js && echo "JS OK"
node --check D:\Q-Service360\frontend\js\app.js && echo "app.js OK"
```

Expected: both `JS OK`

- [ ] **Step 5: Commit**

```bash
git add frontend/js/tickets.js frontend/js/app.js frontend/css/components.css
git commit -m "feat: Ticket Kanban board (ticket-dashboard page)"
```

---

## Phase 2.5 Complete — Verification Checklist

- [ ] All tests pass: `cd backend && python -m pytest tests/ -v` — 24+ PASSED
- [ ] CMC Dashboard has no "Upload CSV" button
- [ ] After saving a payment, KPI cards update without reload
- [ ] Upload page has "↓ Download Template" link — clicking downloads CSV
- [ ] Add Charger modal has "Excluded" in CMC Status dropdown
- [ ] Charger with status=Excluded shows grey pill
- [ ] Payment rows have ✎ Edit button that pre-fills modal
- [ ] Editing a payment updates the record and status pill recalculates correctly
- [ ] Navigate to `#ticket-dashboard` — Kanban shows Open/In Progress/Resolved/Closed columns
- [ ] Ack button on Open ticket moves it to In Progress column
- [ ] Resolve button moves ticket to Resolved column
- [ ] Type filter dropdown filters tickets by CMC_RENEWAL_DUE / CMC_PAYMENT_PENDING
- [ ] Loading CMC Dashboard silently runs auto-ticket check

```bash
cd backend && python -m pytest tests/ -v
```

Expected: all 24+ tests PASSED
