import smtplib, ssl
from email.message import EmailMessage
from database.db import query, execute, now


def get_settings() -> dict:
    rows = query('SELECT * FROM email_settings ORDER BY id DESC LIMIT 1')
    return rows[0] if rows else {}


def send_email(recipient: str, subject: str, body: str, settings: dict = None,
               attachments: list = None) -> dict:
    """attachments: optional list of {'filename': str, 'content': bytes, 'mime': 'application/pdf'}."""
    s = settings or get_settings()
    if not s or not s.get('enabled'):
        return {'ok': False, 'error': 'Email notifications are disabled'}

    # Validate required fields before attempting SMTP
    if not s.get('sender_email'):
        return {'ok': False, 'error': 'Sender email not configured'}
    if not s.get('app_password'):
        return {'ok': False, 'error': 'App password not set. Use a Gmail App Password, not your regular password.'}

    try:
        msg = EmailMessage()
        msg['Subject'] = subject
        msg['From']    = f"{s.get('sender_name','Q-Service360')} <{s['sender_email']}>"
        msg['To']      = recipient
        if s.get('reply_to'):
            msg['Reply-To'] = s['reply_to']
        msg.set_content(body)

        for att in (attachments or []):
            content = att.get('content')
            if content is None:
                continue
            if isinstance(content, str):
                content = content.encode('utf-8')
            mime = att.get('mime', 'application/octet-stream')
            maintype, _, subtype = mime.partition('/')
            msg.add_attachment(content, maintype=maintype or 'application',
                               subtype=subtype or 'octet-stream',
                               filename=att.get('filename', 'attachment'))

        context = ssl.create_default_context()
        # Use 6-second timeout so browser doesn't time out waiting
        with smtplib.SMTP(s['smtp_server'], int(s.get('smtp_port', 587)), timeout=6) as smtp:
            smtp.ehlo()
            if s.get('use_tls', 1):
                smtp.starttls(context=context)
                smtp.ehlo()
            # Gmail App Passwords display in 4-char groups with spaces; SMTP login
            # expects the 16-char value with spaces removed.
            app_pw = ''.join(str(s['app_password']).split())
            smtp.login(s['sender_email'], app_pw)
            smtp.send_message(msg)

        execute('INSERT INTO email_outbox(recipient,subject,body,status,sent_at) VALUES(?,?,?,?,?)',
                (recipient, subject, body, 'Sent', now()))
        return {'ok': True, 'error': None, 'message': f'Email sent to {recipient}'}

    except smtplib.SMTPAuthenticationError:
        err = ('Authentication failed. If using Gmail, you need an App Password '
               '(not your regular password). Go to myaccount.google.com -> Security -> '
               'App passwords to generate one.')
        execute('INSERT INTO email_outbox(recipient,subject,body,status,error_message) VALUES(?,?,?,?,?)',
                (recipient, subject, body, 'Failed', err))
        return {'ok': False, 'error': err}

    except smtplib.SMTPConnectError as e:
        err = f'Cannot connect to {s["smtp_server"]}:{s.get("smtp_port",587)} - {e}'
        execute('INSERT INTO email_outbox(recipient,subject,body,status,error_message) VALUES(?,?,?,?,?)',
                (recipient, subject, body, 'Failed', err))
        return {'ok': False, 'error': err}

    except Exception as e:
        err = str(e)
        execute('INSERT INTO email_outbox(recipient,subject,body,status,error_message) VALUES(?,?,?,?,?)',
                (recipient, subject, body, 'Failed', err))
        return {'ok': False, 'error': err}


