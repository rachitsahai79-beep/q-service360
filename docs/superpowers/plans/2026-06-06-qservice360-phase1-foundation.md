# Q-Service360 Phase 1: Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Flask app skeleton, SQLite schema, session-based auth, and the complete frontend shell (login page, sidebar with animated logo, dark/light theme, collapsible nav, row-hover popup pattern).

**Architecture:** Flask app factory with blueprints, SQLite via `sqlite3`, static HTML/CSS/JS frontend served by Flask. No npm, no bundler. All JS is vanilla. Theme stored in localStorage. Sidebar collapse state stored in localStorage.

**Tech Stack:** Python 3.11+, Flask 3.x, bcrypt, SQLite3, Leaflet.js (lazy-loaded for map), vanilla JS/CSS.

---

## File Map

| File | Responsibility |
|---|---|
| `backend/app.py` | Flask app factory, blueprint registration, static file serving |
| `backend/config.py` | Path constants, secret key, DB path |
| `backend/database/schema.sql` | Full SQLite DDL for all tables |
| `backend/database/db.py` | `get_db()`, `query()`, `execute()` helpers |
| `backend/routes/auth.py` | `/api/auth/login`, `/api/auth/logout`, `/api/auth/me` |
| `backend/middleware/auth.py` | `@require_login`, `@require_role(role)` decorators |
| `backend/tests/test_auth.py` | Auth route tests |
| `frontend/index.html` | Login page (animated Q logo, split-panel) |
| `frontend/app.html` | Main SPA shell (sidebar + topbar + content slot) |
| `frontend/css/themes.css` | CSS variables for light/dark |
| `frontend/css/sidebar.css` | Sidebar, collapse, animated logo, nav items |
| `frontend/css/components.css` | Cards, tables, pills, badges, modals, KPI cards |
| `frontend/css/main.css` | Reset, layout, page structure |
| `frontend/js/app.js` | Router, theme toggle, sidebar collapse, API helper |
| `frontend/js/auth.js` | Login form submit, session check, logout |
| `START_QSERVICE360.bat` | Windows one-click start |
| `START_QSERVICE360.sh` | Linux/Mac one-click start |

---

## Task 1: Project scaffold and dependencies

**Files:**
- Create: `backend/requirements.txt`
- Create: `backend/config.py`
- Create: `START_QSERVICE360.bat`
- Create: `START_QSERVICE360.sh`

- [ ] **Step 1: Create requirements.txt**

```
flask==3.0.3
bcrypt==4.1.3
```

- [ ] **Step 2: Create config.py**

```python
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / 'data'
DB_PATH = DATA_DIR / 'qservice360.db'
UPLOADS_DIR = ROOT / 'uploads'
BACKUPS_DIR = ROOT / 'backups'
LOGS_DIR = ROOT / 'logs'
EXPORTS_DIR = ROOT / 'exports'
FRONTEND_DIR = ROOT / 'frontend'

SECRET_KEY = 'change-me-in-production-use-env-var'
SESSION_COOKIE_NAME = 'qs360_session'
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = 'Lax'

for d in [DATA_DIR, UPLOADS_DIR, BACKUPS_DIR, LOGS_DIR, EXPORTS_DIR]:
    d.mkdir(parents=True, exist_ok=True)
```

- [ ] **Step 3: Create START_QSERVICE360.bat**

```bat
@echo off
cd /d "%~dp0"
echo Starting Q-Service360...
python backend\app.py
pause
```

- [ ] **Step 4: Create START_QSERVICE360.sh**

```bash
#!/bin/bash
cd "$(dirname "$0")"
echo "Starting Q-Service360..."
python3 backend/app.py
```

- [ ] **Step 5: Install dependencies**

```bash
pip install -r backend/requirements.txt
```

Expected: `Successfully installed flask-3.0.3 bcrypt-4.1.3`

- [ ] **Step 6: Commit**

```bash
git init
git add backend/requirements.txt backend/config.py START_QSERVICE360.bat START_QSERVICE360.sh
git commit -m "feat: project scaffold and config"
```

---

## Task 2: SQLite schema

**Files:**
- Create: `backend/database/schema.sql`
- Create: `backend/database/db.py`

- [ ] **Step 1: Create schema.sql**

