'use strict';

// ── Sample email templates seeded for dropdowns ──────────────────────────
const EMAIL_TEMPLATES = {
  'ticket_created': {
    name: 'New Ticket Alert',
    subject: 'New Ticket: {{ticket_no}} — {{title}}',
    body: `Hi {{assignee}},

A new ticket has been created and requires your attention.

Ticket No  : {{ticket_no}}
Title      : {{title}}
Priority   : {{priority}}
Charger ID : {{ocpp_id}}
Customer   : {{customer_name}}
Raised By  : {{created_by}}
Date       : {{created_at}}

Please log in to Q-Service360 to take action.

Regards,
Q-Service360 — Quench EV Chargers`,
  },
  'ticket_assigned': {
    name: 'Ticket Assigned',
    subject: 'Ticket {{ticket_no}} Assigned to You',
    body: `Hi {{assignee}},

Ticket {{ticket_no}} has been assigned to you.

Title    : {{title}}
Priority : {{priority}}
Due Date : {{due_date}}

Login to Q-Service360 to view and update.

Regards,
Q-Service360`,
  },
  'status_changed': {
    name: 'Status Update',
    subject: 'Ticket {{ticket_no}} Status Changed to {{new_status}}',
    body: `Hi Team,

Ticket {{ticket_no}} status has been updated.

Old Status : {{old_status}}
New Status : {{new_status}}
Updated By : {{actor}}
Comment    : {{comment}}

Regards,
Q-Service360`,
  },
  'ticket_resolved': {
    name: 'Ticket Resolved',
    subject: '✓ Ticket {{ticket_no}} Resolved',
    body: `Hi {{reporter}},

Your ticket has been resolved.

Ticket No  : {{ticket_no}}
Title      : {{title}}
Resolved By: {{resolved_by}}
Date       : {{resolved_at}}

If the issue persists, please reopen the ticket.

Regards,
Q-Service360`,
  },
  'renewal_due': {
    name: 'CMC Renewal Due',
    subject: '⚠ CMC Renewal Due — {{ocpp_id}} ({{customer_name}})',
    body: `Hi Team,

A CMC contract is due for renewal.

Charger ID  : {{ocpp_id}}
Customer    : {{customer_name}}
CMC Expires : {{cmc_end_date}}
Days Left   : {{days_left}} days

Please initiate renewal to avoid service disruption.

Regards,
Q-Service360`,
  },
  'payment_overdue': {
    name: 'Payment Overdue',
    subject: '🔴 Overdue Payment — {{invoice_no}} (₹{{pending_amount}})',
    body: `Hi Finance Team,

A CMC payment is overdue.

Invoice No  : {{invoice_no}}
Charger ID  : {{ocpp_id}}
Customer    : {{customer_name}}
Amount Due  : ₹{{invoice_amount}}
Pending     : ₹{{pending_amount}}
Due Date    : {{due_date}}

Please follow up with the customer immediately.

Regards,
Q-Service360`,
  },
  'milestone_delayed': {
    name: 'Milestone Delayed',
    subject: '⏰ Milestone Delayed — {{project_name}}',
    body: `Hi {{owner}},

A project milestone is delayed.

Project     : {{project_name}} ({{project_id}})
Milestone   : {{milestone_name}}
Target Date : {{target_end_date}}
Delay       : {{delay_days}} days

Please update the milestone and review the project timeline.

Regards,
Q-Service360`,
  },
};

const TEMPLATE_OPTIONS = [
  { key: '', label: 'Select template…' },
  { key: 'ticket_created',   label: 'New Ticket Alert' },
  { key: 'ticket_assigned',  label: 'Ticket Assigned' },
  { key: 'status_changed',   label: 'Status Update' },
  { key: 'ticket_resolved',  label: 'Ticket Resolved' },
  { key: 'renewal_due',      label: 'CMC Renewal Due' },
  { key: 'payment_overdue',  label: 'Payment Overdue' },
  { key: 'milestone_delayed',label: 'Milestone Delayed' },
];

