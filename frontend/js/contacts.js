'use strict';

const Contacts = {
  _cache: {},   // id -> contact row (avoids JSON-in-onclick quoting bugs)
  _currentPage: 1,

  async render(container) {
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
            <input type="text" id="cSearch" placeholder="Search name, phone, email…" style="padding:8px; border:1px solid var(--border); border-radius:4px; width:250px"
                   onkeydown="if(event.key==='Enter')Contacts.load()">
            <button onclick="Contacts.showModal(null)" class="btn btn-primary btn-sm">+ Add Customer</button>
            <button onclick="Contacts.importMissing()" class="btn btn-outline btn-sm">Import Missing</button>
          </div>
        </div>
        <table class="data-table" id="contactsTable">
          <thead><tr>
            <th>Customer</th><th>Contact Person</th><th>Mobile</th><th>Email</th>
            <th>City</th><th>State</th><th>SPOC</th><th>Actions</th>
          </tr></thead>
          <tbody><tr><td colspan="8" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
        <div id="pagination" style="text-align:center; padding:20px; color:var(--text-2)"></div>
      </div>`;

    // Load data completeness info and contacts
    await Contacts.loadMissingData();
    Contacts.load();
  },

  async loadMissingData() {
    try {
      const data = await App.api('GET', '/contacts/missing-data');
      if (data) {
        document.getElementById('totalChargers').textContent = data.total_chargers || 0;
        document.getElementById('withContact').textContent = data.with_contact_info || 0;
        document.getElementById('missing').textContent = data.missing || 0;
        document.getElementById('percentage').textContent = `${data.missing_percent || 0}%`;
      }
    } catch (err) {
      console.error('Error loading data completeness:', err);
    }
  },

  async load(page = 1) {
    try {
      Contacts._currentPage = page;
      const q = document.getElementById('cSearch')?.value?.trim();
      let data;
      if (q) {
        const results = await App.api('GET', `/contacts/search?q=${encodeURIComponent(q)}`);
        data = { contacts: Array.isArray(results) ? results : [], total: results.length || 0, limit: 100 };
      } else {
        data = await App.api('GET', `/contacts?page=${page}`);
      }

      if (!data || !data.contacts) return;
      const list = data.contacts;
      Contacts._cache = {};
      list.forEach(c => { Contacts._cache[c.id] = c; });

      const body = list.map(c => `
        <tr>
          <td><strong>${c.customer_name || '—'}</strong></td>
          <td>${c.contact_person || '—'}</td>
          <td>${c.mobile_no || '—'}</td>
          <td>${c.email || '—'}</td>
          <td>${c.city || '—'}</td>
          <td>${c.state || '—'}</td>
          <td>${c.assigned_spoc || '—'}</td>
          <td>
            <div style="display:flex;gap:4px">
              <button class="btn btn-outline btn-sm" onclick="Contacts.showModal(Contacts._cache[${c.id}])">✎</button>
              <button class="btn btn-outline btn-sm" style="color:var(--red)" onclick="Contacts.remove(${c.id})">✕</button>
            </div>
          </td>
        </tr>`).join('');

      const tb = document.querySelector('#contactsTable tbody');
      if (tb) tb.innerHTML = body ||
        '<tr><td colspan="8" style="text-align:center;color:var(--text-3);padding:20px">No contacts found</td></tr>';

      // Pagination
      if (!q && data.total && data.limit && data.total > data.limit) {
        const totalPages = Math.ceil(data.total / data.limit);
        const paginationHtml = Array.from({length: totalPages}, (_, i) => {
          const p = i + 1;
          const active = p === page ? 'style="font-weight:bold"' : '';
          return `<button ${active} onclick="Contacts.load(${p})" style="margin:0 4px; padding:4px 8px; border:1px solid var(--border); background:${p === page ? 'var(--accent)' : 'transparent'}; color:${p === page ? 'white' : 'var(--text-2)'}; border-radius:4px; cursor:pointer">${p}</button>`;
        }).join('');
        document.getElementById('pagination').innerHTML = paginationHtml;
      } else {
        document.getElementById('pagination').innerHTML = '';
      }
    } catch (e) { console.error('Load contacts error:', e); }
  },

  showModal(contact) {
    const existing = document.getElementById('contactModal');
    if (existing) existing.remove();
    const isEdit = !!(contact?.id);
    const g = f => contact?.[f] || '';
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-backdrop open" id="contactModal">
        <div class="modal">
          <div class="modal-header">
            <div class="modal-title">${isEdit ? 'Edit Customer' : 'Add Customer'}</div>
            <button class="modal-close" onclick="document.getElementById('contactModal').remove()">✕</button>
          </div>
          <div class="form-grid-2">
            <div class="form-group"><label class="form-label">Customer Name *</label><input class="form-input" id="ct_customer" value="${g('customer_name')}"></div>
            <div class="form-group"><label class="form-label">Contact Person</label><input class="form-input" id="ct_person" value="${g('contact_person')}"></div>
            <div class="form-group"><label class="form-label">Designation</label><input class="form-input" id="ct_desig" value="${g('designation')}"></div>
            <div class="form-group"><label class="form-label">Mobile No</label><input class="form-input" id="ct_mobile" value="${g('mobile_no')}"></div>
            <div class="form-group"><label class="form-label">Email</label><input class="form-input" id="ct_email" value="${g('email')}"></div>
            <div class="form-group"><label class="form-label">City</label><input class="form-input" id="ct_city" value="${g('city')}"></div>
            <div class="form-group"><label class="form-label">State</label><input class="form-input" id="ct_state" value="${g('state')}"></div>
            <div class="form-group"><label class="form-label">Customer Type</label>
              <select class="form-input" id="ct_type">
                <option value="">—</option>
                <option value="Individual" ${g('customer_type') === 'Individual' ? 'selected' : ''}>Individual</option>
                <option value="Business" ${g('customer_type') === 'Business' ? 'selected' : ''}>Business</option>
                <option value="OEM" ${g('customer_type') === 'OEM' ? 'selected' : ''}>OEM</option>
                <option value="Partner" ${g('customer_type') === 'Partner' ? 'selected' : ''}>Partner</option>
              </select>
            </div>
            <div class="form-group"><label class="form-label">Assigned SPOC</label><input class="form-input" id="ct_spoc" value="${g('assigned_spoc')}"></div>
            <div class="form-group"><label class="form-label">Preferred Contact</label>
              <select class="form-input" id="ct_pref">
                <option value="">—</option>
                <option value="Call" ${g('preferred_contact_method') === 'Call' ? 'selected' : ''}>Call</option>
                <option value="Email" ${g('preferred_contact_method') === 'Email' ? 'selected' : ''}>Email</option>
                <option value="WhatsApp" ${g('preferred_contact_method') === 'WhatsApp' ? 'selected' : ''}>WhatsApp</option>
              </select>
            </div>
          </div>
          <div class="form-group"><label class="form-label">Remarks</label><textarea class="form-input" id="ct_remarks" style="resize:vertical; min-height:80px">${g('remarks')}</textarea></div>
          <div id="ctError" style="color:var(--red);font-size:12px;margin-top:8px;min-height:18px"></div>
          <div class="modal-footer">
            <button class="btn btn-outline" onclick="document.getElementById('contactModal').remove()">Cancel</button>
            <button class="btn btn-primary" onclick="Contacts.save(${isEdit ? contact.id : 'null'})">${isEdit ? 'Update' : 'Create'}</button>
          </div>
        </div>
      </div>`);
  },

  async save(id) {
    const g = i => document.getElementById(i)?.value?.trim() || '';
    const errEl = document.getElementById('ctError');
    const payload = {
      customer_name: g('ct_customer'), contact_person: g('ct_person'), designation: g('ct_desig'),
      mobile_no: g('ct_mobile'), email: g('ct_email'), city: g('ct_city'), state: g('ct_state'),
      customer_type: g('ct_type'), assigned_spoc: g('ct_spoc'),
      preferred_contact_method: g('ct_pref'), remarks: g('ct_remarks'),
    };
    if (!payload.customer_name) { errEl.textContent = 'Customer name required'; return; }
    try {
      if (id) await App.api('PUT', `/contacts/${id}`, payload);
      else    await App.api('POST', '/contacts', payload);
      document.getElementById('contactModal').remove();
      App.toast(id ? 'Contact updated' : 'Contact created', 'success');
      await Contacts.loadMissingData();
      Contacts.load();
    } catch (e) { errEl.textContent = e.message; }
  },

  async remove(id) {
    if (!confirm('Delete this contact?')) return;
    try {
      await App.api('DELETE', `/contacts/${id}`);
      App.toast('Contact deleted', 'success');
      await Contacts.loadMissingData();
      Contacts.load();
    } catch (e) { alert(e.message); }
  },

  async importMissing() {
    if (!confirm('Import missing customers from charger master?\nThis will create stub records for chargers without contact info.')) return;
    try {
      const result = await App.api('POST', '/contacts/import-from-chargers');
      App.toast(`Imported ${result.imported || 0} customers`, 'success');
      await Contacts.loadMissingData();
      Contacts.load();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },
};

window.Contacts = Contacts;
export default { 'contacts': { render: (c) => Contacts.render(c) } };