```sql
PRAGMA foreign_keys = ON;

-- ── USERS & ROLES ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'Viewer',
    department TEXT,
    mobile TEXT,
    designation TEXT,
    reporting_manager TEXT,
    status TEXT NOT NULL DEFAULT 'Active',
    last_login TEXT,
    password_reset_required INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role_name TEXT UNIQUE NOT NULL,
    description TEXT,
    is_protected INTEGER DEFAULT 0,
    status TEXT DEFAULT 'Active',
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS role_permissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role_name TEXT NOT NULL,
    module TEXT NOT NULL,
    can_view INTEGER DEFAULT 0,
    can_create INTEGER DEFAULT 0,
    can_edit INTEGER DEFAULT 0,
    can_delete INTEGER DEFAULT 0,
    can_approve INTEGER DEFAULT 0,
    can_export INTEGER DEFAULT 0,
    UNIQUE(role_name, module)
);

-- ── AUDIT ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor TEXT,
    action TEXT,
    entity TEXT,
    record_id TEXT,
    old_value TEXT,
    new_value TEXT,
    ip_address TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- ── SETTINGS ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
);

-- ── CHARGER MASTER ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS charger_master (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ocpp_id TEXT UNIQUE NOT NULL,
    charger_serial_no TEXT,
    customer_name TEXT,
    cpo_oem TEXT,
    end_customer TEXT,
    address TEXT,
    city TEXT,
    state TEXT,
    zone TEXT,
    pin_code TEXT,
    latitude REAL,
    longitude REAL,
    capacity_kw TEXT,
    charger_type TEXT,
    access_type TEXT,
    city_type TEXT,
    commissioning_date TEXT,
    warranty_valid_till TEXT,
    warranty_status TEXT DEFAULT 'Active',
    cmc_status TEXT DEFAULT 'Not Active',
    cmc_start_date TEXT,
    cmc_end_date TEXT,
    sales_price REAL,
    cmc_cost REAL,
    noc_activated TEXT DEFAULT 'No',
    spoc_name TEXT,
    last_pm_date TEXT,
    next_pm_date TEXT,
    remarks TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- ── CMC CONTRACTS ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cmc_contracts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ocpp_id TEXT NOT NULL,
    contract_no TEXT UNIQUE,
    customer_name TEXT,
    start_date TEXT,
    end_date TEXT,
    contract_value REAL,
    cmc_cost REAL,
    status TEXT DEFAULT 'Active',
    renewal_due INTEGER DEFAULT 0,
    exclusions TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (ocpp_id) REFERENCES charger_master(ocpp_id)
);

-- ── CMC PAYMENTS ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cmc_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ocpp_id TEXT,
    invoice_no TEXT UNIQUE NOT NULL,
    cmc_id INTEGER,
    invoice_date TEXT,
    due_date TEXT,
    invoice_amount REAL DEFAULT 0,
    received_amount REAL DEFAULT 0,
    pending_amount REAL DEFAULT 0,
    payment_mode TEXT,
    payment_reference TEXT,
    payment_date TEXT,
    payment_status TEXT DEFAULT 'Pending',
    remarks TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- ── CMC UPLOAD LOGS ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cmc_upload_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_name TEXT,
    uploaded_by TEXT,
    total_rows INTEGER DEFAULT 0,
    success_rows INTEGER DEFAULT 0,
    failed_rows INTEGER DEFAULT 0,
    error_details TEXT,
    uploaded_at TEXT DEFAULT (datetime('now'))
);

-- ── TICKETS ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_no TEXT UNIQUE NOT NULL,
    ocpp_id TEXT,
    customer_name TEXT,
    title TEXT,
    description TEXT,
    priority TEXT DEFAULT 'Medium',
    status TEXT DEFAULT 'Open',
    assigned_to TEXT,
    created_by TEXT,
    resolved_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- ── PROJECTS ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id TEXT UNIQUE NOT NULL,
    project_name TEXT NOT NULL,
    group_dept TEXT,
    owner TEXT,
    tier TEXT DEFAULT 'Tier 2',
    status TEXT DEFAULT 'Not Started',
    progress_percent REAL DEFAULT 0,
    project_start_date TEXT,
    project_target_end_date TEXT,
    actual_end_date TEXT,
    business_objective TEXT,
    benefit_type TEXT,
    risk_notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS project_milestones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    milestone_id TEXT UNIQUE NOT NULL,
    project_id TEXT NOT NULL,
    milestone_name TEXT NOT NULL,
    owner TEXT,
    start_date TEXT,
    target_end_date TEXT,
    revised_end_date TEXT,
    actual_end_date TEXT,
    status TEXT DEFAULT 'Not Started',
    delay_days INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (project_id) REFERENCES projects(project_id)
);

-- ── WORKWEAVE ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS workweave_projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_key TEXT UNIQUE NOT NULL,
    project_name TEXT,
    owner TEXT,
    status TEXT DEFAULT 'Active',
    start_date TEXT,
    target_date TEXT,
    description TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workweave_epics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    epic_key TEXT UNIQUE NOT NULL,
    project_key TEXT NOT NULL,
    epic_name TEXT,
    status TEXT DEFAULT 'To Do',
    owner TEXT,
    priority TEXT DEFAULT 'Medium',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workweave_stories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    story_key TEXT UNIQUE NOT NULL,
    project_key TEXT NOT NULL,
    epic_key TEXT,
    milestone_id TEXT,
    story_title TEXT NOT NULL,
    description TEXT,
    assignee TEXT,
    priority TEXT DEFAULT 'Medium',
    status TEXT DEFAULT 'To Do',
    story_points REAL DEFAULT 3,
    start_date TEXT,
    due_date TEXT,
    revised_due_date TEXT,
    actual_end_date TEXT,
    delay_days INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workweave_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_key TEXT UNIQUE NOT NULL,
    story_key TEXT NOT NULL,
    task_title TEXT NOT NULL,
    task_type TEXT DEFAULT 'Task',
    assignee TEXT,
    role_required TEXT,
    priority TEXT DEFAULT 'Medium',
    status TEXT DEFAULT 'To Do',
    progress_percent REAL DEFAULT 0,
    sprint_name TEXT,
    planned_start TEXT,
    due_date TEXT,
    revised_due_date TEXT,
    actual_end_date TEXT,
    revision_notes TEXT,
    delay_days INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workweave_sprints (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sprint_name TEXT UNIQUE NOT NULL,
    project_key TEXT,
    start_date TEXT,
    end_date TEXT,
    objective TEXT,
    capacity_points REAL DEFAULT 0,
    status TEXT DEFAULT 'Planning',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workweave_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    object_type TEXT NOT NULL,
    object_key TEXT NOT NULL,
    comment_text TEXT NOT NULL,
    old_status TEXT,
    new_status TEXT,
    created_by TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- ── EMAIL ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS email_settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    smtp_server TEXT DEFAULT 'smtp.gmail.com',
    smtp_port INTEGER DEFAULT 587,
    sender_email TEXT,
    sender_name TEXT DEFAULT 'Q-Service360',
    app_password TEXT,
    reply_to TEXT,
    use_tls INTEGER DEFAULT 1,
    enabled INTEGER DEFAULT 0,
    max_per_hour INTEGER DEFAULT 100,
    max_per_minute INTEGER DEFAULT 20,
    max_retry_attempts INTEGER DEFAULT 3,
    digest_enabled INTEGER DEFAULT 0,
    digest_frequency TEXT DEFAULT 'Daily',
    digest_time TEXT DEFAULT '09:00',
    digest_timezone TEXT DEFAULT 'Asia/Kolkata',
    digest_recipients TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS email_event_settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_key TEXT UNIQUE NOT NULL,
    event_label TEXT,
    module TEXT,
    enabled INTEGER DEFAULT 1,
    template_name TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS email_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    recipient TEXT,
    subject TEXT,
    body TEXT,
    status TEXT DEFAULT 'Pending',
    retry_count INTEGER DEFAULT 0,
    error_message TEXT,
    sent_at TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- ── GIS / SPOC ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS service_spocs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    spoc_name TEXT NOT NULL,
    region TEXT,
    state TEXT,
    city TEXT,
    latitude REAL,
    longitude REAL,
    contact_no TEXT,
    email TEXT,
    active_status TEXT DEFAULT 'Active'
);

-- ── SEED DATA ──────────────────────────────────────────────────────────────
INSERT OR IGNORE INTO roles(role_name, description, is_protected) VALUES
    ('Admin', 'Full system access', 1),
    ('CMC Manager', 'CMC module full access', 0),
    ('PMO Admin', 'Project portfolio full access', 0),
    ('WorkWeave User', 'WorkWeave execution access', 0),
    ('Viewer', 'Read-only dashboards', 0);

INSERT OR IGNORE INTO email_event_settings(event_key, event_label, module) VALUES
    ('ticket_created','Ticket Created','Tickets'),
    ('ticket_assigned','Ticket Assigned','Tickets'),
    ('status_changed','Status Changed','Tickets'),
    ('new_comment','New Comment','Tickets'),
    ('ticket_escalated','Ticket Escalated','Tickets'),
    ('ticket_resolved','Ticket Resolved','Tickets'),
    ('ticket_reopened','Ticket Reopened','Tickets'),
    ('alert_triggered','Alert Triggered','Monitoring'),
    ('renewal_due','CMC Renewal Due','CMC'),
    ('payment_overdue','Payment Overdue','CMC'),
    ('full_payment','Full Payment Received','CMC'),
    ('milestone_delayed','Milestone Delayed','Projects'),
    ('task_assigned','Task Assigned','WorkWeave'),
    ('sprint_closed','Sprint Closed','WorkWeave');
```

- [ ] **Step 2: Create db.py**

```python
import sqlite3
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from config import DB_PATH

SCHEMA = Path(__file__).parent / 'schema.sql'


def get_db():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    con.execute('PRAGMA foreign_keys = ON')
    return con


def init_db():
    with get_db() as con:
        con.executescript(SCHEMA.read_text())


def query(sql, params=()):
    with get_db() as con:
        cur = con.execute(sql, params)
        return [dict(r) for r in cur.fetchall()]


def execute(sql, params=()):
    with get_db() as con:
        cur = con.execute(sql, params)
        con.commit()
        return cur.lastrowid


def now():
    from datetime import datetime
    return datetime.now().strftime('%Y-%m-%d %H:%M:%S')
```

- [ ] **Step 3: Write test**

Create `backend/tests/test_db.py`:

```python
import pytest
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

def test_init_db_creates_tables(tmp_path, monkeypatch):
    import config
    monkeypatch.setattr(config, 'DB_PATH', tmp_path / 'test.db')
    import importlib
    import database.db as db
    importlib.reload(db)
    db.init_db()
    tables = db.query("SELECT name FROM sqlite_master WHERE type='table'")
    names = {t['name'] for t in tables}
    assert 'users' in names
    assert 'charger_master' in names
    assert 'projects' in names
    assert 'workweave_tasks' in names
```

- [ ] **Step 4: Run test**

```bash
cd backend && python -m pytest tests/test_db.py -v
```

Expected: `PASSED`

- [ ] **Step 5: Commit**

```bash
git add backend/database/
git commit -m "feat: SQLite schema and db helpers"
```

---

## Task 3: Flask app factory

**Files:**
- Create: `backend/app.py`

- [ ] **Step 1: Create app.py**

```python
from flask import Flask, send_from_directory, jsonify
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from config import FRONTEND_DIR, SECRET_KEY, SESSION_COOKIE_NAME, SESSION_COOKIE_HTTPONLY, SESSION_COOKIE_SAMESITE
from database.db import init_db


def create_app():
    app = Flask(__name__, static_folder=str(FRONTEND_DIR), static_url_path='')

    app.secret_key = SECRET_KEY
    app.config['SESSION_COOKIE_NAME'] = SESSION_COOKIE_NAME
    app.config['SESSION_COOKIE_HTTPONLY'] = SESSION_COOKIE_HTTPONLY
    app.config['SESSION_COOKIE_SAMESITE'] = SESSION_COOKIE_SAMESITE

    # Initialise database
    init_db()

    # Register blueprints
    from routes.auth import bp as auth_bp
    app.register_blueprint(auth_bp)

    # Serve frontend
    @app.route('/')
    def index():
        return send_from_directory(FRONTEND_DIR, 'index.html')

    @app.route('/app')
    def shell():
        return send_from_directory(FRONTEND_DIR, 'app.html')

    @app.errorhandler(404)
    def not_found(e):
        return jsonify(error='Not found'), 404

    @app.errorhandler(403)
    def forbidden(e):
        return jsonify(error='Forbidden'), 403

    return app


if __name__ == '__main__':
    app = create_app()
    app.run(host='0.0.0.0', port=8000, debug=True)
```

