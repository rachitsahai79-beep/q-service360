from database.db import query, execute, now


def sync_from_project(project_id: str, actor: str = 'system') -> dict:
    """
    Ensure WorkWeave mirror objects exist for a Project Portfolio project.
    Creates: workweave_project (if missing), workweave_epic (if missing),
             workweave_story per milestone (if missing).
    Safe to call multiple times — idempotent.
    Returns {'project_key': str, 'epic_key': str, 'stories_created': int}.
    """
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

    # ── WorkWeave Epic ─────────────────────────────────────────────────────
    existing_epic = query('SELECT id FROM workweave_epics WHERE epic_key=?', (epic_key,))
    if not existing_epic:
        execute(
            """INSERT INTO workweave_epics
               (epic_key, project_key, epic_name, status, owner, priority, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?)""",
            (epic_key, project_key, f'{proj["project_name"]} — Main Epic',
             'To Do', proj.get('owner'), 'High', now(), now())
        )

    # ── WorkWeave Stories from Milestones ──────────────────────────────────
    milestones = query(
        'SELECT * FROM project_milestones WHERE project_id=? ORDER BY COALESCE(start_date, target_end_date)',
        (project_id,)
    )
    stories_created = 0
    for ms in milestones:
        ms_seq    = ms['milestone_id'].split('-MS-')[-1]
        story_key = f'{project_key}-S-{ms_seq}'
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
