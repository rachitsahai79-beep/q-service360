# Q-Service360 Phase 5: GIS Map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a full India GIS Map using Leaflet.js — charger pins with CMC/ticket/warranty color layers, clustering, popup with quick actions, missing-coordinates table, and full-screen mode.

**Architecture:** Flask blueprint `routes/map.py` serves charger geo-data. Frontend `js/gis-map.js` loads Leaflet from CDN, renders India-centered map using the existing `frontend/static/geo/india-composite.geojson`, and exports a single `gis-map` page for the app router.

**Tech Stack:** Flask, SQLite, Leaflet.js v1.9 (CDN), vanilla JS, existing CSS design system. GeoJSON already at `frontend/static/geo/india-composite.geojson`.

**Prerequisite:** Phases 1–3 complete. 31 tests passing.

---

## File Map

| File | Change |
|---|---|
| `backend/routes/map.py` | New: `/api/map/chargers`, `/api/map/missing-coordinates`, `POST /api/map/update-coordinates` |
| `backend/app.py` | Register map blueprint |
| `frontend/js/gis-map.js` | New: full GIS map page |

---

## Task 1: Map API routes

**Files:**
- Create: `backend/routes/map.py`
- Modify: `backend/app.py`

- [ ] **Step 1: Create backend/routes/map.py**

```python
from flask import Blueprint, request, jsonify, session
from middleware.auth import require_login
from database.db import query, execute, now

bp = Blueprint('map', __name__, url_prefix='/api/map')


@bp.get('/chargers')
@require_login
def map_chargers():
    """Return all chargers with lat/lng for the map."""
    rows = query("""
        SELECT c.ocpp_id, c.charger_serial_no, c.customer_name, c.cpo_oem,
               c.address, c.city, c.state, c.zone, c.pin_code,
               c.latitude, c.longitude, c.capacity_kw, c.charger_type,
               c.cmc_status, c.cmc_start_date, c.cmc_end_date,
               c.warranty_status, c.warranty_valid_till,
               c.noc_activated, c.spoc_name,
               c.last_pm_date, c.next_pm_date,
               (SELECT COUNT(*) FROM tickets t
                WHERE t.ocpp_id = c.ocpp_id AND t.status = 'Open') AS open_ticket_count
        FROM charger_master c
        ORDER BY c.customer_name
    """)
    return jsonify(rows)


@bp.get('/missing-coordinates')
@require_login
def missing_coordinates():
    """Chargers with no lat or lng."""
    rows = query("""
        SELECT ocpp_id, charger_serial_no, customer_name, city, state, address,
               latitude, longitude
        FROM charger_master
        WHERE latitude IS NULL OR longitude IS NULL
           OR latitude = 0 OR longitude = 0
        ORDER BY customer_name
    """)
    return jsonify(rows)


@bp.post('/update-coordinates')
@require_login
def update_coordinates():
    data   = request.get_json(force=True)
    ocpp_id = (data.get('ocpp_id') or '').strip()
    lat     = data.get('latitude')
    lng     = data.get('longitude')
    if not ocpp_id:
        return jsonify(error='ocpp_id required'), 400
    try:
        lat = float(lat)
        lng = float(lng)
    except (TypeError, ValueError):
        return jsonify(error='latitude and longitude must be numbers'), 400
    rows = query('SELECT id FROM charger_master WHERE ocpp_id=?', (ocpp_id,))
    if not rows:
        return jsonify(error='Charger not found'), 404
    execute(
        'UPDATE charger_master SET latitude=?, longitude=?, updated_at=? WHERE ocpp_id=?',
        (lat, lng, now(), ocpp_id)
    )
    return jsonify(ok=True, ocpp_id=ocpp_id, latitude=lat, longitude=lng)
```

- [ ] **Step 2: Register in app.py**

Open `backend/app.py`. After the projects blueprint, add:
```python
    from routes.map import bp as map_bp
    app.register_blueprint(map_bp)
```

- [ ] **Step 3: Verify endpoints**

