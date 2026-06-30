# Q-Service360 Phases 3–7 Overview

> Each phase has its own detailed plan. This file maps the remaining phases.

---

## Phase 3 — Project Portfolio
**File:** `2026-06-06-qservice360-phase3-projects.md`

**Tasks:**
1. `services/project_service.py` — upsert_project, upsert_milestone, get_status_tracker, delay_calc
2. `routes/projects.py` — `/api/projects` CRUD + `/api/projects/{id}/milestones`
3. `frontend/js/project-portfolio.js` — Intake Form, Project Tracker, Milestones table, Status Tracker
4. Gantt renderer — pure CSS/JS bar chart (start month → end month, milestone flags)
5. Quarterly Timeline — active quarters only from project/milestone dates
6. WorkWeave sync trigger — on project save, call `workweave_service.sync_from_project()`

**Key rules:**
- Milestone dates must persist after page refresh (stored in DB, reloaded on render)
- Intake Form button label = "Update Initiative" when editing existing project
- Gantt bars show actual start/end month, not full FY

---

## Phase 4 — WorkWeave
**File:** `2026-06-06-qservice360-phase4-workweave.md`

**Tasks:**
1. `services/workweave_service.py` — sync_from_project, auto_close_story, auto_close_milestone, delay_calc
2. `routes/workweave.py` — stories, tasks, comments, sprints, kanban endpoint
3. `frontend/js/workweave.js` — Kanban board (4 columns), Sprint planner, Story/Task modals
4. Kanban card with row-hover popup pattern (same CSS class as charger popup)
5. Auto-close chain: task Done → story Done → milestone Done (Project Portfolio updated)
6. Date revision: revised_due_date stored separately, delay_days recalculated on save

**Key rules:**
- No Jira fetch — all data internal only
- `task_key` format: `{project_key}-T-{seq}`, `story_key`: `{project_key}-S-{seq}`
- Default tasks per story: Planning, Requirement, Execution, Testing, Governance

---

## Phase 5 — GIS Map
**File:** `2026-06-06-qservice360-phase5-gis.md`

**Tasks:**
1. `routes/map.py` — `/api/map/chargers`, `/api/map/missing-coordinates`, `POST /api/map/update-coordinates`
2. `frontend/js/gis-map.js` — Leaflet.js (loaded from CDN), India boundary GeoJSON, marker clustering
3. Color layer toggle: CMC / Ticket / Warranty / NOC (CSS classes on markers)
4. Pin popup with full charger details + quick actions
5. Missing coordinates table below map (edit inline)
6. Full-screen map mode (CSS + JS)
7. Admin settings for map stored in `settings` table

**Key rules:**
- India-centered default: lat 20.5937, lng 78.9629, zoom ~5
- `clamp(520px, 72vh, 820px)` map height, `invalidateSize()` on resize
- Cluster color = red if any charger in cluster has open critical ticket

---

## Phase 6 — Admin + Email Notifications
**File:** `2026-06-06-qservice360-phase6-admin-email.md`

**Tasks:**
1. `routes/admin.py` — users CRUD, roles CRUD, permission matrix, audit log query, backup/restore
2. `routes/email_routes.py` — email settings, event toggles, test send, digest trigger
3. `services/email_service.py` — SMTP send, retry logic, rate limiting, digest assembly
4. `frontend/js/admin.js` — Users page (Add User modal matches Advance NOC screenshot), Roles, Permissions matrix, Audit Log table
5. `frontend/js/email-notifications.js` — Email Settings page (master toggle, sender config, per-event table, recipient rules, rate limit, digest, test)
6. Backup: ZIP `data/` folder → download. Restore: upload ZIP → validate → pre-backup → extract → migrate

**Key rules:**
- Admin role `is_protected=1` cannot be deleted or deactivated
- Per-user permission overrides stored separately from role defaults
- Rate limiter: sliding window counter in `settings` table
- Backup ZIP must include `qservice360.db` + `uploads/` + `exports/`

---

## Phase 7 — Monitoring + Upload Center + Polish
**File:** `2026-06-06-qservice360-phase7-monitoring-polish.md`

**Tasks:**
1. `routes/monitoring.py` — infrastructure metrics (CPU/mem from `psutil`), alert management endpoints
2. `frontend/js/monitoring.js` — Overview dashboard, Alerts table (matches Alert Management screenshot), Charger health
3. `frontend/js/upload-center.js` — Unified upload hub: CMC CSV, Project CSV, Backup ZIP
4. Dashboard page (`js/pages/dashboard.js`) — Executive KPIs: chargers, CMC, open tickets, pending ₹, active projects, delayed milestones
5. `psutil` added to requirements.txt for server metrics
6. Polish: loading skeletons, error toasts, empty states, mobile responsive sidebar (overlay on small screens)
7. `START_QSERVICE360.bat` / `.sh` — final tested launch scripts with port check
8. Full test run: all phases

**Key rules:**
- Alert Management page: CRITICAL/WARNING badges, Ack + Resolve buttons, filter by severity
- Monitoring overview shows containers table matching the screenshot (Charger ID, Model, Firmware, Last Seen, Status with left-border dot)
- Toast notifications: green for success, red for error, auto-dismiss 4s

---

## Execution Order

```
Phase 1 (Foundation)  →  working login + app shell
Phase 2 (CMC)         →  charger master, payments, upload
Phase 3 (Projects)    →  portfolio, milestones, Gantt
Phase 4 (WorkWeave)   →  Kanban, sprints, auto-close
Phase 5 (GIS Map)     →  India map, pin layers
Phase 6 (Admin+Email) →  users, roles, email config
Phase 7 (Polish)      →  monitoring, upload center, final QA
```

Each phase produces a deployable, usable slice. Run the full test suite after each phase:

```bash
cd backend && python -m pytest tests/ -v
```
