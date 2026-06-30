# Q-Service360 Phase 6: Admin + Email Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Admin module (Users, Roles, Permissions, Audit Log, Backup/Restore) and Email Notifications settings page.

**Architecture:** Two Flask blueprints: `routes/admin.py` and `routes/email_routes.py`. Frontend: `js/admin.js` (Users/Roles/Audit/Backup pages) and `js/email-notifications.js` (Email Settings page). Backup = ZIP of `data/qservice360.db` served as download. Restore = upload ZIP → validate → extract → migrate.

**Tech Stack:** Flask, SQLite, zipfile (stdlib), smtplib (stdlib), vanilla JS, existing CSS.

**Prerequisite:** Phases 1–5 complete. 31 tests passing.

---

## File Map

| File | Change |
|---|---|
| `backend/routes/admin.py` | New: users CRUD, roles CRUD, audit log, backup/restore |
| `backend/routes/email_routes.py` | New: email settings GET/PUT, test send, event toggles |
| `backend/services/email_service.py` | New: SMTP send with retry, test connection |
| `backend/app.py` | Register admin + email blueprints |
| `frontend/js/admin.js` | New: Users, Roles, Audit Log, Backup pages |
| `frontend/js/email-notifications.js` | New: Email Settings page |

---

## Task 1: Admin API routes

**Files:**
- Create: `backend/routes/admin.py`
- Modify: `backend/app.py`

- [ ] **Step 1: Create backend/routes/admin.py**