- [ ] **Step 2: Smoke-test the server starts**

```bash
cd backend && python app.py
```

Expected: `Running on http://0.0.0.0:8000`

Stop with Ctrl+C.

- [ ] **Step 3: Commit**

```bash
git add backend/app.py
git commit -m "feat: Flask app factory with blueprint registration"
```

---

## Task 4: Auth routes + middleware

**Files:**
- Create: `backend/middleware/auth.py`
- Create: `backend/routes/auth.py`
- Create: `backend/tests/test_auth.py`

- [ ] **Step 1: Create middleware/auth.py**

```python
from functools import wraps
from flask import session, jsonify
from database.db import query


def require_login(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify(error='Unauthorised'), 401
        return f(*args, **kwargs)
    return decorated


def require_role(*roles):
    def decorator(f):
        @wraps(f)
        def decorated(*args, **kwargs):
            if 'user_id' not in session:
                return jsonify(error='Unauthorised'), 401
            user_role = session.get('role', '')
            if user_role not in roles and 'Admin' not in roles:
                if user_role != 'Admin':
                    return jsonify(error='Forbidden'), 403
            return f(*args, **kwargs)
        return decorated
    return decorator


def current_user():
    uid = session.get('user_id')
    if not uid:
        return None
    rows = query('SELECT * FROM users WHERE id=?', (uid,))
    return rows[0] if rows else None
```

- [ ] **Step 2: Create routes/auth.py**

```python
from flask import Blueprint, request, jsonify, session
import bcrypt
from database.db import query, execute, now
from middleware.auth import require_login

bp = Blueprint('auth', __name__, url_prefix='/api/auth')


def _hash(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def _check(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode(), hashed.encode())


@bp.post('/login')
def login():
    data = request.get_json(force=True)
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''
    if not username or not password:
        return jsonify(error='Username and password required'), 400

    rows = query(
        'SELECT * FROM users WHERE (username=? OR email=?) AND status="Active"',
        (username, username)
    )
    if not rows:
        return jsonify(error='Invalid credentials'), 401
    user = rows[0]
    if not _check(password, user['password_hash']):
        return jsonify(error='Invalid credentials'), 401

    session['user_id'] = user['id']
    session['username'] = user['username']
    session['role'] = user['role']
    session['name'] = user['name']

    execute(
        'UPDATE users SET last_login=? WHERE id=?',
        (now(), user['id'])
    )
    return jsonify(
        id=user['id'],
        name=user['name'],
        username=user['username'],
        role=user['role'],
        email=user['email']
    )


@bp.post('/logout')
@require_login
def logout():
    session.clear()
    return jsonify(ok=True)


@bp.get('/me')
@require_login
def me():
    rows = query('SELECT id,name,username,email,role,department FROM users WHERE id=?',
                 (session['user_id'],))
    if not rows:
        return jsonify(error='User not found'), 404
    return jsonify(rows[0])


@bp.post('/seed-admin')
def seed_admin():
    """One-time seed: creates admin user if none exists. Disabled after first use."""
    existing = query('SELECT id FROM users WHERE role="Admin"')
    if existing:
        return jsonify(error='Admin already exists'), 409
    from database.db import execute as ex
    ex(
        '''INSERT INTO users(name,username,email,password_hash,role,status)
           VALUES(?,?,?,?,?,?)''',
        ('Administrator', 'admin', 'admin@qservice360.local',
         _hash('Admin@1234'), 'Admin', 'Active')
    )
    return jsonify(ok=True, message='Admin created. Username: admin  Password: Admin@1234')
```

- [ ] **Step 3: Write tests**

Create `backend/tests/test_auth.py`:

```python
import pytest
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

@pytest.fixture
def client(tmp_path, monkeypatch):
    import config
    monkeypatch.setattr(config, 'DB_PATH', tmp_path / 'test.db')
    import importlib
    import database.db as db
    importlib.reload(db)
    db.init_db()
    import app as app_module
    importlib.reload(app_module)
    application = app_module.create_app()
    application.config['TESTING'] = True
    application.config['SECRET_KEY'] = 'test-secret'
    with application.test_client() as c:
        yield c


def test_seed_admin(client):
    r = client.post('/api/auth/seed-admin')
    assert r.status_code == 200
    assert r.get_json()['ok'] is True


def test_login_success(client):
    client.post('/api/auth/seed-admin')
    r = client.post('/api/auth/login',
                    json={'username': 'admin', 'password': 'Admin@1234'})
    assert r.status_code == 200
    assert r.get_json()['role'] == 'Admin'


def test_login_bad_password(client):
    client.post('/api/auth/seed-admin')
    r = client.post('/api/auth/login',
                    json={'username': 'admin', 'password': 'wrong'})
    assert r.status_code == 401


def test_me_requires_login(client):
    r = client.get('/api/auth/me')
    assert r.status_code == 401


def test_me_after_login(client):
    client.post('/api/auth/seed-admin')
    client.post('/api/auth/login', json={'username': 'admin', 'password': 'Admin@1234'})
    r = client.get('/api/auth/me')
    assert r.status_code == 200
    assert r.get_json()['username'] == 'admin'


def test_logout(client):
    client.post('/api/auth/seed-admin')
    client.post('/api/auth/login', json={'username': 'admin', 'password': 'Admin@1234'})
    client.post('/api/auth/logout')
    r = client.get('/api/auth/me')
    assert r.status_code == 401
```

- [ ] **Step 4: Run tests**

```bash
cd backend && python -m pytest tests/test_auth.py -v
```

Expected: 6 tests PASSED

- [ ] **Step 5: Commit**

```bash
git add backend/middleware/ backend/routes/auth.py backend/tests/test_auth.py
git commit -m "feat: auth routes (login/logout/me) and middleware decorators"
```

---

## Task 5: Frontend — CSS foundation

**Files:**
- Create: `frontend/css/themes.css`
- Create: `frontend/css/main.css`
- Create: `frontend/css/components.css`
- Create: `frontend/css/sidebar.css`

- [ ] **Step 1: Create themes.css**

```css
/* ── LIGHT THEME ─────────────────────────────────────────── */
:root, [data-theme="light"] {
  --sb-bg: #ffffff;
  --sb-border: #e5e7eb;
  --sb-text: #374151;
  --sb-muted: #9ca3af;
  --sb-active-bg: #eff6ff;
  --sb-active-text: #2563eb;
  --sb-active-border: #2563eb;
  --sb-hover-bg: #f9fafb;
  --sb-icon-bg: #f3f4f6;
  --sb-icon-border: #e5e7eb;

  --page-bg: #f1f5f9;
  --topbar-bg: #ffffff;
  --topbar-border: #e5e7eb;
  --card-bg: #ffffff;
  --card-border: #e2e8f0;
  --card-border2: #f1f5f9;
  --kpi-bg: #ffffff;
  --row-hover: #eff6ff;
  --popup-bg: #ffffff;

  --text-1: #0f172a;
  --text-2: #334155;
  --text-3: #94a3b8;
  --text-4: #64748b;

  --accent: #2563eb;
  --accent-hover: #1d4ed8;
  --green: #10b981;
  --amber: #f59e0b;
  --red: #ef4444;
  --blue: #2563eb;

  --pill-green-bg: #d1fae5; --pill-green-text: #065f46;
  --pill-amber-bg: #fef3c7; --pill-amber-text: #92400e;
  --pill-red-bg: #fee2e2;   --pill-red-text: #991b1b;
  --pill-blue-bg: #dbeafe;  --pill-blue-text: #1e40af;
  --pill-slate-bg: #f1f5f9; --pill-slate-text: #475569;

  --input-bg: #ffffff;
  --input-border: #d1d5db;
  --modal-bg: #ffffff;
}

/* ── DARK THEME ──────────────────────────────────────────── */
[data-theme="dark"] {
  --sb-bg: #161d2e;
  --sb-border: #2d3748;
  --sb-text: #9ca3af;
  --sb-muted: #4b5563;
  --sb-active-bg: rgba(37,99,235,.12);
  --sb-active-text: #3b82f6;
  --sb-active-border: #3b82f6;
  --sb-hover-bg: rgba(255,255,255,.04);
  --sb-icon-bg: #1e2535;
  --sb-icon-border: #374151;

  --page-bg: #1e2535;
  --topbar-bg: #1a2234;
  --topbar-border: #2d3748;
  --card-bg: #1a2234;
  --card-border: #2d3748;
  --card-border2: #232d42;
  --kpi-bg: #161d2e;
  --row-hover: rgba(37,99,235,.07);
  --popup-bg: #0f172a;

  --text-1: #f1f5f9;
  --text-2: #d1d5db;
  --text-3: #4b5563;
  --text-4: #6b7280;

  --accent: #3b82f6;
  --accent-hover: #2563eb;
  --green: #10b981;
  --amber: #f59e0b;
  --red: #ef4444;
  --blue: #3b82f6;

  --pill-green-bg: rgba(16,185,129,.15);  --pill-green-text: #34d399;
  --pill-amber-bg: rgba(245,158,11,.15);  --pill-amber-text: #fbbf24;
  --pill-red-bg: rgba(239,68,68,.15);     --pill-red-text: #f87171;
  --pill-blue-bg: rgba(59,130,246,.15);   --pill-blue-text: #60a5fa;
  --pill-slate-bg: rgba(148,163,184,.1);  --pill-slate-text: #94a3b8;

  --input-bg: #111827;
  --input-border: #374151;
  --modal-bg: #1a2234;
}
```

