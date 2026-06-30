'use strict';

const Admin = {
  _userModalData: null,
  _catalog: null,
  _permRole: null,

  async _getCatalog() {
    if (!Admin._catalog) Admin._catalog = await App.api('GET', '/admin/permissions/catalog');
    return Admin._catalog;
  },

  async renderUsers(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div><div class="page-title">Users</div><div class="page-desc">Manage user accounts and roles</div></div>
        <button class="btn btn-primary btn-sm" onclick="Admin.showUserModal(null)">+ Add User</button>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">All Users</div><span id="userCount" class="badge badge-blue">—</span></div>
        <table class="data-table" id="usersTable">
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>Name</th><th>Username</th><th>Email</th><th>Role</th>
            <th>Department</th><th>Status</th><th>Last Login</th><th>Actions</th>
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
    if (!Admin._userCache) Admin._userCache = {};
    rows.forEach(u => { Admin._userCache[u.username] = u; });
    const tbody = rows.map(u => `
      <tr>
        <td class="row-status-cell"><div class="row-status-bar rs-${u.status==='Active'?'green':'slate'}"></div></td>
        <td><strong>${u.name||'—'}</strong></td>
        <td>${u.username}</td><td>${u.email}</td>
        <td><span class="badge ${u.role==='Admin'?'badge-red':'badge-blue'}">${u.role}</span></td>
        <td>${u.department||'—'}</td>
        <td><span class="pill pill-${u.status==='Active'?'green':'slate'}"><span class="pill-dot"></span>${u.status}</span></td>
        <td style="font-size:11px;color:var(--text-3)">${(u.last_login||'').slice(0,16)||'Never'}</td>
        <td>
          <div style="display:flex;gap:4px">
            <button class="btn btn-outline btn-sm" onclick="Admin.showUserModal(Admin._userCache['${u.username}'])">✎</button>
            ${u.role!=='Admin'?`<button class="btn btn-outline btn-sm" style="color:var(--red)" onclick="Admin.deactivateUser('${u.username}')">✕</button>`:''}
          </div>
        </td>
      </tr>`).join('');
    const tbodyEl = document.querySelector('#usersTable tbody');
    if (tbodyEl) tbodyEl.innerHTML = tbody || '<tr><td colspan="9" style="text-align:center;color:var(--text-3);padding:20px">No users</td></tr>';
  },

  showUserModal(user) {
    Admin._userModalData = user;
    const existing = document.getElementById('userModal');
    if (existing) existing.remove();
    const isEdit = !!(user?.username);
    const g = f => user?.[f] || '';
    const roles = ['Admin','CMC Manager','PMO Admin','WorkWeave User','Viewer'];
    const curRole = g('role') || 'Viewer';
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-backdrop open" id="userModal">
        <div class="modal">
          <div class="modal-header">
            <div class="modal-title">${isEdit?'Edit User':'Add New User'}</div>
            <button class="modal-close" onclick="document.getElementById('userModal').remove()">✕</button>
          </div>
          <div class="form-grid-2">
            <div class="form-group"><label class="form-label">Name</label><input class="form-input" id="u_name" value="${g('name')}"></div>
            <div class="form-group"><label class="form-label">Username *</label>
              <input class="form-input" id="u_username" value="${g('username')}" ${isEdit?'readonly style="opacity:.6"':''}></div>
            <div class="form-group"><label class="form-label">Email *</label><input class="form-input" id="u_email" value="${g('email')}"></div>
            <div class="form-group"><label class="form-label">Password ${isEdit?'(leave blank to keep)':'*'}</label>
              <input class="form-input" type="password" id="u_pass"></div>
            <div class="form-group"><label class="form-label">Role</label>
              <select class="form-select" id="u_role" onchange="Admin.loadRolePermsPreview(this.value)">${roles.map(r=>`<option ${curRole===r?'selected':''}>${r}</option>`).join('')}</select></div>
            <div class="form-group"><label class="form-label">Department</label><input class="form-input" id="u_dept" value="${g('department')}"></div>
            <div class="form-group"><label class="form-label">Designation</label><input class="form-input" id="u_desig" value="${g('designation')}"></div>
            <div class="form-group"><label class="form-label">Status</label>
              <select class="form-select" id="u_status">${['Active','Inactive'].map(s=>`<option ${g('status')===s?'selected':''}>${s}</option>`).join('')}</select></div>
          </div>
          <div class="form-group" style="margin-top:6px">
            <label class="form-label">Module access (from role)</label>
            <div id="u_perms_preview" style="border:1px solid var(--card-border);border-radius:8px;padding:10px;background:var(--row-hover);font-size:12px;color:var(--text-3)">Loading…</div>
          </div>
          <div id="uError" style="color:var(--red);font-size:12px;margin-top:8px;min-height:18px"></div>
          <div class="modal-footer">
            <button class="btn btn-outline" onclick="document.getElementById('userModal').remove()">Cancel</button>
            <button class="btn btn-primary" onclick="Admin.saveUser(${isEdit})">${isEdit?'Update User':'Create User'}</button>
          </div>
        </div>
      </div>`);
    Admin.loadRolePermsPreview(curRole);
  },

  async loadRolePermsPreview(role) {
    const el = document.getElementById('u_perms_preview');
    if (!el) return;
    if (role === 'Admin') {
      el.innerHTML = '<span class="badge badge-red">ADMIN</span> Full access to every module.';
      return;
    }
    try {
      const [cat, grid] = await Promise.all([
        Admin._getCatalog(),
        App.api('GET', `/admin/roles/${encodeURIComponent(role)}/matrix`),
      ]);
      const rowsHtml = cat.modules.filter(m => m.key !== 'admin').map(m => {
        const p = grid[m.key] || {};
        const acts = cat.actions.filter(a => p[a]);
        if (!acts.length) return '';
        return `<div style="display:flex;align-items:center;gap:8px;padding:3px 0">
          <span style="min-width:130px;color:var(--text-1);font-weight:600">${m.label}</span>
          ${acts.map(a=>`<span class="badge badge-blue" style="font-size:9px">${a}</span>`).join('')}
          <span class="badge" style="font-size:8px;background:var(--card-border);color:var(--text-3)">ROLE</span>
        </div>`;
      }).filter(Boolean).join('');
      el.innerHTML = rowsHtml || 'No module access configured for this role yet. Set it in Roles → Permissions.';
    } catch(e) {
      el.textContent = 'Could not load role permissions.';
    }
  },

  async saveUser(isEdit) {
    const g = id => document.getElementById(id)?.value?.trim()||'';
    const errEl = document.getElementById('uError');
    const payload = {
      username: isEdit?(Admin._userModalData?.username||g('u_username')):g('u_username'),
      name: g('u_name'), email: g('u_email'), role: g('u_role'),
      department: g('u_dept'), designation: g('u_desig'), status: g('u_status'),
    };
    const pass = g('u_pass');
    if (pass) payload.password = pass;
    if (!payload.username) { errEl.textContent='Username required'; return; }
    if (!isEdit && !pass)  { errEl.textContent='Password required for new user'; return; }
    try {
      await App.api('POST', '/admin/users', payload);
      document.getElementById('userModal').remove();
      Admin.loadUsers();
    } catch(e) { errEl.textContent = e.message; }
  },

  async deactivateUser(username) {
    if (!confirm(`Deactivate user "${username}"?`)) return;
    try { await App.api('POST', `/admin/users/${username}/deactivate`, {}); Admin.loadUsers(); }
    catch(e) { alert(e.message); }
  },

  async renderRoles(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div><div class="page-title">Roles</div><div class="page-desc">Manage roles and the modules each role can access</div></div>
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
    if (!Admin._roleCache) Admin._roleCache = {};
    rows.forEach(r => { Admin._roleCache[r.role_name] = r; });
    const tbody = rows.map(r => `
      <tr>
        <td><strong>${r.role_name}</strong></td>
        <td>${r.description||'—'}</td>
        <td>${r.is_protected?'<span class="badge badge-red">Protected</span>':'—'}</td>
        <td><span class="pill pill-${r.status==='Active'?'green':'slate'}"><span class="pill-dot"></span>${r.status}</span></td>
        <td>
          <div style="display:flex;gap:4px">
            <button class="btn btn-outline btn-sm" onclick="Admin.showPermissions('${r.role_name}')">🔑 Permissions</button>
            ${!r.is_protected?`<button class="btn btn-outline btn-sm" onclick="Admin.showRoleModal(Admin._roleCache['${r.role_name}'])">✎ Edit</button>`:''}
          </div>
        </td>
      </tr>`).join('');
    document.querySelector('#rolesTable tbody').innerHTML = tbody;
  },

  async showPermissions(roleName) {
    Admin._permRole = roleName;
    const existing = document.getElementById('permModal');
    if (existing) existing.remove();
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-backdrop open" id="permModal">
        <div class="modal" style="max-width:600px">
          <div class="modal-header">
            <div class="modal-title">Permissions — ${roleName}</div>
            <button class="modal-close" onclick="document.getElementById('permModal').remove()">✕</button>
          </div>
          <div id="permNote" style="font-size:11.5px;color:var(--text-3);margin-bottom:8px"></div>
          <div id="permGridWrap" style="max-height:50vh;overflow:auto">
            <div style="text-align:center;color:var(--text-3);padding:20px">Loading…</div>
          </div>
          <div id="permError" style="color:var(--red);font-size:12px;min-height:18px;margin-top:6px"></div>
          <div class="modal-footer">
            <button class="btn btn-outline" onclick="document.getElementById('permModal').remove()">Cancel</button>
            <button class="btn btn-primary" onclick="Admin.savePermissions()">Save Permissions</button>
          </div>
        </div>
      </div>`);
    try {
      const [cat, grid] = await Promise.all([
        Admin._getCatalog(),
        App.api('GET', `/admin/roles/${encodeURIComponent(roleName)}/matrix`),
      ]);
      const note = document.getElementById('permNote');
      if (roleName === 'Admin' && note)
        note.innerHTML = '⚠ The Admin role always has full access regardless of these settings.';
      const head = `<tr><th style="text-align:left">Module</th>${cat.actions.map(a=>`<th style="text-transform:capitalize">${a}</th>`).join('')}</tr>`;
      const body = cat.modules.map(m => {
        const p = grid[m.key] || {};
        return `<tr>
          <td style="text-align:left;font-weight:600;color:var(--text-1)">${m.label}</td>
          ${cat.actions.map(a=>`<td style="text-align:center"><input type="checkbox" data-mod="${m.key}" data-act="${a}" ${p[a]?'checked':''}></td>`).join('')}
        </tr>`;
      }).join('');
      document.getElementById('permGridWrap').innerHTML =
        `<table class="data-table" id="permGrid"><thead>${head}</thead><tbody>${body}</tbody></table>`;
    } catch(e) {
      document.getElementById('permError').textContent = e.message;
    }
  },

  async savePermissions() {
    const role = Admin._permRole;
    const errEl = document.getElementById('permError');
    const boxes = document.querySelectorAll('#permGrid input[type=checkbox]');
    const byMod = {};
    boxes.forEach(b => {
      const m = b.dataset.mod;
      byMod[m] = byMod[m] || { module:m, can_view:0, can_create:0, can_edit:0, can_delete:0, can_export:0 };
      byMod[m]['can_'+b.dataset.act] = b.checked ? 1 : 0;
    });
    try {
      await App.api('POST', `/admin/roles/${encodeURIComponent(role)}/permissions`, Object.values(byMod));
      document.getElementById('permModal').remove();
      App.toast(`Permissions saved for ${role}`, 'success');
    } catch(e) { if (errEl) errEl.textContent = e.message; }
  },

  showRoleModal(role) {
    const existing = document.getElementById('roleModal');
    if (existing) existing.remove();
    const isEdit = !!(role?.role_name);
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
    const g = id => document.getElementById(id)?.value?.trim()||'';
    const errEl = document.getElementById('rError');
    if (!g('r_name')) { errEl.textContent='Role name required'; return; }
    try {
      await App.api('POST', '/admin/roles', { role_name:g('r_name'), description:g('r_desc'), status:'Active' });
      document.getElementById('roleModal').remove();
      Admin.renderRoles(document.getElementById('pageContent'));
    } catch(e) { errEl.textContent = e.message; }
  },

  async renderAuditLog(container) {
    container.innerHTML = `
      <div class="page-header"><div class="page-title">Audit Log</div><div class="page-desc">All critical system changes</div></div>
      <div class="filter-bar">
        <span class="filter-label">Filter</span>
        <input class="form-input" id="alActor" placeholder="Actor" style="width:130px">
        <select class="form-select" id="alEntity" style="width:150px">
          <option value="">All Entities</option>
          ${['users','charger_master','cmc_payments','projects','project_milestones','tickets'].map(e=>`<option>${e}</option>`).join('')}
        </select>
        <button class="btn btn-primary btn-sm" onclick="Admin.loadAuditLog()">Search</button>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">Recent Changes</div></div>
        <table class="data-table" id="auditTable">
          <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Entity</th><th>Record ID</th><th>Details</th></tr></thead>
          <tbody><tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    Admin.loadAuditLog();
  },

  async loadAuditLog() {
    const actor  = document.getElementById('alActor')?.value||'';
    const entity = document.getElementById('alEntity')?.value||'';
    let url = '/admin/audit-logs?limit=100';
    if (actor)  url += `&actor=${encodeURIComponent(actor)}`;
    if (entity) url += `&entity=${encodeURIComponent(entity)}`;
    const rows = await App.api('GET', url);
    if (!rows) return;
    const tbody = rows.map(r => `
      <tr>
        <td style="font-size:10.5px;color:var(--text-3)">${(r.created_at||'').slice(0,16)}</td>
        <td>${r.actor||'—'}</td>
        <td><span class="badge badge-blue" style="font-size:9px">${r.action||'—'}</span></td>
        <td>${r.entity||'—'}</td>
        <td style="font-size:11px">${r.record_id||'—'}</td>
        <td style="font-size:10.5px;color:var(--text-3);max-width:200px;overflow:hidden;text-overflow:ellipsis">${r.new_value||r.old_value||'—'}</td>
      </tr>`).join('');
    document.querySelector('#auditTable tbody').innerHTML = tbody ||
      '<tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:20px">No records</td></tr>';
  },

  async renderBackup(container) {
    container.innerHTML = `
      <div class="page-header"><div class="page-title">Backup &amp; Restore</div></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;max-width:800px">
        <div class="card card-body">
          <div class="card-title" style="margin-bottom:8px">📥 Download Backup</div>
          <p style="font-size:12px;color:var(--text-3);margin-bottom:14px">Download a ZIP of the database and uploads.</p>
          <a class="btn btn-primary" href="/api/admin/backup" download>↓ Download Backup ZIP</a>
        </div>
        <div class="card card-body">
          <div class="card-title" style="margin-bottom:8px">📤 Restore from Backup</div>
          <p style="font-size:12px;color:var(--text-3);margin-bottom:14px">Upload a backup ZIP. Current DB is pre-backed-up.</p>
          <div class="form-group"><input type="file" id="restoreFile" accept=".zip" class="form-input"></div>
          <button class="btn btn-danger" onclick="Admin.doRestore()">⚠ Restore</button>
          <div id="restoreResult" style="margin-top:12px;font-size:12px"></div>
        </div>
      </div>`;
  },

  async doRestore() {
    const file  = document.getElementById('restoreFile')?.files[0];
    const resEl = document.getElementById('restoreResult');
    if (!file) { resEl.innerHTML='<span style="color:var(--red)">Select a ZIP file first</span>'; return; }
    if (!confirm('This will overwrite the current database. A pre-backup will be created. Continue?')) return;
    const fd = new FormData(); fd.append('file', file);
    resEl.innerHTML = '<span style="color:var(--text-3)">Restoring…</span>';
    try {
      const r = await fetch('/api/admin/restore', { method:'POST', body:fd });
      const d = await r.json();
      resEl.innerHTML = r.ok
        ? `<span style="color:var(--green)">✓ ${d.message}</span>`
        : `<span style="color:var(--red)">${d.error}</span>`;
    } catch(e) { resEl.innerHTML=`<span style="color:var(--red)">${e.message}</span>`; }
  },
};

Admin._userCache = {};
Admin._roleCache = {};
window.Admin = Admin;

export default {
  'admin-users':  { render: (c) => Admin.renderUsers(c)    },
  'admin-roles':  { render: (c) => Admin.renderRoles(c)    },
  'admin-audit':  { render: (c) => Admin.renderAuditLog(c) },
  'admin-backup': { render: (c) => Admin.renderBackup(c)   },
};
