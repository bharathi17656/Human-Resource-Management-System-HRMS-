"""Outgoing (SMTP) and incoming (IMAP / POP) mail, configured per company or for all."""
import email
import imaplib
import logging
import poplib
import smtplib
import ssl
from datetime import datetime
from email.header import decode_header, make_header
from email.message import EmailMessage
from email.utils import parseaddr
from typing import Optional

from sqlalchemy.orm import Session

from app.models.models import HrApplicant, InboundMail, MailServer, ResCompany

log = logging.getLogger("hrms.mail")
TIMEOUT = 20
FETCH_LIMIT = 50


class MailError(Exception):
    pass


def server_for(db: Session, direction: str, company_id: Optional[int]) -> Optional[MailServer]:
    """The company's own server, otherwise the one shared by all companies."""
    q = db.query(MailServer).filter(MailServer.direction == direction, MailServer.active == True)
    own = q.filter(MailServer.company_id == company_id).order_by(MailServer.priority, MailServer.id).first() if company_id else None
    return own or q.filter(MailServer.company_id == None).order_by(MailServer.priority, MailServer.id).first()


def _smtp(server: MailServer) -> smtplib.SMTP:
    context = ssl.create_default_context()
    if server.encryption == "ssl":
        conn = smtplib.SMTP_SSL(server.host, server.port, timeout=TIMEOUT, context=context)
    else:
        conn = smtplib.SMTP(server.host, server.port, timeout=TIMEOUT)
        if server.encryption == "starttls":
            conn.starttls(context=context)
    if server.username:
        conn.login(server.username, server.password)
    return conn


def _imap(server: MailServer) -> imaplib.IMAP4:
    context = ssl.create_default_context()
    if server.encryption == "ssl":
        conn = imaplib.IMAP4_SSL(server.host, server.port, ssl_context=context, timeout=TIMEOUT)
    else:
        conn = imaplib.IMAP4(server.host, server.port, timeout=TIMEOUT)
        if server.encryption == "starttls":
            conn.starttls(ssl_context=context)
    conn.login(server.username, server.password)
    return conn


def _pop(server: MailServer) -> poplib.POP3:
    context = ssl.create_default_context()
    if server.encryption == "ssl":
        conn = poplib.POP3_SSL(server.host, server.port, timeout=TIMEOUT, context=context)
    else:
        conn = poplib.POP3(server.host, server.port, timeout=TIMEOUT)
        if server.encryption == "starttls":
            conn.stls(context=context)
    conn.user(server.username)
    conn.pass_(server.password)
    return conn


def test_connection(server: MailServer) -> None:
    try:
        if server.direction == "outgoing":
            _smtp(server).quit()
        elif server.protocol == "pop":
            _pop(server).quit()
        else:
            conn = _imap(server)
            conn.select("INBOX", readonly=True)
            conn.logout()
    except (OSError, smtplib.SMTPException, imaplib.IMAP4.error, poplib.error_proto) as exc:
        raise MailError(f"Connection failed: {exc}") from exc


def send(server: MailServer, to: str, subject: str, body: str) -> None:
    message = EmailMessage()
    message["From"] = server.from_email or server.username
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    try:
        conn = _smtp(server)
        conn.send_message(message)
        conn.quit()
    except (OSError, smtplib.SMTPException) as exc:
        raise MailError(f"Could not send: {exc}") from exc


def _text(value) -> str:
    try:
        return str(make_header(decode_header(value or "")))
    except (LookupError, ValueError):
        return str(value or "")


def _body(message) -> str:
    for part in message.walk():
        if part.get_content_type() == "text/plain" and not part.get_filename():
            data = part.get_payload(decode=True) or b""
            try:
                return data.decode(part.get_content_charset() or "utf-8", "replace")[:10000]
            except LookupError:
                return data.decode("utf-8", "replace")[:10000]
    return ""


def _keep(db: Session, server: MailServer, raw: bytes) -> bool:
    """Stores a message once; optionally turns it into a job applicant."""
    message = email.message_from_bytes(raw)
    key = (message.get("Message-ID") or f"{message.get('Date')}|{message.get('From')}|{message.get('Subject')}").strip()[:250]
    if db.query(InboundMail).filter(InboundMail.server_id == server.id, InboundMail.message_id == key).first():
        return False
    name, address = parseaddr(_text(message.get("From")))
    subject = _text(message.get("Subject"))[:250]
    db.add(InboundMail(server_id=server.id, company_id=server.company_id, message_id=key, sender=address[:120], subject=subject,
                       body=_body(message), received=datetime.utcnow().strftime("%Y-%m-%d %H:%M")))
    if server.create_applicants and address:
        company = db.get(ResCompany, server.company_id) if server.company_id else db.query(ResCompany).first()
        db.add(HrApplicant(partner_name=(name or address)[:120], email_from=address[:120], job_name=subject or "Email application",
                           company_id=company.id if company else 1, country_code=company.country_code if company else "IN",
                           source="Incoming email"))
    db.commit()
    return True


def fetch(db: Session, server: MailServer) -> int:
    """Reads new mail and returns how many messages were new. Nothing is deleted from the mailbox."""
    new = 0
    try:
        if server.protocol == "pop":
            conn = _pop(server)
            total = len(conn.list()[1])
            for number in range(max(1, total - FETCH_LIMIT + 1), total + 1):
                new += _keep(db, server, b"\r\n".join(conn.retr(number)[1]))
            conn.quit()
        else:
            conn = _imap(server)
            conn.select("INBOX")
            for number in conn.search(None, "UNSEEN")[1][0].split()[:FETCH_LIMIT]:
                new += _keep(db, server, conn.fetch(number, "(RFC822)")[1][0][1])
            conn.logout()
    except (OSError, imaplib.IMAP4.error, poplib.error_proto) as exc:
        raise MailError(f"Could not fetch: {exc}") from exc
    return new


def fetch_all(db: Session) -> None:
    for server in db.query(MailServer).filter(MailServer.direction == "incoming", MailServer.active == True).all():
        try:
            fetch(db, server)
        except Exception:  # one broken mailbox must not stop the others
            db.rollback()
            log.exception("Fetching %s failed", server.name)
