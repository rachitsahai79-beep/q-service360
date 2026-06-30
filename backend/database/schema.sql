PRAGMA foreign_keys = ON;

-- ── USERS & ROLES ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'Viewer',
    department TEXT,
    mobile TEXT,
    designation TEXT,
    reporting_manager TEXT,
    status TEXT NOT NULL DEFAULT 'Active',
    last_login TEXT,
    password_reset_required INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role_name TEXT UNIQUE NOT NULL,
    description TEXT,
    is_protected INTEGER DEFAULT 0,
    status TEXT DEFAULT 'Active',
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS role_permissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role_name TEXT NOT NULL,
    module TEXT NOT NULL,
    can_view INTEGER DEFAULT 0,
    can_create INTEGER DEFAULT 0,
    can_edit INTEGER DEFAULT 0,
    can_delete INTEGER DEFAULT 0,
    can_approve INTEGER DEFAULT 0,
    can_export INTEGER DEFAULT 0,
    UNIQUE(role_name, module)
);

-- ── AUDIT ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor TEXT,
    action TEXT,
    entity TEXT,
    record_id TEXT,
    old_value TEXT,
    new_value TEXT,
    ip_address TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- ── SETTINGS ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
);

-- ── CHARGER MASTER ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS charger_master (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ocpp_id TEXT UNIQUE NOT NULL,
    charger_serial_no TEXT,
    customer_name TEXT,
    cpo_oem TEXT,
    end_customer TEXT,
    address TEXT,
    city TEXT,
    state TEXT,
    zone TEXT,
    pin_code TEXT,
    latitude REAL,
    longitude REAL,
    capacity_kw TEXT,
    charger_type TEXT,
    access_type TEXT,
    city_type TEXT,
    commissioning_date TEXT,
    warranty_valid_till TEXT,
    warranty_status TEXT DEFAULT 'Active',
    cmc_status TEXT DEFAULT 'Not Active',
    cmc_start_date TEXT,
    cmc_end_date TEXT,
    sales_price REAL,
    cmc_cost REAL,
    noc_activated TEXT DEFAULT 'No',
    spoc_name TEXT,
    last_pm_date TEXT,
    next_pm_date TEXT,
    remarks TEXT,
    excluded_from_cmc INTEGER DEFAULT 0,
    excluded_reason TEXT,
    excluded_date TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- ── CMC CONTRACTS ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cmc_contracts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ocpp_id TEXT NOT NULL,
    contract_no TEXT UNIQUE,
    customer_name TEXT,
    start_date TEXT,
    end_date TEXT,
    contract_value REAL,
    cmc_cost REAL,
    status TEXT DEFAULT 'Active',
    renewal_due INTEGER DEFAULT 0,
    exclusions TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (ocpp_id) REFERENCES charger_master(ocpp_id)
);

-- ── CMC PAYMENTS ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cmc_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ocpp_id TEXT,
    invoice_no TEXT UNIQUE NOT NULL,
    customer_invoice_no TEXT,
    cmc_id INTEGER,
    invoice_date TEXT,
    due_date TEXT,
    invoice_amount REAL DEFAULT 0,
    received_amount REAL DEFAULT 0,
    pending_amount REAL DEFAULT 0,
    cmc_start_date TEXT,
    cmc_end_date TEXT,
    payment_mode TEXT,
    payment_reference TEXT,
    payment_date TEXT,
    payment_status TEXT DEFAULT 'Pending',
    remarks TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- ── CMC UPLOAD LOGS ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cmc_upload_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_name TEXT,
    uploaded_by TEXT,
    total_rows INTEGER DEFAULT 0,
    success_rows INTEGER DEFAULT 0,
    failed_rows INTEGER DEFAULT 0,
    error_details TEXT,
    uploaded_at TEXT DEFAULT (datetime('now'))
);

-- ── TICKETS ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_no TEXT UNIQUE NOT NULL,
    ocpp_id TEXT,
    customer_name TEXT,
    title TEXT,
    description TEXT,
    priority TEXT DEFAULT 'Medium',
    status TEXT DEFAULT 'Open',
    assigned_to TEXT,
    created_by TEXT,
    resolved_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- ── PROJECTS ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id TEXT UNIQUE NOT NULL,
    project_name TEXT NOT NULL,
    group_dept TEXT,
    owner TEXT,
    tier TEXT DEFAULT 'Tier 2',
    status TEXT DEFAULT 'Not Started',
    progress_percent REAL DEFAULT 0,
    project_start_date TEXT,
    project_target_end_date TEXT,
    actual_end_date TEXT,
    business_objective TEXT,
    benefit_type TEXT,
    risk_notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS project_milestones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    milestone_id TEXT UNIQUE NOT NULL,
    project_id TEXT NOT NULL,
    milestone_name TEXT NOT NULL,
    owner TEXT,
    start_date TEXT,
    target_end_date TEXT,
    revised_end_date TEXT,
    actual_end_date TEXT,
    status TEXT DEFAULT 'Not Started',
    delay_days INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (project_id) REFERENCES projects(project_id)
);

