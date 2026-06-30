'use strict';

const UploadCenter = {
  async render(container) {
    container.innerHTML = `
      <div class="page-header"><div class="page-title">Upload Center</div>
        <div class="page-desc">Bulk data uploads for all modules</div></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;max-width:900px">
        <div class="card card-body">
          <div class="card-title" style="margin-bottom:6px">⚡ CMC Combined Upload</div>
          <p style="font-size:12px;color:var(--text-3);margin-bottom:12px">Upload charger master + payment data in one CSV.</p>
          <div class="form-group"><label class="form-label">CSV File</label>
            <input type="file" id="cmcUploadFile" accept=".csv" class="form-input"></div>
          <div style="display:flex;gap:8px">
            <button class="btn btn-primary btn-sm" onclick="UploadCenter.uploadCMC()">↑ Upload</button>
            <a class="btn btn-outline btn-sm" href="/api/cmc/csv-template" download="cmc_template.csv">↓ Template</a>
          </div>
          <div id="cmcUploadResult" style="margin-top:10px;font-size:12px"></div>
        </div>
        <div class="card card-body">
          <div class="card-title" style="margin-bottom:6px">👥 Contacts Upload</div>
          <p style="font-size:12px;color:var(--text-3);margin-bottom:12px">Upload a contacts CSV (matched by customer name).</p>
          <div class="form-group"><label class="form-label">CSV File</label>
            <input type="file" id="contactsUploadFile" accept=".csv" class="form-input"></div>
          <div style="display:flex;gap:8px">
            <button class="btn btn-primary btn-sm" onclick="UploadCenter.uploadContacts()">↑ Upload</button>
            <a class="btn btn-outline btn-sm" href="/api/contacts/csv-template" download="contacts_template.csv">↓ Template</a>
          </div>
          <div id="contactsUploadResult" style="margin-top:10px;font-size:12px"></div>
        </div>
        <div class="card card-body">
          <div class="card-title" style="margin-bottom:6px">💾 Backup &amp; Restore</div>
          <p style="font-size:12px;color:var(--text-3);margin-bottom:12px">Download or restore database backup.</p>
          <div style="display:flex;gap:8px;margin-bottom:10px">
            <a class="btn btn-primary btn-sm" href="/api/admin/backup" download>↓ Download Backup</a>
          </div>
          <div class="form-group"><label class="form-label">Restore from ZIP</label>
            <input type="file" id="restoreUploadFile" accept=".zip" class="form-input"></div>
          <button class="btn btn-danger btn-sm" onclick="UploadCenter.doRestore()">⚠ Restore DB</button>
          <div id="restoreResult" style="margin-top:10px;font-size:12px"></div>
        </div>
      </div>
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
    const file = document.getElementById('cmcUploadFile')?.files[0];
    const resEl = document.getElementById('cmcUploadResult');
    if (!file) { resEl.innerHTML='<span style="color:var(--red)">Select a CSV file first</span>'; return; }
    const fd = new FormData(); fd.append('file', file);
    resEl.innerHTML = '<span style="color:var(--text-3)">Processing…</span>';
    try {
      const r = await fetch('/api/cmc/combined-upload', {method:'POST',body:fd});
      const d = await r.json();
      if (r.ok) {
        resEl.innerHTML = `<span style="color:var(--green)">✓ ${d.success} rows processed, ${d.failed} failed</span>`;
        UploadCenter.loadHistory();
        if (window.App) App.api('POST','/cmc/check-auto-tickets').catch(()=>{});
      } else resEl.innerHTML = `<span style="color:var(--red)">${d.error}</span>`;
    } catch(e) { resEl.innerHTML=`<span style="color:var(--red)">${e.message}</span>`; }
  },

  async uploadContacts() {
    const file = document.getElementById('contactsUploadFile')?.files[0];
    const resEl = document.getElementById('contactsUploadResult');
    if (!file) { resEl.innerHTML='<span style="color:var(--red)">Select a CSV file first</span>'; return; }
    const fd = new FormData(); fd.append('file', file);
    resEl.innerHTML = '<span style="color:var(--text-3)">Processing…</span>';
    try {
      const r = await fetch('/api/contacts/upload-csv', {method:'POST',body:fd});
      const d = await r.json();
      if (r.ok) resEl.innerHTML = `<span style="color:var(--green)">✓ ${d.created} created, ${d.updated} updated, ${d.failed} failed</span>`;
      else resEl.innerHTML = `<span style="color:var(--red)">${d.error}</span>`;
    } catch(e) { resEl.innerHTML=`<span style="color:var(--red)">${e.message}</span>`; }
  },

  async loadHistory() {
    const rows = await App.api('GET', '/cmc/upload-logs');
    if (!rows) return;
    const tbody = rows.map(r=>`
      <tr><td>${r.file_name}</td><td>${r.uploaded_by}</td><td>${r.total_rows}</td>
          <td>${r.success_rows}</td>
          <td>${r.failed_rows>0?`<span style="color:var(--red)">${r.failed_rows}</span>`:'0'}</td>
          <td style="font-size:11px;color:var(--text-3)">${r.uploaded_at}</td></tr>`).join('');
    const tbodyEl = document.querySelector('#uploadHistTable tbody');
    if (tbodyEl) tbodyEl.innerHTML = tbody || '<tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:16px">No uploads yet</td></tr>';
  },

  async doRestore() {
    const file = document.getElementById('restoreUploadFile')?.files[0];
    const resEl = document.getElementById('restoreResult');
    if (!file) { resEl.innerHTML='<span style="color:var(--red)">Select a ZIP file first</span>'; return; }
    if (!confirm('This will overwrite the current database. Continue?')) return;
    const fd = new FormData(); fd.append('file', file);
    resEl.innerHTML = '<span style="color:var(--text-3)">Restoring…</span>';
    try {
      const r = await fetch('/api/admin/restore',{method:'POST',body:fd});
      const d = await r.json();
      resEl.innerHTML = r.ok ? `<span style="color:var(--green)">✓ ${d.message}</span>` : `<span style="color:var(--red)">${d.error}</span>`;
    } catch(e) { resEl.innerHTML=`<span style="color:var(--red)">${e.message}</span>`; }
  },
};

window.UploadCenter = UploadCenter;
export default { 'upload-center': { render: (c) => UploadCenter.render(c) } };