```python
from flask import Blueprint, request, jsonify, session, send_file
from middleware.auth import require_login, require_role
from database.db import query, execute, now, DB_PATH, migrate_db
import bcrypt, io, zipfile, os, tempfile
from pathlib import Path
from config import DATA_DIR, UPLOADS_DIR, EXPORTS_DIR, BACKUPS_DIR

bp = Blueprint('admin', __name__, url_prefix='/api/admin')


# ── USERS ──────────────────────────────────────────────────────────────────

@bp.get('/users')
@require_login
def list_users():
    rows = query('SELECT id,name,username,email,role,department,designation,status,last_login,created_at FROM users ORDER BY name')
    return jsonify(rows)


@bp.post('/users')
@require_login
def create_or_update_user():
    data     = request.get_json(force=True)
    username = (data.get('username') or '').strip()
    if not username:
        return jsonify(error='username required'), 400

    existing = query('SELECT id,role FROM users WHERE username=?', (username,))
    password = (data.get('password') or '').strip()

    if existing:
        # Protect admin from status change
        if existing[0]['role'] == 'Admin' and data.get('status') == 'Inactive':
            return jsonify(error='Cannot deactivate the Admin user'), 400
        updates = {}
        for f in ['name','email','role','department','designation','reporting_manager','status']:
            if f in data and data[f] is not None:
                updates[f] = data[f]
        if password:
            updates['password_hash'] = bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()
        if updates:
            set_clause = ','.join(f'{k}=?' for k in updates)
            vals = list(updates.values()) + [now(), username]
            execute(f'UPDATE users SET {set_clause}, updated_at=? WHERE username=?', vals)
        return jsonify(query('SELECT id,name,username,email,role,status FROM users WHERE username=?', (username,))[0])
    else:
        if not password:
            return jsonify(error='password required for new user'), 400
        if not data.get('email'):
            return jsonify(error='email required'), 400
        ph = bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()
        execute(
            '''INSERT INTO users(name,username,email,password_hash,role,department,designation,status)
               VALUES(?,?,?,?,?,?,?,?)''',
            (data.get('name',''), username, data['email'], ph,
             data.get('role','Viewer'), data.get('department',''),
             data.get('designation',''), data.get('status','Active'))
        )
        return jsonify(query('SELECT id,name,username,email,role,status FROM users WHERE username=?', (username,))[0])


@bp.post('/users/<username>/deactivate')
@require_login
def deactivate_user(username):
    rows = query('SELECT role FROM users WHERE username=?', (username,))
    if not rows:
        return jsonify(error='User not found'), 404
    if rows[0]['role'] == 'Admin':
        return jsonify(error='Cannot deactivate Admin user'), 400
    execute('UPDATE users SET status=?,updated_at=? WHERE username=?', ('Inactive', now(), username))
    return jsonify(ok=True)


# ── ROLES ──────────────────────────────────────────────────────────────────

@bp.get('/roles')
@require_login
def list_roles():
    return jsonify(query('SELECT * FROM roles ORDER BY role_name'))


@bp.post('/roles')
@require_login
def create_or_update_role():
    data      = request.get_json(force=True)
    role_name = (data.get('role_name') or '').strip()
    if not role_name:
        return jsonify(error='role_name required'), 400
    existing = query('SELECT id,is_protected FROM roles WHERE role_name=?', (role_name,))
    if existing:
        if existing[0]['is_protected']:
            return jsonify(error='Protected role cannot be modified'), 400
        execute('UPDATE roles SET description=?,status=?,updated_at=? WHERE role_name=?',
                (data.get('description',''), data.get('status','Active'), now(), role_name))
    else:
        execute('INSERT INTO roles(role_name,description,status) VALUES(?,?,?)',
                (role_name, data.get('description',''), data.get('status','Active')))
    return jsonify(query('SELECT * FROM roles WHERE role_name=?', (role_name,))[0])


@bp.get('/roles/<role_name>/permissions')
@require_login
def role_permissions(role_name):
    return jsonify(query('SELECT * FROM role_permissions WHERE role_name=?', (role_name,)))


@bp.post('/roles/<role_name>/permissions')
@require_login
def set_role_permissions(role_name):
    """Bulk-set permissions for a role. Body: list of {module, can_view, can_create, ...}"""
    perms = request.get_json(force=True)
    if not isinstance(perms, list):
        return jsonify(error='Expected list of permission objects'), 400
    for p in perms:
        module = p.get('module','')
        execute(
            '''INSERT INTO role_permissions(role_name,module,can_view,can_create,can_edit,can_delete,can_approve,can_export)
               VALUES(?,?,?,?,?,?,?,?)
               ON CONFLICT(role_name,module) DO UPDATE SET
               can_view=excluded.can_view, can_create=excluded.can_create,
               can_edit=excluded.can_edit, can_delete=excluded.can_delete,
               can_approve=excluded.can_approve, can_export=excluded.can_export''',
            (role_name, module,
             int(p.get('can_view',0)), int(p.get('can_create',0)),
             int(p.get('can_edit',0)),  int(p.get('can_delete',0)),
             int(p.get('can_approve',0)), int(p.get('can_export',0)))
        )
    return jsonify(ok=True, count=len(perms))


# ── AUDIT LOGS ─────────────────────────────────────────────────────────────

@bp.get('/audit-logs')
@require_login
def audit_logs():
    limit  = int(request.args.get('limit', 200))
    offset = int(request.args.get('offset', 0))
    entity = request.args.get('entity')
    actor  = request.args.get('actor')
    where, params = ['1=1'], []
    if entity: where.append('entity=?');  params.append(entity)
    if actor:  where.append('actor LIKE ?'); params.append(f'%{actor}%')
    rows = query(
        f'SELECT * FROM audit_logs WHERE {" AND ".join(where)} ORDER BY created_at DESC LIMIT ? OFFSET ?',
        params + [limit, offset]
    )
    return jsonify(rows)


# ── BACKUP / RESTORE ───────────────────────────────────────────────────────

@bp.get('/backup')
@require_login
def backup():
    """Stream a ZIP of the data directory."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zf:
        # Database
        if DB_PATH.exists():
            zf.write(DB_PATH, 'data/qservice360.db')
        # Uploads
        for f in UPLOADS_DIR.rglob('*'):
            if f.is_file():
                zf.write(f, f'uploads/{f.relative_to(UPLOADS_DIR)}')
    buf.seek(0)
    from flask import Response
    import datetime
    fname = f'qservice360_backup_{datetime.date.today().isoformat()}.zip'
    return Response(
        buf.getvalue(),
        mimetype='application/zip',
        headers={'Content-Disposition': f'attachment; filename={fname}'}
    )


@bp.post('/restore')
@require_login
def restore():
    """Upload a backup ZIP, validate, pre-backup current DB, then restore."""
    if 'file' not in request.files:
        return jsonify(error='No file uploaded'), 400
    f = request.files['file']
    if not f.filename.lower().endswith('.zip'):
        return jsonify(error='Only ZIP files accepted'), 400

    content = f.read()
    # Validate: must contain data/qservice360.db
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as zf:
            names = zf.namelist()
            if 'data/qservice360.db' not in names:
                return jsonify(error='Invalid backup: missing data/qservice360.db'), 400
            # Pre-backup current DB
            if DB_PATH.exists():
                import datetime
                pre = BACKUPS_DIR / f'pre_restore_{datetime.datetime.now().strftime("%Y%m%d_%H%M%S")}.db'
                import shutil
                shutil.copy2(DB_PATH, pre)
            # Extract DB
            zf.extract('data/qservice360.db', str(DATA_DIR.parent))
    except zipfile.BadZipFile:
        return jsonify(error='Corrupt ZIP file'), 400

    # Run migrations on restored DB
    try:
        migrate_db()
    except Exception as e:
        pass  # Best-effort

    return jsonify(ok=True, message='Database restored successfully. Please restart the server.')
```

- [ ] **Step 2: Register admin blueprint in app.py**

After the map blueprint:
```python
    from routes.admin import bp as admin_bp
    app.register_blueprint(admin_bp)
```

- [ ] **Step 3: Smoke test**

