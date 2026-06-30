# Q-Service360 Phase 7: Monitoring + Upload Center + Executive Dashboard + Polish

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Monitoring/Alerts page, unified Upload Center, Executive Dashboard, add psutil server metrics, toast notifications, and final polish (empty states, error handling, sidebar nav updates).

**Architecture:** New `routes/monitoring.py` blueprint using `psutil` for server metrics. Frontend: `js/monitoring.js`, `js/upload-center.js`, `js/pages/dashboard.js`. Toast notifications added to `components.css` + `app.js`. Sidebar updated to add admin sub-pages.

**Tech Stack:** Flask, psutil (add to requirements.txt), SQLite, vanilla JS, existing CSS.

**Prerequisite:** Phases 1–6 complete. 31 tests passing.

---

## File Map

| File | Change |
|---|---|
| `backend/requirements.txt` | Add `psutil` |
| `backend/routes/monitoring.py` | New: server metrics, alert endpoints |
| `backend/app.py` | Register monitoring blueprint |
| `frontend/js/monitoring.js` | New: Monitoring overview + Alerts page |
| `frontend/js/upload-center.js` | New: Unified Upload Center |
| `frontend/js/pages/dashboard.js` | New: Executive Dashboard |
| `frontend/css/components.css` | Add toast notification CSS |
| `frontend/js/app.js` | Add toast() helper, update NAV sidebar, update MODULE_MAP |

---

## Task 1: Monitoring API + psutil

**Files:**
- Modify: `backend/requirements.txt`
- Create: `backend/routes/monitoring.py`
- Modify: `backend/app.py`

- [ ] **Step 1: Add psutil to requirements.txt**

Open `backend/requirements.txt`. Add:
```
psutil==5.9.8
```

Install it:
```bash
pip install psutil==5.9.8
```

- [ ] **Step 2: Create backend/routes/monitoring.py**

```python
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
            'cpu_percent':     round(cpu, 1),
            'mem_percent':     round(mem.percent, 1),
            'mem_used_gb':     round(mem.used / 1e9, 2),
            'mem_total_gb':    round(mem.total / 1e9, 2),
            'disk_percent':    round(disk.percent, 1),
            'disk_used_gb':    round(disk.used / 1e9, 2),
            'disk_total_gb':   round(disk.total / 1e9, 2),
        }
    except Exception:
        return {'cpu_percent': 0, 'mem_percent': 0, 'mem_used_gb': 0,
                'mem_total_gb': 0, 'disk_percent': 0, 'disk_used_gb': 0, 'disk_total_gb': 0}


@bp.get('/overview')
@require_login
def overview():
    metrics = _server_metrics()
    charger_total  = query('SELECT COUNT(*) AS n FROM charger_master')[0]['n']
    charger_online = query("SELECT COUNT(*) AS n FROM charger_master WHERE noc_activated='Yes'")[0]['n']
    open_tickets   = query("SELECT COUNT(*) AS n FROM tickets WHERE status='Open'")[0]['n']
    critical_tix   = query("SELECT COUNT(*) AS n FROM tickets WHERE status='Open' AND priority='High'")[0]['n']
    return jsonify({
        **metrics,
        'charger_total':  charger_total,
        'charger_online': charger_online,
        'open_tickets':   open_tickets,
        'critical_tickets': critical_tix,
    })


@bp.get('/alerts')
@require_login
def alerts():
    status = request.args.get('status')
    where, params = ['1=1'], []
    if status:
        where.append('status=?'); params.append(status)
    rows = query(
        f'SELECT * FROM tickets WHERE {" AND ".join(where)} ORDER BY created_at DESC LIMIT 200',
        params
    )
    return jsonify(rows)


@bp.get('/chargers')
@require_login
def charger_health():
    rows = query("""
        SELECT c.ocpp_id, c.customer_name, c.city, c.state,
               c.cmc_status, c.noc_activated, c.warranty_status,
               (SELECT COUNT(*) FROM tickets t WHERE t.ocpp_id=c.ocpp_id AND t.status='Open') AS open_tickets
        FROM charger_master c
        ORDER BY c.customer_name
        LIMIT 200
    """)
    return jsonify(rows)
```