-- ── WORKWEAVE ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS workweave_projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_key TEXT UNIQUE NOT NULL,
    project_name TEXT,
    owner TEXT,
    status TEXT DEFAULT 'Active',
    start_date TEXT,
    target_date TEXT,
    description TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workweave_epics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    epic_key TEXT UNIQUE NOT NULL,
    project_key TEXT NOT NULL,
    epic_name TEXT,
    status TEXT DEFAULT 'To Do',
    owner TEXT,
    priority TEXT DEFAULT 'Medium',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workweave_stories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    story_key TEXT UNIQUE NOT NULL,
    project_key TEXT NOT NULL,
    epic_key TEXT,
    milestone_id TEXT,
    story_title TEXT NOT NULL,
    description TEXT,
    assignee TEXT,
    priority TEXT DEFAULT 'Medium',
    status TEXT DEFAULT 'To Do',
    story_points REAL DEFAULT 3,
    start_date TEXT,
    due_date TEXT,
    revised_due_date TEXT,
    actual_end_date TEXT,
    delay_days INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workweave_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_key TEXT UNIQUE NOT NULL,
    story_key TEXT NOT NULL,
    task_title TEXT NOT NULL,
    task_type TEXT DEFAULT 'Task',
    assignee TEXT,
    role_required TEXT,
    priority TEXT DEFAULT 'Medium',
    status TEXT DEFAULT 'To Do',
    progress_percent REAL DEFAULT 0,
    sprint_name TEXT,
    planned_start TEXT,
    due_date TEXT,
    revised_due_date TEXT,
    actual_end_date TEXT,
    revision_notes TEXT,
    delay_days INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workweave_sprints (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sprint_name TEXT UNIQUE NOT NULL,
    project_key TEXT,
    start_date TEXT,
    end_date TEXT,
    objective TEXT,
    capacity_points REAL DEFAULT 0,
    status TEXT DEFAULT 'Planning',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workweave_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    object_type TEXT NOT NULL,
    object_key TEXT NOT NULL,
    comment_text TEXT NOT NULL,
    old_status TEXT,
    new_status TEXT,
    created_by TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- ── EMAIL ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS email_settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    smtp_server TEXT DEFAULT 'smtp.gmail.com',
    smtp_port INTEGER DEFAULT 587,
    sender_email TEXT,
    sender_name TEXT DEFAULT 'Q-Service360',
    app_password TEXT,
    reply_to TEXT,
    use_tls INTEGER DEFAULT 1,
    enabled INTEGER DEFAULT 0,
    max_per_hour INTEGER DEFAULT 100,
    max_per_minute INTEGER DEFAULT 20,
    max_retry_attempts INTEGER DEFAULT 3,
    digest_enabled INTEGER DEFAULT 0,
    digest_frequency TEXT DEFAULT 'Daily',
    digest_time TEXT DEFAULT '09:00',
    digest_timezone TEXT DEFAULT 'Asia/Kolkata',
    digest_recipients TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS email_event_settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_key TEXT UNIQUE NOT NULL,
    event_label TEXT,
    module TEXT,
    enabled INTEGER DEFAULT 1,
    template_name TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS email_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    recipient TEXT,
    subject TEXT,
    body TEXT,
    status TEXT DEFAULT 'Pending',
    retry_count INTEGER DEFAULT 0,
    error_message TEXT,
    sent_at TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- ── GIS / SPOC ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS service_spocs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    spoc_name TEXT NOT NULL,
    region TEXT,
    state TEXT,
    city TEXT,
    latitude REAL,
    longitude REAL,
    contact_no TEXT,
    email TEXT,
    active_status TEXT DEFAULT 'Active'
);

-- ── SEED DATA ──────────────────────────────────────────────────────────────
INSERT OR IGNORE INTO roles(role_name, description, is_protected) VALUES
    ('Admin', 'Full system access', 1),
    ('CMC Manager', 'CMC module full access', 0),
    ('PMO Admin', 'Project portfolio full access', 0),
    ('WorkWeave User', 'WorkWeave execution access', 0),
    ('Viewer', 'Read-only dashboards', 0);

INSERT OR IGNORE INTO email_event_settings(event_key, event_label, module) VALUES
    ('ticket_created','Ticket Created','Tickets'),
    ('ticket_assigned','Ticket Assigned','Tickets'),
    ('status_changed','Status Changed','Tickets'),
    ('new_comment','New Comment','Tickets'),
    ('ticket_escalated','Ticket Escalated','Tickets'),
    ('ticket_resolved','Ticket Resolved','Tickets'),
    ('ticket_reopened','Ticket Reopened','Tickets'),
    ('alert_triggered','Alert Triggered','Monitoring'),
    ('renewal_due','CMC Renewal Due','CMC'),
    ('payment_overdue','Payment Overdue','CMC'),
    ('full_payment','Full Payment Received','CMC'),
    ('milestone_delayed','Milestone Delayed','Projects'),
    ('task_assigned','Task Assigned','WorkWeave'),
    ('sprint_closed','Sprint Closed','WorkWeave');