- [ ] **Step 2: Create main.css**

```css
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

html, body { height: 100%; }

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Inter', sans-serif;
  background: var(--page-bg);
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.5;
  transition: background .2s, color .2s;
}

/* ── SHELL LAYOUT ── */
.app-shell { display: flex; height: 100vh; overflow: hidden; }
.main-area  { flex: 1; display: flex; flex-direction: column; overflow: hidden; min-width: 0; }
.topbar     { height: 52px; background: var(--topbar-bg); border-bottom: 1px solid var(--topbar-border);
              display: flex; align-items: center; justify-content: space-between;
              padding: 0 20px; flex-shrink: 0; gap: 12px; }
.page-content { flex: 1; overflow-y: auto; padding: 20px; background: var(--page-bg); }

/* ── PAGE HEADER ── */
.page-header { margin-bottom: 18px; }
.page-title  { font-size: 17px; font-weight: 700; color: var(--text-1); }
.page-desc   { font-size: 12px; color: var(--text-3); margin-top: 3px; }

/* ── KPI GRID ── */
.kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
            gap: 12px; margin-bottom: 18px; }
.kpi-card { background: var(--kpi-bg); border: 1px solid var(--card-border);
            border-radius: 10px; padding: 14px 16px; }
.kpi-label { font-size: 9.5px; font-weight: 700; text-transform: uppercase;
             letter-spacing: .06em; color: var(--text-3); margin-bottom: 6px; }
.kpi-value { font-size: 22px; font-weight: 800; line-height: 1; }
.kpi-sub   { font-size: 10px; color: var(--text-3); margin-top: 4px; }
.kv-blue  { color: var(--blue); }
.kv-green { color: var(--green); }
.kv-amber { color: var(--amber); }
.kv-red   { color: var(--red); }
.kv-slate { color: var(--text-3); }

/* ── SCROLLBAR ── */
::-webkit-scrollbar { width: 5px; height: 5px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: var(--card-border); border-radius: 3px; }
```

- [ ] **Step 3: Create components.css**

```css
/* ── CARDS ── */
.card { background: var(--card-bg); border: 1px solid var(--card-border); border-radius: 10px; }
.card-header { padding: 12px 16px; border-bottom: 1px solid var(--card-border);
               display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.card-title  { font-size: 13px; font-weight: 700; color: var(--text-1); }
.card-body   { padding: 16px; }

/* ── TABLE ── */
.data-table { width: 100%; border-collapse: collapse; }
.data-table thead th {
  background: var(--kpi-bg); color: var(--text-3);
  font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em;
  padding: 9px 14px; text-align: left; border-bottom: 1px solid var(--card-border);
}
.data-table tbody td {
  padding: 10px 14px; color: var(--text-2); font-size: 12px;
  border-bottom: 1px solid var(--card-border2); vertical-align: middle;
}
.data-table tbody tr:last-child td { border-bottom: none; }
.data-table tbody tr { transition: background .1s; position: relative; }
.data-table tbody tr:hover { background: var(--row-hover); }

/* left-border status bar */
.row-status-cell { width: 4px; padding: 0 !important; }
.row-status-bar  { width: 4px; height: 36px; border-radius: 2px; }
.rs-green { background: #10b981; }
.rs-amber { background: #f59e0b; }
.rs-red   { background: #ef4444; }
.rs-blue  { background: #3b82f6; }
.rs-slate { background: #94a3b8; }

/* ── PILLS ── */
.pill { display: inline-flex; align-items: center; gap: 4px;
        font-size: 10.5px; font-weight: 600; padding: 3px 9px; border-radius: 12px; }
.pill-dot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
.pill-green { background: var(--pill-green-bg); color: var(--pill-green-text); }
.pill-amber { background: var(--pill-amber-bg); color: var(--pill-amber-text); }
.pill-red   { background: var(--pill-red-bg);   color: var(--pill-red-text);   }
.pill-blue  { background: var(--pill-blue-bg);  color: var(--pill-blue-text);  }
.pill-slate { background: var(--pill-slate-bg); color: var(--pill-slate-text); }

/* ── BADGES ── */
.badge { font-size: 9.5px; font-weight: 700; padding: 3px 8px; border-radius: 10px; }
.badge-green { background: var(--pill-green-bg); color: var(--pill-green-text); }
.badge-amber { background: var(--pill-amber-bg); color: var(--pill-amber-text); }
.badge-red   { background: var(--pill-red-bg);   color: var(--pill-red-text);   }
.badge-blue  { background: var(--pill-blue-bg);  color: var(--pill-blue-text);  }

/* ── BUTTONS ── */
.btn { display: inline-flex; align-items: center; gap: 6px; padding: 7px 16px;
       border-radius: 7px; font-size: 12px; font-weight: 600; cursor: pointer;
       border: none; transition: all .15s; text-decoration: none; }
.btn-primary { background: var(--accent); color: #fff; }
.btn-primary:hover { background: var(--accent-hover); }
.btn-outline { background: transparent; color: var(--text-2); border: 1px solid var(--card-border); }
.btn-outline:hover { background: var(--row-hover); }
.btn-danger  { background: var(--red); color: #fff; }
.btn-sm { padding: 4px 10px; font-size: 11px; }

/* ── FORM INPUTS ── */
.form-group { margin-bottom: 14px; }
.form-label { display: block; font-size: 11px; font-weight: 600; color: var(--text-4);
              margin-bottom: 5px; }
.form-input, .form-select, .form-textarea {
  width: 100%; background: var(--input-bg); border: 1px solid var(--input-border);
  border-radius: 7px; padding: 8px 12px; color: var(--text-1); font-size: 12.5px;
  transition: border-color .15s;
}
.form-input:focus, .form-select:focus, .form-textarea:focus {
  outline: none; border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(37,99,235,.12);
}
.form-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.form-grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 14px; }

/* ── MODAL ── */
.modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,.45);
                  z-index: 900; display: none; align-items: center; justify-content: center; }
.modal-backdrop.open { display: flex; }
.modal { background: var(--modal-bg); border: 1px solid var(--card-border);
         border-radius: 14px; padding: 24px; min-width: 500px; max-width: 720px;
         width: 90vw; max-height: 90vh; overflow-y: auto;
         box-shadow: 0 24px 64px rgba(0,0,0,.25); }
.modal-header { display: flex; align-items: center; justify-content: space-between;
                margin-bottom: 20px; }
.modal-title  { font-size: 15px; font-weight: 700; color: var(--text-1); }
.modal-close  { width: 28px; height: 28px; border-radius: 6px; border: none;
                background: var(--row-hover); cursor: pointer; font-size: 16px;
                color: var(--text-3); display: flex; align-items: center; justify-content: center; }
.modal-footer { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px;
                padding-top: 16px; border-top: 1px solid var(--card-border); }

/* ── ROW HOVER POPUP ── */
.row-popup { display: none; position: absolute; right: 16px; top: 50%;
             transform: translateY(-60%); z-index: 200;
             background: var(--popup-bg); border: 1px solid var(--accent);
             border-radius: 12px; padding: 16px; min-width: 290px;
             box-shadow: 0 16px 48px rgba(0,0,0,.2); pointer-events: none; }
[data-theme="dark"] .row-popup { box-shadow: 0 16px 48px rgba(0,0,0,.55); }
tr:hover .row-popup { display: block; }
.popup-header { display: flex; align-items: flex-start; gap: 10px;
                margin-bottom: 12px; padding-bottom: 10px;
                border-bottom: 1px solid var(--card-border); }
.popup-id   { font-size: 13px; font-weight: 700; color: var(--text-1); }
.popup-sub  { font-size: 10.5px; color: var(--text-3); margin-top: 1px; }
.popup-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px 14px; }
.popup-field label { display: block; font-size: 9px; font-weight: 700;
                     text-transform: uppercase; letter-spacing: .05em;
                     color: var(--text-3); margin-bottom: 2px; }
.popup-field span  { font-size: 11.5px; color: var(--text-2); }
.popup-actions { display: flex; gap: 6px; margin-top: 12px;
                 padding-top: 10px; border-top: 1px solid var(--card-border); }
.popup-action-btn { flex: 1; text-align: center; padding: 5px 0; border-radius: 6px;
                    font-size: 10.5px; font-weight: 600; cursor: pointer;
                    background: var(--sb-active-bg); color: var(--sb-active-text);
                    border: 1px solid var(--sb-active-border); }
.popup-action-btn.danger { background: var(--pill-red-bg); color: var(--pill-red-text);
                            border-color: var(--red); }

/* ── TOPBAR ELEMENTS ── */
.topbar-status { display: flex; align-items: center; gap: 14px; font-size: 11.5px;
                 color: var(--text-3); }
.status-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; margin-right: 4px; }
.topbar-actions { display: flex; align-items: center; gap: 8px; }
.icon-btn { width: 32px; height: 32px; background: var(--kpi-bg);
            border: 1px solid var(--card-border); border-radius: 8px;
            display: flex; align-items: center; justify-content: center;
            font-size: 14px; cursor: pointer; position: relative; }
.notif-badge { position: absolute; top: -4px; right: -4px; background: var(--red);
               color: #fff; font-size: 8px; font-weight: 700; width: 15px; height: 15px;
               border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.user-avatar { width: 32px; height: 32px; border-radius: 50%;
               background: linear-gradient(135deg,#2563eb,#7c3aed);
               display: flex; align-items: center; justify-content: center;
               color: #fff; font-size: 11px; font-weight: 700; cursor: pointer; }

/* ── FILTER BAR ── */
.filter-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
              background: var(--card-bg); border: 1px solid var(--card-border);
              border-radius: 8px; padding: 10px 14px; margin-bottom: 16px; }
.filter-label { font-size: 9.5px; font-weight: 700; text-transform: uppercase;
                letter-spacing: .06em; color: var(--text-3); }
.filter-btn { padding: 4px 12px; border-radius: 5px; font-size: 11.5px;
              font-weight: 600; cursor: pointer; }
.filter-btn-active { background: var(--accent); color: #fff; border: none; }
.filter-btn-ghost  { background: transparent; color: var(--text-3);
                     border: 1px solid var(--card-border); }
```

