import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / 'data'
DB_PATH = DATA_DIR / 'qservice360.db'
UPLOADS_DIR = ROOT / 'uploads'
BACKUPS_DIR = ROOT / 'backups'
LOGS_DIR = ROOT / 'logs'
EXPORTS_DIR = ROOT / 'exports'
FRONTEND_DIR = ROOT / 'frontend'


def _env_bool(name, default=False):
    val = os.environ.get(name)
    if val is None:
        return default
    return val.strip().lower() in ('1', 'true', 'yes', 'on')


# Secret key: MUST be set via env in production. Falls back to a dev key locally
# (a warning is printed by app.py when the fallback is used).
SECRET_KEY = os.environ.get('QS360_SECRET_KEY', 'dev-only-insecure-key-set-QS360_SECRET_KEY-in-prod')
SECRET_KEY_IS_DEFAULT = 'QS360_SECRET_KEY' not in os.environ

# Debug mode is OFF unless explicitly enabled via env. Never enable in production.
DEBUG = _env_bool('QS360_DEBUG', False)

SESSION_COOKIE_NAME = 'qs360_session'
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = 'Lax'
# Set QS360_SECURE_COOKIES=1 when serving over HTTPS.
SESSION_COOKIE_SECURE = _env_bool('QS360_SECURE_COOKIES', False)

# Cap request bodies (uploads) to prevent memory-exhaustion DoS. Default 25 MB.
MAX_CONTENT_LENGTH = int(os.environ.get('QS360_MAX_UPLOAD_MB', '25')) * 1024 * 1024

for d in [DATA_DIR, UPLOADS_DIR, BACKUPS_DIR, LOGS_DIR, EXPORTS_DIR]:
    d.mkdir(parents=True, exist_ok=True)