- [ ] **Step 3: Register in app.py**

After admin blueprint:
```python
    from routes.monitoring import bp as monitoring_bp
    app.register_blueprint(monitoring_bp)
```

- [ ] **Step 4: Verify**

```bash
cd backend && python -c "
from app import create_app
app = create_app()
app.config['TESTING'] = True
with app.test_client() as c:
    c.post('/api/auth/seed-admin')
    c.post('/api/auth/login', json={'username':'admin','password':'Admin@1234'})
    r = c.get('/api/monitoring/overview')
    assert r.status_code == 200 and 'cpu_percent' in r.get_json()
    print('Monitoring overview OK:', r.get_json())
    r2 = c.get('/api/monitoring/alerts')
    assert r2.status_code == 200
    print('Monitoring alerts OK, count:', len(r2.get_json()))
"
```

- [ ] **Step 5: Run tests**

```bash
cd backend && python -m pytest tests/ -v
```

Expected: 31 PASSED

- [ ] **Step 6: Commit**

```bash
git add backend/requirements.txt backend/routes/monitoring.py backend/app.py
git commit -m "feat: monitoring API routes (server metrics via psutil, alerts, charger health)"
```

---

## Task 2: Monitoring frontend

**Files:**
- Create: `frontend/js/monitoring.js`

- [ ] **Step 1: Create frontend/js/monitoring.js**

