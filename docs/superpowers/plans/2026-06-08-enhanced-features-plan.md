# Q-Service360 Enhanced Features Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement 8 integrated features (Contacts, Charger Exclusion, CMC Payments Edit, Payment Cards, Manual Tickets, Ticket Edit, Admin Config) with full test coverage.

**Architecture:** Follows existing Flask blueprint + vanilla JS pattern. Database migrations in db.py, new services for contacts and enhanced CMC logic, new frontend pages for Contacts and Config, enhanced existing pages for CMC and Tickets.

**Tech Stack:** Flask, SQLite3, Vanilla JS (ES modules), pytest, existing patterns (cmc.js, cmc_service.py)

---

## File Structure Overview

### Backend Files (New)
- `backend/routes/contacts.py` — Contact CRUD API
- `backend/services/contacts_service.py` — Contact business logic
- `backend/routes/admin.py` — Extend with admin config endpoints

### Backend Files (Modified)
- `backend/database/db.py` — Add migrations for new tables/columns
- `backend/routes/cmc.py` — Add charger exclusion, payment edit, dashboard summary
- `backend/routes/tickets.py` — Add manual creation, full edit
- `backend/services/cmc_service.py` — Enhance for exclusion filtering, payment cards

### Frontend Files (New)
- `frontend/js/pages/contacts.js` — Contacts list, CRUD modals, data completeness card
- `frontend/js/pages/configuration.js` — Admin config form (editable settings)

### Frontend Files (Modified)
- `frontend/js/app.js` — Add route entries for contacts and configuration
- `frontend/js/cmc.js` — Add payment summary cards, edit modal, exclusion filter
- `frontend/js/tickets.js` (or embedded in app.js) — Add raise ticket modal, edit modal

### Test Files (New)
- `backend/tests/test_contacts.py` — Contact endpoints
- `backend/tests/test_cmc_enhanced.py` — Exclusion, payment edit, summary cards
- `backend/tests/test_tickets_enhanced.py` — Manual creation, full edit

---

## Phase 1: Database Migrations

### Task 1: Add Charger Exclusion Columns

**Files:**
- Modify: `backend/database/db.py`

- [ ] **Step 1: Read current migrate_db() function**

Open `backend/database/db.py` and locate the `migrate_db()` function (lines 22-36).

- [ ] **Step 2: Add charger exclusion migrations**

In the `migrations` list in `migrate_db()`, add these three migrations:

```python
def migrate_db():
    """Run additive migrations — safe to call on every startup."""
    migrations = [
        # Existing migrations...
        "ALTER TABLE tickets ADD COLUMN ticket_type TEXT",
        "CREATE INDEX IF NOT EXISTS idx_tickets_type_status ON tickets(ticket_type, status)",
        # NEW: Charger exclusion
        "ALTER TABLE charger_master ADD COLUMN excluded_from_cmc INTEGER DEFAULT 0",
        "ALTER TABLE charger_master ADD COLUMN excluded_reason TEXT",
        "ALTER TABLE charger_master ADD COLUMN excluded_date TEXT",
    ]
    with get_db() as con:
        for sql in migrations:
            try:
                con.execute(sql)
                con.commit()
            except Exception:
                pass
```

- [ ] **Step 3: Commit**

```bash
cd backend && git add database/db.py && git commit -m "db: add charger exclusion columns (excluded_from_cmc, excluded_reason, excluded_date)"
```

---

### Task 2: Add CMC Payments Enhancement Columns

**Files:**
- Modify: `backend/database/db.py`

- [ ] **Step 1: Add CMC payments migrations**

In `migrate_db()` migrations list, add:

```python
        "ALTER TABLE cmc_payments ADD COLUMN customer_invoice_no TEXT",
        "ALTER TABLE cmc_payments ADD COLUMN cmc_start_date TEXT",
        "ALTER TABLE cmc_payments ADD COLUMN cmc_end_date TEXT",
```

- [ ] **Step 2: Commit**

```bash
cd backend && git add database/db.py && git commit -m "db: add CMC payment enhancement columns (customer_invoice_no, cmc_start_date, cmc_end_date)"
```

---

### Task 3: Create Customers Table

**Files:**
- Modify: `backend/database/db.py`

- [ ] **Step 1: Add customers table migration**

In `migrate_db()` migrations list, add:

```python
        """CREATE TABLE IF NOT EXISTS customers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_name TEXT UNIQUE NOT NULL,
            contact_person TEXT,
            designation TEXT,
            mobile_no TEXT,
            email TEXT,
            city TEXT,
            state TEXT,
            customer_type TEXT,
            assigned_spoc TEXT,
            preferred_contact_method TEXT,
            remarks TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now'))
        )""",
        "CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(customer_name)",
        "CREATE INDEX IF NOT EXISTS idx_customers_mobile ON customers(mobile_no)",
        "CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email)",
```

- [ ] **Step 2: Commit**

```bash
cd backend && git add database/db.py && git commit -m "db: create customers table with indices"
```

---

### Task 4: Create Admin Config Table

**Files:**
- Modify: `backend/database/db.py`

- [ ] **Step 1: Add admin_config table migration**

In `migrate_db()` migrations list, add:

```python
        """CREATE TABLE IF NOT EXISTS admin_config (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            config_key TEXT UNIQUE NOT NULL,
            config_value TEXT,
            config_type TEXT,
            description TEXT,
            updated_by TEXT,
            updated_at TEXT DEFAULT (datetime('now'))
        )""",
        "INSERT OR IGNORE INTO admin_config(config_key, config_value, config_type, description) VALUES ('followup_days_threshold', '30', 'int', 'Days before expiry to trigger Need Followup')",
        "INSERT OR IGNORE INTO admin_config(config_key, config_value, config_type, description) VALUES ('excluded_charger_visible', '0', 'boolean', 'Show excluded chargers in CMC lists')",
        "INSERT OR IGNORE INTO admin_config(config_key, config_value, config_type, description) VALUES ('auto_ticket_enabled', '1', 'boolean', 'Enable automatic ticket creation')",
```

- [ ] **Step 2: Commit**

```bash
cd backend && git add database/db.py && git commit -m "db: create admin_config table with default settings"
```

---

### Task 5: Add Ticket Enhancement Columns

**Files:**
- Modify: `backend/database/db.py`

- [ ] **Step 1: Add ticket columns migration**

In `migrate_db()` migrations list, add:

```python
        "ALTER TABLE tickets ADD COLUMN resolution_notes TEXT",
        "ALTER TABLE tickets ADD COLUMN ticket_type TEXT DEFAULT 'Automated'",
```

- [ ] **Step 2: Verify migrations are idempotent**

Check that all migrations use `IF NOT EXISTS` or wrapped in try/except (already done in migrate_db).

- [ ] **Step 3: Commit**

```bash
cd backend && git add database/db.py && git commit -m "db: add ticket enhancement columns (resolution_notes, ticket_type)"
```

- [ ] **Step 4: Test migrations run**

Run the app to ensure migrations don't error:

```bash
cd backend && python -c "from database.db import migrate_db; migrate_db(); print('Migrations OK')"
```

Expected: "Migrations OK" with no errors.

---

## Phase 2: Backend Services & Routes

### Task 6: Create Contacts Service

**Files:**
- Create: `backend/services/contacts_service.py`

- [ ] **Step 1: Create contacts_service.py**

