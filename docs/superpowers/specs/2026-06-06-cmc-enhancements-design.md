# CMC Module Enhancements — Design Specification
**Date:** 2026-06-06  
**Status:** Approved  
**Scope:** Incremental enhancements to the existing CMC/CMS module (Phase 2 baseline)

---

## 1. Quick Fixes

### 1a. Remove Upload CSV from Dashboard
Remove the `↑ Upload CSV` button from `CMC.renderDashboard()` card header in `frontend/js/cmc.js`. The Upload section (`#cmc-upload`) remains the canonical entry point for CSV uploads.

### 1b. Dashboard Auto-Sync After Payment Update
Add `CMC._refreshKpis()` — a lightweight function that re-fetches `GET /api/cmc/dashboard` and updates the KPI cards in-place (if `#cmcKpi` is in the DOM). Called after:
- `savePayment()` succeeds
- `submitUpload()` completes
- `checkAutoTickets()` runs

### 1c. Download CSV Template
- New Flask route: `GET /api/cmc/csv-template` — returns a CSV file download with all supported column headers and one example row. No DB required.
- Frontend: add `↓ Download Template` button on the Upload page, linking to `/api/cmc/csv-template`.
- Template columns: `ocpp_id, charger_serial_no, customer_name, cpo_oem, end_customer, address, city, state, zone, pin_code, latitude, longitude, capacity_kw, charger_type, access_type, cmc_status, cmc_start_date, cmc_end_date, warranty_valid_till, warranty_status, noc_activated, invoice_no, invoice_date, due_date, invoice_amount, received_amount, payment_mode, payment_reference, payment_date, remarks`

---

## 2. CMC Exclusion Flag

### Behaviour
`cmc_status = 'Excluded'` is a first-class status. Excluded chargers are intentionally outside any CMC contract — they must not pollute dashboards, renewal lists, or auto-ticket logic.

### Changes

**Backend (`cmc_service.py`):**
- `get_dashboard()`: add `AND cmc_status != 'Excluded'` to `active_cmc`, `not_active_cmc`, and `renewal_due` queries. Pending ₹ already uses payment table so no change needed there.
- `get_renewal_due()`: add `AND cmc_status != 'Excluded'` filter.
- `check_auto_tickets()` (new, §4): skip chargers with `cmc_status = 'Excluded'`.

**Frontend (`cmc.js`):**
- `pill()` helper: add `'Excluded': 'slate'` mapping — grey pill distinct from red "Not Active".
- `rsBar()` helper: add `'Excluded': 'slate'` mapping.
- Add Charger modal (`showAddCharger()`): add `<option>Excluded</option>` to CMC Status select.

**GIS Map (Phase 5):** Excluded chargers get grey pin, excluded from CMC layer stats.

---

## 3. Inline Payment Update (Edit Payment)

### Behaviour
Users can update an existing payment (e.g. record a received amount, update payment mode) directly from the Payments page without re-entering all fields.

### Changes

**Frontend (`cmc.js`):**
- `showAddPayment(prefill = null)` — if `prefill` is provided, pre-populate all modal fields. Modal title changes to "Update Payment" when editing. The Save button calls the same `savePayment()` which POSTs to `/api/cmc/payments` (upsert by `invoice_no` already implemented).
- Payment table row: add an Edit button `<button class="btn btn-outline btn-sm" onclick="CMC.showAddPayment({...})">✎ Edit</button>` in a new Actions column.
- After save: call `CMC.loadPayments('')` AND `CMC._refreshKpis()`.

**No backend changes needed** — `POST /api/cmc/payments` already upserts by `invoice_no`.

---

## 4. Auto-Ticket Creation + Ticket Dashboard (Kanban)

### 4a. Auto-Ticket Logic

**New backend function `cmc_service.check_auto_tickets()`:**

Rules (both skip `cmc_status = 'Excluded'`):

| Rule | Trigger | Ticket Type | Priority |
|---|---|---|---|
| A | `cmc_status = 'Active'` AND `cmc_end_date ≤ today + 30 days` | `CMC_RENEWAL_DUE` | High |
| B | Payment exists with `payment_status IN ('Overdue', 'Partial')` | `CMC_PAYMENT_PENDING` | High |

Deduplication: before creating, check `SELECT 1 FROM tickets WHERE ocpp_id=? AND ticket_type=? AND status='Open'`. If already open, skip.

