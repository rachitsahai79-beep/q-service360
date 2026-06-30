import datetime
from database.db import query, execute, now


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


def upsert_project(row: dict, actor: str = 'system') -> str:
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
            where.append('status=?'); params.append(filters['status'])
        if filters.get('owner'):
            where.append('owner LIKE ?'); params.append(f"%{filters['owner']}%")
        if filters.get('group_dept'):
            where.append('group_dept=?'); params.append(filters['group_dept'])
    rows = query(
        f'SELECT * FROM projects WHERE {" AND ".join(where)} ORDER BY project_start_date DESC',
        params
    )
    for p in rows:
        ms = _next_open_milestone(p['project_id'])
        p['next_milestone']       = ms['milestone_name']  if ms else None
        p['next_milestone_start'] = ms['start_date']       if ms else None
        p['next_milestone_date']  = ms['target_end_date']  if ms else None
    return rows


def get_project(project_id: str):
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


def _next_open_milestone(project_id: str):
    rows = query(
        """SELECT * FROM project_milestones
           WHERE project_id=? AND status NOT IN ('Done','Completed','Cancelled')
           ORDER BY COALESCE(start_date, target_end_date) ASC LIMIT 1""",
        (project_id,)
    )
    return rows[0] if rows else None


def upsert_milestone(row: dict, actor: str = 'system') -> str:
    milestone_id = (row.get('milestone_id') or '').strip()
    project_id   = (row.get('project_id')   or '').strip()
    if not milestone_id:
        raise ValueError('milestone_id is required')
    if not project_id:
        raise ValueError('project_id is required')
    fields = {k: row[k] for k in MILESTONE_FIELDS if k in row and row[k] is not None and row[k] != ''}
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


def calc_delay_days(original_date: str, actual_date: str) -> int:
    try:
        d1 = datetime.date.fromisoformat(original_date)
        d2 = datetime.date.fromisoformat(actual_date)
        return max(0, (d2 - d1).days)
    except (ValueError, TypeError):
        return 0


def get_status_tracker() -> list:
    projects = query("SELECT * FROM projects WHERE status NOT IN ('Cancelled','Completed') ORDER BY project_start_date")
    result = []
    today = datetime.date.today().isoformat()
    for p in projects:
        ms = _next_open_milestone(p['project_id'])
        proj_delay = 0
        if p.get('project_target_end_date') and p['project_target_end_date'] < today:
            proj_delay = calc_delay_days(p['project_target_end_date'], today)
        result.append({
            'project_id':              p['project_id'],
            'project_name':            p['project_name'],
            'owner':                   p.get('owner'),
            'status':                  p.get('status'),
            'tier':                    p.get('tier'),
            'progress_percent':        p.get('progress_percent', 0),
            'project_start_date':      p.get('project_start_date'),
            'project_target_end_date': p.get('project_target_end_date'),
            'next_milestone':          ms['milestone_name']  if ms else None,
            'next_milestone_start':    ms['start_date']       if ms else None,
            'next_milestone_date':     ms['target_end_date']  if ms else None,
            'delay_days':              proj_delay,
        })
    return result


def get_dashboard() -> dict:
    total     = query('SELECT COUNT(*) AS n FROM projects')[0]['n']
    active    = query("SELECT COUNT(*) AS n FROM projects WHERE status='Active'")[0]['n']
    delayed   = query("SELECT COUNT(*) AS n FROM projects WHERE status='Delayed'")[0]['n']
    completed = query("SELECT COUNT(*) AS n FROM projects WHERE status='Completed'")[0]['n']
    on_hold   = query("SELECT COUNT(*) AS n FROM projects WHERE status='On Hold'")[0]['n']
    cutoff    = (datetime.date.today() + datetime.timedelta(days=14)).isoformat()
    due_soon  = query(
        """SELECT COUNT(*) AS n FROM project_milestones
           WHERE target_end_date <= ? AND status NOT IN ('Done','Completed','Cancelled')""",
        (cutoff,)
    )[0]['n']
    return {
        'total_projects':      total,
        'active_projects':     active,
        'delayed_projects':    delayed,
        'completed_projects':  completed,
        'on_hold_projects':    on_hold,
        'milestones_due_soon': due_soon,
    }
