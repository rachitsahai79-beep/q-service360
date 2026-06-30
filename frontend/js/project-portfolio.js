'use strict';

// ── HELPERS ────────────────────────────────────────────────────────────────

function statusPill(status) {
  const map = {
    'Active': 'green', 'Completed': 'green',
    'On Hold': 'amber', 'Delayed': 'amber',
    'Not Started': 'blue',
    'Cancelled': 'slate',
  };
  const cls = map[status] || 'slate';
  return `<span class="pill pill-${cls}"><span class="pill-dot"></span>${status || '—'}</span>`;
}

function tierBadge(tier) {
  const map = { 'Tier 1': 'badge-red', 'Tier 2': 'badge-amber', 'Tier 3': 'badge-blue' };
  return `<span class="badge ${map[tier] || 'badge-blue'}">${tier || '—'}</span>`;
}

function progressBar(pct) {
  const p = Math.min(100, Math.max(0, Number(pct) || 0));
  const color = p >= 80 ? 'var(--green)' : p >= 40 ? 'var(--accent)' : 'var(--amber)';
  return `
    <div style="display:flex;align-items:center;gap:8px">
      <div style="flex:1;height:6px;background:var(--card-border);border-radius:3px;overflow:hidden">
        <div style="width:${p}%;height:100%;background:${color};border-radius:3px;transition:width .3s"></div>
      </div>
      <span style="font-size:10px;color:var(--text-3);min-width:28px">${p}%</span>
    </div>`;
}

