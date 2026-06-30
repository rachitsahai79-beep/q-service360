import pytest, sys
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
    return dbmod


def test_upsert_charger_creates(db):
    from services.cmc_service import upsert_charger
    upsert_charger({'ocpp_id': 'CHG001', 'customer_name': 'Test Co', 'city': 'Pune'}, actor='admin')
    rows = db.query('SELECT * FROM charger_master WHERE ocpp_id=?', ('CHG001',))
    assert rows[0]['customer_name'] == 'Test Co'


def test_upsert_charger_updates(db):
    from services.cmc_service import upsert_charger
    upsert_charger({'ocpp_id': 'CHG001', 'customer_name': 'Old'}, actor='admin')
    upsert_charger({'ocpp_id': 'CHG001', 'customer_name': 'New'}, actor='admin')
    rows = db.query('SELECT * FROM charger_master WHERE ocpp_id=?', ('CHG001',))
    assert len(rows) == 1
    assert rows[0]['customer_name'] == 'New'


def test_payment_status_full(db):
    from services.cmc_service import calc_payment_status
    assert calc_payment_status(1000, 1000, '2099-12-31') == 'Full Paid'


def test_payment_status_partial(db):
    from services.cmc_service import calc_payment_status
    assert calc_payment_status(1000, 400, '2099-12-31') == 'Partial'


def test_payment_status_overdue(db):
    from services.cmc_service import calc_payment_status
    assert calc_payment_status(1000, 0, '2020-01-01') == 'Overdue'


def test_payment_status_pending(db):
    from services.cmc_service import calc_payment_status
    assert calc_payment_status(1000, 0, '2099-12-31') == 'Pending'


def test_upsert_payment_creates(db):
    from services.cmc_service import upsert_charger, upsert_payment
    upsert_charger({'ocpp_id': 'CHG001'}, actor='admin')
    upsert_payment({'invoice_no': 'INV001', 'ocpp_id': 'CHG001',
                    'invoice_amount': 1000, 'received_amount': 1000,
                    'due_date': '2099-12-31'}, actor='admin')
    rows = db.query('SELECT * FROM cmc_payments WHERE invoice_no=?', ('INV001',))
    assert rows[0]['payment_status'] == 'Full Paid'
    assert rows[0]['pending_amount'] == 0


def test_renewal_due_flags(db):
    from services.cmc_service import upsert_charger, get_renewal_due
    import datetime
    soon = (datetime.date.today() + datetime.timedelta(days=20)).isoformat()
    upsert_charger({'ocpp_id': 'CHG001', 'cmc_end_date': soon, 'cmc_status': 'Active'}, actor='admin')
    due = get_renewal_due(days=30)
    assert any(r['ocpp_id'] == 'CHG001' for r in due)
