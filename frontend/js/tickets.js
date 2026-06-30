'use strict';

const TICKET_COLUMNS = [
  { key: 'Open',        label: 'Open',        color: 'var(--red)'   },
  { key: 'In Progress', label: 'In Progress', color: 'var(--amber)' },
  { key: 'Resolved',    label: 'Resolved',    color: 'var(--green)' },
  { key: 'Closed',      label: 'Closed',      color: 'var(--text-3)'},
];

const TICKET_TYPE_LABELS = {
  CMC_RENEWAL_DUE:     'CMC Renewal',
  CMC_PAYMENT_PENDING: 'Payment Pending',
};

const TASK_TYPES = ['', 'Call', 'Email', 'Site Visit', 'Quotation', 'Payment Collection', 'Other'];
const ROLE_GROUPS = ['', 'CMC Team', 'PMO', 'Engineering', 'Sales', 'Admin'];
const CMC_PURPOSES = ['Quotation Shared', 'PO Received', 'Cash Received', 'Payment Follow-up', 'Renewal Follow-up', 'Other'];

function ticketCard(t) {
  const typeLabel     = TICKET_TYPE_LABELS[t.ticket_type] || t.ticket_type || 'General';
  const priorityClass = t.priority === 'High'   ? 'pill-red'
                      : t.priority === 'Medium' ? 'pill-amber' : 'pill-blue';
  return `
    <div class="ticket-card" id="tcard-${t.ticket_no}" style="cursor:pointer"
         onclick="Tickets.showEdit('${t.ticket_no}')">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:6px">
        <span style="font-size:11px;font-weight:700;color:var(--text-1)">${t.ticket_no}</span>
        <span class="pill ${priorityClass}" style="font-size:9px;padding:2px 7px">
          <span class="pill-dot"></span>${t.priority || 'Normal'}
        </span>
      </div>
      <div style="font-size:12px;font-weight:600;color:var(--text-1);margin-bottom:4px;line-height:1.3">${t.title || '—'}</div>
      <div style="font-size:10.5px;color:var(--text-3);margin-bottom:6px">
        ${t.ocpp_id || ''}${t.customer_name ? ' · ' + t.customer_name : ''}
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between">
        <span class="pill pill-blue" style="font-size:9px;padding:2px 7px">${typeLabel}</span>
        <span style="font-size:10px;color:var(--text-3)">${(t.created_at || '').slice(0,10)}</span>
      </div>
    </div>`;
}

