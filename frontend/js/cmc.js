'use strict';

// ── HELPERS ────────────────────────────────────────────────────────────────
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

function rsBar(status) {
  const map = {
    'Full Paid':'green', 'Active CMC':'green', 'Active':'green',
    'Renewal Due':'amber', 'Partial':'amber',
    'Overdue':'red', 'Not Active':'red',
    'Excluded':'slate' };
  const cls = map[status] || 'slate';
  return `<td class="row-status-cell"><div class="row-status-bar rs-${cls}"></div></td>`;
}

function fmt(n) {
  // Full Indian number format for tables (e.g. 1,23,456)
  return Math.round(Number(n) || 0).toLocaleString('en-IN');
}

function fmtShort(n) {
  // Abbreviated for KPI cards: 4.15 Cr, 12.4 L
  const v = Math.round(Number(n) || 0);
  if (v >= 1e7) return `${(v/1e7).toFixed(2)} Cr`;
  if (v >= 1e5) return `${(v/1e5).toFixed(1)} L`;
  return v.toLocaleString('en-IN');
}

function chargerPopup(c) {
  const pendingQ = (c.payments || []).reduce((s, p) => s + (Number(p.pending_amount) || 0), 0);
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
        <div class="popup-field"><label>Pending ₹</label><span>${pendingQ > 0 ? '₹' + fmt(pendingQ) : '₹0'}</span></div>
        <div class="popup-field"><label>Open Tickets</label><span>${openTix}</span></div>
        <div class="popup-field"><label>SPOC</label><span>${c.spoc_name || '—'}</span></div>
        <div class="popup-field"><label>Next PM</label><span>${c.next_pm_date || '—'}</span></div>
      </div>
      <div class="popup-actions">
        <div class="popup-action-btn" onclick="App.navigate('cmc-chargers')">View Details</div>
        <div class="popup-action-btn" onclick="alert('Tickets module — coming soon')">Create Ticket</div>
        <div class="popup-action-btn danger" onclick="App.navigate('cmc-payments')">Update Payment</div>
      </div>
    </div>`;
}

// ── CMC MODULE ─────────────────────────────────────────────────────────────
const CMC = {

  // ── INTERNAL: refresh KPI cards if on dashboard ─────────────────────
  async _refreshKpis() {
    const kpiEl = document.getElementById('cmcKpi');
    if (!kpiEl) return;
    const dash = await App.api('GET', '/cmc/dashboard');
    if (!dash) return;
    kpiEl.innerHTML = `
      <div class="kpi-card"><div class="kpi-label">Total Chargers</div><div class="kpi-value kv-blue">${dash.total_chargers}</div></div>
      <div class="kpi-card"><div class="kpi-label">Active CMC</div><div class="kpi-value kv-green">${dash.active_cmc}</div></div>
      <div class="kpi-card"><div class="kpi-label">Renewal Due</div><div class="kpi-value kv-amber">${dash.renewal_due}</div><div class="kpi-sub">Within 30 days</div></div>
      <div class="kpi-card"><div class="kpi-label">Pending ₹</div><div class="kpi-value kv-red">₹${fmtShort(dash.pending_collection)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Open Tickets</div><div class="kpi-value kv-slate">${dash.open_tickets}</div></div>`;
  },

  // ── INTERNAL: filter payment summary by status ─────────────────────
  _filterByStatus(status) {
    // Placeholder for future filtering implementation
    App.toast('Filter by ' + status, 'info');
  },

  // ── DASHBOARD ──────────────────────────────────────────────────────────
  async renderDashboard(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">CMC Dashboard</div>
        <div class="page-desc">Charger master, contracts and payment overview</div>
      </div>
      <div class="kpi-grid" id="cmcKpi">
        ${Array(5).fill('<div class="kpi-card"><div class="kpi-label">Loading…</div><div class="kpi-value kv-slate">—</div></div>').join('')}
      </div>
      <div class="kpi-grid" id="paymentSummary">
        ${Array(4).fill('<div class="kpi-card"><div class="kpi-label">Loading…</div><div class="kpi-value kv-slate">—</div></div>').join('')}
      </div>
      <div class="card" style="overflow:visible">
        <div class="card-header">
          <div class="card-title">Recent Payments</div>
        </div>
        <table class="data-table" id="cmcPayTable">
          <tbody><tr><td colspan="8" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;

    try {
      const [dash, pays, summary] = await Promise.all([
        App.api('GET', '/cmc/dashboard'),
        App.api('GET', '/cmc/payments'),
        App.api('GET', '/cmc/dashboard/summary'),
      ]);

      if (dash) {
        document.getElementById('cmcKpi').innerHTML = `
          <div class="kpi-card"><div class="kpi-label">Total Chargers</div><div class="kpi-value kv-blue">${dash.total_chargers}</div></div>
          <div class="kpi-card"><div class="kpi-label">Active CMC</div><div class="kpi-value kv-green">${dash.active_cmc}</div></div>
          <div class="kpi-card"><div class="kpi-label">Renewal Due</div><div class="kpi-value kv-amber">${dash.renewal_due}</div><div class="kpi-sub">Within 30 days</div></div>
          <div class="kpi-card"><div class="kpi-label">Pending ₹</div><div class="kpi-value kv-red">₹${fmtShort(dash.pending_collection)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Open Tickets</div><div class="kpi-value kv-slate">${dash.open_tickets}</div></div>`;
      }

      if (summary) {
        const card = (label, count, amount, cls) => `
          <div class="kpi-card">
            <div class="kpi-label">${label}</div>
            <div class="kpi-value ${cls}">${count}</div>
            <div style="font-size:11px;color:var(--text-3)">₹${fmtShort(amount || 0)}</div>
          </div>`;
        document.getElementById('paymentSummary').innerHTML =
          card('Fully Paid', summary.fully_paid?.count || 0, summary.fully_paid?.amount, 'kv-green') +
          card('Overdue',    summary.overdue?.count || 0,    summary.overdue?.amount,    'kv-red') +
          card('Pending',    summary.pending?.count || 0,    summary.pending?.amount,    'kv-amber') +
          card(`Need Followup (${summary.need_followup?.threshold_days || 30}d)`, summary.need_followup?.count || 0, summary.need_followup?.amount, 'kv-blue');
      }

      if (pays) {
        const kHeaders = `<thead><tr>
          <th style="width:4px;padding:0"></th>
          <th>Invoice No</th><th>OCPP ID</th><th>Amount Due</th>
          <th>Received</th><th>Pending</th><th>Status</th><th>Due Date</th>
        </tr></thead>`;
        const rows = pays.slice(0, 20).map(p => `
          <tr>
            ${rsBar(p.payment_status)}
            <td>${p.invoice_no}</td>
            <td>${p.ocpp_id || '—'}</td>
            <td>₹${fmt(p.invoice_amount)}</td>
            <td>₹${fmt(p.received_amount)}</td>
            <td>₹${fmt(p.pending_amount)}</td>
            <td>${pill(p.payment_status)}</td>
            <td>${p.due_date || '—'}</td>
          </tr>`).join('');
        document.getElementById('cmcPayTable').innerHTML = kHeaders +
          `<tbody>${rows || '<tr><td colspan="8" style="text-align:center;color:var(--text-3);padding:20px">No payments found</td></tr>'}</tbody>`;
      }
    } catch (err) {
      console.error('Dashboard error:', err);
      document.getElementById('cmcKpi').innerHTML = '<div style="color:var(--red);padding:20px">Error loading dashboard</div>';
    }
    // Silently trigger auto-ticket check on dashboard load
    App.api('POST', '/cmc/check-auto-tickets').catch(() => {});
  },

  // ── CHARGER MASTER ─────────────────────────────────────────────────────
  async renderChargers(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div>
          <div class="page-title">Charger Master</div>
          <div class="page-desc">All registered EV chargers — hover row for details</div>
        </div>
        <div style="display:flex;gap:8px">
          <button class="btn btn-outline btn-sm" onclick="CMC.syncExternal()">🔄 Sync from External</button>
          <button class="btn btn-primary btn-sm" onclick="CMC.showAddCharger()">+ Add Charger</button>
        </div>
      </div>
      <div class="filter-bar">
        <span class="filter-label">Filter</span>
        <input class="form-input" id="fCustomer" placeholder="Customer" style="width:140px">
        <input class="form-input" id="fCity"     placeholder="City"     style="width:100px">
        <select class="form-select" id="fCmcStatus" style="width:150px">
          <option value="">All CMC Status</option>
          <option>Active</option><option>Not Active</option>
          <option>Renewal Due</option><option>Expired</option>
        </select>
        <button class="btn btn-primary btn-sm" onclick="CMC.loadChargers()">Apply</button>
        <button class="btn btn-outline btn-sm" onclick="CMC.clearChargerFilters()">Clear</button>
      </div>
      <div class="card" style="overflow:visible">
        <div class="card-header">
          <div class="card-title">Charger List</div>
          <span id="chargerCount" class="badge badge-blue">—</span>
        </div>
        <table class="data-table" id="chargerTable">
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>OCPP ID</th><th>Serial No</th><th>Customer</th>
            <th>City</th><th>State</th><th>Capacity (kW)</th>
            <th>CMC Status</th><th>Warranty</th><th>NOC</th><th>Excluded from CMC</th>
          </tr></thead>
          <tbody><tr><td colspan="12" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
        <div id="chargerPager"></div>
      </div>`;
    CMC.loadChargers();
  },

  async loadChargers(page = 1) {
    CMC._chargerPage = page;
    try {
      const params = new URLSearchParams();
      const c = document.getElementById('fCustomer')?.value;
      const ci = document.getElementById('fCity')?.value;
      const s  = document.getElementById('fCmcStatus')?.value;
      if (c)  params.set('customer', c);
      if (ci) params.set('city', ci);
      if (s)  params.set('cmc_status', s);
      params.set('page', page);
      params.set('page_size', 50);

      const resp = await App.api('GET', `/cmc/chargers?${params}`);
      if (!resp) return;
      const rows = resp.data || [];

      const countEl = document.getElementById('chargerCount');
      if (countEl) countEl.textContent = `${resp.total ?? rows.length} chargers`;

      const tbody = rows.map(ch => `
        <tr style="position:relative">
          ${rsBar(ch.cmc_status)}
          <td><strong>${ch.ocpp_id}</strong></td>
          <td>${ch.charger_serial_no || '—'}</td>
          <td>${ch.customer_name || '—'}</td>
          <td>${ch.city || '—'}</td>
          <td>${ch.state || '—'}</td>
          <td>${ch.capacity_kw || '—'}</td>
          <td>${pill(ch.cmc_status)}</td>
          <td>${pill(ch.warranty_status)}</td>
          <td>${ch.noc_activated || '—'}</td>
          <td><label style="display:flex;align-items:center;gap:6px;cursor:pointer">
            <input type="checkbox" ${ch.excluded_from_cmc ? 'checked' : ''}
                   onchange="CMC.toggleChargerExclusion('${ch.ocpp_id}', this.checked)">
            <span style="font-size:12px">${ch.excluded_from_cmc ? 'Excluded' : 'Active'}</span>
          </label></td>
          ${chargerPopup(ch)}
        </tr>`).join('');

      const tbodyEl = document.querySelector('#chargerTable tbody');
      if (tbodyEl) tbodyEl.innerHTML = tbody ||
        '<tr><td colspan="12" style="text-align:center;color:var(--text-3);padding:20px">No chargers found</td></tr>';

      CMC._renderPager('chargerPager', resp, (p) => CMC.loadChargers(p));
    } catch (err) {
      console.error('Load chargers error:', err);
    }
  },

  _renderPager(elId, resp, cb) {
    const el = document.getElementById(elId);
    if (!el) return;
    const page = resp.page || 1, pages = resp.pages || 1;
    if (pages <= 1) { el.innerHTML = ''; return; }
    CMC._pagerCb = CMC._pagerCb || {};
    CMC._pagerCb[elId] = cb;
    const prevDis = page <= 1 ? 'disabled' : '';
    const nextDis = page >= pages ? 'disabled' : '';
    el.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;justify-content:flex-end;padding:10px 4px;font-size:12px;color:var(--text-3)">
        <span>Page ${page} of ${pages} · ${resp.total} total</span>
        <button class="btn btn-outline btn-sm" ${prevDis} onclick="CMC._pagerCb['${elId}'](${page - 1})">‹ Prev</button>
        <button class="btn btn-outline btn-sm" ${nextDis} onclick="CMC._pagerCb['${elId}'](${page + 1})">Next ›</button>
      </div>`;
  },

  clearChargerFilters() {
    ['fCustomer','fCity','fCmcStatus'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    CMC.loadChargers();
  },

  async toggleExclude(ocppId, isExcluded) {
    try {
      if (isExcluded) {
        if (!confirm(`Include ${ocppId} back into CMC?`)) return;
        await App.api('PUT', `/cmc/chargers/${ocppId}/exclude`, { excluded: false });
      } else {
        const reason = prompt(`Reason for excluding ${ocppId} from CMC?`);
        if (reason === null) return;
        await App.api('PUT', `/cmc/chargers/${ocppId}/exclude`, { excluded: true, reason });
      }
      App.toast('Charger exclusion updated', 'success');
      CMC.loadChargers(CMC._chargerPage || 1);
    } catch (e) { alert(e.message); }
  },

  // ── CHARGER EXCLUSION TOGGLE (TASK 20) ──────────────────────────────────
  async toggleChargerExclusion(ocppId, excluded) {
    try {
      if (excluded) {
        const reason = prompt(`Reason for excluding ${ocppId} from CMC?`);
        if (reason === null) {
          // Revert checkbox if user cancels
          const rows = document.querySelectorAll('#chargerTable tbody tr');
          rows.forEach(row => {
            if (row.textContent.includes(ocppId)) {
              const checkbox = row.querySelector('input[type="checkbox"]');
              if (checkbox) checkbox.checked = false;
            }
          });
          return;
        }
        await App.api('PUT', `/cmc/chargers/${ocppId}/exclude`, { excluded: true, reason });
      } else {
        await App.api('PUT', `/cmc/chargers/${ocppId}/exclude`, { excluded: false });
      }
      App.toast('Charger exclusion status updated', 'success');
      CMC.loadChargers(CMC._chargerPage || 1);
    } catch (e) {
      App.toast('Error: ' + e.message, 'error');
      CMC.loadChargers(CMC._chargerPage || 1);
    }
  },

  // ── PAYMENTS ───────────────────────────────────────────────────────────
  async renderPayments(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div>
          <div class="page-title">CMC Payments</div>
          <div class="page-desc">Invoice and payment tracking</div>
        </div>
        <button class="btn btn-primary btn-sm" onclick="CMC.showAddPayment()">+ Add Payment</button>
      </div>
      <div id="paySummary" style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:14px"></div>
      <div class="filter-bar">
        <span class="filter-label">Status</span>
        ${['','Pending','Partial','Overdue','Full Paid'].map((s, i) =>
          `<button class="btn filter-btn ${i===0?'filter-btn-active':'filter-btn-ghost'}"
                   data-status="${s}"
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
            <th>Actions</th>
          </tr></thead>
          <tbody><tr><td colspan="11" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
        <div id="payPager"></div>
      </div>`;
    CMC.loadPayments('');
    CMC.loadPaymentSummary();
  },

  async loadPaymentSummary() {
    try {
      const s = await App.api('GET', '/cmc/dashboard/summary');
      if (!s) return;
      const el = document.getElementById('paySummary');
      if (!el) return;
      const card = (label, count, amount, cls) => `
        <div class="kpi-card">
          <div class="kpi-label">${label}</div>
          <div class="kpi-value ${cls}">${count}</div>
          <div style="font-size:11px;color:var(--text-3)">₹${fmtShort(amount || 0)}</div>
        </div>`;
      el.innerHTML =
        card('Fully Paid', s.fully_paid?.count || 0, s.fully_paid?.amount, 'kv-green') +
        card('Overdue',    s.overdue?.count || 0,    s.overdue?.amount,    'kv-red') +
        card('Pending',    s.pending?.count || 0,    s.pending?.amount,    'kv-amber') +
        card(`Need Followup (${s.need_followup?.threshold_days || 30}d)`, s.need_followup?.count || 0, s.need_followup?.amount, 'kv-blue');
    } catch (e) { /* best-effort summary */ }
  },

  async loadPayments(status, page = 1) {
    CMC._payStatus = status || '';
    CMC._payPage = page;
    try {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      params.set('page', page);
      params.set('page_size', 50);
      const resp = await App.api('GET', `/cmc/payments?${params}`);
      if (!resp) return;
      const rows = resp.data || [];

      const countEl = document.getElementById('payCount');
      if (countEl) countEl.textContent = `${resp.total ?? rows.length} records`;

      // Cache payments by invoice_no and id — avoids JSON-in-HTML-attr quoting bugs
      if (!CMC._payCache) CMC._payCache = {};
      rows.forEach(p => { CMC._payCache[p.invoice_no] = p; });
      const tbody = rows.map(p => `
        <tr>
          ${rsBar(p.payment_status)}
          <td>${p.invoice_no}</td>
          <td>${p.ocpp_id || '—'}</td>
          <td>${p.invoice_date || '—'}</td>
          <td>${p.due_date || '—'}</td>
          <td>₹${fmt(p.invoice_amount)}</td>
          <td>₹${fmt(p.received_amount)}</td>
          <td>₹${fmt(p.pending_amount)}</td>
          <td>${pill(p.payment_status)}</td>
          <td>${p.payment_reference || '—'}</td>
          <td><button class="btn btn-outline btn-sm" onclick="CMC.openPaymentEditModal(${p.id}, '${p.invoice_no}')">✎ Edit</button></td>
        </tr>`).join('');

      const tbodyEl = document.querySelector('#payTable tbody');
      if (tbodyEl) tbodyEl.innerHTML = tbody ||
        '<tr><td colspan="11" style="text-align:center;color:var(--text-3);padding:20px">No records</td></tr>';

      CMC._renderPager('payPager', resp, (p) => CMC.loadPayments(CMC._payStatus, p));
    } catch (err) {
      console.error('Load payments error:', err);
    }
  },

  filterPayments(status, btn) {
    document.querySelectorAll('.filter-bar .filter-btn').forEach(b => {
      b.className = b === btn
        ? 'btn filter-btn filter-btn-active'
        : 'btn filter-btn filter-btn-ghost';
    });
    CMC.loadPayments(status);
  },

  // ── UPLOAD ─────────────────────────────────────────────────────────────
  async renderUpload(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">CMC Combined Upload</div>
        <div class="page-desc">Upload one CSV with charger master + payment fields together</div>
      </div>
      <div class="card card-body" style="max-width:640px;margin-bottom:16px">
        <div class="form-group">
          <label class="form-label">Select CSV File</label>
          <input type="file" id="csvFile" accept=".csv" class="form-input">
        </div>
        <div style="font-size:11.5px;color:var(--text-3);margin-bottom:14px">
          Required columns: <code>ocpp_id</code> (charger master), <code>invoice_no</code> (payment).
          All other fields optional.
        </div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <button class="btn btn-primary" onclick="CMC.submitUpload()">↑ Upload &amp; Process</button>
          <a class="btn btn-outline" href="/api/cmc/csv-template" download="cmc_upload_template.csv">↓ Download Template</a>
        </div>
        <div id="uploadResult" style="margin-top:16px"></div>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">Upload History</div></div>
        <table class="data-table" id="uploadLogTable">
          <thead><tr>
            <th>File</th><th>Uploaded By</th><th>Total</th>
            <th>Success</th><th>Failed</th><th>Date</th>
          </tr></thead>
          <tbody><tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:20px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    CMC.loadUploadLogs();
  },

  async submitUpload() {
    try {
      const fileInput = document.getElementById('csvFile');
      const result    = document.getElementById('uploadResult');
      if (!fileInput || !fileInput.files[0]) {
        if (result) result.innerHTML = '<span style="color:var(--red)">Please select a file</span>';
        return;
      }
      const fd = new FormData();
      fd.append('file', fileInput.files[0]);
      if (result) result.innerHTML = '<span style="color:var(--text-3)">Processing…</span>';
      const r = await fetch('/api/cmc/combined-upload', { method: 'POST', body: fd });
      const data = await r.json();
      if (r.ok) {
        const errTable = data.errors && data.errors.length
          ? `<details style="margin-top:8px">
               <summary style="cursor:pointer;font-size:12px;color:var(--text-3)">
                 Show ${data.errors.length} error(s)
               </summary>
               <table class="data-table" style="margin-top:8px">
                 <thead><tr><th>Row</th><th>OCPP ID</th><th>Error</th></tr></thead>
                 <tbody>${data.errors.map(e =>
                   `<tr><td>${e.row}</td><td>${e.ocpp_id}</td><td>${e.error}</td></tr>`
                 ).join('')}</tbody>
               </table>
             </details>`
          : '';
        if (result) result.innerHTML = `
          <div style="padding:12px;border-radius:8px;
               background:var(--pill-green-bg);color:var(--pill-green-text);
               border:1px solid var(--green);margin-bottom:8px">
            ✓ Upload complete — ${data.success} rows processed, ${data.failed} failed
          </div>${errTable}`;
        CMC.loadUploadLogs();
        CMC._refreshKpis();
        App.api('POST', '/cmc/check-auto-tickets').catch(() => {});
      } else {
        if (result) result.innerHTML = `<span style="color:var(--red)">${data.error}</span>`;
      }
    } catch (e) {
      const result = document.getElementById('uploadResult');
      if (result) result.innerHTML = `<span style="color:var(--red)">Upload failed: ${e.message}</span>`;
      console.error('Upload error:', e);
    }
  },

  async loadUploadLogs() {
    try {
      const rows = await App.api('GET', '/cmc/upload-logs');
      if (!rows) return;
      const tbody = rows.map(r => `
        <tr>
          <td>${r.file_name}</td>
          <td>${r.uploaded_by}</td>
          <td>${r.total_rows}</td>
          <td>${r.success_rows}</td>
          <td>${r.failed_rows > 0
            ? `<span style="color:var(--red)">${r.failed_rows}</span>`
            : '0'}</td>
          <td>${r.uploaded_at}</td>
        </tr>`).join('');
      const tbodyEl = document.querySelector('#uploadLogTable tbody');
      if (tbodyEl) tbodyEl.innerHTML = tbody ||
        '<tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:16px">No uploads yet</td></tr>';
    } catch (err) {
      console.error('Load upload logs error:', err);
    }
  },

  // ── ADD CHARGER MODAL ──────────────────────────────────────────────────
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
            <div class="form-group">
              <label class="form-label">OCPP ID *</label>
              <input class="form-input" id="ac_ocpp_id" placeholder="e.g. CHG-MH-001">
            </div>
            <div class="form-group">
              <label class="form-label">Serial No</label>
              <input class="form-input" id="ac_serial">
            </div>
            <div class="form-group">
              <label class="form-label">Customer Name</label>
              <input class="form-input" id="ac_customer">
            </div>
            <div class="form-group">
              <label class="form-label">CPO / OEM</label>
              <input class="form-input" id="ac_cpo">
            </div>
            <div class="form-group">
              <label class="form-label">City</label>
              <input class="form-input" id="ac_city">
            </div>
            <div class="form-group">
              <label class="form-label">State</label>
              <input class="form-input" id="ac_state">
            </div>
            <div class="form-group">
              <label class="form-label">Capacity (kW)</label>
              <select class="form-select" id="ac_cap">
                <option value="">Select</option>
                ${['7.4','15','22','30','60','120','180'].map(v => `<option>${v}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">CMC Status</label>
              <select class="form-select" id="ac_cmc_status">
                <option>Not Active</option>
                <option>Active</option>
                <option>Renewal Due</option>
                <option>Expired</option>
                <option>Excluded</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">CMC Start Date</label>
              <input class="form-input" type="date" id="ac_cmc_start">
            </div>
            <div class="form-group">
              <label class="form-label">CMC End Date</label>
              <input class="form-input" type="date" id="ac_cmc_end">
            </div>
            <div class="form-group">
              <label class="form-label">Latitude</label>
              <input class="form-input" id="ac_lat" placeholder="e.g. 18.5204">
            </div>
            <div class="form-group">
              <label class="form-label">Longitude</label>
              <input class="form-input" id="ac_lng" placeholder="e.g. 73.8567">
            </div>
          </div>
          <div id="acError" style="color:var(--red);font-size:12px;margin-top:8px;min-height:18px"></div>
          <div class="modal-footer">
            <button class="btn btn-outline" onclick="document.getElementById('addChargerModal').remove()">Cancel</button>
            <button class="btn btn-primary" onclick="CMC.saveCharger()">Save Charger</button>
          </div>
        </div>
      </div>`);
  },

  async syncExternal() {
    if (!confirm('Pull charger data from the external system now?')) return;
    App.toast('Syncing from external system…', 'info');
    try {
      const r = await App.api('POST', '/integration/chargers/sync');
      App.toast(`Synced: ${r.created} created, ${r.updated} updated, ${r.failed} failed`, 'success');
      CMC.loadChargers(1);
    } catch (e) { App.toast(e.message || 'Sync failed', 'error'); }
  },

  async saveCharger() {
    const g = id => document.getElementById(id)?.value?.trim() || '';
    const payload = {
      ocpp_id:          g('ac_ocpp_id'),
      charger_serial_no: g('ac_serial'),
      customer_name:    g('ac_customer'),
      cpo_oem:          g('ac_cpo'),
      city:             g('ac_city'),
      state:            g('ac_state'),
      capacity_kw:      g('ac_cap'),
      cmc_status:       g('ac_cmc_status'),
      cmc_start_date:   g('ac_cmc_start'),
      cmc_end_date:     g('ac_cmc_end'),
      latitude:         parseFloat(g('ac_lat')) || null,
      longitude:        parseFloat(g('ac_lng')) || null,
    };
    const errEl = document.getElementById('acError');
    if (!payload.ocpp_id) {
      if (errEl) errEl.textContent = 'OCPP ID is required';
      return;
    }
    try {
      await App.api('POST', '/cmc/chargers', payload);
      document.getElementById('addChargerModal')?.remove();
      CMC.loadChargers();
    } catch (e) {
      if (errEl) errEl.textContent = e.message;
    }
  },

  // ── ADD PAYMENT MODAL ──────────────────────────────────────────────────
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

  async savePayment() {
    const g  = id => document.getElementById(id)?.value?.trim() || '';
    const gn = id => parseFloat(document.getElementById(id)?.value) || 0;
    const payload = {
      invoice_no:       g('ap_inv'),
      ocpp_id:          g('ap_ocpp'),
      invoice_date:     g('ap_idate'),
      due_date:         g('ap_due'),
      invoice_amount:   gn('ap_amount'),
      received_amount:  gn('ap_received'),
      payment_mode:     g('ap_mode'),
      payment_reference: g('ap_ref'),
      payment_date:     g('ap_pdate'),
      remarks:          g('ap_remarks'),
    };
    const errEl = document.getElementById('apError');
    if (!payload.invoice_no) {
      if (errEl) errEl.textContent = 'Invoice No is required';
      return;
    }
    try {
      await App.api('POST', '/cmc/payments', payload);
      document.getElementById('addPayModal')?.remove();
      CMC.loadPayments('');
      CMC._refreshKpis();
      App.api('POST', '/cmc/check-auto-tickets').catch(() => {});
    } catch (e) {
      if (errEl) errEl.textContent = e.message;
    }
  },

  // ── PAYMENT EDIT MODAL (TASK 19) ────────────────────────────────────────
  async openPaymentEditModal(paymentId, invoiceNo) {
    try {
      const payment = CMC._payCache[invoiceNo];
      if (!payment) {
        App.toast('Payment not found', 'error');
        return;
      }
      const existing = document.getElementById('payEditModal');
      if (existing) existing.remove();
      document.body.insertAdjacentHTML('beforeend', `
        <div class="modal-backdrop open" id="payEditModal">
          <div class="modal">
            <div class="modal-header">
              <div class="modal-title">Edit Payment — ${invoiceNo}</div>
              <button class="modal-close" onclick="document.getElementById('payEditModal').remove()">✕</button>
            </div>
            <div class="form-grid-2">
              <div class="form-group">
                <label class="form-label">Customer Invoice No</label>
                <input class="form-input" id="pe_customer_inv" placeholder="e.g. INV-0001"
                       value="${payment.customer_invoice_no || ''}">
              </div>
              <div class="form-group">
                <label class="form-label">Invoice Amount (₹)</label>
                <input class="form-input" type="number" min="0" step="0.01" id="pe_inv_amount"
                       value="${payment.invoice_amount || 0}">
              </div>
              <div class="form-group">
                <label class="form-label">Received Amount (₹)</label>
                <input class="form-input" type="number" min="0" step="0.01" id="pe_received_amount"
                       value="${payment.received_amount || 0}"
                       onchange="CMC._updatePendingAmount()">
              </div>
              <div class="form-group">
                <label class="form-label">Pending Amount (₹) [Auto]</label>
                <input class="form-input" type="number" min="0" step="0.01" id="pe_pending_amount"
                       value="${payment.pending_amount || 0}" readonly style="opacity:0.6">
              </div>
              <div class="form-group">
                <label class="form-label">CMC Start Date</label>
                <input class="form-input" type="date" id="pe_cmc_start"
                       value="${payment.cmc_start_date || ''}">
              </div>
              <div class="form-group">
                <label class="form-label">CMC End Date</label>
                <input class="form-input" type="date" id="pe_cmc_end"
                       value="${payment.cmc_end_date || ''}">
              </div>
              <div class="form-group">
                <label class="form-label">Payment Status</label>
                <select class="form-select" id="pe_status">
                  <option ${payment.payment_status === 'Pending' ? 'selected' : ''}>Pending</option>
                  <option ${payment.payment_status === 'Partial' ? 'selected' : ''}>Partial</option>
                  <option ${payment.payment_status === 'Full Paid' ? 'selected' : ''}>Full Paid</option>
                  <option ${payment.payment_status === 'Overdue' ? 'selected' : ''}>Overdue</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Payment Date</label>
                <input class="form-input" type="date" id="pe_payment_date"
                       value="${payment.payment_date || ''}">
              </div>
              <div class="form-group">
                <label class="form-label">Payment Mode</label>
                <input class="form-input" id="pe_payment_mode"
                       value="${payment.payment_mode || ''}">
              </div>
              <div class="form-group">
                <label class="form-label">Payment Reference</label>
                <input class="form-input" id="pe_payment_ref"
                       value="${payment.payment_reference || ''}">
              </div>
              <div class="form-group" style="grid-column:1/-1">
                <label class="form-label">Remarks</label>
                <textarea class="form-input" id="pe_remarks" style="min-height:80px">${payment.remarks || ''}</textarea>
              </div>
            </div>
            <div id="peError" style="color:var(--red);font-size:12px;margin-top:8px;min-height:18px"></div>
            <div class="modal-footer">
              <button class="btn btn-outline" onclick="document.getElementById('payEditModal').remove()">Cancel</button>
              <button class="btn btn-primary" onclick="CMC.savePaymentEdit(${paymentId})">Save Payment</button>
            </div>
          </div>
        </div>`);
    } catch (e) {
      console.error('Edit payment error:', e);
      App.toast('Failed to open edit modal: ' + e.message, 'error');
    }
  },

  _updatePendingAmount() {
    const inv = parseFloat(document.getElementById('pe_inv_amount')?.value) || 0;
    const rec = parseFloat(document.getElementById('pe_received_amount')?.value) || 0;
    const pending = Math.max(0, inv - rec);
    const pendEl = document.getElementById('pe_pending_amount');
    if (pendEl) pendEl.value = pending.toFixed(2);
  },

  async savePaymentEdit(paymentId) {
    const g  = id => document.getElementById(id)?.value?.trim() || '';
    const gn = id => parseFloat(document.getElementById(id)?.value) || 0;
    const payload = {
      customer_invoice_no: g('pe_customer_inv'),
      invoice_amount:      gn('pe_inv_amount'),
      received_amount:     gn('pe_received_amount'),
      pending_amount:      gn('pe_pending_amount'),
      cmc_start_date:      g('pe_cmc_start'),
      cmc_end_date:        g('pe_cmc_end'),
      payment_status:      g('pe_status'),
      payment_date:        g('pe_payment_date'),
      payment_mode:        g('pe_payment_mode'),
      payment_reference:   g('pe_payment_ref'),
      remarks:             g('pe_remarks'),
    };
    const errEl = document.getElementById('peError');
    try {
      await App.api('POST', `/cmc/payments/${paymentId}/edit`, payload);
      document.getElementById('payEditModal')?.remove();
      App.toast('Payment updated successfully', 'success');
      CMC.loadPayments(CMC._payStatus || '');
      CMC._refreshKpis();
    } catch (e) {
      if (errEl) errEl.textContent = e.message;
    }
  },
};

// Expose to window so inline onclick handlers work
CMC._payCache = {};   // invoice_no → payment row (populated by loadPayments)
window.CMC = CMC;

// ── PAGE MAP ────────────────────────────────────────────────────────────────
export default {
  'cmc-dashboard': { render: (c) => CMC.renderDashboard(c) },
  'cmc-chargers':  { render: (c) => CMC.renderChargers(c)  },
  'cmc-payments':  { render: (c) => CMC.renderPayments(c)  },
  'cmc-upload':    { render: (c) => CMC.renderUpload(c)    },
};