```javascript
'use strict';

function metricBar(pct, color) {
  const p = Math.min(100, Math.max(0, Number(pct)||0));
  const c = p > 80 ? 'var(--red)' : p > 60 ? 'var(--amber)' : color || 'var(--green)';
  return `<div style="display:flex;align-items:center;gap:8px">
    <div style="flex:1;height:8px;background:var(--card-border);border-radius:4px;overflow:hidden">
      <div style="width:${p}%;height:100%;background:${c};border-radius:4px;transition:width .4s"></div>
    </div>
    <span style="font-size:11px;color:var(--text-3);min-width:36px;text-align:right">${p}%</span>
  </div>`;
}

const Monitoring = {

  async renderOverview(container) {
    container.innerHTML = `
      <div class="page-header"><div class="page-title">Monitoring Overview</div>
        <div class="page-desc">Server health and fleet status</div></div>
      <div class="kpi-grid" id="monKpi">
        ${Array(4).fill('<div class="kpi-card"><div class="kpi-label">…</div><div class="kpi-value kv-slate">—</div></div>').join('')}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px">
        <div class="card card-body">
          <div class="card-title" style="margin-bottom:12px">Server Resources</div>
          <div class="form-group"><div style="font-size:11px;color:var(--text-3);margin-bottom:4px">CPU</div><div id="cpuBar">—</div></div>
          <div class="form-group"><div style="font-size:11px;color:var(--text-3);margin-bottom:4px">Memory</div><div id="memBar">—</div></div>
          <div class="form-group" style="margin:0"><div style="font-size:11px;color:var(--text-3);margin-bottom:4px">Disk</div><div id="diskBar">—</div></div>
        </div>
        <div class="card card-body">
          <div class="card-title" style="margin-bottom:12px">Fleet Summary</div>
          <div id="fleetSummary" style="display:grid;grid-template-columns:1fr 1fr;gap:8px"></div>
        </div>
      </div>`;
    const data = await App.api('GET', '/monitoring/overview');
    if (!data) return;
    document.getElementById('monKpi').innerHTML = `
      <div class="kpi-card"><div class="kpi-label">CPU Usage</div><div class="kpi-value ${data.cpu_percent>80?'kv-red':'kv-green'}">${data.cpu_percent}%</div></div>
      <div class="kpi-card"><div class="kpi-label">Memory</div><div class="kpi-value ${data.mem_percent>80?'kv-red':'kv-amber'}">${data.mem_percent}%</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Chargers</div><div class="kpi-value kv-blue">${data.charger_total}</div></div>
      <div class="kpi-card"><div class="kpi-label">Open Tickets</div><div class="kpi-value ${data.open_tickets>0?'kv-red':'kv-green'}">${data.open_tickets}</div></div>`;
    document.getElementById('cpuBar').innerHTML  = metricBar(data.cpu_percent);
    document.getElementById('memBar').innerHTML  = metricBar(data.mem_percent) + `<span style="font-size:10px;color:var(--text-3)">${data.mem_used_gb}GB / ${data.mem_total_gb}GB</span>`;
    document.getElementById('diskBar').innerHTML = metricBar(data.disk_percent) + `<span style="font-size:10px;color:var(--text-3)">${data.disk_used_gb}GB / ${data.disk_total_gb}GB</span>`;
    document.getElementById('fleetSummary').innerHTML = `
      <div class="kpi-card"><div class="kpi-label">NOC Activated</div><div class="kpi-value kv-green">${data.charger_online}</div></div>
      <div class="kpi-card"><div class="kpi-label">Open Tickets</div><div class="kpi-value kv-red">${data.open_tickets}</div></div>
      <div class="kpi-card"><div class="kpi-label">Critical</div><div class="kpi-value kv-red">${data.critical_tickets}</div></div>`;
  },

  async renderAlerts(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div><div class="page-title">Alert Management</div><div class="page-desc">All system alerts and tickets</div></div>
        <div style="display:flex;gap:8px">
          ${['','Open','In Progress','Resolved'].map((s,i) =>
            `<button class="btn btn-sm ${i===0?'btn-primary':'btn-outline'}"
                     onclick="Monitoring.filterAlerts('${s}',this)">${s||'All'}</button>`
          ).join('')}
        </div>
      </div>
      <div class="card" style="overflow:visible">
        <div class="card-header"><div class="card-title">Alerts & Tickets</div><span id="alertCount" class="badge badge-red">—</span></div>
        <table class="data-table" id="alertTable">
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>Ticket No</th><th>Title</th><th>OCPP ID</th><th>Type</th>
            <th>Priority</th><th>Status</th><th>Created</th><th>Actions</th>
          </tr></thead>
          <tbody><tr><td colspan="9" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    Monitoring.loadAlerts('');
  },

  async loadAlerts(status) {
    const url = status ? `/monitoring/alerts?status=${encodeURIComponent(status)}` : '/monitoring/alerts';
    const rows = await App.api('GET', url);
    if (!rows) return;
    const cntEl = document.getElementById('alertCount');
    if (cntEl) cntEl.textContent = `${rows.length}`;
    const rsColor = { 'Open':'red','In Progress':'amber','Resolved':'green','Closed':'slate' };
    const tbody = rows.map(t => `
      <tr>
        <td class="row-status-cell"><div class="row-status-bar rs-${rsColor[t.status]||'slate'}"></div></td>
        <td style="font-size:11px"><strong>${t.ticket_no}</strong></td>
        <td style="font-size:12px">${t.title || '—'}</td>
        <td style="font-size:11px;color:var(--text-3)">${t.ocpp_id || '—'}</td>
        <td><span class="badge badge-blue" style="font-size:9px">${t.ticket_type||'General'}</span></td>
        <td><span class="pill ${t.priority==='High'?'pill-red':'pill-amber'} pill-sm"><span class="pill-dot"></span>${t.priority||'Medium'}</span></td>
        <td><span class="pill pill-${rsColor[t.status]||'slate'}"><span class="pill-dot"></span>${t.status}</span></td>
        <td style="font-size:10.5px;color:var(--text-3)">${(t.created_at||'').slice(0,16)}</td>
        <td>
          <div style="display:flex;gap:4px">
            ${t.status==='Open' ? `<button class="btn btn-outline btn-sm" onclick="Monitoring.ackTicket('${t.ticket_no}')">Ack</button>` : ''}
            ${['Open','In Progress'].includes(t.status) ? `<button class="btn btn-primary btn-sm" onclick="Monitoring.resolveTicket('${t.ticket_no}')">Resolve</button>` : ''}
          </div>
        </td>
      </tr>`).join('');
    const tbodyEl = document.querySelector('#alertTable tbody');
    if (tbodyEl) tbodyEl.innerHTML = tbody ||
      '<tr><td colspan="9" style="text-align:center;color:var(--text-3);padding:20px">No alerts found</td></tr>';
  },

  filterAlerts(status, btn) {
    document.querySelectorAll('.page-header .btn').forEach(b =>
      b.className = b===btn ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-outline'
    );
    Monitoring.loadAlerts(status);
  },

  async ackTicket(ticketNo) {
    await App.api('POST', `/tickets/${ticketNo}/status`, { status: 'In Progress', comment: 'Acknowledged' });
    Monitoring.loadAlerts('');
  },

  async resolveTicket(ticketNo) {
    await App.api('POST', `/tickets/${ticketNo}/status`, { status: 'Resolved', comment: 'Resolved' });
    Monitoring.loadAlerts('');
  },
};

window.Monitoring = Monitoring;

export default {
  'mon-overview': { render: (c) => Monitoring.renderOverview(c) },
  'mon-alerts':   { render: (c) => Monitoring.renderAlerts(c)   },
  'mon-chargers': { render: (c) => Monitoring.renderOverview(c) }, // reuse overview for now
  'mon-infra':    { render: (c) => Monitoring.renderOverview(c) },
  'mon-perf':     { render: (c) => Monitoring.renderOverview(c) },
  'mon-containers':{ render: (c) => Monitoring.renderAlerts(c)  },
};
```

