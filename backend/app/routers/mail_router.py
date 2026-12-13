"""Email server settings, the incoming inbox and password reset by email."""
import secrets
import time
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import SessionLocal, get_db
from app.models.models import EmailLog, HrEmployee, InboundMail, MailServer, PasswordReset, ResCompany, SysUser, UserCredential
from app.services import mail, notify
from app.services.auth import MIN_LENGTH, find_account, hash_password, save_password, verify_password
from app.services.rbac import get_current_user, get_json_setting, log_audit, set_json_setting

router = APIRouter(tags=["Email"])

CODE_MINUTES = 15
CODE_TRIES = 5
RESEND_SECONDS = 60


def _admin(current_user: dict = Depends(get_current_user)) -> dict:
    # Whoever controls the outgoing server can read reset codes, so only the system administrator may set it.
    if current_user["role_key"] != "system_admin":
        raise HTTPException(403, "Only a system administrator can manage email servers")
    return current_user


class MailServerIn(BaseModel):
    name: str = Field(min_length=1)
    direction: str = Field(pattern="^(outgoing|incoming)$")
    protocol: str = Field("smtp", pattern="^(smtp|imap|pop)$")
    host: str = Field(min_length=1)
    port: int = Field(gt=0, lt=65536)
    encryption: str = Field("starttls", pattern="^(none|starttls|ssl)$")
    username: str = ""
    password: str = ""  # left empty when editing to keep the stored one
    from_email: str = ""
    company_id: Optional[int] = None  # None: used by every company without its own
    priority: int = 10
    active: bool = True
    create_applicants: bool = False


def _public(server: MailServer) -> dict:
    data = {c.name: getattr(server, c.name) for c in server.__table__.columns if c.name != "password"}
    data["has_password"] = bool(server.password)
    return data


def _get(db: Session, server_id: int) -> MailServer:
    server = db.get(MailServer, server_id)
    if not server:
        raise HTTPException(404, "Email server not found")
    return server


def _apply(server: MailServer, req: MailServerIn):
    if (req.direction == "outgoing") != (req.protocol == "smtp"):
        raise HTTPException(400, "Outgoing servers use SMTP; incoming servers use IMAP or POP")
    data = req.model_dump()
    password = data.pop("password")
    # A stored password is only ever sent to the host it was saved for.
    if server.password and not password and (req.host, req.username) != (server.host, server.username):
        raise HTTPException(400, "Enter the password again after changing the host or user name")
    for key, value in data.items():
        setattr(server, key, value)
    if password:
        server.password = password


@router.get("/mail/servers")
def list_servers(current_user: dict = Depends(_admin), db: Session = Depends(get_db)):
    return [_public(s) for s in db.query(MailServer).order_by(MailServer.direction.desc(), MailServer.priority, MailServer.id)]


@router.post("/mail/servers")
def create_server(req: MailServerIn, current_user: dict = Depends(_admin), db: Session = Depends(get_db)):
    server = MailServer(password="")
    _apply(server, req)
    db.add(server)
    db.commit()
    log_audit(db, current_user, "CREATE_MAIL_SERVER", "settings", record_id=str(server.id), new_val=server.name)
    return _public(server)


@router.put("/mail/servers/{server_id}")
def update_server(server_id: int, req: MailServerIn, current_user: dict = Depends(_admin), db: Session = Depends(get_db)):
    server = _get(db, server_id)
    _apply(server, req)
    db.commit()
    log_audit(db, current_user, "UPDATE_MAIL_SERVER", "settings", record_id=str(server.id), new_val=server.name)
    return _public(server)


@router.delete("/mail/servers/{server_id}")
def delete_server(server_id: int, current_user: dict = Depends(_admin), db: Session = Depends(get_db)):
    server = _get(db, server_id)
    name = server.name
    db.delete(server)
    db.commit()
    log_audit(db, current_user, "DELETE_MAIL_SERVER", "settings", record_id=str(server_id), prev_val=name)
    return {"ok": True}


@router.post("/mail/servers/{server_id}/test")
def test_server(server_id: int, to: str = "", current_user: dict = Depends(_admin), db: Session = Depends(get_db)):
    server = _get(db, server_id)
    try:
        mail.test_connection(server)
        if server.direction == "outgoing" and to:
            mail.send(server, to, "Aixobee test email", "Your outgoing email server works.")
            return {"message": f"Connected. A test email was sent to {to}"}
    except mail.MailError as exc:
        raise HTTPException(400, str(exc))
    return {"message": "Connection successful"}


@router.post("/mail/servers/{server_id}/fetch")
def fetch_now(server_id: int, current_user: dict = Depends(_admin), db: Session = Depends(get_db)):
    server = _get(db, server_id)
    if server.direction != "incoming":
        raise HTTPException(400, "Only incoming servers can fetch mail")
    try:
        count = mail.fetch(db, server)
    except mail.MailError as exc:
        raise HTTPException(400, str(exc))
    return {"message": f"{count} new email(s)"}


