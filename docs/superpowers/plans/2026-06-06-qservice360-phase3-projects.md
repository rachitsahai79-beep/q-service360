# Q-Service360 Phase 3: Project Portfolio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the complete Project Portfolio module — initiative intake, milestone management, Gantt roadmap, quarterly timeline, status tracker, and WorkWeave sync stub.

**Architecture:** Flask blueprint `routes/projects.py` delegating to `services/project_service.py`. Frontend `js/project-portfolio.js` exports a page-map for 7 pages consumed by the app router. Gantt and Timeline are pure CSS/JS rendered inside the module — no chart library needed. WorkWeave sync is a stub function that creates the shell objects in Phase 3 and is expanded in Phase 4.

**Tech Stack:** Python Flask, SQLite3, vanilla JS ES modules. Existing schema tables: `projects`, `project_milestones`, `workweave_projects`, `workweave_epics`, `workweave_stories`. Existing CSS design system (cards, tables, pills, modals, KPI grid).

**Prerequisite:** Phases 1, 2, and CMC enhancements complete. 24 tests passing.

---

## File Map

| File | Change |
|---|---|
| `backend/services/project_service.py` | New: all project/milestone business logic |
| `backend/services/workweave_service.py` | New: `sync_from_project()` stub (expanded in Phase 4) |
| `backend/routes/projects.py` | New: all `/api/projects/*` endpoints |
| `backend/app.py` | Register projects blueprint |
| `backend/tests/test_projects.py` | New: TDD tests for service layer |
| `frontend/js/project-portfolio.js` | New: all 7 Project Portfolio pages |

---

## Task 1: Project service layer

**Files:**
- Create: `backend/services/project_service.py`
- Create: `backend/tests/test_projects.py`

- [ ] **Step 1: Write failing tests**

Create `backend/tests/test_projects.py`:

```python
import pytest, sys, datetime
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@pytest.fixture
def db(tmp_path, monkeypatch):
    import config
    monkeypatch.setattr(config, 'DB_PATH', tmp_path / 'test.db')
    import importlib
    import database.db as dbmod
    importlib.reload(dbmod)
    dbmod.init_db()
    dbmod.migrate_db()
    return dbmod


def test_upsert_project_creates(db):
    from services.project_service import upsert_project
    pid = upsert_project({
        'project_id': 'PRJ-001',
        'project_name': 'NOC Upgrade',
        'owner': 'Alice',
        'status': 'Active',
        'tier': 'Tier 1',
        'project_start_date': '2024-04-01',
        'project_target_end_date': '2024-09-30',
    }, actor='admin')
    assert pid == 'PRJ-001'
    rows = db.query("SELECT * FROM projects WHERE project_id='PRJ-001'")
    assert rows[0]['project_name'] == 'NOC Upgrade'


def test_upsert_project_updates(db):
    from services.project_service import upsert_project
    upsert_project({'project_id': 'PRJ-002', 'project_name': 'Old'}, actor='admin')
    upsert_project({'project_id': 'PRJ-002', 'project_name': 'New'}, actor='admin')
    rows = db.query("SELECT * FROM projects WHERE project_id='PRJ-002'")
    assert len(rows) == 1
    assert rows[0]['project_name'] == 'New'


def test_upsert_milestone_creates(db):
    from services.project_service import upsert_project, upsert_milestone
    upsert_project({'project_id': 'PRJ-003', 'project_name': 'Test'}, actor='admin')
    mid = upsert_milestone({
        'milestone_id': 'PRJ-003-MS-001',
        'project_id': 'PRJ-003',
        'milestone_name': 'Design Complete',
        'start_date': '2024-04-01',
        'target_end_date': '2024-04-30',
        'status': 'Not Started',
    }, actor='admin')
    assert mid == 'PRJ-003-MS-001'
    rows = db.query("SELECT * FROM project_milestones WHERE milestone_id='PRJ-003-MS-001'")
    assert rows[0]['milestone_name'] == 'Design Complete'


def test_milestone_persists_after_reload(db):
    """Milestone dates must be in DB and survive re-query (PRD requirement)."""
    from services.project_service import upsert_project, upsert_milestone, get_milestones
    upsert_project({'project_id': 'PRJ-004', 'project_name': 'Test'}, actor='admin')
    upsert_milestone({
        'milestone_id': 'PRJ-004-MS-001',
        'project_id': 'PRJ-004',
        'milestone_name': 'Launch',
        'target_end_date': '2024-06-30',
    }, actor='admin')
    # Re-query from DB
    milestones = get_milestones('PRJ-004')
    assert len(milestones) == 1
    assert milestones[0]['target_end_date'] == '2024-06-30'


def test_calc_delay_days_positive(db):
    from services.project_service import calc_delay_days
    days = calc_delay_days('2024-04-01', '2024-04-10')
    assert days == 9


def test_calc_delay_days_no_delay(db):
    from services.project_service import calc_delay_days
    days = calc_delay_days('2024-04-10', '2024-04-01')
    assert days == 0


def test_get_status_tracker(db):
    from services.project_service import upsert_project, upsert_milestone, get_status_tracker
    upsert_project({
        'project_id': 'PRJ-005',
        'project_name': 'Status Test',
        'project_start_date': '2024-01-01',
        'project_target_end_date': '2024-12-31',
        'status': 'Active',
    }, actor='admin')
    upsert_milestone({
        'milestone_id': 'PRJ-005-MS-001',
        'project_id': 'PRJ-005',
        'milestone_name': 'Phase 1',
        'start_date': '2024-02-01',
        'target_end_date': '2024-03-31',
        'status': 'Not Started',
    }, actor='admin')
    tracker = get_status_tracker()
    row = next((r for r in tracker if r['project_id'] == 'PRJ-005'), None)
    assert row is not None
    assert row['next_milestone'] == 'Phase 1'
    assert row['project_start_date'] == '2024-01-01'
```

- [ ] **Step 2: Run — expect FAIL**

```bash
cd backend && python -m pytest tests/test_projects.py -v
```

Expected: ImportError — `project_service` not yet written.

- [ ] **Step 3: Create backend/services/project_service.py**