- [ ] **Step 4: Create sidebar.css**

```css
/* ── SIDEBAR SHELL ── */
.sidebar {
  width: 240px;
  background: var(--sb-bg);
  border-right: 1px solid var(--sb-border);
  display: flex; flex-direction: column; flex-shrink: 0;
  overflow: hidden;
  transition: width .22s cubic-bezier(.4,0,.2,1);
  height: 100vh;
}
.sidebar.collapsed { width: 60px; }

/* ── BRAND / LOGO ── */
.sb-brand {
  height: 68px; padding: 0 10px 0 8px;
  display: flex; align-items: center; gap: 8px;
  border-bottom: 1px solid var(--sb-border);
  flex-shrink: 0; overflow: hidden;
}

/* Animated Q orb */
.q-logo-orb {
  position: relative; width: 40px; height: 40px; flex-shrink: 0;
  border-radius: 12px;
  background: radial-gradient(circle at 30% 25%, rgba(255,255,255,.55), transparent 20%),
              linear-gradient(135deg,#8bb8ff,#6ee7ff,#8cffc1);
  box-shadow: 0 0 14px rgba(110,231,255,.55), 0 0 32px rgba(140,255,193,.25);
  display: grid; place-items: center;
  animation: orbFloat 4s ease-in-out infinite;
}
.q-logo-orb::before {
  content: ''; position: absolute;
  width: 52px; height: 52px;
  border: 1.5px solid rgba(110,231,255,.35); border-radius: 50%;
  animation: orbSpin 6s linear infinite;
}
.q-logo-orb::after {
  content: ''; position: absolute; top: 3px; left: 50%;
  width: 7px; height: 7px; border-radius: 50%;
  background: #8cffc1; box-shadow: 0 0 10px #8cffc1;
  animation: orbSpin 6s linear infinite;
}
.q-logo-orb span {
  font-size: 20px; font-weight: 900; color: #062033;
  letter-spacing: -1px; position: relative; z-index: 2;
}
@keyframes orbFloat { 0%,100%{transform:translateY(0) scale(1)} 50%{transform:translateY(-3px) scale(1.03)} }
@keyframes orbSpin  { to { transform: rotate(360deg); } }

.brand-texts { overflow: hidden; flex: 1; min-width: 0; }
.brand-name {
  font-size: 13px; font-weight: 800; white-space: nowrap;
  background: linear-gradient(90deg,#2563eb,#06b6d4,#10b981,#2563eb);
  background-size: 200%; -webkit-background-clip: text; background-clip: text;
  color: transparent; animation: brandShine 5s ease-in-out infinite;
}
@keyframes brandShine { 0%,100%{background-position:0%} 50%{background-position:100%} }
.brand-sub { font-size: 9.5px; color: var(--text-3); white-space: nowrap; margin-top: 1px; }

.collapse-btn {
  width: 22px; height: 22px; border-radius: 50%;
  border: 1px solid var(--sb-border); background: var(--sb-icon-bg);
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; flex-shrink: 0; font-size: 12px; font-weight: 700;
  color: var(--sb-muted); transition: transform .22s; margin-left: auto;
}
.sidebar.collapsed .collapse-btn { transform: rotate(180deg); }

/* ── NAV SCROLL ── */
.sb-nav { flex: 1; overflow-y: auto; overflow-x: hidden; padding: 6px 0; }
.sb-nav::-webkit-scrollbar { width: 3px; }
.sb-nav::-webkit-scrollbar-thumb { background: var(--sb-border); border-radius: 2px; }

/* ── NAV ITEMS ── */
.nav-item {
  display: flex; align-items: center; height: 42px; padding: 0 10px; gap: 10px;
  cursor: pointer; color: var(--sb-text);
  border-left: 3px solid transparent;
  transition: all .12s; position: relative; white-space: nowrap; user-select: none;
}
.nav-item:hover { background: var(--sb-hover-bg); color: var(--text-1); }
.nav-item.active {
  background: var(--sb-active-bg); color: var(--sb-active-text);
  border-left-color: var(--sb-active-border);
}
.nav-icon {
  width: 32px; height: 32px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  border-radius: 8px; border: 1px solid var(--sb-icon-border);
  background: var(--sb-icon-bg); font-size: 14px; transition: all .12s;
}
.nav-item.active .nav-icon { background: var(--sb-active-bg); border-color: var(--sb-active-border); }
.nav-label { font-size: 12px; flex: 1; overflow: hidden; text-overflow: ellipsis; }
.nav-arrow { font-size: 11px; color: var(--sb-muted); flex-shrink: 0; margin-left: auto; transition: transform .2s; }
.nav-item.active .nav-arrow { color: var(--sb-active-text); }
.nav-item.open .nav-arrow { transform: rotate(90deg); }

/* sub-menu */
.nav-sub-group { overflow: hidden; max-height: 0; transition: max-height .22s ease; }
.nav-sub-group.open { max-height: 300px; }
.nav-sub-item {
  height: 34px; padding: 0 10px 0 54px;
  display: flex; align-items: center; font-size: 11.5px;
  color: var(--sb-muted); cursor: pointer;
  border-left: 3px solid transparent; transition: all .12s; white-space: nowrap;
}
.nav-sub-item::before { content: '›'; font-size: 13px; margin-right: 6px; opacity: .5; }
.nav-sub-item:hover { color: var(--text-1); background: var(--sb-hover-bg); }
.nav-sub-item.active { color: var(--sb-active-text); background: var(--sb-active-bg);
                        border-left-color: var(--sb-active-border); }

/* divider */
.nav-divider { height: 1px; background: var(--sb-border); margin: 4px 0; }

/* collapsed state */
.sidebar.collapsed .nav-label,
.sidebar.collapsed .nav-arrow,
.sidebar.collapsed .nav-sub-group,
.sidebar.collapsed .brand-texts { display: none; }
.sidebar.collapsed .nav-item { padding: 0; justify-content: center; }
.sidebar.collapsed .nav-item:hover::after {
  content: attr(data-tip);
  position: absolute; left: 66px; top: 50%; transform: translateY(-50%);
  background: #1e3a5f; color: #e2e8f0; font-size: 11.5px;
  padding: 5px 12px; border-radius: 6px; white-space: nowrap;
  z-index: 300; pointer-events: none;
  border: 1px solid #3b82f6; box-shadow: 0 4px 12px rgba(0,0,0,.3);
}

/* ── FOOTER ── */
.sb-footer {
  padding: 10px 10px; border-top: 1px solid var(--sb-border);
  display: flex; align-items: center; gap: 10px; flex-shrink: 0;
}
.sb-avatar {
  width: 30px; height: 30px; border-radius: 50%; flex-shrink: 0;
  background: linear-gradient(135deg,#2563eb,#7c3aed);
  display: flex; align-items: center; justify-content: center;
  color: #fff; font-size: 10px; font-weight: 700;
}
.sb-user-name { font-size: 11.5px; font-weight: 600; color: var(--text-1); white-space: nowrap; }
.sb-user-role { font-size: 10px; color: var(--text-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sidebar.collapsed .sb-user-name,
.sidebar.collapsed .sb-user-role { display: none; }
```