const Tickets = {
  _data: [],
  _allCache: {},
  _me: null,

  async _loadMe() {
    if (!Tickets._me) {
      try { Tickets._me = await App.api('GET', '/auth/me'); } catch { Tickets._me = {}; }
    }
    return Tickets._me;
  },

  // ── KANBAN DASHBOARD ────────────────────────────────────────────────────
  async renderDashboard(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div><div class="page-title">Ticket Dashboard</div><div class="page-desc">Kanban view — click a card to update</div></div>
        <div style="display:flex;gap:8px;align-items:center">
          <select class="form-select" id="tFilterType" style="width:170px" onchange="Tickets.applyFilter()">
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
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;padding-bottom:8px;border-bottom:2px solid ${col.color}">
              <span style="font-size:12px;font-weight:700;color:var(--text-1)">${col.label}</span>
              <span id="tcnt-${col.key.replace(/ /g,'-')}" class="badge badge-blue" style="min-width:22px;text-align:center">—</span>
            </div>
            <div id="tcol-${col.key.replace(/ /g,'-')}" style="display:flex;flex-direction:column;gap:10px;min-height:80px">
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
    rows.forEach(t => { Tickets._allCache[t.ticket_no] = t; });
    Tickets.applyFilter();
  },

  applyFilter() {
    const typeFilter = document.getElementById('tFilterType')?.value || '';
    const filtered = typeFilter ? Tickets._data.filter(t => t.ticket_type === typeFilter) : Tickets._data;
    TICKET_COLUMNS.forEach(col => {
      const safeKey = col.key.replace(/ /g, '-');
      const colEl = document.getElementById(`tcol-${safeKey}`);
      const cntEl = document.getElementById(`tcnt-${safeKey}`);
      if (!colEl) return;
      const cards = filtered.filter(t => t.status === col.key);
      if (cntEl) cntEl.textContent = cards.length;
      colEl.innerHTML = cards.length ? cards.map(ticketCard).join('')
        : `<div style="color:var(--text-3);font-size:11px;text-align:center;padding:16px;border:1px dashed var(--card-border);border-radius:8px">No tickets</div>`;
    });
  },

  async updateStatus(ticketNo, newStatus) {
    try {
      await App.api('POST', `/tickets/${ticketNo}/status`, { status: newStatus, comment: '' });
      const t = Tickets._data.find(x => x.ticket_no === ticketNo);
      if (t) t.status = newStatus;
      Tickets.applyFilter();
    } catch (e) { alert(`Failed to update ticket: ${e.message}`); }
  },

  // ── ALL TICKETS (table + checkboxes + archive) ──────────────────────────
  async renderAll(container) {
    await Tickets._loadMe();
    const isAdmin = Tickets._me?.role === 'Admin';
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div><div class="page-title">All Tickets</div><div class="page-desc">Click a row to update</div></div>
        <button class="btn btn-primary btn-sm" onclick="App.navigate('raise-ticket')">+ Raise Ticket</button>
      </div>
      <div class="filter-bar">
        <span class="filter-label">Status</span>
        <select class="form-select" id="atStatus" style="width:150px" onchange="Tickets.loadAll()">
          <option value="">All</option><option>Open</option><option>In Progress</option><option>Resolved</option><option>Closed</option>
        </select>
        <label style="font-size:12px;color:var(--text-3);display:flex;align-items:center;gap:5px;margin-left:8px">
          <input type="checkbox" id="atArchived" onchange="Tickets.loadAll()"> Show archived
        </label>
        ${isAdmin ? `<button class="btn btn-outline btn-sm" style="margin-left:auto;color:var(--red)" onclick="Tickets.archiveSelected()">🗄 Archive Selected (Closed)</button>` : ''}
      </div>
      <div class="card" style="overflow:visible">
        <div class="card-header"><div class="card-title">Tickets</div><span id="atCount" class="badge badge-blue">—</span></div>
        <table class="data-table" id="allTicketsTable">
          <thead><tr>
            <th style="width:28px">${isAdmin ? '<input type="checkbox" id="atAll" onclick="Tickets.toggleAll(this)">' : ''}</th>
            <th>Ticket No</th><th>Title</th><th>Priority</th><th>Status</th>
            <th>Type</th><th>OCPP</th><th>Customer</th><th>Created</th><th>Actions</th>
          </tr></thead>
          <tbody><tr><td colspan="10" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    Tickets.loadAll();
  },

  async loadAll() {
    const isAdmin = Tickets._me?.role === 'Admin';
    const status = document.getElementById('atStatus')?.value || '';
    const arch = document.getElementById('atArchived')?.checked;
    let url = '/tickets';
    const qs = [];
    if (status) qs.push(`status=${encodeURIComponent(status)}`);
    if (arch) qs.push('archived=1');
    if (qs.length) url += '?' + qs.join('&');
    const rows = await App.api('GET', url);
    if (!rows) return;
    rows.forEach(t => { Tickets._allCache[t.ticket_no] = t; });
    const cnt = document.getElementById('atCount');
    if (cnt) cnt.textContent = `${rows.length} tickets`;
    const pc = p => p === 'High' ? 'pill-red' : p === 'Medium' ? 'pill-amber' : 'pill-blue';
    const body = rows.map(t => `
      <tr>
        <td>${isAdmin ? `<input type="checkbox" class="atChk" value="${t.ticket_no}" ${t.status === 'Closed' ? '' : 'disabled title=\"Only Closed tickets can be archived\"'}>` : ''}</td>
        <td><strong>${t.ticket_no}</strong></td>
        <td>${t.title || '—'}</td>
        <td><span class="pill ${pc(t.priority)}" style="font-size:9px"><span class="pill-dot"></span>${t.priority || '—'}</span></td>
        <td>${t.status}${t.archived ? ' <span class="badge" style="font-size:8px;background:var(--card-border)">ARCHIVED</span>' : ''}</td>
        <td>${TICKET_TYPE_LABELS[t.ticket_type] || t.ticket_type || 'General'}</td>
        <td>${t.ocpp_id || '—'}</td>
        <td>${t.customer_name || '—'}</td>
        <td style="font-size:11px;color:var(--text-3)">${(t.created_at || '').slice(0,16)}</td>
        <td><button class="btn btn-outline btn-sm" onclick="Tickets.showEdit('${t.ticket_no}')">✎ Update</button></td>
      </tr>`).join('');
    const tb = document.querySelector('#allTicketsTable tbody');
    if (tb) tb.innerHTML = body || '<tr><td colspan="10" style="text-align:center;color:var(--text-3);padding:20px">No tickets</td></tr>';
  },

  toggleAll(master) {
    document.querySelectorAll('.atChk:not([disabled])').forEach(c => { c.checked = master.checked; });
  },

  async archiveSelected() {
    const nos = [...document.querySelectorAll('.atChk:checked')].map(c => c.value);
    if (!nos.length) { App.toast('Select one or more Closed tickets', 'info'); return; }
    if (!confirm(`Archive ${nos.length} closed ticket(s)?`)) return;
    try {
      const r = await App.api('POST', '/tickets/archive', { ticket_nos: nos });
      App.toast(`Archived ${r.archived}${r.skipped ? `, ${r.skipped} skipped` : ''}`, 'success');
      Tickets.loadAll();
    } catch (e) { alert(e.message); }
  },

  // ── FULL UPDATE FORM ────────────────────────────────────────────────────
  async showEdit(ticketNo) {
    await Tickets._loadMe();
    let t;
    try { t = await App.api('GET', `/tickets/${ticketNo}`); } catch (e) { alert(e.message); return; }
    if (!t) return;
    const canPay = Tickets._me?.role === 'Admin' ||
      (Tickets._me?.permissions?.cmc && (Tickets._me.permissions.cmc.create || Tickets._me.permissions.cmc.edit));
    const sel = (cur, opts) => opts.map(o => `<option ${cur === o ? 'selected' : ''}>${o}</option>`).join('');
    const esc = v => (v || '').replace(/"/g, '&quot;');
    const lf = t.last_followup;
    const existing = document.getElementById('ticketEditModal');
    if (existing) existing.remove();
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-backdrop open" id="ticketEditModal">
        <div class="modal" style="max-width:640px;max-height:90vh;overflow:auto">
          <div class="modal-header">
            <div><div class="modal-title">${t.ticket_no}</div>
              <div style="font-size:12px;color:var(--text-3)">${t.title || ''}</div></div>
            <button class="modal-close" onclick="document.getElementById('ticketEditModal').remove()">✕</button>
          </div>

          <div class="form-group"><label class="form-label">Status</label>
            <select class="form-select" id="te_status">${sel(t.status, ['Open','In Progress','Resolved','Closed'])}</select></div>
          <div class="form-group"><label class="form-label">Task Type</label>
            <select class="form-select" id="te_task">${sel(t.task_type || '', TASK_TYPES)}</select></div>
          <div class="form-group"><label class="form-label">Assign To</label>
            <div style="display:flex;gap:8px">
              <input class="form-input" id="te_assigned" value="${esc(t.assigned_to)}" style="flex:1">
              <button class="btn btn-outline" onclick="Tickets.assignMyself()">Assign to Myself</button>
            </div></div>
          <div class="form-group"><label class="form-label">Assign To Role / Group</label>
            <select class="form-select" id="te_role">${sel(t.assign_to_role || '', ROLE_GROUPS)}</select></div>
          <div class="form-group"><label class="form-label">Resolution Notes</label>
            <input class="form-input" id="te_resolution" value="${esc(t.resolution_notes)}"></div>
          <div id="teError" style="color:var(--red);font-size:12px;min-height:18px"></div>
          <div style="display:flex;gap:8px">
            <button class="btn btn-primary" onclick="Tickets.saveEdit('${t.ticket_no}')">Update Ticket</button>
            <button class="btn btn-outline" onclick="document.getElementById('ticketEditModal').remove()">Close</button>
          </div>

          <div style="margin:18px 0 8px;font-weight:700;color:var(--text-1)">Follow-up Control</div>
          <div style="background:var(--kpi-bg);border:1px solid var(--card-border);border-radius:8px;padding:12px;font-size:12px;color:var(--text-2);margin-bottom:10px">
            <div><strong>Latest Follow-up No:</strong> ${t.latest_followup_no || 0}</div>
            <div><strong>Last Follow-up:</strong> ${lf ? `${(lf.created_at||'').slice(0,16)} by ${lf.created_by || '—'}` : 'Not done yet'}</div>
            <div style="color:var(--text-3);margin-top:4px">System captures date/time automatically. One follow-up per ticket per day.</div>
          </div>
          <div class="form-group"><label class="form-label">Follow-up Remarks</label>
            <textarea class="form-input" id="te_fu" rows="2" placeholder="Enter call / email / customer follow-up remarks"></textarea></div>
          <div id="fuMsg" style="font-size:12px;min-height:16px"></div>
          <button class="btn btn-primary" style="background:var(--green);border-color:var(--green)" onclick="Tickets.captureFollowup('${t.ticket_no}')">Capture Follow-up Now</button>

          <div style="margin:18px 0 8px;font-weight:700;color:var(--blue)">CMC Payment / Renewal Update</div>
          <div style="font-size:11.5px;color:var(--text-3);background:var(--kpi-bg);border:1px solid var(--card-border);border-radius:8px;padding:8px 10px;margin-bottom:10px">
            Only Admin and CMC roles can save payment details. ${canPay ? '' : 'Your role can view these fields only.'}
          </div>
          <div class="form-grid-2">
            <div class="form-group"><label class="form-label">CMC Ticket Purpose</label>
              <select class="form-select" id="te_purpose" ${canPay?'':'disabled'}>${sel('', CMC_PURPOSES)}</select></div>
            <div class="form-group"><label class="form-label">Payment Type</label>
              <select class="form-select" id="te_ptype" ${canPay?'':'disabled'}>${sel('Partial', ['Partial','Full'])}</select></div>
            <div class="form-group"><label class="form-label">Payment Source</label>
              <select class="form-select" id="te_psource" ${canPay?'':'disabled'}>${sel('PO', ['PO','Invoice','Cash'])}</select></div>
            <div class="form-group"><label class="form-label">Amount Received</label>
              <input class="form-input" type="number" id="te_amount" ${canPay?'':'disabled'}></div>
            <div class="form-group"><label class="form-label">Payment Reference</label>
              <input class="form-input" id="te_ref" placeholder="PO / Invoice / Cash reference" ${canPay?'':'disabled'}></div>
            <div class="form-group"><label class="form-label">New CMC Start</label>
              <input class="form-input" type="date" id="te_cstart" ${canPay?'':'disabled'}></div>
            <div class="form-group"><label class="form-label">New CMC End</label>
              <input class="form-input" type="date" id="te_cend" ${canPay?'':'disabled'}></div>
          </div>
          <div id="payMsg" style="font-size:12px;min-height:16px"></div>
          ${canPay ? `<button class="btn btn-primary" onclick="Tickets.savePayment('${t.ticket_no}')">Save Payment / Renewal</button>` : ''}
        </div>
      </div>`);
  },

  assignMyself() {
    const el = document.getElementById('te_assigned');
    const me = Tickets._me || {};
    if (el) el.value = me.name || me.username || '';
  },

  async saveEdit(ticketNo) {
    const g = i => document.getElementById(i)?.value?.trim() || '';
    const errEl = document.getElementById('teError');
    try {
      await App.api('PUT', `/tickets/${ticketNo}`, {
        status: g('te_status'), task_type: g('te_task'), assigned_to: g('te_assigned'),
        assign_to_role: g('te_role'), resolution_notes: g('te_resolution'),
      });
      App.toast(`Ticket updated → ${g('te_status')}`, 'success');
      document.getElementById('ticketEditModal').remove();
      if (document.getElementById('allTicketsTable')) Tickets.loadAll();
      if (document.getElementById('kanbanBoard')) Tickets.load();
    } catch (e) { if (errEl) errEl.textContent = e.message; }
  },

  async captureFollowup(ticketNo) {
    const remarks = document.getElementById('te_fu')?.value?.trim() || '';
    const msg = document.getElementById('fuMsg');
    if (!remarks) { if (msg) msg.innerHTML = '<span style="color:var(--red)">Enter remarks first</span>'; return; }
    try {
      const r = await App.api('POST', `/tickets/${ticketNo}/followup`, { remarks });
      if (msg) msg.innerHTML = `<span style="color:var(--green)">✓ Follow-up #${r.followup_no} captured</span>`;
      App.toast('Follow-up captured', 'success');
    } catch (e) { if (msg) msg.innerHTML = `<span style="color:var(--red)">${e.message}</span>`; }
  },

  async savePayment(ticketNo) {
    const g = i => document.getElementById(i)?.value?.trim() || '';
    const msg = document.getElementById('payMsg');
    try {
      const r = await App.api('POST', `/tickets/${ticketNo}/cmc-payment`, {
        purpose: g('te_purpose'), payment_type: g('te_ptype'), payment_source: g('te_psource'),
        amount_received: g('te_amount'), payment_reference: g('te_ref'),
        new_cmc_start: g('te_cstart'), new_cmc_end: g('te_cend'),
      });
      if (msg) msg.innerHTML = `<span style="color:var(--green)">✓ ${r.message}</span>`;
      App.toast('Payment / renewal saved', 'success');
    } catch (e) { if (msg) msg.innerHTML = `<span style="color:var(--red)">${e.message}</span>`; }
  },

  // ── RAISE TICKET ────────────────────────────────────────────────────────
  renderRaise(container) {
    container.innerHTML = `
      <div class="page-header"><div class="page-title">Raise Ticket</div><div class="page-desc">Create a manual ticket</div></div>
      <div class="card card-body" style="max-width:640px">
        <div class="form-group"><label class="form-label">Title *</label><input class="form-input" id="rt_title"></div>
        <div class="form-group"><label class="form-label">Description *</label><input class="form-input" id="rt_desc"></div>
        <div class="form-grid-2">
          <div class="form-group"><label class="form-label">Priority</label>
            <select class="form-select" id="rt_priority"><option>Medium</option><option>High</option><option>Low</option></select></div>
          <div class="form-group"><label class="form-label">OCPP ID</label><input class="form-input" id="rt_ocpp"></div>
          <div class="form-group"><label class="form-label">Customer</label><input class="form-input" id="rt_customer"></div>
          <div class="form-group"><label class="form-label">Assigned To</label><input class="form-input" id="rt_assigned"></div>
        </div>
        <div id="rtError" style="color:var(--red);font-size:12px;min-height:18px"></div>
        <div style="display:flex;gap:10px;margin-top:8px">
          <button class="btn btn-primary" onclick="Tickets.submitRaise()">Create Ticket</button>
          <button class="btn btn-outline" onclick="App.navigate('all-tickets')">View All Tickets</button>
        </div>
        <div id="rtResult" style="margin-top:12px;font-size:12px"></div>
      </div>`;
  },

  async submitRaise() {
    const g = i => document.getElementById(i)?.value?.trim() || '';
    const errEl = document.getElementById('rtError');
    const res = document.getElementById('rtResult');
    if (!g('rt_title') || !g('rt_desc')) { errEl.textContent = 'Title and description are required'; return; }
    errEl.textContent = '';
    try {
      const t = await App.api('POST', '/tickets', {
        title: g('rt_title'), description: g('rt_desc'), priority: g('rt_priority'),
        ocpp_id: g('rt_ocpp'), customer_name: g('rt_customer'), assigned_to: g('rt_assigned'),
      });
      if (res) res.innerHTML = `<span style="color:var(--green)">✓ Created ${t.ticket_no || ''}</span>`;
      ['rt_title','rt_desc','rt_ocpp','rt_customer','rt_assigned'].forEach(i => { const e = document.getElementById(i); if (e) e.value = ''; });
      App.toast('Ticket created', 'success');
    } catch (e) { errEl.textContent = e.message; }
  },
};

window.Tickets = Tickets;

export default {
  'ticket-dashboard': { render: (c) => Tickets.renderDashboard(c) },
  'all-tickets':      { render: (c) => Tickets.renderAll(c) },
  'raise-ticket':     { render: (c) => Tickets.renderRaise(c) },
};
