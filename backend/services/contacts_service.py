from database.db import query, execute, now


def list_contacts(page=1, limit=50):
    """List customers paginated."""
    offset = (page - 1) * limit
    rows = query(
        'SELECT * FROM customers ORDER BY customer_name LIMIT ? OFFSET ?',
        (limit, offset)
    )
    total = query('SELECT COUNT(*) as cnt FROM customers')[0]['cnt']
    return {'contacts': rows, 'total': total, 'page': page, 'limit': limit}


def search_contacts(q):
    """Search by name, phone, email."""
    q = f'%{q}%'
    return query(
        '''SELECT * FROM customers
           WHERE customer_name LIKE ? OR mobile_no LIKE ? OR email LIKE ?
           ORDER BY customer_name''',
        (q, q, q)
    )


def get_contact(contact_id):
    """Get single contact."""
    rows = query('SELECT * FROM customers WHERE id=?', (contact_id,))
    return rows[0] if rows else None


def create_contact(data):
    """Create new customer."""
    rid = execute(
        '''INSERT INTO customers
           (customer_name, contact_person, designation, mobile_no, email, city, state, customer_type, assigned_spoc, preferred_contact_method, remarks)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)''',
        (data.get('customer_name'), data.get('contact_person'), data.get('designation'),
         data.get('mobile_no'), data.get('email'), data.get('city'), data.get('state'),
         data.get('customer_type'), data.get('assigned_spoc'), data.get('preferred_contact_method'),
         data.get('remarks'))
    )
    return rid


def update_contact(contact_id, data):
    """Update customer."""
    updates = {}
    fields = ['customer_name', 'contact_person', 'designation', 'mobile_no', 'email', 'city', 'state', 'customer_type', 'assigned_spoc', 'preferred_contact_method', 'remarks']
    for f in fields:
        if f in data and data[f] is not None:
            updates[f] = data[f]
    if updates:
        updates['updated_at'] = now()
        set_clause = ','.join(f'{k}=?' for k in updates.keys())
        execute(
            f'UPDATE customers SET {set_clause} WHERE id=?',
            list(updates.values()) + [contact_id]
        )
    return get_contact(contact_id)


def delete_contact(contact_id):
    """Delete customer."""
    execute('DELETE FROM customers WHERE id=?', (contact_id,))
    return {'ok': True}


def missing_contact_data():
    """Count chargers without contact info."""
    result = query('''
        SELECT COUNT(DISTINCT cm.customer_name) as total_chargers,
               COUNT(DISTINCT c.customer_name) as with_contact
        FROM charger_master cm
        LEFT JOIN customers c ON LOWER(cm.customer_name) = LOWER(c.customer_name)
    ''')[0]
    total = result['total_chargers'] or 0
    with_contact = result['with_contact'] or 0
    missing = total - with_contact
    pct = round((with_contact / total * 100), 1) if total > 0 else 0
    return {
        'total_chargers': total,
        'with_contact_info': with_contact,
        'missing': missing,
        'missing_percent': pct
    }


def import_missing_from_chargers():
    """Create contact stubs from charger_master."""
    # Get unique customer names not in customers table
    missing = query('''
        SELECT DISTINCT cm.customer_name
        FROM charger_master cm
        LEFT JOIN customers c ON LOWER(cm.customer_name) = LOWER(c.customer_name)
        WHERE c.id IS NULL AND cm.customer_name IS NOT NULL
    ''')
    count = 0
    for row in missing:
        try:
            execute(
                'INSERT INTO customers(customer_name) VALUES (?)',
                (row['customer_name'],)
            )
            count += 1
        except:
            pass  # Duplicate key or constraint
    return {'imported': count}


CONTACT_CSV_COLUMNS = ['customer_name', 'contact_person', 'designation', 'mobile_no',
                       'email', 'city', 'state', 'customer_type', 'assigned_spoc',
                       'preferred_contact_method', 'remarks']


def import_contacts_csv(rows):
    """Upsert contacts from parsed CSV rows. Matches existing by customer_name."""
    created = updated = failed = 0
    errors = []
    for i, r in enumerate(rows, start=2):  # row 1 = header
        name = (r.get('customer_name') or '').strip()
        if not name:
            failed += 1
            errors.append({'row': i, 'error': 'missing customer_name'})
            continue
        data = {k: (r.get(k) or '').strip() for k in CONTACT_CSV_COLUMNS}
        data['customer_name'] = name
        try:
            existing = query('SELECT id FROM customers WHERE LOWER(customer_name)=LOWER(?)', (name,))
            if existing:
                update_contact(existing[0]['id'], data)
                updated += 1
            else:
                create_contact(data)
                created += 1
        except Exception as e:
            failed += 1
            errors.append({'row': i, 'error': str(e)})
    return {'created': created, 'updated': updated, 'failed': failed, 'errors': errors[:50]}
