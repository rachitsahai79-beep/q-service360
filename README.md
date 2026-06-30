# Q-Service360

Enterprise EV‑charger service & operations platform for **Quench Chargers** —
CMC/CMS management, ticketing, projects, GIS map, monitoring, email digests,
role‑based admin, and a Quotation‑to‑Cash (Q2C) module with PDF generation.

## Tech stack
- **Backend:** Python · Flask 3 · SQLite (no ORM) · bcrypt · waitress
- **Frontend:** Vanilla JS (ES modules), HTML/CSS — no build step
- **PDFs:** fpdf2 · **PO capture:** pypdf

## Features
- **CMC / CMS** — charger master, contracts, payments (GST), exclusion, CSV upload
- **Tickets** — kanban + full update form, follow‑ups, auto‑tickets, admin archive
- **Project Portfolio** — projects, milestones, status tracker
- **GIS Map** — India charger map
- **Monitoring** — server + fleet health
- **Quotation‑to‑Cash** — quotation (versioned, line items, proposal PDF) → PO
  (with PDF auto‑capture) → Order Acceptance → Proforma → Tax Invoice → Payment;
  CSV reports; email submission with PDF attachments
- **Admin / RBAC** — users, roles, per‑module permission matrix (centrally
  enforced), configuration, audit log, backup/restore
- **Email** — SMTP, scheduled digest, outbox/log
- **Contacts** — customer directory

## Quick start
```bash
# 1. install deps
python -m pip install -r backend/requirements.txt

# 2. run (waitress, auto‑picks a free port; or use START_QSERVICE360.bat on Windows)
python run_server.py            # http://localhost:8000 (or next free port)

# 3. first run only — create the admin user
curl -X POST http://localhost:8000/api/auth/seed-admin
#   login: admin / Admin@1234   (CHANGE THIS IMMEDIATELY in Admin → Users)
```
The SQLite DB is created automatically on first run under `data/`.

## Configuration (environment variables)
| Var | Purpose |
|---|---|
| `QS360_SECRET_KEY` | Flask session secret (auto‑generated to `data/secret_key.txt` if unset) |
| `QS360_PORT` | Listen port (default 8000) |
| `QS360_SECURE_COOKIES` | `1` when served over HTTPS |
| `QS360_DEBUG` | `1` to enable debug (off by default) |
| `LLM_API_TYPE` / `LLM_API_KEY` / `LLM_MODEL` | Optional chatbot LLM provider (OpenAI / OpenRouter). **Never commit keys.** |

## Tests
```bash
cd backend && python -m pytest tests/ -v
```

## Security notes
- No secrets are committed — keys come from environment variables.
- `data/` (database + secret key), uploads, and all customer documents
  (`*.pdf`, `*.xlsx`, `*.csv`) are git‑ignored.
- Change the seeded admin password before exposing the app.

## Project layout
```
backend/    Flask app: app.py, config.py, permissions.py, routes/, services/, database/, tests/
frontend/   index.html, app.html, js/ (page modules), css/
run_server.py   waitress launcher (port fallback + persistent secret)
```
