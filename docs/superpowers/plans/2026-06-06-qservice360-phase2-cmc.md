# Q-Service360 Phase 2: CMC / CMS Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the complete CMC/CMS module — charger master CRUD, contracts, combined CSV upload, payment rules (Full/Partial/Overdue), renewal tracker, dashboard KPIs, and row-hover popup on charger list.

**Architecture:** Flask blueprint `routes/cmc.py` delegating to `services/cmc_service.py`. Frontend `js/cmc.js` exports a page-map consumed by the app router. All pages are rendered into `#pageContent` by the router — no page reloads.

**Tech Stack:** Flask, SQLite, Papa Parse (CDN, CSV parsing in browser for upload preview), vanilla JS.

**Prerequisite:** Phase 1 complete and passing.

---

## File Map

| File | Responsibility |
|---|---|
| `backend/routes/cmc.py` | All `/api/cmc/*` endpoints |
| `backend/services/cmc_service.py` | Business logic: upsert charger, upsert payment, payment rules, renewal calc |
| `backend/tests/test_cmc.py` | Unit tests for service + route |
| `frontend/js/cmc.js` | Page renderer for all CMC pages |

---

## Task 1: CMC service layer

**Files:**
- Create: `backend/services/cmc_service.py`
- Create: `backend/tests/test_cmc.py`

- [ ] **Step 1: Write failing tests first**

Create `backend/tests/test_cmc.py`:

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
    return dbmod


def test_upsert_charger_creates(db):
    from services.cmc_service import upsert_charger
    upsert_charger({'ocpp_id': 'CHG001', 'customer_name': 'Test Co', 'city': 'Pune'}, actor='admin')
    rows = db.query('SELECT * FROM charger_master WHERE ocpp_id=?', ('CHG001',))
    assert rows[0]['customer_name'] == 'Test Co'


def test_upsert_charger_updates(db):
    from services.cmc_service import upsert_charger
    upsert_charger({'ocpp_id': 'CHG001', 'customer_name': 'Old'}, actor='admin')
    upsert_charger({'ocpp_id': 'CHG001', 'customer_name': 'New'}, actor='admin')
    rows = db.query('SELECT * FROM charger_master WHERE ocpp_id=?', ('CHG001',))
    assert len(rows) == 1
    assert rows[0]['customer_name'] == 'New'


def test_payment_status_full(db):
    from services.cmc_service import calc_payment_status
    assert calc_payment_status(1000, 1000, '2099-12-31') == 'Full Paid'


def test_payment_status_partial(db):
    from services.cmc_service import calc_payment_status
    assert calc_payment_status(1000, 400, '2099-12-31') == 'Partial'


def test_payment_status_overdue(db):
    from services.cmc_service import calc_payment_status
    assert calc_payment_status(1000, 0, '2020-01-01') == 'Overdue'


def test_payment_status_pending(db):
    from services.cmc_service import calc_payment_status
    assert calc_payment_status(1000, 0, '2099-12-31') == 'Pending'


def test_upsert_payment_creates(db):
    from services.cmc_service import upsert_charger, upsert_payment
    upsert_charger({'ocpp_id': 'CHG001'}, actor='admin')
    upsert_payment({'invoice_no': 'INV001', 'ocpp_id': 'CHG001',
                    'invoice_amount': 1000, 'received_amount': 1000,
                    'due_date': '2099-12-31'}, actor='admin')
    rows = db.query('SELECT * FROM cmc_payments WHERE invoice_no=?', ('INV001',))
    assert rows[0]['payment_status'] == 'Full Paid'
    assert rows[0]['pending_amount'] == 0


def test_renewal_due_flags(db):
    from services.cmc_service import upsert_charger, get_renewal_due
    import datetime
    soon = (datetime.date.today() + datetime.timedelta(days=20)).isoformat()
    upsert_charger({'ocpp_id': 'CHG001', 'cmc_end_date': soon, 'cmc_status': 'Active'}, actor='admin')
    due = get_renewal_due(days=30)
    assert any(r['ocpp_id'] == 'CHG001' for r in due)
```

- [ ] **Step 2: Run tests — expect FAIL**

```bash
cd backend && python -m pytest tests/test_cmc.py -v
```

Expected: `ImportError` or `ModuleNotFoundError` — `cmc_service` not yet written.

- [ ] **Step 3: Implement cmc_service.py**

```python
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