```bash
cd backend && python -c "
from app import create_app
app = create_app()
app.config['TESTING'] = True
with app.test_client() as c:
    c.post('/api/auth/seed-admin')
    c.post('/api/auth/login', json={'username':'admin','password':'Admin@1234'})
    r1 = c.get('/api/map/chargers')
    assert r1.status_code == 200 and isinstance(r1.get_json(), list)
    print('GET /api/map/chargers OK, count:', len(r1.get_json()))
    r2 = c.get('/api/map/missing-coordinates')
    assert r2.status_code == 200
    print('GET /api/map/missing-coordinates OK')
    # Test coordinate update
    from database.db import execute as ex
    ex(\"\"\"INSERT OR IGNORE INTO charger_master(ocpp_id, customer_name) VALUES('MAP-TEST','Map Co')\"\"\")
    r3 = c.post('/api/map/update-coordinates', json={'ocpp_id':'MAP-TEST','latitude':18.52,'longitude':73.85})
    assert r3.status_code == 200
    print('POST /api/map/update-coordinates OK')
    print('ALL MAP API CHECKS PASSED')
"
```

- [ ] **Step 4: Run full test suite**

```bash
cd backend && python -m pytest tests/ -v
```

Expected: 31 PASSED

- [ ] **Step 5: Commit**

```bash
git add backend/routes/map.py backend/app.py
git commit -m "feat: map API routes (chargers, missing-coordinates, update-coordinates)"
```

---

## Task 2: GIS Map frontend

**Files:**
- Create: `frontend/js/gis-map.js`

- [ ] **Step 1: Create frontend/js/gis-map.js**

