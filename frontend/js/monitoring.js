'use strict';

function metricBar(pct, color) {
  const p = Math.min(100, Math.max(0, Number(pct)||0));
  const c = p>80?'var(--red)':p>60?'var(--amber)':(color||'var(--green)');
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
          <div style="margin-bottom:8px"><div style="font-size:11px;color:var(--text-3);margin-bottom:4px">CPU</div><div id="cpuBar">—</div></div>
          <div style="margin-bottom:8px"><div style="font-size:11px;color:var(--text-3);margin-bottom:4px">Memory</div><div id="memBar">—</div></div>
          <div><div style="font-size:11px;color:var(--text-3);margin-bottom:4px">Disk</div><div id="diskBar">—</div></div>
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
    document.getElementById('memBar').innerHTML  = metricBar(data.mem_percent) + `<div style="font-size:10px;color:var(--text-3)">${data.mem_used_gb}GB / ${data.mem_total_gb}GB</div>`;
    document.getElementById('diskBar').innerHTML = metricBar(data.disk_percent) + `<div style="font-size:10px;color:var(--text-3)">${data.disk_used_gb}GB / ${data.disk_total_gb}GB</div>`;
    document.getElementById('fleetSummary').innerHTML = `
      <div class="kpi-card"><div class="kpi-label">NOC Activated</div><div class="kpi-value kv-green">${data.charger_online}</div></div>
      <div class="kpi-card"><div class="kpi-label">Critical Tickets</div><div class="kpi-value kv-red">${data.critical_tickets}</div></div>`;
  },

  async renderAlerts(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div><div class="page-title">Alert Management</div><div class="page-desc">All system alerts and tickets</div></div>
        <div style="display:flex;gap:8px">
          ${['','Open','In Progress','Resolved'].map((s,i)=>
            `<button class="btn btn-sm ${i===0?'btn-primary':'btn-outline'}"
                     onclick="Monitoring.filterAlerts('${s}',this)">${s||'All'}</button>`
          ).join('')}
        </div>
      </div>
      <div class="card" style="overflow:visible">
        <div class="card-header"><div class="card-title">Alerts &amp; Tickets</div><span id="alertCount" class="badge badge-red">—</span></div>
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
    if (cntEl) cntEl.textContent = String(rows.length);
    const rsColor = {'Open':'red','In Progress':'amber','Resolved':'green','Closed':'slate'};
    const tbody = rows.map(t => `
      <tr>
        <td class="row-status-cell"><div class="row-status-bar rs-${rsColor[t.status]||'slate'}"></div></td>
        <td style="font-size:11px"><strong>${t.ticket_no}</strong></td>
        <td style="font-size:12px">${t.title||'—'}</td>
        <td style="font-size:11px;color:var(--text-3)">${t.ocpp_id||'—'}</td>
        <td><span class="badge badge-blue" style="font-size:9px">${t.ticket_type||'General'}</span></td>
        <td><span class="pill pill-${t.priority==='High'?'red':'amber'}"><span class="pill-dot"></span>${t.priority||'Medium'}</span></td>
        <td><span class="pill pill-${rsColor[t.status]||'slate'}"><span class="pill-dot"></span>${t.status}</span></td>
        <td style="font-size:10.5px;color:var(--text-3)">${(t.created_at||'').slice(0,16)}</td>
        <td><div style="display:flex;gap:4px">
          ${t.status==='Open'?`<button class="btn btn-outline btn-sm" onclick="Monitoring.ackTicket('${t.ticket_no}')">Ack</button>`:''}
          ${['Open','In Progress'].includes(t.status)?`<button class="btn btn-primary btn-sm" onclick="Monitoring.resolveTicket('${t.ticket_no}')">Resolve</button>`:''}
        </div></td>
      </tr>`).join('');
    const tbodyEl = document.querySelector('#alertTable tbody');
    if (tbodyEl) tbodyEl.innerHTML = tbody || '<tr><td colspan="9" style="text-align:center;color:var(--text-3);padding:20px">No alerts found</td></tr>';
  },

  filterAlerts(status, btn) {
    document.querySelectorAll('.page-header .btn').forEach(b =>
      b.className = b===btn?'btn btn-sm btn-primary':'btn btn-sm btn-outline');
    Monitoring.loadAlerts(status);
  },

  async ackTicket(ticketNo) {
    await App.api('POST', `/tickets/${ticketNo}/status`, {status:'In Progress',comment:'Acknowledged'});
    Monitoring.loadAlerts('');
  },

  async resolveTicket(ticketNo) {
    await App.api('POST', `/tickets/${ticketNo}/status`, {status:'Resolved',comment:'Resolved'});
    Monitoring.loadAlerts('');
  },
};

window.Monitoring = Monitoring;
export default {
  'mon-overview':   {render:(c)=>Monitoring.renderOverview(c)},
  'mon-alerts':     {render:(c)=>Monitoring.renderAlerts(c)},
  'mon-chargers':   {render:(c)=>Monitoring.renderOverview(c)},
  'mon-infra':      {render:(c)=>Monitoring.renderOverview(c)},
  'mon-perf':       {render:(c)=>Monitoring.renderOverview(c)},
  'mon-containers': {render:(c)=>Monitoring.renderAlerts(c)},
};