```python
from database.db import query, execute, now

def list_contacts(page=1, limit=50):
    """List customers paginated."""
    offset = (page - 1) * limit
    rows = query(
        'SELECT * FROM customers ORDER BY customer_name LIMIT ? OFFSET ?',
        (limit, offset)
    )
    total = query('SELECT COUNT(*) as cnt FROM customers')[0]['cnt']
    return {'contacts': rows, 'total': total, 'page': page, 'limit': limit}

def search_contacts(q):
    """Search by name, phone, email."""
    q = f'%{q}%'
    return query(
        '''SELECT * FROM customers 
           WHERE customer_name LIKE ? OR mobile_no LIKE ? OR email LIKE ?
           ORDER BY customer_name''',
        (q, q, q)
    )

def get_contact(contact_id):
    """Get single contact."""
    rows = query('SELECT * FROM customers WHERE id=?', (contact_id,))
    return rows[0] if rows else None

def create_contact(data):
    """Create new customer."""
    rid = execute(
        '''INSERT INTO customers
           (customer_name, contact_person, designation, mobile_no, email, city, state, customer_type, assigned_spoc, preferred_contact_method, remarks)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)''',
        (data.get('customer_name'), data.get('contact_person'), data.get('designation'),
         data.get('mobile_no'), data.get('email'), data.get('city'), data.get('state'),
         data.get('customer_type'), data.get('assigned_spoc'), data.get('preferred_contact_method'),
         data.get('remarks'))
    )
    return rid

def update_contact(contact_id, data):
    """Update customer."""
    updates = {}
    fields = ['customer_name', 'contact_person', 'designation', 'mobile_no', 'email', 'city', 'state', 'customer_type', 'assigned_spoc', 'preferred_contact_method', 'remarks']
    for f in fields:
        if f in data and data[f] is not None:
            updates[f] = data[f]
    if updates:
        updates['updated_at'] = now()
        set_clause = ','.join(f'{k}=?' for k in updates.keys())
        execute(
            f'UPDATE customers SET {set_clause} WHERE id=?',
            list(updates.values()) + [contact_id]
        )
    return get_contact(contact_id)

def delete_contact(contact_id):
    """Delete customer."""
    execute('DELETE FROM customers WHERE id=?', (contact_id,))
    return {'ok': True}

def missing_contact_data():
    """Count chargers without contact info."""
    result = query('''
        SELECT COUNT(DISTINCT cm.customer_name) as total_chargers,
               COUNT(DISTINCT c.customer_name) as with_contact
        FROM charger_master cm
        LEFT JOIN customers c ON LOWER(cm.customer_name) = LOWER(c.customer_name)
    ''')[0]
    total = result['total_chargers'] or 0
    with_contact = result['with_contact'] or 0
    missing = total - with_contact
    pct = round((with_contact / total * 100), 1) if total > 0 else 0
    return {
        'total_chargers': total,
        'with_contact_info': with_contact,
        'missing': missing,
        'missing_percent': pct
    }

def import_missing_from_chargers():
    """Create contact stubs from charger_master."""
    # Get unique customer names not in customers table
    missing = query('''
        SELECT DISTINCT cm.customer_name
        FROM charger_master cm
        LEFT JOIN customers c ON LOWER(cm.customer_name) = LOWER(c.customer_name)
        WHERE c.id IS NULL AND cm.customer_name IS NOT NULL
    ''')
    count = 0
    for row in missing:
        try:
            execute(
                'INSERT INTO customers(customer_name) VALUES (?)',
                (row['customer_name'],)
            )
            count += 1
        except:
            pass  # Duplicate key or constraint
    return {'imported': count}
```

- [ ] **Step 2: Commit**

```bash
cd backend && git add services/contacts_service.py && git commit -m "feat: add contacts_service with CRUD and data completeness logic"
```

---

### Task 7: Create Contacts Route

**Files:**
- Create: `backend/routes/contacts.py`

- [ ] **Step 1: Create contacts.py**

```python
from flask import Blueprint, request, jsonify, session
from middleware.auth import require_login
from services.contacts_service import (
    list_contacts, search_contacts, get_contact, create_contact,
    update_contact, delete_contact, missing_contact_data, import_missing_from_chargers
)

bp = Blueprint('contacts', __name__, url_prefix='/api/contacts')

@bp.get('')
@require_login
def list_all():
    page = int(request.args.get('page', 1))
    return jsonify(list_contacts(page))

@bp.get('/search')
@require_login
def search():
    q = request.args.get('q', '').strip()
    if not q:
        return jsonify([])
    return jsonify(search_contacts(q))

@bp.get('/missing-data')
@require_login
def missing_data():
    return jsonify(missing_contact_data())

@bp.post('')
@require_login
def create():
    data = request.get_json(force=True)
    if not data.get('customer_name'):
        return jsonify(error='customer_name required'), 400
    try:
        rid = create_contact(data)
        return jsonify(get_contact(rid))
    except Exception as e:
        return jsonify(error=str(e)), 400

@bp.get('/<int:contact_id>')
@require_login
def detail(contact_id):
    c = get_contact(contact_id)
    if not c:
        return jsonify(error='Not found'), 404
    return jsonify(c)

@bp.put('/<int:contact_id>')
@require_login
def update(contact_id):
    if not get_contact(contact_id):
        return jsonify(error='Not found'), 404
    data = request.get_json(force=True)
    return jsonify(update_contact(contact_id, data))

@bp.delete('/<int:contact_id>')
@require_login
def delete(contact_id):
    if not get_contact(contact_id):
        return jsonify(error='Not found'), 404
    return jsonify(delete_contact(contact_id))

@bp.post('/import-from-chargers')
@require_login
def import_chargers():
    return jsonify(import_missing_from_chargers())
```

- [ ] **Step 2: Register blueprint in app.py**

Open `backend/app.py` and add (after line 42):

```python
    from routes.contacts import bp as contacts_bp
    app.register_blueprint(contacts_bp)
```

- [ ] **Step 3: Commit**

```bash
cd backend && git add routes/contacts.py app.py && git commit -m "feat: add contacts API routes (CRUD, search, missing-data, import)"
```

---

### Task 8: Enhance CMC Service for Charger Exclusion

**Files:**
- Modify: `backend/services/cmc_service.py`

- [ ] **Step 1: Find get_chargers() function**

Open `backend/services/cmc_service.py` and locate `get_chargers()` (around line 40-60).

- [ ] **Step 2: Add excluded filter logic**

Modify the `get_chargers()` function to accept an `excluded` parameter:

```python
def get_chargers(filters=None):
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
    
    rows = query(
        f'SELECT * FROM charger_master WHERE {" AND ".join(where)} ORDER BY created_at DESC',
        params
    )
    return rows
```

- [ ] **Step 3: Commit**

```bash
cd backend && git add services/cmc_service.py && git commit -m "feat: add excluded_from_cmc filtering to get_chargers()"
```

---

### Task 9: Enhance CMC Service for Payment Cards

**Files:**
- Modify: `backend/services/cmc_service.py`

- [ ] **Step 1: Add payment summary function**

Add this new function to cmc_service.py:

```python
def get_payment_summary():
    """Return payment status cards and need-followup count."""
    from database.db import query
    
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
```

- [ ] **Step 2: Commit**

```bash
cd backend && git add services/cmc_service.py && git commit -m "feat: add get_payment_summary() for payment status cards"
```

---

### Task 10: Add CMC Route for Charger Exclusion

**Files:**
- Modify: `backend/routes/cmc.py`

- [ ] **Step 1: Add exclude endpoint**

In `backend/routes/cmc.py`, add after the `create_charger()` function:

```python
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
    
    rows = query('SELECT * FROM charger_master WHERE ocpp_id=?', (ocpp_id,))
    return jsonify(rows[0] if rows else {'error': 'Not found'}), 200 if rows else 404
```

- [ ] **Step 2: Commit**

```bash
cd backend && git add routes/cmc.py && git commit -m "feat: add PUT /cmc/chargers/<ocpp_id>/exclude endpoint"
```

---

### Task 11: Add CMC Payment Edit Endpoint

**Files:**
- Modify: `backend/routes/cmc.py`

- [ ] **Step 1: Add payment edit endpoint**

In `backend/routes/cmc.py`, add after `create_payment()`:

```python
@bp.post('/payments/<int:payment_id>/edit')
@require_login
def edit_payment(payment_id):
    data = request.get_json(force=True)
    
    # Validate payment exists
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
    
    updated = query('SELECT * FROM cmc_payments WHERE id=?', (payment_id,))
    return jsonify(updated[0] if updated else {'error': 'Not found'})
```

- [ ] **Step 2: Commit**

```bash
cd backend && git add routes/cmc.py && git commit -m "feat: add POST /cmc/payments/<id>/edit endpoint for full payment editing"
```

---

### Task 12: Add CMC Dashboard Summary Endpoint

**Files:**
- Modify: `backend/routes/cmc.py`

- [ ] **Step 1: Add dashboard summary endpoint**

In `backend/routes/cmc.py`, add after the `dashboard()` function:

```python
@bp.get('/dashboard/summary')
@require_login
def dashboard_summary():
    from services.cmc_service import get_payment_summary
    return jsonify(get_payment_summary())
```

- [ ] **Step 2: Commit**

```bash
cd backend && git add routes/cmc.py && git commit -m "feat: add GET /cmc/dashboard/summary endpoint for payment status cards"
```

---

### Task 13: Add Manual Ticket Creation Endpoint

**Files:**
- Modify: `backend/routes/tickets.py`

- [ ] **Step 1: Add create ticket endpoint**

In `backend/routes/tickets.py`, add before the `list_tickets()` function:

```python
import uuid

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
    
    created = query('SELECT * FROM tickets WHERE ticket_no=?', (ticket_no,))
    return jsonify(created[0] if created else {'error': 'Failed to create'})
```

- [ ] **Step 2: Commit**

