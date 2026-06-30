'use strict';

const Configuration = {

  async renderConfig(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">System Configuration</div>
        <div class="page-desc">Admin settings for system behavior</div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">Settings</div>
        </div>
        <div id="configForm" style="padding:20px">Loading...</div>
      </div>`;

    await this.loadConfig();
  },

  async loadConfig() {
    const configs = await App.api('GET', '/admin/config');
    if (!configs) return;

    let html = `<div style="max-width:500px">`;
    for (const cfg of configs) {
      html += `
        <div class="form-group" style="margin-bottom:20px">
          <label>${this.formatLabel(cfg.config_key)}</label>
          <div style="font-size:12px; color:var(--text-2); margin-bottom:4px">${cfg.description || ''}</div>`;

      if (cfg.config_type === 'int') {
        html += `<input type="number" id="cfg_${cfg.config_key}" value="${cfg.config_value}" style="width:100%; padding:8px; border:1px solid var(--border); border-radius:4px">`;
      } else if (cfg.config_type === 'boolean') {
        const checked = cfg.config_value === '1' ? 'checked' : '';
        html += `<input type="checkbox" id="cfg_${cfg.config_key}" ${checked} style="width:18px; height:18px">`;
      } else {
        html += `<input type="text" id="cfg_${cfg.config_key}" value="${cfg.config_value}" style="width:100%; padding:8px; border:1px solid var(--border); border-radius:4px">`;
      }
      html += `</div>`;
    }
    html += `
      <div style="margin-top:30px">
        <button onclick="Configuration.saveConfig()" class="btn btn-primary" style="width:100%">Save Changes</button>
      </div>
    </div>`;

    document.getElementById('configForm').innerHTML = html;
  },

  formatLabel(key) {
    return key.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  },

  async saveConfig() {
    const configs = await App.api('GET', '/admin/config');
    for (const cfg of configs) {
      const el = document.getElementById(`cfg_${cfg.config_key}`);
      if (!el) continue;

      let value = el.type === 'checkbox' ? (el.checked ? '1' : '0') : el.value;
      try {
        await App.api('PUT', `/admin/config/${cfg.config_key}`, { config_value: value });
      } catch (err) {
        App.toast(`Failed to save ${cfg.config_key}`, 'error');
        return;
      }
    }
    App.toast('Configuration saved', 'success');
  }
};

window.Configuration = Configuration;
export default { 'admin-config': { render: (c) => Configuration.renderConfig(c) } };
