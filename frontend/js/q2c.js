'use strict';

const Q2C = {
  _q: {}, _po: {}, _inv: {}, _me: null,

  fmt(n) { return '₹' + (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }); },
  pill(s) {
    const m = { Draft:'slate', Submitted:'blue', Negotiating:'amber', Approved:'green', Rejected:'red',
                Received:'blue', Validated:'amber', Accepted:'green',
                Generated:'slate', Sent:'blue', Raised:'blue', Partial:'amber', Paid:'green', Overdue:'red' };
    return `<span class="pill pill-${m[s]||'slate'}"><span class="pill-dot"></span>${s||'—'}</span>`;
  },
  pdf(url) { window.open(url, '_blank'); },

  _confBadge(level) {
    if (!level || level === 'none') {
      if (level === 'none') return '<span title="Not auto-read" style="margin-left:6px;font-size:9px;color:#fff;background:#94a3b8;border-radius:8px;padding:1px 6px">not read</span>';
      return '';
    }
    const m = { high: ['#10b981', 'high'], medium: ['#f59e0b', 'medium'], low: ['#94a3b8', 'low'] };
    const [col, txt] = m[level] || m.low;
    return `<span title="Confidence: ${txt}" style="margin-left:6px;font-size:9px;color:#fff;background:${col};border-radius:8px;padding:1px 6px">${txt}</span>`;
  },
  _sourceBanner(source) {
    if (source === 'ocr') return '<div style="background:#fff7ed;border:1px solid #f59e0b;color:#92400e;font-size:12px;border-radius:8px;padding:8px 10px;margin-bottom:10px">Read via OCR (scanned PDF) — please verify each field; confidence is shown per field.</div>';
    if (source === 'none') return '<div style="background:#fef2f2;border:1px solid var(--red);color:#991b1b;font-size:12px;border-radius:8px;padding:8px 10px;margin-bottom:10px">Could not auto-read this document (it may be a scan/image with no text, or OCR is not installed). Please enter the values manually.</div>';
    return '<div style="background:#ecfdf5;border:1px solid var(--green);color:#065f46;font-size:12px;border-radius:8px;padding:8px 10px;margin-bottom:10px">Auto-read from the document — review the fields and Save.</div>';
  },
  async _loadMe() {
    if (!Q2C._me) { try { Q2C._me = await App.api('GET', '/auth/me'); } catch { Q2C._me = {}; } }
    return Q2C._me;
  },
  _pickFile(accept, cb) {
    const i = document.createElement('input');
    i.type = 'file'; if (accept) i.accept = accept;
    i.onchange = () => { if (i.files[0]) cb(i.files[0]); };
    i.click();
  },
  async _upload(url, file, extra) {
    const fd = new FormData(); fd.append('file', file);
    Object.entries(extra || {}).forEach(([k, v]) => fd.append(k, v));
    const r = await fetch('/api' + url, { method: 'POST', body: fd });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    return d;
  },
  async deleteQuotation(qn) {
    if (!confirm(`Delete quotation ${qn}? This cannot be undone.`)) return;
    try { await App.api('DELETE', `/q2c/quotations/${qn}`); App.toast('Quotation deleted', 'success'); Q2C.loadQuotations(); }
    catch (e) { alert(e.message); }
  },
  uploadPO() {
    Q2C._pickFile('.pdf', async (file) => {
      App.toast('Reading PO…', 'info');
      try {
        const d = await Q2C._upload('/q2c/purchase-orders/parse', file);
        const ex = d.extracted || {};
        Q2C.showPO({ po_number: ex.po_number, amount: ex.amount, payment_terms: ex.payment_terms,
          file_path: d.file_path, _conf: ex._confidence || {}, _source: d.source });
        App.toast(d.source === 'none' ? 'Could not read - enter PO details manually' : 'Review the captured PO and Save', d.source === 'none' ? 'error' : 'info');
      } catch (e) { alert(e.message); }
    });
  },
  uploadInvoice() {
    Q2C._pickFile('.pdf', async (file) => {
      App.toast('Reading invoice…', 'info');
      try {
        const d = await Q2C._upload('/q2c/invoices/parse', file);
        const ex = d.extracted || {};
        const gstp = parseFloat(ex.gst_percent) || 18;
        const base = ex.total ? (parseFloat(ex.total) / (1 + gstp / 100)).toFixed(2) : '';
        Q2C.showInvoice({ po_number: ex.po_number, amount: base, gst_percent: gstp, file_path: d.file_path,
          _conf: ex._confidence || {}, _source: d.source });
        App.toast(d.source === 'none' ? 'Could not read - enter invoice details manually' : 'Review the captured invoice and Save', d.source === 'none' ? 'error' : 'info');
      } catch (e) { alert(e.message); }
    });
  },
  attachInvoice(inv) {
    Q2C._pickFile('', async (file) => {
      try { await Q2C._upload('/q2c/documents', file, { entity_type: 'invoice', entity_ref: inv });
        App.toast('Tax invoice attached', 'success'); }
      catch (e) { alert(e.message); }
    });
  },

  async renderPipeline(c) {
    c.innerHTML = `<div class="page-header"><div class="page-title">Q2C Pipeline</div>
      <div class="page-desc">Quotation-to-Cash overview</div></div>
      <div id="q2cSummary" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:14px;margin-bottom:16px"></div>
      <div id="q2cStages"></div>`;
    try {
      const s = await App.api('GET', '/q2c/summary'); if (!s) return;
      const card = (label, val, cls='') => `<div class="kpi-card"><div class="kpi-label">${label}</div><div class="kpi-value ${cls}">${val}</div></div>`;
      document.getElementById('q2cSummary').innerHTML =
        card('Quotations', s.quotations_total || 0) +
        card('Quoted Value', Q2C.fmt(s.quoted_value)) +
        card('Approved', s.quotations_approved || 0, 'kv-green') +
        card('Total Invoiced', Q2C.fmt(s.total_invoiced)) +
        card('Received', Q2C.fmt(s.total_received), 'kv-green') +
        card('Outstanding', Q2C.fmt(s.outstanding), 'kv-red') +
        card('Order Acceptances', s.order_acceptance || 0);
      const stage = (title, obj) => `<div class="card" style="margin-bottom:12px"><div class="card-header"><div class="card-title">${title}</div></div>
        <div class="card-body" style="display:flex;gap:18px;flex-wrap:wrap">
          ${Object.keys(obj||{}).length ? Object.entries(obj).map(([k,v])=>`<div>${Q2C.pill(k)} <strong>${v}</strong></div>`).join('') : '<span style="color:var(--text-3)">None yet</span>'}
        </div></div>`;
      document.getElementById('q2cStages').innerHTML =
        stage('Quotations', s.quotations) + stage('Purchase Orders', s.purchase_orders) + stage('Tax Invoices', s.invoices);
    } catch (e) { console.error(e); }
  },

  async renderQuotations(c) {
    await Q2C._loadMe();
    c.innerHTML = `<div class="page-header" style="display:flex;justify-content:space-between;align-items:flex-start">
        <div><div class="page-title">Quotations</div><div class="page-desc">Prepare, revise, and approve quotations</div></div>
        <div style="display:flex;gap:8px">
          <button class="btn btn-outline btn-sm" onclick="Q2C.pdf('/api/q2c/quotations/report.csv')">\u2193 Report (CSV)</button>
          <button class="btn btn-primary btn-sm" onclick="Q2C.showQuotation()">+ New Quotation</button></div></div>
      <div class="card" style="overflow:visible"><div class="card-header"><div class="card-title">All Quotations</div><span id="qCount" class="badge badge-blue">—</span></div>
        <table class="data-table" id="qTable"><thead><tr>
          <th>Quote No</th><th>Customer</th><th>Pricing</th><th>Amount</th><th>Ver</th><th>Status</th><th>Actions</th>
        </tr></thead><tbody><tr><td colspan="7" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody></table>
      </div>`;
    Q2C.loadQuotations();
  },
  async loadQuotations() {
    const rows = await App.api('GET', '/q2c/quotations'); if (!rows) return;
    Q2C._q = {}; rows.forEach(r => Q2C._q[r.quote_no] = r);
    const cnt = document.getElementById('qCount'); if (cnt) cnt.textContent = `${rows.length} quotations`;
    const opts = ['Draft','Submitted','Negotiating','Approved','Rejected'];
    const body = rows.map(r => `<tr>
      <td><strong>${r.quote_no}</strong></td><td>${r.customer_name||'—'}</td><td>${r.pricing_model||'—'}</td>
      <td>${Q2C.fmt(r.amount)}</td><td>v${r.version||1}</td>
      <td><select class="form-select" style="padding:3px;font-size:11px" onchange="Q2C.setQStatus('${r.quote_no}',this.value)">
        ${opts.map(o=>`<option ${r.status===o?'selected':''}>${o}</option>`).join('')}</select></td>
      <td><div style="display:flex;gap:4px">
        <button class="btn btn-outline btn-sm" onclick="Q2C.pdf('/api/q2c/quotations/${r.quote_no}/pdf')">PDF</button>
        <button class="btn btn-outline btn-sm" onclick="Q2C.emailQuotation('${r.quote_no}')">Email</button>
        <button class="btn btn-outline btn-sm" onclick="Q2C.showQuotation(Q2C._q['${r.quote_no}'])">Revise</button>
        ${Q2C._me?.role==='Admin' ? `<button class="btn btn-outline btn-sm" style="color:var(--red)" onclick="Q2C.deleteQuotation('${r.quote_no}')">Delete</button>` : ''}
      </div></td></tr>`).join('');
    document.querySelector('#qTable tbody').innerHTML = body || '<tr><td colspan="7" style="text-align:center;color:var(--text-3);padding:20px">No quotations</td></tr>';
  },
  showQuotation(existing) {
    const isRev = !!(existing && existing.quote_no);
    const g = f => existing?.[f] || '';
    const m = document.getElementById('q2cModal'); if (m) m.remove();
    document.body.insertAdjacentHTML('beforeend', `<div class="modal-backdrop open" id="q2cModal"><div class="modal" style="max-width:720px;max-height:90vh;overflow:auto">
      <div class="modal-header"><div class="modal-title">${isRev?'Revise '+existing.quote_no:'New Quotation'}</div>
        <button class="modal-close" onclick="document.getElementById('q2cModal').remove()">✕</button></div>
      <div class="form-grid-2">
        <div class="form-group"><label class="form-label">Submitted To (contact)</label><input class="form-input" id="q_to" value="${g('submitted_to')}"></div>
        <div class="form-group"><label class="form-label">Customer</label><input class="form-input" id="q_cust" value="${g('customer_name')}"></div>
        <div class="form-group"><label class="form-label">Contact Email</label><input class="form-input" id="q_email" value="${g('contact_email')}"></div>
        <div class="form-group"><label class="form-label">Site / Location</label><input class="form-input" id="q_site" value="${g('site')}"></div>
        <div class="form-group"><label class="form-label">Linked Ticket No</label><input class="form-input" id="q_ticket" value="${g('ticket_no')}"></div>
        <div class="form-group"><label class="form-label">Enquiry Type</label><input class="form-input" id="q_enq" value="${g('enquiry_type')||'Email & Discussions'}"></div>
        <div class="form-group"><label class="form-label">Offer Validity</label><input class="form-input" id="q_val" value="${g('validity_until')||'30 Days'}"></div>
        <div class="form-group"><label class="form-label">Freight Terms</label><input class="form-input" id="q_freight" value="${g('freight_terms')||'Ex-works'}"></div>
        <div class="form-group"><label class="form-label">Pricing Model</label><select class="form-select" id="q_pm">${['Fixed','Hourly','Milestone','Spare'].map(p=>`<option ${g('pricing_model')===p?'selected':''}>${p}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">Signatory</label><input class="form-input" id="q_sig" value="${g('signatory')}"></div>
      </div>
      <div class="form-group"><label class="form-label">Cover note / intro</label><input class="form-input" id="q_scope" value="${(g('scope')||'').replace(/"/g,'&quot;')}"></div>
      <div class="form-group"><label class="form-label">Line Items</label>
        <table class="data-table" id="qItems"><thead><tr><th>Description</th><th style="width:70px">Qty</th><th style="width:130px">Unit Price (₹)</th><th style="width:36px"></th></tr></thead><tbody></tbody></table>
        <button class="btn btn-outline btn-sm" style="margin-top:6px" onclick="Q2C.addItemRow()">+ Add Line</button>
      </div>
      <div id="qErr" style="color:var(--red);font-size:12px;min-height:18px"></div>
      <div class="modal-footer"><button class="btn btn-outline" onclick="document.getElementById('q2cModal').remove()">Cancel</button>
        <button class="btn btn-primary" onclick="Q2C.saveQuotation(${isRev?`'${existing.quote_no}'`:'null'})">${isRev?'Save Revision':'Create'}</button></div>
    </div></div>`);
    const its = (existing && existing.items) || [];
    if (its.length) its.forEach(it => Q2C.addItemRow(it)); else Q2C.addItemRow();
  },
  addItemRow(it) {
    const tb = document.querySelector('#qItems tbody'); if (!tb) return;
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><input class="form-input qi-desc" value="${(((it&&it.description)||'')).replace(/"/g,'&quot;')}"></td>
      <td><input class="form-input qi-qty" type="number" value="${(it&&it.qty)||1}"></td>
      <td><input class="form-input qi-price" type="number" value="${(it&&it.unit_price)||''}"></td>
      <td><button class="btn btn-outline btn-sm" onclick="this.closest('tr').remove()">✕</button></td>`;
    tb.appendChild(tr);
  },
  _collectItems() {
    return [...document.querySelectorAll('#qItems tbody tr')].map(tr => ({
      description: tr.querySelector('.qi-desc')?.value?.trim() || '',
      qty: parseFloat(tr.querySelector('.qi-qty')?.value) || 0,
      unit_price: parseFloat(tr.querySelector('.qi-price')?.value) || 0,
    })).filter(x => x.description);
  },
  async saveQuotation(quoteNo) {
    const g = i => document.getElementById(i)?.value?.trim() || '';
    const payload = { submitted_to:g('q_to'), customer_name:g('q_cust'), contact_email:g('q_email'),
      site:g('q_site'), ticket_no:g('q_ticket'), enquiry_type:g('q_enq'), validity_until:g('q_val'),
      freight_terms:g('q_freight'), pricing_model:g('q_pm'), signatory:g('q_sig'), scope:g('q_scope'),
      items: Q2C._collectItems() };
    const err = document.getElementById('qErr');
    if (!payload.customer_name) { err.textContent = 'Customer is required'; return; }
    try {
      if (quoteNo) await App.api('POST', `/q2c/quotations/${quoteNo}/revise`, payload);
      else await App.api('POST', '/q2c/quotations', payload);
      document.getElementById('q2cModal').remove(); App.toast('Quotation saved','success'); Q2C.loadQuotations();
    } catch (e) { err.textContent = e.message; }
  },

  async setQStatus(qn, status) {
    const comment = prompt(`Comment for changing ${qn} to "${status}" (required):`, '');
    if (comment === null || !comment.trim()) { Q2C.loadQuotations(); return; }
    try { await App.api('POST', `/q2c/quotations/${qn}/status`, { status, comment: comment.trim() });
      App.toast(`Quotation ${status}`, 'success'); Q2C.loadQuotations(); }
    catch (e) { alert(e.message); Q2C.loadQuotations(); }
  },

  async renderPOs(c) {
    c.innerHTML = `<div class="page-header" style="display:flex;justify-content:space-between;align-items:flex-start">
        <div><div class="page-title">Purchase Orders</div><div class="page-desc">Record, validate and accept client POs</div></div>
        <div style="display:flex;gap:8px">
          <button class="btn btn-outline btn-sm" onclick="Q2C.uploadPO()">\u2191 Upload PO (auto-capture)</button>
          <button class="btn btn-primary btn-sm" onclick="Q2C.showPO()">+ Record PO</button></div></div>
      <div class="card" style="overflow:visible"><div class="card-header"><div class="card-title">Purchase Orders</div></div>
        <table class="data-table" id="poTable"><thead><tr><th>PO Number</th><th>Quote No</th><th>Customer</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody><tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody></table></div>`;
    Q2C.loadPOs();
  },
  async loadPOs() {
    const rows = await App.api('GET', '/q2c/purchase-orders'); if (!rows) return;
    Q2C._po = {}; rows.forEach(r => Q2C._po[r.po_number] = r);
    const opts = ['Received','Validated','Accepted','Rejected'];
    const body = rows.map(r => `<tr>
      <td><strong>${r.po_number}</strong></td><td>${r.quote_no||'—'}</td><td>${r.customer_name||'—'}</td><td>${Q2C.fmt(r.amount)}</td>
      <td><select class="form-select" style="padding:3px;font-size:11px" onchange="Q2C.setPOStatus('${r.po_number}',this.value)">
        ${opts.map(o=>`<option ${r.status===o?'selected':''}>${o}</option>`).join('')}</select></td>
      <td><button class="btn btn-outline btn-sm" onclick="Q2C.createOA('${r.po_number}')">→ Order Acceptance</button></td></tr>`).join('');
    document.querySelector('#poTable tbody').innerHTML = body || '<tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:20px">No POs</td></tr>';
  },
  showPO(prefill) {
    const pf = prefill || {};
    const c = pf._conf || {};
    Q2C._poFile = pf.file_path || null;
    const m = document.getElementById('poModal'); if (m) m.remove();
    const qopts = Object.keys(Q2C._q || {});
    document.body.insertAdjacentHTML('beforeend', `<div class="modal-backdrop open" id="poModal"><div class="modal">
      <div class="modal-header"><div class="modal-title">Record Purchase Order</div><button class="modal-close" onclick="document.getElementById('poModal').remove()">✕</button></div>
      ${pf._source ? Q2C._sourceBanner(pf._source) : ''}
      <div class="form-grid-2">
        <div class="form-group"><label class="form-label">PO Number *${Q2C._confBadge(c.po_number)}</label><input class="form-input" id="po_no" value="${pf.po_number||''}"></div>
        <div class="form-group"><label class="form-label">Quote No</label><input class="form-input" id="po_q" list="qlist" placeholder="QTN-…"><datalist id="qlist">${qopts.map(q=>`<option value="${q}">`).join('')}</datalist></div>
        <div class="form-group"><label class="form-label">Customer</label><input class="form-input" id="po_cust" value="${pf.customer_name||''}"></div>
        <div class="form-group"><label class="form-label">Amount (₹)${Q2C._confBadge(c.amount)}</label><input class="form-input" type="number" id="po_amt" value="${pf.amount||''}"></div>
        <div class="form-group"><label class="form-label">Payment Terms${Q2C._confBadge(c.payment_terms)}</label><input class="form-input" id="po_pt" value="${(pf.payment_terms||'').replace(/"/g,'&quot;')}"></div>
        <div class="form-group"><label class="form-label">Scope Ref</label><input class="form-input" id="po_scope"></div>
      </div>
      <div id="poErr" style="color:var(--red);font-size:12px;min-height:18px"></div>
      <div class="modal-footer"><button class="btn btn-outline" onclick="document.getElementById('poModal').remove()">Cancel</button>
        <button class="btn btn-primary" onclick="Q2C.savePO()">Save</button></div></div></div>`);
  },
  async savePO() {
    const g = i => document.getElementById(i)?.value?.trim() || '';
    const err = document.getElementById('poErr');
    if (!g('po_no')) { err.textContent = 'PO Number is required'; return; }
    try {
      await App.api('POST', '/q2c/purchase-orders', { po_number:g('po_no'), quote_no:g('po_q'), customer_name:g('po_cust'), amount:g('po_amt'), payment_terms:g('po_pt'), scope_ref:g('po_scope'), file_path:Q2C._poFile||undefined });
      Q2C._poFile = null;
      document.getElementById('poModal').remove(); App.toast('PO recorded','success'); Q2C.loadPOs();
    } catch (e) { err.textContent = e.message; }
  },
  async setPOStatus(po, status) {
    try { await App.api('POST', `/q2c/purchase-orders/${encodeURIComponent(po)}/status`, { status }); App.toast(`PO ${status}`,'success'); }
    catch (e) { alert(e.message); }
  },
  async createOA(po) {
    const p = Q2C._po[po] || {};
    const projId = `PRJ-${po}`;
    if (!confirm(`Create Order Acceptance for ${po}?\nLinked project "${projId}" will be auto-created.`)) return;
    try {
      const r = await App.api('POST', '/q2c/order-acceptance', { po_number: po, quote_no: p.quote_no,
        customer_name: p.customer_name, project_id: projId, project_name: `Q2C ${po}` });
      App.toast(`Order Acceptance ${r.oa_no} created + project ${projId}`, 'success');
    } catch (e) { alert(e.message); }
  },

  async emailQuotation(qn) {
    const to = prompt(`Email quotation ${qn} to (blank = use contact email):`, '');
    if (to === null) return;
    try { const r = await App.api('POST', `/q2c/quotations/${qn}/email`, to ? { recipient: to } : {});
      App.toast(r.message || `Quotation emailed`, 'success'); Q2C.loadQuotations(); }
    catch (e) { alert(e.message); }
  },
  async emailPI(pi) {
    const to = prompt(`Email proforma ${pi} to (blank = customer email):`, '');
    if (to === null) return;
    try { const r = await App.api('POST', `/q2c/proforma/${pi}/email`, to ? { recipient: to } : {});
      App.toast(r.message || 'Proforma emailed', 'success'); Q2C.loadPI(); }
    catch (e) { alert(e.message); }
  },
  async emailInvoice(inv) {
    const to = prompt(`Email invoice ${inv} to (blank = customer email):`, '');
    if (to === null) return;
    try { const r = await App.api('POST', `/q2c/invoices/${inv}/email`, to ? { recipient: to } : {});
      App.toast(r.message || 'Invoice emailed', 'success'); Q2C.loadInvoices(); }
    catch (e) { alert(e.message); }
  },

  async renderInvoices(c) {
    c.innerHTML = `<div class="page-header" style="display:flex;justify-content:space-between;align-items:flex-start">
        <div><div class="page-title">Invoices</div><div class="page-desc">Proforma & tax invoices with GST, payments</div></div>
        <div style="display:flex;gap:8px"><button class="btn btn-outline btn-sm" onclick="Q2C.pdf('/api/q2c/invoices/report.csv')">\u2193 Report (CSV)</button>
          <button class="btn btn-outline btn-sm" onclick="Q2C.showPI()">+ Proforma</button>
          <button class="btn btn-outline btn-sm" onclick="Q2C.uploadInvoice()">\u2191 Upload Invoice (read)</button>
          <button class="btn btn-primary btn-sm" onclick="Q2C.showInvoice()">+ Tax Invoice</button></div></div>
      <div class="card" style="margin-bottom:14px"><div class="card-header"><div class="card-title">Proforma Invoices</div></div>
        <table class="data-table" id="piTable"><thead><tr><th>PI No</th><th>Customer</th><th>Amount</th><th>GST</th><th>Total</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody><tr><td colspan="7" style="text-align:center;color:var(--text-3);padding:20px">Loading…</td></tr></tbody></table></div>
      <div class="card" style="overflow:visible"><div class="card-header"><div class="card-title">Tax Invoices</div></div>
        <table class="data-table" id="invTable"><thead><tr><th>Invoice No</th><th>PO No</th><th>Customer</th><th>Total</th><th>Received</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody><tr><td colspan="7" style="text-align:center;color:var(--text-3);padding:20px">Loading…</td></tr></tbody></table></div>`;
    Q2C.loadPI(); Q2C.loadInvoices();
  },
  async loadPI() {
    const rows = await App.api('GET', '/q2c/proforma'); if (!rows) return;
    const body = rows.map(r => `<tr><td><strong>${r.pi_no}</strong></td><td>${r.customer_name||'—'}</td>
      <td>${Q2C.fmt(r.amount)}</td><td>${r.gst_percent}%</td><td>${Q2C.fmt(r.total_amount)}</td><td>${Q2C.pill(r.status)}</td>
      <td><div style="display:flex;gap:4px"><button class="btn btn-outline btn-sm" onclick="Q2C.pdf('/api/q2c/proforma/${r.pi_no}/pdf')">PDF</button>
        <button class="btn btn-outline btn-sm" onclick="Q2C.emailPI('${r.pi_no}')">Email</button>
        <button class="btn btn-outline btn-sm" onclick="Q2C.sendPI('${r.pi_no}')">Mark Sent</button></div></td></tr>`).join('');
    document.querySelector('#piTable tbody').innerHTML = body || '<tr><td colspan="7" style="text-align:center;color:var(--text-3);padding:16px">No proforma invoices</td></tr>';
  },
  async loadInvoices() {
    const rows = await App.api('GET', '/q2c/invoices'); if (!rows) return;
    Q2C._inv = {}; rows.forEach(r => Q2C._inv[r.invoice_no] = r);
    const body = rows.map(r => `<tr><td><strong>${r.invoice_no}</strong></td><td>${r.po_number||'—'}</td><td>${r.customer_name||'—'}</td>
      <td>${Q2C.fmt(r.total_amount)}</td><td>${Q2C.fmt(r.received_amount)}</td><td>${Q2C.pill(r.status)}</td>
      <td><div style="display:flex;gap:4px">
        <button class="btn btn-outline btn-sm" onclick="Q2C.pdf('/api/q2c/invoices/${r.invoice_no}/pdf')">PDF</button>
        <button class="btn btn-outline btn-sm" onclick="Q2C.emailInvoice('${r.invoice_no}')">Email</button>
        <button class="btn btn-outline btn-sm" onclick="Q2C.sendInvoice('${r.invoice_no}')">Send</button>
        <button class="btn btn-outline btn-sm" onclick="Q2C.attachInvoice('${r.invoice_no}')">Attach</button>
        <button class="btn btn-primary btn-sm" onclick="Q2C.payInvoice('${r.invoice_no}')">Payment</button></div></td></tr>`).join('');
    document.querySelector('#invTable tbody').innerHTML = body || '<tr><td colspan="7" style="text-align:center;color:var(--text-3);padding:16px">No invoices</td></tr>';
  },
  _docModal(title, fields, onSave, banner) {
    const m = document.getElementById('docModal'); if (m) m.remove();
    document.body.insertAdjacentHTML('beforeend', `<div class="modal-backdrop open" id="docModal"><div class="modal">
      <div class="modal-header"><div class="modal-title">${title}</div><button class="modal-close" onclick="document.getElementById('docModal').remove()">✕</button></div>
      ${banner||''}
      <div class="form-grid-2">${fields.map(f=>`<div class="form-group"><label class="form-label">${f.label}${f.conf?Q2C._confBadge(f.conf):''}</label>
        <input class="form-input" id="${f.id}" type="${f.type||'text'}" value="${f.value||''}"></div>`).join('')}</div>
      <div id="docErr" style="color:var(--red);font-size:12px;min-height:18px"></div>
      <div class="modal-footer"><button class="btn btn-outline" onclick="document.getElementById('docModal').remove()">Cancel</button>
        <button class="btn btn-primary" id="docSaveBtn">Save</button></div></div></div>`);
    document.getElementById('docSaveBtn').onclick = onSave;
  },
  showPI() {
    Q2C._docModal('New Proforma Invoice', [
      {id:'pi_po',label:'PO Number'},{id:'pi_oa',label:'OA Number'},{id:'pi_cust',label:'Customer'},
      {id:'pi_amt',label:'Amount (₹)',type:'number'},{id:'pi_gst',label:'GST %',type:'number',value:'18'},
    ], async () => {
      const g = i => document.getElementById(i)?.value?.trim() || '';
      try { const r = await App.api('POST','/q2c/proforma',{po_number:g('pi_po'),oa_no:g('pi_oa'),customer_name:g('pi_cust'),amount:g('pi_amt'),gst_percent:g('pi_gst')});
        document.getElementById('docModal').remove(); App.toast(`Proforma ${r.pi_no} created`,'success'); Q2C.loadPI(); }
      catch(e){ document.getElementById('docErr').textContent = e.message; }
    });
  },
  showInvoice(prefill) {
    const pf = prefill || {};
    const c = pf._conf || {};
    Q2C._invFile = pf.file_path || null;
    Q2C._docModal('New Tax Invoice', [
      {id:'iv_po',label:'PO Number',value:pf.po_number||'',conf:c.po_number},{id:'iv_oa',label:'OA Number'},
      {id:'iv_cust',label:'Customer',value:pf.customer_name||''},{id:'iv_ms',label:'Milestone'},
      {id:'iv_amt',label:'Amount (₹, pre-GST)',type:'number',value:pf.amount||'',conf:c.total},
      {id:'iv_gst',label:'GST %',type:'number',value:pf.gst_percent||'18',conf:c.gst_percent},{id:'iv_due',label:'Due Date',type:'date',value:pf.due_date||''},
    ], async () => {
      const g = i => document.getElementById(i)?.value?.trim() || '';
      try { const r = await App.api('POST','/q2c/invoices',{po_number:g('iv_po'),oa_no:g('iv_oa'),customer_name:g('iv_cust'),milestone_label:g('iv_ms'),amount:g('iv_amt'),gst_percent:g('iv_gst'),due_date:g('iv_due'),source_file:Q2C._invFile||undefined});
        document.getElementById('docModal').remove(); App.toast(`Invoice ${r.invoice_no} created`,'success'); Q2C._invFile=null; Q2C.loadInvoices(); }
      catch(e){ document.getElementById('docErr').textContent = e.message; }
    }, pf._source ? Q2C._sourceBanner(pf._source) : '');
  },
  async sendPI(pi) { try { await App.api('POST',`/q2c/proforma/${pi}/send`); App.toast('Proforma marked sent','success'); Q2C.loadPI(); } catch(e){ alert(e.message); } },
  async sendInvoice(inv) { try { await App.api('POST',`/q2c/invoices/${inv}/send`); App.toast('Invoice submitted','success'); Q2C.loadInvoices(); } catch(e){ alert(e.message); } },
  payInvoice(inv) {
    Q2C._docModal(`Record Payment — ${inv}`, [
      {id:'pay_amt',label:'Amount (₹)',type:'number'},{id:'pay_mode',label:'Mode (NEFT/RTGS/Cheque)'},
      {id:'pay_ref',label:'Reference'},{id:'pay_rem',label:'Remarks'},
    ], async () => {
      const g = i => document.getElementById(i)?.value?.trim() || '';
      try { const r = await App.api('POST',`/q2c/invoices/${inv}/payment`,{amount:g('pay_amt'),payment_mode:g('pay_mode'),reference:g('pay_ref'),remarks:g('pay_rem')});
        document.getElementById('docModal').remove(); App.toast(`Payment recorded — ${r.status}`,'success'); Q2C.loadInvoices(); }
      catch(e){ document.getElementById('docErr').textContent = e.message; }
    });
  },
};

window.Q2C = Q2C;
export default {
  'q2c-pipeline':   { render: (c) => Q2C.renderPipeline(c) },
  'q2c-quotations': { render: (c) => Q2C.renderQuotations(c) },
  'q2c-pos':        { render: (c) => Q2C.renderPOs(c) },
  'q2c-invoices':   { render: (c) => Q2C.renderInvoices(c) },
};
