#!/usr/bin/env python3
"""Q-Service360 intranet launcher (waitress, cross-platform).

Serves the Flask app with waitress, ensures a persistent secret key, and
automatically falls back to the next free port if the desired one is busy
(e.g. another app already running on 8000).

    python run_server.py

Environment overrides:
    QS360_HOST        listen address   (default 0.0.0.0 = all interfaces / LAN)
    QS360_PORT        preferred port   (default 8000)
    QS360_THREADS     worker threads   (default 8)
    QS360_SECRET_KEY  if set, used as-is; otherwise auto-generated & persisted
"""
import os
import sys
import socket
import secrets
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / 'backend'
DATA = ROOT / 'data'
DATA.mkdir(parents=True, exist_ok=True)


def _ensure_secret_key():
    if os.environ.get('QS360_SECRET_KEY'):
        return
    key_file = DATA / 'secret_key.txt'
    if key_file.exists():
        key = key_file.read_text().strip()
    else:
        key = secrets.token_hex(32)
        key_file.write_text(key)
        try:
            os.chmod(key_file, 0o600)
        except Exception:
            pass
        print(f'[run_server] Generated a new persistent secret key at {key_file}')
    os.environ['QS360_SECRET_KEY'] = key


def _first_free_port(host, port, tries=15):
    """Return the first bindable port at or after `port`."""
    bind_host = '' if host in ('0.0.0.0', '') else host
    for p in range(port, port + tries):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                s.bind((bind_host, p))
                return p
            except OSError:
                continue
    return port


def main():
    _ensure_secret_key()
    sys.path.insert(0, str(BACKEND))
    from app import create_app
    app = create_app()

    host = os.environ.get('QS360_HOST', '0.0.0.0')
    want = int(os.environ.get('QS360_PORT', '8000'))
    threads = int(os.environ.get('QS360_THREADS', '8'))
    port = _first_free_port(host, want)

    try:
        lan_ip = socket.gethostbyname(socket.gethostname())
    except Exception:
        lan_ip = host

    print('=' * 64)
    if port != want:
        print(f' NOTE: port {want} was busy (another app is using it) ->'
              f' Q-Service360 moved to port {port}.')
    print(' Q-Service360 is running (waitress)')
    print(f'   Local:   http://localhost:{port}')
    print(f'   Network: http://{lan_ip}:{port}   <- share this on the intranet')
    print(f'   host={host}  threads={threads}')
    print(' Press Ctrl+C to stop.')
    print('=' * 64)

    try:
        from waitress import serve
    except ImportError:
        print('[run_server] waitress not installed; falling back to Flask dev server.')
        app.run(host=host, port=port, debug=False)
        return
    serve(app, host=host, port=port, threads=threads)


if __name__ == '__main__':
    main()