```bash
cd backend && python -c "
from app import create_app
app = create_app()
app.config['TESTING'] = True
with app.test_client() as c:
    c.post('/api/auth/seed-admin')
    c.post('/api/auth/login', json={'username':'admin','password':'Admin@1234'})
    r = c.get('/api/admin/users')
    assert r.status_code == 200
    users = r.get_json()
    assert any(u['username'] == 'admin' for u in users)
    print('GET /api/admin/users OK:', len(users), 'users')
    r2 = c.get('/api/admin/roles')
    assert r2.status_code == 200
    print('GET /api/admin/roles OK:', len(r2.get_json()), 'roles')
    r3 = c.get('/api/admin/audit-logs')
    assert r3.status_code == 200
    print('GET /api/admin/audit-logs OK')
    r4 = c.get('/api/admin/backup')
    assert r4.status_code == 200
    assert 'zip' in r4.content_type
    print('GET /api/admin/backup OK, size:', len(r4.data), 'bytes')
    print('ALL ADMIN API CHECKS PASSED')
"
```

- [ ] **Step 4: Run tests**

```bash
cd backend && python -m pytest tests/ -v
```

Expected: 31 PASSED

- [ ] **Step 5: Commit**

```bash
git add backend/routes/admin.py backend/app.py
git commit -m "feat: admin API routes (users, roles, permissions, audit log, backup/restore)"
```

---

## Task 2: Email routes + service

**Files:**
- Create: `backend/services/email_service.py`
- Create: `backend/routes/email_routes.py`
- Modify: `backend/app.py`

- [ ] **Step 1: Create backend/services/email_service.py**

```python
import smtplib, ssl, time
from email.message import EmailMessage
from database.db import query, execute, now


def get_settings() -> dict:
    rows = query('SELECT * FROM email_settings ORDER BY id DESC LIMIT 1')
    if rows:
        return rows[0]
    return {}


def send_email(recipient: str, subject: str, body: str, settings: dict = None) -> dict:
    """Send a single email. Returns {'ok': bool, 'error': str|None}."""
    s = settings or get_settings()
    if not s or not s.get('enabled'):
        return {'ok': False, 'error': 'Email notifications are disabled'}
    try:
        msg = EmailMessage()
        msg['Subject'] = subject
        msg['From']    = f"{s.get('sender_name','Q-Service360')} <{s['sender_email']}>"
        msg['To']      = recipient
        if s.get('reply_to'):
            msg['Reply-To'] = s['reply_to']
        msg.set_content(body)

        context = ssl.create_default_context()
        with smtplib.SMTP(s['smtp_server'], int(s.get('smtp_port', 587)), timeout=10) as smtp:
            if s.get('use_tls', 1):
                smtp.starttls(context=context)
            smtp.login(s['sender_email'], s['app_password'])
            smtp.send_message(msg)
        execute(
            'INSERT INTO email_outbox(recipient,subject,body,status,sent_at) VALUES(?,?,?,?,?)',
            (recipient, subject, body, 'Sent', now())
        )
        return {'ok': True, 'error': None}
    except Exception as e:
        execute(
            'INSERT INTO email_outbox(recipient,subject,body,status,error_message) VALUES(?,?,?,?,?)',
            (recipient, subject, body, 'Failed', str(e))
        )
        return {'ok': False, 'error': str(e)}


def test_connection(settings: dict) -> dict:
    """Test SMTP connectivity without sending."""
    try:
        context = ssl.create_default_context()
        with smtplib.SMTP(settings['smtp_server'], int(settings.get('smtp_port', 587)), timeout=8) as smtp:
            if settings.get('use_tls', 1):
                smtp.starttls(context=context)
            smtp.login(settings['sender_email'], settings['app_password'])
        return {'ok': True, 'message': 'SMTP connection successful'}
    except Exception as e:
        return {'ok': False, 'error': str(e)}
```

- [ ] **Step 2: Create backend/routes/email_routes.py**

```python
from flask import Blueprint, request, jsonify, session
from middleware.auth import require_login
from database.db import query, execute, now
from services.email_service import get_settings, send_email, test_connection

bp = Blueprint('email', __name__, url_prefix='/api/email')


@bp.get('/settings')
@require_login
def get_email_settings():
    s = get_settings()
    if s and s.get('app_password'):
        s = dict(s)
        s['app_password'] = '••••••••'  # mask password in response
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
        return jsonify(error='recipient email required'), 400
    settings = get_settings()
    if not settings:
        return jsonify(error='Email settings not configured'), 400
    # Use live password (not masked)
    result = send_email(
        recipient, 'Q-Service360 Test Email',
        'This is a test email from Q-Service360. If you received this, SMTP is working correctly.',
        settings
    )
    return jsonify(result)


@bp.get('/events')
@require_login
def get_events():
    return jsonify(query('SELECT * FROM email_event_settings ORDER BY module, event_label'))


@bp.put('/events/<event_key>')
@require_login
def update_event(event_key):
    data = request.get_json(force=True)
    rows = query('SELECT id FROM email_event_settings WHERE event_key=?', (event_key,))
    if not rows:
        return jsonify(error='Event not found'), 404
    execute(
        'UPDATE email_event_settings SET enabled=?,template_name=?,updated_at=? WHERE event_key=?',
        (int(data.get('enabled', 1)), data.get('template_name',''), now(), event_key)
    )
    return jsonify(ok=True)


@bp.get('/outbox')
@require_login
def outbox():
    return jsonify(query('SELECT * FROM email_outbox ORDER BY created_at DESC LIMIT 100'))
```

