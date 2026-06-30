'use strict';

const TicketsMgmt = {
  _ticketCache: {},
  _chargers: [],
  _users: [],
  _me: null,

  async _loadMe() {
    if (!TicketsMgmt._me) {
      try { TicketsMgmt._me = await App.api('GET', '/auth/me'); } catch { TicketsMgmt._me = {}; }
    }
    return TicketsMgmt._me;
  },

  async _loadChargers() {
    if (TicketsMgmt._chargers.length === 0) {
      try {
        const resp = await App.api('GET', '/cmc/chargers?page_size=500');
        TicketsMgmt._chargers = (resp.data || []).map(c => ({ id: c.ocpp_id, label: `${c.ocpp_id} - ${c.customer_name || ''}` }));
      } catch { TicketsMgmt._chargers = []; }
    }
  },

  async _loadUsers() {
    if (TicketsMgmt._users.length === 0) {
      try {
        const users = await App.api('GET', '/admin/users');
        TicketsMgmt._users = (users || []).filter(u => u.status === 'Active');
      } catch { TicketsMgmt._users = []; }
    }
  },

  // ── MAIN MANAGEMENT PAGE ────────────────────────────────────────────────
  async renderManagement(container) {
    await TicketsMgmt._loadMe();
    const isAdmin = TicketsMgmt._me?.role === 'Admin';
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div>
          <div class="page-title">Ticket Management</div>
          <div class="page-desc">Create, update, and track support tickets</div>
        </div>
        <button class="btn btn-primary btn-sm" onclick="TicketsMgmt.openRaiseModal()">+ Raise Ticket</button>
      </div>
      <div class="filter-bar">
        <span class="filter-label">Filter</span>
        <select class="form-select" id="tmStatus" style="width:140px" onchange="TicketsMgmt.loadTickets()">
          <option value="">All Status</option>
          <option value="Open">Open</option>
          <option value="In Progress">In Progress</option>
          <option value="Resolved">Resolved</option>
          <option value="Closed">Closed</option>
        </select>
        <select class="form-select" id="tmPriority" style="width:120px" onchange="TicketsMgmt.loadTickets()">
          <option value="">All Priority</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
        <button class="btn btn-primary btn-sm" onclick="TicketsMgmt.loadTickets()">Apply</button>
        <button class="btn btn-outline btn-sm" onclick="TicketsMgmt.clearFilters()">Clear</button>
      </div>
      <div class="card" style="overflow:visible">
        <div class="card-header">
          <div class="card-title">Tickets</div>
          <span id="tmCount" class="badge badge-blue">—</span>
        </div>
        <table class="data-table" id="ticketsTable">
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>Ticket No</th><th>Title</th><th>Priority</th><th>Status</th>
            <th>OCPP ID</th><th>Customer</th><th>Assigned To</th><th>Created</th><th>Actions</th>
          </tr></thead>
          <tbody><tr><td colspan="10" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
        <div id="tmPager"></div>
      </div>`;
    TicketsMgmt.loadTickets();
  },

  async loadTickets(page = 1) {
    TicketsMgmt._page = page;
    try {
      const params = new URLSearchParams();
      const status = document.getElementById('tmStatus')?.value;
      const priority = document.getElementById('tmPriority')?.value;
      if (status) params.set('status', status);
      if (priority) params.set('priority', priority);
      params.set('page', page);
      params.set('page_size', 50);

      let url = '/tickets';
      if (params.toString()) url += '?' + params.toString();
      const rows = await App.api('GET', url);
      if (!rows) return;

      // Cache tickets
      if (!TicketsMgmt._ticketCache) TicketsMgmt._ticketCache = {};
      rows.forEach(t => { TicketsMgmt._ticketCache[t.ticket_no] = t; });

      const countEl = document.getElementById('tmCount');
      if (countEl) countEl.textContent = `${rows.length} records`;

      const pc = p => p === 'High' ? 'pill-red' : p === 'Medium' ? 'pill-amber' : 'pill-blue';
      const tb = rows.map(t => `
        <tr style="cursor:pointer" onclick="TicketsMgmt.openEditModal('${t.ticket_no}')">
          <td style="width:4px;padding:0"><div style="width:4px;height:100%;background:${
            t.status === 'Open' ? 'var(--red)' :
            t.status === 'In Progress' ? 'var(--amber)' :
            t.status === 'Resolved' ? 'var(--green)' : 'var(--text-3)'
          }"></div></td>
          <td><strong>${t.ticket_no}</strong></td>
          <td>${t.title || '—'}</td>
          <td><span class="pill ${pc(t.priority)}" style="font-size:9px"><span class="pill-dot"></span>${t.priority || 'Normal'}</span></td>
          <td>${t.status}</td>
          <td>${t.ocpp_id || '—'}</td>
          <td>${t.customer_name || '—'}</td>
          <td>${t.assigned_to || '—'}</td>
          <td style="font-size:11px;color:var(--text-3)">${(t.created_at || '').slice(0,10)}</td>
          <td><button class="btn btn-outline btn-sm" onclick="event.stopPropagation(); TicketsMgmt.openEditModal('${t.ticket_no}')">✎ Edit</button></td>
        </tr>`).join('');

      const tbodyEl = document.querySelector('#ticketsTable tbody');
      if (tbodyEl) tbodyEl.innerHTML = tb || '<tr><td colspan="10" style="text-align:center;color:var(--text-3);padding:20px">No tickets found</td></tr>';
    } catch (err) {
      console.error('Load tickets error:', err);
    }
  },

  clearFilters() {
    ['tmStatus', 'tmPriority'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    TicketsMgmt.loadTickets();
  },

  // ── RAISE TICKET MODAL (NEW) ────────────────────────────────────────────
  async openRaiseModal() {
    await TicketsMgmt._loadChargers();
    await TicketsMgmt._loadUsers();
    const existing = document.getElementById('raiseTicketModal');
    if (existing) existing.remove();

    const chargerOpts = TicketsMgmt._chargers.map(c => `<option value="${c.id}">${c.label}</option>`).join('');
    const userOpts = TicketsMgmt._users.map(u => `<option value="${u.name}">${u.name}</option>`).join('');

    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-backdrop open" id="raiseTicketModal">
        <div class="modal">
          <div class="modal-header">
            <div class="modal-title">Raise Ticket</div>
            <button class="modal-close" onclick="document.getElementById('raiseTicketModal').remove()">✕</button>
          </div>
          <div class="form-grid-2">
            <div class="form-group" style="grid-column:1/-1">
              <label class="form-label">Charger (Optional)</label>
              <select class="form-select" id="rt_charger" style="width:100%">
                <option value="">Select charger…</option>
                ${chargerOpts}
              </select>
              <div style="font-size:11px;color:var(--text-3);margin-top:4px">Start typing to search</div>
            </div>
            <div class="form-group" style="grid-column:1/-1">
              <label class="form-label">Title *</label>
              <input class="form-input" id="rt_title" placeholder="Brief subject of the issue">
            </div>
            <div class="form-group" style="grid-column:1/-1">
              <label class="form-label">Description *</label>
              <textarea class="form-input" id="rt_description" style="min-height:100px" placeholder="Detailed description of the issue"></textarea>
            </div>
            <div class="form-group">
              <label class="form-label">Priority</label>
              <select class="form-select" id="rt_priority">
                <option>Low</option>
                <option selected>Medium</option>
                <option>High</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Ticket Type</label>
              <select class="form-select" id="rt_type">
                <option value="">Select Type</option>
                <option>CMC_RENEWAL_DUE</option>
                <option>CMC_PAYMENT_PENDING</option>
                <option>Manual</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Assign To</label>
              <select class="form-select" id="rt_assigned">
                <option value="">Select user…</option>
                ${userOpts}
              </select>
            </div>
          </div>
          <div id="rtError" style="color:var(--red);font-size:12px;margin-top:8px;min-height:18px"></div>
          <div class="modal-footer">
            <button class="btn btn-outline" onclick="document.getElementById('raiseTicketModal').remove()">Cancel</button>
            <button class="btn btn-primary" onclick="TicketsMgmt.createTicket()">Create Ticket</button>
          </div>
        </div>
      </div>`);
  },

  async createTicket() {
    const g = id => document.getElementById(id)?.value?.trim() || '';
    const title = g('rt_title');
    const desc = g('rt_description');
    const errEl = document.getElementById('rtError');

    if (!title || !desc) {
      if (errEl) errEl.textContent = 'Title and description are required';
      return;
    }

    try {
      const payload = {
        title,
        description: desc,
        priority: g('rt_priority'),
        ticket_type: g('rt_type') || 'Manual',
        ocpp_id: g('rt_charger'),
        assigned_to: g('rt_assigned'),
      };
      await App.api('POST', '/tickets', payload);
      document.getElementById('raiseTicketModal')?.remove();
      App.toast('Ticket created successfully', 'success');
      TicketsMgmt.loadTickets();
    } catch (e) {
      if (errEl) errEl.textContent = e.message;
    }
  },

  // ── EDIT TICKET MODAL ───────────────────────────────────────────────────
  async openEditModal(ticketNo) {
    try {
      let ticket = TicketsMgmt._ticketCache[ticketNo];
      if (!ticket) {
        ticket = await App.api('GET', `/tickets/${ticketNo}`);
        if (!ticket) {
          App.toast('Ticket not found', 'error');
          return;
        }
      }

      await TicketsMgmt._loadUsers();
      const userOpts = TicketsMgmt._users.map(u => `<option value="${u.name}" ${ticket.assigned_to === u.name ? 'selected' : ''}>${u.name}</option>`).join('');

      const existing = document.getElementById('editTicketModal');
      if (existing) existing.remove();

      const daysOpen = ticket.created_at
        ? Math.floor((new Date() - new Date(ticket.created_at)) / (1000 * 60 * 60 * 24))
        : 0;

      document.body.insertAdjacentHTML('beforeend', `
        <div class="modal-backdrop open" id="editTicketModal">
          <div class="modal" style="max-width:640px;max-height:90vh;overflow:auto">
            <div class="modal-header">
              <div>
                <div class="modal-title">${ticket.ticket_no}</div>
                <div style="font-size:12px;color:var(--text-3)">${ticket.title || ''}</div>
              </div>
              <button class="modal-close" onclick="document.getElementById('editTicketModal').remove()">✕</button>
            </div>

            <div class="form-grid-2">
              <div class="form-group">
                <label class="form-label">Status</label>
                <select class="form-select" id="et_status">
                  <option value="Open" ${ticket.status === 'Open' ? 'selected' : ''}>Open</option>
                  <option value="In Progress" ${ticket.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
                  <option value="Resolved" ${ticket.status === 'Resolved' ? 'selected' : ''}>Resolved</option>
                  <option value="Closed" ${ticket.status === 'Closed' ? 'selected' : ''}>Closed</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Priority</label>
                <select class="form-select" id="et_priority">
                  <option value="Low" ${ticket.priority === 'Low' ? 'selected' : ''}>Low</option>
                  <option value="Medium" ${ticket.priority === 'Medium' ? 'selected' : ''}>Medium</option>
                  <option value="High" ${ticket.priority === 'High' ? 'selected' : ''}>High</option>
                </select>
              </div>
              <div class="form-group" style="grid-column:1/-1">
                <label class="form-label">Title</label>
                <input class="form-input" id="et_title" value="${(ticket.title || '').replace(/"/g, '&quot;')}">
              </div>
              <div class="form-group" style="grid-column:1/-1">
                <label class="form-label">Description</label>
                <textarea class="form-input" id="et_description" style="min-height:80px">${(ticket.description || '').replace(/</g, '&lt;')}</textarea>
              </div>
              <div class="form-group">
                <label class="form-label">Assigned To</label>
                <select class="form-select" id="et_assigned">
                  <option value="">Unassigned</option>
                  ${userOpts}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Days Open</label>
                <input class="form-input" value="${daysOpen}" readonly style="opacity:0.6">
              </div>
              <div class="form-group" style="grid-column:1/-1">
                <label class="form-label">Resolution Notes</label>
                <textarea class="form-input" id="et_resolution" style="min-height:80px">${(ticket.resolution_notes || '').replace(/</g, '&lt;')}</textarea>
              </div>
            </div>

            <div id="etError" style="color:var(--red);font-size:12px;margin-top:8px;min-height:18px"></div>
            <div class="modal-footer">
              <button class="btn btn-outline" onclick="document.getElementById('editTicketModal').remove()">Cancel</button>
              <button class="btn btn-primary" onclick="TicketsMgmt.updateTicket('${ticket.ticket_no}')">Update Ticket</button>
            </div>
          </div>
        </div>`);
    } catch (e) {
      console.error('Edit modal error:', e);
      App.toast('Failed to open edit modal: ' + e.message, 'error');
    }
  },

  async updateTicket(ticketNo) {
    const g = id => document.getElementById(id)?.value?.trim() || '';
    const errEl = document.getElementById('etError');

    try {
      const payload = {
        status: g('et_status'),
        priority: g('et_priority'),
        title: g('et_title'),
        description: g('et_description'),
        assigned_to: g('et_assigned'),
        resolution_notes: g('et_resolution'),
      };
      await App.api('PUT', `/tickets/${ticketNo}`, payload);
      document.getElementById('editTicketModal')?.remove();
      App.toast('Ticket updated successfully', 'success');
      TicketsMgmt.loadTickets(TicketsMgmt._page || 1);
    } catch (e) {
      if (errEl) errEl.textContent = e.message;
    }
  },
};

window.TicketsMgmt = TicketsMgmt;

export default {
  'tickets-management': { render: (c) => TicketsMgmt.renderManagement(c) },
};
