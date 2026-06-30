from flask import Flask, send_from_directory, jsonify
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from config import (
    FRONTEND_DIR, SECRET_KEY, SECRET_KEY_IS_DEFAULT, DEBUG,
    SESSION_COOKIE_NAME, SESSION_COOKIE_HTTPONLY, SESSION_COOKIE_SAMESITE,
    SESSION_COOKIE_SECURE, MAX_CONTENT_LENGTH,
)
from database.db import init_db


def create_app():
    app = Flask(__name__, static_folder=str(FRONTEND_DIR), static_url_path='')

    app.secret_key = SECRET_KEY
    app.config['SESSION_COOKIE_NAME'] = SESSION_COOKIE_NAME
    app.config['SESSION_COOKIE_HTTPONLY'] = SESSION_COOKIE_HTTPONLY
    app.config['SESSION_COOKIE_SAMESITE'] = SESSION_COOKIE_SAMESITE
    app.config['SESSION_COOKIE_SECURE'] = SESSION_COOKIE_SECURE
    app.config['MAX_CONTENT_LENGTH'] = MAX_CONTENT_LENGTH

    if SECRET_KEY_IS_DEFAULT:
        print('[WARNING] QS360_SECRET_KEY is not set — using an insecure dev key. '
              'Set QS360_SECRET_KEY before deploying.')

    # Initialise database, run migrations, backfill default role permissions.
    init_db()
    from database.db import migrate_db
    migrate_db()
    from permissions import seed_role_permissions
    seed_role_permissions()

    # Central access control: gate every /api/* call by the role's permissions.
    from permissions import enforce_permissions
    app.before_request(enforce_permissions)

    # Register blueprints
    from routes.auth import bp as auth_bp
    app.register_blueprint(auth_bp)

    from routes.contacts import bp as contacts_bp
    app.register_blueprint(contacts_bp)

    from routes.cmc import bp as cmc_bp
    app.register_blueprint(cmc_bp)

    from routes.tickets import bp as tickets_bp
    app.register_blueprint(tickets_bp)

    from routes.projects import bp as projects_bp
    app.register_blueprint(projects_bp)

    from routes.map import bp as map_bp
    app.register_blueprint(map_bp)

    from routes.admin import bp as admin_bp
    app.register_blueprint(admin_bp)

    from routes.email_routes import bp as email_bp
    app.register_blueprint(email_bp)

    from routes.monitoring import bp as monitoring_bp
    app.register_blueprint(monitoring_bp)

    from routes.integration import bp as integration_bp
    app.register_blueprint(integration_bp)

    from routes.q2c import bp as q2c_bp
    app.register_blueprint(q2c_bp)

    from routes.chatbot import bp as chatbot_bp
    app.register_blueprint(chatbot_bp)

    # Lightweight health check for load balancers / uptime monitors.
    @app.get('/api/health')
    def health():
        try:
            from database.db import query
            query('SELECT 1')
            db_ok = True
        except Exception:
            db_ok = False
        return jsonify(status='ok' if db_ok else 'degraded', database='up' if db_ok else 'down'), \
            (200 if db_ok else 503)

    # Public (pre-login) summary counts for the login screen. No auth, counts only.
    @app.get('/api/public/stats')
    def public_stats():
        from database.db import query
        def one(sql):
            try:
                return query(sql)[0]['n']
            except Exception:
                return 0
        return jsonify(
            active_chargers=one("SELECT COUNT(*) AS n FROM charger_master WHERE excluded_from_cmc=0"),
            active_cmc=one("SELECT COUNT(*) AS n FROM charger_master WHERE cmc_status='Active' AND excluded_from_cmc=0"),
            open_tickets=one("SELECT COUNT(*) AS n FROM tickets WHERE status IN ('Open','In Progress')"),
            active_projects=one("SELECT COUNT(*) AS n FROM projects WHERE status='Active'"),
        )

    # Serve frontend — no-cache on HTML so browser always gets latest
    @app.route('/')
    def index():
        resp = send_from_directory(FRONTEND_DIR, 'index.html')
        resp.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate'
        return resp

    @app.route('/app')
    def shell():
        resp = send_from_directory(FRONTEND_DIR, 'app.html')
        resp.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate'
        return resp

    @app.errorhandler(404)
    def not_found(e):
        return jsonify(error='Not found'), 404

    @app.errorhandler(403)
    def forbidden(e):
        return jsonify(error='Forbidden'), 403

    @app.errorhandler(413)
    def too_large(e):
        return jsonify(error='Upload too large'), 413

    @app.errorhandler(500)
    def server_error(e):
        return jsonify(error='Internal server error'), 500

    return app


if __name__ == '__main__':
    app = create_app()
    app.run(host='0.0.0.0', port=8000, debug=DEBUG)