- [ ] **Step 2: Verify syntax**

```bash
node --check D:\Q-Service360\frontend\js\monitoring.js && echo "JS OK"
```

- [ ] **Step 3: Commit**

```bash
git add frontend/js/monitoring.js
git commit -m "feat: monitoring frontend (overview with server metrics, alerts with Ack/Resolve)"
```

---

## Task 3: Upload Center + Executive Dashboard

**Files:**
- Create: `frontend/js/upload-center.js`
- Create: `frontend/js/pages/dashboard.js`

- [ ] **Step 1: Create frontend/js/upload-center.js**

```javascript
'use strict';

const UploadCenter = {
  async render(container) {
    container.innerHTML = `
      <div class="page-header"><div class="page-title">Upload Center</div>
        <div class="page-desc">Bulk data uploads for all modules</div></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;max-width:900px">

        <!-- CMC Upload -->
        <div class="card card-body">
          <div class="card-title" style="margin-bottom:6px">⚡ CMC Combined Upload</div>
          <p style="font-size:12px;color:var(--text-3);margin-bottom:12px">Upload charger master + payment data in one CSV file.</p>
          <div class="form-group"><label class="form-label">CSV File</label>
            <input type="file" id="cmcUploadFile" accept=".csv" class="form-input"></div>
          <div style="display:flex;gap:8px">
            <button class="btn btn-primary btn-sm" onclick="UploadCenter.uploadCMC()">↑ Upload</button>
            <a class="btn btn-outline btn-sm" href="/api/cmc/csv-template" download="cmc_template.csv">↓ Template</a>
          </div>
          <div id="cmcUploadResult" style="margin-top:10px;font-size:12px"></div>
        </div>

        <!-- Backup Restore -->
        <div class="card card-body">
          <div class="card-title" style="margin-bottom:6px">💾 Backup & Restore</div>
          <p style="font-size:12px;color:var(--text-3);margin-bottom:12px">Download database backup or restore from a ZIP.</p>
          <div style="display:flex;gap:8px;margin-bottom:10px">
            <a class="btn btn-primary btn-sm" href="/api/admin/backup" download>↓ Download Backup</a>
          </div>
          <div class="form-group"><label class="form-label">Restore from ZIP</label>
            <input type="file" id="restoreUploadFile" accept=".zip" class="form-input"></div>
          <button class="btn btn-danger btn-sm" onclick="UploadCenter.doRestore()">⚠ Restore DB</button>
          <div id="restoreResult" style="margin-top:10px;font-size:12px"></div>
        </div>

      </div>

      <!-- Upload History -->
      <div class="card" style="margin-top:16px;max-width:900px">
        <div class="card-header"><div class="card-title">CMC Upload History</div></div>
        <table class="data-table" id="uploadHistTable">
          <thead><tr><th>File</th><th>Uploaded By</th><th>Total</th><th>Success</th><th>Failed</th><th>Date</th></tr></thead>
          <tbody><tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:16px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    UploadCenter.loadHistory();
  },

  async uploadCMC() {
    const file  = document.getElementById('cmcUploadFile')?.files[0];
    const resEl = document.getElementById('cmcUploadResult');
    if (!file) { resEl.innerHTML = '<span style="color:var(--red)">Select a CSV file first</span>'; return; }
    const fd = new FormData(); fd.append('file', file);
    resEl.innerHTML = '<span style="color:var(--text-3)">Processing…</span>';
    try {
      const r    = await fetch('/api/cmc/combined-upload', { method:'POST', body:fd });
      const data = await r.json();
      if (r.ok) {
        resEl.innerHTML = `<span style="color:var(--green)">✓ ${data.success} rows processed, ${data.failed} failed</span>`;
        UploadCenter.loadHistory();
        if (window.App) App.api('POST', '/cmc/check-auto-tickets').catch(()=>{});
      } else resEl.innerHTML = `<span style="color:var(--red)">${data.error}</span>`;
    } catch(e) { resEl.innerHTML = `<span style="color:var(--red)">${e.message}</span>`; }
  },

  async loadHistory() {
    const rows = await App.api('GET', '/cmc/upload-logs');
    if (!rows) return;
    const tbody = rows.map(r => `
      <tr><td>${r.file_name}</td><td>${r.uploaded_by}</td><td>${r.total_rows}</td>
          <td>${r.success_rows}</td>
          <td>${r.failed_rows>0?`<span style="color:var(--red)">${r.failed_rows}</span>`:'0'}</td>
          <td style="font-size:11px;color:var(--text-3)">${r.uploaded_at}</td></tr>`).join('');
    const tbodyEl = document.querySelector('#uploadHistTable tbody');
    if (tbodyEl) tbodyEl.innerHTML = tbody || '<tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:16px">No uploads yet</td></tr>';
  },

  async doRestore() {
    const file  = document.getElementById('restoreUploadFile')?.files[0];
    const resEl = document.getElementById('restoreResult');
    if (!file) { resEl.innerHTML = '<span style="color:var(--red)">Select a ZIP file first</span>'; return; }
    if (!confirm('This will overwrite the current database. Continue?')) return;
    const fd = new FormData(); fd.append('file', file);
    resEl.innerHTML = '<span style="color:var(--text-3)">Restoring…</span>';
    try {
      const r = await fetch('/api/admin/restore', { method:'POST', body:fd });
      const d = await r.json();
      if (r.ok) resEl.innerHTML = `<span style="color:var(--green)">✓ ${d.message}</span>`;
      else resEl.innerHTML = `<span style="color:var(--red)">${d.error}</span>`;
    } catch(e) { resEl.innerHTML = `<span style="color:var(--red)">${e.message}</span>`; }
  },
};