- [ ] **Step 3: Register email blueprint in app.py**

After admin blueprint:
```python
    from routes.email_routes import bp as email_bp
    app.register_blueprint(email_bp)
```

- [ ] **Step 4: Smoke test**

```bash
cd backend && python -c "
from app import create_app
app = create_app()
app.config['TESTING'] = True
with app.test_client() as c:
    c.post('/api/auth/seed-admin')
    c.post('/api/auth/login', json={'username':'admin','password':'Admin@1234'})
    r = c.get('/api/email/settings')
    assert r.status_code == 200
    print('GET /api/email/settings OK')
    r2 = c.get('/api/email/events')
    assert r2.status_code == 200
    events = r2.get_json()
    assert len(events) >= 10
    print('GET /api/email/events OK, count:', len(events))
    r3 = c.put('/api/email/settings', json={'smtp_server':'smtp.gmail.com','smtp_port':587,'enabled':0,'sender_email':'test@test.com','sender_name':'Test','use_tls':1})
    assert r3.status_code == 200
    print('PUT /api/email/settings OK')
    print('ALL EMAIL API CHECKS PASSED')
"
```

- [ ] **Step 5: Run tests**

```bash
cd backend && python -m pytest tests/ -v
```

Expected: 31 PASSED

- [ ] **Step 6: Commit**

```bash
git add backend/services/email_service.py backend/routes/email_routes.py backend/app.py
git commit -m "feat: email service and API routes (settings, test send, event toggles)"
```

---

## Task 3: Admin frontend

**Files:**
- Create: `frontend/js/admin.js`

- [ ] **Step 1: Create frontend/js/admin.js**