- [ ] **Step 5: Commit**

```bash
git add frontend/css/
git commit -m "feat: CSS foundation — themes, layout, components, sidebar"
```

---

## Task 6: Login page

**Files:**
- Create: `frontend/index.html`

- [ ] **Step 1: Create index.html**

```html
<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Q-Service360 — Login</title>
<link rel="stylesheet" href="/css/themes.css" />
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;
     min-height:100vh;display:grid;place-items:center;
     background:radial-gradient(circle at top left,rgba(110,231,255,.15),transparent 35%),
                radial-gradient(circle at bottom right,rgba(140,255,193,.12),transparent 35%),
                linear-gradient(135deg,#061827,#0b2438 45%,#102b3f);}
.login-card{display:flex;width:860px;max-width:96vw;min-height:520px;
            background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);
            border-radius:24px;overflow:hidden;backdrop-filter:blur(12px);
            box-shadow:0 32px 80px rgba(0,0,0,.4);}
/* LEFT PANEL */
.left-panel{flex:1;padding:40px;display:flex;flex-direction:column;justify-content:center;
            border-right:1px solid rgba(255,255,255,.1);background:rgba(0,0,0,.15);}
.logo-row{display:flex;align-items:center;gap:14px;margin-bottom:32px;}
.logo-orb{width:52px;height:52px;border-radius:14px;flex-shrink:0;
          background:radial-gradient(circle at 30% 25%,rgba(255,255,255,.55),transparent 20%),
                     linear-gradient(135deg,#8bb8ff,#6ee7ff,#8cffc1);
          box-shadow:0 0 24px rgba(110,231,255,.6);display:grid;place-items:center;
          animation:orbF 4s ease-in-out infinite;position:relative;}
.logo-orb::before{content:'';position:absolute;width:66px;height:66px;
                  border:1.5px solid rgba(110,231,255,.35);border-radius:50%;
                  animation:orbS 6s linear infinite;}
.logo-orb span{font-size:28px;font-weight:900;color:#062033;position:relative;z-index:2;}
@keyframes orbF{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@keyframes orbS{to{transform:rotate(360deg)}}
.logo-name{font-size:22px;font-weight:800;color:#fff;letter-spacing:-.5px;}
.logo-tagline{font-size:11px;color:rgba(234,246,255,.6);margin-top:2px;letter-spacing:2px;text-transform:uppercase;}
.stat-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
.stat-box{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);
          border-radius:10px;padding:14px;}
.stat-label{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;
            color:rgba(234,246,255,.5);margin-bottom:4px;}
.stat-value{font-size:22px;font-weight:800;color:#6ee7ff;}
.stat-sub{font-size:10px;color:rgba(234,246,255,.4);margin-top:2px;}
/* RIGHT PANEL */
.right-panel{width:380px;padding:40px;display:flex;flex-direction:column;justify-content:center;}
.login-title{font-size:22px;font-weight:700;color:#fff;margin-bottom:6px;}
.login-sub{font-size:12px;color:rgba(234,246,255,.55);margin-bottom:28px;}
.form-group{margin-bottom:16px;}
.form-label{display:block;font-size:11px;font-weight:600;
            color:rgba(234,246,255,.6);letter-spacing:.04em;text-transform:uppercase;margin-bottom:6px;}
.form-input{width:100%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);
            border-radius:8px;padding:10px 14px;color:#fff;font-size:13px;
            transition:border-color .15s;}
.form-input:focus{outline:none;border-color:#6ee7ff;box-shadow:0 0 0 3px rgba(110,231,255,.15);}
.form-input::placeholder{color:rgba(234,246,255,.3);}
.login-btn{width:100%;padding:12px;border-radius:8px;border:none;cursor:pointer;
           font-size:13px;font-weight:700;color:#062033;margin-top:4px;
           background:linear-gradient(135deg,#6ee7ff,#8cffc1);
           box-shadow:0 4px 20px rgba(110,231,255,.3);transition:all .15s;}
.login-btn:hover{box-shadow:0 6px 28px rgba(110,231,255,.45);transform:translateY(-1px);}
.error-msg{color:#f87171;font-size:11.5px;margin-top:8px;display:none;}
.security-icons{display:flex;justify-content:center;gap:16px;margin-top:20px;opacity:.3;}
</style>
</head>
<body>
<div class="login-card">
  <div class="left-panel">
    <div class="logo-row">
      <div class="logo-orb"><span>Q</span></div>
      <div>
        <div class="logo-name">Q-Service360</div>
        <div class="logo-tagline">Smart EV Service Command Center</div>
      </div>
    </div>
    <div class="stat-grid">
      <div class="stat-box">
        <div class="stat-label">Active Chargers</div>
        <div class="stat-value" id="stat-chargers">—</div>
        <div class="stat-sub">Across India</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Active CMC</div>
        <div class="stat-value" id="stat-cmc">—</div>
        <div class="stat-sub">Under contract</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Open Tickets</div>
        <div class="stat-value" id="stat-tickets">—</div>
        <div class="stat-sub">Pending resolution</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Active Projects</div>
        <div class="stat-value" id="stat-projects">—</div>
        <div class="stat-sub">In execution</div>
      </div>
    </div>
  </div>
  <div class="right-panel">
    <div class="login-title">Operator Access</div>
    <div class="login-sub">Enterprise operations platform — authorised users only.</div>
    <form id="loginForm" onsubmit="doLogin(event)">
      <div class="form-group">
        <label class="form-label">Username or Email</label>
        <input class="form-input" id="username" type="text" placeholder="Enter username" autocomplete="username" required />
      </div>
      <div class="form-group">
        <label class="form-label">Password</label>
        <input class="form-input" id="password" type="password" placeholder="••••••••" autocomplete="current-password" required />
      </div>
      <button class="login-btn" type="submit" id="loginBtn">Initialize Session →</button>
      <div class="error-msg" id="errorMsg"></div>
    </form>
    <div class="security-icons">🛡️ 🔒 👤</div>
  </div>
</div>
<script>
// Apply saved theme
const saved = localStorage.getItem('qs360_theme') || 'dark';
document.documentElement.setAttribute('data-theme', saved);

async function doLogin(e) {
  e.preventDefault();
  const btn = document.getElementById('loginBtn');
  const err = document.getElementById('errorMsg');
  btn.textContent = 'Authenticating…';
  btn.disabled = true;
  err.style.display = 'none';
  try {
    const r = await fetch('/api/auth/login', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        username: document.getElementById('username').value,
        password: document.getElementById('password').value
      })
    });
    const data = await r.json();
    if (r.ok) {
      localStorage.setItem('qs360_user', JSON.stringify(data));
      window.location.href = '/app';
    } else {
      err.textContent = data.error || 'Login failed';
      err.style.display = 'block';
    }
  } catch {
    err.textContent = 'Server unreachable';
    err.style.display = 'block';
  } finally {
    btn.textContent = 'Initialize Session →';
    btn.disabled = false;
  }
}
</script>
</body>
</html>
```