```bash
cd backend && git add routes/tickets.py && git commit -m "feat: add POST /tickets endpoint for manual ticket creation"
```

---

### Task 14: Add Full Ticket Edit Endpoint

**Files:**
- Modify: `backend/routes/tickets.py`

- [ ] **Step 1: Add ticket edit endpoint**

In `backend/routes/tickets.py`, replace the `update_status()` function with:

```python
@bp.put('/<ticket_no>')
@require_login
def update_ticket(ticket_no):
    data = request.get_json(force=True)
    
    rows = query('SELECT * FROM tickets WHERE ticket_no=?', (ticket_no,))
    if not rows:
        return jsonify(error='Ticket not found'), 404
    
    updates = {}
    editable_fields = ['status', 'priority', 'title', 'description', 'assigned_to', 'resolution_notes']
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
    
    updated = query('SELECT * FROM tickets WHERE ticket_no=?', (ticket_no,))
    return jsonify(updated[0] if updated else {'error': 'Not found'})

# Keep old endpoint for backward compatibility
@bp.post('/<ticket_no>/status')
@require_login
def update_status(ticket_no):
    data = request.get_json(force=True)
    new_status = (data.get('status') or '').strip()
    comment = (data.get('comment') or '').strip()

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

    updated = query('SELECT * FROM tickets WHERE ticket_no=?', (ticket_no,))
    return jsonify(updated[0])
```

- [ ] **Step 2: Commit**

```bash
cd backend && git add routes/tickets.py && git commit -m "feat: add PUT /tickets/<ticket_no> endpoint for full ticket editing"
```

---

### Task 15: Add Admin Config Routes

**Files:**
- Modify: `backend/routes/admin.py`

- [ ] **Step 1: Add config endpoints**

In `backend/routes/admin.py`, add at the end (before any closing braces):

```python
@bp.get('/config')
@require_login
def list_config():
    if session.get('role') != 'Admin':
        return jsonify(error='Forbidden'), 403
    return jsonify(query('SELECT * FROM admin_config ORDER BY config_key'))

@bp.get('/config/<config_key>')
@require_login
def get_config(config_key):
    if session.get('role') != 'Admin':
        return jsonify(error='Forbidden'), 403
    rows = query('SELECT * FROM admin_config WHERE config_key=?', (config_key,))
    return jsonify(rows[0] if rows else {'error': 'Not found'}), 200 if rows else 404

@bp.put('/config/<config_key>')
@require_login
def update_config(config_key):
    if session.get('role') != 'Admin':
        return jsonify(error='Forbidden'), 403
    
    data = request.get_json(force=True)
    new_value = data.get('config_value')
    
    rows = query('SELECT * FROM admin_config WHERE config_key=?', (config_key,))
    if not rows:
        return jsonify(error='Config not found'), 404
    
    execute(
        'UPDATE admin_config SET config_value=?, updated_by=?, updated_at=? WHERE config_key=?',
        (new_value, session.get('username', 'system'), now(), config_key)
    )
    
    updated = query('SELECT * FROM admin_config WHERE config_key=?', (config_key,))
    return jsonify(updated[0])
```

- [ ] **Step 2: Commit**

```bash
cd backend && git add routes/admin.py && git commit -m "feat: add GET/PUT /admin/config endpoints for system settings"
```

---

## Phase 3: Frontend Pages

### Task 16: Create Contacts Page

**Files:**
- Create: `frontend/js/pages/contacts.js`

- [ ] **Step 1: Create contacts.js module**