```python
import datetime
from database.db import query, execute, now


# ── FIELDS ────────────────────────────────────────────────────────────────

PROJECT_FIELDS = [
    'project_id', 'project_name', 'group_dept', 'owner', 'tier', 'status',
    'progress_percent', 'project_start_date', 'project_target_end_date',
    'actual_end_date', 'business_objective', 'benefit_type', 'risk_notes',
]

MILESTONE_FIELDS = [
    'milestone_id', 'project_id', 'milestone_name', 'owner',
    'start_date', 'target_end_date', 'revised_end_date',
    'actual_end_date', 'status', 'delay_days',
]


# ── PROJECT CRUD ───────────────────────────────────────────────────────────

def upsert_project(row: dict, actor: str = 'system') -> str:
    """Insert or update a project. Returns project_id."""
    project_id = (row.get('project_id') or '').strip()
    if not project_id:
        raise ValueError('project_id is required')

    fields = {k: row[k] for k in PROJECT_FIELDS if k in row and row[k] is not None and row[k] != ''}
    existing = query('SELECT id FROM projects WHERE project_id=?', (project_id,))

    if existing:
        set_parts = [f'{k}=?' for k in fields if k != 'project_id']
        if not set_parts:
            return project_id
        vals = [fields[k] for k in fields if k != 'project_id'] + [now(), project_id]
        execute(f'UPDATE projects SET {",".join(set_parts)}, updated_at=? WHERE project_id=?', vals)
    else:
        cols = list(fields.keys())
        execute(
            f'INSERT INTO projects({",".join(cols)}) VALUES({",".join("?" for _ in cols)})',
            [fields[c] for c in cols]
        )
    return project_id


def get_projects(filters: dict = None) -> list:
    where, params = ['1=1'], []
    if filters:
        if filters.get('status'):
            where.append('status=?')
            params.append(filters['status'])
        if filters.get('owner'):
            where.append('owner LIKE ?')
            params.append(f"%{filters['owner']}%")
        if filters.get('group_dept'):
            where.append('group_dept=?')
            params.append(filters['group_dept'])
    rows = query(
        f'SELECT * FROM projects WHERE {" AND ".join(where)} ORDER BY project_start_date DESC',
        params
    )
    # Attach next milestone to each project
    for p in rows:
        ms = _next_open_milestone(p['project_id'])
        p['next_milestone']       = ms['milestone_name']   if ms else None
        p['next_milestone_start'] = ms['start_date']        if ms else None
        p['next_milestone_date']  = ms['target_end_date']   if ms else None
    return rows


def get_project(project_id: str) -> dict | None:
    rows = query('SELECT * FROM projects WHERE project_id=?', (project_id,))
    if not rows:
        return None
    p = rows[0]
    p['milestones'] = get_milestones(project_id)
    ms = _next_open_milestone(project_id)
    p['next_milestone']       = ms['milestone_name']  if ms else None
    p['next_milestone_start'] = ms['start_date']       if ms else None
    p['next_milestone_date']  = ms['target_end_date']  if ms else None
    return p


def _next_open_milestone(project_id: str) -> dict | None:
    rows = query(
        """SELECT * FROM project_milestones
           WHERE project_id=? AND status NOT IN ('Done','Completed','Cancelled')
           ORDER BY COALESCE(start_date, target_end_date) ASC LIMIT 1""",
        (project_id,)
    )
    return rows[0] if rows else None


# ── MILESTONE CRUD ─────────────────────────────────────────────────────────

def upsert_milestone(row: dict, actor: str = 'system') -> str:
    """Insert or update a milestone. Returns milestone_id."""
    milestone_id = (row.get('milestone_id') or '').strip()
    project_id   = (row.get('project_id')   or '').strip()
    if not milestone_id:
        raise ValueError('milestone_id is required')
    if not project_id:
        raise ValueError('project_id is required')

    fields = {k: row[k] for k in MILESTONE_FIELDS if k in row and row[k] is not None and row[k] != ''}

    # Auto-calculate delay_days
    target  = row.get('target_end_date')
    revised = row.get('revised_end_date') or row.get('actual_end_date')
    if target and revised:
        fields['delay_days'] = max(0, calc_delay_days(target, revised))

    existing = query('SELECT id FROM project_milestones WHERE milestone_id=?', (milestone_id,))

    if existing:
        set_parts = [f'{k}=?' for k in fields if k != 'milestone_id']
        if not set_parts:
            return milestone_id
        vals = [fields[k] for k in fields if k != 'milestone_id'] + [now(), milestone_id]
        execute(
            f'UPDATE project_milestones SET {",".join(set_parts)}, updated_at=? WHERE milestone_id=?',
            vals
        )
    else:
        cols = list(fields.keys())
        execute(
            f'INSERT INTO project_milestones({",".join(cols)}) VALUES({",".join("?" for _ in cols)})',
            [fields[c] for c in cols]
        )
    return milestone_id


def get_milestones(project_id: str) -> list:
    return query(
        'SELECT * FROM project_milestones WHERE project_id=? ORDER BY COALESCE(start_date, target_end_date)',
        (project_id,)
    )


# ── DELAY CALCULATION ──────────────────────────────────────────────────────

def calc_delay_days(original_date: str, actual_date: str) -> int:
    """Return positive delay days if actual > original, else 0."""
    try:
        d1 = datetime.date.fromisoformat(original_date)
        d2 = datetime.date.fromisoformat(actual_date)
        return max(0, (d2 - d1).days)
    except (ValueError, TypeError):
        return 0


# ── STATUS TRACKER ─────────────────────────────────────────────────────────

def get_status_tracker() -> list:
    """
    Returns one row per project with:
      project_id, project_name, owner, status, progress_percent,
      project_start_date, project_target_end_date,
      next_milestone, next_milestone_start, next_milestone_date,
      delay_days (project level)
    """
    projects = query("SELECT * FROM projects WHERE status NOT IN ('Cancelled','Completed') ORDER BY project_start_date")
    result = []
    today = datetime.date.today().isoformat()
    for p in projects:
        ms = _next_open_milestone(p['project_id'])
        # Project-level delay: if today > target_end_date and not completed
        proj_delay = 0
        if p.get('project_target_end_date') and p['project_target_end_date'] < today:
            proj_delay = calc_delay_days(p['project_target_end_date'], today)
        result.append({
            'project_id':          p['project_id'],
            'project_name':        p['project_name'],
            'owner':               p.get('owner'),
            'status':              p.get('status'),
            'tier':                p.get('tier'),
            'progress_percent':    p.get('progress_percent', 0),
            'project_start_date':  p.get('project_start_date'),
            'project_target_end_date': p.get('project_target_end_date'),
            'next_milestone':      ms['milestone_name']  if ms else None,
            'next_milestone_start':ms['start_date']       if ms else None,
            'next_milestone_date': ms['target_end_date']  if ms else None,
            'delay_days':          proj_delay,
        })
    return result


# ── DASHBOARD SUMMARY ──────────────────────────────────────────────────────

def get_dashboard() -> dict:
    total     = query('SELECT COUNT(*) AS n FROM projects')[0]['n']
    active    = query("SELECT COUNT(*) AS n FROM projects WHERE status='Active'")[0]['n']
    delayed   = query("SELECT COUNT(*) AS n FROM projects WHERE status='Delayed'")[0]['n']
    completed = query("SELECT COUNT(*) AS n FROM projects WHERE status='Completed'")[0]['n']
    on_hold   = query("SELECT COUNT(*) AS n FROM projects WHERE status='On Hold'")[0]['n']
    # Count milestones due within 14 days
    cutoff = (datetime.date.today() + datetime.timedelta(days=14)).isoformat()
    due_soon = query(
        """SELECT COUNT(*) AS n FROM project_milestones
           WHERE target_end_date <= ? AND status NOT IN ('Done','Completed','Cancelled')""",
        (cutoff,)
    )[0]['n']
    return {
        'total_projects':    total,
        'active_projects':   active,
        'delayed_projects':  delayed,
        'completed_projects':completed,
        'on_hold_projects':  on_hold,
        'milestones_due_soon': due_soon,
    }
```

- [ ] **Step 4: Run tests — ALL 7 must PASS**

```bash
cd backend && python -m pytest tests/test_projects.py -v
```

Expected: 7 PASSED

- [ ] **Step 5: Run full suite — no regressions**

```bash
cd backend && python -m pytest tests/ -v
```

Expected: 31 PASSED (24 old + 7 new)

- [ ] **Step 6: Commit**

```bash
git add backend/services/project_service.py backend/tests/test_projects.py
git commit -m "feat: project service layer (upsert, milestones, status tracker, delay calc)"
```

---

## Task 2: WorkWeave sync stub

**Files:**
- Create: `backend/services/workweave_service.py`

- [ ] **Step 1: Create backend/services/workweave_service.py**

This stub creates the shell WorkWeave objects when a project is saved. It will be expanded with full story/task auto-creation in Phase 4.