```javascript
'use strict';

// Leaflet loaded from CDN in _injectLeaflet()
// GeoJSON at /static/geo/india-composite.geojson

const GISMap = {
  _map: null,
  _markers: null,   // Leaflet.markerClusterGroup or LayerGroup
  _allChargers: [],
  _colorLayer: 'cmc',
  _geojsonLayer: null,

  async renderDashboard(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:8px">
        <div>
          <div class="page-title">India GIS Map</div>
          <div class="page-desc">EV charger locations — click a pin for details</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <span style="font-size:11px;color:var(--text-3)">Colour by:</span>
          ${['cmc','ticket','warranty','noc'].map(l =>
            `<button class="btn btn-sm ${l==='cmc'?'btn-primary':'btn-outline'}"
                     id="layer-${l}" onclick="GISMap.setLayer('${l}')">${l.toUpperCase()}</button>`
          ).join('')}
          <button class="btn btn-outline btn-sm" onclick="GISMap.toggleFullscreen()">⤢ Full Screen</button>
        </div>
      </div>

      <!-- KPI strip -->
      <div class="kpi-grid" id="mapKpi" style="margin-bottom:12px">
        ${['Total Chargers','Mapped','Missing Coords','Active CMC','Open Tickets'].map(() =>
          '<div class="kpi-card"><div class="kpi-label">…</div><div class="kpi-value kv-slate">—</div></div>'
        ).join('')}
      </div>

      <!-- Filters -->
      <div class="filter-bar" style="margin-bottom:12px;flex-wrap:wrap">
        <span class="filter-label">Filter</span>
        <input  class="form-input" id="mfCustomer" placeholder="Customer"  style="width:130px" oninput="GISMap.applyFilters()">
        <select class="form-select" id="mfState"    style="width:110px"    onchange="GISMap.applyFilters()">
          <option value="">All States</option>
          ${['Andhra Pradesh','Delhi','Gujarat','Haryana','Karnataka','Kerala','Maharashtra','Punjab','Rajasthan','Tamil Nadu','Telangana','Uttar Pradesh','West Bengal'].map(s=>`<option>${s}</option>`).join('')}
        </select>
        <select class="form-select" id="mfCmc"      style="width:130px"    onchange="GISMap.applyFilters()">
          <option value="">All CMC</option>
          <option>Active</option><option>Not Active</option><option>Renewal Due</option><option>Excluded</option>
        </select>
        <button class="btn btn-outline btn-sm" onclick="GISMap.clearFilters()">Clear</button>
      </div>

      <!-- Map container -->
      <div id="gisMapContainer" style="width:100%;height:clamp(520px,72vh,820px);
                                        border-radius:12px;overflow:hidden;
                                        border:1px solid var(--card-border);
                                        background:var(--card-bg)">
        <div id="indiaMap" style="width:100%;height:100%"></div>
      </div>

      <!-- Missing coordinates table -->
      <div class="card" style="margin-top:16px" id="missingCoordsCard">
        <div class="card-header">
          <div class="card-title">Missing Coordinates</div>
          <span id="missingCount" class="badge badge-amber">—</span>
        </div>
        <table class="data-table" id="missingTable">
          <thead><tr>
            <th>OCPP ID</th><th>Customer</th><th>City</th><th>State</th><th>Address</th><th>Action</th>
          </tr></thead>
          <tbody><tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:16px">Loading…</td></tr></tbody>
        </table>
      </div>`;

    await GISMap._injectLeaflet();
    await GISMap._initMap();
    await GISMap._loadData();
  },

  async _injectLeaflet() {
    if (window.L) return;
    // Inject Leaflet CSS
    if (!document.getElementById('leaflet-css')) {
      const link = document.createElement('link');
      link.id   = 'leaflet-css';
      link.rel  = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }
    // Inject Leaflet JS
    await new Promise((resolve, reject) => {
      if (window.L) return resolve();
      const s  = document.createElement('script');
      s.src    = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  },

  async _initMap() {
    if (GISMap._map) {
      GISMap._map.remove();
      GISMap._map = null;
    }
    const L = window.L;
    GISMap._map = L.map('indiaMap', { zoomControl: true });

    // Tile layer
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(GISMap._map);

    // India boundary GeoJSON
    try {
      const resp = await fetch('/static/geo/india-composite.geojson');
      if (resp.ok) {
        const geo = await resp.json();
        GISMap._geojsonLayer = L.geoJSON(geo, {
          style: { color: '#2563eb', weight: 1.5, fillOpacity: 0.03 },
        }).addTo(GISMap._map);
        GISMap._map.fitBounds(GISMap._geojsonLayer.getBounds(), { padding: [20, 20] });
      } else {
        throw new Error('GeoJSON unavailable');
      }
    } catch {
      // Fallback: hard-coded India bounds
      GISMap._map.fitBounds([[6.5, 68.1], [35.7, 97.4]]);
    }

    // Resize on window resize
    window.addEventListener('resize', () => {
      setTimeout(() => GISMap._map && GISMap._map.invalidateSize(), 250);
    });
  },

  async _loadData() {
    const [chargers, missing] = await Promise.all([
      App.api('GET', '/map/chargers'),
      App.api('GET', '/map/missing-coordinates'),
    ]);
    if (!chargers) return;
    GISMap._allChargers = chargers;
    GISMap._renderKpis(chargers, missing || []);
    GISMap._renderPins(chargers);
    GISMap._renderMissingTable(missing || []);
  },

  _renderKpis(chargers, missing) {
    const total   = chargers.length;
    const mapped  = chargers.filter(c => c.latitude && c.longitude).length;
    const activeCMC = chargers.filter(c => c.cmc_status === 'Active').length;
    const openTix = chargers.reduce((s, c) => s + (c.open_ticket_count || 0), 0);
    const kpiEl = document.getElementById('mapKpi');
    if (!kpiEl) return;
    kpiEl.innerHTML = `
      <div class="kpi-card"><div class="kpi-label">Total Chargers</div><div class="kpi-value kv-blue">${total}</div></div>
      <div class="kpi-card"><div class="kpi-label">Mapped</div><div class="kpi-value kv-green">${mapped}</div></div>
      <div class="kpi-card"><div class="kpi-label">Missing Coords</div><div class="kpi-value kv-amber">${missing.length}</div></div>
      <div class="kpi-card"><div class="kpi-label">Active CMC</div><div class="kpi-value kv-green">${activeCMC}</div></div>
      <div class="kpi-card"><div class="kpi-label">Open Tickets</div><div class="kpi-value kv-red">${openTix}</div></div>`;
  },

  _pinColor(c, layer) {
    if (layer === 'cmc') {
      if (c.cmc_status === 'Active')       return '#10b981';
      if (c.cmc_status === 'Renewal Due')  return '#f59e0b';
      if (c.cmc_status === 'Not Active')   return '#ef4444';
      return '#94a3b8';
    }
    if (layer === 'ticket') {
      if (c.open_ticket_count > 0) return '#ef4444';
      return '#10b981';
    }
    if (layer === 'warranty') {
      if (c.warranty_status === 'Active')  return '#10b981';
      if (c.warranty_status === 'Expired') return '#ef4444';
      return '#f59e0b';
    }
    if (layer === 'noc') {
      return c.noc_activated === 'Yes' ? '#2563eb' : '#94a3b8';
    }
    return '#94a3b8';
  },

  _makeIcon(color) {
    const L = window.L;
    return L.divIcon({
      className: '',
      html: `<div style="width:14px;height:14px;border-radius:50%;background:${color};
                          border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7],
      popupAnchor: [0, -10],
    });
  },

  _renderPins(chargers) {
    const L = window.L;
    if (GISMap._markers) GISMap._map.removeLayer(GISMap._markers);
    GISMap._markers = L.layerGroup().addTo(GISMap._map);

    chargers.forEach(c => {
      if (!c.latitude || !c.longitude || c.latitude === 0 || c.longitude === 0) return;
      const color  = GISMap._pinColor(c, GISMap._colorLayer);
      const marker = L.marker([c.latitude, c.longitude], { icon: GISMap._makeIcon(color) });
      marker.bindPopup(GISMap._popupHTML(c), { maxWidth: 300 });
      GISMap._markers.addLayer(marker);
    });
  },

  _popupHTML(c) {
    return `
      <div style="font-family:system-ui,sans-serif;font-size:12px;min-width:220px">
        <div style="font-weight:700;font-size:13px;margin-bottom:4px">${c.ocpp_id}</div>
        <div style="color:#64748b;margin-bottom:8px">${c.customer_name || '—'} · ${c.city || '—'}, ${c.state || '—'}</div>
        <table style="width:100%;border-collapse:collapse">
          ${[
            ['Capacity', (c.capacity_kw||'—') + ' kW'],
            ['CMC Status', c.cmc_status || '—'],
            ['CMC Expires', c.cmc_end_date || '—'],
            ['Warranty', c.warranty_status || '—'],
            ['NOC Activated', c.noc_activated || '—'],
            ['Open Tickets', c.open_ticket_count || 0],
            ['SPOC', c.spoc_name || '—'],
            ['Next PM', c.next_pm_date || '—'],
          ].map(([k,v]) => `<tr>
            <td style="color:#94a3b8;font-size:10px;padding:2px 0;width:40%">${k}</td>
            <td style="font-weight:500;padding:2px 0">${v}</td>
          </tr>`).join('')}
        </table>
        <div style="display:flex;gap:6px;margin-top:8px">
          <a href="https://www.google.com/maps?q=${c.latitude},${c.longitude}" target="_blank"
             style="flex:1;text-align:center;padding:4px;background:#eff6ff;color:#2563eb;
                    border-radius:4px;text-decoration:none;font-size:10px;font-weight:600">
            Open in Maps
          </a>
        </div>
      </div>`;
  },

  applyFilters() {
    const customer = (document.getElementById('mfCustomer')?.value || '').toLowerCase();
    const state    = document.getElementById('mfState')?.value || '';
    const cmc      = document.getElementById('mfCmc')?.value || '';
    const filtered = GISMap._allChargers.filter(c => {
      if (customer && !(c.customer_name || '').toLowerCase().includes(customer)) return false;
      if (state    && c.state !== state) return false;
      if (cmc      && c.cmc_status !== cmc) return false;
      return true;
    });
    GISMap._renderPins(filtered);
  },

  clearFilters() {
    ['mfCustomer','mfState','mfCmc'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    GISMap._renderPins(GISMap._allChargers);
  },

  setLayer(layer) {
    GISMap._colorLayer = layer;
    ['cmc','ticket','warranty','noc'].forEach(l => {
      const btn = document.getElementById(`layer-${l}`);
      if (btn) btn.className = `btn btn-sm ${l===layer?'btn-primary':'btn-outline'}`;
    });
    GISMap.applyFilters();
  },

  toggleFullscreen() {
    const container = document.getElementById('gisMapContainer');
    if (!container) return;
    if (!document.fullscreenElement) {
      container.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
    setTimeout(() => GISMap._map && GISMap._map.invalidateSize(), 300);
  },

  _renderMissingTable(missing) {
    const cntEl = document.getElementById('missingCount');
    if (cntEl) cntEl.textContent = `${missing.length} records`;
    const tbody = missing.map(c => `
      <tr>
        <td><strong>${c.ocpp_id}</strong></td>
        <td>${c.customer_name || '—'}</td>
        <td>${c.city || '—'}</td>
        <td>${c.state || '—'}</td>
        <td style="font-size:11px">${c.address || '—'}</td>
        <td>
          <button class="btn btn-outline btn-sm"
                  onclick="GISMap.showCoordModal('${c.ocpp_id}')">Set Coords</button>
        </td>
      </tr>`).join('');
    const tbodyEl = document.querySelector('#missingTable tbody');
    if (tbodyEl) tbodyEl.innerHTML = tbody ||
      '<tr><td colspan="6" style="text-align:center;color:var(--text-3);padding:16px">All chargers have coordinates ✓</td></tr>';
  },

  showCoordModal(ocppId) {
    const existing = document.getElementById('coordModal');
    if (existing) existing.remove();
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-backdrop open" id="coordModal">
        <div class="modal" style="min-width:360px;max-width:440px">
          <div class="modal-header">
            <div class="modal-title">Set Coordinates — ${ocppId}</div>
            <button class="modal-close" onclick="document.getElementById('coordModal').remove()">✕</button>
          </div>
          <div class="form-grid-2">
            <div class="form-group">
              <label class="form-label">Latitude</label>
              <input class="form-input" id="coord_lat" placeholder="e.g. 18.5204">
            </div>
            <div class="form-group">
              <label class="form-label">Longitude</label>
              <input class="form-input" id="coord_lng" placeholder="e.g. 73.8567">
            </div>
          </div>
          <div id="coordError" style="color:var(--red);font-size:12px;min-height:18px"></div>
          <div class="modal-footer">
            <button class="btn btn-outline" onclick="document.getElementById('coordModal').remove()">Cancel</button>
            <button class="btn btn-primary" onclick="GISMap.saveCoords('${ocppId}')">Save</button>
          </div>
        </div>
      </div>`);
  },

  async saveCoords(ocppId) {
    const lat    = parseFloat(document.getElementById('coord_lat')?.value);
    const lng    = parseFloat(document.getElementById('coord_lng')?.value);
    const errEl  = document.getElementById('coordError');
    if (isNaN(lat) || isNaN(lng)) { errEl.textContent = 'Enter valid latitude and longitude'; return; }
    try {
      await App.api('POST', '/map/update-coordinates', { ocpp_id: ocppId, latitude: lat, longitude: lng });
      document.getElementById('coordModal').remove();
      await GISMap._loadData(); // refresh map + table
    } catch (e) {
      errEl.textContent = e.message;
    }
  },
};

window.GISMap = GISMap;

export default {
  'gis-map': { render: (c) => GISMap.renderDashboard(c) },
};
```

- [ ] **Step 2: Add gis-map to MODULE_MAP in app.js**

Open `frontend/js/app.js`. The MODULE_MAP already has `'gis-map': '/js/gis-map.js'` from Phase 1. Verify it's there. If missing, add it.

- [ ] **Step 3: Verify JS syntax**

```bash
node --check D:\Q-Service360\frontend\js\gis-map.js && echo "JS OK"
```

- [ ] **Step 4: Commit**

```bash
git add frontend/js/gis-map.js
git commit -m "feat: GIS Map — Leaflet India map, pin layers, popups, missing-coords table"
```

---

## Phase 5 Complete — Verification Checklist

- [ ] `GET /api/map/chargers` returns list (possibly empty if no chargers with lat/lng yet)
- [ ] `GET /api/map/missing-coordinates` returns chargers without coordinates
- [ ] `POST /api/map/update-coordinates` updates lat/lng for a charger
- [ ] Navigate to `#gis-map` — India map loads centered on India
- [ ] KPI strip shows Total/Mapped/Missing/Active CMC/Open Tickets
- [ ] Colour layer buttons (CMC/TICKET/WARRANTY/NOC) switch pin colours
- [ ] Clicking a pin shows popup with charger details
- [ ] "Open in Maps" link in popup works
- [ ] Missing Coordinates table shows chargers without lat/lng
- [ ] "Set Coords" modal saves and refreshes map
- [ ] 31 tests still pass: `cd backend && python -m pytest tests/ -v`