```javascript
'use strict';

const Contacts = {

  async renderList(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">Customer Contacts</div>
        <div class="page-desc">Manage customer contact information</div>
      </div>
      
      <div class="card">
        <div class="card-header">
          <div class="card-title">Data Completeness</div>
        </div>
        <div style="padding:20px; background:var(--bg-2); border-radius:8px; margin-bottom:20px">
          <div id="completenessCard" style="display:flex; gap:20px; flex-wrap:wrap">
            <div style="flex:1; min-width:150px">
              <div style="font-size:12px; color:var(--text-2)">Total Chargers</div>
              <div style="font-size:28px; font-weight:bold; color:var(--text-1)" id="totalChargers">—</div>
            </div>
            <div style="flex:1; min-width:150px">
              <div style="font-size:12px; color:var(--text-2)">With Contact Info</div>
              <div style="font-size:28px; font-weight:bold; color:var(--text-1)" id="withContact">—</div>
            </div>
            <div style="flex:1; min-width:150px">
              <div style="font-size:12px; color:var(--text-2)">Missing</div>
              <div style="font-size:28px; font-weight:bold; color:var(--red)" id="missing">—</div>
            </div>
            <div style="flex:1; min-width:150px">
              <div style="font-size:12px; color:var(--text-2)">Percentage</div>
              <div style="font-size:28px; font-weight:bold; color:var(--text-1)" id="percentage">—</div>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">Customers</div>
          <div style="display:flex; gap:8px">
            <input type="text" id="searchInput" placeholder="Search name, phone, email..." style="padding:8px; border:1px solid var(--border); border-radius:4px; width:250px">
            <button onclick="Contacts.openAddModal()" class="btn btn-primary">+ Add Customer</button>
            <button onclick="Contacts.importMissing()" class="btn btn-secondary">Import Missing</button>
          </div>
        </div>
        <div id="contactsTable">Loading...</div>
        <div id="pagination" style="text-align:center; padding:20px; color:var(--text-2)"></div>
      </div>`;

    // Load data
    await this.loadMissingData();
    await this.loadContacts();
    
    // Search on input
    document.getElementById('searchInput').addEventListener('input', (e) => this.handleSearch(e.target.value));
  },

  async loadMissingData() {
    const data = await App.api('GET', '/contacts/missing-data');
    if (data) {
      document.getElementById('totalChargers').textContent = data.total_chargers;
      document.getElementById('withContact').textContent = data.with_contact_info;
      document.getElementById('missing').textContent = data.missing;
      document.getElementById('percentage').textContent = `${data.missing_percent}%`;
    }
  },

  async loadContacts(page = 1) {
    const data = await App.api('GET', `/contacts?page=${page}`);
    if (!data || !data.contacts) return;
    
    const html = `
      <table class="data-table">
        <thead><tr>
          <th>Customer Name</th>
          <th>Contact Person</th>
          <th>Mobile</th>
          <th>Email</th>
          <th>City</th>
          <th>State</th>
          <th>SPOC</th>
          <th style="width:80px">Actions</th>
        </tr></thead>
        <tbody>
          ${data.contacts.map(c => `
            <tr>
              <td>${c.customer_name || '—'}</td>
              <td>${c.contact_person || '—'}</td>
              <td>${c.mobile_no || '—'}</td>
              <td>${c.email || '—'}</td>
              <td>${c.city || '—'}</td>
              <td>${c.state || '—'}</td>
              <td>${c.assigned_spoc || '—'}</td>
              <td style="text-align:right">
                <button onclick="Contacts.openEditModal(${c.id})" class="link-btn">Edit</button>
                <button onclick="Contacts.deleteContact(${c.id})" class="link-btn" style="color:var(--red)">Delete</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>`;
    document.getElementById('contactsTable').innerHTML = html;
    
    // Pagination
    if (data.total > data.limit) {
      const totalPages = Math.ceil(data.total / data.limit);
      const paginationHtml = Array.from({length: totalPages}, (_, i) => {
        const p = i + 1;
        const active = p === page ? 'style="font-weight:bold"' : '';
        return `<button ${active} onclick="Contacts.loadContacts(${p})" style="margin:0 4px; padding:4px 8px">${p}</button>`;
      }).join('');
      document.getElementById('pagination').innerHTML = paginationHtml;
    }
  },

  async handleSearch(q) {
    if (!q) {
      this.loadContacts();
      return;
    }
    const results = await App.api('GET', `/contacts/search?q=${encodeURIComponent(q)}`);
    if (!results) return;
    
    const html = `
      <table class="data-table">
        <thead><tr>
          <th>Customer Name</th>
          <th>Contact Person</th>
          <th>Mobile</th>
          <th>Email</th>
          <th>City</th>
          <th>State</th>
          <th>SPOC</th>
          <th style="width:80px">Actions</th>
        </tr></thead>
        <tbody>
          ${results.map(c => `
            <tr>
              <td>${c.customer_name || '—'}</td>
              <td>${c.contact_person || '—'}</td>
              <td>${c.mobile_no || '—'}</td>
              <td>${c.email || '—'}</td>
              <td>${c.city || '—'}</td>
              <td>${c.state || '—'}</td>
              <td>${c.assigned_spoc || '—'}</td>
              <td style="text-align:right">
                <button onclick="Contacts.openEditModal(${c.id})" class="link-btn">Edit</button>
                <button onclick="Contacts.deleteContact(${c.id})" class="link-btn" style="color:var(--red)">Delete</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>`;
    document.getElementById('contactsTable').innerHTML = html;
    document.getElementById('pagination').innerHTML = '';
  },

  openAddModal() {
    const html = `
      <div class="modal-overlay" onclick="App.closeModal()">
        <div class="modal" onclick="event.stopPropagation()">
          <div class="modal-header">
            <div class="modal-title">Add Customer</div>
            <button onclick="App.closeModal()" class="close-btn">×</button>
          </div>
          <div class="modal-body">
            <form id="contactForm">
              <div class="form-group">
                <label>Customer Name *</label>
                <input type="text" id="customerName" required>
              </div>
              <div class="form-group">
                <label>Contact Person</label>
                <input type="text" id="contactPerson">
              </div>
              <div class="form-group">
                <label>Designation</label>
                <input type="text" id="designation">
              </div>
              <div class="form-group">
                <label>Mobile</label>
                <input type="tel" id="mobileNo">
              </div>
              <div class="form-group">
                <label>Email</label>
                <input type="email" id="email">
              </div>
              <div class="form-group">
                <label>City</label>
                <input type="text" id="city">
              </div>
              <div class="form-group">
                <label>State</label>
                <input type="text" id="state">
              </div>
              <div class="form-group">
                <label>Customer Type</label>
                <select id="customerType">
                  <option value="">—</option>
                  <option value="Individual">Individual</option>
                  <option value="Business">Business</option>
                  <option value="OEM">OEM</option>
                  <option value="Partner">Partner</option>
                </select>
              </div>
              <div class="form-group">
                <label>Assigned SPOC</label>
                <input type="text" id="assignedSpoc">
              </div>
              <div class="form-group">
                <label>Preferred Contact Method</label>
                <select id="preferredContactMethod">
                  <option value="">—</option>
                  <option value="Call">Call</option>
                  <option value="Email">Email</option>
                  <option value="WhatsApp">WhatsApp</option>
                </select>
              </div>
              <div class="form-group">
                <label>Remarks</label>
                <textarea id="remarks" rows="3"></textarea>
              </div>
            </form>
          </div>
          <div class="modal-footer">
            <button onclick="App.closeModal()" class="btn btn-secondary">Cancel</button>
            <button onclick="Contacts.saveContact()" class="btn btn-primary">Save</button>
          </div>
        </div>
      </div>`;
    App._modal = html;
    document.body.insertAdjacentHTML('beforeend', html);
  },

  async openEditModal(contactId) {
    const contact = await App.api('GET', `/contacts/${contactId}`);
    if (!contact) {
      App.toast('Contact not found', 'error');
      return;
    }
    
    const html = `
      <div class="modal-overlay" onclick="App.closeModal()">
        <div class="modal" onclick="event.stopPropagation()">
          <div class="modal-header">
            <div class="modal-title">Edit Customer</div>
            <button onclick="App.closeModal()" class="close-btn">×</button>
          </div>
          <div class="modal-body">
            <form id="contactForm">
              <div class="form-group">
                <label>Customer Name *</label>
                <input type="text" id="customerName" value="${contact.customer_name || ''}" required>
              </div>
              <div class="form-group">
                <label>Contact Person</label>
                <input type="text" id="contactPerson" value="${contact.contact_person || ''}">
              </div>
              <div class="form-group">
                <label>Designation</label>
                <input type="text" id="designation" value="${contact.designation || ''}">
              </div>
              <div class="form-group">
                <label>Mobile</label>
                <input type="tel" id="mobileNo" value="${contact.mobile_no || ''}">
              </div>
              <div class="form-group">
                <label>Email</label>
                <input type="email" id="email" value="${contact.email || ''}">
              </div>
              <div class="form-group">
                <label>City</label>
                <input type="text" id="city" value="${contact.city || ''}">
              </div>
              <div class="form-group">
                <label>State</label>
                <input type="text" id="state" value="${contact.state || ''}">
              </div>
              <div class="form-group">
                <label>Customer Type</label>
                <select id="customerType">
                  <option value="">—</option>
                  <option value="Individual" ${contact.customer_type === 'Individual' ? 'selected' : ''}>Individual</option>
                  <option value="Business" ${contact.customer_type === 'Business' ? 'selected' : ''}>Business</option>
                  <option value="OEM" ${contact.customer_type === 'OEM' ? 'selected' : ''}>OEM</option>
                  <option value="Partner" ${contact.customer_type === 'Partner' ? 'selected' : ''}>Partner</option>
                </select>
              </div>
              <div class="form-group">
                <label>Assigned SPOC</label>
                <input type="text" id="assignedSpoc" value="${contact.assigned_spoc || ''}">
              </div>
              <div class="form-group">
                <label>Preferred Contact Method</label>
                <select id="preferredContactMethod">
                  <option value="">—</option>
                  <option value="Call" ${contact.preferred_contact_method === 'Call' ? 'selected' : ''}>Call</option>
                  <option value="Email" ${contact.preferred_contact_method === 'Email' ? 'selected' : ''}>Email</option>
                  <option value="WhatsApp" ${contact.preferred_contact_method === 'WhatsApp' ? 'selected' : ''}>WhatsApp</option>
                </select>
              </div>
              <div class="form-group">
                <label>Remarks</label>
                <textarea id="remarks" rows="3">${contact.remarks || ''}</textarea>
              </div>
            </form>
          </div>
          <div class="modal-footer">
            <button onclick="App.closeModal()" class="btn btn-secondary">Cancel</button>
            <button onclick="Contacts.saveContact(${contactId})" class="btn btn-primary">Save</button>
          </div>
        </div>
      </div>`;
    App._modal = html;
    document.body.insertAdjacentHTML('beforeend', html);
  },

  async saveContact(contactId = null) {
    const data = {
      customer_name: document.getElementById('customerName').value,
      contact_person: document.getElementById('contactPerson').value,
      designation: document.getElementById('designation').value,
      mobile_no: document.getElementById('mobileNo').value,
      email: document.getElementById('email').value,
      city: document.getElementById('city').value,
      state: document.getElementById('state').value,
      customer_type: document.getElementById('customerType').value,
      assigned_spoc: document.getElementById('assignedSpoc').value,
      preferred_contact_method: document.getElementById('preferredContactMethod').value,
      remarks: document.getElementById('remarks').value
    };
    
    if (!data.customer_name) {
      App.toast('Customer Name is required', 'error');
      return;
    }
    
    try {
      const method = contactId ? 'PUT' : 'POST';
      const url = contactId ? `/contacts/${contactId}` : '/contacts';
      await App.api(method, url, data);
      App.closeModal();
      App.toast(contactId ? 'Contact updated' : 'Contact created', 'success');
      this.loadContacts();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  async deleteContact(contactId) {
    if (!confirm('Delete this contact?')) return;
    try {
      await App.api('DELETE', `/contacts/${contactId}`);
      App.toast('Contact deleted', 'success');
      this.loadContacts();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  async importMissing() {
    if (!confirm('Import missing customers from charger master?\nThis will create stub records for chargers without contact info.')) return;
    try {
      const result = await App.api('POST', '/contacts/import-from-chargers');
      App.toast(`Imported ${result.imported} customers`, 'success');
      await this.loadMissingData();
      await this.loadContacts();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }
};

export default { 'contacts-list': { render: (c) => Contacts.renderList(c) } };
```

- [ ] **Step 2: Commit**

```bash
cd frontend && git add js/pages/contacts.js && git commit -m "feat: add Contacts page with CRUD, search, data completeness"
```

---

### Task 17: Create Configuration Page

**Files:**
- Create: `frontend/js/pages/configuration.js`

- [ ] **Step 1: Create configuration.js module**

```javascript
'use strict';

const Configuration = {

  async renderConfig(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">System Configuration</div>
        <div class="page-desc">Admin settings for system behavior</div>
      </div>
      
      <div class="card">
        <div class="card-header">
          <div class="card-title">Settings</div>
        </div>
        <div id="configForm" style="padding:20px">Loading...</div>
      </div>`;

    await this.loadConfig();
  },

  async loadConfig() {
    const configs = await App.api('GET', '/admin/config');
    if (!configs) return;
    
    let html = `<div style="max-width:500px">`;
    for (const cfg of configs) {
      html += `
        <div class="form-group" style="margin-bottom:20px">
          <label>${this.formatLabel(cfg.config_key)}</label>
          <div style="font-size:12px; color:var(--text-2); margin-bottom:4px">${cfg.description || ''}</div>`;
      
      if (cfg.config_type === 'int') {
        html += `<input type="number" id="cfg_${cfg.config_key}" value="${cfg.config_value}" style="width:100%; padding:8px; border:1px solid var(--border); border-radius:4px">`;
      } else if (cfg.config_type === 'boolean') {
        const checked = cfg.config_value === '1' ? 'checked' : '';
        html += `<input type="checkbox" id="cfg_${cfg.config_key}" ${checked} style="width:18px; height:18px">`;
      } else {
        html += `<input type="text" id="cfg_${cfg.config_key}" value="${cfg.config_value}" style="width:100%; padding:8px; border:1px solid var(--border); border-radius:4px">`;
      }
      html += `</div>`;
    }
    html += `
      <div style="margin-top:30px">
        <button onclick="Configuration.saveConfig()" class="btn btn-primary" style="width:100%">Save Changes</button>
      </div>
    </div>`;
    
    document.getElementById('configForm').innerHTML = html;
  },

  formatLabel(key) {
    return key.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  },

  async saveConfig() {
    const configs = await App.api('GET', '/admin/config');
    for (const cfg of configs) {
      const el = document.getElementById(`cfg_${cfg.config_key}`);
      if (!el) continue;
      
      let value = el.type === 'checkbox' ? (el.checked ? '1' : '0') : el.value;
      try {
        await App.api('PUT', `/admin/config/${cfg.config_key}`, { config_value: value });
      } catch (err) {
        App.toast(`Failed to save ${cfg.config_key}`, 'error');
        return;
      }
    }
    App.toast('Configuration saved', 'success');
  }
};

export default { 'admin-config': { render: (c) => Configuration.renderConfig(c) } };
```

- [ ] **Step 2: Commit**

```bash
cd frontend && git add js/pages/configuration.js && git commit -m "feat: add Configuration page (admin only) for system settings"
```

---

### Task 18: Enhance CMC Page with Payment Cards & Exclusion

**Files:**
- Modify: `frontend/js/cmc.js`

- [ ] **Step 1: Find renderDashboard function and enhance**

Open `frontend/js/cmc.js`, locate `renderDashboard()` function (around line 89), and modify the KPI section to include payment summary cards. Replace the kpi-grid section with:

```javascript
      <div class="kpi-grid" id="cmcKpi">
        ${Array(5).fill('<div class="kpi-card"><div class="kpi-label">Loading…</div><div class="kpi-value kv-slate">—</div></div>').join('')}
      </div>
      <div class="kpi-grid" id="paymentSummary">
        ${Array(4).fill('<div class="kpi-card"><div class="kpi-label">Loading…</div><div class="kpi-value kv-slate">—</div></div>').join('')}
      </div>
```

And in the Promise.all section after line 108, add:

```javascript
      const [dash, pays, summary] = await Promise.all([
        App.api('GET', '/cmc/dashboard'),
        App.api('GET', '/cmc/payments'),
        App.api('GET', '/cmc/dashboard/summary'),
      ]);

      // ... existing dash and pays code ...

      if (summary) {
        document.getElementById('paymentSummary').innerHTML = `
          <div class="kpi-card" onclick="CMC._filterByStatus('fully_paid')" style="cursor:pointer">
            <div class="kpi-label">Fully Paid</div>
            <div class="kpi-value kv-green">${summary.fully_paid.count}</div>
            <div class="kpi-sub">₹${fmtShort(summary.fully_paid.amount)}</div>
          </div>
          <div class="kpi-card" onclick="CMC._filterByStatus('overdue')" style="cursor:pointer">
            <div class="kpi-label">Overdue</div>
            <div class="kpi-value kv-red">${summary.overdue.count}</div>
            <div class="kpi-sub">₹${fmtShort(summary.overdue.amount)}</div>
          </div>
          <div class="kpi-card" onclick="CMC._filterByStatus('pending')" style="cursor:pointer">
            <div class="kpi-label">Pending</div>
            <div class="kpi-value kv-amber">${summary.pending.count}</div>
            <div class="kpi-sub">₹${fmtShort(summary.pending.amount)}</div>
          </div>
          <div class="kpi-card" onclick="CMC._filterByStatus('need_followup')" style="cursor:pointer">
            <div class="kpi-label">Need Followup</div>
            <div class="kpi-value kv-blue">${summary.need_followup.count}</div>
            <div class="kpi-sub">₹${fmtShort(summary.need_followup.amount)} • ${summary.need_followup.threshold_days}d</div>
          </div>`;
      }
```

- [ ] **Step 2: Add _filterByStatus helper**

In the CMC object, add this helper method:

```javascript
  _filterByStatus(status) {
    // This would filter the payments table; for now just a placeholder for future enhancement
    App.toast('Filter by ' + status, 'info');
  },
```

- [ ] **Step 3: Commit**

```bash
cd frontend && git add js/cmc.js && git commit -m "feat: add payment summary cards (Fully Paid, Overdue, Pending, Need Followup) to CMC dashboard"
```

---

### Task 19: Add Payment Edit Modal to CMC Payments Page

**Files:**
- Modify: `frontend/js/cmc.js`

- [ ] **Step 1: Find renderPayments function and add edit button**

In the renderPayments() function (around line 250+), find the payments table rendering and add an Edit button. Modify the row rendering to include:

```javascript
            <td style="text-align:right">
              <button onclick="CMC.openPaymentEditModal(${p.id})" class="link-btn">Edit</button>
            </td>
```

Also add `<th style="width:60px">Actions</th>` to the table header.

- [ ] **Step 2: Add openPaymentEditModal function**

Add this method to the CMC object:

```javascript
  async openPaymentEditModal(paymentId) {
    const payment = await App.api('GET', `/cmc/payments/${paymentId}`);
    if (!payment) {
      App.toast('Payment not found', 'error');
      return;
    }

    const html = `
      <div class="modal-overlay" onclick="App.closeModal()">
        <div class="modal" onclick="event.stopPropagation()" style="width:600px">
          <div class="modal-header">
            <div class="modal-title">Edit Payment: ${payment.invoice_no}</div>
            <button onclick="App.closeModal()" class="close-btn">×</button>
          </div>
          <div class="modal-body">
            <form id="paymentForm">
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:15px">
                <div class="form-group">
                  <label>Invoice No (readonly)</label>
                  <input type="text" value="${payment.invoice_no}" readonly style="background:var(--bg-2)">
                </div>
                <div class="form-group">
                  <label>Customer Invoice No</label>
                  <input type="text" id="customerInvoiceNo" value="${payment.customer_invoice_no || ''}">
                </div>
                <div class="form-group">
                  <label>Invoice Amount</label>
                  <input type="number" id="invoiceAmount" value="${payment.invoice_amount || 0}" step="0.01">
                </div>
                <div class="form-group">
                  <label>Received Amount</label>
                  <input type="number" id="receivedAmount" value="${payment.received_amount || 0}" step="0.01">
                </div>
                <div class="form-group">
                  <label>Pending Amount</label>
                  <input type="number" id="pendingAmount" value="${payment.pending_amount || 0}" step="0.01" readonly style="background:var(--bg-2)">
                </div>
                <div class="form-group">
                  <label>Payment Status</label>
                  <select id="paymentStatus">
                    <option value="Pending" ${payment.payment_status === 'Pending' ? 'selected' : ''}>Pending</option>
                    <option value="Partial" ${payment.payment_status === 'Partial' ? 'selected' : ''}>Partial</option>
                    <option value="Full Paid" ${payment.payment_status === 'Full Paid' ? 'selected' : ''}>Full Paid</option>
                    <option value="Overdue" ${payment.payment_status === 'Overdue' ? 'selected' : ''}>Overdue</option>
                  </select>
                </div>
                <div class="form-group">
                  <label>CMC Start Date</label>
                  <input type="date" id="cmcStartDate" value="${payment.cmc_start_date || ''}">
                </div>
                <div class="form-group">
                  <label>CMC End Date</label>
                  <input type="date" id="cmcEndDate" value="${payment.cmc_end_date || ''}">
                </div>
                <div class="form-group">
                  <label>Payment Date</label>
                  <input type="date" id="paymentDate" value="${payment.payment_date || ''}">
                </div>
                <div class="form-group">
                  <label>Payment Mode</label>
                  <input type="text" id="paymentMode" value="${payment.payment_mode || ''}">
                </div>
                <div class="form-group">
                  <label>Payment Reference</label>
                  <input type="text" id="paymentReference" value="${payment.payment_reference || ''}">
                </div>
              </div>
              <div class="form-group">
                <label>Remarks</label>
                <textarea id="remarks" rows="3">${payment.remarks || ''}</textarea>
              </div>
            </form>
          </div>
          <div class="modal-footer">
            <button onclick="App.closeModal()" class="btn btn-secondary">Cancel</button>
            <button onclick="CMC.savePaymentEdit(${paymentId})" class="btn btn-primary">Save</button>
          </div>
        </div>
      </div>`;
    App._modal = html;
    document.body.insertAdjacentHTML('beforeend', html);
    
    // Auto-update pending when received changes
    document.getElementById('receivedAmount').addEventListener('input', (e) => {
      const invoice = Number(document.getElementById('invoiceAmount').value) || 0;
      const received = Number(e.target.value) || 0;
      document.getElementById('pendingAmount').value = Math.max(0, invoice - received);
    });
  },

  async savePaymentEdit(paymentId) {
    const data = {
      customer_invoice_no: document.getElementById('customerInvoiceNo').value,
      invoice_amount: Number(document.getElementById('invoiceAmount').value),
      received_amount: Number(document.getElementById('receivedAmount').value),
      pending_amount: Number(document.getElementById('pendingAmount').value),
      payment_status: document.getElementById('paymentStatus').value,
      cmc_start_date: document.getElementById('cmcStartDate').value,
      cmc_end_date: document.getElementById('cmcEndDate').value,
      payment_date: document.getElementById('paymentDate').value,
      payment_mode: document.getElementById('paymentMode').value,
      payment_reference: document.getElementById('paymentReference').value,
      remarks: document.getElementById('remarks').value
    };
    
    try {
      await App.api('POST', `/cmc/payments/${paymentId}/edit`, data);
      App.closeModal();
      App.toast('Payment updated', 'success');
      this._refreshKpis();
      // Reload payments table if visible
      const el = document.getElementById('cmcPayTable');
      if (el) await this.renderPayments(el.closest('.card'));
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }
```

- [ ] **Step 3: Commit**

```bash
cd frontend && git add js/cmc.js && git commit -m "feat: add payment edit modal with all editable fields"
```

---

### Task 20: Enhance Charger Master Page with Exclusion Toggle

**Files:**
- Modify: `frontend/js/cmc.js`

- [ ] **Step 1: Find renderChargers function and add exclusion column**

In the chargers table rendering section, add a checkbox column and modify the row rendering:

```javascript
            <td style="text-align:center">
              <input type="checkbox" ${c.excluded_from_cmc ? 'checked' : ''} 
                     onchange="CMC.toggleChargerExclusion('${c.ocpp_id}', this.checked)">
            </td>
```

Add `<th style="width:120px">Excluded from CMC</th>` to the header.

- [ ] **Step 2: Add toggleChargerExclusion function**

Add to the CMC object:

```javascript
  async toggleChargerExclusion(ocppId, excluded) {
    if (excluded) {
      const reason = prompt('Reason for exclusion (optional):');
      if (reason === null) {
        // User cancelled, revert checkbox
        location.reload();
        return;
      }
      try {
        await App.api('PUT', `/cmc/chargers/${ocppId}/exclude`, {
          excluded: true,
          reason: reason
        });
        App.toast('Charger excluded from CMC', 'success');
      } catch (err) {
        App.toast(err.message, 'error');
      }
    } else {
      try {
        await App.api('PUT', `/cmc/chargers/${ocppId}/exclude`, {
          excluded: false
        });
        App.toast('Charger reactivated in CMC', 'success');
      } catch (err) {
        App.toast(err.message, 'error');
      }
    }
  }
```

- [ ] **Step 3: Commit**

```bash
cd frontend && git add js/cmc.js && git commit -m "feat: add charger exclusion toggle with reason modal"
```

---

### Task 21: Create Tickets Module with Manual Creation

**Files:**
- Modify: `frontend/js/app.js` (or create `frontend/js/tickets.js`)

- [ ] **Step 1: Check if tickets.js exists**

If it doesn't, create `frontend/js/tickets.js`:

```javascript
'use strict';

const Tickets = {

  async renderDashboard(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">Ticket Management</div>
        <div class="page-desc">Create and manage support tickets</div>
        <button onclick="Tickets.openRaiseModal()" class="btn btn-primary">+ Raise Ticket</button>
      </div>
      <div class="card">
        <div class="card-header">
          <div class="card-title">Tickets</div>
        </div>
        <div id="ticketsTable">Loading...</div>
      </div>`;
    
    await this.loadTickets();
  },

  async loadTickets() {
    const tickets = await App.api('GET', '/tickets');
    if (!tickets) return;
    
    const html = `
      <table class="data-table">
        <thead><tr>
          <th>Ticket No</th>
          <th>OCPP ID</th>
          <th>Title</th>
          <th>Priority</th>
          <th>Status</th>
          <th>Assigned To</th>
          <th>Created</th>
          <th style="width:80px">Actions</th>
        </tr></thead>
        <tbody>
          ${tickets.map(t => `
            <tr>
              <td><strong>${t.ticket_no}</strong></td>
              <td>${t.ocpp_id || '—'}</td>
              <td>${t.title}</td>
              <td>${this.pill(t.priority)}</td>
              <td>${this.pill(t.status)}</td>
              <td>${t.assigned_to || '—'}</td>
              <td>${t.created_at ? new Date(t.created_at).toLocaleDateString() : '—'}</td>
              <td style="text-align:right">
                <button onclick="Tickets.openEditModal('${t.ticket_no}')" class="link-btn">Edit</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>`;
    document.getElementById('ticketsTable').innerHTML = html;
  },

  pill(status) {
    const map = {
      'Open': 'red', 'In Progress': 'amber', 'Resolved': 'green', 'Closed': 'slate',
      'Low': 'slate', 'Medium': 'amber', 'High': 'red', 'Critical': 'red'
    };
    const cls = map[status] || 'slate';
    return `<span class="pill pill-${cls}"><span class="pill-dot"></span>${status}</span>`;
  },

  openRaiseModal() {
    const html = `
      <div class="modal-overlay" onclick="App.closeModal()">
        <div class="modal" onclick="event.stopPropagation()" style="width:600px">
          <div class="modal-header">
            <div class="modal-title">Raise Ticket</div>
            <button onclick="App.closeModal()" class="close-btn">×</button>
          </div>
          <div class="modal-body">
            <form id="raiseTicketForm">
              <div class="form-group">
                <label>Search OCPP ID (optional)</label>
                <input type="text" id="chargerSearch" placeholder="Search charger..." autocomplete="off">
                <div id="chargerResults" style="position:absolute; background:white; border:1px solid var(--border); border-radius:4px; width:100%; max-height:200px; overflow-y:auto; display:none; z-index:1000"></div>
                <input type="hidden" id="ocppId">
              </div>
              <div class="form-group">
                <label>Charger (selected)</label>
                <div id="selectedCharger" style="padding:8px; background:var(--bg-2); border-radius:4px; min-height:24px">—</div>
              </div>
              <div class="form-group">
                <label>Title *</label>
                <input type="text" id="title" required>
              </div>
              <div class="form-group">
                <label>Description *</label>
                <textarea id="description" rows="4" required></textarea>
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:15px">
                <div class="form-group">
                  <label>Priority</label>
                  <select id="priority">
                    <option value="Low">Low</option>
                    <option value="Medium" selected>Medium</option>
                    <option value="High">High</option>
                    <option value="Critical">Critical</option>
                  </select>
                </div>
                <div class="form-group">
                  <label>Assign To</label>
                  <select id="assignedTo">
                    <option value="">—</option>
                  </select>
                </div>
              </div>
            </form>
          </div>
          <div class="modal-footer">
            <button onclick="App.closeModal()" class="btn btn-secondary">Cancel</button>
            <button onclick="Tickets.createTicket()" class="btn btn-primary">Create</button>
          </div>
        </div>
      </div>`;
    App._modal = html;
    document.body.insertAdjacentHTML('beforeend', html);
    
    // Setup charger search
    document.getElementById('chargerSearch').addEventListener('input', (e) => this.searchChargers(e.target.value));
    
    // Load users for assign dropdown
    this.loadUsersForAssignment();
  },

  async searchChargers(q) {
    if (q.length < 1) {
      document.getElementById('chargerResults').style.display = 'none';
      return;
    }
    
    const chargers = await App.api('GET', '/cmc/chargers');
    if (!chargers) return;
    
    const filtered = chargers.filter(c => c.ocpp_id.toLowerCase().includes(q.toLowerCase())).slice(0, 5);
    const html = filtered.map(c => `
      <div style="padding:8px; border-bottom:1px solid var(--border); cursor:pointer" 
           onclick="Tickets._selectCharger('${c.ocpp_id}', '${c.customer_name}')">
        <strong>${c.ocpp_id}</strong> - ${c.customer_name}
      </div>
    `).join('');
    
    const resultsEl = document.getElementById('chargerResults');
    resultsEl.innerHTML = html;
    resultsEl.style.display = 'block';
  },

  _selectCharger(ocppId, customerName) {
    document.getElementById('ocppId').value = ocppId;
    document.getElementById('chargerSearch').value = '';
    document.getElementById('selectedCharger').innerHTML = `<strong>${ocppId}</strong> - ${customerName}`;
    document.getElementById('chargerResults').style.display = 'none';
  },

  async loadUsersForAssignment() {
    const users = await App.api('GET', '/admin/users');
    if (!users) return;
    
    const select = document.getElementById('assignedTo');
    users.forEach(u => {
      const opt = document.createElement('option');
      opt.value = u.username;
      opt.textContent = u.name || u.username;
      select.appendChild(opt);
    });
  },

  async createTicket() {
    const data = {
      ocpp_id: document.getElementById('ocppId').value || null,
      customer_name: document.getElementById('selectedCharger').textContent || null,
      title: document.getElementById('title').value,
      description: document.getElementById('description').value,
      priority: document.getElementById('priority').value,
      assigned_to: document.getElementById('assignedTo').value
    };
    
    if (!data.title || !data.description) {
      App.toast('Title and description required', 'error');
      return;
    }
    
    try {
      const result = await App.api('POST', '/tickets', data);
      App.closeModal();
      App.toast(`Ticket created: ${result.ticket_no}`, 'success');
      this.loadTickets();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  async openEditModal(ticketNo) {
    const tickets = await App.api('GET', '/tickets');
    const ticket = tickets.find(t => t.ticket_no === ticketNo);
    if (!ticket) {
      App.toast('Ticket not found', 'error');
      return;
    }
    
    const daysOpen = ticket.created_at ? Math.floor((new Date() - new Date(ticket.created_at)) / (1000*60*60*24)) : 0;
    
    const html = `
      <div class="modal-overlay" onclick="App.closeModal()">
        <div class="modal" onclick="event.stopPropagation()" style="width:600px">
          <div class="modal-header">
            <div class="modal-title">Edit Ticket: ${ticket.ticket_no}</div>
            <button onclick="App.closeModal()" class="close-btn">×</button>
          </div>
          <div class="modal-body">
            <form id="editTicketForm">
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:15px; margin-bottom:15px">
                <div class="form-group">
                  <label>Ticket No (readonly)</label>
                  <input type="text" value="${ticket.ticket_no}" readonly style="background:var(--bg-2)">
                </div>
                <div class="form-group">
                  <label>Created By</label>
                  <input type="text" value="${ticket.created_by || '—'}" readonly style="background:var(--bg-2)">
                </div>
              </div>
              <div class="form-group">
                <label>Title *</label>
                <input type="text" id="title" value="${ticket.title}" required>
              </div>
              <div class="form-group">
                <label>Description *</label>
                <textarea id="description" rows="3" required>${ticket.description || ''}</textarea>
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:15px">
                <div class="form-group">
                  <label>Status</label>
                  <select id="status">
                    <option value="Open" ${ticket.status === 'Open' ? 'selected' : ''}>Open</option>
                    <option value="In Progress" ${ticket.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
                    <option value="Resolved" ${ticket.status === 'Resolved' ? 'selected' : ''}>Resolved</option>
                    <option value="Closed" ${ticket.status === 'Closed' ? 'selected' : ''}>Closed</option>
                  </select>
                </div>
                <div class="form-group">
                  <label>Priority</label>
                  <select id="priority">
                    <option value="Low" ${ticket.priority === 'Low' ? 'selected' : ''}>Low</option>
                    <option value="Medium" ${ticket.priority === 'Medium' ? 'selected' : ''}>Medium</option>
                    <option value="High" ${ticket.priority === 'High' ? 'selected' : ''}>High</option>
                    <option value="Critical" ${ticket.priority === 'Critical' ? 'selected' : ''}>Critical</option>
                  </select>
                </div>
              </div>
              <div class="form-group">
                <label>Assigned To</label>
                <input type="text" id="assignedTo" value="${ticket.assigned_to || ''}">
              </div>
              <div class="form-group">
                <label>Days Open</label>
                <input type="text" value="${daysOpen}" readonly style="background:var(--bg-2)">
              </div>
              <div class="form-group">
                <label>Resolution Notes</label>
                <textarea id="resolutionNotes" rows="3">${ticket.resolution_notes || ''}</textarea>
              </div>
            </form>
          </div>
          <div class="modal-footer">
            <button onclick="App.closeModal()" class="btn btn-secondary">Cancel</button>
            <button onclick="Tickets.updateTicket('${ticketNo}')" class="btn btn-primary">Save</button>
          </div>
        </div>
      </div>`;
    App._modal = html;
    document.body.insertAdjacentHTML('beforeend', html);
  },

  async updateTicket(ticketNo) {
    const data = {
      status: document.getElementById('status').value,
      priority: document.getElementById('priority').value,
      title: document.getElementById('title').value,
      description: document.getElementById('description').value,
      assigned_to: document.getElementById('assignedTo').value,
      resolution_notes: document.getElementById('resolutionNotes').value
    };
    
    try {
      await App.api('PUT', `/tickets/${ticketNo}`, data);
      App.closeModal();
      App.toast('Ticket updated', 'success');
      this.loadTickets();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }
};

export default { 'tickets-list': { render: (c) => Tickets.renderDashboard(c) } };
```

- [ ] **Step 2: Register in app.js**

Open `frontend/js/app.js` and add to the router (in the pages object):

```javascript
      'tickets-list': () => import('./pages/tickets.js'),
      'contacts-list': () => import('./pages/contacts.js'),
      'admin-config': () => import('./pages/configuration.js'),
```

- [ ] **Step 3: Commit**

```bash
cd frontend && git add js/pages/tickets.js js/app.js && git commit -m "feat: add Tickets page with manual creation and full edit modal"
```

---

## Phase 4: Testing

### Task 22: Write Tests for Contacts API

**Files:**
- Create: `backend/tests/test_contacts.py`

- [ ] **Step 1: Create test file**

```python
import pytest
import json
from database.db import query, execute

def test_list_contacts(client):
    # Create test contact
    execute(
        'INSERT INTO customers(customer_name, contact_person, mobile_no) VALUES(?,?,?)',
        ('Test Customer', 'John Doe', '9876543210')
    )
    resp = client.get('/api/contacts')
    assert resp.status_code == 200
    data = resp.get_json()
    assert 'contacts' in data
    assert data['total'] >= 1

def test_create_contact(client):
    resp = client.post('/api/contacts', json={
        'customer_name': 'New Customer',
        'contact_person': 'Jane Doe',
        'email': 'jane@example.com'
    })
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['customer_name'] == 'New Customer'
    assert data['id'] is not None

def test_search_contacts(client):
    execute(
        'INSERT INTO customers(customer_name, mobile_no) VALUES(?,?)',
        ('Search Test Co', '9999999999')
    )
    resp = client.get('/api/contacts/search?q=Search')
    assert resp.status_code == 200
    data = resp.get_json()
    assert len(data) >= 1
    assert any('Search' in c['customer_name'] for c in data)

def test_missing_data(client):
    resp = client.get('/api/contacts/missing-data')
    assert resp.status_code == 200
    data = resp.get_json()
    assert 'total_chargers' in data
    assert 'with_contact_info' in data
    assert 'missing' in data
    assert 'missing_percent' in data
```

- [ ] **Step 2: Commit**

```bash
cd backend && git add tests/test_contacts.py && git commit -m "test: add contacts API tests"
```

---

### Task 23: Write Tests for CMC Enhancements

**Files:**
- Create: `backend/tests/test_cmc_enhanced.py`

- [ ] **Step 1: Create test file**

```python
import pytest
import json
from database.db import query, execute

def test_charger_exclusion(client):
    # Get a charger first
    chargers = query('SELECT * FROM charger_master LIMIT 1')
    if not chargers:
        pytest.skip('No chargers in DB')
    
    charger = chargers[0]
    ocpp_id = charger['ocpp_id']
    
    # Exclude charger
    resp = client.put(f'/api/cmc/chargers/{ocpp_id}/exclude', json={
        'excluded': True,
        'reason': 'Test exclusion'
    })
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['excluded_from_cmc'] == 1
    
    # Re-activate
    resp = client.put(f'/api/cmc/chargers/{ocpp_id}/exclude', json={
        'excluded': False
    })
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['excluded_from_cmc'] == 0

def test_payment_edit(client):
    # Get a payment first
    payments = query('SELECT * FROM cmc_payments LIMIT 1')
    if not payments:
        pytest.skip('No payments in DB')
    
    payment = payments[0]
    payment_id = payment['id']
    
    # Edit payment
    resp = client.post(f'/api/cmc/payments/{payment_id}/edit', json={
        'customer_invoice_no': 'CUST-2026-001',
        'payment_status': 'Partial',
        'remarks': 'Updated via test'
    })
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['customer_invoice_no'] == 'CUST-2026-001'
    assert data['payment_status'] == 'Partial'

def test_payment_summary(client):
    resp = client.get('/api/cmc/dashboard/summary')
    assert resp.status_code == 200
    data = resp.get_json()
    assert 'fully_paid' in data
    assert 'overdue' in data
    assert 'pending' in data
    assert 'need_followup' in data
    assert 'count' in data['fully_paid']
    assert 'amount' in data['fully_paid']
```

- [ ] **Step 2: Commit**

```bash
cd backend && git add tests/test_cmc_enhanced.py && git commit -m "test: add CMC enhancement tests (exclusion, payment edit, summary)"
```

---

### Task 24: Write Tests for Tickets

**Files:**
- Create: `backend/tests/test_tickets_enhanced.py`

- [ ] **Step 1: Create test file**

```python
import pytest
import json
from database.db import query, execute

def test_create_ticket_manual(client):
    resp = client.post('/api/tickets', json={
        'title': 'Test Ticket',
        'description': 'Test description',
        'priority': 'High',
        'ticket_type': 'Manual'
    })
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['title'] == 'Test Ticket'
    assert data['status'] == 'Open'
    assert data['ticket_type'] == 'Manual'
    assert data['ticket_no'] is not None

def test_update_ticket(client):
    # Create a ticket first
    execute(
        '''INSERT INTO tickets(ticket_no, title, description, priority, status, created_by, ticket_type)
           VALUES(?,?,?,?,?,?,?)''',
        ('TT-UPDATE-001', 'To Update', 'Test', 'Medium', 'Open', 'system', 'Manual')
    )
    
    # Update it
    resp = client.put('/api/tickets/TT-UPDATE-001', json={
        'status': 'In Progress',
        'priority': 'Critical',
        'resolution_notes': 'Working on it'
    })
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['status'] == 'In Progress'
    assert data['priority'] == 'Critical'
    assert data['resolution_notes'] == 'Working on it'
```

- [ ] **Step 2: Commit**

```bash
cd backend && git add tests/test_tickets_enhanced.py && git commit -m "test: add ticket creation and edit tests"
```

---

### Task 25: Write Tests for Admin Config

**Files:**
- Create: `backend/tests/test_admin_config.py`

- [ ] **Step 1: Create test file**

```python
import pytest
from database.db import query, execute

def test_list_config(client):
    resp = client.get('/api/admin/config')
    assert resp.status_code == 200
    data = resp.get_json()
    assert len(data) >= 3  # At least our 3 default configs
    assert any(c['config_key'] == 'followup_days_threshold' for c in data)

def test_get_config(client):
    resp = client.get('/api/admin/config/followup_days_threshold')
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['config_key'] == 'followup_days_threshold'
    assert data['config_value'] == '30'

def test_update_config(client):
    resp = client.put('/api/admin/config/followup_days_threshold', json={
        'config_value': '45'
    })
    assert resp.status_code == 200
    data = resp.get_json()
    assert data['config_value'] == '45'
    
    # Verify it was saved
    resp2 = client.get('/api/admin/config/followup_days_threshold')
    assert resp2.get_json()['config_value'] == '45'
    
    # Reset for other tests
    client.put('/api/admin/config/followup_days_threshold', json={'config_value': '30'})
```

- [ ] **Step 2: Commit**

```bash
cd backend && git add tests/test_admin_config.py && git commit -m "test: add admin config API tests"
```

---

### Task 26: Run All Tests

**Files:** None

- [ ] **Step 1: Run existing tests**

```bash
cd backend && python -m pytest tests/ -v --tb=short
```

Expected: All 31 existing tests pass + 4 new test files.

- [ ] **Step 2: If any fail, fix**

Debug any failures and commit fixes.

- [ ] **Step 3: Commit final test state**

```bash
cd backend && git add . && git commit -m "test: all tests passing (31 existing + new enhanced features)"
```

---

## Phase 5: Navigation & Final Integration

### Task 27: Add Contacts to Sidebar Navigation

**Files:**
- Modify: `frontend/js/app.js`

- [ ] **Step 1: Find NAV object in app.js**

Locate the NAV array/object and add:

```javascript
      { label: 'Contacts', icon: 'book', page: 'contacts-list', role: null },
```

Place it after CMC or in a logical Admin section.

- [ ] **Step 2: Commit**

```bash
cd frontend && git add js/app.js && git commit -m "feat: add Contacts page to sidebar navigation"
```

---

### Task 28: Add Configuration to Sidebar Navigation (Admin Only)

**Files:**
- Modify: `frontend/js/app.js`

- [ ] **Step 1: Add config nav item with admin role check**

In the NAV object, add:

```javascript
      { label: 'Configuration', icon: 'settings', page: 'admin-config', role: 'Admin' },
```

- [ ] **Step 2: Commit**

```bash
cd frontend && git add js/app.js && git commit -m "feat: add Configuration page to sidebar (admin only)"
```

---

### Task 29: Verify All Routes Registered in App.py

**Files:**
- Verify: `backend/app.py`

- [ ] **Step 1: Check all blueprints registered**

Open `backend/app.py` and verify these lines exist:

```python
    from routes.contacts import bp as contacts_bp
    app.register_blueprint(contacts_bp)
```

Should be in the blueprint registration section around line 24-46.

- [ ] **Step 2: If missing, add and commit**

```bash
cd backend && git add app.py && git commit -m "feat: ensure all blueprints registered in app.py"
```

---

### Task 30: Manual Integration Test

**Files:** None

- [ ] **Step 1: Start the app**

```bash
cd backend && python app.py
```

Open http://localhost:8000/app in browser.

- [ ] **Step 2: Test Contacts flow**

- Navigate to Contacts
- Verify data completeness card shows counts
- Create a test contact
- Search for it
- Edit it
- Delete it

- [ ] **Step 3: Test CMC enhancements**

- Go to CMC Dashboard
- Verify payment summary cards appear
- Click on a payment row's Edit button
- Verify edit modal opens with all fields
- Change a field and save
- Toggle charger exclusion

- [ ] **Step 4: Test Tickets**

- Go to Tickets
- Click "Raise Ticket"
- Fill form and create
- Click Edit on created ticket
- Update status and save

- [ ] **Step 5: Test Admin Config (as admin)**

- Go to Configuration page
- Verify you can edit followup_days_threshold
- Change value and save
- Verify toast appears

- [ ] **Step 6: Commit**

```bash
cd D:\Q-Service360 && git add -A && git commit -m "integration: manual testing complete, all features working"
```

---

### Task 31: Final Verification

**Files:** None

- [ ] **Step 1: Run all tests one more time**

```bash
cd backend && python -m pytest tests/ -v
```

Expected: All tests pass.

- [ ] **Step 2: Check for linting/style issues**

```bash
cd backend && python -m flake8 routes/ services/ --max-line-length=120 --ignore=E501,W503
```

Fix any critical issues.

- [ ] **Step 3: Final commit**

```bash
cd D:\Q-Service360 && git log --oneline -15
```

Verify commit history shows all feature commits.

- [ ] **Step 4: Create summary**

Log to terminal:
```
✓ Database migrations (charger exclusion, customers, admin_config, ticket fields)
✓ Backend routes (contacts, charger exclusion, CMC payments, tickets, admin config)
✓ Frontend pages (Contacts, Configuration, CMC enhancements, Ticket modals)
✓ Tests (contacts, CMC, tickets, admin config)
✓ Navigation integration
✓ Manual testing complete
✓ All 31 existing tests passing
```

---

## Summary

**Total Tasks:** 31  
**Estimated Time:** 8-12 hours (for experienced developer)  
**Files Created:** 9  
**Files Modified:** 12  
**Test Coverage:** 4 new test files + existing 31 tests  
**Commits:** 31 (one per task)

---

**Implementation complete when:**
- [ ] All tasks checked off
- [ ] All tests passing
- [ ] Manual integration testing done
- [ ] All commits pushed
- [ ] App runs without errors