```python
from database.db import query, execute, now


def sync_from_project(project_id: str, actor: str = 'system') -> dict:
    """
    Ensure WorkWeave mirror objects exist for a Project Portfolio project.
    Creates: workweave_project (if missing), workweave_epic (if missing),
             workweave_story per milestone (if missing).
    Safe to call multiple times — uses INSERT OR IGNORE / upsert pattern.
    Returns {'project_key': str, 'epic_key': str, 'stories_created': int}.
    """
    # Load source project
    projects = query('SELECT * FROM projects WHERE project_id=?', (project_id,))
    if not projects:
        return {'error': 'Project not found', 'project_key': None, 'epic_key': None, 'stories_created': 0}
    proj = projects[0]

    project_key = proj['project_id']
    epic_key    = f'{project_key}-EPIC-001'

    # ── WorkWeave Project ──────────────────────────────────────────────────
    existing_proj = query('SELECT id FROM workweave_projects WHERE project_key=?', (project_key,))
    if existing_proj:
        execute(
            """UPDATE workweave_projects
               SET project_name=?, owner=?, status=?, start_date=?, target_date=?, updated_at=?
               WHERE project_key=?""",
            (proj['project_name'], proj.get('owner'), proj.get('status', 'Active'),
             proj.get('project_start_date'), proj.get('project_target_end_date'),
             now(), project_key)
        )
    else:
        execute(
            """INSERT INTO workweave_projects
               (project_key, project_name, owner, status, start_date, target_date, description, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?)""",
            (project_key, proj['project_name'], proj.get('owner'), proj.get('status', 'Active'),
             proj.get('project_start_date'), proj.get('project_target_end_date'),
             proj.get('business_objective', ''), now(), now())
        )

    # ── WorkWeave Epic ────────────────────────────────────────────────────
    existing_epic = query('SELECT id FROM workweave_epics WHERE epic_key=?', (epic_key,))
    if not existing_epic:
        execute(
            """INSERT INTO workweave_epics
               (epic_key, project_key, epic_name, status, owner, priority, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?)""",
            (epic_key, project_key, f'{proj["project_name"]} — Main Epic',
             'To Do', proj.get('owner'), 'High', now(), now())
        )

    # ── WorkWeave Stories from Milestones ─────────────────────────────────
    milestones = query(
        'SELECT * FROM project_milestones WHERE project_id=? ORDER BY COALESCE(start_date, target_end_date)',
        (project_id,)
    )
    stories_created = 0
    for ms in milestones:
        story_key = f'{project_key}-S-{ms["milestone_id"].split("-MS-")[-1]}'
        existing_story = query('SELECT id FROM workweave_stories WHERE story_key=?', (story_key,))
        if not existing_story:
            execute(
                """INSERT INTO workweave_stories
                   (story_key, project_key, epic_key, milestone_id, story_title,
                    status, priority, start_date, due_date, created_at, updated_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
                (story_key, project_key, epic_key, ms['milestone_id'],
                 ms['milestone_name'], 'To Do', 'Medium',
                 ms.get('start_date'), ms.get('target_end_date'),
                 now(), now())
            )
            stories_created += 1

    return {
        'project_key':     project_key,
        'epic_key':        epic_key,
        'stories_created': stories_created,
    }
```

- [ ] **Step 2: Verify stub works**

```bash
cd backend && python -c "
from app import create_app
app = create_app()
with app.test_client() as c:
    from services.project_service import upsert_project, upsert_milestone
    from services.workweave_service import sync_from_project
    upsert_project({'project_id':'PRJ-SYNC','project_name':'Sync Test','owner':'Admin'}, actor='test')
    upsert_milestone({'milestone_id':'PRJ-SYNC-MS-001','project_id':'PRJ-SYNC','milestone_name':'M1','target_end_date':'2024-06-30'}, actor='test')
    result = sync_from_project('PRJ-SYNC', actor='test')
    assert result['project_key'] == 'PRJ-SYNC'
    assert result['stories_created'] == 1
    # Second call is idempotent
    result2 = sync_from_project('PRJ-SYNC', actor='test')
    assert result2['stories_created'] == 0
    print('sync_from_project OK:', result)
"
```

Expected: `sync_from_project OK: {'project_key': 'PRJ-SYNC', 'epic_key': 'PRJ-SYNC-EPIC-001', 'stories_created': 1}`

- [ ] **Step 3: Commit**

```bash
git add backend/services/workweave_service.py
git commit -m "feat: WorkWeave sync stub (project/epic/story creation from milestones)"
```

---

## Task 3: Projects API routes

**Files:**
- Create: `backend/routes/projects.py`
- Modify: `backend/app.py`

- [ ] **Step 1: Create backend/routes/projects.py**

```python
from flask import Blueprint, request, jsonify, session
from middleware.auth import require_login
from services.project_service import (
    upsert_project, get_projects, get_project,
    upsert_milestone, get_milestones,
    get_status_tracker, get_dashboard,
)
from services.workweave_service import sync_from_project
from database.db import query, now

bp = Blueprint('projects', __name__, url_prefix='/api/projects')


@bp.get('')
@require_login
def list_projects():
    filters = {
        'status':     request.args.get('status'),
        'owner':      request.args.get('owner'),
        'group_dept': request.args.get('group_dept'),
    }
    return jsonify(get_projects({k: v for k, v in filters.items() if v}))


@bp.post('')
@require_login
def create_or_update_project():
    data = request.get_json(force=True)
    try:
        pid = upsert_project(data, actor=session.get('username', 'system'))
        # Sync to WorkWeave after save
        sync_result = sync_from_project(pid, actor=session.get('username', 'system'))
        proj = get_project(pid)
        proj['workweave_sync'] = sync_result
        return jsonify(proj)
    except ValueError as e:
        return jsonify(error=str(e)), 400


@bp.get('/dashboard')
@require_login
def dashboard():
    return jsonify(get_dashboard())


@bp.get('/status-tracker')
@require_login
def status_tracker():
    return jsonify(get_status_tracker())


@bp.get('/<project_id>')
@require_login
def get_one(project_id):
    proj = get_project(project_id)
    if not proj:
        return jsonify(error='Project not found'), 404
    return jsonify(proj)


@bp.put('/<project_id>')
@require_login
def update_project(project_id):
    data = request.get_json(force=True)
    data['project_id'] = project_id
    try:
        upsert_project(data, actor=session.get('username', 'system'))
        sync_from_project(project_id, actor=session.get('username', 'system'))
        return jsonify(get_project(project_id))
    except ValueError as e:
        return jsonify(error=str(e)), 400


@bp.get('/<project_id>/milestones')
@require_login
def list_milestones(project_id):
    return jsonify(get_milestones(project_id))


@bp.post('/<project_id>/milestones')
@require_login
def create_or_update_milestone(project_id):
    data = request.get_json(force=True)
    data['project_id'] = project_id
    # Auto-generate milestone_id if not provided
    if not data.get('milestone_id'):
        existing = get_milestones(project_id)
        seq = len(existing) + 1
        data['milestone_id'] = f'{project_id}-MS-{seq:03d}'
    try:
        mid = upsert_milestone(data, actor=session.get('username', 'system'))
        # Re-sync WorkWeave stories after milestone change
        sync_from_project(project_id, actor=session.get('username', 'system'))
        ms = query('SELECT * FROM project_milestones WHERE milestone_id=?', (mid,))
        return jsonify(ms[0] if ms else {'milestone_id': mid})
    except ValueError as e:
        return jsonify(error=str(e)), 400


@bp.get('/<project_id>/status')
@require_login
def project_status(project_id):
    proj = get_project(project_id)
    if not proj:
        return jsonify(error='Project not found'), 404
    tracker = get_status_tracker()
    row = next((r for r in tracker if r['project_id'] == project_id), None)
    return jsonify(row or proj)
```

- [ ] **Step 2: Register in app.py**

Open `backend/app.py`. After the tickets blueprint registration, add:

```python
    from routes.projects import bp as projects_bp
    app.register_blueprint(projects_bp)
```

- [ ] **Step 3: Verify endpoints register and work**

