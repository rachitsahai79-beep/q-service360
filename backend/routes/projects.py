from flask import Blueprint, request, jsonify, session
from middleware.auth import require_login
from services.project_service import (
    upsert_project, get_projects, get_project,
    upsert_milestone, get_milestones,
    get_status_tracker, get_dashboard,
)
from services.workweave_service import sync_from_project
from database.db import query, now, audit

bp = Blueprint('projects', __name__, url_prefix='/api/projects')


@bp.get('')
@require_login
def list_projects():
    filters = {
        'status':     request.args.get('status'),
        'owner':      request.args.get('owner'),
        'group_dept': request.args.get('group_dept'),
    }
    return jsonify(get_projects({k: v for k, v in filters.items() if v}))


@bp.post('')
@require_login
def create_or_update_project():
    data = request.get_json(force=True)
    try:
        pid = upsert_project(data, actor=session.get('username', 'system'))
        sync_result = sync_from_project(pid, actor=session.get('username', 'system'))
        audit(session.get('username', 'system'), 'UPSERT', 'projects',
              record_id=pid, ip_address=request.remote_addr)
        proj = get_project(pid)
        proj['workweave_sync'] = sync_result
        return jsonify(proj)
    except ValueError as e:
        return jsonify(error=str(e)), 400


@bp.get('/dashboard')
@require_login
def dashboard():
    return jsonify(get_dashboard())


@bp.get('/status-tracker')
@require_login
def status_tracker():
    return jsonify(get_status_tracker())


@bp.get('/<project_id>')
@require_login
def get_one(project_id):
    proj = get_project(project_id)
    if not proj:
        return jsonify(error='Project not found'), 404
    return jsonify(proj)


@bp.put('/<project_id>')
@require_login
def update_project(project_id):
    data = request.get_json(force=True)
    data['project_id'] = project_id
    try:
        upsert_project(data, actor=session.get('username', 'system'))
        sync_from_project(project_id, actor=session.get('username', 'system'))
        audit(session.get('username', 'system'), 'UPDATE', 'projects',
              record_id=project_id, ip_address=request.remote_addr)
        return jsonify(get_project(project_id))
    except ValueError as e:
        return jsonify(error=str(e)), 400


@bp.get('/<project_id>/milestones')
@require_login
def list_milestones(project_id):
    return jsonify(get_milestones(project_id))


@bp.post('/<project_id>/milestones')
@require_login
def create_or_update_milestone(project_id):
    data = request.get_json(force=True)
    data['project_id'] = project_id
    if not data.get('milestone_id'):
        existing = get_milestones(project_id)
        seq = len(existing) + 1
        data['milestone_id'] = f'{project_id}-MS-{seq:03d}'
    try:
        mid = upsert_milestone(data, actor=session.get('username', 'system'))
        sync_from_project(project_id, actor=session.get('username', 'system'))
        audit(session.get('username', 'system'), 'UPSERT', 'project_milestones',
              record_id=mid, ip_address=request.remote_addr)
        ms = query('SELECT * FROM project_milestones WHERE milestone_id=?', (mid,))
        return jsonify(ms[0] if ms else {'milestone_id': mid})
    except ValueError as e:
        return jsonify(error=str(e)), 400


@bp.get('/<project_id>/status')
@require_login
def project_status(project_id):
    proj = get_project(project_id)
    if not proj:
        return jsonify(error='Project not found'), 404
    tracker = get_status_tracker()
    row = next((r for r in tracker if r['project_id'] == project_id), None)
    return jsonify(row or proj)
