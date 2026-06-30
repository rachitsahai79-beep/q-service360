# Q-Service360 — Design Specification
**Date:** 2026-06-06  
**Status:** Approved  
**Stack:** Python Flask · SQLite · Static HTML/CSS/JS · Intranet deployment (Windows/Linux)

---

## 1. Project Overview

Q-Service360 is an enterprise operating platform for an EV charger manufacturing, service, and operations organisation. It replaces the existing v18.24 stdlib-based codebase with a clean Flask architecture, completely new UI, and all PRD modules fully implemented.

### Modules
| Module | Purpose |
|---|---|
| CMC / CMS | Charger master, contracts, payments, combined CSV upload, renewal tracking |
| Project Portfolio | Initiative intake, milestones, Gantt, quarterly timeline, status tracker |
| WorkWeave | Jira-style epics, stories, tasks, sprints, Kanban, auto-close |
| GIS Map | Full India charger map, Leaflet.js, pin layers, SPOC coverage |
| Monitoring / Alerts | Infrastructure, performance, charger health, alert management |
| Admin | Users, roles, permissions, email settings, audit logs, backup/restore |
| Upload Center | Combined CMC CSV, project CSV, backup ZIP |
| Email Notifications | Per-event SMTP templates, digest mode, rate limiting |

---

## 2. Architecture

```
Q-Service360/
├── backend/
│   ├── app.py                  # Flask app factory, blueprint registration
│   ├── requirements.txt
│   ├── database/
│   │   ├── schema.sql           # Full SQLite schema
│   │   └── qservice360.db       # Runtime database
│   └── services/
│       ├── cmc_service.py
│       ├── project_service.py
│       ├── workweave_service.py
│       ├── email_service.py
│       └── upload_service.py
├── frontend/
│   ├── index.html               # App shell (login redirect)
│   ├── app.html                 # Main SPA shell with sidebar
│   ├── css/
│   │   ├── main.css             # Variables, reset, layout
│   │   ├── sidebar.css          # Sidebar + collapse + logo
│   │   ├── components.css       # Cards, tables, pills, modals
│   │   └── themes.css           # Light/dark CSS variable sets
│   └── js/
│       ├── app.js               # Router, theme toggle, sidebar collapse
│       ├── cmc.js
│       ├── project-portfolio.js
│       ├── workweave.js
│       ├── gis-map.js
│       ├── monitoring.js
│       ├── upload-center.js
│       ├── admin.js
│       └── email-notifications.js
├── data/
│   └── qservice360.db
├── uploads/
├── backups/
├── logs/
├── exports/
│   └── templates/
└── START_QSERVICE360.bat / .sh
```

---

## 3. UI Design

### Design Language
- **Reference:** Advance NOC / QFlex Remote Management UI patterns
- **Themes:** Light and dark, toggled by user, persisted in localStorage
- **Sidebar:** Collapsible — expanded (240 px) shows icon + label; collapsed (60 px) shows icon-only with hover tooltips. Sub-menus expand/collapse with small ▶/▼ arrows (11 px).
- **Brand area:** Animated Q logo — gradient orb with floating animation, shimmer gradient on "Q-Service360" text.
- **Row hover popup:** Hovering any charger/ticket row shows a popup card with full details and quick-action buttons (View Details, Create Ticket, Update Payment).

### Color Palette
| Token | Light | Dark |
|---|---|---|
| `--sb-bg` | `#ffffff` | `#161d2e` |
| `--page-bg` | `#f1f5f9` | `#1e2535` |
| `--card-bg` | `#ffffff` | `#1a2234` |
| `--border` | `#e2e8f0` | `#2d3748` |
| `--active` | `#2563eb` | `#3b82f6` |
| `--text-primary` | `#0f172a` | `#f1f5f9` |

### Navigation Structure
```
Dashboard
Alarms Statistics
Sessions Statistics
Charger List
Tickets ▶
  Ticket Dashboard · All Tickets · Raise Ticket · Ticket Settings
CMC / CMS ▶
  Dashboard · Charger Master · Contracts · Payments · Upload CSV
Project Portfolio ▶
  Dashboard · Project Tracker · Milestones · Gantt / Roadmap · Quarterly Timeline · Status Tracker · Intake Form
WorkWeave ▶
  Kanban Board · Sprints · My Tasks · Stories · Epics
GIS Map
Monitoring ▶
  Overview · Infrastructure · Performance · Chargers · Alerts · Containers
Users
Rule Files
Email Notifications
```

---

## 4. Backend Design

### Flask Blueprint Structure
| Blueprint | Prefix | File |
|---|---|---|
| auth | `/api/auth` | `routes/auth.py` |
| cmc | `/api/cmc` | `routes/cmc.py` |
| projects | `/api/projects` | `routes/projects.py` |
| workweave | `/api/workweave` | `routes/workweave.py` |
| map | `/api/map` | `routes/map.py` |
| monitoring | `/api/monitoring` | `routes/monitoring.py` |
| admin | `/api/admin` | `routes/admin.py` |
| email | `/api/email` | `routes/email.py` |
| upload | `/api/upload` | `routes/upload.py` |

### Authentication
- Session-based login (`flask-session` or signed cookie)
- `bcrypt` password hashing
- Role checked on every API call via `@require_role` decorator
- Protected Admin role cannot be deleted or deactivated