```bash
cd backend && python -c "
from app import create_app
app = create_app()
app.config['TESTING'] = True
with app.test_client() as c:
    c.post('/api/auth/seed-admin')
    c.post('/api/auth/login', json={'username':'admin','password':'Admin@1234'})

    # Dashboard
    r = c.get('/api/projects/dashboard')
    assert r.status_code == 200, f'dashboard: {r.status_code}'
    d = r.get_json()
    assert 'total_projects' in d
    print('1. dashboard OK:', d)

    # Create project
    r2 = c.post('/api/projects', json={
        'project_id': 'PRJ-T01',
        'project_name': 'Test Project',
        'owner': 'Admin',
        'status': 'Active',
        'project_start_date': '2024-04-01',
        'project_target_end_date': '2024-12-31',
    })
    assert r2.status_code == 200, f'create: {r2.status_code} {r2.get_json()}'
    print('2. create project OK')

    # Add milestone
    r3 = c.post('/api/projects/PRJ-T01/milestones', json={
        'milestone_name': 'Design Phase',
        'start_date': '2024-04-01',
        'target_end_date': '2024-05-31',
        'status': 'Not Started',
    })
    assert r3.status_code == 200
    ms = r3.get_json()
    assert ms['milestone_name'] == 'Design Phase'
    print('3. add milestone OK:', ms['milestone_id'])

    # Status tracker
    r4 = c.get('/api/projects/status-tracker')
    assert r4.status_code == 200
    rows = r4.get_json()
    assert any(r['project_id'] == 'PRJ-T01' for r in rows)
    print('4. status tracker OK, rows:', len(rows))

    print('ALL CHECKS PASSED')
"
```

- [ ] **Step 4: Commit**

```bash
git add backend/routes/projects.py backend/app.py
git commit -m "feat: projects API routes (CRUD, milestones, status tracker, WorkWeave sync)"
```

---

## Task 4: Project Portfolio frontend — Dashboard, Intake Form, Project Tracker

**Files:**
- Create: `frontend/js/project-portfolio.js` (first half — dashboard, intake, tracker)

- [ ] **Step 1: Create frontend/js/project-portfolio.js with first 3 pages**