window.UploadCenter = UploadCenter;
export default { 'upload-center': { render: (c) => UploadCenter.render(c) } };
```

- [ ] **Step 2: Create frontend/js/pages/dashboard.js**

```javascript
'use strict';

const Dashboard = {
  async render(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">Executive Dashboard</div>
        <div class="page-desc">Q-Service360 platform overview</div>
      </div>
      <div class="kpi-grid" id="execKpi">
        ${Array(6).fill('<div class="kpi-card"><div class="kpi-label">…</div><div class="kpi-value kv-slate">—</div></div>').join('')}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
        <div class="card">
          <div class="card-header"><div class="card-title">CMC Status</div></div>
          <div id="cmcSummary" class="card-body" style="display:grid;grid-template-columns:1fr 1fr;gap:12px"></div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-title">Project Portfolio</div></div>
          <div id="ppSummary" class="card-body" style="display:grid;grid-template-columns:1fr 1fr;gap:12px"></div>
        </div>
      </div>`;

    const [cmc, pp, mon] = await Promise.all([
      App.api('GET', '/cmc/dashboard'),
      App.api('GET', '/projects/dashboard'),
      App.api('GET', '/monitoring/overview'),
    ]);

    if (cmc && pp && mon) {
      document.getElementById('execKpi').innerHTML = `
        <div class="kpi-card"><div class="kpi-label">Total Chargers</div><div class="kpi-value kv-blue">${cmc.total_chargers}</div></div>
        <div class="kpi-card"><div class="kpi-label">Active CMC</div><div class="kpi-value kv-green">${cmc.active_cmc}</div></div>
        <div class="kpi-card"><div class="kpi-label">Pending ₹</div><div class="kpi-value kv-red">₹${Number(cmc.pending_collection||0).toLocaleString('en-IN')}</div></div>
        <div class="kpi-card"><div class="kpi-label">Active Projects</div><div class="kpi-value kv-blue">${pp.active_projects}</div></div>
        <div class="kpi-card"><div class="kpi-label">Open Tickets</div><div class="kpi-value kv-red">${cmc.open_tickets}</div></div>
        <div class="kpi-card"><div class="kpi-label">CPU Usage</div><div class="kpi-value ${mon.cpu_percent>80?'kv-red':'kv-green'}">${mon.cpu_percent}%</div></div>`;
    }
    if (cmc) {
      document.getElementById('cmcSummary').innerHTML = `
        <div class="kpi-card"><div class="kpi-label">Renewal Due</div><div class="kpi-value kv-amber">${cmc.renewal_due}</div></div>
        <div class="kpi-card"><div class="kpi-label">Not Active</div><div class="kpi-value kv-red">${cmc.not_active_cmc}</div></div>`;
    }
    if (pp) {
      document.getElementById('ppSummary').innerHTML = `
        <div class="kpi-card"><div class="kpi-label">Delayed</div><div class="kpi-value kv-red">${pp.delayed_projects}</div></div>
        <div class="kpi-card"><div class="kpi-label">Milestones Due</div><div class="kpi-value kv-amber">${pp.milestones_due_soon}</div></div>`;
    }
  },
};

window.Dashboard = Dashboard;
export default { 'dashboard': { render: (c) => Dashboard.render(c) } };
```

- [ ] **Step 3: Verify syntax**

```bash
node --check D:\Q-Service360\frontend\js\upload-center.js && echo "upload-center OK"
node --check D:\Q-Service360\frontend\js\pages\dashboard.js && echo "dashboard OK"
```

- [ ] **Step 4: Commit**

```bash
git add frontend/js/upload-center.js frontend/js/pages/dashboard.js
git commit -m "feat: Upload Center and Executive Dashboard pages"
```

---

## Task 4: Toast notifications + MODULE_MAP updates + sidebar polish

**Files:**
- Modify: `frontend/css/components.css`
- Modify: `frontend/js/app.js`

- [ ] **Step 1: Append toast CSS to components.css**

Append at the end of `frontend/css/components.css`:

```css
/* ── TOAST NOTIFICATIONS ── */
#toastContainer {
  position: fixed; bottom: 24px; right: 24px;
  display: flex; flex-direction: column; gap: 8px;
  z-index: 9999; pointer-events: none;
}
.toast {
  padding: 12px 18px; border-radius: 8px; font-size: 13px; font-weight: 600;
  min-width: 220px; max-width: 360px; pointer-events: all;
  box-shadow: 0 8px 24px rgba(0,0,0,.18);
  animation: toastIn .2s ease;
}
.toast-success { background: var(--pill-green-bg); color: var(--pill-green-text); border: 1px solid var(--green); }
.toast-error   { background: var(--pill-red-bg);   color: var(--pill-red-text);   border: 1px solid var(--red);   }
.toast-info    { background: var(--pill-blue-bg);  color: var(--pill-blue-text);  border: 1px solid var(--blue);  }
@keyframes toastIn { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
```

- [ ] **Step 2: Add toast() helper and MODULE_MAP updates to app.js**

Open `frontend/js/app.js`.

**2a — Add toast() function** inside the App IIFE, before the `return` statement:

```javascript
  function toast(message, type = 'success') {
    let container = document.getElementById('toastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toastContainer';
      document.body.appendChild(container);
    }
    const t = document.createElement('div');
    t.className = `toast toast-${type}`;
    t.textContent = message;
    container.appendChild(t);
    setTimeout(() => t.remove(), 4000);
  }
```

Also add `toast` to the return object:
```javascript
  return { init, navigate, toggleTheme, toggleSidebar, showUserMenu, _toggleGroup, api, toast };
```

**2b — Add missing pages to MODULE_MAP** — ensure these entries exist:

```javascript
      'upload-center':  '/js/upload-center.js',
      'mon-overview':   '/js/monitoring.js',
      'mon-alerts':     '/js/monitoring.js',
      'mon-infra':      '/js/monitoring.js',
      'mon-perf':       '/js/monitoring.js',
      'mon-chargers':   '/js/monitoring.js',
      'mon-containers': '/js/monitoring.js',
      'admin-users':    '/js/admin.js',
      'admin-roles':    '/js/admin.js',
      'admin-audit':    '/js/admin.js',
      'admin-backup':   '/js/admin.js',
      'email-settings': '/js/email-notifications.js',
      'rule-files':     '/js/admin.js',
```

**2c — Update NAV** — find the `{ id: 'users', label: 'Users', icon: '👥', page: 'admin-users' }` entry and replace the bottom nav items to be sub-menus:

Find this section:
```javascript
    { id: 'users', label: 'Users',               icon: '👥', page: 'admin-users' },
    { id: 'rules', label: 'Rule Files',           icon: '📄', page: 'rule-files' },
    { id: 'email', label: 'Email Notifications',  icon: '✉️', page: 'email-settings' },
```

Replace with:
```javascript
    { id: 'admin', label: 'Admin', icon: '⚙️', children: [
        { id: 'admin-users',  label: 'Users',         page: 'admin-users'  },
        { id: 'admin-roles',  label: 'Roles',         page: 'admin-roles'  },
        { id: 'admin-audit',  label: 'Audit Log',     page: 'admin-audit'  },
        { id: 'admin-backup', label: 'Backup/Restore',page: 'admin-backup' },
    ]},
    { id: 'upload', label: 'Upload Center',       icon: '📤', page: 'upload-center' },
    { id: 'email',  label: 'Email Notifications', icon: '✉️', page: 'email-settings' },
```

- [ ] **Step 3: Verify syntax**

```bash
node --check D:\Q-Service360\frontend\js\app.js && echo "app.js OK"
```

- [ ] **Step 4: Full test suite**

```bash
cd backend && python -m pytest tests/ -v
```

Expected: 31 PASSED

- [ ] **Step 5: Commit**

```bash
git add frontend/css/components.css frontend/js/app.js
git commit -m "feat: toast notifications, full MODULE_MAP, Admin submenu in sidebar"
```

---

## Phase 7 Complete — Final Verification

- [ ] All 31 tests pass: `cd backend && python -m pytest tests/ -v`
- [ ] Navigate to `#dashboard` → Executive KPI cards from CMC + Projects + Server
- [ ] Navigate to `#mon-overview` → Server CPU/RAM/Disk bars + fleet stats
- [ ] Navigate to `#mon-alerts` → Alert table with Ack/Resolve buttons
- [ ] Navigate to `#upload-center` → CMC upload + template download + backup/restore
- [ ] Navigate to `#admin-users` → User list + Add/Edit User modal
- [ ] Navigate to `#admin-roles` → Role list
- [ ] Navigate to `#admin-audit` → Audit log with filters
- [ ] Navigate to `#admin-backup` → Download + restore
- [ ] Navigate to `#email-settings` → Full email config page
- [ ] Toast appears for 4 seconds then auto-dismisses
- [ ] Sidebar has Admin sub-menu (Users/Roles/Audit/Backup) instead of single Users link