### Key API Endpoints (from PRD §13)
```
POST /api/auth/login
POST /api/auth/logout
POST /api/cmc/combined-upload
GET  /api/cmc/dashboard
GET  /api/cmc/chargers
POST /api/projects
GET  /api/projects
POST /api/projects/{id}/milestones
GET  /api/projects/{id}/status
POST /api/workweave/sync-project
POST /api/workweave/tasks/{id}/status
GET  /api/workweave/kanban
GET  /api/map/chargers
GET  /api/map/missing-coordinates
POST /api/map/update-coordinates
POST /api/admin/users
POST /api/admin/roles
POST /api/email/test
POST /api/upload/backup-restore
```

---

## 5. Database Schema (key tables)

From PRD §12 + Map View §22:

```sql
users, roles, role_permissions, permissions
charger_master (ocpp_id PK, lat, lng, cmc_status, warranty_status …)
cmc_contracts, cmc_payments, cmc_upload_logs, cmc_ticket_links
projects, project_milestones
workweave_projects, workweave_epics, workweave_stories
workweave_tasks, workweave_sprints, workweave_comments
audit_logs, email_settings, email_templates, email_outbox
service_spocs, map_view_logs
settings, system_settings
```

---

## 6. CMC Module

- Combined CSV upload: validates → upserts charger_master → upserts cmc_payments → recalculates status → updates linked tickets
- Payment rules: Full Paid / Partial / Pending / Overdue (PRD §6.5)
- Dashboard: 5 KPI cards + recent payments table with left-border row status
- Renewal tracker auto-generated from `cmc_end_date`

---

## 7. Project Portfolio Module

- Intake Form (create/update initiative — button says "Update Initiative" on edit)
- Milestones persist after save/refresh (stored in DB, loaded on page open)
- Roadmap Gantt: bar from actual start month to end month only, milestone flags inside bar
- Quarterly Timeline: active quarters only
- Status Tracker: auto-populates next milestone start date
- Pushes project + milestones into WorkWeave on save

---

## 8. WorkWeave Module

- Auto-creation: Project Portfolio save → WorkWeave Project + Epic + Stories (from milestones) + default Tasks
- Kanban board: columns To Do / In Progress / In Review / Blocked / Done
- Row hover popup on task cards (same pattern as charger list)
- Auto-close: all tasks Done → story Done; all stories Done → milestone Done in Project Portfolio
- Delay calculation: revised due date vs original due date, shown in red/amber
- Sprint planning: create sprint, assign tasks, carry-forward incomplete tasks

---

## 9. GIS Map Module

- Leaflet.js, India-centered, auto-fit India boundary on load
- `clamp(520px, 72vh, 820px)` responsive height
- Pin color layers: CMC Status / Ticket Status / Warranty / NOC Activation (toggle)
- Marker clustering for dense areas (green/amber/red cluster color)
- Pin popup: OCPP ID, customer, CMC, warranty, NOC, open tickets, SPOC, quick actions
- Missing coordinates table below map with edit/download/upload
- Full-screen map mode (Esc to exit)
- Admin settings: default zoom, clustering on/off, boundary overlay, blinking pins

---

## 10. Email Notifications

- Per-event toggles (Ticket Created, Assigned, Status Changed, Escalated, Resolved, etc.)
- Per-event template selector
- Recipient rules: notify service managers / assignee / reporter
- Rate limiting: max per hour / per minute
- Retry config: max attempts, delay sequence
- Digest mode: daily/weekly, configurable time + timezone + recipients
- Test email via "Send Test"
- All settings stored in `email_settings` table, editable without code changes

---

## 11. Admin Module

- User management: create/edit/deactivate, role assignment, per-user permission overrides
- Role management: create/edit roles, permission matrix (view/create/edit/delete/approve/export per module)
- Audit logs: searchable, filterable, exportable
- Backup: ZIP download of `data/` folder; restore via ZIP upload with integrity check + pre-restore backup + migration script
- System settings: date format, currency, timezone, app name

---

## 12. Non-Functional

| Category | Requirement |
|---|---|
| Performance | Dashboard < 3s on intranet; CSV upload of 10k rows with progress |
| Security | bcrypt passwords, role-checked APIs, no secrets in logs |
| Auditability | All create/update/delete/upload/status/comment changes audit-logged |
| Browser | Latest Chrome/Edge desktop; responsive for smaller screens |
| Deployment | `python app.py` on Windows/Linux; IIS or Nginx reverse proxy for production |
| Intranet | LAN URL, optional HTTPS, daily scheduled backup |

---

## 13. Approved Design Decisions

| Decision | Choice |
|---|---|
| Backend framework | Flask with blueprints |
| UI approach | Static HTML/CSS/JS (no npm/bundler) |
| Theme | Dual light/dark, toggled by user |
| Sidebar | Collapsible, Advance NOC design language |
| Row interaction | Hover popup with charger/task details + quick actions |
| Logo | Animated Q — gradient orb, floating animation, shimmer text |
| Database | SQLite (Phase 1); migration to PostgreSQL in Phase 4 |
| Codebase | Fresh rewrite — existing v18.24 used as reference only |
