"""Passwords and signed sign-in tokens (standard library only)."""
import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from pathlib import Path
from typing import Optional

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models.models import HrEmployee, SysUser, UserCredential

TOKEN_DAYS = 30
MIN_LENGTH = 8
_ROUNDS = 200_000
_SECRET_FILE = Path(os.getenv("HRMS_SECRET_FILE", ".auth_secret"))


def _secret() -> bytes:
    if not _SECRET_FILE.exists():
        fd = os.open(_SECRET_FILE, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w") as f:
            f.write(secrets.token_hex(32))
    return _SECRET_FILE.read_text().strip().encode()


def hash_password(password: str, salt: Optional[str] = None) -> str:
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), _ROUNDS)
    return f"{salt}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    return hmac.compare_digest(hash_password(password, stored.split("$")[0]), stored)


def save_password(db: Session, email: str, password: str) -> None:
    email = email.lower().strip()
    row = db.get(UserCredential, email)
    if not row:
        row = UserCredential(email=email)
        db.add(row)
    row.password_hash = hash_password(password)
    db.commit()


def find_account(db: Session, email: str) -> Optional[dict]:
    """The person behind a login, or None if there is no such active account."""
    from app.services.rbac import PERSONA_DIRECTORY, ROLE_LABELS

    email = email.lower().strip()
    sys_u = db.query(SysUser).filter(or_(func.lower(SysUser.email) == email, func.lower(SysUser.username) == email)).first()
    if sys_u and sys_u.active is False:
        return None
    if email in PERSONA_DIRECTORY:
        return {**PERSONA_DIRECTORY[email], "email": email}
    if not sys_u:
        return None
    # A username stands for the account's email: passwords and sessions are kept under the email.
    email = sys_u.email.lower()
    if email in PERSONA_DIRECTORY:
        return {**PERSONA_DIRECTORY[email], "email": email}
    role = (sys_u.role or "").lower()
    key = "system_admin" if "sys" in role else "hr_admin" if "admin" in role else "manager" if "manager" in role else "employee"
    emp = db.query(HrEmployee).filter(HrEmployee.work_email.ilike(email)).first()
    return {"name": sys_u.name, "role": ROLE_LABELS[key], "role_key": key, "country_scope": "ALL", "employee_id": emp.id if emp else 0, "email": email}


def _sign(body: str, password_hash: str) -> str:
    # The password hash is part of the signature, so changing a password signs old sessions out.
    return hmac.new(_secret(), f"{body}.{password_hash}".encode(), hashlib.sha256).hexdigest()


def make_token(email: str, password_hash: str) -> str:
    body = base64.urlsafe_b64encode(json.dumps({"e": email, "x": int(time.time()) + TOKEN_DAYS * 86400}).encode()).decode()
    return f"{body}.{_sign(body, password_hash)}"


def user_from_header(db: Session, authorization: Optional[str]) -> Optional[dict]:
    try:
        body, signature = authorization.removeprefix("Bearer ").split(".")
        claims = json.loads(base64.urlsafe_b64decode(body))
        row = db.get(UserCredential, claims["e"])
        if not row or claims["x"] < time.time() or not hmac.compare_digest(signature, _sign(body, row.password_hash)):
            return None
        return find_account(db, claims["e"])
    except (AttributeError, ValueError, KeyError, TypeError):
        return None