Ticket fields set on creation:
```
ticket_no:    TKT-YYYYMMDD-<4-digit-seq>
ocpp_id:      from charger record
customer_name: from charger record
title:        "CMC Renewal Due — {ocpp_id}" or "Payment Pending — {invoice_no}"
description:  auto-generated summary
ticket_type:  CMC_RENEWAL_DUE | CMC_PAYMENT_PENDING
priority:     High
status:       Open
created_by:   system
```

**New backend schema addition** — add `ticket_type TEXT` column to `tickets` table via migration in `init_db()` (uses `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` pattern via `CREATE TABLE IF NOT EXISTS` + `ALTER TABLE` with `try/except`).

**New API endpoint:** `POST /api/cmc/check-auto-tickets` — runs both rules, returns `{created: int, skipped: int}`.

**Triggers:**
- CMC Dashboard page load (called after dashboard data loads)
- After `savePayment()` succeeds
- After `submitUpload()` completes

### 4b. Ticket Dashboard (Kanban)

**New file:** `frontend/js/tickets.js`

Simple Kanban board with 4 columns: **Open · In Progress · Resolved · Closed**

Each card shows:
- Ticket No (bold)
- Title
- OCPP ID + Customer (subtitle)
- Priority badge (High = red, Medium = amber, Low = blue)
- Ticket type pill
- Created date
- Action buttons: **Ack** (Open → In Progress) and **Resolve** (→ Resolved)

Data source: `GET /api/tickets` (new endpoint — returns all tickets ordered by created_at DESC, filterable by status).

**New backend route:** `routes/tickets.py`
- `GET /api/tickets` — list with optional `?status=Open` filter
- `POST /api/tickets/<ticket_no>/status` — update status, requires `{status, comment}`

**App router:** `ticket-dashboard` page key already in `app.js` NAV, maps to `/js/tickets.js`.

---

## 5. File Changes Summary

| File | Change |
|---|---|
| `backend/services/cmc_service.py` | Add `check_auto_tickets()`, update `get_dashboard()` and `get_renewal_due()` to exclude Excluded, add `get_csv_template_headers()` |
| `backend/routes/cmc.py` | Add `GET /api/cmc/csv-template`, `POST /api/cmc/check-auto-tickets` |
| `backend/routes/tickets.py` | New file: `GET /api/tickets`, `POST /api/tickets/<no>/status` |
| `backend/app.py` | Register tickets blueprint |
| `backend/database/schema.sql` | Add `ticket_type TEXT` column to tickets (migration-safe) |
| `backend/database/db.py` | Add `migrate_db()` for additive ALTER TABLE migrations |
| `backend/tests/test_cmc_enhancements.py` | Tests for exclusion filter, auto-ticket deduplication, csv template headers |
| `frontend/js/cmc.js` | Remove upload btn from dashboard, add `_refreshKpis()`, edit payment prefill, Excluded pill/status, download template btn |
| `frontend/js/tickets.js` | New: Kanban board rendering `ticket-dashboard` page |

---

## 6. Acceptance Criteria

| ID | Criterion |
|---|---|
| CMC-ENH-01 | CMC Dashboard has no Upload CSV button |
| CMC-ENH-02 | After saving a payment, dashboard KPI cards update without page reload |
| CMC-ENH-03 | Download Template button downloads CSV with all column headers |
| CMC-ENH-04 | Charger with status=Excluded excluded from Active CMC count and renewal-due list |
| CMC-ENH-05 | Excluded pill is grey; Not Active pill is red |
| CMC-ENH-06 | Edit button on payment row pre-fills modal with existing data |
| CMC-ENH-07 | Saving an edited payment updates record and refreshes dashboard KPIs |
| CMC-ENH-08 | Auto-ticket created for Active charger with CMC expiring within 30 days |
| CMC-ENH-09 | Auto-ticket created for charger with Overdue/Partial payment |
| CMC-ENH-10 | No duplicate open tickets — second run skips already-open tickets |
| CMC-ENH-11 | Ticket Dashboard Kanban shows Open/In Progress/Resolved/Closed columns |
| CMC-ENH-12 | Ack button moves ticket Open → In Progress; Resolve button → Resolved |
| CMC-ENH-13 | Auto-tickets triggered on dashboard load, after payment save, after CSV upload |