```javascript
'use strict';

// ── HELPERS ────────────────────────────────────────────────────────────────

function statusPill(status) {
  const map = {
    'Active': 'green', 'Completed': 'green',
    'On Hold': 'amber', 'Delayed': 'amber',
    'Not Started': 'blue',
    'Cancelled': 'slate',
  };
  const cls = map[status] || 'slate';
  return `<span class="pill pill-${cls}"><span class="pill-dot"></span>${status || '—'}</span>`;
}

function tierBadge(tier) {
  const map = { 'Tier 1': 'badge-red', 'Tier 2': 'badge-amber', 'Tier 3': 'badge-blue' };
  return `<span class="badge ${map[tier] || 'badge-blue'}">${tier || '—'}</span>`;
}

function progressBar(pct) {
  const p = Math.min(100, Math.max(0, Number(pct) || 0));
  const color = p >= 80 ? 'var(--green)' : p >= 40 ? 'var(--accent)' : 'var(--amber)';
  return `
    <div style="display:flex;align-items:center;gap:8px">
      <div style="flex:1;height:6px;background:var(--card-border);border-radius:3px;overflow:hidden">
        <div style="width:${p}%;height:100%;background:${color};border-radius:3px;transition:width .3s"></div>
      </div>
      <span style="font-size:10px;color:var(--text-3);min-width:28px">${p}%</span>
    </div>`;
}

// ── PROJECT PORTFOLIO MODULE ────────────────────────────────────────────────
const PP = {

  // ── DASHBOARD ────────────────────────────────────────────────────────────
  async renderDashboard(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div>
          <div class="page-title">Project Portfolio</div>
          <div class="page-desc">Initiative overview across all departments</div>
        </div>
        <button class="btn btn-primary btn-sm" onclick="App.navigate('pp-intake')">+ New Initiative</button>
      </div>
      <div class="kpi-grid" id="ppKpi">
        ${Array(6).fill('<div class="kpi-card"><div class="kpi-label">Loading…</div><div class="kpi-value kv-slate">—</div></div>').join('')}
      </div>
      <div class="card" style="overflow:visible">
        <div class="card-header">
          <div class="card-title">Active Projects</div>
          <div style="display:flex;gap:6px">
            <span id="ppProjCount" class="badge badge-blue">—</span>
          </div>
        </div>
        <table class="data-table" id="ppProjTable">
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>Project ID</th><th>Name</th><th>Owner</th><th>Tier</th>
            <th>Status</th><th>Progress</th><th>Target End</th><th>Next Milestone</th>
          </tr></thead>
          <tbody><tr><td colspan="9" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;

    const [dash, projects] = await Promise.all([
      App.api('GET', '/projects/dashboard'),
      App.api('GET', '/projects'),
    ]);

    if (dash) {
      document.getElementById('ppKpi').innerHTML = `
        <div class="kpi-card"><div class="kpi-label">Total Projects</div><div class="kpi-value kv-blue">${dash.total_projects}</div></div>
        <div class="kpi-card"><div class="kpi-label">Active</div><div class="kpi-value kv-green">${dash.active_projects}</div></div>
        <div class="kpi-card"><div class="kpi-label">Delayed</div><div class="kpi-value kv-red">${dash.delayed_projects}</div></div>
        <div class="kpi-card"><div class="kpi-label">On Hold</div><div class="kpi-value kv-amber">${dash.on_hold_projects}</div></div>
        <div class="kpi-card"><div class="kpi-label">Completed</div><div class="kpi-value kv-slate">${dash.completed_projects}</div></div>
        <div class="kpi-card"><div class="kpi-label">Milestones Due</div><div class="kpi-value kv-amber">${dash.milestones_due_soon}</div><div class="kpi-sub">Within 14 days</div></div>`;
    }

    if (projects) {
      const active = projects.filter(p => !['Cancelled','Completed'].includes(p.status));
      document.getElementById('ppProjCount').textContent = `${active.length} projects`;
      const rsColor = { 'Active':'green','Delayed':'red','On Hold':'amber','Not Started':'blue','Completed':'slate' };
      const tbody = active.map(p => `
        <tr style="position:relative;cursor:pointer" onclick="PP.openProject('${p.project_id}')">
          <td class="row-status-cell"><div class="row-status-bar rs-${rsColor[p.status]||'slate'}"></div></td>
          <td><strong>${p.project_id}</strong></td>
          <td>${p.project_name}</td>
          <td>${p.owner || '—'}</td>
          <td>${tierBadge(p.tier)}</td>
          <td>${statusPill(p.status)}</td>
          <td style="min-width:120px">${progressBar(p.progress_percent)}</td>
          <td>${p.project_target_end_date || '—'}</td>
          <td style="font-size:11px;color:var(--text-3)">${p.next_milestone || '—'}</td>
        </tr>`).join('');
      document.querySelector('#ppProjTable tbody').innerHTML = tbody ||
        '<tr><td colspan="9" style="text-align:center;color:var(--text-3);padding:20px">No projects found</td></tr>';
    }
  },

  openProject(projectId) {
    PP._currentProject = projectId;
    App.navigate('pp-tracker');
  },

  // ── INTAKE FORM ──────────────────────────────────────────────────────────
  async renderIntake(container) {
    // Load existing project if we have one selected
    const pid = PP._editProject || null;
    let existing = null;
    if (pid) {
      existing = await App.api('GET', `/projects/${pid}`);
    }
    const isEdit = !!existing;
    const g = (field) => existing?.[field] || '';

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">${isEdit ? 'Update Initiative' : 'New Initiative'}</div>
        <div class="page-desc">${isEdit ? `Editing ${pid}` : 'Create a new project portfolio initiative'}</div>
      </div>
      <div class="card card-body" style="max-width:800px">
        <div class="form-grid-2">
          <div class="form-group">
            <label class="form-label">Project ID *</label>
            <input class="form-input" id="pi_id" placeholder="e.g. PRJ-001"
                   value="${g('project_id')}" ${isEdit ? 'readonly style="opacity:.6"' : ''}>
          </div>
          <div class="form-group">
            <label class="form-label">Project Name *</label>
            <input class="form-input" id="pi_name" placeholder="Initiative name" value="${g('project_name')}">
          </div>
          <div class="form-group">
            <label class="form-label">Owner</label>
            <input class="form-input" id="pi_owner" placeholder="Project owner" value="${g('owner')}">
          </div>
          <div class="form-group">
            <label class="form-label">Department / Group</label>
            <select class="form-select" id="pi_dept">
              <option value="">Select</option>
              ${['Service','Production','NOC','CMC','Commercial','Transformation','Engineering','Operations'].map(d =>
                `<option ${g('group_dept')===d?'selected':''}>${d}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Tier</label>
            <select class="form-select" id="pi_tier">
              ${['Tier 1','Tier 2','Tier 3'].map(t => `<option ${g('tier')===t?'selected':''}>${t}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Status</label>
            <select class="form-select" id="pi_status">
              ${['Not Started','Active','On Hold','Delayed','Completed','Cancelled'].map(s =>
                `<option ${g('status')===s?'selected':''}>${s}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Start Date</label>
            <input class="form-input" type="date" id="pi_start" value="${g('project_start_date')}">
          </div>
          <div class="form-group">
            <label class="form-label">Target End Date</label>
            <input class="form-input" type="date" id="pi_end" value="${g('project_target_end_date')}">
          </div>
          <div class="form-group">
            <label class="form-label">Benefit Type</label>
            <select class="form-select" id="pi_benefit">
              <option value="">Select</option>
              ${['Revenue','Cost Saving','Cost Avoidance','Compliance','Customer Experience','Governance'].map(b =>
                `<option ${g('benefit_type')===b?'selected':''}>${b}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Progress (%)</label>
            <input class="form-input" type="number" min="0" max="100" id="pi_progress"
                   value="${g('progress_percent') || 0}">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Business Objective</label>
          <textarea class="form-input form-textarea" id="pi_objective" rows="3"
                    placeholder="Why does this project exist?">${g('business_objective')}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label">Risk Notes</label>
          <textarea class="form-input form-textarea" id="pi_risks" rows="2"
                    placeholder="Current risks and mitigation">${g('risk_notes')}</textarea>
        </div>
        <div id="piError" style="color:var(--red);font-size:12px;margin-bottom:12px;min-height:18px"></div>
        <div style="display:flex;gap:10px">
          <button class="btn btn-primary" onclick="PP.saveIntake(${isEdit})">
            ${isEdit ? '✓ Update Initiative' : '+ Create Initiative'}
          </button>
          <button class="btn btn-outline" onclick="App.navigate('pp-dashboard')">Cancel</button>
          ${isEdit ? `<button class="btn btn-outline" onclick="App.navigate('pp-milestones')">View Milestones →</button>` : ''}
        </div>
      </div>`;
  },

  async saveIntake(isEdit) {
    const g = id => document.getElementById(id)?.value?.trim() || '';
    const errEl = document.getElementById('piError');
    const payload = {
      project_id:             g('pi_id'),
      project_name:           g('pi_name'),
      owner:                  g('pi_owner'),
      group_dept:             g('pi_dept'),
      tier:                   g('pi_tier'),
      status:                 g('pi_status'),
      project_start_date:     g('pi_start'),
      project_target_end_date:g('pi_end'),
      benefit_type:           g('pi_benefit'),
      progress_percent:       Number(g('pi_progress')) || 0,
      business_objective:     g('pi_objective'),
      risk_notes:             g('pi_risks'),
    };
    if (!payload.project_id) { errEl.textContent = 'Project ID is required'; return; }
    if (!payload.project_name) { errEl.textContent = 'Project Name is required'; return; }
    try {
      const r = await App.api('POST', '/projects', payload);
      PP._currentProject = payload.project_id;
      PP._editProject    = payload.project_id;
      App.navigate('pp-milestones');
    } catch (e) {
      errEl.textContent = e.message;
    }
  },

  // ── PROJECT TRACKER ───────────────────────────────────────────────────────
  async renderTracker(container) {
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div>
          <div class="page-title">Project Tracker</div>
          <div class="page-desc">All initiatives — click a row to edit or view milestones</div>
        </div>
        <div style="display:flex;gap:8px">
          <select class="form-select" id="ptStatusFilter" style="width:140px" onchange="PP.loadTracker()">
            <option value="">All Status</option>
            ${['Active','Not Started','On Hold','Delayed','Completed'].map(s=>`<option>${s}</option>`).join('')}
          </select>
          <button class="btn btn-primary btn-sm" onclick="PP._editProject=null;App.navigate('pp-intake')">+ New</button>
        </div>
      </div>
      <div class="card" style="overflow:visible">
        <div class="card-header">
          <div class="card-title">All Projects</div>
          <span id="ptCount" class="badge badge-blue">—</span>
        </div>
        <table class="data-table" id="ptTable">
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>ID</th><th>Name</th><th>Owner</th><th>Dept</th><th>Tier</th>
            <th>Status</th><th>Progress</th><th>Start</th><th>Target End</th><th>Actions</th>
          </tr></thead>
          <tbody><tr><td colspan="11" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    PP.loadTracker();
  },

  async loadTracker() {
    const status = document.getElementById('ptStatusFilter')?.value || '';
    const url = status ? `/projects?status=${encodeURIComponent(status)}` : '/projects';
    const rows = await App.api('GET', url);
    if (!rows) return;
    const countEl = document.getElementById('ptCount');
    if (countEl) countEl.textContent = `${rows.length} projects`;
    const rsColor = { 'Active':'green','Delayed':'red','On Hold':'amber','Not Started':'blue','Completed':'slate','Cancelled':'slate' };
    const tbody = rows.map(p => `
      <tr>
        <td class="row-status-cell"><div class="row-status-bar rs-${rsColor[p.status]||'slate'}"></div></td>
        <td><strong>${p.project_id}</strong></td>
        <td>${p.project_name}</td>
        <td>${p.owner || '—'}</td>
        <td>${p.group_dept || '—'}</td>
        <td>${tierBadge(p.tier)}</td>
        <td>${statusPill(p.status)}</td>
        <td style="min-width:120px">${progressBar(p.progress_percent)}</td>
        <td>${p.project_start_date || '—'}</td>
        <td>${p.project_target_end_date || '—'}</td>
        <td>
          <div style="display:flex;gap:4px">
            <button class="btn btn-outline btn-sm" onclick="PP._editProject='${p.project_id}';App.navigate('pp-intake')">✎ Edit</button>
            <button class="btn btn-outline btn-sm" onclick="PP._currentProject='${p.project_id}';App.navigate('pp-milestones')">Milestones</button>
          </div>
        </td>
      </tr>`).join('');
    const tbodyEl = document.querySelector('#ptTable tbody');
    if (tbodyEl) tbodyEl.innerHTML = tbody ||
      '<tr><td colspan="11" style="text-align:center;color:var(--text-3);padding:20px">No projects found</td></tr>';
  },
};
```

- [ ] **Step 2: Verify JS syntax**

```bash
node --check D:\Q-Service360\frontend\js\project-portfolio.js && echo "JS OK"
```

- [ ] **Step 3: Commit**

```bash
git add frontend/js/project-portfolio.js
git commit -m "feat: project portfolio frontend — dashboard, intake form, project tracker"
```

---

## Task 5: Milestones page + Status Tracker

**Files:**
- Modify: `frontend/js/project-portfolio.js` — append Milestones and Status Tracker pages

- [ ] **Step 1: Append to project-portfolio.js — add Milestones and Status Tracker to PP object**

Open `frontend/js/project-portfolio.js`. Find the closing of the PP object (the last method before the closing `};`). Add these methods inside the PP object before the closing `};`:

```javascript
  // ── MILESTONES ────────────────────────────────────────────────────────────
  async renderMilestones(container) {
    const pid = PP._currentProject;
    container.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between">
        <div>
          <div class="page-title">Milestones${pid ? ` — ${pid}` : ''}</div>
          <div class="page-desc">Project milestones with dates, status and delay tracking</div>
        </div>
        <div style="display:flex;gap:8px">
          ${pid ? `<button class="btn btn-outline btn-sm" onclick="PP._editProject='${pid}';App.navigate('pp-intake')">✎ Edit Project</button>` : ''}
          <button class="btn btn-primary btn-sm" onclick="PP.showAddMilestone()">+ Add Milestone</button>
        </div>
      </div>
      ${!pid ? `<div style="color:var(--text-3);padding:20px">Select a project from the Project Tracker first.</div>` : ''}
      <div class="card" id="msCard" style="${pid?'':'display:none'}">
        <div class="card-header">
          <div class="card-title">Milestone Plan</div>
          <span id="msCount" class="badge badge-blue">—</span>
        </div>
        <table class="data-table" id="msTable">
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>Milestone</th><th>Owner</th><th>Start</th>
            <th>Target End</th><th>Revised End</th><th>Status</th><th>Delay</th><th>Actions</th>
          </tr></thead>
          <tbody><tr><td colspan="9" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    if (pid) PP.loadMilestones(pid);
  },

  async loadMilestones(pid) {
    const rows = await App.api('GET', `/projects/${pid}/milestones`);
    if (!rows) return;
    const countEl = document.getElementById('msCount');
    if (countEl) countEl.textContent = `${rows.length} milestones`;
    const rsColor = { 'Done':'green','Completed':'green','In Progress':'amber','Delayed':'red','Not Started':'blue' };
    const tbody = rows.map(ms => `
      <tr>
        <td class="row-status-cell"><div class="row-status-bar rs-${rsColor[ms.status]||'blue'}"></div></td>
        <td><strong>${ms.milestone_name}</strong><br><span style="font-size:10px;color:var(--text-3)">${ms.milestone_id}</span></td>
        <td>${ms.owner || '—'}</td>
        <td>${ms.start_date || '—'}</td>
        <td>${ms.target_end_date || '—'}</td>
        <td>${ms.revised_end_date || '—'}</td>
        <td>${statusPill(ms.status)}</td>
        <td>${ms.delay_days > 0
          ? `<span style="color:var(--red);font-weight:600">+${ms.delay_days}d</span>`
          : '<span style="color:var(--green)">On track</span>'}</td>
        <td><button class="btn btn-outline btn-sm" onclick="PP.showEditMilestone(${JSON.stringify(ms).replace(/'/g,'&#39;')})">✎ Edit</button></td>
      </tr>`).join('');
    const tbodyEl = document.querySelector('#msTable tbody');
    if (tbodyEl) tbodyEl.innerHTML = tbody ||
      '<tr><td colspan="9" style="text-align:center;color:var(--text-3);padding:20px">No milestones yet — click + Add Milestone</td></tr>';
  },

  showAddMilestone() {
    PP.showMilestoneModal(null);
  },

  showEditMilestone(ms) {
    PP.showMilestoneModal(ms);
  },

  showMilestoneModal(prefill) {
    const existing = document.getElementById('msModal');
    if (existing) existing.remove();
    const pid = PP._currentProject || '';
    const g   = f => prefill?.[f] || '';
    const isEdit = !!prefill?.milestone_id;
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-backdrop open" id="msModal">
        <div class="modal">
          <div class="modal-header">
            <div class="modal-title">${isEdit ? 'Edit Milestone' : 'Add Milestone'}</div>
            <button class="modal-close" onclick="document.getElementById('msModal').remove()">✕</button>
          </div>
          <div class="form-grid-2">
            <div class="form-group" style="grid-column:1/-1">
              <label class="form-label">Milestone Name *</label>
              <input class="form-input" id="ms_name" value="${g('milestone_name')}" placeholder="e.g. Design Complete">
            </div>
            <div class="form-group">
              <label class="form-label">Owner</label>
              <input class="form-input" id="ms_owner" value="${g('owner')}">
            </div>
            <div class="form-group">
              <label class="form-label">Status</label>
              <select class="form-select" id="ms_status">
                ${['Not Started','In Progress','Done','Delayed','Cancelled'].map(s =>
                  `<option ${g('status')===s?'selected':''}>${s}</option>`
                ).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Start Date</label>
              <input class="form-input" type="date" id="ms_start" value="${g('start_date')}">
            </div>
            <div class="form-group">
              <label class="form-label">Target End Date</label>
              <input class="form-input" type="date" id="ms_target" value="${g('target_end_date')}">
            </div>
            <div class="form-group">
              <label class="form-label">Revised End Date</label>
              <input class="form-input" type="date" id="ms_revised" value="${g('revised_end_date')}">
            </div>
            <div class="form-group">
              <label class="form-label">Actual End Date</label>
              <input class="form-input" type="date" id="ms_actual" value="${g('actual_end_date')}">
            </div>
          </div>
          <div id="msError" style="color:var(--red);font-size:12px;margin-top:8px;min-height:18px"></div>
          <div class="modal-footer">
            <button class="btn btn-outline" onclick="document.getElementById('msModal').remove()">Cancel</button>
            <button class="btn btn-primary" onclick="PP.saveMilestone('${prefill?.milestone_id||''}')">Save Milestone</button>
          </div>
        </div>
      </div>`);
  },

  async saveMilestone(existingId) {
    const g    = id => document.getElementById(id)?.value?.trim() || '';
    const errEl = document.getElementById('msError');
    const pid  = PP._currentProject;
    if (!g('ms_name')) { errEl.textContent = 'Milestone Name is required'; return; }
    const payload = {
      project_id:       pid,
      milestone_name:   g('ms_name'),
      owner:            g('ms_owner'),
      status:           g('ms_status'),
      start_date:       g('ms_start'),
      target_end_date:  g('ms_target'),
      revised_end_date: g('ms_revised'),
      actual_end_date:  g('ms_actual'),
    };
    if (existingId) payload.milestone_id = existingId;
    try {
      await App.api('POST', `/projects/${pid}/milestones`, payload);
      document.getElementById('msModal').remove();
      PP.loadMilestones(pid);
    } catch (e) {
      errEl.textContent = e.message;
    }
  },

  // ── STATUS TRACKER ───────────────────────────────────────────────────────
  async renderStatusTracker(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">Status Tracker</div>
        <div class="page-desc">Project-level status with next milestone and delay indicators</div>
      </div>
      <div class="card">
        <div class="card-header">
          <div class="card-title">All Active Projects</div>
          <button class="btn btn-outline btn-sm" onclick="PP.loadStatusTracker()">↻ Refresh</button>
        </div>
        <table class="data-table" id="stTable">
          <thead><tr>
            <th style="width:4px;padding:0"></th>
            <th>ID</th><th>Project</th><th>Owner</th><th>Status</th>
            <th>Progress</th><th>Start Date</th><th>Target End</th>
            <th>Next Milestone</th><th>MS Start</th><th>Delay</th>
          </tr></thead>
          <tbody><tr><td colspan="11" style="text-align:center;color:var(--text-3);padding:24px">Loading…</td></tr></tbody>
        </table>
      </div>`;
    PP.loadStatusTracker();
  },

  async loadStatusTracker() {
    const rows = await App.api('GET', '/projects/status-tracker');
    if (!rows) return;
    const rsColor = { 'Active':'green','Delayed':'red','On Hold':'amber','Not Started':'blue' };
    const tbody = rows.map(r => `
      <tr style="cursor:pointer" onclick="PP._currentProject='${r.project_id}';App.navigate('pp-milestones')">
        <td class="row-status-cell"><div class="row-status-bar rs-${rsColor[r.status]||'slate'}"></div></td>
        <td><strong>${r.project_id}</strong></td>
        <td>${r.project_name}</td>
        <td>${r.owner || '—'}</td>
        <td>${statusPill(r.status)}</td>
        <td style="min-width:120px">${progressBar(r.progress_percent)}</td>
        <td>${r.project_start_date || '—'}</td>
        <td>${r.project_target_end_date || '—'}</td>
        <td style="color:var(--accent);font-size:11.5px">${r.next_milestone || '—'}</td>
        <td>${r.next_milestone_start || '—'}</td>
        <td>${r.delay_days > 0
          ? `<span style="color:var(--red);font-weight:700">+${r.delay_days}d late</span>`
          : '<span style="color:var(--green);font-size:11px">On track</span>'}</td>
      </tr>`).join('');
    const tbodyEl = document.querySelector('#stTable tbody');
    if (tbodyEl) tbodyEl.innerHTML = tbody ||
      '<tr><td colspan="11" style="text-align:center;color:var(--text-3);padding:20px">No active projects</td></tr>';
  },
```

- [ ] **Step 2: Verify JS syntax**

```bash
node --check D:\Q-Service360\frontend\js\project-portfolio.js && echo "JS OK"
```

- [ ] **Step 3: Commit**

```bash
git add frontend/js/project-portfolio.js
git commit -m "feat: project portfolio — milestones page with modal, status tracker"
```

---

## Task 6: Gantt Roadmap + Quarterly Timeline

**Files:**
- Modify: `frontend/js/project-portfolio.js` — append Gantt and Timeline pages + state + export

- [ ] **Step 1: Append Gantt + Timeline pages and module state/export to project-portfolio.js**

Open `frontend/js/project-portfolio.js`. Find the end of the PP object (the closing `};`). Add these methods BEFORE the closing `};` of the PP object:

```javascript
  // ── GANTT ROADMAP ────────────────────────────────────────────────────────
  async renderGantt(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">Roadmap Gantt</div>
        <div class="page-desc">Month-wise project bars — actual start to end month only</div>
      </div>
      <div id="ganttWrap" style="overflow-x:auto">
        <div style="color:var(--text-3);padding:40px;text-align:center">Loading…</div>
      </div>`;
    const projects = await App.api('GET', '/projects');
    if (!projects) return;
    const active = projects.filter(p => p.project_start_date && p.project_target_end_date && p.status !== 'Cancelled');
    if (!active.length) {
      document.getElementById('ganttWrap').innerHTML =
        '<div style="color:var(--text-3);padding:40px;text-align:center">No projects with start/end dates</div>';
      return;
    }
    PP._renderGanttChart(active);
  },

  _renderGanttChart(projects) {
    // Determine min/max months across all projects
    const allDates = projects.flatMap(p => [p.project_start_date, p.project_target_end_date]).filter(Boolean);
    const minYM = allDates.reduce((a, b) => a < b ? a : b).slice(0, 7); // YYYY-MM
    const maxYM = allDates.reduce((a, b) => a > b ? a : b).slice(0, 7);

    // Generate month columns
    const months = [];
    let [y, m] = minYM.split('-').map(Number);
    const [ey, em] = maxYM.split('-').map(Number);
    while (y < ey || (y === ey && m <= em)) {
      months.push(`${y}-${String(m).padStart(2,'0')}`);
      m++; if (m > 12) { m = 1; y++; }
    }

    const colW = 80; // px per month
    const rowH = 44;
    const labelW = 200;
    const totalW  = labelW + months.length * colW;

    const monthHeaders = months.map(mo => {
      const [my, mm] = mo.split('-');
      const label = new Date(Number(my), Number(mm)-1, 1).toLocaleString('default',{month:'short',year:'2-digit'});
      return `<div style="width:${colW}px;text-align:center;font-size:10px;font-weight:700;
                            color:var(--text-3);border-right:1px solid var(--card-border);
                            padding:6px 0;flex-shrink:0">${label}</div>`;
    }).join('');

    const rows = projects.map((p, i) => {
      const startYM = (p.project_start_date || '').slice(0,7);
      const endYM   = (p.project_target_end_date || '').slice(0,7);
      const startIdx = months.indexOf(startYM);
      const endIdx   = months.indexOf(endYM);
      if (startIdx < 0 || endIdx < 0) return '';

      const left  = startIdx * colW;
      const width = Math.max(colW, (endIdx - startIdx + 1) * colW);
      const bg    = {'Active':'#2563eb','Delayed':'#ef4444','On Hold':'#f59e0b',
                     'Completed':'#10b981','Not Started':'#94a3b8'}[p.status] || '#94a3b8';

      // Milestone flags
      const msData = PP._milestoneCache?.[p.project_id] || [];
      const flags  = msData.map(ms => {
        const msYM = (ms.target_end_date||'').slice(0,7);
        const mIdx = months.indexOf(msYM);
        if (mIdx < 0) return '';
        const flagLeft = mIdx * colW + colW/2 - 5;
        return `<div title="${ms.milestone_name}" style="position:absolute;top:-4px;left:${flagLeft}px;
                     width:10px;height:10px;background:#f59e0b;border-radius:50%;
                     border:2px solid var(--card-bg);cursor:pointer"></div>`;
      }).join('');

      return `
        <div style="display:flex;align-items:center;height:${rowH}px;border-bottom:1px solid var(--card-border2)">
          <div style="width:${labelW}px;flex-shrink:0;padding:0 10px;font-size:11.5px;
                       overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
            <strong>${p.project_id}</strong><br>
            <span style="font-size:10px;color:var(--text-3)">${p.project_name}</span>
          </div>
          <div style="position:relative;flex:1;height:${rowH}px">
            <div style="position:absolute;top:10px;left:${left}px;width:${width}px;height:24px;
                         background:${bg};opacity:.85;border-radius:4px;
                         display:flex;align-items:center;justify-content:space-between;padding:0 8px">
              <span style="font-size:9px;font-weight:700;color:#fff">START</span>
              <span style="font-size:9px;color:rgba(255,255,255,.8)">${p.project_name.slice(0,20)}</span>
              <span style="font-size:9px;font-weight:700;color:#fff">END</span>
            </div>
            ${flags}
          </div>
        </div>`;
    }).join('');

    document.getElementById('ganttWrap').innerHTML = `
      <div style="min-width:${totalW}px;background:var(--card-bg);border:1px solid var(--card-border);border-radius:10px;overflow:hidden">
        <div style="display:flex;border-bottom:2px solid var(--card-border)">
          <div style="width:${labelW}px;flex-shrink:0;padding:8px 10px;font-size:10px;font-weight:700;color:var(--text-3)">PROJECT</div>
          ${monthHeaders}
        </div>
        ${rows || '<div style="padding:20px;color:var(--text-3);text-align:center">No projects with valid date ranges</div>'}
      </div>
      <div style="margin-top:10px;font-size:11px;color:var(--text-3)">
        ● Amber dots = milestone target dates &nbsp;|&nbsp; Bar = project duration start→end
      </div>`;
  },

  // ── QUARTERLY TIMELINE ───────────────────────────────────────────────────
  async renderTimeline(container) {
    container.innerHTML = `
      <div class="page-header">
        <div class="page-title">Quarterly Timeline</div>
        <div class="page-desc">Active quarters only — based on project and milestone dates</div>
      </div>
      <div id="timelineWrap">
        <div style="color:var(--text-3);padding:40px;text-align:center">Loading…</div>
      </div>`;
    const projects = await App.api('GET', '/projects');
    if (!projects || !projects.length) {
      document.getElementById('timelineWrap').innerHTML =
        '<div style="color:var(--text-3);padding:40px;text-align:center">No projects found</div>';
      return;
    }
    PP._renderTimelineChart(projects.filter(p => p.status !== 'Cancelled'));
  },

  _renderTimelineChart(projects) {
    // Collect all active quarters from project dates
    const quarters = new Set();
    projects.forEach(p => {
      [p.project_start_date, p.project_target_end_date].filter(Boolean).forEach(d => {
        const [y, m] = d.split('-').map(Number);
        const q = Math.ceil(m / 3);
        quarters.add(`${y}-Q${q}`);
      });
    });
    const sortedQ = [...quarters].sort();

    if (!sortedQ.length) {
      document.getElementById('timelineWrap').innerHTML =
        '<div style="color:var(--text-3);padding:40px;text-align:center">No projects with dates</div>';
      return;
    }

    const qInRange = (dateStr, qStr) => {
      if (!dateStr) return false;
      const [y, m] = dateStr.split('-').map(Number);
      const q = Math.ceil(m / 3);
      return `${y}-Q${q}` === qStr;
    };

    const projInQ = (p, qStr) => {
      if (!p.project_start_date || !p.project_target_end_date) return false;
      const [qy, q] = qStr.split('-Q').map((v,i) => i===0 ? Number(v) : Number(v));
      const [sy, sm] = p.project_start_date.split('-').map(Number);
      const [ey, em] = p.project_target_end_date.split('-').map(Number);
      const startQ = (sy - 1) * 4 + Math.ceil(sm/3);
      const endQ   = (ey - 1) * 4 + Math.ceil(em/3);
      const thisQ  = (qy - 1) * 4 + q;
      return thisQ >= startQ && thisQ <= endQ;
    };

    const qHeaders = sortedQ.map(q => `
      <th style="background:var(--sb-active-bg);color:var(--sb-active-text);
                 font-size:11px;font-weight:700;padding:10px 14px;
                 border-bottom:1px solid var(--card-border);text-align:center">${q}</th>`).join('');

    const rows = projects.map(p => {
      const cells = sortedQ.map(q => {
        const active = projInQ(p, q);
        const bg     = active
          ? {'Active':'var(--pill-green-bg)','Delayed':'var(--pill-red-bg)',
             'On Hold':'var(--pill-amber-bg)','Not Started':'var(--pill-blue-bg)'}[p.status] || 'var(--row-hover)'
          : 'transparent';
        const label  = active ? (p.status === 'Active' ? '●' : '◐') : '';
        return `<td style="background:${bg};text-align:center;font-size:14px;
                            color:${active?'var(--sb-active-text)':'transparent'}">${label}</td>`;
      }).join('');
      return `
        <tr>
          <td style="font-size:12px;padding:8px 14px;border-bottom:1px solid var(--card-border2)">
            <strong>${p.project_id}</strong><br>
            <span style="font-size:10px;color:var(--text-3)">${p.project_name}</span>
          </td>
          <td style="padding:8px 14px;border-bottom:1px solid var(--card-border2)">${statusPill(p.status)}</td>
          ${cells}
        </tr>`;
    }).join('');

    document.getElementById('timelineWrap').innerHTML = `
      <div style="overflow-x:auto">
        <table class="data-table">
          <thead><tr>
            <th>Project</th><th>Status</th>
            ${qHeaders}
          </tr></thead>
          <tbody>${rows || '<tr><td colspan="${sortedQ.length+2}" style="padding:20px;text-align:center;color:var(--text-3)">No data</td></tr>'}</tbody>
        </table>
      </div>
      <div style="margin-top:10px;font-size:11px;color:var(--text-3)">
        ● Active &nbsp;|&nbsp; ◐ On Hold / Delayed &nbsp;|&nbsp; Only quarters with activity shown
      </div>`;
  },
