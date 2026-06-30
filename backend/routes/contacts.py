from flask import Blueprint, request, jsonify, session, Response
import csv, io
from middleware.auth import require_login
from services.contacts_service import (
    list_contacts, search_contacts, get_contact, create_contact,
    update_contact, delete_contact, missing_contact_data, import_missing_from_chargers
)

bp = Blueprint('contacts', __name__, url_prefix='/api/contacts')

@bp.get('')
@require_login
def list_all():
    page = int(request.args.get('page', 1))
    return jsonify(list_contacts(page))

@bp.get('/search')
@require_login
def search():
    q = request.args.get('q', '').strip()
    if not q:
        return jsonify([])
    return jsonify(search_contacts(q))

@bp.get('/missing-data')
@require_login
def missing_data():
    return jsonify(missing_contact_data())

@bp.post('')
@require_login
def create():
    data = request.get_json(force=True)
    if not data.get('customer_name'):
        return jsonify(error='customer_name required'), 400
    try:
        rid = create_contact(data)
        return jsonify(get_contact(rid))
    except Exception as e:
        return jsonify(error=str(e)), 400

@bp.get('/<int:contact_id>')
@require_login
def detail(contact_id):
    c = get_contact(contact_id)
    if not c:
        return jsonify(error='Not found'), 404
    return jsonify(c)

@bp.put('/<int:contact_id>')
@require_login
def update(contact_id):
    if not get_contact(contact_id):
        return jsonify(error='Not found'), 404
    data = request.get_json(force=True)
    return jsonify(update_contact(contact_id, data))

@bp.delete('/<int:contact_id>')
@require_login
def delete(contact_id):
    if not get_contact(contact_id):
        return jsonify(error='Not found'), 404
    return jsonify(delete_contact(contact_id))

@bp.post('/import-from-chargers')
@require_login
def import_chargers():
    return jsonify(import_missing_from_chargers())


@bp.get('/csv-template')
@require_login
def csv_template():
    from services.contacts_service import CONTACT_CSV_COLUMNS
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(CONTACT_CSV_COLUMNS)
    w.writerow(['Acme Corp', 'Jane Doe', 'Manager', '9000000000', 'jane@acme.com',
                'Pune', 'Maharashtra', 'Fleet Operator', 'Ravi Kumar', 'Email', 'Key account'])
    out.seek(0)
    return Response(out.getvalue(), mimetype='text/csv',
                    headers={'Content-Disposition': 'attachment; filename=contacts_template.csv'})


@bp.post('/upload-csv')
@require_login
def upload_csv():
    if 'file' not in request.files:
        return jsonify(error='No file uploaded'), 400
    f = request.files['file']
    if not f.filename.lower().endswith('.csv'):
        return jsonify(error='Only CSV files accepted'), 400
    content = f.read().decode('utf-8-sig')
    rows = [dict(r) for r in csv.DictReader(io.StringIO(content))]
    if not rows:
        return jsonify(error='Empty file'), 400
    from services.contacts_service import import_contacts_csv
    return jsonify(import_contacts_csv(rows))