// ─────────────────────────────────────────────────────────────────────────────
const EmailSettings = {

  async renderSettings(container) {
    const [settings, events] = await Promise.all([
      App.api('GET', '/email/settings'),
      App.api('GET', '/email/events'),
    ]);
    const s = settings || {};

    container.innerHTML = `
      <!-- ── HEADER ── -->
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div>
          <div class="page-title">Email Notification Settings</div>
          <div class="page-desc">Configure email notifications for ticket events and alerts</div>
        </div>
        <span class="badge ${s.enabled ? 'badge-green' : 'badge-amber'}"
              style="font-size:11px;padding:5px 14px;border-radius:20px">
          ${s.enabled ? '● ENABLED' : '○ DISABLED'}
        </span>
      </div>

      <!-- ── MASTER TOGGLE ── -->
      <div class="card card-body" style="margin-bottom:16px;display:flex;align-items:center;justify-content:space-between;border-left:4px solid var(--accent)">
        <div>
          <div style="font-size:13px;font-weight:700;color:var(--text-1)">Enable Email Notifications</div>
          <div style="font-size:12px;color:var(--text-3)">Master switch to enable or disable all email notifications</div>
        </div>
        ${EmailSettings._toggle('masterToggle', s.enabled, "EmailSettings.toggleMaster(this.checked)")}
      </div>

      <!-- ── SENDER CONFIG ── -->
      <div class="card" style="margin-bottom:16px">
        <div class="card-header">
          <div class="card-title">Sender Configuration</div>
          <div style="font-size:11px;color:var(--text-3)">Set the default sender details for all outgoing notification emails</div>
        </div>
        <div class="card-body">
          <div class="form-grid-2">
            <div class="form-group"><label class="form-label">From Email</label>
              <input class="form-input" id="es_from" value="${s.sender_email||''}" placeholder="alerts@yourcompany.com"></div>
            <div class="form-group"><label class="form-label">From Name</label>
              <input class="form-input" id="es_name" value="${s.sender_name||'Q-Service360'}"></div>
            <div class="form-group"><label class="form-label">SMTP Server</label>
              <input class="form-input" id="es_smtp" value="${s.smtp_server||'smtp.gmail.com'}"></div>
            <div class="form-group"><label class="form-label">SMTP Port</label>
              <input class="form-input" type="number" id="es_port" value="${s.smtp_port||587}"></div>
            <div class="form-group"><label class="form-label">App Password <span style="color:var(--amber);font-size:10px">(Gmail App Password — not regular password)</span></label>
              <input class="form-input" type="password" id="es_pass" value="${s.app_password||''}" placeholder="16-character Gmail app password"></div>
            <div class="form-group"><label class="form-label">Reply-To Email</label>
              <input class="form-input" id="es_reply" value="${s.reply_to||''}" placeholder="support@yourcompany.com"></div>
          </div>
        </div>
      </div>

      <!-- ── PER-EVENT NOTIFICATIONS ── -->
      <div class="card" style="margin-bottom:16px">
        <div class="card-header">
          <div>
            <div class="card-title">Per-Event Notifications</div>
            <div style="font-size:11px;color:var(--text-3)">Choose which events trigger email notifications and their templates</div>
          </div>
        </div>
        <!-- Scrollable table -->
        <div style="max-height:400px;overflow-y:auto">
          <table style="width:100%;border-collapse:collapse">
            <thead style="position:sticky;top:0;z-index:10">
              <tr style="background:var(--kpi-bg)">
                <th style="text-align:left;padding:10px 20px;font-size:10px;font-weight:700;
                            text-transform:uppercase;letter-spacing:.06em;color:var(--text-3);
                            border-bottom:1px solid var(--card-border)">Event</th>
                <th style="text-align:center;padding:10px 20px;font-size:10px;font-weight:700;
                            text-transform:uppercase;letter-spacing:.06em;color:var(--text-3);
                            border-bottom:1px solid var(--card-border);width:120px">Enabled</th>
                <th style="text-align:left;padding:10px 20px;font-size:10px;font-weight:700;
                            text-transform:uppercase;letter-spacing:.06em;color:var(--text-3);
                            border-bottom:1px solid var(--card-border);width:260px">Template</th>
              </tr>
            </thead>
            <tbody id="eventsTableBody">
              ${(events||[]).map(ev => `
                <tr style="border-bottom:1px solid var(--card-border2)">
                  <td style="padding:14px 20px">
                    <div style="font-size:13px;font-weight:600;color:var(--text-1)">${ev.event_label}</div>
                    <div style="font-size:11px;color:var(--text-3);margin-top:2px">${EmailSettings._eventDesc(ev.event_key)}</div>
                  </td>
                  <td style="padding:14px 20px;text-align:center">
                    ${EmailSettings._toggle(`evt_${ev.event_key}`, ev.enabled,
                      `EmailSettings.toggleEvent('${ev.event_key}',this.checked)`)}
                  </td>
                  <td style="padding:14px 20px">
                    <select class="form-select" id="tmpl_${ev.event_key}"
                            onchange="EmailSettings.previewTemplate('${ev.event_key}')"
                            style="font-size:12px">
                      ${TEMPLATE_OPTIONS.map(t =>
                        `<option value="${t.key}" ${ev.template_name===t.key?'selected':''}>${t.label}</option>`
                      ).join('')}
                    </select>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- ── RECIPIENT RULES ── -->
      <div class="card" style="margin-bottom:16px">
        <div class="card-header">
          <div class="card-title">Recipient Rules</div>
          <div style="font-size:11px;color:var(--text-3)">Define who should receive email notifications</div>
        </div>
        <div class="card-body">
          ${[
            ['Notify Service Managers','Send emails to service managers for relevant tickets'],
            ['Notify Assignee','Send emails to the assigned user when a ticket changes'],
            ['Notify Reporter','Send emails to the user who created the ticket'],
          ].map(([title, desc]) => `
            <div style="display:flex;align-items:center;justify-content:space-between;
                         padding:12px 0;border-bottom:1px solid var(--card-border2)">
              <div>
                <div style="font-size:13px;font-weight:600;color:var(--text-1)">${title}</div>
                <div style="font-size:11px;color:var(--text-3)">${desc}</div>
              </div>
              ${EmailSettings._toggle('', true, '')}
            </div>`).join('')}
        </div>
      </div>

      <!-- ── RATE LIMITING + RETRY ── -->
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px">
        <div class="card card-body">
          <div style="font-size:13px;font-weight:700;color:var(--text-1);margin-bottom:14px">Rate Limiting</div>
          <div style="font-size:11px;color:var(--text-3);margin-bottom:14px">Control the maximum number of emails sent to prevent flooding</div>
          <div class="form-grid-2">
            <div class="form-group"><label class="form-label">Max Emails Per Hour</label>
              <input class="form-input" type="number" id="es_maxhr" value="${s.max_per_hour||100}"></div>
            <div class="form-group"><label class="form-label">Max Emails Per Minute</label>
              <input class="form-input" type="number" id="es_maxmin" value="${s.max_per_minute||20}"></div>
          </div>
        </div>
        <div class="card card-body">
          <div style="font-size:13px;font-weight:700;color:var(--text-1);margin-bottom:14px">Retry Configuration</div>
          <div style="font-size:11px;color:var(--text-3);margin-bottom:14px">Configure how many times to retry failed email deliveries</div>
          <div class="form-group"><label class="form-label">Max Retry Attempts</label>
            <input class="form-input" type="number" id="es_retry" value="${s.max_retry_attempts||3}"></div>
          <div style="font-size:11px;color:var(--text-3)">Retry delays (seconds): 30, 300, 1800</div>
        </div>
      </div>

      <!-- ── DIGEST MODE ── -->
      <div class="card" style="margin-bottom:16px">
        <div class="card-header">
          <div>
            <div class="card-title">Digest Mode</div>
            <div style="font-size:11px;color:var(--text-3)">Group multiple notifications into a single digest email</div>
          </div>
        </div>
        <div class="card-body">
          <div style="display:flex;align-items:center;justify-content:space-between;
                       padding-bottom:14px;margin-bottom:14px;border-bottom:1px solid var(--card-border2)">
            <div>
              <div style="font-size:13px;font-weight:700;color:var(--text-1)">Enable Digest Mode</div>
              <div style="font-size:11px;color:var(--text-3)">Combine multiple notifications into periodic digest emails</div>
            </div>
            ${EmailSettings._toggle('digestToggle', s.digest_enabled, "EmailSettings.saveDigestEnabled(this.checked)")}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:0;border:1px solid var(--card-border);border-radius:8px;overflow:hidden">
            ${[
              ['Digest Frequency', `<select class="form-select" id="es_digfreq" style="border:none;background:transparent">
                ${['Daily','Weekly','Monthly'].map(f=>`<option ${(s.digest_frequency||'Daily')===f?'selected':''}>${f}</option>`).join('')}
              </select>`],
              ['Digest Time', `<select class="form-select" id="es_digtime" style="border:none;background:transparent">
                ${Array.from({length:48},(_,i)=>`${String(Math.floor(i/2)).padStart(2,'0')}:${i%2?'30':'00'}`).map(t=>`<option ${(s.digest_time||'09:00')===t?'selected':''}>${t}</option>`).join('')}
              </select>`],
              ['Timezone', `<select class="form-select" id="es_tz" style="border:none;background:transparent">
                ${['Asia/Kolkata','Asia/Dubai','UTC','America/New_York'].map((tz,i)=>`<option value="${tz}" ${(s.digest_timezone||'Asia/Kolkata')===tz?'selected':''}>${['India (IST)','Dubai (GST)','UTC','New York (EST)'][i]}</option>`).join('')}
              </select>`],
            ].map(([label, input]) => `
              <div style="padding:14px 16px;border-right:1px solid var(--card-border);display:flex;align-items:center;gap:12px">
                <div style="font-size:11px;font-weight:600;color:var(--text-4);white-space:nowrap;min-width:70px">${label}</div>
                <div style="flex:1">${input}</div>
              </div>`).join('')}
          </div>
          <div style="margin-top:14px">
            <div style="font-size:11px;font-weight:600;color:var(--text-4);margin-bottom:8px">Recipients</div>
            <div style="display:flex;gap:16px;margin-bottom:10px">
              <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer">
                <input type="checkbox" checked style="width:14px;height:14px;accent-color:var(--accent)">
                <span>All Admins</span>
              </label>
              <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer">
                <input type="checkbox" style="width:14px;height:14px;accent-color:var(--accent)">
                <span>All Active Users</span>
              </label>
            </div>
            <select class="form-select" style="margin-bottom:8px">
              <option value="">+ Add from user list</option>
            </select>
            <textarea class="form-input" id="es_digestRecipients" rows="3"
                      placeholder="Enter comma-separated email addresses, or select from the user list above"
                      style="font-size:12px">${s.digest_recipients||''}</textarea>
            <div style="font-size:11px;color:var(--text-3);margin-top:4px">Enter comma-separated email addresses, or select from the user list above</div>
          </div>
          <div style="margin-top:14px;display:flex;align-items:center;gap:12px">
            <button class="btn btn-outline" onclick="EmailSettings.sendDigest()">Send Digest Now</button>
            <span style="font-size:11px;color:var(--text-3)">Sends to all configured recipients immediately</span>
          </div>
          <div id="digestResult"></div>
        </div>
      </div>

      <!-- ── TEMPLATE PREVIEW ── -->
      <div class="card" id="templatePreviewCard" style="margin-bottom:16px;display:none">
        <div class="card-header">
          <div class="card-title" id="previewTitle">Template Preview</div>
          <button class="btn btn-outline btn-sm" onclick="document.getElementById('templatePreviewCard').style.display='none'">✕ Close</button>
        </div>
        <div class="card-body">
          <div style="font-size:11px;color:var(--text-3);margin-bottom:6px">Subject</div>
          <div id="previewSubject" style="font-size:13px;font-weight:600;color:var(--text-1);
               background:var(--kpi-bg);padding:10px 14px;border-radius:8px;margin-bottom:12px;
               border:1px solid var(--card-border)"></div>
          <div style="font-size:11px;color:var(--text-3);margin-bottom:6px">Body</div>
          <pre id="previewBody" style="background:var(--kpi-bg);border:1px solid var(--card-border);
               border-radius:8px;padding:14px;font-size:12px;color:var(--text-2);
               white-space:pre-wrap;font-family:monospace;line-height:1.6;max-height:300px;overflow-y:auto"></pre>
        </div>
      </div>

      <!-- ── TEST CONFIGURATION ── -->
      <div class="card" style="margin-bottom:16px">
        <div class="card-header"><div class="card-title">Test Configuration</div>
          <div style="font-size:11px;color:var(--text-3)">Send a test email to verify your notification settings are working correctly</div>
        </div>
        <div class="card-body">
          <div style="display:flex;gap:10px;align-items:flex-end">
            <div class="form-group" style="flex:1;margin:0">
              <label class="form-label">Test Email Address</label>
              <input class="form-input" id="es_testRecipient" placeholder="Enter test email address">
            </div>
            <button class="btn btn-outline" onclick="EmailSettings.sendTest()">✈ Send Test</button>
          </div>
          <div id="testResult" style="margin-top:10px;font-size:12.5px;min-height:20px;padding:2px 0"></div>
        </div>
      </div>

      <!-- ── FOOTER ACTIONS ── -->
      <div style="display:flex;justify-content:flex-end;gap:10px;padding-top:4px">
        <button class="btn btn-outline" onclick="App.navigate('dashboard')">Cancel</button>
        <button class="btn btn-primary" onclick="EmailSettings.saveSettings()">💾 Save Settings</button>
      </div>`;
  },

  // ── HELPERS ──────────────────────────────────────────────────────────────

  _toggle(id, checked, onchange) {
    // Uses .qs-toggle CSS class — purely CSS-driven, works without JS
    return `
      <label class="qs-toggle">
        <input type="checkbox" ${checked ? 'checked' : ''}
               ${id ? `id="${id}"` : ''}
               ${onchange ? `onchange="${onchange}"` : ''}>
        <span class="track"><span class="thumb"></span></span>
      </label>`;
  },

  _eventDesc(key) {
    const map = {
      ticket_created:    'When a new ticket is created',
      ticket_assigned:   'When a ticket is assigned to someone',
      status_changed:    'When a ticket status is updated',
      new_comment:       'When a comment is added to a ticket',
      ticket_escalated:  'When a ticket is escalated (SLA breach)',
      ticket_resolved:   'When a ticket is marked resolved',
      ticket_reopened:   'When a ticket is reopened',
      alert_triggered:   'When a system alert is triggered',
      renewal_due:       'When CMC contract is due for renewal',
      payment_overdue:   'When a CMC payment becomes overdue',
      full_payment:      'When full payment is received',
      milestone_delayed: 'When a project milestone is delayed',
      task_assigned:     'When a WorkWeave task is assigned',
      sprint_closed:     'When a sprint is closed',
    };
    return map[key] || key;
  },

  // ── ACTIONS ───────────────────────────────────────────────────────────────

  previewTemplate(eventKey) {
    const sel  = document.getElementById(`tmpl_${eventKey}`)?.value;
    const tmpl = EMAIL_TEMPLATES[sel];
    if (!tmpl) { document.getElementById('templatePreviewCard').style.display='none'; return; }
    document.getElementById('templatePreviewCard').style.display='block';
    document.getElementById('previewTitle').textContent   = `Preview: ${tmpl.name}`;
    document.getElementById('previewSubject').textContent  = tmpl.subject;
    document.getElementById('previewBody').textContent     = tmpl.body;
    document.getElementById('templatePreviewCard').scrollIntoView({ behavior:'smooth', block:'nearest' });
  },

  async toggleMaster(enabled) {
    try { await App.api('PUT', '/email/settings', { enabled: enabled?1:0 }); } catch(e) {}
    const badge = document.querySelector('.page-header .badge');
    if (badge) { badge.className = `badge ${enabled?'badge-green':'badge-amber'}`; badge.textContent = enabled?'● ENABLED':'○ DISABLED'; }
  },

  async toggleEvent(eventKey, enabled) {
    try { await App.api('PUT', `/email/events/${eventKey}`, { enabled: enabled?1:0 }); } catch(e) {}
  },

  async saveDigestEnabled(enabled) {
    try {
      await App.api('PUT', '/email/settings', { digest_enabled: enabled ? 1 : 0 });
      if (window.App && App.toast) App.toast(`Digest mode ${enabled ? 'enabled' : 'disabled'}`, 'success');
    } catch(e) {
      if (window.App && App.toast) App.toast('Could not save digest setting', 'error');
    }
  },

  async saveSettings() {
    const g = id => document.getElementById(id)?.value?.trim()||'';
    const payload = {
      smtp_server:       g('es_smtp'),
      smtp_port:         Number(g('es_port'))||587,
      sender_email:      g('es_from'),
      sender_name:       g('es_name'),
      reply_to:          g('es_reply'),
      max_per_hour:      Number(g('es_maxhr'))||100,
      max_per_minute:    Number(g('es_maxmin'))||20,
      max_retry_attempts:Number(g('es_retry'))||3,
      digest_frequency:  g('es_digfreq'),
      digest_time:       g('es_digtime'),
      digest_timezone:   g('es_tz'),
      digest_recipients: g('es_digestRecipients'),
      use_tls: 1,
    };
    const pass = g('es_pass');
    if (pass && pass !== '••••••••') payload.app_password = pass;
    // Save event template names
    const evtRows = document.querySelectorAll('[id^="tmpl_"]');
    evtRows.forEach(sel => {
      const key = sel.id.replace('tmpl_','');
      if (sel.value) App.api('PUT', `/email/events/${key}`, { template_name: sel.value }).catch(()=>{});
    });
    try {
      await App.api('PUT', '/email/settings', payload);
      if (window.App && App.toast) App.toast('Email settings saved', 'success');
      else alert('Settings saved successfully');
    } catch(e) {
      if (window.App && App.toast) App.toast('Save failed: '+e.message, 'error');
      else alert('Save failed: ' + e.message);
    }
  },

  async sendTest() {
    const recipient = document.getElementById('es_testRecipient')?.value?.trim();
    const resEl     = document.getElementById('testResult');
    if (!recipient) { resEl.innerHTML='<span style="color:var(--red)">Enter a recipient email address</span>'; return; }
    resEl.innerHTML = '<span style="color:var(--text-3)">Sending…</span>';
    try {
      const r = await App.api('POST', '/email/test', { recipient });
      if (r && r.ok) {
        resEl.innerHTML = `<span style="color:var(--green)">✓ Test email sent successfully to <b>${recipient}</b></span>`;
      } else {
        resEl.innerHTML = `<span style="color:var(--red)">✕ ${r?.error || 'Send failed'}</span>`;
      }
    } catch(e) {
      resEl.innerHTML = `<span style="color:var(--red)">✕ ${e.message}</span>`;
    }
  },

  async sendDigest() {
    const btn = document.querySelector('[onclick="EmailSettings.sendDigest()"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }

    // Save any pending recipient field changes before sending
    const g = id => document.getElementById(id)?.value?.trim() || '';
    const digestRecips = g('es_digestRecipients');
    if (digestRecips) {
      try { await App.api('PUT', '/email/settings', { digest_recipients: digestRecips }); } catch(e) {}
    }

    try {
      const r = await App.api('POST', '/email/digest', {});
      if (r && r.ok) {
        const msg = `✓ Digest sent to: ${r.recipients.join(', ')}`;
        if (window.App && App.toast) App.toast(msg, 'success');
        // Show inline result
        const resultDiv = document.getElementById('digestResult');
        if (resultDiv) {
          resultDiv.innerHTML = `<div style="margin-top:10px;padding:10px 14px;border-radius:8px;
            background:var(--pill-green-bg);color:var(--pill-green-text);
            border:1px solid var(--green);font-size:12px">
            ✓ ${r.message}<br>
            <span style="font-size:11px;color:var(--pill-green-text);opacity:.8">
              Recipients: ${r.recipients.join(', ')}
            </span>
          </div>`;
        }
      } else {
        const err = r?.error || 'Failed to send digest';
        if (window.App && App.toast) App.toast(err, 'error');
        const resultDiv = document.getElementById('digestResult');
        if (resultDiv) {
          resultDiv.innerHTML = `<div style="margin-top:10px;padding:10px 14px;border-radius:8px;
            background:var(--pill-red-bg);color:var(--pill-red-text);
            border:1px solid var(--red);font-size:12px">✕ ${err}</div>`;
        }
      }
    } catch(e) {
      const err = e.message || 'Network error';
      if (window.App && App.toast) App.toast(err, 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Send Digest Now'; }
    }
  },
};

window.EmailSettings = EmailSettings;

export default {
  'email-settings': { render: (c) => EmailSettings.renderSettings(c) },
};
