import sqlite3
import json
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from config import DB_PATH

SCHEMA = Path(__file__).parent / 'schema.sql'


def get_db():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    con.execute('PRAGMA foreign_keys = ON')
    # WAL improves read/write concurrency and avoids many rollback-journal locks.
    # Wrapped because WAL is unsupported on some network filesystems.
    try:
        con.execute('PRAGMA journal_mode = WAL')
        con.execute('PRAGMA busy_timeout = 5000')
    except sqlite3.OperationalError:
        pass
    return con


def init_db():
    with get_db() as con:
        con.executescript(SCHEMA.read_text())


# Errors that simply mean "the migration was already applied" — safe to skip.
_BENIGN_MIGRATION_ERRORS = ('duplicate column name', 'already exists')


def migrate_db():
    """Run additive migrations — safe to call on every startup.

    Only errors meaning "already applied" are ignored; any other failure is
    re-raised so genuinely broken migrations are not hidden.
    """
    migrations = [
        "ALTER TABLE tickets ADD COLUMN ticket_type TEXT",
        "CREATE INDEX IF NOT EXISTS idx_tickets_type_status ON tickets(ticket_type, status)",
        "ALTER TABLE charger_master ADD COLUMN excluded_from_cmc INTEGER DEFAULT 0",
        "ALTER TABLE charger_master ADD COLUMN excluded_reason TEXT",
        "ALTER TABLE charger_master ADD COLUMN excluded_date TEXT",
        "ALTER TABLE cmc_payments ADD COLUMN customer_invoice_no TEXT",
        "ALTER TABLE cmc_payments ADD COLUMN cmc_start_date TEXT",
        "ALTER TABLE cmc_payments ADD COLUMN cmc_end_date TEXT",
        """CREATE TABLE IF NOT EXISTS customers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_name TEXT UNIQUE NOT NULL,
            contact_person TEXT,
            designation TEXT,
            mobile_no TEXT,
            email TEXT,
            city TEXT,
            state TEXT,
            customer_type TEXT,
            assigned_spoc TEXT,
            preferred_contact_method TEXT,
            remarks TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now'))
        )""",
        "CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(customer_name)",
        "CREATE INDEX IF NOT EXISTS idx_customers_mobile ON customers(mobile_no)",
        "CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email)",
        """CREATE TABLE IF NOT EXISTS admin_config (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            config_key TEXT UNIQUE NOT NULL,
            config_value TEXT,
            config_type TEXT,
            description TEXT,
            updated_by TEXT,
            updated_at TEXT DEFAULT (datetime('now'))
        )""",
        "INSERT OR IGNORE INTO admin_config(config_key, config_value, config_type, description) VALUES ('followup_days_threshold', '30', 'int', 'Days before expiry to trigger Need Followup')",
        "INSERT OR IGNORE INTO admin_config(config_key, config_value, config_type, description) VALUES ('excluded_charger_visible', '0', 'boolean', 'Show excluded chargers in CMC lists')",
        "INSERT OR IGNORE INTO admin_config(config_key, config_value, config_type, description) VALUES ('auto_ticket_enabled', '1', 'boolean', 'Enable automatic ticket creation')",
        "ALTER TABLE tickets ADD COLUMN resolution_notes TEXT",
        "ALTER TABLE tickets ADD COLUMN ticket_type TEXT DEFAULT 'Automated'",
        # Helpful indexes for common lookups / list ordering.
        "CREATE INDEX IF NOT EXISTS idx_chargers_customer ON charger_master(customer_name)",
        "CREATE INDEX IF NOT EXISTS idx_payments_status ON cmc_payments(payment_status)",
        "ALTER TABLE tickets ADD COLUMN task_type TEXT",
        "ALTER TABLE tickets ADD COLUMN assign_to_role TEXT",
        "ALTER TABLE tickets ADD COLUMN archived INTEGER DEFAULT 0",
        "ALTER TABLE tickets ADD COLUMN archived_at TEXT",
        "ALTER TABLE tickets ADD COLUMN archived_by TEXT",
        """CREATE TABLE IF NOT EXISTS ticket_followups (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket_no TEXT NOT NULL,
            followup_no INTEGER NOT NULL,
            remarks TEXT,
            created_by TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        )""",
        "CREATE INDEX IF NOT EXISTS idx_followups_ticket ON ticket_followups(ticket_no)",
        "ALTER TABLE roles ADD COLUMN updated_at TEXT",
        # ── Q2C (Quotation-to-Cash) Phase 1 ──────────────────────────────
        """CREATE TABLE IF NOT EXISTS quotations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            quote_no TEXT UNIQUE NOT NULL,
            ticket_no TEXT,
            customer_name TEXT,
            contact_email TEXT,
            scope TEXT,
            pricing_model TEXT,
            amount REAL DEFAULT 0,
            currency TEXT DEFAULT 'INR',
            timeline TEXT,
            payment_terms TEXT,
            validity_until TEXT,
            version INTEGER DEFAULT 1,
            status TEXT DEFAULT 'Draft',
            created_by TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now'))
        )""",
        "CREATE INDEX IF NOT EXISTS idx_quotations_status ON quotations(status)",
        """CREATE TABLE IF NOT EXISTS quotation_versions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            quote_no TEXT NOT NULL,
            version INTEGER NOT NULL,
            snapshot TEXT,
            note TEXT,
            changed_by TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        )""",
        """CREATE TABLE IF NOT EXISTS purchase_orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            po_number TEXT NOT NULL,
            quote_no TEXT,
            customer_name TEXT,
            amount REAL DEFAULT 0,
            scope_ref TEXT,
            payment_terms TEXT,
            status TEXT DEFAULT 'Received',
            file_path TEXT,
            validated_by TEXT,
            created_by TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now'))
        )""",
        "CREATE INDEX IF NOT EXISTS idx_po_status ON purchase_orders(status)",
        """CREATE TABLE IF NOT EXISTS order_acceptance (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            oa_no TEXT UNIQUE NOT NULL,
            po_number TEXT,
            quote_no TEXT,
            project_id TEXT,
            customer_name TEXT,
            billing_schedule TEXT,
            milestones TEXT,
            created_by TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        )""",
        """CREATE TABLE IF NOT EXISTS proforma_invoices (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            pi_no TEXT UNIQUE NOT NULL,
            po_number TEXT,
            oa_no TEXT,
            customer_name TEXT,
            amount REAL DEFAULT 0,
            gst_percent REAL DEFAULT 18,
            gst_amount REAL DEFAULT 0,
            total_amount REAL DEFAULT 0,
            status TEXT DEFAULT 'Generated',
            sent_at TEXT,
            created_by TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        )""",
        """CREATE TABLE IF NOT EXISTS q2c_invoices (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            invoice_no TEXT UNIQUE NOT NULL,
            po_number TEXT,
            oa_no TEXT,
            customer_name TEXT,
            milestone_label TEXT,
            amount REAL DEFAULT 0,
            gst_percent REAL DEFAULT 18,
            gst_amount REAL DEFAULT 0,
            total_amount REAL DEFAULT 0,
            received_amount REAL DEFAULT 0,
            due_date TEXT,
            status TEXT DEFAULT 'Raised',
            sent_at TEXT,
            created_by TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now'))
        )""",
        "CREATE INDEX IF NOT EXISTS idx_q2cinv_status ON q2c_invoices(status)",
        """CREATE TABLE IF NOT EXISTS q2c_payments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            invoice_no TEXT NOT NULL,
            amount REAL DEFAULT 0,
            payment_mode TEXT,
            reference TEXT,
            received_at TEXT,
            remarks TEXT,
            created_by TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        )""",
        """CREATE TABLE IF NOT EXISTS q2c_documents (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            entity_type TEXT,
            entity_ref TEXT,
            file_name TEXT,
            file_path TEXT,
            uploaded_by TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        )""",
        "ALTER TABLE quotations ADD COLUMN site TEXT",
        "ALTER TABLE quotations ADD COLUMN enquiry_type TEXT",
        "ALTER TABLE quotations ADD COLUMN freight_terms TEXT",
        "ALTER TABLE quotations ADD COLUMN submitted_to TEXT",
        "ALTER TABLE quotations ADD COLUMN signatory TEXT",
        "ALTER TABLE quotations ADD COLUMN signatory_phone TEXT",
        "ALTER TABLE quotations ADD COLUMN signatory_email TEXT",
        """CREATE TABLE IF NOT EXISTS quotation_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            quote_no TEXT NOT NULL,
            sr_no INTEGER,
            description TEXT,
            qty REAL DEFAULT 1,
            unit_price REAL DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now'))
        )""",
        "CREATE INDEX IF NOT EXISTS idx_quote_items ON quotation_items(quote_no)",
        "INSERT OR IGNORE INTO admin_config(config_key,config_value,config_type,description) VALUES('charger_sync_url','','text','External charger API URL (pull source)')",
        "INSERT OR IGNORE INTO admin_config(config_key,config_value,config_type,description) VALUES('charger_sync_token','','text','Bearer token for the external charger API')",
        "INSERT OR IGNORE INTO admin_config(config_key,config_value,config_type,description) VALUES('charger_sync_webhook_secret','','text','Shared secret for inbound charger webhook (X-Webhook-Secret header)')",
        "CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at)",
    ]
    with get_db() as con:
        for sql in migrations:
            try:
                con.execute(sql)
                con.commit()
            except sqlite3.OperationalError as e:
                msg = str(e).lower()
                if any(b in msg for b in _BENIGN_MIGRATION_ERRORS):
                    continue  # already applied — safe to ignore
                raise


def query(sql, params=()):
    with get_db() as con:
        cur = con.execute(sql, params)
        return [dict(r) for r in cur.fetchall()]


def execute(sql, params=()):
    with get_db() as con:
        cur = con.execute(sql, params)
        con.commit()
        return cur.lastrowid


def now():
    from datetime import datetime
    return datetime.now().strftime('%Y-%m-%d %H:%M:%S')


def audit(actor, action, entity, record_id=None, old_value=None, new_value=None, ip_address=None):
    """Write an audit-trail entry. Best-effort: never raises into the caller."""
    def _norm(v):
        if v is None or isinstance(v, str):
            return v
        try:
            return json.dumps(v, default=str)
        except Exception:
            return str(v)
    try:
        execute(
            '''INSERT INTO audit_logs(actor, action, entity, record_id, old_value, new_value, ip_address, created_at)
               VALUES (?,?,?,?,?,?,?,?)''',
            (actor, action, entity,
             str(record_id) if record_id is not None else None,
             _norm(old_value), _norm(new_value), ip_address, now())
        )
    except Exception:
        pass