- [ ] **Step 2: Verify login page loads**

Start the server: `python backend/app.py`  
Open `http://localhost:8000` — should show the split-panel login with animated Q orb.

- [ ] **Step 3: Commit**

```bash
git add frontend/index.html
git commit -m "feat: login page with animated Q logo and split-panel layout"
```

---

## Task 7: App shell (sidebar + router)

**Files:**
- Create: `frontend/app.html`
- Create: `frontend/js/app.js`
- Create: `frontend/js/auth.js`

- [ ] **Step 1: Create app.html**

```html
<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Q-Service360</title>
<link rel="stylesheet" href="/css/themes.css" />
<link rel="stylesheet" href="/css/main.css" />
<link rel="stylesheet" href="/css/sidebar.css" />
<link rel="stylesheet" href="/css/components.css" />
</head>
<body>
<div class="app-shell">

  <!-- ── SIDEBAR ── -->
  <nav class="sidebar" id="sidebar">
    <div class="sb-brand">
      <div class="q-logo-orb"><span>Q</span></div>
      <div class="brand-texts">
        <div class="brand-name">Q-Service360</div>
        <div class="brand-sub">Enterprise Ops Platform</div>
      </div>
      <button class="collapse-btn" onclick="App.toggleSidebar()" title="Collapse">‹</button>
    </div>

    <div class="sb-nav" id="sbNav">
      <!-- nav items injected by app.js -->
    </div>

    <div class="sb-footer">
      <div class="sb-avatar" id="sbAvatar">?</div>
      <div style="overflow:hidden;min-width:0">
        <div class="sb-user-name" id="sbUserName">—</div>
        <div class="sb-user-role" id="sbUserRole">—</div>
      </div>
    </div>
  </nav>

  <!-- ── MAIN ── -->
  <div class="main-area">
    <header class="topbar">
      <div class="topbar-status" id="topbarStatus">
        <span><span class="status-dot" style="background:#10b981"></span>Online <strong id="statOnline">—</strong></span>
        <span><span class="status-dot" style="background:#ef4444"></span>Offline <strong id="statOffline">—</strong></span>
        <span><span class="status-dot" style="background:#6366f1"></span>Total <strong id="statTotal">—</strong></span>
      </div>
      <div class="topbar-actions">
        <button class="icon-btn" onclick="App.toggleTheme()" title="Toggle theme" id="themeBtn">🌙</button>
        <div class="icon-btn" id="notifBtn">🔔<span class="notif-badge" id="notifCount" style="display:none">0</span></div>
        <div class="user-avatar" id="userAvatar" onclick="App.showUserMenu()">?</div>
      </div>
    </header>

    <main class="page-content" id="pageContent">
      <div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-3)">
        Loading…
      </div>
    </main>
  </div>
</div>

<script src="/js/app.js"></script>
<script src="/js/auth.js"></script>
</body>
</html>
```

- [ ] **Step 2: Create js/app.js**