// ── PROJECT PORTFOLIO MODULE ────────────────────────────────────────────────
const PP = {

  // ── DASHBOARD ────────────────────────────────────────────────────────────
  async renderDashboard(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div>
          <div class="page-title">Project Portfolio</div>
          <div class="page-desc">Initiative overview across all departments</div>
        </div>
        <button class="btn btn-primary btn-sm" onclick="PP._editProject=null;App.navigate('pp-intake')">+ New Initiative</button>
      </div>
      <div class="kpi-grid" id="ppKpi">
        ${Array(6).fill('<div class="kpi-card"><div class="kpi-label">Loading…</div><div class="kpi-value kv-slate">—</div></div>').join('')}
      </div>
      <div class="card" style="overflow:visible">
        <div class="card-header">
          <div class="card-title">Active Projects</div>
          <span id="ppProjCount" class="badge badge-blue">—</span>
        </div>
        <table class="data-table" id="ppProjTable">
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>Project ID</th><th>Name</th><th>Owner</th><th>Tier</th>
            <th>Status</th><th>Progress</th><th>Target End</th><th>Next Milestone</th>
          </tr></thead>
          <tbody><tr><td colspan="9" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;

    const [dash, projects] = await Promise.all([
      App.api('GET', '/projects/dashboard'),
      App.api('GET', '/projects'),
    ]);

    if (dash) {
      document.getElementById('ppKpi').innerHTML = `
        <div class="kpi-card"><div class="kpi-label">Total Projects</div><div class="kpi-value kv-blue">${dash.total_projects}</div></div>
        <div class="kpi-card"><div class="kpi-label">Active</div><div class="kpi-value kv-green">${dash.active_projects}</div></div>
        <div class="kpi-card"><div class="kpi-label">Delayed</div><div class="kpi-value kv-red">${dash.delayed_projects}</div></div>
        <div class="kpi-card"><div class="kpi-label">On Hold</div><div class="kpi-value kv-amber">${dash.on_hold_projects}</div></div>
        <div class="kpi-card"><div class="kpi-label">Completed</div><div class="kpi-value kv-slate">${dash.completed_projects}</div></div>
        <div class="kpi-card"><div class="kpi-label">Milestones Due</div><div class="kpi-value kv-amber">${dash.milestones_due_soon}</div><div class="kpi-sub">Within 14 days</div></div>`;
    }

    if (projects) {
      const active = projects.filter(p => !['Cancelled','Completed'].includes(p.status));
      const cntEl = document.getElementById('ppProjCount');
      if (cntEl) cntEl.textContent = `${active.length} projects`;
      const rsColor = { 'Active':'green','Delayed':'red','On Hold':'amber','Not Started':'blue','Completed':'slate' };
      const tbody = active.map(p => `
        <tr style="position:relative;cursor:pointer" onclick="PP._currentProject='${p.project_id}';PP._editProject='${p.project_id}';App.navigate('pp-tracker')">
          <td class="row-status-cell"><div class="row-status-bar rs-${rsColor[p.status]||'slate'}"></div></td>
          <td><strong>${p.project_id}</strong></td>
          <td>${p.project_name}</td>
          <td>${p.owner || '—'}</td>
          <td>${tierBadge(p.tier)}</td>
          <td>${statusPill(p.status)}</td>
          <td style="min-width:120px">${progressBar(p.progress_percent)}</td>
          <td>${p.project_target_end_date || '—'}</td>
          <td style="font-size:11px;color:var(--text-3)">${p.next_milestone || '—'}</td>
        </tr>`).join('');
      const tbodyEl = document.querySelector('#ppProjTable tbody');
      if (tbodyEl) tbodyEl.innerHTML = tbody ||
        '<tr><td colspan="9" style="text-align:center;color:var(--text-3);padding:20px">No active projects — click + New Initiative to start</td></tr>';
    }
  },

  // ── INTAKE FORM ───────────────────────────────────────────────────────────
  async renderIntake(container) {
    const pid = PP._editProject || null;
    let existing = null;
    if (pid) {
      existing = await App.api('GET', `/projects/${pid}`);
    }
    const isEdit = !!existing;
    const g = (field) => existing?.[field] ?? '';

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">${isEdit ? 'Update Initiative' : 'New Initiative'}</div>
        <div class="page-desc">${isEdit ? 'Editing ' + pid : 'Create a new project portfolio initiative'}</div>
      </div>
      <div class="card card-body" style="max-width:800px">
        <div class="form-grid-2">
          <div class="form-group">
            <label class="form-label">Project ID *</label>
            <input class="form-input" id="pi_id" placeholder="e.g. PRJ-001"
                   value="${g('project_id')}" ${isEdit ? 'readonly style="opacity:.6"' : ''}>
          </div>
          <div class="form-group">
            <label class="form-label">Project Name *</label>
            <input class="form-input" id="pi_name" placeholder="Initiative name" value="${g('project_name')}">
          </div>
          <div class="form-group">
            <label class="form-label">Owner</label>
            <input class="form-input" id="pi_owner" placeholder="Project owner" value="${g('owner')}">
          </div>
          <div class="form-group">
            <label class="form-label">Department / Group</label>
            <select class="form-select" id="pi_dept">
              <option value="">Select</option>
              ${['Service','Production','NOC','CMC','Commercial','Transformation','Engineering','Operations'].map(d =>
                `<option ${g('group_dept')===d?'selected':''}>${d}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Tier</label>
            <select class="form-select" id="pi_tier">
              ${['Tier 1','Tier 2','Tier 3'].map(t =>
                `<option ${g('tier')===t?'selected':''}>${t}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Status</label>
            <select class="form-select" id="pi_status">
              ${['Not Started','Active','On Hold','Delayed','Completed','Cancelled'].map(s =>
                `<option ${g('status')===s?'selected':''}>${s}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Start Date</label>
            <input class="form-input" type="date" id="pi_start" value="${g('project_start_date')}">
          </div>
          <div class="form-group">
            <label class="form-label">Target End Date</label>
            <input class="form-input" type="date" id="pi_end" value="${g('project_target_end_date')}">
          </div>
          <div class="form-group">
            <label class="form-label">Benefit Type</label>
            <select class="form-select" id="pi_benefit">
              <option value="">Select</option>
              ${['Revenue','Cost Saving','Cost Avoidance','Compliance','Customer Experience','Governance'].map(b =>
                `<option ${g('benefit_type')===b?'selected':''}>${b}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Progress (%)</label>
            <input class="form-input" type="number" min="0" max="100" id="pi_progress"
                   value="${g('progress_percent') || 0}">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Business Objective</label>
          <textarea class="form-input form-textarea" id="pi_objective" rows="3"
                    placeholder="Why does this project exist?">${g('business_objective')}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label">Risk Notes</label>
          <textarea class="form-input form-textarea" id="pi_risks" rows="2"
                    placeholder="Current risks and mitigation">${g('risk_notes')}</textarea>
        </div>
        <div id="piError" style="color:var(--red);font-size:12px;margin-bottom:12px;min-height:18px"></div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn btn-primary" onclick="PP.saveIntake(${isEdit})">
            ${isEdit ? '✓ Update Initiative' : '+ Create Initiative'}
          </button>
          <button class="btn btn-outline" onclick="App.navigate('pp-dashboard')">Cancel</button>
          ${isEdit ? `<button class="btn btn-outline" onclick="App.navigate('pp-milestones')">View Milestones →</button>` : ''}
        </div>
      </div>`;
  },

  async saveIntake(isEdit) {
    const g     = id => document.getElementById(id)?.value?.trim() || '';
    const errEl = document.getElementById('piError');
    const payload = {
      project_id:              g('pi_id'),
      project_name:            g('pi_name'),
      owner:                   g('pi_owner'),
      group_dept:              g('pi_dept'),
      tier:                    g('pi_tier'),
      status:                  g('pi_status'),
      project_start_date:      g('pi_start'),
      project_target_end_date: g('pi_end'),
      benefit_type:            g('pi_benefit'),
      progress_percent:        Number(g('pi_progress')) || 0,
      business_objective:      g('pi_objective'),
      risk_notes:              g('pi_risks'),
    };
    if (!payload.project_id)   { errEl.textContent = 'Project ID is required';   return; }
    if (!payload.project_name) { errEl.textContent = 'Project Name is required'; return; }
    try {
      await App.api('POST', '/projects', payload);
      PP._currentProject = payload.project_id;
      PP._editProject    = payload.project_id;
      App.navigate('pp-milestones');
    } catch (e) {
      errEl.textContent = e.message;
    }
  },

  // ── PROJECT TRACKER ───────────────────────────────────────────────────────
  async renderTracker(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div>
          <div class="page-title">Project Tracker</div>
          <div class="page-desc">All initiatives — click Edit to update or Milestones to manage</div>
        </div>
        <div style="display:flex;gap:8px">
          <select class="form-select" id="ptStatusFilter" style="width:140px" onchange="PP.loadTracker()">
            <option value="">All Status</option>
            ${['Active','Not Started','On Hold','Delayed','Completed'].map(s=>`<option>${s}</option>`).join('')}
          </select>
          <button class="btn btn-primary btn-sm" onclick="PP._editProject=null;App.navigate('pp-intake')">+ New</button>
        </div>
      </div>
      <div class="card" style="overflow:visible">
        <div class="card-header">
          <div class="card-title">All Projects</div>
          <span id="ptCount" class="badge badge-blue">—</span>
        </div>
        <table class="data-table" id="ptTable">
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>ID</th><th>Name</th><th>Owner</th><th>Dept</th><th>Tier</th>
            <th>Status</th><th>Progress</th><th>Start</th><th>Target End</th><th>Actions</th>
          </tr></thead>
          <tbody><tr><td colspan="11" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    PP.loadTracker();
  },

  async loadTracker() {
    const status = document.getElementById('ptStatusFilter')?.value || '';
    const url    = status ? `/projects?status=${encodeURIComponent(status)}` : '/projects';
    const rows   = await App.api('GET', url);
    if (!rows) return;
    const cntEl = document.getElementById('ptCount');
    if (cntEl) cntEl.textContent = `${rows.length} projects`;
    const rsColor = { 'Active':'green','Delayed':'red','On Hold':'amber','Not Started':'blue','Completed':'slate','Cancelled':'slate' };
    const tbody = rows.map(p => `
      <tr>
        <td class="row-status-cell"><div class="row-status-bar rs-${rsColor[p.status]||'slate'}"></div></td>
        <td><strong>${p.project_id}</strong></td>
        <td>${p.project_name}</td>
        <td>${p.owner || '—'}</td>
        <td>${p.group_dept || '—'}</td>
        <td>${tierBadge(p.tier)}</td>
        <td>${statusPill(p.status)}</td>
        <td style="min-width:120px">${progressBar(p.progress_percent)}</td>
        <td>${p.project_start_date || '—'}</td>
        <td>${p.project_target_end_date || '—'}</td>
        <td>
          <div style="display:flex;gap:4px">
            <button class="btn btn-outline btn-sm" onclick="PP._editProject='${p.project_id}';App.navigate('pp-intake')">✎ Edit</button>
            <button class="btn btn-outline btn-sm" onclick="PP._currentProject='${p.project_id}';App.navigate('pp-milestones')">Milestones</button>
          </div>
        </td>
      </tr>`).join('');
    const tbodyEl = document.querySelector('#ptTable tbody');
    if (tbodyEl) tbodyEl.innerHTML = tbody ||
      '<tr><td colspan="11" style="text-align:center;color:var(--text-3);padding:20px">No projects found</td></tr>';
  },

  // ── MILESTONES ────────────────────────────────────────────────────────────
  async renderMilestones(container) {
    const pid = PP._currentProject;
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div>
          <div class="page-title">Milestones${pid ? ' — ' + pid : ''}</div>
          <div class="page-desc">Project milestones with dates, status and delay tracking</div>
        </div>
        <div style="display:flex;gap:8px">
          ${pid ? `<button class="btn btn-outline btn-sm" onclick="PP._editProject='${pid}';App.navigate('pp-intake')">✎ Edit Project</button>` : ''}
          <button class="btn btn-primary btn-sm" onclick="PP.showMilestoneModal(null)">+ Add Milestone</button>
        </div>
      </div>
      ${!pid ? `<div style="color:var(--text-3);padding:20px">Select a project from the Project Tracker first.</div>` : ''}
      <div class="card" id="msCard" ${!pid ? 'style="display:none"' : ''}>
        <div class="card-header">
          <div class="card-title">Milestone Plan</div>
          <span id="msCount" class="badge badge-blue">—</span>
        </div>
        <table class="data-table" id="msTable">
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>Milestone</th><th>Owner</th><th>Start</th>
            <th>Target End</th><th>Revised End</th><th>Status</th><th>Delay</th><th>Actions</th>
          </tr></thead>
          <tbody><tr><td colspan="9" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    if (pid) PP.loadMilestones(pid);
  },

  async loadMilestones(pid) {
    const rows = await App.api('GET', `/projects/${pid}/milestones`);
    if (!rows) return;
    // Cache milestones by id so onclick can reference safely (avoids JSON-in-HTML-attr quoting bugs)
    if (!PP._msCache) PP._msCache = {};
    rows.forEach(ms => { PP._msCache[ms.milestone_id] = ms; });
    const cntEl = document.getElementById('msCount');
    if (cntEl) cntEl.textContent = `${rows.length} milestones`;
    const rsColor = { 'Done':'green','Completed':'green','In Progress':'amber','Delayed':'red','Not Started':'blue','Cancelled':'slate' };
    const tbody = rows.map(ms => `
      <tr>
        <td class="row-status-cell"><div class="row-status-bar rs-${rsColor[ms.status]||'blue'}"></div></td>
        <td><strong>${ms.milestone_name}</strong><br><span style="font-size:10px;color:var(--text-3)">${ms.milestone_id}</span></td>
        <td>${ms.owner || '—'}</td>
        <td>${ms.start_date || '—'}</td>
        <td>${ms.target_end_date || '—'}</td>
        <td>${ms.revised_end_date || '—'}</td>
        <td>${statusPill(ms.status)}</td>
        <td>${ms.delay_days > 0
          ? `<span style="color:var(--red);font-weight:600">+${ms.delay_days}d</span>`
          : '<span style="color:var(--green)">On track</span>'}</td>
        <td><button class="btn btn-outline btn-sm" onclick="PP.showMilestoneModal(PP._msCache['${ms.milestone_id}'])">✎ Edit</button></td>
      </tr>`).join('');
    const tbodyEl = document.querySelector('#msTable tbody');
    if (tbodyEl) tbodyEl.innerHTML = tbody ||
      '<tr><td colspan="9" style="text-align:center;color:var(--text-3);padding:20px">No milestones yet — click + Add Milestone</td></tr>';
  },

  showMilestoneModal(prefill) {
    const existing = document.getElementById('msModal');
    if (existing) existing.remove();
    const pid  = PP._currentProject || '';
    const g    = f => prefill?.[f] || '';
    const isEdit = !!(prefill?.milestone_id);
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-backdrop open" id="msModal">
        <div class="modal">
          <div class="modal-header">
            <div class="modal-title">${isEdit ? 'Edit Milestone' : 'Add Milestone'}</div>
            <button class="modal-close" onclick="document.getElementById('msModal').remove()">✕</button>
          </div>
          <div class="form-grid-2">
            <div class="form-group" style="grid-column:1/-1">
              <label class="form-label">Milestone Name *</label>
              <input class="form-input" id="ms_name" value="${g('milestone_name')}" placeholder="e.g. Design Complete">
            </div>
            <div class="form-group">
              <label class="form-label">Owner</label>
              <input class="form-input" id="ms_owner" value="${g('owner')}">
            </div>
            <div class="form-group">
              <label class="form-label">Status</label>
              <select class="form-select" id="ms_status">
                ${['Not Started','In Progress','Done','Delayed','Cancelled'].map(s =>
                  `<option ${g('status')===s?'selected':''}>${s}</option>`
                ).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Start Date</label>
              <input class="form-input" type="date" id="ms_start" value="${g('start_date')}">
            </div>
            <div class="form-group">
              <label class="form-label">Target End Date</label>
              <input class="form-input" type="date" id="ms_target" value="${g('target_end_date')}">
            </div>
            <div class="form-group">
              <label class="form-label">Revised End Date</label>
              <input class="form-input" type="date" id="ms_revised" value="${g('revised_end_date')}">
            </div>
            <div class="form-group">
              <label class="form-label">Actual End Date</label>
              <input class="form-input" type="date" id="ms_actual" value="${g('actual_end_date')}">
            </div>
          </div>
          <div id="msError" style="color:var(--red);font-size:12px;margin-top:8px;min-height:18px"></div>
          <div class="modal-footer">
            <button class="btn btn-outline" onclick="document.getElementById('msModal').remove()">Cancel</button>
            <button class="btn btn-primary" onclick="PP.saveMilestone('${g('milestone_id')}')">Save Milestone</button>
          </div>
        </div>
      </div>`);
  },

  async saveMilestone(existingId) {
    const g     = id => document.getElementById(id)?.value?.trim() || '';
    const errEl = document.getElementById('msError');
    const pid   = PP._currentProject;
    if (!g('ms_name')) { errEl.textContent = 'Milestone Name is required'; return; }
    const payload = {
      project_id:       pid,
      milestone_name:   g('ms_name'),
      owner:            g('ms_owner'),
      status:           g('ms_status'),
      start_date:       g('ms_start'),
      target_end_date:  g('ms_target'),
      revised_end_date: g('ms_revised'),
      actual_end_date:  g('ms_actual'),
    };
    if (existingId) payload.milestone_id = existingId;
    try {
      await App.api('POST', `/projects/${pid}/milestones`, payload);
      document.getElementById('msModal').remove();
      PP.loadMilestones(pid);
    } catch (e) {
      errEl.textContent = e.message;
    }
  },

  // ── STATUS TRACKER ────────────────────────────────────────────────────────
  async renderStatusTracker(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">Status Tracker</div>
        <div class="page-desc">Project-level status with next milestone and delay indicators</div>
      </div>
      <div class="card">
        <div class="card-header">
          <div class="card-title">All Active Projects</div>
          <button class="btn btn-outline btn-sm" onclick="PP.loadStatusTracker()">↻ Refresh</button>
        </div>
        <table class="data-table" id="stTable">
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>ID</th><th>Project</th><th>Owner</th><th>Status</th>
            <th>Progress</th><th>Start Date</th><th>Target End</th>
            <th>Next Milestone</th><th>MS Start</th><th>Delay</th>
          </tr></thead>
          <tbody><tr><td colspan="11" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    PP.loadStatusTracker();
  },

  async loadStatusTracker() {
    const rows = await App.api('GET', '/projects/status-tracker');
    if (!rows) return;
    const rsColor = { 'Active':'green','Delayed':'red','On Hold':'amber','Not Started':'blue' };
    const tbody = rows.map(r => `
      <tr style="cursor:pointer" onclick="PP._currentProject='${r.project_id}';App.navigate('pp-milestones')">
        <td class="row-status-cell"><div class="row-status-bar rs-${rsColor[r.status]||'slate'}"></div></td>
        <td><strong>${r.project_id}</strong></td>
        <td>${r.project_name}</td>
        <td>${r.owner || '—'}</td>
        <td>${statusPill(r.status)}</td>
        <td style="min-width:120px">${progressBar(r.progress_percent)}</td>
        <td>${r.project_start_date || '—'}</td>
        <td>${r.project_target_end_date || '—'}</td>
        <td style="color:var(--accent);font-size:11.5px">${r.next_milestone || '—'}</td>
        <td>${r.next_milestone_start || '—'}</td>
        <td>${r.delay_days > 0
          ? `<span style="color:var(--red);font-weight:700">+${r.delay_days}d late</span>`
          : '<span style="color:var(--green);font-size:11px">On track</span>'}</td>
      </tr>`).join('');
    const tbodyEl = document.querySelector('#stTable tbody');
    if (tbodyEl) tbodyEl.innerHTML = tbody ||
      '<tr><td colspan="11" style="text-align:center;color:var(--text-3);padding:20px">No active projects</td></tr>';
  },

  // ── GANTT ROADMAP ─────────────────────────────────────────────────────────
  async renderGantt(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">Roadmap Gantt</div>
        <div class="page-desc">Month-wise project bars — actual start to end month only</div>
      </div>
      <div id="ganttWrap">
        <div style="color:var(--text-3);padding:40px;text-align:center">Loading…</div>
      </div>`;
    const projects = await App.api('GET', '/projects');
    if (!projects) return;
    const active = projects.filter(p => p.project_start_date && p.project_target_end_date && p.status !== 'Cancelled');
    if (!active.length) {
      document.getElementById('ganttWrap').innerHTML =
        '<div style="color:var(--text-3);padding:40px;text-align:center">No projects with start/end dates</div>';
      return;
    }
    PP._renderGanttChart(active);
  },

  _renderGanttChart(projects) {
    const allDates = projects.flatMap(p => [p.project_start_date, p.project_target_end_date]).filter(Boolean);
    const minYM = allDates.reduce((a, b) => a < b ? a : b).slice(0, 7);
    const maxYM = allDates.reduce((a, b) => a > b ? a : b).slice(0, 7);

    const months = [];
    let [y, m] = minYM.split('-').map(Number);
    const [ey, em] = maxYM.split('-').map(Number);
    while (y < ey || (y === ey && m <= em)) {
      months.push(`${y}-${String(m).padStart(2,'0')}`);
      m++; if (m > 12) { m = 1; y++; }
    }

    const colW   = 80;
    const rowH   = 44;
    const labelW = 200;
    const totalW = labelW + months.length * colW;

    const monthHeaders = months.map(mo => {
      const [my, mm] = mo.split('-');
      const label = new Date(Number(my), Number(mm)-1, 1)
        .toLocaleString('default', {month:'short', year:'2-digit'});
      return `<div style="width:${colW}px;text-align:center;font-size:10px;font-weight:700;
                            color:var(--text-3);border-right:1px solid var(--card-border);
                            padding:6px 0;flex-shrink:0">${label}</div>`;
    }).join('');

    const rows = projects.map(p => {
      const startYM  = (p.project_start_date || '').slice(0,7);
      const endYM    = (p.project_target_end_date || '').slice(0,7);
      const startIdx = months.indexOf(startYM);
      const endIdx   = months.indexOf(endYM);
      if (startIdx < 0 || endIdx < 0) return '';
      const left  = startIdx * colW;
      const width = Math.max(colW, (endIdx - startIdx + 1) * colW);
      const bgMap = {'Active':'#2563eb','Delayed':'#ef4444','On Hold':'#f59e0b',
                     'Completed':'#10b981','Not Started':'#94a3b8'};
      const bg = bgMap[p.status] || '#94a3b8';

      const msData = (PP._milestoneCache && PP._milestoneCache[p.project_id]) || [];
      const flags  = msData.map(ms => {
        const msYM = (ms.target_end_date||'').slice(0,7);
        const mIdx = months.indexOf(msYM);
        if (mIdx < 0) return '';
        const flagLeft = mIdx * colW + colW/2 - 5;
        return `<div title="${ms.milestone_name}"
                     style="position:absolute;top:-4px;left:${flagLeft}px;
                            width:10px;height:10px;background:#f59e0b;
                            border-radius:50%;border:2px solid var(--card-bg);cursor:pointer"></div>`;
      }).join('');

      return `
        <div style="display:flex;align-items:center;height:${rowH}px;border-bottom:1px solid var(--card-border2)">
          <div style="width:${labelW}px;flex-shrink:0;padding:0 10px;font-size:11.5px;
                       overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
            <strong>${p.project_id}</strong><br>
            <span style="font-size:10px;color:var(--text-3)">${p.project_name}</span>
          </div>
          <div style="position:relative;flex:1;height:${rowH}px">
            <div style="position:absolute;top:10px;left:${left}px;width:${width}px;height:24px;
                         background:${bg};opacity:.85;border-radius:4px;
                         display:flex;align-items:center;justify-content:space-between;padding:0 8px">
              <span style="font-size:9px;font-weight:700;color:#fff">START</span>
              <span style="font-size:9px;color:rgba(255,255,255,.8)">${p.project_name.slice(0,20)}</span>
              <span style="font-size:9px;font-weight:700;color:#fff">END</span>
            </div>
            ${flags}
          </div>
        </div>`;
    }).join('');

    document.getElementById('ganttWrap').innerHTML = `
      <div style="overflow-x:auto">
        <div style="min-width:${totalW}px;background:var(--card-bg);
                     border:1px solid var(--card-border);border-radius:10px;overflow:hidden">
          <div style="display:flex;border-bottom:2px solid var(--card-border)">
            <div style="width:${labelW}px;flex-shrink:0;padding:8px 10px;
                         font-size:10px;font-weight:700;color:var(--text-3)">PROJECT</div>
            ${monthHeaders}
          </div>
          ${rows || '<div style="padding:20px;color:var(--text-3);text-align:center">No projects with valid date ranges</div>'}
        </div>
      </div>
      <div style="margin-top:10px;font-size:11px;color:var(--text-3)">
        ● Amber dots = milestone target dates &nbsp;|&nbsp; Bar = project duration start→end
      </div>`;
  },

  // ── QUARTERLY TIMELINE ────────────────────────────────────────────────────
  async renderTimeline(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">Quarterly Timeline</div>
        <div class="page-desc">Active quarters only — based on project and milestone dates</div>
      </div>
      <div id="timelineWrap">
        <div style="color:var(--text-3);padding:40px;text-align:center">Loading…</div>
      </div>`;
    const projects = await App.api('GET', '/projects');
    if (!projects || !projects.length) {
      document.getElementById('timelineWrap').innerHTML =
        '<div style="color:var(--text-3);padding:40px;text-align:center">No projects found</div>';
      return;
    }
    PP._renderTimelineChart(projects.filter(p => p.status !== 'Cancelled'));
  },

  _renderTimelineChart(projects) {
    const quarters = new Set();
    projects.forEach(p => {
      [p.project_start_date, p.project_target_end_date].filter(Boolean).forEach(d => {
        const [y, m] = d.split('-').map(Number);
        quarters.add(`${y}-Q${Math.ceil(m/3)}`);
      });
    });
    const sortedQ = [...quarters].sort();

    if (!sortedQ.length) {
      document.getElementById('timelineWrap').innerHTML =
        '<div style="color:var(--text-3);padding:40px;text-align:center">No projects with dates</div>';
      return;
    }

    const projInQ = (p, qStr) => {
      if (!p.project_start_date || !p.project_target_end_date) return false;
      const [qy, q] = qStr.split('-Q').map(Number);
      const [sy, sm] = p.project_start_date.split('-').map(Number);
      const [ey, em] = p.project_target_end_date.split('-').map(Number);
      const startQ = (sy - 1) * 4 + Math.ceil(sm/3);
      const endQ   = (ey - 1) * 4 + Math.ceil(em/3);
      const thisQ  = (qy - 1) * 4 + q;
      return thisQ >= startQ && thisQ <= endQ;
    };

    const qHeaders = sortedQ.map(q =>
      `<th style="background:var(--sb-active-bg);color:var(--sb-active-text);
                  font-size:11px;font-weight:700;padding:10px 14px;
                  border-bottom:1px solid var(--card-border);text-align:center">${q}</th>`
    ).join('');

    const rows = projects.map(p => {
      const cells = sortedQ.map(q => {
        const active = projInQ(p, q);
        const bgMap  = {'Active':'var(--pill-green-bg)','Delayed':'var(--pill-red-bg)',
                        'On Hold':'var(--pill-amber-bg)','Not Started':'var(--pill-blue-bg)'};
        const bg     = active ? (bgMap[p.status] || 'var(--row-hover)') : 'transparent';
        const label  = active ? (p.status === 'Active' ? '●' : '◐') : '';
        return `<td style="background:${bg};text-align:center;font-size:14px;
                            color:${active?'var(--sb-active-text)':'transparent'}">${label}</td>`;
      }).join('');
      return `
        <tr>
          <td style="font-size:12px;padding:8px 14px;border-bottom:1px solid var(--card-border2)">
            <strong>${p.project_id}</strong><br>
            <span style="font-size:10px;color:var(--text-3)">${p.project_name}</span>
          </td>
          <td style="padding:8px 14px;border-bottom:1px solid var(--card-border2)">${statusPill(p.status)}</td>
          ${cells}
        </tr>`;
    }).join('');

    document.getElementById('timelineWrap').innerHTML = `
      <div style="overflow-x:auto">
        <table class="data-table">
          <thead><tr>
            <th>Project</th><th>Status</th>${qHeaders}
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div style="margin-top:10px;font-size:11px;color:var(--text-3)">
        ● Active &nbsp;|&nbsp; ◐ On Hold / Delayed &nbsp;|&nbsp; Only quarters with activity shown
      </div>`;
  },
};

// ── MODULE STATE ───────────────────────────────────────────────────────────
PP._currentProject = null;
PP._editProject    = null;
PP._milestoneCache = {};

// Pre-load milestone cache for Gantt flags (silent, best-effort)
(async () => {
  try {
    const projects = await App.api('GET', '/projects');
    if (projects) {
      await Promise.all(projects.slice(0, 20).map(async p => {
        const ms = await App.api('GET', `/projects/${p.project_id}/milestones`);
        if (ms) PP._milestoneCache[p.project_id] = ms;
      }));
    }
  } catch { /* silent */ }
})();

window.PP = PP;

// ── PAGE MAP ────────────────────────────────────────────────────────────────
export default {
  'pp-dashboard':  { render: (c) => PP.renderDashboard(c)     },
  'pp-intake':     { render: (c) => PP.renderIntake(c)         },
  'pp-tracker':    { render: (c) => PP.renderTracker(c)        },
  'pp-milestones': { render: (c) => PP.renderMilestones(c)     },
  'pp-status':     { render: (c) => PP.renderStatusTracker(c)  },
  'pp-gantt':      { render: (c) => PP.renderGantt(c)          },
  'pp-timeline':   { render: (c) => PP.renderTimeline(c)       },
};
