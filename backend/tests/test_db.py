import pytest
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

def test_init_db_creates_tables(tmp_path, monkeypatch):
    import config
    monkeypatch.setattr(config, 'DB_PATH', tmp_path / 'test.db')
    import importlib
    import database.db as db
    importlib.reload(db)
    db.init_db()
    tables = db.query("SELECT name FROM sqlite_master WHERE type='table'")
    names = {t['name'] for t in tables}
    assert 'users' in names
    assert 'charger_master' in names
    assert 'projects' in names
    assert 'workweave_tasks' in names