```javascript
'use strict';

const App = (() => {
  // ── NAV DEFINITION ─────────────────────────────────────────────────────
  const NAV = [
    { id: 'dashboard',   label: 'Dashboard',          icon: '🏠', page: 'dashboard' },
    { id: 'alarms',      label: 'Alarms Statistics',  icon: '⚠️', page: 'alarms' },
    { id: 'sessions',    label: 'Sessions Statistics', icon: '📈', page: 'sessions' },
    { id: 'chargers',    label: 'Charger List',        icon: '💼', page: 'chargers' },
    '_divider',
    { id: 'tickets', label: 'Tickets', icon: '📄', children: [
        { id: 'ticket-dashboard', label: 'Ticket Dashboard', page: 'ticket-dashboard' },
        { id: 'all-tickets',      label: 'All Tickets',      page: 'all-tickets' },
        { id: 'raise-ticket',     label: 'Raise Ticket',     page: 'raise-ticket' },
        { id: 'ticket-settings',  label: 'Ticket Settings',  page: 'ticket-settings' },
    ]},
    { id: 'cmc', label: 'CMC / CMS', icon: '⚡', children: [
        { id: 'cmc-dashboard',  label: 'Dashboard',      page: 'cmc-dashboard' },
        { id: 'cmc-chargers',   label: 'Charger Master', page: 'cmc-chargers' },
        { id: 'cmc-contracts',  label: 'Contracts',      page: 'cmc-contracts' },
        { id: 'cmc-payments',   label: 'Payments',       page: 'cmc-payments' },
        { id: 'cmc-upload',     label: 'Upload CSV',     page: 'cmc-upload' },
    ]},
    { id: 'projects', label: 'Project Portfolio', icon: '📋', children: [
        { id: 'pp-dashboard',  label: 'Dashboard',         page: 'pp-dashboard' },
        { id: 'pp-tracker',    label: 'Project Tracker',   page: 'pp-tracker' },
        { id: 'pp-milestones', label: 'Milestones',        page: 'pp-milestones' },
        { id: 'pp-gantt',      label: 'Gantt / Roadmap',   page: 'pp-gantt' },
        { id: 'pp-timeline',   label: 'Quarterly Timeline',page: 'pp-timeline' },
        { id: 'pp-status',     label: 'Status Tracker',    page: 'pp-status' },
        { id: 'pp-intake',     label: 'Intake Form',       page: 'pp-intake' },
    ]},
    { id: 'workweave', label: 'WorkWeave', icon: '🔧', children: [
        { id: 'ww-kanban',   label: 'Kanban Board', page: 'ww-kanban' },
        { id: 'ww-sprints',  label: 'Sprints',      page: 'ww-sprints' },
        { id: 'ww-tasks',    label: 'My Tasks',     page: 'ww-tasks' },
        { id: 'ww-stories',  label: 'Stories',      page: 'ww-stories' },
        { id: 'ww-epics',    label: 'Epics',        page: 'ww-epics' },
    ]},
    { id: 'gismap',  label: 'GIS Map',  icon: '🗺️', page: 'gis-map' },
    '_divider',
    { id: 'monitoring', label: 'Monitoring', icon: '📡', children: [
        { id: 'mon-overview',  label: 'Overview',        page: 'mon-overview' },
        { id: 'mon-infra',     label: 'Infrastructure',  page: 'mon-infra' },
        { id: 'mon-perf',      label: 'Performance',     page: 'mon-perf' },
        { id: 'mon-chargers',  label: 'Chargers',        page: 'mon-chargers' },
        { id: 'mon-alerts',    label: 'Alerts',          page: 'mon-alerts' },
        { id: 'mon-containers',label: 'Containers',      page: 'mon-containers' },
    ]},
    { id: 'users',  label: 'Users',               icon: '👥', page: 'admin-users' },
    { id: 'rules',  label: 'Rule Files',           icon: '📄', page: 'rule-files' },
    { id: 'email',  label: 'Email Notifications',  icon: '✉️', page: 'email-settings' },
  ];

  // ── STATE ──────────────────────────────────────────────────────────────
  let _collapsed = localStorage.getItem('qs360_sb_collapsed') === '1';
  let _theme     = localStorage.getItem('qs360_theme') || 'light';
  let _activePage = null;
  const _pageModules = {};

  // ── INIT ───────────────────────────────────────────────────────────────
  function init() {
    applyTheme(_theme);
    if (_collapsed) document.getElementById('sidebar').classList.add('collapsed');
    _buildNav();
    Auth.checkSession().then(user => {
      if (!user) { window.location.href = '/'; return; }
      _setUser(user);
      const page = _pageFromHash() || 'dashboard';
      navigate(page);
    });
    window.addEventListener('hashchange', () => navigate(_pageFromHash() || 'dashboard'));
  }

  function _pageFromHash() {
    return window.location.hash.replace('#', '') || null;
  }

  // ── NAV BUILD ──────────────────────────────────────────────────────────
  function _buildNav() {
    const nav = document.getElementById('sbNav');
    nav.innerHTML = '';
    NAV.forEach(item => {
      if (item === '_divider') {
        nav.insertAdjacentHTML('beforeend', '<div class="nav-divider"></div>');
        return;
      }
      if (item.children) {
        nav.insertAdjacentHTML('beforeend', `
          <div class="nav-item" id="nav-${item.id}" data-tip="${item.label}" onclick="App._toggleGroup('${item.id}')">
            <div class="nav-icon">${item.icon}</div>
            <span class="nav-label">${item.label}</span>
            <span class="nav-arrow">▶</span>
          </div>
          <div class="nav-sub-group" id="nsub-${item.id}">
            ${item.children.map(c => `
              <div class="nav-sub-item" id="nav-${c.id}" onclick="App.navigate('${c.page}')">${c.label}</div>
            `).join('')}
          </div>
        `);
      } else {
        nav.insertAdjacentHTML('beforeend', `
          <div class="nav-item" id="nav-${item.id}" data-tip="${item.label}" onclick="App.navigate('${item.page}')">
            <div class="nav-icon">${item.icon}</div>
            <span class="nav-label">${item.label}</span>
          </div>
        `);
      }
    });
  }

  function _toggleGroup(id) {
    const group = document.getElementById(`nsub-${id}`);
    const btn   = document.getElementById(`nav-${id}`);
    const open  = group.classList.toggle('open');
    btn.classList.toggle('open', open);
  }

  // ── NAVIGATION ─────────────────────────────────────────────────────────
  function navigate(page) {
    _activePage = page;
    window.location.hash = page;
    // Clear active states
    document.querySelectorAll('.nav-item, .nav-sub-item').forEach(el => el.classList.remove('active'));
    // Find and activate matching nav item
    const el = document.getElementById(`nav-${page}`) ||
               document.querySelector(`[onclick*="'${page}'"]`);
    if (el) el.classList.add('active');

    const content = document.getElementById('pageContent');
    content.innerHTML = `<div style="color:var(--text-3);padding:40px">Loading ${page}…</div>`;

    _loadPage(page, content);
  }

  async function _loadPage(page, container) {
    if (_pageModules[page]) {
      _pageModules[page].render(container);
      return;
    }
    // Lazy-load page JS
    const moduleMap = {
      'dashboard':       '/js/pages/dashboard.js',
      'cmc-dashboard':   '/js/cmc.js',
      'cmc-chargers':    '/js/cmc.js',
      'cmc-payments':    '/js/cmc.js',
      'cmc-contracts':   '/js/cmc.js',
      'cmc-upload':      '/js/cmc.js',
      'pp-dashboard':    '/js/project-portfolio.js',
      'pp-tracker':      '/js/project-portfolio.js',
      'pp-milestones':   '/js/project-portfolio.js',
      'pp-gantt':        '/js/project-portfolio.js',
      'pp-timeline':     '/js/project-portfolio.js',
      'pp-status':       '/js/project-portfolio.js',
      'pp-intake':       '/js/project-portfolio.js',
      'ww-kanban':       '/js/workweave.js',
      'ww-sprints':      '/js/workweave.js',
      'ww-tasks':        '/js/workweave.js',
      'ww-stories':      '/js/workweave.js',
      'ww-epics':        '/js/workweave.js',
      'gis-map':         '/js/gis-map.js',
      'email-settings':  '/js/email-notifications.js',
      'admin-users':     '/js/admin.js',
    };
    const src = moduleMap[page];
    if (src) {
      try {
        const mod = await import(src);
        if (mod.default && mod.default[page]) {
          _pageModules[page] = mod.default[page];
          mod.default[page].render(container);
        } else {
          container.innerHTML = `<div class="page-header"><div class="page-title">${page}</div><div class="page-desc">Module loading…</div></div>`;
        }
      } catch (err) {
        container.innerHTML = `<div style="color:var(--text-3);padding:40px">Page module not yet implemented: ${page}</div>`;
      }
    } else {
      container.innerHTML = `<div style="color:var(--text-3);padding:40px">Page not found: ${page}</div>`;
    }
  }

  // ── THEME ──────────────────────────────────────────────────────────────
  function applyTheme(t) {
    _theme = t;
    document.documentElement.setAttribute('data-theme', t);
    localStorage.setItem('qs360_theme', t);
    const btn = document.getElementById('themeBtn');
    if (btn) btn.textContent = t === 'dark' ? '☀️' : '🌙';
  }

  function toggleTheme() {
    applyTheme(_theme === 'dark' ? 'light' : 'dark');
  }

  // ── SIDEBAR ────────────────────────────────────────────────────────────
  function toggleSidebar() {
    _collapsed = !_collapsed;
    document.getElementById('sidebar').classList.toggle('collapsed', _collapsed);
    localStorage.setItem('qs360_sb_collapsed', _collapsed ? '1' : '0');
  }

  // ── USER ───────────────────────────────────────────────────────────────
  function _setUser(user) {
    const initials = (user.name || user.username || '?').split(' ').map(w => w[0]).join('').toUpperCase().slice(0,2);
    ['sbAvatar','userAvatar'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = initials;
    });
    const nameEl = document.getElementById('sbUserName');
    const roleEl = document.getElementById('sbUserRole');
    if (nameEl) nameEl.textContent = user.name || user.username;
    if (roleEl) roleEl.textContent = user.role;
  }

  function showUserMenu() { /* implemented in Task 8 */ }

  // ── API HELPER ─────────────────────────────────────────────────────────
  async function api(method, path, body) {
    const opts = { method, headers: { 'Content-Type': 'application/json' } };
    if (body) opts.body = JSON.stringify(body);
    const r = await fetch('/api' + path, opts);
    if (r.status === 401) { window.location.href = '/'; return null; }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
    return data;
  }

  return { init, navigate, toggleTheme, toggleSidebar, showUserMenu, _toggleGroup, api };
})();

// ── AUTH MODULE (minimal, full in auth.js) ──────────────────────────────
const Auth = (() => {
  async function checkSession() {
    const r = await fetch('/api/auth/me');
    if (r.ok) return r.json();
    return null;
  }
  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    localStorage.removeItem('qs360_user');
    window.location.href = '/';
  }
  return { checkSession, logout };
})();

document.addEventListener('DOMContentLoaded', () => App.init());
```

- [ ] **Step 3: Create js/auth.js (stub — full later)**

```javascript
// Auth helpers used across pages
const AuthHelpers = {
  getUser() {
    try { return JSON.parse(localStorage.getItem('qs360_user')); }
    catch { return null; }
  },
  hasRole(...roles) {
    const u = this.getUser();
    return u && roles.includes(u.role);
  }
};
```

- [ ] **Step 4: Verify shell loads**

Start server, visit `http://localhost:8000/app` — should redirect to `/` (login) if not logged in.  
After seeding admin and logging in, `/app` should show the sidebar with all nav items.

```bash
# Seed admin first (one-time)
curl -X POST http://localhost:8000/api/auth/seed-admin
```

- [ ] **Step 5: Commit**

```bash
git add frontend/app.html frontend/js/app.js frontend/js/auth.js
git commit -m "feat: app shell with sidebar, theme toggle, router, lazy page loading"
```

---

## Phase 1 Complete — Verification Checklist

- [ ] `python backend/app.py` starts without error on port 8000
- [ ] `http://localhost:8000` shows login page with animated Q orb
- [ ] `/api/auth/seed-admin` creates admin user
- [ ] Login with `admin` / `Admin@1234` redirects to `/app`
- [ ] `/app` shows full sidebar with all nav groups collapsible
- [ ] `‹` button collapses sidebar to icon-only with tooltips
- [ ] Theme toggle switches dark/light and persists on refresh
- [ ] All 6 auth tests pass: `python -m pytest backend/tests/ -v`
- [ ] DB test passes: `python -m pytest backend/tests/test_db.py -v`

```bash
cd backend && python -m pytest tests/ -v
```

Expected: 7 tests PASSED