```

Then after the PP object closes (`};`), add the module state and export:

```javascript
// ── MODULE STATE ──────────────────────────────────────────────────────────
PP._currentProject  = null;   // project_id selected in tracker/milestones
PP._editProject     = null;   // project_id to edit in intake form
PP._milestoneCache  = {};     // project_id → milestones[] for Gantt flags

// Pre-load milestones for Gantt on module load
(async () => {
  try {
    const projects = await App.api('GET', '/projects');
    if (projects) {
      await Promise.all(projects.slice(0, 20).map(async p => {
        const ms = await App.api('GET', `/projects/${p.project_id}/milestones`);
        if (ms) PP._milestoneCache[p.project_id] = ms;
      }));
    }
  } catch { /* silent — Gantt works without flags */ }
})();

window.PP = PP;

// ── PAGE MAP ────────────────────────────────────────────────────────────────
export default {
  'pp-dashboard':  { render: (c) => PP.renderDashboard(c)      },
  'pp-intake':     { render: (c) => PP.renderIntake(c)          },
  'pp-tracker':    { render: (c) => PP.renderTracker(c)         },
  'pp-milestones': { render: (c) => PP.renderMilestones(c)      },
  'pp-status':     { render: (c) => PP.renderStatusTracker(c)   },
  'pp-gantt':      { render: (c) => PP.renderGantt(c)           },
  'pp-timeline':   { render: (c) => PP.renderTimeline(c)        },
};
```

- [ ] **Step 2: Verify JS syntax**

```bash
node --check D:\Q-Service360\frontend\js\project-portfolio.js && echo "JS OK"
```

Expected: `JS OK`

- [ ] **Step 3: Add project-portfolio.js to MODULE_MAP in app.js**

Open `frontend/js/app.js`. The MODULE_MAP already has `pp-dashboard` etc. mapped to `/js/project-portfolio.js` — verify all 7 keys are present:

```javascript
    'pp-dashboard': '/js/project-portfolio.js', 'pp-tracker': '/js/project-portfolio.js',
    'pp-milestones': '/js/project-portfolio.js', 'pp-gantt': '/js/project-portfolio.js',
    'pp-timeline': '/js/project-portfolio.js', 'pp-status': '/js/project-portfolio.js',
    'pp-intake': '/js/project-portfolio.js',
