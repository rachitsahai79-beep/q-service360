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
    from services.project_service import upsert_project, upsert_milestone, get_milestones
    upsert_project({'project_id': 'PRJ-004', 'project_name': 'Test'}, actor='admin')
    upsert_milestone({
        'milestone_id': 'PRJ-004-MS-001',
        'project_id': 'PRJ-004',
        'milestone_name': 'Launch',
        'target_end_date': '2024-06-30',
    }, actor='admin')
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