def build_and_send_digest():
    """Build the platform digest and send it to all configured recipients.

    Reusable by both the /digest route and the background scheduler. Returns a
    dict; never raises. Recipients = digest_recipients + active Admin emails.
    """
    import datetime
    settings = get_settings()
    if not settings:
        return {'ok': False, 'error': 'Email settings not configured'}
    if not settings.get('enabled'):
        return {'ok': False, 'error': 'Email notifications are disabled'}
    if not settings.get('app_password'):
        return {'ok': False, 'error': 'App password not configured'}

    recipients = []
    digest_recips = (settings.get('digest_recipients') or '').strip()
    if digest_recips:
        recipients += [e.strip() for e in digest_recips.split(',') if e.strip() and '@' in e]
    admin_users = query("SELECT email FROM users WHERE role='Admin' AND status='Active' AND email IS NOT NULL")
    recipients += [u['email'] for u in admin_users if u['email'] and '@' in u['email']]
    recipients = list(dict.fromkeys(recipients))
    if not recipients:
        return {'ok': False, 'error': 'No recipients configured'}

    today = datetime.date.today()
    date_str = today.strftime('%d %b %Y')
    open_tickets = query("""
        SELECT ticket_no, title, priority, status, ocpp_id, customer_name, created_at
        FROM tickets WHERE status IN ('Open','In Progress')
        ORDER BY CASE priority WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END LIMIT 20
    """)
    cutoff = (today + datetime.timedelta(days=30)).isoformat()
    renewals = query("""
        SELECT ocpp_id, customer_name, cmc_end_date, cmc_status FROM charger_master
        WHERE cmc_end_date <= ? AND cmc_status = 'Active' ORDER BY cmc_end_date LIMIT 20
    """, (cutoff,))
    overdue_pays = query("""
        SELECT invoice_no, ocpp_id, invoice_amount, pending_amount, due_date FROM cmc_payments
        WHERE payment_status IN ('Overdue', 'Partial') ORDER BY due_date LIMIT 20
    """)
    delayed_projects = query("SELECT project_id, project_name, owner FROM projects WHERE status='Delayed' LIMIT 10")
    total_chargers = query('SELECT COUNT(*) AS n FROM charger_master')[0]['n']
    active_cmc     = query("SELECT COUNT(*) AS n FROM charger_master WHERE cmc_status='Active'")[0]['n']
    total_pending  = query("SELECT COALESCE(SUM(pending_amount),0) AS t FROM cmc_payments WHERE payment_status IN ('Pending','Overdue','Partial')")[0]['t']

    def sep(char='-', n=60): return char * n
    lines = [
        f"Q-SERVICE360 DIGEST - {date_str}", sep('='), "",
        "PLATFORM SUMMARY", sep(),
        f"  Total Chargers    : {total_chargers:,}",
        f"  Active CMC        : {active_cmc:,}",
        f"  CMC Renewals Due  : {len(renewals)} (within 30 days)",
        f"  Open Tickets      : {len(open_tickets)}",
        f"  Overdue Payments  : {len(overdue_pays)}",
        f"  Pending Collection: Rs {total_pending:,.0f}", "",
    ]
    if open_tickets:
        lines += ["OPEN TICKETS", sep()]
        for t in open_tickets:
            lines.append(f"  [{t['priority']:6}] {t['ticket_no']} - {(t['title'] or '')[:50]}")
        lines.append("")
    if renewals:
        lines += ["CMC RENEWALS DUE (Next 30 Days)", sep()]
        for r in renewals:
            lines.append(f"  {r['ocpp_id']:<30} Expires: {r['cmc_end_date']}  {r['customer_name'] or ''}")
        lines.append("")
    if overdue_pays:
        lines += ["OVERDUE / PARTIAL PAYMENTS", sep()]
        for p in overdue_pays:
            lines.append(f"  {p['invoice_no']:<25} Due: {p['due_date'] or '-'}  Pending: Rs {p['pending_amount']:,.0f}")
        lines.append("")
    if delayed_projects:
        lines += ["DELAYED PROJECTS", sep()]
        for p in delayed_projects:
            lines.append(f"  {p['project_id']:<15} {(p['project_name'] or '')[:40]}  Owner: {p['owner'] or '-'}")
        lines.append("")
    lines += [sep('='), "Q-Service360 - Quench EV Charger Management Platform"]
    body = '\n'.join(lines)
    subject = f'Q-Service360 Digest - {date_str} | {len(open_tickets)} Tickets, {len(renewals)} Renewals'

    sent = failed = 0
    errors = []
    for recip in recipients:
        try:
            result = send_email(recip, subject, body, settings)
            if result.get('ok'):
                sent += 1
            else:
                failed += 1
                errors.append(f"{recip}: {result.get('error','unknown')}")
        except Exception as e:
            failed += 1
            errors.append(f'{recip}: {e}')
    return {'ok': sent > 0, 'sent': sent, 'failed': failed, 'recipients': recipients,
            'errors': errors,
            'message': f'Digest sent to {sent} recipient(s)' + (f', {failed} failed' if failed else '')}
