# Q-Service360 Enhanced Features Design
**Date:** 2026-06-08  
**Scope:** Integrated feature set: Contacts, Charger Exclusion, CMC Payments, Ticket Management, Admin Config  
**Status:** Design Approved

---

## Executive Summary

This design integrates 8 enhancements + admin configuration into Q-Service360:
1. **Contacts Module** — New contact management system with data completeness tracking
2. **Charger Exclusion** — Mark chargers as excluded from CMC workflows
3. **CMC Payments Enhancement** — Full edit modal (invoice#, CMC dates)
4. **Payment Summary Cards** — Status breakdown + Need Followup alerts
5. **Manual Ticket Creation** — Users can raise tickets via search interface
6. **Ticket Edit Modal** — Full editing of all ticket fields
7. **Admin Configuration** — Centralized settings for system thresholds
8. **Data Import** — Auto-sync missing contacts from charger master

---

## 1. Database Schema Changes

### 1.1 Charger Master Enhancement
Add exclusion tracking to `charger_master` table:

```sql
ALTER TABLE charger_master ADD COLUMN excluded_from_cmc INTEGER DEFAULT 0;
ALTER TABLE charger_master ADD COLUMN excluded_reason TEXT;
ALTER TABLE charger_master ADD COLUMN excluded_date TEXT;
```

**Fields:**
- `excluded_from_cmc` — Flag (0=active, 1=excluded)
- `excluded_reason` — Reason for exclusion (optional)
- `excluded_date` — When excluded (ISO date)

### 1.2 New Customers Table
Create dedicated contacts table:

```sql
CREATE TABLE IF NOT EXISTS customers (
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
);

CREATE INDEX idx_customers_name ON customers(customer_name);
CREATE INDEX idx_customers_mobile ON customers(mobile_no);
CREATE INDEX idx_customers_email ON customers(email);
```

**Rationale:** Separates customer contact info from charger lifecycle data. Links via `charger_master.customer_name`.

### 1.3 CMC Payments Enhancement
Add editable fields to `cmc_payments`:

```sql
ALTER TABLE cmc_payments ADD COLUMN customer_invoice_no TEXT;
ALTER TABLE cmc_payments ADD COLUMN cmc_start_date TEXT;
ALTER TABLE cmc_payments ADD COLUMN cmc_end_date TEXT;
```

**Fields:**
- `customer_invoice_no` — Invoice number issued by customer
- `cmc_start_date` — Contract start date (editable in modal)
- `cmc_end_date` — Contract end date (editable based on payment)

### 1.4 Admin Configuration Table
Centralized settings:

```sql
CREATE TABLE IF NOT EXISTS admin_config (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    config_key TEXT UNIQUE NOT NULL,
    config_value TEXT,
    config_type TEXT,
    description TEXT,
    updated_by TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO admin_config(config_key, config_value, config_type, description) VALUES
    ('followup_days_threshold', '30', 'int', 'Days before expiry to trigger Need Followup'),
    ('excluded_charger_visible', '0', 'boolean', 'Show excluded chargers in CMC lists'),
    ('auto_ticket_enabled', '1', 'boolean', 'Enable automatic ticket creation');
```

### 1.5 Ticket Schema Update
Add field for manual ticket editing:

```sql
ALTER TABLE tickets ADD COLUMN resolution_notes TEXT;
ALTER TABLE tickets ADD COLUMN ticket_type TEXT DEFAULT 'Automated';
```

**Rationale:** `ticket_type` distinguishes manual tickets from auto-triggered ones.

---

## 2. Backend API Routes

### 2.1 Contacts API (`/api/contacts`)

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/contacts` | List all customers (paginated) |
| GET | `/api/contacts/search?q=` | Search by name/phone/email |
| GET | `/api/contacts/missing-data` | Count customers in charger_master without contact record |
| POST | `/api/contacts` | Create new customer |
| GET | `/api/contacts/<id>` | Get customer detail |
| PUT | `/api/contacts/<id>` | Update customer |
| DELETE | `/api/contacts/<id>` | Delete customer |
| POST | `/api/contacts/import-from-chargers` | Auto-create missing contact stubs |

**Response (GET /contacts/missing-data):**
```json
{
  "total_chargers": 1006,
  "with_contact_info": 420,
  "missing": 586,
  "missing_percent": 58.2
}
```

### 2.2 Charger Master Updates

| Method | Endpoint | Purpose |
|--------|----------|---------|
| PUT | `/api/cmc/chargers/<ocpp_id>/exclude` | Mark charger as excluded |
| GET | `/api/cmc/chargers?excluded=false` | List, optionally excluding marked chargers |

**Request (PUT exclude):**
```json
{
  "excluded": true,
  "reason": "Service contract ended"
}
```

### 2.3 CMC Payments Updates

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/cmc/payments` | List (excludes excluded_from_cmc=1 by default) |
| POST | `/api/cmc/payments/<id>/edit` | Update invoice#, dates, amounts |
| GET | `/api/cmc/dashboard/summary` | Payment status cards + need followup |

**Request (POST /payments/<id>/edit):**
```json
{
  "customer_invoice_no": "CUST-2026-001",
  "invoice_amount": 50000,
  "received_amount": 50000,
  "pending_amount": 0,
  "payment_status": "Full Paid",
  "cmc_start_date": "2026-01-01",
  "cmc_end_date": "2027-01-01",
  "payment_date": "2026-06-08",
  "remarks": "Payment received in full"
}
```

**Response (GET /dashboard/summary):**
```json
{
  "fully_paid": {
    "count": 125,
    "amount": 6250000
  },
  "overdue": {
    "count": 45,
    "amount": 2250000
  },
  "pending": {
    "count": 180,
    "amount": 8500000
  },
  "need_followup": {
    "count": 92,
    "amount": 4600000,
    "threshold_days": 30
  }
}
```

### 2.4 Tickets API Updates

| Method | Endpoint | Purpose |
|--------|----------|---------|
| POST | `/api/tickets` | Create manual ticket |
| PUT | `/api/tickets/<ticket_no>` | Update ticket (all fields) |
| GET | `/api/tickets/<ticket_no>/edit` | Get ticket for edit modal |

**Request (POST create ticket):**
```json
{
  "ocpp_id": "CHARGE-001",
  "customer_name": "Maruti Suzuki",
  "title": "Charger not responding",
  "description": "Charger CHARGE-001 offline since morning",
  "priority": "High",
  "assigned_to": "john@example.com",
  "ticket_type": "Manual"
}
```

**Request (PUT update ticket):**
```json
{
  "status": "In Progress",
  "priority": "Critical",
  "title": "Updated title",
  "description": "Updated description",
  "assigned_to": "jane@example.com",
  "resolution_notes": "Restarted charger, now online"
}
```

### 2.5 Admin Config API

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/admin/config` | List all config (Admin only) |
| GET | `/api/admin/config/<key>` | Get single config value |
| PUT | `/api/admin/config/<key>` | Update config value (Admin only) |

**Authorization:** All endpoints check `session.role == 'Admin'`, return 403 if not.

---

## 3. Frontend Pages & UI Components

### 3.1 Contacts Page (New)

**Location:** Sidebar nav (under Admin or Settings section)  
**Access:** Read for all users; Edit/Delete for Admins only  
**URL:** `/app#contacts-list`

**Components:**
1. **Data Completeness Card** (top):
   - "Total customers in system: X"
   - "With contact info: Y (Z%)"
   - "Missing: X - Y"
   - Action: "Import Missing from Charger Master" button

2. **Search & Filter:**
   - Search by customer name, phone, email
   - Filter by customer type (Individual/Business/OEM/Partner)
   - Filter by assigned SPOC

3. **Customer List Table:**
   - Columns: Customer Name, Contact Person, Mobile, Email, City, State, Type, Assigned SPOC
   - Row actions: Edit, Delete (Admins only)
   - Pagination (50 rows per page)

4. **Modals:**
   - **Add Customer Modal:** Form with all customer fields
   - **Edit Customer Modal:** Same as Add
   - **Delete Confirmation:** "Remove customer contact?"

### 3.2 Charger Master Page (Enhanced)

**Changes:**
1. **New Column:** "Excluded from CMC" (checkbox in table)
2. **Exclusion Toggle Behavior:**
   - Click checkbox → modal appears
   - If excluding: Reason dropdown + optional notes textarea
   - If including: Confirm reactivation
   - Save → updates charger_master.excluded_from_cmc, sets excluded_date
3. **Filter:** Add filter dropdown "Show: All / Active / Excluded"

**Fields in Exclusion Modal:**
- Reason (dropdown): Service Ended, Contract Terminated, Inactive Location, Other
- Notes (textarea): Free text
- Date (auto-filled with today)

### 3.3 CMC Payments Page (Enhanced)

**Changes:**
1. **Summary Cards Section** (above existing table):
   - 4 cards in a grid:
     - **Fully Paid:** Count (green) | Amount (green)
     - **Overdue:** Count (red) | Amount (red)
     - **Pending:** Count (amber) | Amount (amber)
     - **Need Followup:** Count (blue) | Amount (blue) | "Next 30 days" note
   - Each card is clickable → filters table to show only that status
   - Need Followup card shows tooltip: "Warranty or CMC expiring within [X] days. Configure in Settings."

2. **Table Changes:**
   - Exclude rows where `charger.excluded_from_cmc = 1` (by default)
   - Add row action: **Edit** button
   - Click Edit → Payment Edit Modal

3. **Payment Edit Modal:**
   - **Payment Details Section:**
     - Invoice No (readonly)
     - Customer Invoice No (editable)
     - Invoice Amount (editable)
     - Received Amount (editable)
     - Pending Amount (auto-calculated: Invoice - Received, readonly)
     - Payment Date (editable)
   - **CMC Contract Section:**
     - CMC Start Date (editable, date picker)
     - CMC End Date (editable, date picker)
     - **Auto-update Hint:** "Based on payment received, suggest: [auto-calculated end date]"
   - **Status Section:**
     - Payment Status (dropdown: Pending, Partial, Full Paid, Overdue)
     - Payment Mode (dropdown: Bank Transfer, Check, Online, etc.)
     - Payment Reference (text)
   - **Notes:**
     - Remarks (textarea)
   - **Buttons:** Save, Cancel
   - **Post-save:** Toast "Payment updated" + refresh table

### 3.4 Ticket Dashboard (Enhanced)

**Changes:**
1. **"Raise Ticket" Button** (in page header):
   - Click → Raise Ticket Modal opens

2. **Raise Ticket Modal:**
   - **Charger Selection:**
     - Search field: "Search by OCPP ID"
     - Autocomplete dropdown (live search as user types)
     - Optional (user can skip if general ticket)
   - **Ticket Details:**
     - Title (required, text)
     - Description (required, textarea)
     - Priority (dropdown: Low, Medium, High, Critical)
     - Ticket Type (dropdown: Maintenance, Billing, Technical, General, Support)
     - Assigned To (dropdown: list of active users)
   - **Buttons:** Create, Cancel
   - Auto-set: created_by = current user, created_at = now(), status = "Open"

3. **Ticket List Table Changes:**
   - Add **Edit** button to each row
   - Click Edit → Ticket Edit Modal

4. **Ticket Edit Modal:**
   - **Ticket Header:** Ticket No, Created By, Created Date (readonly)
   - **Status Section:**
     - Status (dropdown: Open, In Progress, Resolved, Closed)
   - **Details Section:**
     - Title (editable)
     - Description (editable, textarea)
     - Priority (dropdown)
     - Ticket Type (readonly)
   - **Assignment Section:**
     - Assigned To (dropdown)
   - **Resolution Section:**
     - Resolution Notes (textarea, appears only if status = Resolved/Closed)
     - Days Open (calculated: today - created_at, readonly)
   - **Buttons:** Save, Cancel
   - **Post-save:** Toast "Ticket updated" + refresh table

### 3.5 Configuration Page (New, Admin Only)

**Location:** Sidebar nav (under Admin)  
**Access:** Admin role only (403 if not Admin)  
**URL:** `/app#admin-config`

**Sections:**

1. **CMC Settings:**
   - "Need Followup Threshold (days)"
     - Input field (number)
     - Description: "Show chargers with warranty/CMC expiring within N days"
     - Default: 30
   - "Show Excluded Chargers"
     - Toggle switch
     - Description: "Include excluded chargers in CMC lists"

2. **Ticket Settings:**
   - "Auto-Ticket Generation"
     - Toggle switch
     - Description: "Automatically create tickets for critical events"

3. **General:**
   - Edit form with Save button (bottom)
   - Toast on save: "Configuration updated"

---

## 4. Business Logic & Workflows

### 4.1 Charger Exclusion Workflow

**When charger is excluded (excluded_from_cmc = 1):**
- Does NOT appear in: CMC Chargers list, CMC Payments list, KPI counts (unless configured)
- Still appears in: Dashboard map, Ticket lists, Contact records
- Logged in audit trail with reason and date
- Can be re-activated anytime

**Impact on CMC Payments:**
```python
# Backend filtering
SELECT * FROM cmc_payments
WHERE ocpp_id NOT IN (
    SELECT ocpp_id FROM charger_master 
    WHERE excluded_from_cmc = 1
)
ORDER BY created_at DESC
```

### 4.2 Payment Status Card Logic

**Fully Paid:** `payment_status = 'Full Paid'` AND `pending_amount = 0`

**Overdue:** `payment_status = 'Overdue'` AND `due_date < TODAY()`

**Pending:** `payment_status IN ('Pending', 'Partial')` AND `pending_amount > 0`

**Need Followup:**
```python
# Chargers where warranty OR CMC expires within N days
SELECT COUNT(*), SUM(pending_amount) FROM chargers
WHERE (warranty_valid_till IS NOT NULL AND warranty_valid_till <= DATE('now', '+' || config('followup_days_threshold') || ' days'))
   OR (cmc_end_date IS NOT NULL AND cmc_end_date <= DATE('now', '+' || config('followup_days_threshold') || ' days'))
```

### 4.3 Contact Data Completeness

**Calculation:**
- Total chargers: `COUNT(*) FROM charger_master`
- With contact info: `COUNT(DISTINCT c.customer_name) FROM customers c INNER JOIN charger_master cm ON c.customer_name = cm.customer_name`
- Missing: Total - With contact info
- Percentage: (With contact info / Total) * 100

**Import Missing Button:**
- Finds all unique customer_names in charger_master not in customers table
- Creates stub record in customers table with customer_name only
- Other fields left blank for manual entry
- Toast: "Imported X missing customers"

### 4.4 Manual Ticket Creation

**Workflow:**
1. User clicks "Raise Ticket"
2. Fills charger (optional via search), title, description, priority, assigned_to
3. Clicks Create
4. Backend:
   - Generates ticket_no (sequence or UUID)
   - Sets ticket_type = 'Manual'
   - Sets created_by = current user
   - Sets created_at = now()
   - Sets status = 'Open'
   - Inserts into tickets table
5. Frontend: Refreshes ticket list, toast "Ticket created: #XYZ"

---

## 5. Implementation Order

**Phase 1 — Database & Infrastructure**
- Add columns to charger_master, cmc_payments, tickets
- Create customers, admin_config tables
- Create indices on customers table

**Phase 2 — Backend Routes**
- Contacts CRUD API
- Charger exclusion API
- CMC Payments edit API + dashboard summary
- Admin Config API

**Phase 3 — Frontend: Contacts & Configuration**
- Contacts page (list, search, add, edit, delete, import)
- Admin Configuration page

**Phase 4 — Frontend: CMC Enhancements**
- Charger Master exclusion UI
- CMC Payments summary cards + edit modal

**Phase 5 — Frontend: Tickets**
- Raise Ticket modal + manual creation
- Ticket Edit modal

**Phase 6 — Integration & Testing**
- All 31 existing tests pass
- New feature tests (contacts, config, payments, tickets)
- Manual testing of workflows

---

## 6. Success Criteria

✅ Contacts module: Create, read, update, delete, search  
✅ Data completeness: Shows % of chargers with contact info  
✅ Charger exclusion: Toggle + filtering in CMC lists  
✅ CMC Payments: Edit modal for invoice#, dates, amounts  
✅ Payment cards: Fully Paid, Overdue, Pending, Need Followup  
✅ Manual tickets: Users can create and edit tickets  
✅ Admin Config: Edit thresholds (30-day default)  
✅ All 31 existing tests pass  
✅ New tests for all 8 features  
✅ No data loss during migration  

---

## 7. Technical Notes

- **Charger-Customer Link:** Uses `charger_master.customer_name = customers.customer_name` (case-insensitive match recommended)
- **Pagination:** Contacts list uses 50-per-page, payments uses 200-per-page (existing)
- **Exclusion Behavior:** Admin config can toggle visibility; default is hide excluded
- **Ticket Numbers:** Use existing format (if auto-generated) or UUID
- **Dates:** All ISO 8601 (YYYY-MM-DD) format
- **Audit Trail:** Log all config changes with user and timestamp

---

**Design Status:** ✅ APPROVED  
**Next Step:** Implementation Planning
