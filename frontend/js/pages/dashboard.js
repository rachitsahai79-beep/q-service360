'use strict';

/* ─────────────────────────────────────────────────────────────────────────────
   Executive Dashboard  —  matches the reference screenshot
───────────────────────────────────────────────────────────────────────────── */

function sparkline(canvasId, values, color) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const min = Math.min(...values), max = Math.max(...values) || 1;
  ctx.clearRect(0, 0, W, H);
  ctx.beginPath();
  ctx.strokeStyle = color || '#10b981';
  ctx.lineWidth = 2; ctx.lineJoin = 'round';
  values.forEach((v, i) => {
    const x = (i / (values.length - 1)) * W;
    const y = H - ((v - min) / (max - min + 0.001)) * (H * 0.8) - H * 0.1;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.stroke();
}

const Dashboard = {
  _map: null,
  _cpuHistory: [],

  async render(container) {
    const today = new Date();
    const fmt = d => d.toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric' });
    const weekAgo = new Date(today); weekAgo.setDate(weekAgo.getDate() - 6);

    container.innerHTML = `
      <div style="display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px">
        <div>
          <div style="font-size:26px;font-weight:800;color:var(--text-1);line-height:1.1">Executive Dashboard</div>
          <div style="font-size:13px;color:var(--text-3);margin-top:3px">Q-Service360 platform overview</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <div style="display:flex;align-items:center;gap:6px;background:var(--card-bg);
                       border:1px solid var(--card-border);border-radius:7px;padding:6px 14px;
                       font-size:12px;color:var(--text-2)">
            📅 <span>${fmt(weekAgo)} – ${fmt(today)}</span> <span style="color:var(--text-3)">▾</span>
          </div>
          <button class="btn btn-outline btn-sm" onclick="Dashboard.render(document.getElementById('pageContent'))">↻</button>
          <div style="position:relative">
            <button class="btn btn-outline btn-sm" id="filterToggle"
                    onclick="document.getElementById('filterPanel').classList.toggle('hidden')">
              ⚙ Filters
            </button>
            <div id="filterPanel" class="hidden" style="
              position:absolute;top:calc(100% + 6px);right:0;z-index:9000;
              background:white;border:1px solid #e2e8f0;border-radius:10px;
              padding:14px;min-width:240px;box-shadow:0 8px 24px rgba(0,0,0,.15);
              font-family:system-ui,sans-serif">
              <div style="font-size:12px;font-weight:700;color:#374151;margin-bottom:10px">Map Filters</div>
              <div style="margin-bottom:10px">
                <label style="font-size:11px;font-weight:600;color:#6b7280;display:block;margin-bottom:4px">CMC STATUS</label>
                <select id="df_cmc" onchange="Dashboard._applyMapFilter()"
                        style="width:100%;border:1px solid #e2e8f0;border-radius:6px;padding:6px 8px;font-size:12px;color:#374151">
                  <option value="">All Statuses</option>
                  <option value="Active">Active CMC</option>
                  <option value="Not Active">Not Active</option>
                  <option value="Renewal Due">Renewal Due</option>
                  <option value="Excluded">Excluded</option>
                </select>
              </div>
              <div style="margin-bottom:10px">
                <label style="font-size:11px;font-weight:600;color:#6b7280;display:block;margin-bottom:4px">STATE</label>
                <select id="df_state" onchange="Dashboard._applyMapFilter()"
                        style="width:100%;border:1px solid #e2e8f0;border-radius:6px;padding:6px 8px;font-size:12px;color:#374151">
                  <option value="">All States</option>
                  ${['Andhra Pradesh','Assam','Delhi','Gujarat','Haryana','Karnataka','Kerala','Maharashtra','Punjab','Rajasthan','Tamil Nadu','Telangana','Uttar Pradesh','West Bengal'].map(s=>`<option>${s}</option>`).join('')}
                </select>
              </div>
              <div style="display:flex;gap:8px;margin-top:12px">
                <button onclick="Dashboard._clearMapFilter()"
                        style="flex:1;padding:6px;border:1px solid #e2e8f0;border-radius:6px;
                               background:white;font-size:12px;cursor:pointer;color:#374151">Clear</button>
                <button onclick="document.getElementById('filterPanel').classList.add('hidden')"
                        style="flex:1;padding:6px;border:none;border-radius:6px;
                               background:#2563eb;color:white;font-size:12px;font-weight:600;cursor:pointer">Apply</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- India Overview — full-width map with floating overlays -->
      <div class="card" style="margin-bottom:16px;overflow:hidden">
        <div style="display:flex;align-items:center;gap:8px;padding:8px 14px 6px">
          <span style="font-size:13px;font-weight:700;color:var(--text-1)">India Overview</span>
          <span style="font-size:11px;color:var(--green)">● Live Charger Map</span>
        </div>
        <!-- Full-width map with overlay panels -->
        <div style="position:relative;width:100%;height:clamp(420px,58vh,680px)">
          <div id="execIndiaMap" style="width:100%;height:100%"></div>

          <!-- Legend overlay — top-left -->
          <div id="mapLegend" style="
            position:absolute;top:12px;left:12px;z-index:500;
            background:rgba(255,255,255,0.92);backdrop-filter:blur(6px);
            border:1px solid #e2e8f0;border-radius:10px;
            padding:12px 14px;min-width:180px;
            box-shadow:0 4px 16px rgba(0,0,0,.12);
            font-family:system-ui,sans-serif">
          </div>

          <!-- Total chargers overlay — top-right -->
          <div style="
            position:absolute;top:12px;right:12px;z-index:500;
            background:rgba(255,255,255,0.92);backdrop-filter:blur(6px);
            border:1px solid #e2e8f0;border-radius:10px;
            padding:12px 16px;text-align:center;
            box-shadow:0 4px 16px rgba(0,0,0,.12);
            font-family:system-ui,sans-serif">
            <div style="font-size:11px;color:#94a3b8;margin-bottom:2px">🔌 Total Chargers</div>
            <div style="font-size:28px;font-weight:800;color:#2563eb;line-height:1" id="mapTotalVal">—</div>
            <div style="font-size:10px;color:#94a3b8;margin-top:2px">Across India</div>
          </div>
        </div>
      </div>

      <!-- Two columns -->
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px">

        <!-- Charger Command Center -->
        <div class="card" style="padding:18px">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px">
            <div style="width:36px;height:36px;background:#e8f0fe;border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:18px">⚡</div>
            <div>
              <div style="font-size:14px;font-weight:700;color:var(--text-1)">Charger Command Center</div>
              <div style="font-size:11px;color:var(--text-3)">Keeping the network charged and ready</div>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px" id="cccGrid">
            ${Array(6).fill('<div style="background:var(--kpi-bg);border:1px solid var(--card-border);border-radius:10px;height:76px"></div>').join('')}
          </div>
          <div style="margin-top:10px;background:var(--kpi-bg);border:1px solid var(--card-border);
                       border-radius:10px;padding:12px;display:flex;align-items:center;gap:12px">
            <div style="width:36px;height:36px;background:#f0fdf4;border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:18px">🖥️</div>
            <div>
              <div style="font-size:10px;color:var(--text-3);font-weight:700;text-transform:uppercase;letter-spacing:.04em">CPU Usage</div>
              <div style="font-size:20px;font-weight:800;color:var(--green)" id="cpuVal">—</div>
            </div>
            <canvas id="cpuSparkline" width="140" height="40" style="flex:1"></canvas>
            <div style="font-size:11px;font-weight:600" id="cpuStatus" style="color:var(--green)">Healthy</div>
          </div>
        </div>

        <!-- Project Portfolio -->
        <div class="card" style="padding:18px">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px">
            <div style="width:36px;height:36px;background:#fef3c7;border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:18px">💼</div>
            <div>
              <div style="font-size:14px;font-weight:700;color:var(--text-1)">Project Portfolio</div>
              <div style="font-size:11px;color:var(--text-3)" id="ppQuip">Loading…</div>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:12px" id="ppGrid">
            ${Array(3).fill('<div style="background:var(--kpi-bg);border:1px solid var(--card-border);border-radius:10px;height:90px"></div>').join('')}
          </div>
          <div style="background:var(--kpi-bg);border:1px solid var(--card-border);border-radius:10px;padding:14px">
            <div style="font-size:12px;font-weight:700;color:var(--text-1);margin-bottom:10px">Project Status Snapshot</div>
            <div id="ppBar" style="height:12px;border-radius:6px;overflow:hidden;display:flex;margin-bottom:10px;background:var(--card-border)"></div>
            <div id="ppLegend" style="display:flex;gap:14px;flex-wrap:wrap"></div>
          </div>
        </div>
      </div>

      <!-- Quick Insight -->
      <div style="background:var(--card-bg);border:1px solid var(--card-border);border-radius:12px;
                   padding:16px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px">
        <div style="display:flex;align-items:center;gap:12px">
          <span style="font-size:22px">⭐</span>
          <div>
            <div style="font-size:13px;font-weight:700;color:var(--text-1)">Quick Insight</div>
            <div style="font-size:12px;color:var(--text-3)" id="quickInsight">Analysing your network…</div>
          </div>
        </div>
        <button class="btn btn-outline btn-sm" onclick="App.navigate('mon-overview')" style="white-space:nowrap">
          📊 View Detailed Reports ›
        </button>
      </div>`;

    // Fetch each section independently so a permission error on one widget
    // (e.g. a CMC Manager with no Projects access) doesn't blank the whole page.
    const settled = await Promise.allSettled([
      App.api('GET', '/cmc/dashboard'),
      App.api('GET', '/projects/dashboard'),
      App.api('GET', '/monitoring/overview'),
      App.api('GET', '/cmc/chargers'),   // charger map sourced from CMC (accessible to CMC roles)
    ]);
    const val = i => settled[i].status === 'fulfilled' ? settled[i].value : null;
    const cmc = val(0), pp = val(1), mon = val(2), chargers = val(3);

    Dashboard._loadMap(chargers || []);
    Dashboard._loadCCC(cmc, mon);
    Dashboard._loadPP(pp);
    Dashboard._loadInsight(cmc, pp, mon);
  },

  _allChargers: [],   // kept for filter re-render

  async _loadMap(chargers) {
    Dashboard._allChargers = chargers;

    // ── Legend overlay ──────────────────────────────────────────────────────
    const active   = chargers.filter(c => c.cmc_status === 'Active').length;
    const renew    = chargers.filter(c => c.cmc_status === 'Renewal Due').length;
    const inactive = chargers.length - active - renew;

    const legend = document.getElementById('mapLegend');
    if (legend) legend.innerHTML = `
      <div style="font-size:11px;font-weight:700;color:#374151;margin-bottom:8px">India Overview</div>
      ${[['#10b981','Active Chargers',active],['#f59e0b','Renewal Due',renew],['#94a3b8','Inactive',inactive]]
        .map(([color,label,count]) => `
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;margin-bottom:5px">
            <div style="display:flex;align-items:center;gap:7px">
              <span style="width:10px;height:10px;border-radius:50%;background:${color};flex-shrink:0;display:inline-block"></span>
              <span style="color:#374151">${label}</span>
            </div>
            <strong style="color:#111827;margin-left:12px">${count.toLocaleString()}</strong>
          </div>`).join('')}`;

    const totalEl = document.getElementById('mapTotalVal');
    if (totalEl) totalEl.textContent = chargers.length.toLocaleString();

    // ── Inject Leaflet + MarkerCluster ──────────────────────────────────────
    if (!window.L) {
      for (const [id, href] of [
        ['leaflet-css',   'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'],
        ['cluster-css',   'https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css'],
        ['cluster-def',   'https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css'],
      ]) {
        if (!document.getElementById(id)) {
          const l = document.createElement('link');
          l.id = id; l.rel = 'stylesheet'; l.href = href;
          document.head.appendChild(l);
        }
      }
      await new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
        s.onload = res; s.onerror = rej;
        document.head.appendChild(s);
      });
    }
    if (!window.L.MarkerClusterGroup) {
      await new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = 'https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js';
        s.onload = res; s.onerror = rej;
        document.head.appendChild(s);
      });
    }

    if (Dashboard._map) { Dashboard._map.remove(); Dashboard._map = null; }
    const L = window.L;

    Dashboard._map = L.map('execIndiaMap', {
      zoomControl: true,
      attributionControl: false,
      preferCanvas: true,
    });

    // ── English-only tile layer (CartoDB Voyager) ───────────────────────────
    L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
      { subdomains:'abcd', maxZoom:19 }
    ).addTo(Dashboard._map);

    // ── Dark orange India boundary ──────────────────────────────────────────
    try {
      const resp = await fetch('/static/geo/india-composite.geojson');
      if (resp.ok) {
        const geo = await resp.json();
        const layer = L.geoJSON(geo, {
          style: {
            color:       '#c2410c',   // orange-700
            weight:      2.5,
            opacity:     0.9,
            fillColor:   '#fed7aa',   // orange-200
            fillOpacity: 0.08,
          }
        }).addTo(Dashboard._map);
        Dashboard._map.fitBounds(layer.getBounds(), { padding:[30,30], maxZoom:5 });
      } else throw new Error();
    } catch {
      Dashboard._map.fitBounds([[6.5,68.1],[35.7,97.4]]);
    }

    // ── Place markers and store cluster group for filter re-use ────────────
    Dashboard._renderMapMarkers(chargers);
  },

  _clusterGroup: null,

  _renderMapMarkers(chargers) {
    const L = window.L;
    if (!L || !Dashboard._map) return;

    // Remove previous cluster layer
    if (Dashboard._clusterGroup) {
      Dashboard._map.removeLayer(Dashboard._clusterGroup);
    }

    // Custom cluster icon
    Dashboard._clusterGroup = L.markerClusterGroup({
      maxClusterRadius: 50,
      iconCreateFunction(cluster) {
        const markers = cluster.getAllChildMarkers();
        const total   = markers.length;
        const active  = markers.filter(m => m.options._cmc === 'Active').length;
        const pct     = active / total;
        const color   = pct > 0.7 ? '#10b981' : pct > 0.3 ? '#f59e0b' : '#ef4444';
        const size    = total > 100 ? 40 : total > 20 ? 34 : 28;
        return L.divIcon({
          className: '',
          html: `<div style="
            background:${color};color:#fff;border-radius:50%;
            width:${size}px;height:${size}px;
            display:flex;align-items:center;justify-content:center;
            font-size:${size>34?12:10}px;font-weight:700;
            border:2.5px solid #fff;
            box-shadow:0 2px 8px rgba(0,0,0,.3)">${total>999?'999+':total}</div>`,
          iconSize: [size,size], iconAnchor: [size/2,size/2],
        });
      },
    });

    chargers.forEach(c => {
      if (!c.latitude || !c.longitude || c.latitude===0 || c.longitude===0) return;
      const cmc   = c.cmc_status || 'Unknown';
      const color = cmc==='Active' ? '#10b981' : cmc==='Renewal Due' ? '#f59e0b' : '#ef4444';
      const icon  = L.divIcon({
        className: '',
        html: `<div style="width:12px;height:12px;border-radius:50%;background:${color};
                            border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)"></div>`,
        iconSize:[12,12], iconAnchor:[6,6],
      });
      const marker = L.marker([c.latitude, c.longitude], { icon, _cmc: cmc });
      marker.bindPopup(`
        <div style="font-family:system-ui,sans-serif;font-size:12px;min-width:200px">
          <div style="font-weight:700;font-size:13px;margin-bottom:2px">${c.ocpp_id}</div>
          <div style="color:#64748b;margin-bottom:6px">${c.customer_name||'—'} · ${c.city||'—'}, ${c.state||'—'}</div>
          <table style="width:100%;border-collapse:collapse">
            ${[['CMC',c.cmc_status||'—'],['Capacity',(c.capacity_kw||'—')+' kW'],
               ['Warranty',c.warranty_status||'—'],['NOC',c.noc_activated||'—']]
              .map(([k,v])=>`<tr><td style="color:#94a3b8;font-size:10px;padding:1px 0;width:45%">${k}</td>
                                  <td style="font-weight:500">${v}</td></tr>`).join('')}
          </table>
        </div>`, { maxWidth:260 });
      Dashboard._clusterGroup.addLayer(marker);
    });

    Dashboard._map.addLayer(Dashboard._clusterGroup);
  },

  openMapModal() {
    // Remove any previous modal
    const prev = document.getElementById('fullMapModal');
    if (prev) prev.remove();

    document.body.insertAdjacentHTML('beforeend', `
      <div id="fullMapModal" style="
        position:fixed;inset:0;z-index:9999;
        background:rgba(0,0,0,.55);backdrop-filter:blur(4px);
        display:flex;flex-direction:column;align-items:center;justify-content:center;
        padding:16px">
        <div style="
          background:var(--card-bg);border-radius:16px;overflow:hidden;
          width:min(1200px,96vw);height:min(780px,90vh);
          display:flex;flex-direction:column;
          box-shadow:0 32px 80px rgba(0,0,0,.4)">
          <!-- Modal header -->
          <div style="display:flex;align-items:center;justify-content:space-between;
                       padding:14px 20px;border-bottom:1px solid var(--card-border);flex-shrink:0">
            <div style="display:flex;align-items:center;gap:10px">
              <span style="font-size:18px">🗺️</span>
              <div>
                <div style="font-size:15px;font-weight:700;color:var(--text-1)">India Charger Map</div>
                <div style="font-size:11px;color:var(--text-3)">${Dashboard._allChargers.length.toLocaleString()} chargers · Live view</div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:10px">
              <button class="btn btn-outline btn-sm" onclick="App.navigate('gis-map')">
                Open Full GIS Map →
              </button>
              <button onclick="document.getElementById('fullMapModal').remove()"
                      style="width:32px;height:32px;border-radius:8px;border:1px solid var(--card-border);
                             background:var(--kpi-bg);cursor:pointer;font-size:16px;
                             display:flex;align-items:center;justify-content:center;color:var(--text-3)">✕</button>
            </div>
          </div>
          <!-- Map fills remaining space -->
          <div id="modalMapContainer" style="flex:1;position:relative;overflow:hidden">
            <div id="fullMapInner" style="width:100%;height:100%"></div>
            <!-- Legend overlay -->
            <div id="modalMapLegend" style="
              position:absolute;top:12px;left:12px;z-index:500;
              background:rgba(255,255,255,.93);backdrop-filter:blur(6px);
              border:1px solid #e2e8f0;border-radius:10px;
              padding:12px 14px;min-width:180px;
              box-shadow:0 4px 16px rgba(0,0,0,.12);
              font-family:system-ui,sans-serif">
            </div>
          </div>
        </div>
      </div>`);

    // Close on backdrop click
    document.getElementById('fullMapModal').addEventListener('click', e => {
      if (e.target.id === 'fullMapModal') e.target.remove();
    });

    // Init map inside modal
    Dashboard._initModalMap();
  },

  async _initModalMap() {
    if (!window.L) return;
    const L = window.L;
    const map = L.map('fullMapInner', { zoomControl: true, attributionControl: false });
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
      { subdomains:'abcd', maxZoom:19 }).addTo(map);

    // India border
    try {
      const resp = await fetch('/static/geo/india-composite.geojson');
      if (resp.ok) {
        const geo = await resp.json();
        const layer = L.geoJSON(geo, {
          style: { color:'#c2410c', weight:2.5, opacity:0.9, fillColor:'#fed7aa', fillOpacity:0.06 }
        }).addTo(map);
        map.fitBounds(layer.getBounds(), { padding:[30,30], maxZoom:5 });
      } else throw new Error();
    } catch { map.fitBounds([[6.5,68.1],[35.7,97.4]]); }

    // Cluster group
    const cluster = L.markerClusterGroup({
      maxClusterRadius: 50,
      iconCreateFunction(c) {
        const ms = c.getAllChildMarkers();
        const tot = ms.length;
        const act = ms.filter(m => m.options._cmc === 'Active').length;
        const pct = act/tot;
        const col = pct>0.7?'#10b981':pct>0.3?'#f59e0b':'#ef4444';
        const sz  = tot>100?42:tot>20?34:28;
        return L.divIcon({
          className:'',
          html:`<div style="background:${col};color:#fff;border-radius:50%;width:${sz}px;height:${sz}px;
                             display:flex;align-items:center;justify-content:center;
                             font-size:${sz>34?12:10}px;font-weight:700;
                             border:2.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.3)">${tot>999?'999+':tot}</div>`,
          iconSize:[sz,sz], iconAnchor:[sz/2,sz/2],
        });
      },
    });

    Dashboard._allChargers.forEach(c => {
      if (!c.latitude || !c.longitude) return;
      const cmc   = c.cmc_status || 'Unknown';
      const color = cmc==='Active'?'#10b981':cmc==='Renewal Due'?'#f59e0b':'#ef4444';
      const icon  = L.divIcon({
        className:'',
        html:`<div style="width:12px;height:12px;border-radius:50%;background:${color};
                           border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)"></div>`,
        iconSize:[12,12], iconAnchor:[6,6],
      });
      L.marker([c.latitude, c.longitude], { icon, _cmc: cmc })
        .bindPopup(`<div style="font-family:system-ui,sans-serif;font-size:12px;min-width:180px">
          <b style="font-size:13px">${c.ocpp_id}</b><br>
          <span style="color:#64748b">${c.customer_name||'—'} · ${c.city||'—'}, ${c.state||'—'}</span><br><br>
          <b>CMC:</b> ${c.cmc_status||'—'}&nbsp;&nbsp;<b>Capacity:</b> ${c.capacity_kw||'—'} kW
        </div>`, { maxWidth:260 })
        .addTo(cluster);
    });

    map.addLayer(cluster);

    // Legend
    const active   = Dashboard._allChargers.filter(c => c.cmc_status==='Active').length;
    const renew    = Dashboard._allChargers.filter(c => c.cmc_status==='Renewal Due').length;
    const inactive = Dashboard._allChargers.length - active - renew;
    const legEl = document.getElementById('modalMapLegend');
    if (legEl) legEl.innerHTML = `
      <div style="font-size:11px;font-weight:700;color:#374151;margin-bottom:8px">Charger Status</div>
      ${[['#10b981','Active CMC',active],['#f59e0b','Renewal Due',renew],['#ef4444','Not Active/Expired',inactive]]
        .map(([col,lbl,cnt])=>`
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;margin-bottom:5px">
            <div style="display:flex;align-items:center;gap:7px">
              <span style="width:10px;height:10px;border-radius:50%;background:${col};display:inline-block"></span>
              <span style="color:#374151">${lbl}</span>
            </div>
            <strong style="color:#111827;margin-left:12px">${cnt.toLocaleString()}</strong>
          </div>`).join('')}
      <div style="border-top:1px solid #e2e8f0;margin-top:8px;padding-top:8px;font-size:12px;color:#374151">
        <b style="color:#111827">${Dashboard._allChargers.length.toLocaleString()}</b> Total Chargers
      </div>`;

    // Invalidate size after modal renders
    setTimeout(() => map.invalidateSize(), 100);
  },

  _applyMapFilter() {
    const cmc   = document.getElementById('df_cmc')?.value   || '';
    const state = document.getElementById('df_state')?.value || '';
    const filtered = Dashboard._allChargers.filter(c => {
      if (cmc   && c.cmc_status !== cmc)   return false;
      if (state && c.state     !== state)  return false;
      return true;
    });
    Dashboard._renderMapMarkers(filtered);
    // Update legend counts
    const active   = filtered.filter(c => c.cmc_status === 'Active').length;
    const renew    = filtered.filter(c => c.cmc_status === 'Renewal Due').length;
    const inactive = filtered.length - active - renew;
    const legend = document.getElementById('mapLegend');
    if (legend) legend.innerHTML = `
      <div style="font-size:11px;font-weight:700;color:#374151;margin-bottom:8px">India Overview ${cmc||state?'<span style="color:#f59e0b">(filtered)</span>':''}</div>
      ${[['#10b981','Active',active],['#f59e0b','Renewal Due',renew],['#94a3b8','Inactive',inactive]]
        .map(([color,label,count]) => `
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;margin-bottom:5px">
            <div style="display:flex;align-items:center;gap:7px">
              <span style="width:10px;height:10px;border-radius:50%;background:${color};flex-shrink:0;display:inline-block"></span>
              <span style="color:#374151">${label}</span>
            </div>
            <strong style="color:#111827;margin-left:12px">${count.toLocaleString()}</strong>
          </div>`).join('')}`;
    const totalEl = document.getElementById('mapTotalVal');
    if (totalEl) totalEl.textContent = filtered.length.toLocaleString();
  },

  _clearMapFilter() {
    ['df_cmc','df_state'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    Dashboard._applyMapFilter();
  },

  _loadCCC(cmc, mon) {
    const d = cmc || {};
    const m = mon || {};
    // Abbreviate large Indian numbers: ₹4.15 Cr, ₹12.4 L, etc.
    const fmt = n => {
      const v = Math.round(Number(n) || 0);
      if (v >= 1e7)  return `${(v/1e7).toFixed(2)} Cr`;
      if (v >= 1e5)  return `${(v/1e5).toFixed(1)} L`;
      return v.toLocaleString('en-IN');
    };

    const cards = [
      { icon:'🔌', label:'Total Chargers',  value:fmt(d.total_chargers),            sub:'Click to view map',     iconBg:'#e8f0fe', vc:'var(--blue)',  click:'Dashboard.openMapModal()' },
      { icon:'✅', label:'Active CMC',       value:fmt(d.active_cmc),                sub:'Online & Healthy',      iconBg:'#dcfce7', vc:'var(--green)', click:'' },
      { icon:'⚠️', label:'Not Active CMC',  value:fmt(d.not_active_cmc),            sub:'Needs Attention',       iconBg:'#fee2e2', vc:'var(--red)',   click:'' },
      { icon:'🔄', label:'Renewal Due',      value:fmt(d.renewal_due),               sub:d.renewal_due==0?'All good!':'Action required', iconBg:'#fef3c7', vc:'var(--amber)', click:'' },
      { icon:'🎫', label:'Open Tickets',     value:fmt(d.open_tickets),              sub:'Awaiting action',       iconBg:'#f3e8ff', vc:'#7c3aed',     click:"App.navigate('ticket-dashboard')" },
      { icon:'💰', label:'Pending Amount',   value:'₹'+fmt(d.pending_collection||0), sub:'To be collected',       iconBg:'#fff1f2', vc:'var(--red)',   click:"App.navigate('cmc-payments')" },
    ];

    const grid = document.getElementById('cccGrid');
    if (grid) grid.innerHTML = cards.map(c => `
      <div style="background:var(--kpi-bg);border:1px solid var(--card-border);border-radius:10px;
                   padding:12px;display:flex;align-items:center;gap:10px;
                   ${c.click ? 'cursor:pointer;transition:box-shadow .15s' : ''}"
           ${c.click ? `onclick="${c.click}"
             onmouseover="this.style.boxShadow='0 4px 16px rgba(0,0,0,.1)'"
             onmouseout="this.style.boxShadow=''"` : ''}>
        <div style="width:38px;height:38px;border-radius:9px;background:${c.iconBg};flex-shrink:0;
                    display:flex;align-items:center;justify-content:center;font-size:16px">${c.icon}</div>
        <div style="min-width:0">
          <div style="font-size:9.5px;color:var(--text-3);font-weight:700;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap">${c.label}</div>
          <div style="font-size:18px;font-weight:800;color:${c.vc};line-height:1.1">${c.value}</div>
          <div style="font-size:10px;color:${c.click?'var(--accent)':'var(--text-3)'}">${c.sub}</div>
        </div>
      </div>`).join('');

    const cpu = m.cpu_percent ?? 0;
    Dashboard._cpuHistory.push(cpu);
    if (Dashboard._cpuHistory.length > 12) Dashboard._cpuHistory.shift();

    const cpuEl = document.getElementById('cpuVal');
    if (cpuEl) cpuEl.textContent = `${cpu}%`;
    const statusEl = document.getElementById('cpuStatus');
    if (statusEl) {
      statusEl.textContent = cpu > 80 ? 'High Load' : cpu > 60 ? 'Moderate' : 'Healthy';
      statusEl.style.color = cpu > 80 ? 'var(--red)' : cpu > 60 ? 'var(--amber)' : 'var(--green)';
    }
    const vals = Dashboard._cpuHistory.length > 1 ? Dashboard._cpuHistory : [cpu, cpu];
    setTimeout(() => sparkline('cpuSparkline', vals, cpu > 60 ? '#f59e0b' : '#10b981'), 60);
  },

  _loadPP(pp) {
    const d = pp || {};
    const quipEl = document.getElementById('ppQuip');
    if (pp === null) {
      if (quipEl) quipEl.textContent = 'Project data is not available for your role.';
    } else {
      const quips = [
        'Projects behaving nicely (mostly 😊)',
        'Milestones on the move! 🚀',
        'Delivery looking sharp 📋',
      ];
      if (quipEl) quipEl.textContent = quips[new Date().getSeconds() % quips.length];
    }

    const ppCards = [
      { icon:'🚀', label:'Active Projects',  value:d.active_projects||0,    sub:'On track & rolling',         iconBg:'#eff6ff', vc:'var(--blue)'  },
      { icon:'⏰', label:'Delayed Projects', value:d.delayed_projects||0,   sub:'A few deadlines jogging.',   iconBg:'#fff7ed', vc:'var(--amber)' },
      { icon:'🏁', label:'Milestones Due',   value:d.milestones_due_soon||0,sub:'Milestones marching on!',   iconBg:'#f0fdf4', vc:'var(--green)' },
    ];

    const grid = document.getElementById('ppGrid');
    if (grid) grid.innerHTML = ppCards.map(c => `
      <div style="background:var(--kpi-bg);border:1px solid var(--card-border);border-radius:10px;
                   padding:12px;text-align:center">
        <div style="width:36px;height:36px;border-radius:9px;background:${c.iconBg};margin:0 auto 6px;
                    display:flex;align-items:center;justify-content:center;font-size:16px">${c.icon}</div>
        <div style="font-size:9.5px;color:var(--text-3);font-weight:700;text-transform:uppercase;letter-spacing:.04em">${c.label}</div>
        <div style="font-size:22px;font-weight:800;color:${c.vc}">${c.value}</div>
        <div style="font-size:10px;color:var(--text-3);margin-top:2px;line-height:1.3">${c.sub}</div>
      </div>`).join('');

    const active  = d.active_projects||0;
    const delayed = d.delayed_projects||0;
    const onHold  = d.on_hold_projects||0;
    const comp    = d.completed_projects||0;
    const onTrack = Math.max(0, active - delayed);
    const atRisk  = delayed > 0 ? 1 : 0;
    const segs = [
      ['On Track', onTrack, '#10b981'],
      ['At Risk',  atRisk,  '#3b82f6'],
      ['Delayed',  delayed, '#f59e0b'],
      ['On Hold',  onHold,  '#94a3b8'],
    ];
    const total = segs.reduce((s,[,v])=>s+v, 0) || 1;

    const bar = document.getElementById('ppBar');
    if (bar) bar.innerHTML = segs.map(([,v,c]) =>
      `<div style="flex:${v||0.01};background:${c}" title="${v}"></div>`).join('');

    const legEl = document.getElementById('ppLegend');
    if (legEl) legEl.innerHTML = segs.map(([l,v,c]) => `
      <div style="display:flex;align-items:center;gap:5px;font-size:11px">
        <span style="width:10px;height:10px;border-radius:50%;background:${c};flex-shrink:0"></span>
        <span style="color:var(--text-3)">${l}</span>
        <strong style="color:var(--text-1)">${v}</strong>
      </div>`).join('');
  },

  _loadInsight(cmc, pp, mon) {
    const el = document.getElementById('quickInsight');
    if (!el) return;
    const msgs = [];
    if (cmc?.renewal_due > 0) msgs.push(`${cmc.renewal_due} CMC contract${cmc.renewal_due>1?'s are':' is'} due for renewal — take action before expiry.`);
    if (cmc?.open_tickets > 0) msgs.push(`${cmc.open_tickets} open ticket${cmc.open_tickets>1?'s need':' needs'} attention from your team.`);
    if (pp?.delayed_projects > 0) msgs.push(`${pp.delayed_projects} project${pp.delayed_projects>1?'s are':' is'} delayed — review the Status Tracker.`);
    if (mon?.cpu_percent > 80) msgs.push(`Server CPU at ${mon.cpu_percent}% — consider optimising background tasks.`);
    if (!msgs.length) msgs.push('Great going! Your network is healthy and projects are moving in the right direction.');
    el.textContent = msgs[0];
  },
};

window.Dashboard = Dashboard;
export default { 'dashboard': { render: (c) => Dashboard.render(c) } };