```

If any are missing, add them to the MODULE_MAP object.

- [ ] **Step 4: Full backend test suite**

```bash
cd backend && python -m pytest tests/ -v
```

Expected: 31 PASSED

- [ ] **Step 5: Commit**

```bash
git add frontend/js/project-portfolio.js frontend/js/app.js
git commit -m "feat: project portfolio Gantt roadmap and quarterly timeline"
```

---

## Phase 3 Complete — Verification Checklist

- [ ] All 31 tests pass: `cd backend && python -m pytest tests/ -v`
- [ ] `GET /api/projects/dashboard` returns total/active/delayed counts
- [ ] `POST /api/projects` creates project AND auto-creates workweave_project + epic
- [ ] `POST /api/projects/PRJ-001/milestones` adds milestone and auto-creates workweave story
- [ ] Milestone dates persist after re-query (not lost on refresh)
- [ ] Navigate to `#pp-dashboard` — KPI cards + project list with progress bars
- [ ] Navigate to `#pp-intake` — intake form with all fields
- [ ] Create a project → button label says "+ Create Initiative", redirects to milestones
- [ ] Navigate back to `#pp-intake` with `PP._editProject` set → button says "✓ Update Initiative"
- [ ] Navigate to `#pp-tracker` — all projects with Edit + Milestones buttons
- [ ] Navigate to `#pp-milestones` (with project selected) — milestone table loads
- [ ] Add Milestone modal saves and table refreshes
- [ ] Navigate to `#pp-status` — status tracker shows next milestone column
- [ ] Navigate to `#pp-gantt` — Gantt bars from start month to end month (not full FY)
- [ ] Navigate to `#pp-timeline` — only quarters with active projects shown

```bash
cd backend && python -m pytest tests/ -v
```

Expected: 31 PASSED
