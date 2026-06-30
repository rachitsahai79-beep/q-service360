'use strict';

// ── AUTH ────────────────────────────────────────────────────────────────────
const Auth = (() => {
  async function checkSession() {
    try {
      const r = await fetch('/api/auth/me', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Accept': 'application/json' }
      });
      if (r.ok) return r.json();
      return null;
    } catch (e) {
      console.error('Session check failed:', e);
      return null;
    }
  }
  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    localStorage.removeItem('qs360_user');
    window.location.href = '/';
  }
  return { checkSession, logout };
})();

// ── APP ─────────────────────────────────────────────────────────────────────
const App = (() => {
  // ── NAV DEFINITION ────────────────────────────────────────────────────────
  const NAV = [
    { id: 'dashboard', label: 'Dashboard', icon: '🏠', page: 'dashboard' },
    '_divider',
    { id: 'tickets', label: 'Tickets', icon: '🎫', children: [
        { id: 'ticket-dashboard', label: 'Ticket Dashboard', page: 'ticket-dashboard' },
        { id: 'all-tickets',      label: 'All Tickets',      page: 'all-tickets' },
        { id: 'raise-ticket',     label: 'Raise Ticket',     page: 'raise-ticket' },
    ]},
    { id: 'cmc', label: 'CMC', icon: '⚡', children: [
        { id: 'cmc-dashboard', label: 'Dashboard',      page: 'cmc-dashboard' },
        { id: 'cmc-chargers',  label: 'Charger Master', page: 'cmc-chargers' },
        { id: 'cmc-contracts', label: 'Contracts',      page: 'cmc-contracts' },
        { id: 'cmc-payments',  label: 'Payments',       page: 'cmc-payments' },
        { id: 'cmc-contacts',  label: 'Contacts',       page: 'contacts' },
        { id: 'cmc-upload',    label: 'Upload CSV',     page: 'cmc-upload' },
    ]},
    { id: 'q2c', label: 'Quotation-to-Cash', icon: '💰', children: [
        { id: 'q2c-pipeline',   label: 'Pipeline',        page: 'q2c-pipeline'   },
        { id: 'q2c-quotations', label: 'Quotations',      page: 'q2c-quotations' },
        { id: 'q2c-pos',        label: 'Purchase Orders', page: 'q2c-pos'        },
        { id: 'q2c-invoices',   label: 'Invoices',        page: 'q2c-invoices'   },
    ]},
    { id: 'projects', label: 'Project Portfolio', icon: '📋', children: [
        { id: 'pp-dashboard',  label: 'Dashboard',          page: 'pp-dashboard' },
        { id: 'pp-tracker',    label: 'Project Tracker',    page: 'pp-tracker' },
        { id: 'pp-milestones', label: 'Milestones',         page: 'pp-milestones' },
        { id: 'pp-gantt',      label: 'Gantt / Roadmap',    page: 'pp-gantt' },
        { id: 'pp-timeline',   label: 'Quarterly Timeline', page: 'pp-timeline' },
        { id: 'pp-status',     label: 'Status Tracker',     page: 'pp-status' },
        { id: 'pp-intake',     label: 'Intake Form',        page: 'pp-intake' },
    ]},
    { id: 'gismap', label: 'GIS Map', icon: '🗺️', page: 'gis-map' },
    '_divider',
    { id: 'monitoring', label: 'Monitoring', icon: '📡', children: [
        { id: 'mon-overview',   label: 'Overview',       page: 'mon-overview' },
        { id: 'mon-infra',      label: 'Infrastructure', page: 'mon-infra' },
        { id: 'mon-perf',       label: 'Performance',    page: 'mon-perf' },
        { id: 'mon-chargers',   label: 'Chargers',       page: 'mon-chargers' },
        { id: 'mon-alerts',     label: 'Alerts',         page: 'mon-alerts' },
        { id: 'mon-containers', label: 'Containers',     page: 'mon-containers' },
    ]},
    { id: 'admin', label: 'Admin', icon: '⚙️', children: [
        { id: 'admin-users',  label: 'Users',          page: 'admin-users'  },
        { id: 'admin-roles',  label: 'Roles',          page: 'admin-roles'  },
        { id: 'admin-config', label: 'Configuration',  page: 'admin-config' },
        { id: 'admin-audit',  label: 'Audit Log',      page: 'admin-audit'  },
        { id: 'admin-backup', label: 'Backup/Restore', page: 'admin-backup' },
    ]},
    { id: 'upload', label: 'Upload Center',       icon: '📤', page: 'upload-center'  },
    { id: 'email',  label: 'Email Notifications', icon: '✉️', page: 'email-settings' },
  ];

  // ── STATE ─────────────────────────────────────────────────────────────────
  let _collapsed  = localStorage.getItem('qs360_sb_collapsed') === '1';
  let _theme      = localStorage.getItem('qs360_theme') || 'light';
  let _activePage = null;
  let _perms      = null;
  let _role       = null;
  const _pageCache = {};

  // ── MODULE MAP ────────────────────────────────────────────────────────────
  const MODULE_MAP = {
    'cmc-dashboard': '/js/cmc.js', 'cmc-chargers': '/js/cmc.js',
    'cmc-contracts': '/js/cmc.js', 'cmc-payments': '/js/cmc.js',
    'cmc-upload': '/js/cmc.js',
    'pp-dashboard': '/js/project-portfolio.js', 'pp-tracker': '/js/project-portfolio.js',
    'pp-milestones': '/js/project-portfolio.js', 'pp-gantt': '/js/project-portfolio.js',
    'pp-timeline': '/js/project-portfolio.js', 'pp-status': '/js/project-portfolio.js',
    'pp-intake': '/js/project-portfolio.js',
    'ww-kanban': '/js/workweave.js', 'ww-sprints': '/js/workweave.js',
    'ww-tasks': '/js/workweave.js', 'ww-stories': '/js/workweave.js',
    'ww-epics': '/js/workweave.js',
    'gis-map': '/js/gis-map.js',
    'email-settings': '/js/email-notifications.js',
    'admin-users':    '/js/admin.js',
    'admin-roles':    '/js/admin.js',
    'admin-audit':    '/js/admin.js',
    'admin-backup':   '/js/admin.js',
    'rule-files':     '/js/admin.js',
    'upload-center':  '/js/upload-center.js',
    'mon-overview':   '/js/monitoring.js',
    'mon-alerts':     '/js/monitoring.js',
    'mon-infra':      '/js/monitoring.js',
    'mon-perf':       '/js/monitoring.js',
    'mon-chargers':   '/js/monitoring.js',
    'mon-containers': '/js/monitoring.js',
    'dashboard': '/js/pages/dashboard.js',
    'ticket-dashboard': '/js/tickets.js',
    'all-tickets': '/js/tickets.js',
    'raise-ticket': '/js/tickets.js',
    'tickets-management': '/js/pages/tickets.js',
    'contacts': '/js/contacts.js',
    'q2c-pipeline':   '/js/q2c.js',
    'q2c-quotations': '/js/q2c.js',
    'q2c-pos':        '/js/q2c.js',
    'q2c-invoices':   '/js/q2c.js',
    'admin-config': '/js/configuration.js',
  };

  // ── INIT ──────────────────────────────────────────────────────────────────
  async function init() {
    _applyTheme(_theme);
    if (_collapsed) document.getElementById('sidebar').classList.add('collapsed');

    const user = await Auth.checkSession();
    if (!user) { window.location.href = '/'; return; }
    _perms = user.permissions || null;
    _role  = user.role || null;
    _setUser(user);
    _buildNav();

    const page = window.location.hash.replace('#', '') || 'dashboard';
    navigate(page);

    window.addEventListener('hashchange', () => {
      const p = window.location.hash.replace('#', '') || 'dashboard';
      navigate(p);
    });
  }

  // ── NAV BUILD ─────────────────────────────────────────────────────────────
  function _canView(moduleId) {
    if (_role === 'Admin' || !_perms) return true;   // admin / legacy = full
    const p = _perms[moduleId];
    return p ? p.view === true : true;
  }

  function _buildNav() {
    const nav = document.getElementById('sbNav');
    nav.innerHTML = '';
    for (const item of NAV) {
      if (item === '_divider') {
        nav.insertAdjacentHTML('beforeend', '<div class="nav-divider"></div>');
        continue;
      }
      if (item.id && !_canView(item.id)) continue;
      if (item.children) {
        nav.insertAdjacentHTML('beforeend', `
          <div class="nav-item" id="nav-${item.id}" data-tip="${item.label}"
               onclick="App._toggleGroup('${item.id}')">
            <div class="nav-icon">${item.icon}</div>
            <span class="nav-label">${item.label}</span>
            <span class="nav-arrow">▶</span>
          </div>
          <div class="nav-sub-group" id="nsub-${item.id}">
            ${item.children.map(c =>
              `<div class="nav-sub-item" id="nav-${c.id}"
                    onclick="App.navigate('${c.page}')">${c.label}</div>`
            ).join('')}
          </div>`);
      } else {
        nav.insertAdjacentHTML('beforeend', `
          <div class="nav-item" id="nav-${item.id}" data-tip="${item.label}"
               onclick="App.navigate('${item.page}')">
            <div class="nav-icon">${item.icon}</div>
            <span class="nav-label">${item.label}</span>
          </div>`);
      }
    }
  }

  function _toggleGroup(id) {
    const group = document.getElementById(`nsub-${id}`);
    const btn   = document.getElementById(`nav-${id}`);
    if (!group) return;
    const open = group.classList.toggle('open');
    btn.classList.toggle('open', open);
  }

  // ── NAVIGATION ────────────────────────────────────────────────────────────
  function navigate(page) {
    _activePage = page;
    if (window.location.hash !== '#' + page) {
      history.replaceState(null, '', '#' + page);
    }

    // Reset active states
    document.querySelectorAll('.nav-item, .nav-sub-item').forEach(el => el.classList.remove('active'));

    // Activate the matching item
    const el = document.getElementById(`nav-${page}`);
    if (el) {
      el.classList.add('active');
      // Also open the parent group if this is a sub-item
      const group = el.closest('.nav-sub-group');
      if (group) {
        group.classList.add('open');
        const parentId = group.id.replace('nsub-', '');
        const parentEl = document.getElementById(`nav-${parentId}`);
        if (parentEl) parentEl.classList.add('open');
      }
    }

    const content = document.getElementById('pageContent');
    content.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:200px;color:var(--text-3)">Loading…</div>`;
    _loadPage(page, content);
  }

  async function _loadPage(page, container) {
    const src = MODULE_MAP[page];
    if (!src) {
      container.innerHTML = `
        <div class="page-header">
          <div class="page-title">${page.replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase())}</div>
          <div class="page-desc">This module will be implemented in a future phase.</div>
        </div>`;
      return;
    }
    try {
      // Cache the module object (not the page renderer) to avoid re-importing
      if (!_pageCache[src]) {
        const mod = await import(src);
        _pageCache[src] = mod.default || {};
      }
      const pageMap = _pageCache[src];
      if (pageMap[page] && typeof pageMap[page].render === 'function') {
        pageMap[page].render(container);
      } else {
        container.innerHTML = `
          <div class="page-header">
            <div class="page-title">${page}</div>
            <div class="page-desc">Module loaded — page renderer not yet available.</div>
          </div>`;
      }
    } catch (err) {
      container.innerHTML = `
        <div class="page-header">
          <div class="page-title">${page}</div>
          <div class="page-desc" style="color:var(--red)">Module not yet implemented.</div>
        </div>`;
    }
  }

  // ── THEME ─────────────────────────────────────────────────────────────────
  function _applyTheme(t) {
    _theme = t;
    document.documentElement.setAttribute('data-theme', t);
    localStorage.setItem('qs360_theme', t);
    const btn = document.getElementById('themeBtn');
    if (btn) btn.textContent = t === 'dark' ? '☀️' : '🌙';
  }

  function toggleTheme() {
    _applyTheme(_theme === 'dark' ? 'light' : 'dark');
  }

  // ── SIDEBAR ───────────────────────────────────────────────────────────────
  function toggleSidebar() {
    _collapsed = !_collapsed;
    document.getElementById('sidebar').classList.toggle('collapsed', _collapsed);
    localStorage.setItem('qs360_sb_collapsed', _collapsed ? '1' : '0');
  }

  // ── USER ──────────────────────────────────────────────────────────────────
  function _setUser(user) {
    const initials = (user.name || user.username || '?')
      .split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
    ['sbAvatar', 'userAvatar'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = initials;
    });
    const nameEl = document.getElementById('sbUserName');
    const roleEl = document.getElementById('sbUserRole');
    if (nameEl) nameEl.textContent = user.name || user.username;
    if (roleEl) roleEl.textContent = user.role;
  }

  function showUserMenu() {
    // Remove existing menu
    const existing = document.getElementById('userMenuDropdown');
    if (existing) { existing.remove(); return; }

    const avatar = document.getElementById('userAvatar');
    const rect   = avatar.getBoundingClientRect();
    const menu   = document.createElement('div');
    menu.id = 'userMenuDropdown';
    menu.style.cssText = `
      position:fixed;top:${rect.bottom + 6}px;right:${window.innerWidth - rect.right}px;
      background:var(--card-bg);border:1px solid var(--card-border);border-radius:10px;
      padding:8px;min-width:200px;z-index:999;
      box-shadow:0 8px 24px rgba(0,0,0,.15);`;

    const userName = document.getElementById('sbUserName')?.textContent || 'User';
    const userRole = document.getElementById('sbUserRole')?.textContent || '';

    menu.innerHTML = `
      <div style="padding:8px 10px;border-bottom:1px solid var(--card-border);margin-bottom:6px">
        <div style="font-weight:700;font-size:12.5px;color:var(--text-1)">${userName}</div>
        <div style="font-size:11px;color:var(--text-3)">${userRole}</div>
      </div>
      <div onclick="App.showUserMenu()" style="padding:7px 10px;border-radius:6px;cursor:pointer;font-size:12px;color:var(--text-2)"
           onmouseover="this.style.background='var(--row-hover)'" onmouseout="this.style.background=''">
        ⚙️ Notification Settings
      </div>
      <div onclick="Auth.logout()" style="padding:7px 10px;border-radius:6px;cursor:pointer;font-size:12px;color:var(--red)"
           onmouseover="this.style.background='var(--row-hover)'" onmouseout="this.style.background=''">
        → Logout
      </div>`;

    document.body.appendChild(menu);
    // Close on outside click
    setTimeout(() => {
      document.addEventListener('click', function close(e) {
        if (!menu.contains(e.target) && e.target !== avatar) {
          menu.remove();
          document.removeEventListener('click', close);
        }
      });
    }, 10);
  }

  // ── API HELPER ────────────────────────────────────────────────────────────
  async function api(method, path, body) {
    const opts = { method, headers: { 'Content-Type': 'application/json' } };
    if (body !== undefined) opts.body = JSON.stringify(body);
    const r = await fetch('/api' + path, opts);
    if (r.status === 401) { window.location.href = '/'; return null; }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
    return data;
  }

  function toast(message, type = 'success') {
    let container = document.getElementById('toastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toastContainer';
      document.body.appendChild(container);
    }
    const t = document.createElement('div');
    t.className = `toast toast-${type}`;
    t.textContent = message;
    container.appendChild(t);
    setTimeout(() => t.remove(), 4000);
  }

  return { init, navigate, toggleTheme, toggleSidebar, showUserMenu, _toggleGroup, api, toast };
})();

// Make Auth available globally for inline onclick handlers
window.Auth = Auth;
window.App  = App;

document.addEventListener('DOMContentLoaded', () => App.init());