def process_combined_upload(rows: list[dict], actor: str) -> dict:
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
    total     = query('SELECT COUNT(*) AS n FROM charger_master')[0]['n']
    active    = query("SELECT COUNT(*) AS n FROM charger_master WHERE cmc_status='Active'")[0]['n']
    not_active= query("SELECT COUNT(*) AS n FROM charger_master WHERE cmc_status='Not Active'")[0]['n']
    renewal   = get_renewal_due(30)
    pending_q = query("""
        SELECT COALESCE(SUM(pending_amount),0) AS total
        FROM cmc_payments WHERE payment_status IN ('Pending','Partial','Overdue')
    """)
    open_tickets = query("SELECT COUNT(*) AS n FROM tickets WHERE status='Open'")[0]['n']
    return {
        'total_chargers': total,
        'active_cmc':     active,
        'not_active_cmc': not_active,
        'renewal_due':    len(renewal),
        'pending_collection': pending_q[0]['total'],
        'open_tickets':   open_tickets,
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
    where, params = ['1=1'], []
    if filters:
        if filters.get('customer'):
            where.append('customer_name LIKE ?')
            params.append(f"%{filters['customer']}%")
        if filters.get('cmc_status'):
            where.append('cmc_status=?')
            params.append(filters['cmc_status'])
        if filters.get('city'):
            where.append('city LIKE ?')
            params.append(f"%{filters['city']}%")
        if filters.get('state'):
            where.append('state LIKE ?')
            params.append(f"%{filters['state']}%")
    sql = f'SELECT * FROM charger_master WHERE {" AND ".join(where)} ORDER BY customer_name LIMIT 500'
    return query(sql, params)
```

- [ ] **Step 4: Run tests — expect PASS**

```bash
cd backend && python -m pytest tests/test_cmc.py -v
```

Expected: 8 tests PASSED

- [ ] **Step 5: Commit**

```bash
git add backend/services/cmc_service.py backend/tests/test_cmc.py
git commit -m "feat: CMC service layer with payment rules and combined upload"
```

---

## Task 2: CMC API routes

**Files:**
- Create: `backend/routes/cmc.py`

- [ ] **Step 1: Create routes/cmc.py**

```python
from flask import Blueprint, request, jsonify
from middleware.auth import require_login
from services.cmc_service import (
    get_dashboard, get_chargers, upsert_charger,
    upsert_payment, process_combined_upload, get_renewal_due
)
from database.db import query, execute, now
import csv, io
from flask import session

bp = Blueprint('cmc', __name__, url_prefix='/api/cmc')


@bp.get('/dashboard')
@require_login
def dashboard():
    return jsonify(get_dashboard())


@bp.get('/chargers')
@require_login
def chargers():
    filters = {
        'customer':   request.args.get('customer'),
        'cmc_status': request.args.get('cmc_status'),
        'city':       request.args.get('city'),
        'state':      request.args.get('state'),
    }
    return jsonify(get_chargers({k: v for k, v in filters.items() if v}))


@bp.get('/chargers/<ocpp_id>')
@require_login
def charger_detail(ocpp_id):
    rows = query('SELECT * FROM charger_master WHERE ocpp_id=?', (ocpp_id,))
    if not rows:
        return jsonify(error='Not found'), 404
    charger = rows[0]
    charger['payments'] = query('SELECT * FROM cmc_payments WHERE ocpp_id=? ORDER BY created_at DESC', (ocpp_id,))
    charger['tickets']  = query('SELECT * FROM tickets WHERE ocpp_id=? ORDER BY created_at DESC LIMIT 5', (ocpp_id,))
    return jsonify(charger)


@bp.post('/chargers')
@require_login
def create_charger():
    data = request.get_json(force=True)
    try:
        ocpp_id = upsert_charger(data, actor=session.get('username','system'))
        return jsonify(ok=True, ocpp_id=ocpp_id)
    except ValueError as e:
        return jsonify(error=str(e)), 400


@bp.get('/payments')
@require_login
def payments():
    status = request.args.get('status')
    if status:
        rows = query('SELECT * FROM cmc_payments WHERE payment_status=? ORDER BY created_at DESC', (status,))
    else:
        rows = query('SELECT * FROM cmc_payments ORDER BY created_at DESC LIMIT 200')
    return jsonify(rows)


@bp.post('/payments')
@require_login
def create_payment():
    data = request.get_json(force=True)
    try:
        rid = upsert_payment(data, actor=session.get('username','system'))
        return jsonify(ok=True, id=rid)
    except ValueError as e:
        return jsonify(error=str(e)), 400


@bp.get('/renewal-due')
@require_login
def renewal_due():
    days = int(request.args.get('days', 30))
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

    # Log the upload
    import json
    execute(
        '''INSERT INTO cmc_upload_logs(file_name,uploaded_by,total_rows,success_rows,failed_rows,error_details)
           VALUES(?,?,?,?,?,?)''',
        (f.filename, actor, len(rows), result['success'], result['failed'],
         json.dumps(result['errors']))
    )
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
```

- [ ] **Step 2: Register blueprint in app.py**

In `backend/app.py` inside `create_app()`, after the auth blueprint line:

```python
    from routes.cmc import bp as cmc_bp
    app.register_blueprint(cmc_bp)
```

- [ ] **Step 3: Test endpoints manually**

```bash
# Start server
python backend/app.py

# Login and get session
curl -c cookies.txt -X POST http://localhost:8000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"Admin@1234"}'

# Dashboard
curl -b cookies.txt http://localhost:8000/api/cmc/dashboard
```

Expected: `{"total_chargers":0,"active_cmc":0,...}`

- [ ] **Step 4: Commit**

```bash
git add backend/routes/cmc.py backend/app.py
git commit -m "feat: CMC API routes (dashboard, chargers, payments, upload)"
```

---

## Task 3: CMC frontend pages

**Files:**
- Create: `frontend/js/cmc.js`

- [ ] **Step 1: Create js/cmc.js**

```javascript
'use strict';

// ── HELPERS ────────────────────────────────────────────────────────────────
function pill(status) {
  const map = {
    'Full Paid': 'green', 'Active': 'green', 'Active CMC': 'green',
    'Partial': 'amber', 'Renewal Due': 'amber', 'Pending': 'blue',
    'Overdue': 'red', 'Not Active': 'red', 'Expired': 'red',
  };
  const cls = map[status] || 'slate';
  return `<span class="pill pill-${cls}"><span class="pill-dot"></span>${status}</span>`;
}

function rsBar(status) {
  const map = { 'Full Paid':'green','Active CMC':'green','Active':'green',
                'Renewal Due':'amber','Partial':'amber',
                'Overdue':'red','Not Active':'red' };
  const cls = map[status] || 'slate';
  return `<td class="row-status-cell"><div class="row-status-bar rs-${cls}"></div></td>`;
}

function chargerPopup(c) {
  const pendingQ = (c.payments || []).reduce((s, p) => s + (p.pending_amount || 0), 0);
  const openTix  = (c.tickets  || []).filter(t => t.status === 'Open').length;
  return `
    <div class="row-popup">
      <div class="popup-header">
        <div>
          <div class="popup-id">${c.ocpp_id}</div>
          <div class="popup-sub">${c.customer_name || '—'} · ${c.city || '—'}</div>
        </div>
        ${pill(c.cmc_status || 'Unknown')}
      </div>
      <div class="popup-grid">
        <div class="popup-field"><label>Capacity</label><span>${c.capacity_kw || '—'} kW</span></div>
        <div class="popup-field"><label>City / State</label><span>${c.city || '—'}, ${c.state || '—'}</span></div>
        <div class="popup-field"><label>CMC Status</label><span>${c.cmc_status || '—'}</span></div>
        <div class="popup-field"><label>CMC Expires</label><span>${c.cmc_end_date || '—'}</span></div>
        <div class="popup-field"><label>Warranty</label><span>${c.warranty_status || '—'}</span></div>
        <div class="popup-field"><label>NOC Activated</label><span>${c.noc_activated || '—'}</span></div>
        <div class="popup-field"><label>Pending ₹</label><span>${pendingQ > 0 ? '₹' + pendingQ.toLocaleString('en-IN') : '₹0'}</span></div>
        <div class="popup-field"><label>Open Tickets</label><span>${openTix}</span></div>
        <div class="popup-field"><label>SPOC</label><span>${c.spoc_name || '—'}</span></div>
        <div class="popup-field"><label>Next PM</label><span>${c.next_pm_date || '—'}</span></div>
      </div>
      <div class="popup-actions">
        <div class="popup-action-btn" onclick="CMC.openCharger('${c.ocpp_id}')">View Details</div>
        <div class="popup-action-btn" onclick="CMC.raiseTicket('${c.ocpp_id}')">Create Ticket</div>
        <div class="popup-action-btn danger" onclick="CMC.updatePayment('${c.ocpp_id}')">Update Payment</div>
      </div>
    </div>`;
}

// ── PAGES ──────────────────────────────────────────────────────────────────
const CMC = {
  // Dashboard page
  async renderDashboard(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">CMC Dashboard</div>
        <div class="page-desc">Charger master, contracts and payment overview</div>
      </div>
      <div class="kpi-grid" id="cmcKpi">
        ${[1,2,3,4,5].map(() => `<div class="kpi-card"><div class="kpi-label">Loading…</div><div class="kpi-value kv-slate">—</div></div>`).join('')}
      </div>
      <div class="card" style="overflow:visible">
        <div class="card-header">
          <div class="card-title">Recent Payments</div>
          <button class="btn btn-primary btn-sm" onclick="App.navigate('cmc-upload')">↑ Upload CSV</button>
        </div>
        <table class="data-table" id="cmcPayTable"><tbody><tr><td colspan="8" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody></table>
      </div>`;

    const [dash, pays] = await Promise.all([
      App.api('GET', '/cmc/dashboard'),
      App.api('GET', '/cmc/payments'),
    ]);

    if (dash) {
      document.getElementById('cmcKpi').innerHTML = `
        <div class="kpi-card"><div class="kpi-label">Total Chargers</div><div class="kpi-value kv-blue">${dash.total_chargers}</div></div>
        <div class="kpi-card"><div class="kpi-label">Active CMC</div><div class="kpi-value kv-green">${dash.active_cmc}</div></div>
        <div class="kpi-card"><div class="kpi-label">Renewal Due</div><div class="kpi-value kv-amber">${dash.renewal_due}</div><div class="kpi-sub">Within 30 days</div></div>
        <div class="kpi-card"><div class="kpi-label">Pending ₹</div><div class="kpi-value kv-red">₹${Number(dash.pending_collection||0).toLocaleString('en-IN')}</div></div>
        <div class="kpi-card"><div class="kpi-label">Open Tickets</div><div class="kpi-value kv-slate">${dash.open_tickets}</div></div>`;
    }

    if (pays) {
      const tbody = pays.slice(0, 20).map(p => `
        <tr>
          ${rsBar(p.payment_status)}
          <td>${p.invoice_no}</td>
          <td>${p.ocpp_id || '—'}</td>
          <td>₹${Number(p.invoice_amount||0).toLocaleString('en-IN')}</td>
          <td>₹${Number(p.received_amount||0).toLocaleString('en-IN')}</td>
          <td>₹${Number(p.pending_amount||0).toLocaleString('en-IN')}</td>
          <td>${pill(p.payment_status)}</td>
          <td>${p.due_date || '—'}</td>
        </tr>`).join('');
      document.getElementById('cmcPayTable').innerHTML = `
        <thead><tr>
          <th style="width:4px;padding:0"></th>
          <th>Invoice No</th><th>OCPP ID</th><th>Amount Due</th>
          <th>Received</th><th>Pending</th><th>Status</th><th>Due Date</th>
        </tr></thead>
        <tbody>${tbody || '<tr><td colspan="8" style="text-align:center;color:var(--text-3);padding:20px">No payments found</td></tr>'}</tbody>`;
    }
  },

  // Charger Master page
  async renderChargers(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div>
          <div class="page-title">Charger Master</div>
          <div class="page-desc">All registered EV chargers — hover row for details</div>
        </div>
        <button class="btn btn-primary btn-sm" onclick="CMC.showAddCharger()">+ Add Charger</button>
      </div>
      <div class="filter-bar">
        <span class="filter-label">Filter</span>
        <input class="form-input" id="fCustomer" placeholder="Customer" style="width:140px">
        <input class="form-input" id="fCity"     placeholder="City"     style="width:100px">
        <select class="form-select" id="fCmcStatus" style="width:140px">
          <option value="">All CMC Status</option>
          <option>Active</option><option>Not Active</option>
          <option>Renewal Due</option><option>Expired</option>
        </select>
        <button class="btn btn-primary btn-sm" onclick="CMC.loadChargers()">Apply</button>
        <button class="btn btn-outline btn-sm" onclick="CMC.clearChargerFilters()">Clear</button>
      </div>
      <div class="card" style="overflow:visible" id="chargerCard">
        <div class="card-header"><div class="card-title">Charger List</div><span id="chargerCount" class="badge badge-blue">—</span></div>
        <table class="data-table" id="chargerTable">
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>OCPP ID</th><th>Serial No</th><th>Customer</th>
            <th>City</th><th>State</th><th>Capacity</th>
            <th>CMC Status</th><th>Warranty</th><th>NOC</th>
          </tr></thead>
          <tbody><tr><td colspan="10" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    this.loadChargers();
  },

  async loadChargers() {
    const params = new URLSearchParams();
    const customer = document.getElementById('fCustomer')?.value;
    const city     = document.getElementById('fCity')?.value;
    const status   = document.getElementById('fCmcStatus')?.value;
    if (customer) params.set('customer', customer);
    if (city)     params.set('city', city);
    if (status)   params.set('cmc_status', status);

    const rows = await App.api('GET', `/cmc/chargers?${params}`);
    if (!rows) return;
    document.getElementById('chargerCount').textContent = `${rows.length} chargers`;
    const tbody = rows.map(c => `
      <tr style="position:relative">
        ${rsBar(c.cmc_status)}
        <td><strong>${c.ocpp_id}</strong></td>
        <td>${c.charger_serial_no || '—'}</td>
        <td>${c.customer_name || '—'}</td>
        <td>${c.city || '—'}</td>
        <td>${c.state || '—'}</td>
        <td>${c.capacity_kw || '—'} kW</td>
        <td>${pill(c.cmc_status || 'Unknown')}</td>
        <td>${pill(c.warranty_status || 'Unknown')}</td>
        <td>${c.noc_activated || '—'}</td>
        ${chargerPopup(c)}
      </tr>`).join('');
    document.querySelector('#chargerTable tbody').innerHTML =
      tbody || '<tr><td colspan="10" style="text-align:center;color:var(--text-3);padding:20px">No chargers found</td></tr>';
  },

  clearChargerFilters() {
    ['fCustomer','fCity','fCmcStatus'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    this.loadChargers();
  },

  // Payments page
  async renderPayments(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div>
          <div class="page-title">CMC Payments</div>
          <div class="page-desc">Invoice and payment tracking</div>
        </div>
        <button class="btn btn-primary btn-sm" onclick="CMC.showAddPayment()">+ Add Payment</button>
      </div>
      <div class="filter-bar">
        <span class="filter-label">Status</span>
        ${['','Pending','Partial','Overdue','Full Paid'].map(s =>
          `<button class="btn filter-btn ${s===''?'filter-btn-active':'filter-btn-ghost'}"
            onclick="CMC.filterPayments('${s}',this)">${s||'All'}</button>`
        ).join('')}
      </div>
      <div class="card" style="overflow:visible">
        <div class="card-header">
          <div class="card-title">Payment Records</div>
          <span id="payCount" class="badge badge-blue">—</span>
        </div>
        <table class="data-table" id="payTable">
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>Invoice No</th><th>OCPP ID</th><th>Invoice Date</th>
            <th>Due Date</th><th>Amount Due</th><th>Received</th>
            <th>Pending</th><th>Status</th><th>Reference</th>
          </tr></thead>
          <tbody><tr><td colspan="10" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    this.loadPayments('');
  },

  async loadPayments(status) {
    const url = status ? `/cmc/payments?status=${encodeURIComponent(status)}` : '/cmc/payments';
    const rows = await App.api('GET', url);
    if (!rows) return;
    document.getElementById('payCount').textContent = `${rows.length} records`;
    const tbody = rows.map(p => `
      <tr>
        ${rsBar(p.payment_status)}
        <td>${p.invoice_no}</td>
        <td>${p.ocpp_id || '—'}</td>
        <td>${p.invoice_date || '—'}</td>
        <td>${p.due_date || '—'}</td>
        <td>₹${Number(p.invoice_amount||0).toLocaleString('en-IN')}</td>
        <td>₹${Number(p.received_amount||0).toLocaleString('en-IN')}</td>
        <td>₹${Number(p.pending_amount||0).toLocaleString('en-IN')}</td>
        <td>${pill(p.payment_status)}</td>
        <td>${p.payment_reference || '—'}</td>
      </tr>`).join('');
    document.querySelector('#payTable tbody').innerHTML =
      tbody || '<tr><td colspan="10" style="text-align:center;color:var(--text-3);padding:20px">No records</td></tr>';
  },

  filterPayments(status, btn) {
    document.querySelectorAll('.filter-bar .btn').forEach(b => {
      b.className = b === btn ? 'btn filter-btn filter-btn-active' : 'btn filter-btn filter-btn-ghost';
    });
    this.loadPayments(status);
  },

  // Upload page
  async renderUpload(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">CMC Combined Upload</div>
        <div class="page-desc">Upload one CSV with charger master + payment fields together</div>
      </div>
      <div class="card card-body" style="max-width:640px">
        <div class="form-group">
          <label class="form-label">Select CSV File</label>
          <input type="file" id="csvFile" accept=".csv" class="form-input">
        </div>
        <div style="font-size:11.5px;color:var(--text-3);margin-bottom:14px">
          Required columns: <code>ocpp_id</code> (charger), <code>invoice_no</code> (payment). All other fields optional.
        </div>
        <button class="btn btn-primary" onclick="CMC.submitUpload()">Upload &amp; Process</button>
        <div id="uploadResult" style="margin-top:16px"></div>
      </div>
      <div class="card" style="margin-top:16px">
        <div class="card-header"><div class="card-title">Upload History</div></div>
        <table class="data-table" id="uploadLogTable">
          <thead><tr><th>File</th><th>Uploaded By</th><th>Total</th><th>Success</th><th>Failed</th><th>Date</th></tr></thead>
          <tbody><tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:20px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    this.loadUploadLogs();
  },

  async submitUpload() {
    const fileInput = document.getElementById('csvFile');
    const result    = document.getElementById('uploadResult');
    if (!fileInput.files[0]) { result.innerHTML = '<span style="color:var(--red)">Please select a file</span>'; return; }
    const fd = new FormData();
    fd.append('file', fileInput.files[0]);
    result.innerHTML = '<span style="color:var(--text-3)">Processing…</span>';
    try {
      const r = await fetch('/api/cmc/combined-upload', { method: 'POST', body: fd });
      const data = await r.json();
      if (r.ok) {
        result.innerHTML = `
          <div style="padding:12px;border-radius:8px;background:var(--pill-green-bg);color:var(--pill-green-text);border:1px solid var(--green);margin-bottom:10px">
            ✓ Upload complete — ${data.success} rows processed, ${data.failed} failed
          </div>
          ${data.errors.length ? `<details><summary style="cursor:pointer;font-size:12px;color:var(--text-3)">Show ${data.errors.length} errors</summary>
            <table class="data-table" style="margin-top:8px">
              <thead><tr><th>Row</th><th>OCPP ID</th><th>Error</th></tr></thead>
              <tbody>${data.errors.map(e => `<tr><td>${e.row}</td><td>${e.ocpp_id}</td><td>${e.error}</td></tr>`).join('')}</tbody>
            </table></details>` : ''}`;
        this.loadUploadLogs();
      } else {
        result.innerHTML = `<span style="color:var(--red)">${data.error}</span>`;
      }
    } catch (e) {
      result.innerHTML = `<span style="color:var(--red)">Upload failed: ${e.message}</span>`;
    }
  },

  async loadUploadLogs() {
    const rows = await App.api('GET', '/cmc/upload-logs');
    if (!rows) return;
    const tbody = rows.map(r => `
      <tr>
        <td>${r.file_name}</td><td>${r.uploaded_by}</td>
        <td>${r.total_rows}</td><td>${r.success_rows}</td>
        <td>${r.failed_rows > 0 ? `<span style="color:var(--red)">${r.failed_rows}</span>` : '0'}</td>
        <td>${r.uploaded_at}</td>
      </tr>`).join('');
    document.querySelector('#uploadLogTable tbody').innerHTML =
      tbody || '<tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:16px">No uploads yet</td></tr>';
  },

  // Stubs — implemented in Task 4
  openCharger(ocppId) { App.navigate('cmc-chargers'); },
  raiseTicket(ocppId) { alert(`Raise ticket for ${ocppId} — coming in Tickets module`); },
  updatePayment(ocppId) { App.navigate('cmc-payments'); },
  showAddCharger() { alert('Add Charger modal — coming soon'); },
  showAddPayment() { alert('Add Payment modal — coming soon'); },
};

// ── PAGE MAP (consumed by app.js router) ───────────────────────────────────
export default {
  'cmc-dashboard': { render: (c) => CMC.renderDashboard(c) },
  'cmc-chargers':  { render: (c) => CMC.renderChargers(c) },
  'cmc-payments':  { render: (c) => CMC.renderPayments(c) },
  'cmc-upload':    { render: (c) => CMC.renderUpload(c) },
};
```

- [ ] **Step 2: Verify CMC pages render**

Start server, login, navigate to `#cmc-dashboard` — should show KPI cards.  
Navigate to `#cmc-chargers` — should show empty table with filters.  
Navigate to `#cmc-upload` — should show file input + upload history.

- [ ] **Step 3: Commit**

```bash
git add frontend/js/cmc.js
git commit -m "feat: CMC frontend pages (dashboard, charger list, payments, upload)"
```

---

## Task 4: Add Charger / Add Payment modals

**Files:**
- Modify: `frontend/js/cmc.js` — replace stub `showAddCharger()` and `showAddPayment()`

- [ ] **Step 1: Replace showAddCharger stub in cmc.js**

```javascript
  showAddCharger() {
    const existing = document.getElementById('addChargerModal');
    if (existing) existing.remove();
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-backdrop open" id="addChargerModal">
        <div class="modal">
          <div class="modal-header">
            <div class="modal-title">Add / Update Charger</div>
            <button class="modal-close" onclick="document.getElementById('addChargerModal').remove()">✕</button>
          </div>
          <div class="form-grid-2">
            <div class="form-group"><label class="form-label">OCPP ID *</label><input class="form-input" id="ac_ocpp_id" placeholder="CHG001"></div>
            <div class="form-group"><label class="form-label">Serial No</label><input class="form-input" id="ac_serial"></div>
            <div class="form-group"><label class="form-label">Customer Name</label><input class="form-input" id="ac_customer"></div>
            <div class="form-group"><label class="form-label">CPO / OEM</label><input class="form-input" id="ac_cpo"></div>
            <div class="form-group"><label class="form-label">City</label><input class="form-input" id="ac_city"></div>
            <div class="form-group"><label class="form-label">State</label><input class="form-input" id="ac_state"></div>
            <div class="form-group"><label class="form-label">Capacity (kW)</label>
              <select class="form-select" id="ac_cap">
                <option value="">Select</option>
                ${['7.4','15','22','30','60','120','180'].map(v=>`<option>${v}</option>`).join('')}
              </select>
            </div>
            <div class="form-group"><label class="form-label">CMC Status</label>
              <select class="form-select" id="ac_cmc_status">
                <option>Not Active</option><option>Active</option>
                <option>Renewal Due</option><option>Expired</option>
              </select>
            </div>
            <div class="form-group"><label class="form-label">CMC Start Date</label><input class="form-input" type="date" id="ac_cmc_start"></div>
            <div class="form-group"><label class="form-label">CMC End Date</label><input class="form-input" type="date" id="ac_cmc_end"></div>
            <div class="form-group"><label class="form-label">Latitude</label><input class="form-input" id="ac_lat" placeholder="18.5204"></div>
            <div class="form-group"><label class="form-label">Longitude</label><input class="form-input" id="ac_lng" placeholder="73.8567"></div>
          </div>
          <div id="acError" style="color:var(--red);font-size:12px;margin-top:8px"></div>
          <div class="modal-footer">
            <button class="btn btn-outline" onclick="document.getElementById('addChargerModal').remove()">Cancel</button>
            <button class="btn btn-primary" onclick="CMC.saveCharger()">Save Charger</button>
          </div>
        </div>
      </div>`);
  },

  async saveCharger() {
    const g = id => document.getElementById(id)?.value || '';
    const payload = {
      ocpp_id: g('ac_ocpp_id'), charger_serial_no: g('ac_serial'),
      customer_name: g('ac_customer'), cpo_oem: g('ac_cpo'),
      city: g('ac_city'), state: g('ac_state'),
      capacity_kw: g('ac_cap'), cmc_status: g('ac_cmc_status'),
      cmc_start_date: g('ac_cmc_start'), cmc_end_date: g('ac_cmc_end'),
      latitude: parseFloat(g('ac_lat')) || null,
      longitude: parseFloat(g('ac_lng')) || null,
    };
    if (!payload.ocpp_id) {
      document.getElementById('acError').textContent = 'OCPP ID is required';
      return;
    }
    try {
      await App.api('POST', '/cmc/chargers', payload);
      document.getElementById('addChargerModal').remove();
      this.loadChargers();
    } catch (e) {
      document.getElementById('acError').textContent = e.message;
    }
  },

  showAddPayment() {
    const existing = document.getElementById('addPayModal');
    if (existing) existing.remove();
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-backdrop open" id="addPayModal">
        <div class="modal">
          <div class="modal-header">
            <div class="modal-title">Add / Update Payment</div>
            <button class="modal-close" onclick="document.getElementById('addPayModal').remove()">✕</button>
          </div>
          <div class="form-grid-2">
            <div class="form-group"><label class="form-label">Invoice No *</label><input class="form-input" id="ap_inv"></div>
            <div class="form-group"><label class="form-label">OCPP ID</label><input class="form-input" id="ap_ocpp"></div>
            <div class="form-group"><label class="form-label">Invoice Date</label><input class="form-input" type="date" id="ap_idate"></div>
            <div class="form-group"><label class="form-label">Due Date</label><input class="form-input" type="date" id="ap_due"></div>
            <div class="form-group"><label class="form-label">Invoice Amount (₹)</label><input class="form-input" type="number" id="ap_amount"></div>
            <div class="form-group"><label class="form-label">Received Amount (₹)</label><input class="form-input" type="number" id="ap_received" value="0"></div>
            <div class="form-group"><label class="form-label">Payment Mode</label>
              <select class="form-select" id="ap_mode">
                <option value="">Select</option>
                <option>NEFT</option><option>RTGS</option><option>Cheque</option><option>UPI</option><option>Cash</option>
              </select>
            </div>
            <div class="form-group"><label class="form-label">Payment Reference</label><input class="form-input" id="ap_ref"></div>
            <div class="form-group"><label class="form-label">Payment Date</label><input class="form-input" type="date" id="ap_pdate"></div>
            <div class="form-group"><label class="form-label">Remarks</label><input class="form-input" id="ap_remarks"></div>
          </div>
          <div id="apError" style="color:var(--red);font-size:12px;margin-top:8px"></div>
          <div class="modal-footer">
            <button class="btn btn-outline" onclick="document.getElementById('addPayModal').remove()">Cancel</button>
            <button class="btn btn-primary" onclick="CMC.savePayment()">Save Payment</button>
          </div>
        </div>
      </div>`);
  },

  async savePayment() {
    const g = id => document.getElementById(id)?.value || '';
    const payload = {
      invoice_no: g('ap_inv'), ocpp_id: g('ap_ocpp'),
      invoice_date: g('ap_idate'), due_date: g('ap_due'),
      invoice_amount: parseFloat(g('ap_amount')) || 0,
      received_amount: parseFloat(g('ap_received')) || 0,
      payment_mode: g('ap_mode'), payment_reference: g('ap_ref'),
      payment_date: g('ap_pdate'), remarks: g('ap_remarks'),
    };
    if (!payload.invoice_no) {
      document.getElementById('apError').textContent = 'Invoice No is required';
      return;
    }
    try {
      await App.api('POST', '/cmc/payments', payload);
      document.getElementById('addPayModal').remove();
      this.loadPayments('');
    } catch (e) {
      document.getElementById('apError').textContent = e.message;
    }
  },
```

- [ ] **Step 2: Test modal flow**

In browser:  
- Navigate to `#cmc-chargers` → click "+ Add Charger" → fill in OCPP ID → Save → charger appears in table  
- Navigate to `#cmc-payments` → click "+ Add Payment" → fill invoice → Save → payment appears

- [ ] **Step 3: Commit**

```bash
git add frontend/js/cmc.js
git commit -m "feat: Add Charger and Add Payment modals with validation"
```

---

## Phase 2 Complete — Verification Checklist

- [ ] All 8 CMC service tests pass: `python -m pytest backend/tests/test_cmc.py -v`
- [ ] `GET /api/cmc/dashboard` returns correct counts
- [ ] `POST /api/cmc/combined-upload` with a valid CSV returns success/error summary
- [ ] CMC Dashboard page loads KPI cards
- [ ] Charger Master page loads table, filters work, hover popup shows
- [ ] Payments page loads, status filter works
- [ ] Upload page shows upload history after a CSV upload
- [ ] Add Charger modal creates record visible in table
- [ ] Add Payment modal creates record with correct status (Full/Partial/Overdue/Pending)
