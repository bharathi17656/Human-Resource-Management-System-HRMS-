"""Set sign-in passwords on the server. Run from the backend folder:

    .venv/bin/python -m app.set_password                 # list the logins
    .venv/bin/python -m app.set_password admin01         # type a password for one login
"""
import getpass
import sys

from app.database import Base, SessionLocal, engine
from app.models.models import SysUser, UserCredential
from app.services.auth import MIN_LENGTH, find_account, save_password
from app.services.rbac import PERSONA_DIRECTORY

Base.metadata.create_all(bind=engine)
db = SessionLocal()
if len(sys.argv) < 2:
    for login in sorted({*PERSONA_DIRECTORY, *(u.email.lower() for u in db.query(SysUser))}):
        account = find_account(db, login)
        if account:
            print(f"{login:32} {account['role']:22} {'password set' if db.get(UserCredential, login) else '-'}")
    sys.exit()
for login in sys.argv[1:]:
    if not find_account(db, login):
        sys.exit(f"No active account called {login}")
    password = getpass.getpass(f"New password for {login}: ")
    if len(password) < MIN_LENGTH:
        sys.exit(f"Use at least {MIN_LENGTH} characters")
    if password != getpass.getpass("Type it again: "):
        sys.exit("The two passwords differ")
    save_password(db, login, password)
    print(f"Password set for {login}")