```javascript
'use strict';

const Admin = {

  // ── USERS PAGE ─────────────────────────────────────────────────────────
  async renderUsers(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div>
          <div class="page-title">Users</div>
          <div class="page-desc">Manage user accounts and roles</div>
        </div>
        <button class="btn btn-primary btn-sm" onclick="Admin.showUserModal(null)">+ Add User</button>
      </div>
      <div class="card">
        <div class="card-header">
          <div class="card-title">All Users</div>
          <span id="userCount" class="badge badge-blue">—</span>
        </div>
        <table class="data-table" id="usersTable">
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>Name</th><th>Username</th><th>Email</th>
            <th>Role</th><th>Department</th><th>Status</th><th>Last Login</th><th>Actions</th>
          </tr></thead>
          <tbody><tr><td colspan="9" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    Admin.loadUsers();
  },

  async loadUsers() {
    const rows = await App.api('GET', '/admin/users');
    if (!rows) return;
    const cntEl = document.getElementById('userCount');
    if (cntEl) cntEl.textContent = `${rows.length} users`;
    const tbody = rows.map(u => `
      <tr>
        <td class="row-status-cell"><div class="row-status-bar rs-${u.status==='Active'?'green':'slate'}"></div></td>
        <td><strong>${u.name || '—'}</strong></td>
        <td>${u.username}</td>
        <td>${u.email}</td>
        <td><span class="badge ${u.role==='Admin'?'badge-red':'badge-blue'}">${u.role}</span></td>
        <td>${u.department || '—'}</td>
        <td><span class="pill pill-${u.status==='Active'?'green':'slate'}"><span class="pill-dot"></span>${u.status}</span></td>
        <td style="font-size:11px;color:var(--text-3)">${(u.last_login||'').slice(0,16) || 'Never'}</td>
        <td>
          <button class="btn btn-outline btn-sm" onclick="Admin.showUserModal(${JSON.stringify({...u}).replace(/"/g,'&quot;')})">✎</button>
          ${u.role !== 'Admin' ? `<button class="btn btn-outline btn-sm" style="color:var(--red)" onclick="Admin.deactivateUser('${u.username}')">✕</button>` : ''}
        </td>
      </tr>`).join('');
    const tbodyEl = document.querySelector('#usersTable tbody');
    if (tbodyEl) tbodyEl.innerHTML = tbody || '<tr><td colspan="9" style="text-align:center;color:var(--text-3);padding:20px">No users</td></tr>';
  },

  // Cache for user modal data
  _userModalData: null,

  showUserModal(user) {
    Admin._userModalData = user;
    const existing = document.getElementById('userModal');
    if (existing) existing.remove();
    const isEdit = !!user?.username;
    const g = f => user?.[f] || '';
    const roles = ['Admin','CMC Manager','PMO Admin','WorkWeave User','Viewer'];
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-backdrop open" id="userModal">
        <div class="modal">
          <div class="modal-header">
            <div class="modal-title">${isEdit ? 'Edit User' : 'Add New User'}</div>
            <button class="modal-close" onclick="document.getElementById('userModal').remove()">✕</button>
          </div>
          <div class="form-grid-2">
            <div class="form-group"><label class="form-label">First Name</label><input class="form-input" id="u_name" value="${g('name')}"></div>
            <div class="form-group"><label class="form-label">Username *</label><input class="form-input" id="u_username" value="${g('username')}" ${isEdit?'readonly style="opacity:.6"':''}></div>
            <div class="form-group"><label class="form-label">Email *</label><input class="form-input" id="u_email" value="${g('email')}"></div>
            <div class="form-group"><label class="form-label">Password ${isEdit?'(leave blank to keep)':' *'}</label><input class="form-input" type="password" id="u_pass"></div>
            <div class="form-group"><label class="form-label">Role</label>
              <select class="form-select" id="u_role">
                ${roles.map(r => `<option ${g('role')===r?'selected':''}>${r}</option>`).join('')}
              </select>
            </div>
            <div class="form-group"><label class="form-label">Department</label><input class="form-input" id="u_dept" value="${g('department')}"></div>
            <div class="form-group"><label class="form-label">Designation</label><input class="form-input" id="u_desig" value="${g('designation')}"></div>
            <div class="form-group"><label class="form-label">Status</label>
              <select class="form-select" id="u_status">
                ${['Active','Inactive'].map(s => `<option ${g('status')===s?'selected':''}>${s}</option>`).join('')}
              </select>
            </div>
          </div>
          <div id="uError" style="color:var(--red);font-size:12px;margin-top:8px;min-height:18px"></div>
          <div class="modal-footer">
            <button class="btn btn-outline" onclick="document.getElementById('userModal').remove()">Cancel</button>
            <button class="btn btn-primary" onclick="Admin.saveUser(${isEdit})">
              ${isEdit ? 'Update User' : 'Create User'}
            </button>
          </div>
        </div>
      </div>`);
  },

  async saveUser(isEdit) {
    const g     = id => document.getElementById(id)?.value?.trim() || '';
    const errEl = document.getElementById('uError');
    const payload = {
      username:    isEdit ? (Admin._userModalData?.username || g('u_username')) : g('u_username'),
      name:        g('u_name'),
      email:       g('u_email'),
      role:        g('u_role'),
      department:  g('u_dept'),
      designation: g('u_desig'),
      status:      g('u_status'),
    };
    const pass = g('u_pass');
    if (pass) payload.password = pass;
    if (!payload.username) { errEl.textContent = 'Username required'; return; }
    if (!isEdit && !pass)  { errEl.textContent = 'Password required for new user'; return; }
    try {
      await App.api('POST', '/admin/users', payload);
      document.getElementById('userModal').remove();
      Admin.loadUsers();
    } catch (e) {
      errEl.textContent = e.message;
    }
  },

  async deactivateUser(username) {
    if (!confirm(`Deactivate user "${username}"?`)) return;
    try {
      await App.api('POST', `/admin/users/${username}/deactivate`, {});
      Admin.loadUsers();
    } catch (e) {
      alert(e.message);
    }
  },

  // ── ROLES PAGE ────────────────────────────────────────────────────────────
  async renderRoles(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div><div class="page-title">Roles</div><div class="page-desc">Manage roles and permissions</div></div>
        <button class="btn btn-primary btn-sm" onclick="Admin.showRoleModal(null)">+ Add Role</button>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">All Roles</div></div>
        <table class="data-table" id="rolesTable">
          <thead><tr><th>Role Name</th><th>Description</th><th>Protected</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody><tr><td colspan="5" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    const rows = await App.api('GET', '/admin/roles');
    if (!rows) return;
    const tbody = rows.map(r => `
      <tr>
        <td><strong>${r.role_name}</strong></td>
        <td>${r.description || '—'}</td>
        <td>${r.is_protected ? '<span class="badge badge-red">Protected</span>' : '—'}</td>
        <td><span class="pill pill-${r.status==='Active'?'green':'slate'}"><span class="pill-dot"></span>${r.status}</span></td>
        <td>${!r.is_protected ? `<button class="btn btn-outline btn-sm" onclick="Admin.showRoleModal(${JSON.stringify(r).replace(/"/g,'&quot;')})">✎ Edit</button>` : ''}</td>
      </tr>`).join('');
    document.querySelector('#rolesTable tbody').innerHTML = tbody;
  },

  showRoleModal(role) {
    const existing = document.getElementById('roleModal');
    if (existing) existing.remove();
    const isEdit = !!role?.role_name;
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-backdrop open" id="roleModal">
        <div class="modal" style="max-width:440px">
          <div class="modal-header">
            <div class="modal-title">${isEdit?'Edit Role':'Add Role'}</div>
            <button class="modal-close" onclick="document.getElementById('roleModal').remove()">✕</button>
          </div>
          <div class="form-group"><label class="form-label">Role Name *</label>
            <input class="form-input" id="r_name" value="${role?.role_name||''}" ${isEdit?'readonly style="opacity:.6"':''}></div>
          <div class="form-group"><label class="form-label">Description</label>
            <input class="form-input" id="r_desc" value="${role?.description||''}"></div>
          <div id="rError" style="color:var(--red);font-size:12px;min-height:18px"></div>
          <div class="modal-footer">
            <button class="btn btn-outline" onclick="document.getElementById('roleModal').remove()">Cancel</button>
            <button class="btn btn-primary" onclick="Admin.saveRole()">Save Role</button>
          </div>
        </div>
      </div>`);
  },

  async saveRole() {
    const g     = id => document.getElementById(id)?.value?.trim() || '';
    const errEl = document.getElementById('rError');
    if (!g('r_name')) { errEl.textContent = 'Role name required'; return; }
    try {
      await App.api('POST', '/admin/roles', { role_name: g('r_name'), description: g('r_desc'), status: 'Active' });
      document.getElementById('roleModal').remove();
      Admin.renderRoles(document.getElementById('pageContent'));
    } catch(e) { errEl.textContent = e.message; }
  },

  // ── AUDIT LOG ─────────────────────────────────────────────────────────────
  async renderAuditLog(container) {
    container.innerHTML = `
      <div class="page-header"><div class="page-title">Audit Log</div><div class="page-desc">All critical system changes</div></div>
      <div class="filter-bar">
        <span class="filter-label">Filter</span>
        <input class="form-input" id="alActor" placeholder="Actor" style="width:130px">
        <select class="form-select" id="alEntity" style="width:140px">
          <option value="">All Entities</option>
          ${['users','charger_master','cmc_payments','projects','project_milestones','tickets'].map(e=>`<option>${e}</option>`).join('')}
        </select>
        <button class="btn btn-primary btn-sm" onclick="Admin.loadAuditLog()">Search</button>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">Recent Changes</div></div>
        <table class="data-table" id="auditTable">
          <thead><tr>
            <th>Time</th><th>Actor</th><th>Action</th><th>Entity</th><th>Record ID</th><th>Details</th>
          </tr></thead>
          <tbody><tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    Admin.loadAuditLog();
  },

  async loadAuditLog() {
    const actor  = document.getElementById('alActor')?.value || '';
    const entity = document.getElementById('alEntity')?.value || '';
    let url = '/admin/audit-logs?limit=100';
    if (actor)  url += `&actor=${encodeURIComponent(actor)}`;
    if (entity) url += `&entity=${encodeURIComponent(entity)}`;
    const rows = await App.api('GET', url);
    if (!rows) return;
    const tbody = rows.map(r => `
      <tr>
        <td style="font-size:10.5px;color:var(--text-3)">${(r.created_at||'').slice(0,16)}</td>
        <td>${r.actor || '—'}</td>
        <td><span class="badge badge-blue" style="font-size:9px">${r.action || '—'}</span></td>
        <td>${r.entity || '—'}</td>
        <td style="font-size:11px">${r.record_id || '—'}</td>
        <td style="font-size:10.5px;color:var(--text-3);max-width:200px;overflow:hidden;text-overflow:ellipsis">${r.new_value || r.old_value || '—'}</td>
      </tr>`).join('');
    document.querySelector('#auditTable tbody').innerHTML = tbody ||
      '<tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:20px">No records</td></tr>';
  },

  // ── BACKUP PAGE ────────────────────────────────────────────────────────────
  async renderBackup(container) {
    container.innerHTML = `
      <div class="page-header"><div class="page-title">Backup & Restore</div><div class="page-desc">Download or restore the database</div></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;max-width:800px">
        <div class="card card-body">
          <div class="card-title" style="margin-bottom:8px">📥 Download Backup</div>
          <p style="font-size:12px;color:var(--text-3);margin-bottom:14px">Download a ZIP containing the database and uploads folder.</p>
          <a class="btn btn-primary" href="/api/admin/backup" download>↓ Download Backup ZIP</a>
        </div>
        <div class="card card-body">
          <div class="card-title" style="margin-bottom:8px">📤 Restore from Backup</div>
          <p style="font-size:12px;color:var(--text-3);margin-bottom:14px">Upload a backup ZIP. Current DB is pre-backed-up before restore.</p>
          <div class="form-group"><input type="file" id="restoreFile" accept=".zip" class="form-input"></div>
          <button class="btn btn-danger" onclick="Admin.doRestore()">⚠ Restore</button>
          <div id="restoreResult" style="margin-top:12px;font-size:12px"></div>
        </div>
      </div>`;
  },

  async doRestore() {
    const file = document.getElementById('restoreFile')?.files[0];
    const resEl = document.getElementById('restoreResult');
    if (!file) { resEl.innerHTML = '<span style="color:var(--red)">Select a ZIP file first</span>'; return; }
    if (!confirm('This will overwrite the current database. A pre-backup will be created first. Continue?')) return;
    const fd = new FormData();
    fd.append('file', file);
    resEl.innerHTML = '<span style="color:var(--text-3)">Restoring…</span>';
    try {
      const r = await fetch('/api/admin/restore', { method: 'POST', body: fd });
      const d = await r.json();
      if (r.ok) resEl.innerHTML = `<span style="color:var(--green)">✓ ${d.message}</span>`;
      else resEl.innerHTML = `<span style="color:var(--red)">${d.error}</span>`;
    } catch(e) { resEl.innerHTML = `<span style="color:var(--red)">${e.message}</span>`; }
  },
};

window.Admin = Admin;

export default {
  'admin-users': { render: (c) => Admin.renderUsers(c)   },
  'admin-roles': { render: (c) => Admin.renderRoles(c)   },
  'admin-audit': { render: (c) => Admin.renderAuditLog(c) },
  'admin-backup':{ render: (c) => Admin.renderBackup(c)  },
};
```

- [ ] **Step 2: Add admin pages to MODULE_MAP in app.js**

Open `frontend/js/app.js` and add to MODULE_MAP:
```javascript
      'admin-users': '/js/admin.js',
      'admin-roles': '/js/admin.js',
      'admin-audit': '/js/admin.js',
      'admin-backup': '/js/admin.js',
```

Also update the NAV Users entry to navigate to `admin-users` (it already does in the existing NAV).

- [ ] **Step 3: Verify syntax**

```bash
node --check D:\Q-Service360\frontend\js\admin.js && echo "JS OK"
```

- [ ] **Step 4: Commit**

```bash
git add frontend/js/admin.js frontend/js/app.js
git commit -m "feat: admin frontend (users, roles, audit log, backup/restore)"
```

---

## Task 4: Email Notifications frontend

**Files:**
- Create: `frontend/js/email-notifications.js`

- [ ] **Step 1: Create frontend/js/email-notifications.js**

```javascript
'use strict';

const EmailSettings = {

  async renderSettings(container) {
    const [settings, events] = await Promise.all([
      App.api('GET', '/email/settings'),
      App.api('GET', '/email/events'),
    ]);
    const s = settings || {};

    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div>
          <div class="page-title">Email Notifications</div>
          <div class="page-desc">Configure email notifications for ticket events and alerts</div>
        </div>
        <span class="badge ${s.enabled ? 'badge-green' : 'badge-amber'}" style="font-size:11px;padding:5px 12px">
          ${s.enabled ? '● ENABLED' : '○ DISABLED'}
        </span>
      </div>

      <!-- Master toggle -->
      <div class="card card-body" style="margin-bottom:16px;display:flex;align-items:center;justify-content:space-between">
        <div>
          <div style="font-size:13px;font-weight:700;color:var(--text-1)">Enable Email Notifications</div>
          <div style="font-size:12px;color:var(--text-3)">Master switch to enable or disable all email notifications</div>
        </div>
        <label style="position:relative;width:44px;height:24px;cursor:pointer">
          <input type="checkbox" id="masterToggle" ${s.enabled?'checked':''} style="opacity:0;width:0;height:0"
                 onchange="EmailSettings.toggleMaster(this.checked)">
          <span id="masterTrack" style="position:absolute;inset:0;border-radius:12px;
            background:${s.enabled?'#2563eb':'#d1d5db'};transition:.2s">
            <span style="position:absolute;top:3px;left:${s.enabled?'23':'3'}px;width:18px;height:18px;
              border-radius:50%;background:#fff;transition:.2s;box-shadow:0 1px 3px rgba(0,0,0,.2)"></span>
          </span>
        </label>
      </div>

      <!-- Sender config -->
      <div class="card card-body" style="margin-bottom:16px">
        <div style="font-size:13px;font-weight:700;color:var(--text-1);margin-bottom:4px">Sender Configuration</div>
        <div style="font-size:12px;color:var(--text-3);margin-bottom:14px">SMTP server and sender details</div>
        <div class="form-grid-2">
          <div class="form-group"><label class="form-label">SMTP Server</label>
            <input class="form-input" id="es_smtp" value="${s.smtp_server||'smtp.gmail.com'}"></div>
          <div class="form-group"><label class="form-label">SMTP Port</label>
            <input class="form-input" type="number" id="es_port" value="${s.smtp_port||587}"></div>
          <div class="form-group"><label class="form-label">From Email</label>
            <input class="form-input" id="es_from" value="${s.sender_email||''}"></div>
          <div class="form-group"><label class="form-label">From Name</label>
            <input class="form-input" id="es_name" value="${s.sender_name||'Q-Service360'}"></div>
          <div class="form-group"><label class="form-label">App Password</label>
            <input class="form-input" type="password" id="es_pass" value="${s.app_password||''}" placeholder="Gmail app password or SMTP password"></div>
          <div class="form-group"><label class="form-label">Reply-To Email</label>
            <input class="form-input" id="es_reply" value="${s.reply_to||''}"></div>
        </div>
      </div>

      <!-- Per-event toggles -->
      <div class="card" style="margin-bottom:16px">
        <div class="card-header"><div class="card-title">Per-Event Notifications</div></div>
        <table class="data-table" id="eventsTable">
          <thead><tr><th>Event</th><th>Module</th><th>Enabled</th></tr></thead>
          <tbody>
            ${(events||[]).map(ev => `
              <tr>
                <td>
                  <div style="font-weight:600;font-size:12px">${ev.event_label}</div>
                </td>
                <td><span class="badge badge-blue" style="font-size:9px">${ev.module}</span></td>
                <td>
                  <input type="checkbox" ${ev.enabled?'checked':''}
                         onchange="EmailSettings.toggleEvent('${ev.event_key}',this.checked)"
                         style="width:16px;height:16px;cursor:pointer;accent-color:var(--accent)">
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>

      <!-- Rate limiting -->
      <div class="card card-body" style="margin-bottom:16px">
        <div style="font-size:13px;font-weight:700;color:var(--text-1);margin-bottom:14px">Rate Limiting</div>
        <div class="form-grid-2">
          <div class="form-group"><label class="form-label">Max Emails Per Hour</label>
            <input class="form-input" type="number" id="es_maxhr" value="${s.max_per_hour||100}"></div>
          <div class="form-group"><label class="form-label">Max Emails Per Minute</label>
            <input class="form-input" type="number" id="es_maxmin" value="${s.max_per_minute||20}"></div>
        </div>
      </div>

      <!-- Test + Save -->
      <div class="card card-body" style="margin-bottom:16px">
        <div style="font-size:13px;font-weight:700;color:var(--text-1);margin-bottom:14px">Test Configuration</div>
        <div style="display:flex;gap:10px;align-items:flex-end">
          <div class="form-group" style="flex:1;margin:0">
            <label class="form-label">Test Email Address</label>
            <input class="form-input" id="es_testRecipient" placeholder="Enter test email address">
          </div>
          <button class="btn btn-outline" onclick="EmailSettings.sendTest()">Send Test</button>
        </div>
        <div id="testResult" style="margin-top:10px;font-size:12px;min-height:18px"></div>
      </div>

      <div style="display:flex;gap:10px;justify-content:flex-end">
        <button class="btn btn-outline" onclick="App.navigate('pp-dashboard')">Cancel</button>
        <button class="btn btn-primary" onclick="EmailSettings.saveSettings()">💾 Save Settings</button>
      </div>`;
  },

  async toggleMaster(enabled) {
    const track = document.getElementById('masterTrack');
    if (track) {
      track.style.background = enabled ? '#2563eb' : '#d1d5db';
      const thumb = track.querySelector('span');
      if (thumb) thumb.style.left = enabled ? '23px' : '3px';
    }
    try {
      await App.api('PUT', '/email/settings', { enabled: enabled ? 1 : 0 });
    } catch (e) { console.error(e); }
  },

  async toggleEvent(eventKey, enabled) {
    try {
      await App.api('PUT', `/email/events/${eventKey}`, { enabled: enabled ? 1 : 0 });
    } catch (e) { console.error(e); }
  },

  async saveSettings() {
    const g = id => document.getElementById(id)?.value?.trim() || '';
    const payload = {
      smtp_server:   g('es_smtp'),
      smtp_port:     Number(g('es_port')) || 587,
      sender_email:  g('es_from'),
      sender_name:   g('es_name'),
      reply_to:      g('es_reply'),
      max_per_hour:  Number(g('es_maxhr')) || 100,
      max_per_minute:Number(g('es_maxmin')) || 20,
      use_tls: 1,
    };
    const pass = g('es_pass');
    if (pass && pass !== '••••••••') payload.app_password = pass;
    try {
      await App.api('PUT', '/email/settings', payload);
      alert('Settings saved successfully');
    } catch(e) { alert('Save failed: ' + e.message); }
  },

  async sendTest() {
    const recipient = document.getElementById('es_testRecipient')?.value?.trim();
    const resEl     = document.getElementById('testResult');
    if (!recipient) { resEl.innerHTML = '<span style="color:var(--red)">Enter a recipient email</span>'; return; }
    resEl.innerHTML = '<span style="color:var(--text-3)">Sending…</span>';
    try {
      const r = await App.api('POST', '/email/test', { recipient });
      if (r.ok) resEl.innerHTML = `<span style="color:var(--green)">✓ Test email sent to ${recipient}</span>`;
      else resEl.innerHTML = `<span style="color:var(--red)">✕ ${r.error}</span>`;
    } catch(e) { resEl.innerHTML = `<span style="color:var(--red)">${e.message}</span>`; }
  },
};

window.EmailSettings = EmailSettings;

export default {
  'email-settings': { render: (c) => EmailSettings.renderSettings(c) },
};
```

- [ ] **Step 2: Verify syntax**

```bash
node --check D:\Q-Service360\frontend\js\email-notifications.js && echo "JS OK"
```

Expected: `JS OK`

- [ ] **Step 3: Full test suite**

```bash
cd backend && python -m pytest tests/ -v
```

Expected: 31 PASSED

- [ ] **Step 4: Commit**

```bash
git add frontend/js/email-notifications.js
git commit -m "feat: email notifications frontend (settings, master toggle, per-event, test send)"
```

---

## Phase 6 Complete — Verification Checklist

- [ ] 31 tests still pass
- [ ] Navigate to `#admin-users` — user list, Add User modal, deactivate button
- [ ] Add User modal has role dropdown, dept, designation fields
- [ ] Navigate to `#admin-roles` — role list, protected Admin shown with badge
- [ ] Navigate to `#admin-audit` — audit log table with actor/entity filters
- [ ] Navigate to `#admin-backup` — download link + restore upload
- [ ] Navigate to `#email-settings` — master toggle, sender config, per-event toggles, test email
