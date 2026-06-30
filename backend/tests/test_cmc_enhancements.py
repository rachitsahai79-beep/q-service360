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
    dbmod.migrate_db()
    return dbmod


def test_migrate_db_adds_ticket_type(db):
    """ticket_type column must exist after migration."""
    cols = db.query("PRAGMA table_info(tickets)")
    names = {c['name'] for c in cols}
    assert 'ticket_type' in names


def test_migrate_db_idempotent(db):
    """Calling migrate_db() twice must not raise."""
    db.migrate_db()  # second call — must be silent


def test_excluded_charger_not_in_active_cmc(db):
    from services.cmc_service import upsert_charger, get_dashboard
    upsert_charger({'ocpp_id': 'EXC001', 'cmc_status': 'Excluded'}, actor='test')
    upsert_charger({'ocpp_id': 'ACT001', 'cmc_status': 'Active'}, actor='test')
    dash = get_dashboard()
    assert dash['active_cmc'] == 1
    assert dash['not_active_cmc'] == 0  # Excluded must not count as Not Active


def test_excluded_not_in_renewal_due(db):
    import datetime
    from services.cmc_service import upsert_charger, get_renewal_due
    soon = (datetime.date.today() + datetime.timedelta(days=10)).isoformat()
    upsert_charger({'ocpp_id': 'EXC002', 'cmc_status': 'Excluded', 'cmc_end_date': soon}, actor='test')
    due = get_renewal_due(30)
    assert not any(r['ocpp_id'] == 'EXC002' for r in due)


def test_csv_template_has_required_columns(db):
    from services.cmc_service import get_csv_template_row
    row = get_csv_template_row()
    for col in ['ocpp_id', 'customer_name', 'invoice_no', 'invoice_amount', 'cmc_status']:
        assert col in row


def test_auto_ticket_creates_for_renewal(db):
    import datetime
    from services.cmc_service import upsert_charger, check_auto_tickets
    soon = (datetime.date.today() + datetime.timedelta(days=15)).isoformat()
    upsert_charger({'ocpp_id': 'REN001', 'cmc_status': 'Active',
                    'cmc_end_date': soon, 'customer_name': 'Test Co'}, actor='test')
    result = check_auto_tickets()
    assert result['created'] >= 1
    tickets = db.query("SELECT * FROM tickets WHERE ocpp_id='REN001' AND status='Open'")
    assert len(tickets) == 1
    assert tickets[0]['ticket_type'] == 'CMC_RENEWAL_DUE'


def test_auto_ticket_no_duplicate(db):
    import datetime
    from services.cmc_service import upsert_charger, check_auto_tickets
    soon = (datetime.date.today() + datetime.timedelta(days=15)).isoformat()
    upsert_charger({'ocpp_id': 'REN002', 'cmc_status': 'Active',
                    'cmc_end_date': soon, 'customer_name': 'Test Co'}, actor='test')
    check_auto_tickets()
    result2 = check_auto_tickets()  # second run
    tickets = db.query("SELECT * FROM tickets WHERE ocpp_id='REN002' AND status='Open'")
    assert len(tickets) == 1  # still only one ticket
    assert result2['skipped'] >= 1


def test_auto_ticket_creates_for_overdue_payment(db):
    from services.cmc_service import upsert_charger, upsert_payment, check_auto_tickets
    upsert_charger({'ocpp_id': 'PAY001', 'cmc_status': 'Active',
                    'customer_name': 'Pay Co'}, actor='test')
    upsert_payment({'invoice_no': 'INV-PAY001', 'ocpp_id': 'PAY001',
                    'invoice_amount': 1000, 'received_amount': 0,
                    'due_date': '2020-01-01'}, actor='test')  # overdue
    result = check_auto_tickets()
    assert result['created'] >= 1
    tickets = db.query("SELECT * FROM tickets WHERE ocpp_id='PAY001' AND ticket_type='CMC_PAYMENT_PENDING'")
    assert len(tickets) == 1


def test_excluded_skipped_in_auto_tickets(db):
    import datetime
    from services.cmc_service import upsert_charger, check_auto_tickets
    soon = (datetime.date.today() + datetime.timedelta(days=5)).isoformat()
    upsert_charger({'ocpp_id': 'EXC003', 'cmc_status': 'Excluded',
                    'cmc_end_date': soon}, actor='test')
    check_auto_tickets()
    tickets = db.query("SELECT * FROM tickets WHERE ocpp_id='EXC003'")
    assert len(tickets) == 0