@router.get("/mail/inbox")
def inbox(current_user: dict = Depends(_admin), db: Session = Depends(get_db)):
    rows = db.query(InboundMail).order_by(InboundMail.id.desc()).limit(100)
    return [{c.name: getattr(r, c.name) for c in r.__table__.columns} for r in rows]


@router.get("/mail/notifications")
def notification_settings(current_user: dict = Depends(_admin), db: Session = Depends(get_db)):
    off = get_json_setting(db, notify.OFF_KEY, [])
    return [{"key": k, "title": v, "enabled": k not in off} for k, v in notify.EVENTS.items()]


class NotificationToggle(BaseModel):
    key: str
    enabled: bool


@router.put("/mail/notifications")
def set_notification(req: NotificationToggle, current_user: dict = Depends(_admin), db: Session = Depends(get_db)):
    if req.key not in notify.EVENTS:
        raise HTTPException(404, "Unknown notification")
    off = set(get_json_setting(db, notify.OFF_KEY, []))
    off.discard(req.key) if req.enabled else off.add(req.key)
    set_json_setting(db, notify.OFF_KEY, sorted(off))
    log_audit(db, current_user, "EMAIL_NOTIFICATION", "settings", record_id=req.key, new_val="on" if req.enabled else "off")
    return {"ok": True}


@router.get("/mail/log")
def email_log(current_user: dict = Depends(_admin), db: Session = Depends(get_db)):
    rows = db.query(EmailLog).order_by(EmailLog.id.desc()).limit(100)
    return [{c.name: getattr(r, c.name) for c in r.__table__.columns} for r in rows]


class ForgotPassword(BaseModel):
    login: str


class ResetPassword(BaseModel):
    login: str
    code: str
    new_password: str


def _company_of(db: Session, login: str) -> Optional[int]:
    employee = db.query(HrEmployee).filter(HrEmployee.work_email.ilike(login)).first()
    if employee:
        return employee.company_id
    user = db.query(SysUser).filter(SysUser.email.ilike(login)).first()
    company = db.query(ResCompany).filter(ResCompany.name == user.company_name).first() if user else None
    return company.id if company else None


def _send_code(server_id: int, to: str, code: str):
    with SessionLocal() as db:
        try:
            mail.send(db.get(MailServer, server_id), to, "Your Aixobee password reset code",
                      f"Your code is {code}. It works for {CODE_MINUTES} minutes.\n\nIf you did not ask for this, ignore this email.")
        except mail.MailError:
            mail.log.exception("Reset email failed")


@router.post("/auth/forgot-password")
def forgot_password(req: ForgotPassword, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    login = req.login.lower().strip()
    if not db.query(MailServer).filter(MailServer.direction == "outgoing", MailServer.active == True).first():
        raise HTTPException(400, "Password reset by email is not set up yet. Ask your administrator.")
    # The answer is the same whether or not the account exists, so logins cannot be probed.
    answer = {"message": "If that account has an email address, a reset code is on its way."}
    account = find_account(db, login)
    login = account["email"] if account else login
    if not account or "@" not in login:
        return answer
    row = db.get(PasswordReset, login)
    if row and time.time() - row.sent_at < RESEND_SECONDS:
        return answer
    server = mail.server_for(db, "outgoing", _company_of(db, login))
    if not server:
        return answer
    if not row:
        row = PasswordReset(email=login)
        db.add(row)
    code = f"{secrets.randbelow(1_000_000):06d}"
    row.code_hash, row.sent_at, row.tries = hash_password(code), time.time(), 0
    db.commit()
    # Sent after the reply, so the response time does not give the account away.
    tasks.add_task(_send_code, server.id, login, code)
    return answer


@router.post("/auth/reset-password")
def reset_password(req: ResetPassword, db: Session = Depends(get_db)):
    login = req.login.lower().strip()
    if len(req.new_password) < MIN_LENGTH:
        raise HTTPException(400, f"Use at least {MIN_LENGTH} characters")
    account = find_account(db, login)
    login = account["email"] if account else login
    row = db.get(PasswordReset, login)
    expired = not row or not account or row.tries >= CODE_TRIES or time.time() - row.sent_at > CODE_MINUTES * 60
    if not expired and not verify_password(req.code.strip(), row.code_hash):
        row.tries += 1
        db.commit()
        expired = True
    if expired:
        raise HTTPException(400, "That code is wrong or has expired. Ask for a new one.")
    db.delete(row)
    save_password(db, login, req.new_password)
    log_audit(db, {**account, "role": account["role"]}, "RESET_PASSWORD", "auth")
    return {"message": "Password changed. You can sign in now."}
