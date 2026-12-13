import json
import re
import threading
import time
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import FastAPI, Depends, HTTPException, Header, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import engine, Base, SessionLocal, get_db
from app.models.models import (
    ResCompany, HrDepartment, HrJob, HrEmployee, BiometricDevice,
    HrAttendance, HrLeaveType, HrLeaveAllocation, HrLeave, PublicHoliday, HrWorkEntry,
    HrPayslip, HrApplicant, HrExpense, HrTimesheet, HrFleetVehicle,
    HrSeparation, ChatterMessage, SystemSetting, SysUser, UserCredential,
)
from app.services.auth import MIN_LENGTH, find_account, make_token, save_password, user_from_header, verify_password
from app.services.pdf_export import generate_employee_resume_pdf
from app.services.seed import seed_database
from app.services.payroll_seed import seed_payroll_engine, seed_odoo_payroll_metadata, migrate_payroll_columns
from app.models import payroll_models  # noqa: F401
from app.routers.payroll_router import router as payroll_router
from app.routers.mail_router import router as mail_router
from app.services.mail import fetch_all
from app.services import notify
from app.services.statutory import COUNTRY_TEMPLATES, compute_country_payroll, compute_eosb
from app.services.rbac import (
    ROLE_LABELS,
    DEFAULT_ROLE_PERMISSIONS,
    DEFAULT_APPROVAL_WORKFLOWS,
    PERSONA_DIRECTORY,
    get_current_user,
    upgrade_rbac_for_payroll,
    get_json_setting,
    set_json_setting,
    get_rbac_config,
    get_approval_workflows,
    log_audit,
    push_notification,
    has_permission,
    can_access_record,
    require_permission,
)


DEFAULT_EMPLOYEE_BREAK_SETTINGS = {
    "break_types": [
        {
            "id": 1,
            "name": "Lunch Break",
            "code": "LUNCH_BREAK",
            "duration_minutes": 45,
            "description": "Standard scheduled lunch break",
            "is_active": True,
            "color": "amber",
        },
        {
            "id": 2,
            "name": "Tea / Short Break",
            "code": "SHORT_BREAK",
            "duration_minutes": 15,
            "description": "Morning or evening short refreshment break",
            "is_active": True,
            "color": "blue",
        },
        {
            "id": 3,
            "name": "Other Break",
            "code": "OTHER_BREAK",
            "duration_minutes": 20,
            "description": "Other temporary break check out (medical, personal, urgent)",
            "is_active": True,
            "color": "slate",
        },
    ],
    "employee_overrides": {},
}


def _get_break_settings(db: Session) -> dict:
    row = db.query(SystemSetting).filter(SystemSetting.key == "employee_break_settings").first()
    if not row:
        data = {
            "break_types": [dict(x) for x in DEFAULT_EMPLOYEE_BREAK_SETTINGS["break_types"]],
            "employee_overrides": {},
        }
        db.add(SystemSetting(key="employee_break_settings", value_json=json.dumps(data)))
        db.commit()
        return data
    try:
        data = json.loads(row.value_json or "{}")
    except Exception:
        data = {}
    if not isinstance(data.get("break_types"), list) or len(data["break_types"]) == 0:
        data["break_types"] = [dict(x) for x in DEFAULT_EMPLOYEE_BREAK_SETTINGS["break_types"]]
    data.setdefault("employee_overrides", {})
    return data


def _save_break_settings(db: Session, payload: dict) -> dict:
    return set_json_setting(db, "employee_break_settings", payload)


def _require_manager_break_access(db: Session, current_user: dict, action: str):
    if current_user.get("role_key") != "manager":
        raise HTTPException(
            status_code=403,
            detail="Only users with Manager role can create or edit Employee Break Settings.",
        )
    return require_permission(db, current_user, "break_settings", action)


def _fetch_mail_every_5_minutes(stop: threading.Event):
    while not stop.wait(300):
        with SessionLocal() as db:
            fetch_all(db)


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    migrate_payroll_columns(engine)
    with engine.begin() as conn:
        if "username" not in [r[1] for r in conn.execute(text("PRAGMA table_info(sys_user)")).fetchall()]:
            conn.execute(text("ALTER TABLE sys_user ADD COLUMN username VARCHAR(60)"))
    with engine.connect() as conn:
        cols = [r[1] for r in conn.execute(text("PRAGMA table_info(hr_employee)")).fetchall()]
        for cname, ctype in [
            ("avatar_url", "TEXT DEFAULT ''"),
            ("active_break_code", "VARCHAR(40) DEFAULT ''"),
            ("active_break_name", "VARCHAR(80) DEFAULT ''"),
            ("active_break_minutes", "INTEGER DEFAULT 0"),
            ("break_started_at", "VARCHAR(40) DEFAULT ''"),
            ("break_expected_end_at", "VARCHAR(40) DEFAULT ''"),
            ("active_break_att_id", "INTEGER DEFAULT 0"),
            ("break_reason", "VARCHAR(200) DEFAULT ''"),
        ]:
            if cname not in cols:
                conn.execute(text(f"ALTER TABLE hr_employee ADD COLUMN {cname} {ctype}"))
        att_cols = [r[1] for r in conn.execute(text("PRAGMA table_info(hr_attendance)")).fetchall()]
        for cname, ctype in [
            ("break_minutes", "INTEGER DEFAULT 0"),
            ("gps_coords", "VARCHAR(80) DEFAULT ''"),
            ("browser_info", "VARCHAR(120) DEFAULT ''"),
            ("ip_address", "VARCHAR(45) DEFAULT '127.0.0.1'"),
            ("validated", "BOOLEAN DEFAULT 0"),
            ("check_out_type", "VARCHAR(30) DEFAULT 'shift'"),
            ("break_type_code", "VARCHAR(40) DEFAULT ''"),
            ("break_type_name", "VARCHAR(80) DEFAULT ''"),
            ("allowed_break_minutes", "INTEGER DEFAULT 0"),
            ("break_started_at", "VARCHAR(40) DEFAULT ''"),
        ]:
            if cname not in att_cols:
                conn.execute(text(f"ALTER TABLE hr_attendance ADD COLUMN {cname} {ctype}"))
        conn.commit()
    db = SessionLocal()
    try:
        seed_database(db)
        if db.query(SystemSetting).filter(SystemSetting.key == "attendance_config").count() == 0:
            db.add(SystemSetting(key="attendance_config", value_json=json.dumps({
                "attendances_from_backend": True,
                "device_location_tracking": True,
                "take_pictures_on_checkin": False,
                "break_management": True,
                "self_attendance_edit": True,
                "single_check_in": False,
                "must_validate_attendances": False,
            })))
        if db.query(SysUser).count() == 0:
            db.add_all([
                SysUser(name="Group HR Director", email="admin@nexushrms.com", role="Administrator", company_name="Nexus Tech India Pvt Ltd", self_attendance_edit=True, portal_access=True),
                SysUser(name="Priya Nair", email="priya.nair@nexushrms.in", role="User", company_name="Nexus Tech India Pvt Ltd", self_attendance_edit=True, portal_access=True),
                SysUser(name="Amina Al-Balushi", email="amina@almaha-om.com", role="User", company_name="Al-Maha Horizons LLC", self_attendance_edit=True, portal_access=True),
                SysUser(name="Rohan Verma", email="rohan@riyadh-digital.sa", role="User", company_name="Riyadh Digital Systems Co.", self_attendance_edit=False, portal_access=False),
            ])
        db.commit()
        seed_payroll_engine(db)
        seed_odoo_payroll_metadata(db)
        upgrade_rbac_for_payroll(db)
        _get_break_settings(db)
    finally:
        db.close()
    stop = threading.Event()
    threading.Thread(target=_fetch_mail_every_5_minutes, args=(stop,), daemon=True).start()
    yield
    stop.set()


app = FastAPI(
    title="Enterprise Multi-Country HRMS API",
    version="1.0.0",
    description="Centralized Multi-Country HRMS REST API for Web Portal & Flutter Mobile App (India, Oman, Saudi Arabia, UAE)",
    lifespan=lifespan,
)

PUBLIC_REQUESTS = {
    ("GET", "/api/v1/health"),
    ("GET", "/api/v1/public/jobs"),
    ("POST", "/api/v1/auth/login"),
    ("POST", "/api/v1/auth/forgot-password"),
    ("POST", "/api/v1/auth/reset-password"),
    ("POST", "/api/v1/recruitment/applicants"),
}


@app.middleware("http")
async def require_sign_in(request: Request, call_next):
    """Every API call needs a signed token, apart from the few public ones."""
    path, method = request.url.path, request.method
    if not path.startswith("/api/") or method == "OPTIONS" or (method, path) in PUBLIC_REQUESTS:
        return await call_next(request)
    with SessionLocal() as db:
        user = user_from_header(db, request.headers.get("authorization"))
    if not user:
        return JSONResponse({"detail": "Please sign in again"}, status_code=401)
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(mail_router, prefix="/api/v1")
app.include_router(payroll_router, prefix="/api/v1/payroll")
app.include_router(payroll_router, prefix="/api/payroll")


def to_dict(obj):
    return {c.name: getattr(obj, c.name) for c in obj.__table__.columns}


def add_chatter(db: Session, model_name: str, res_id: int, author: str, body: str, msg_type: str = "notification"):
    db.add(ChatterMessage(model_name=model_name, res_id=res_id, author=author, body=body, message_type=msg_type))
    db.commit()


# --- Schemas ---
class LoginRequest(BaseModel):
    email: str
    password: str


class CompanyCreate(BaseModel):
    name: str
    country_code: str
    registration_no: Optional[str] = ""
    currency: Optional[str] = None
    timezone: Optional[str] = None
    details: Optional[dict] = None


class EmployeeCreate(BaseModel):
    name: str
    employee_code: Optional[str] = None
    job_title: str = "Software Engineer"
    work_email: str = ""
    mobile_phone: str = ""
    company_id: int = 1
    department_name: str = "Engineering & Platform"
    branch: str = "Main Office"
    work_location_type: str = "office"
    nationality: str = ""
    is_national: bool = True
    identification_id: str = ""
    wage: float = 50000.0
    allowances: float = 15000.0
    bank_iban: str = ""


class PunchRequest(BaseModel):
    employee_id: int = 0
    user_email: str = ""
    user_name: str = ""
    mode: str = "systray"  # mobile_app, biometric, web_kiosk, systray
    location_name: str = "Main Office"
    gps_coords: str = ""
    browser_info: str = ""
    break_minutes: int = 0
    punch_type: str = "shift"  # shift | break
    break_code: str = ""
    break_name: str = ""
    break_reason: str = ""


class BreakOptionPayload(BaseModel):
    name: str
    code: str = ""
    duration_minutes: int = 15
    description: str = ""
    is_active: bool = True
    color: str = "amber"


class EmployeeBreakOverridePayload(BaseModel):
    overrides: dict = {}


class LeaveCreate(BaseModel):
    employee_id: int
    leave_type_name: str
    date_from: str
    date_to: str
    number_of_days: float = 1.0
    half_day: bool = False
    reason: str = ""


class LeaveAction(BaseModel):
    action: str  # validate1, validate, refuse, cancel
    remark: str = ""


class PayrollRunRequest(BaseModel):
    country_code: str = "ALL"
    period_label: str = "2026-12"


class ApplicantCreate(BaseModel):
    partner_name: str
    email_from: str = ""
    phone: str = ""
    job_name: str
    company_id: int = 1
    salary_expected: float = 0.0
    source: str = "Website Careers"


class ExpenseCreate(BaseModel):
    employee_id: int
    name: str
    category: str = "Travel & Accommodation"
    total_amount: float
    date: str


class TimesheetCreate(BaseModel):
    employee_id: int
    project_name: str
    task_name: str
    date: str
    unit_amount: float
    description: str = ""


class SeparationCreate(BaseModel):
    employee_id: int
    resignation_date: str
    last_working_day: str
    years_of_service: float = 2.0
    leave_encashment: float = 0.0
    loan_deduction: float = 0.0


class ChatterCreate(BaseModel):
    model_name: str
    res_id: int
    author: str = "HR Administrator"
    body: str
    message_type: str = "comment"


# --- Endpoints ---
@app.get("/api/v1/health")
def health():
    return {"status": "ok", "service": "enterprise-hrms-api", "version": "1.0.0"}


_failed_logins: dict = {}
LOCK_AFTER, LOCK_SECONDS = 5, 900


@app.post("/api/v1/auth/login")
def login(req: LoginRequest, db: Session = Depends(get_db)):
    email = req.email.lower().strip()
    # Count wrong tries per account, whichever of its names was typed.
    email = (find_account(db, email) or {}).get("email", email)
    recent = [t for t in _failed_logins.get(email, []) if time.time() - t < LOCK_SECONDS]
    if len(recent) >= LOCK_AFTER:
        raise HTTPException(429, "Too many wrong passwords. Try again in 15 minutes.")
    base = find_account(db, email)
    email = base["email"] if base else email
    credential = db.get(UserCredential, email)
    if not base or not credential or not verify_password(req.password, credential.password_hash):
        _failed_logins[email] = recent + [time.time()]
        raise HTTPException(401, "Wrong login or password")
    _failed_logins.pop(email, None)
    rbac = get_rbac_config(db)
    role_cfg = rbac.get(base["role_key"], DEFAULT_ROLE_PERMISSIONS["employee"])
    user = {
        **base,
        "email": email,
        "dashboard_type": role_cfg.get("dashboard_type", base["role_key"]),
        "allowed_modules": role_cfg.get("allowed_modules", ["home"]),
        "permissions": role_cfg.get("modules", {}),
        "scope": role_cfg.get("scope", "own"),
    }
    log_audit(db, user, "LOGIN", "auth", record_id=str(user["employee_id"]), new_val=user["role"])
    token = make_token(email, credential.password_hash)
    notify.signed_in(db, email)
    return {"access_token": token, "token_type": "bearer", "user": user}


class ChangePassword(BaseModel):
    current_password: str
    new_password: str


class SetPassword(BaseModel):
    email: str
    password: str


def _check_length(password: str):
    if len(password) < MIN_LENGTH:
        raise HTTPException(400, f"Use at least {MIN_LENGTH} characters")


@app.post("/api/v1/auth/change-password")
def change_password(req: ChangePassword, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    email = current_user["email"]
    credential = db.get(UserCredential, email)
    if not verify_password(req.current_password, credential.password_hash):
        raise HTTPException(400, "Current password is wrong")
    _check_length(req.new_password)
    save_password(db, email, req.new_password)
    log_audit(db, current_user, "CHANGE_PASSWORD", "auth")
    return {"access_token": make_token(email, db.get(UserCredential, email).password_hash)}


@app.post("/api/v1/auth/set-password")
def set_password(req: SetPassword, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    if current_user["role_key"] not in ("system_admin", "hr_admin"):
        raise HTTPException(403, "Only an administrator can set passwords")
    account = find_account(db, req.email)
    if not account:
        raise HTTPException(404, "No active account with that login")
    if account["role_key"] == "system_admin" and current_user["role_key"] != "system_admin":
        raise HTTPException(403, "Only a system administrator can set this password")
    _check_length(req.password)
    save_password(db, account["email"], req.password)
    log_audit(db, current_user, "SET_PASSWORD", "auth", new_val=account["email"])
    return {"ok": True}


@app.get("/api/v1/public/jobs")
def public_jobs(db: Session = Depends(get_db)):
    """The careers page: published openings only."""
    return {"jobs": [to_dict(j) for j in db.query(HrJob).filter(HrJob.is_published == True).all()]}


@app.get("/api/v1/bootstrap")
def bootstrap(country: str = "ALL", current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    companies = [to_dict(c) for c in db.query(ResCompany).all()]
    all_emps = [to_dict(e) for e in db.query(HrEmployee).all()]
    role_key = current_user.get("role_key", "hr_admin")
    emp_id = current_user.get("employee_id", 0)

    emp_q = db.query(HrEmployee)
    att_q = db.query(HrAttendance)
    leave_q = db.query(HrLeave)
    slip_q = db.query(HrPayslip)
    app_q = db.query(HrApplicant)
    exp_q = db.query(HrExpense)
    ts_q = db.query(HrTimesheet)

    if country != "ALL":
        emp_q = emp_q.filter(HrEmployee.country_code == country)
        att_q = att_q.filter(HrAttendance.country_code == country)
        leave_q = leave_q.filter(HrLeave.country_code == country)
        slip_q = slip_q.filter(HrPayslip.country_code == country)
        app_q = app_q.filter(HrApplicant.country_code == country)

    employees = [to_dict(e) for e in emp_q.all()]
    attendances = [to_dict(a) for a in att_q.order_by(HrAttendance.id.desc()).all()]
    leaves = [to_dict(l) for l in leave_q.order_by(HrLeave.id.desc()).all()]
    payslips = [to_dict(p) for p in slip_q.order_by(HrPayslip.id.desc()).all()]
    applicants = [to_dict(a) for a in app_q.all()]
    expenses = [to_dict(x) for x in exp_q.order_by(HrExpense.id.desc()).all()]
    timesheets = [to_dict(t) for t in ts_q.order_by(HrTimesheet.id.desc()).all()]

    # Enforce data-level scoping for Employee and Manager roles
    if role_key == "employee":
        employees = [e for e in employees if e["id"] == emp_id]
        attendances = [a for a in attendances if a["employee_id"] == emp_id]
        leaves = [l for l in leaves if l["employee_id"] == emp_id]
        payslips = [p for p in payslips if p["employee_id"] == emp_id]
        expenses = [x for x in expenses if x["employee_id"] == emp_id]
        timesheets = [t for t in timesheets if t["employee_id"] == emp_id]
        applicants = []
    elif role_key == "manager":
        me = next((e for e in all_emps if e["id"] == emp_id), None)
        my_name = me["name"] if me else ""
        my_dept = me["department_name"] if me else ""
        team_ids = {e["id"] for e in all_emps if e["id"] == emp_id or e.get("manager_name") == my_name or e.get("department_name") == my_dept}
        employees = [e for e in employees if e["id"] in team_ids]
        attendances = [a for a in attendances if a["employee_id"] in team_ids]
        leaves = [l for l in leaves if l["employee_id"] in team_ids]
        expenses = [x for x in expenses if x["employee_id"] in team_ids]
        timesheets = [t for t in timesheets if t["employee_id"] in team_ids]
        payslips = []
    elif role_key == "system_admin":
        payslips = []

    setting_row = db.query(SystemSetting).filter(SystemSetting.key == "attendance_config").first()
    att_settings = json.loads(setting_row.value_json) if setting_row else {}
    all_notifs = get_json_setting(db, "notifications", [])
    scoped_notifs = [
        n for n in all_notifs
        if role_key in n.get("target_roles", []) or (n.get("employee_id") and n.get("employee_id") == emp_id)
    ]
    corrections = get_json_setting(db, "attendance_corrections", [])
    if role_key == "employee":
        corrections = [c for c in corrections if c.get("employee_id") == emp_id]

    current_emp_dict = None
    current_atts = []
    if emp_id and emp_id > 0:
        cur_emp_obj = db.query(HrEmployee).filter(HrEmployee.id == emp_id).first()
        if cur_emp_obj:
            current_emp_dict = to_dict(cur_emp_obj)
            current_atts = [
                to_dict(a)
                for a in db.query(HrAttendance)
                .filter(HrAttendance.employee_id == emp_id)
                .order_by(HrAttendance.id.desc())
                .limit(20)
                .all()
            ]
    if not current_emp_dict:
        virt = _get_virtual_user_profile(db, current_user.get("email", ""), current_user.get("name", "User"))
        current_emp_dict = {k: v for k, v in virt.items() if k != "sessions"}
        current_atts = virt.get("sessions", [])[:20]

    return {
        "companies": companies,
        "departments": [to_dict(d) for d in db.query(HrDepartment).all()],
        "jobs": [to_dict(j) for j in db.query(HrJob).all()],
        "employees": employees,
        "current_employee": current_emp_dict,
        "current_attendances": current_atts,
        "devices": [to_dict(d) for d in db.query(BiometricDevice).all()],
        "attendances": attendances,
        "attendance_corrections": corrections,
        "leave_types": [to_dict(lt) for lt in db.query(HrLeaveType).all()],
        "leave_allocations": [to_dict(la) for la in db.query(HrLeaveAllocation).all()],
        "leaves": leaves,
        "holidays": [to_dict(h) for h in db.query(PublicHoliday).all()],
        "work_entries": [to_dict(w) for w in db.query(HrWorkEntry).all()],
        "payslips": payslips,
        "applicants": applicants,
        "expenses": expenses,
        "timesheets": timesheets,
        "fleet": [to_dict(f) for f in db.query(HrFleetVehicle).all()],
        "separations": [to_dict(s) for s in db.query(HrSeparation).all()],
        "users": [to_dict(u) for u in db.query(SysUser).all()],
        "settings": att_settings,
        "break_settings": _get_break_settings(db),
        "server_now_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "rbac_config": get_rbac_config(db),
        "approval_workflows": get_approval_workflows(db),
        "notifications": scoped_notifs[:25],
        "audit_logs": get_json_setting(db, "audit_logs", [])[:50] if role_key in ("system_admin", "hr_admin") else [],
        "country_templates": COUNTRY_TEMPLATES,
        "kpis": {
            "total_employees": sum(1 for e in employees if e.get("active", True) is not False),
            "present_today": sum(1 for e in employees if e.get("active", True) is not False and e["attendance_state"] == "present"),
            "pending_leaves": sum(1 for l in leaves if l["state"] in ("confirm", "validate1")),
            "total_payslips": len(payslips),
            "open_applicants": len(applicants),
        },
    }


@app.post("/api/v1/companies")
def create_company(req: CompanyCreate, db: Session = Depends(get_db)):
    tpl = COUNTRY_TEMPLATES.get(req.country_code)
    if not tpl:
        raise HTTPException(400, "Unsupported country code")
    statutory = dict(tpl["statutory_rules"])
    if req.details:
        statutory["company_details"] = req.details
    comp = ResCompany(
        name=req.name,
        country_code=req.country_code,
        country_name=tpl["country_name"],
        currency=req.currency or tpl["currency"],
        timezone=req.timezone or tpl["timezone"],
        registration_no=req.registration_no or f"{req.country_code}-REG-NEW",
        statutory_config_json=json.dumps(statutory),
        config_status="draft",  # Per Section 13: subject to administrator review before activation
    )
    db.add(comp)
    db.commit()
    db.refresh(comp)
    add_chatter(db, "res.company", comp.id, "Auto-Country Engine", f"Draft configuration generated for {tpl['country_name']} ({comp.currency}, {comp.timezone}). Awaiting admin activation.")
    return to_dict(comp)


@app.patch("/api/v1/companies/{company_id}")
def update_company(company_id: int, payload: dict, db: Session = Depends(get_db)):
    comp = db.query(ResCompany).filter(ResCompany.id == company_id).first()
    if not comp:
        raise HTTPException(404, "Company not found")
    if "name" in payload and payload["name"]:
        comp.name = payload["name"]
    if "country_code" in payload and payload["country_code"] in COUNTRY_TEMPLATES:
        comp.country_code = payload["country_code"]
        comp.country_name = COUNTRY_TEMPLATES[payload["country_code"]]["country_name"]
    if "currency" in payload and payload["currency"]:
        comp.currency = payload["currency"]
    if "timezone" in payload and payload["timezone"]:
        comp.timezone = payload["timezone"]
    if "registration_no" in payload:
        comp.registration_no = payload["registration_no"]
    if "details" in payload and isinstance(payload["details"], dict):
        curr_stat = json.loads(comp.statutory_config_json or "{}")
        curr_stat["company_details"] = payload["details"]
        comp.statutory_config_json = json.dumps(curr_stat)
    db.commit()
    db.refresh(comp)
    if company_id == 1:
        rules_cfg = get_json_setting(db, "salary_rules_settings", {})
        if isinstance(rules_cfg, dict) and rules_cfg.get("sync_company_master", True):
            if "name" in payload and payload["name"]:
                rules_cfg["company_display_name"] = payload["name"]
            if "details" in payload and isinstance(payload["details"], dict):
                det_p = payload["details"]
                if "logo_data_url" in det_p:
                    rules_cfg["company_logo_data_url"] = det_p.get("logo_data_url") or ""
                if "signature_data_url" in det_p:
                    rules_cfg["signature_data_url"] = det_p.get("signature_data_url") or ""
            set_json_setting(db, "salary_rules_settings", rules_cfg)
    return to_dict(comp)


@app.patch("/api/v1/companies/{company_id}/activate")
def activate_company(company_id: int, db: Session = Depends(get_db)):
    comp = db.query(ResCompany).filter(ResCompany.id == company_id).first()
    if not comp:
        raise HTTPException(404, "Company not found")
    comp.config_status = "active"
    db.commit()
    return to_dict(comp)


def _next_employee_code(db: Session, country_code: str):
    """Counting rows repeats a code after a deletion, so skip the codes already taken."""
    number = db.query(HrEmployee).count() + 1
    while db.query(HrEmployee).filter(HrEmployee.employee_code == f"{country_code}-{number:03d}").first():
        number += 1
    return number, f"{country_code}-{number:03d}"


@app.post("/api/v1/employees")
def create_employee(req: EmployeeCreate, db: Session = Depends(get_db)):
    comp = db.query(ResCompany).filter(ResCompany.id == req.company_id).first()
    if not comp:
        raise HTTPException(404, "Company not found")
    count, free_code = _next_employee_code(db, comp.country_code)
    code = (req.employee_code or "").strip() or free_code
    if db.query(HrEmployee).filter(HrEmployee.employee_code == code).first():
        raise HTTPException(400, f"Employee code '{code}' already exists")
    emp = HrEmployee(
        employee_code=code,
        name=req.name,
        job_title=req.job_title,
        work_email=req.work_email or f"{req.name.lower().replace(' ', '.')}@nexushrms.com",
        mobile_phone=req.mobile_phone,
        company_id=comp.id,
        country_code=comp.country_code,
        branch=req.branch,
        department_name=req.department_name,
        work_location_type=req.work_location_type,
        nationality=req.nationality or comp.country_name,
        is_national=req.is_national,
        identification_id=req.identification_id,
        wage=req.wage,
        allowances=req.allowances,
        bank_iban=req.bank_iban,
        biometric_id=f"BIO-{1000 + count}",
    )
    db.add(emp)
    db.commit()
    db.refresh(emp)
    add_chatter(db, "hr.employee", emp.id, "HR Administrator", f"Onboarded {emp.name} ({emp.employee_code}) in {comp.name}.")
    return to_dict(emp)


def _resolve_break_choice(break_cfg: dict, req: PunchRequest, override_key: str):
    req_code = (req.break_code or "").upper().strip()
    active_breaks = [b for b in break_cfg.get("break_types", []) if b.get("is_active", True)]
    matched = next(
        (
            b for b in active_breaks
            if (req_code and str(b.get("code", "")).upper() == req_code)
            or (req.break_name and str(b.get("name", "")).lower() == req.break_name.strip().lower())
        ),
        None,
    )
    if not matched:
        if req_code:
            raise HTTPException(400, f"Selected break option '{req.break_code}' is unavailable or inactive.")
        if not active_breaks:
            raise HTTPException(400, "No active break options configured in Break Checkout Settings.")
        matched = active_breaks[0]

    b_code = str(matched["code"]).upper()
    b_name = matched["name"]
    emp_overrides = (break_cfg.get("employee_overrides") or {}).get(override_key, {})
    allowed_mins = max(1, int(emp_overrides.get(b_code) or matched.get("duration_minutes") or 15))
    return b_code, b_name, allowed_mins


def _get_virtual_user_profile(db: Session, email: str, name: str) -> dict:
    key = (email or "system@nexushrms.com").lower().strip()
    all_states = get_json_setting(db, "user_systray_states", {})
    if key not in all_states:
        all_states[key] = {
            "id": 0,
            "employee_code": "USER",
            "name": name or key.split("@")[0].title(),
            "attendance_state": "present",
            "active_break_code": "",
            "active_break_name": "",
            "active_break_minutes": 0,
            "break_started_at": "",
            "break_expected_end_at": "",
            "break_reason": "",
            "sessions": [],
        }
        set_json_setting(db, "user_systray_states", all_states)
    return all_states[key]


def _punch_virtual_user(db: Session, req: PunchRequest, break_cfg: dict, now_str: str, now_utc: datetime, now_utc_str: str) -> dict:
    key = (req.user_email or "system@nexushrms.com").lower().strip()
    all_states = get_json_setting(db, "user_systray_states", {})
    st = all_states.get(key) or _get_virtual_user_profile(db, key, req.user_name)
    sessions = st.setdefault("sessions", [])

    if st.get("attendance_state") == "on_break":
        actual_break_mins = 0
        if st.get("break_started_at"):
            try:
                dt_start = datetime.strptime(st["break_started_at"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
                secs = max(0.0, (now_utc - dt_start).total_seconds())
                actual_break_mins = max(1, round(secs / 60.0)) if secs >= 30 else 0
            except Exception:
                actual_break_mins = int(st.get("active_break_minutes", 0) or 0)
        if sessions:
            sessions[0]["break_minutes"] = int(sessions[0].get("break_minutes", 0) or 0) + actual_break_mins
        resumed = st.get("active_break_name") or "Break"
        st.update({
            "attendance_state": "present",
            "active_break_code": "",
            "active_break_name": "",
            "active_break_minutes": 0,
            "break_started_at": "",
            "break_expected_end_at": "",
            "break_reason": "",
        })
        all_states[key] = st
        set_json_setting(db, "user_systray_states", all_states)
        return {
            "action": "check_in",
            "resumed_from_break": True,
            "break_name": resumed,
            "actual_break_minutes": actual_break_mins,
            "employee": st["name"],
            "time": now_str,
            "server_now_utc": now_utc_str,
        }

    if st.get("attendance_state") == "present":
        if req.punch_type == "break":
            b_code, b_name, allowed_mins = _resolve_break_choice(break_cfg, req, f"user:{key}")
            expected_end_utc = now_utc + timedelta(minutes=allowed_mins)
            st.update({
                "attendance_state": "on_break",
                "active_break_code": b_code,
                "active_break_name": b_name,
                "active_break_minutes": allowed_mins,
                "break_started_at": now_utc_str,
                "break_expected_end_at": expected_end_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "break_reason": (req.break_reason or "").strip()[:200],
            })
            sessions.insert(0, {
                "id": len(sessions) + 1,
                "check_in": now_str,
                "check_out": now_str,
                "check_out_type": "break",
                "break_type_name": b_name,
                "worked_hours": 0.0,
                "break_minutes": 0,
            })
            all_states[key] = st
            set_json_setting(db, "user_systray_states", all_states)
            return {
                "action": "break_check_out",
                "employee": st["name"],
                "time": now_str,
                "break_code": b_code,
                "break_name": b_name,
                "allowed_minutes": allowed_mins,
                "break_started_at": st["break_started_at"],
                "break_expected_end_at": st["break_expected_end_at"],
                "server_now_utc": now_utc_str,
                "worked_hours": 0.0,
            }

        st.update({
            "attendance_state": "out_of_working_hour",
            "active_break_code": "",
            "active_break_name": "",
            "active_break_minutes": 0,
            "break_started_at": "",
            "break_expected_end_at": "",
            "break_reason": "",
        })
        all_states[key] = st
        set_json_setting(db, "user_systray_states", all_states)
        return {"action": "check_out", "employee": st["name"], "time": now_str, "worked_hours": 0.0, "server_now_utc": now_utc_str}

    st.update({
        "attendance_state": "present",
        "active_break_code": "",
        "active_break_name": "",
        "active_break_minutes": 0,
        "break_started_at": "",
        "break_expected_end_at": "",
        "break_reason": "",
    })
    all_states[key] = st
    set_json_setting(db, "user_systray_states", all_states)
    return {"action": "check_in", "employee": st["name"], "time": now_str, "server_now_utc": now_utc_str}


@app.post("/api/v1/attendance/punch")
def punch_attendance(req: PunchRequest, db: Session = Depends(get_db)):
    break_cfg = _get_break_settings(db)
    now_local = datetime.now()
    now_str = now_local.strftime("%Y-%m-%d %H:%M:%S")
    now_utc = datetime.now(timezone.utc)
    now_utc_str = now_utc.strftime("%Y-%m-%dT%H:%M:%SZ")

    if not req.employee_id or req.employee_id <= 0:
        return _punch_virtual_user(db, req, break_cfg, now_str, now_utc, now_utc_str)

    emp = db.query(HrEmployee).filter(HrEmployee.id == req.employee_id).first()
    if not emp:
        raise HTTPException(404, "Employee not found")

    open_att = (
        db.query(HrAttendance)
        .filter(HrAttendance.employee_id == emp.id, HrAttendance.check_out == "")
        .order_by(HrAttendance.id.desc())
        .first()
    )

    if emp.attendance_state == "on_break":
        actual_break_mins = 0
        if getattr(emp, "break_started_at", ""):
            try:
                dt_start = datetime.strptime(emp.break_started_at, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
                secs = max(0.0, (now_utc - dt_start).total_seconds())
                actual_break_mins = max(1, round(secs / 60.0)) if secs >= 30 else 0
            except Exception:
                actual_break_mins = int(getattr(emp, "active_break_minutes", 0) or 0)
        if getattr(emp, "active_break_att_id", 0):
            prev_att = db.query(HrAttendance).filter(HrAttendance.id == emp.active_break_att_id).first()
            if prev_att:
                prev_att.break_minutes = int(prev_att.break_minutes or 0) + actual_break_mins
        resumed_break = emp.active_break_name or emp.active_break_code or "Break"
        emp.active_break_code = ""
        emp.active_break_name = ""
        emp.active_break_minutes = 0
        emp.break_started_at = ""
        emp.break_expected_end_at = ""
        emp.active_break_att_id = 0
        emp.break_reason = ""
        emp.attendance_state = "present"
        att = HrAttendance(
            employee_id=emp.id,
            employee_name=emp.name,
            country_code=emp.country_code,
            check_in=now_str,
            in_mode=req.mode,
            location_name=req.location_name,
            gps_coords=req.gps_coords,
            browser_info=req.browser_info,
            break_type_name=f"Resumed from {resumed_break}",
        )
        db.add(att)
        db.commit()
        return {
            "action": "check_in",
            "resumed_from_break": True,
            "break_name": resumed_break,
            "actual_break_minutes": actual_break_mins,
            "employee": emp.name,
            "time": now_str,
            "server_now_utc": now_utc_str,
        }

    if emp.attendance_state == "present":
        if req.punch_type == "break":
            b_code, b_name, allowed_mins = _resolve_break_choice(break_cfg, req, str(emp.id))
            hrs = 0.0
            if open_att:
                open_att.check_out = now_str
                open_att.check_out_type = "break"
                open_att.break_type_code = b_code
                open_att.break_type_name = b_name
                open_att.allowed_break_minutes = allowed_mins
                open_att.break_started_at = now_utc_str
                try:
                    dt_in = datetime.strptime(open_att.check_in, "%Y-%m-%d %H:%M:%S")
                    dt_out = datetime.strptime(now_str, "%Y-%m-%d %H:%M:%S")
                    hrs = max(0.05, round((dt_out - dt_in).total_seconds() / 3600.0, 2))
                except Exception:
                    hrs = 0.25
                open_att.worked_hours = hrs
                db.add(HrWorkEntry(
                    employee_id=emp.id,
                    employee_name=emp.name,
                    name=f"Work Session (Before {b_name})",
                    work_entry_type="WORK100",
                    date_start=open_att.check_in,
                    date_stop=now_str,
                    duration_hours=hrs,
                    state="draft",
                ))
                closed_att = open_att
            else:
                closed_att = HrAttendance(
                    employee_id=emp.id,
                    employee_name=emp.name,
                    country_code=emp.country_code,
                    check_in=now_str,
                    check_out=now_str,
                    worked_hours=0.0,
                    in_mode=req.mode,
                    location_name=req.location_name,
                    gps_coords=req.gps_coords,
                    browser_info=req.browser_info,
                    check_out_type="break",
                    break_type_code=b_code,
                    break_type_name=b_name,
                    allowed_break_minutes=allowed_mins,
                    break_started_at=now_utc_str,
                )
                db.add(closed_att)
                db.flush()

            expected_end_utc = now_utc + timedelta(minutes=allowed_mins)
            emp.attendance_state = "on_break"
            emp.active_break_code = b_code
            emp.active_break_name = b_name
            emp.active_break_minutes = allowed_mins
            emp.break_started_at = now_utc_str
            emp.break_expected_end_at = expected_end_utc.strftime("%Y-%m-%dT%H:%M:%SZ")
            emp.active_break_att_id = closed_att.id
            emp.break_reason = (req.break_reason or "").strip()[:200]
            db.commit()
            return {
                "action": "break_check_out",
                "employee": emp.name,
                "time": now_str,
                "break_code": b_code,
                "break_name": b_name,
                "allowed_minutes": allowed_mins,
                "break_started_at": emp.break_started_at,
                "break_expected_end_at": emp.break_expected_end_at,
                "server_now_utc": now_utc_str,
                "worked_hours": hrs,
            }

        if open_att:
            open_att.check_out = now_str
            open_att.check_out_type = "shift"
            open_att.break_minutes = req.break_minutes
            try:
                dt_in = datetime.strptime(open_att.check_in, "%Y-%m-%d %H:%M:%S")
                dt_out = datetime.strptime(now_str, "%Y-%m-%d %H:%M:%S")
                hrs = max(0.05, round((dt_out - dt_in).total_seconds() / 3600.0 - (req.break_minutes / 60.0), 2))
            except Exception:
                hrs = 8.0
            open_att.worked_hours = hrs
            open_att.overtime_hours = max(0.0, round(hrs - 8.0, 2))
            db.add(HrWorkEntry(employee_id=emp.id, employee_name=emp.name, name="Attendance Work Entry", work_entry_type="WORK100", date_start=open_att.check_in, date_stop=now_str, duration_hours=hrs, state="draft"))
        else:
            hrs = 0.0
        emp.attendance_state = "out_of_working_hour"
        emp.active_break_code = ""
        emp.active_break_name = ""
        emp.active_break_minutes = 0
        emp.break_started_at = ""
        emp.break_expected_end_at = ""
        emp.active_break_att_id = 0
        emp.break_reason = ""
        db.commit()
        return {"action": "check_out", "employee": emp.name, "time": now_str, "worked_hours": hrs, "server_now_utc": now_utc_str}
    else:
        att = HrAttendance(
            employee_id=emp.id, employee_name=emp.name, country_code=emp.country_code,
            check_in=now_str, in_mode=req.mode, location_name=req.location_name,
            gps_coords=req.gps_coords, browser_info=req.browser_info,
        )
        emp.attendance_state = "present"
        emp.active_break_code = ""
        emp.active_break_name = ""
        emp.active_break_minutes = 0
        emp.break_started_at = ""
        emp.break_expected_end_at = ""
        emp.active_break_att_id = 0
        emp.break_reason = ""
        db.add(att)
        db.commit()
        return {"action": "check_in", "employee": emp.name, "time": now_str, "server_now_utc": now_utc_str}


@app.get("/api/v1/employee-break-settings")
def get_employee_break_settings(current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    cfg = _get_break_settings(db)
    return {
        "break_types": cfg.get("break_types", []),
        "employee_overrides": cfg.get("employee_overrides", {}),
        "can_manage": current_user.get("role_key") == "manager",
    }


@app.post("/api/v1/employee-break-settings/breaks")
def create_employee_break_option(
    payload: BreakOptionPayload,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_manager_break_access(db, current_user, "create")
    name = (payload.name or "").strip()
    if not name:
        raise HTTPException(400, "Break option name is required.")
    duration = int(payload.duration_minutes or 0)
    if duration < 1 or duration > 480:
        raise HTTPException(400, "Break duration must be between 1 and 480 minutes.")
    cfg = _get_break_settings(db)
    breaks = cfg.get("break_types", [])
    raw_code = (payload.code or name).upper().strip()
    code = re.sub(r"[^A-Z0-9]+", "_", raw_code).strip("_") or f"BREAK_{len(breaks) + 1}"
    if any(str(b.get("code", "")).upper() == code for b in breaks):
        code = f"{code}_{len(breaks) + 1}"
    next_id = max((int(b.get("id", 0)) for b in breaks), default=0) + 1
    new_item = {
        "id": next_id,
        "name": name,
        "code": code,
        "duration_minutes": duration,
        "description": (payload.description or "").strip(),
        "is_active": bool(payload.is_active),
        "color": payload.color or "amber",
    }
    breaks.append(new_item)
    cfg["break_types"] = breaks
    saved = _save_break_settings(db, cfg)
    log_audit(db, current_user, "CREATE_BREAK_OPTION", "employee_break_settings", record_id=str(next_id), new_val=f"{name} ({duration}m)")
    return {"item": new_item, **saved, "can_manage": True}


@app.put("/api/v1/employee-break-settings/breaks/{break_id}")
def update_employee_break_option(
    break_id: int,
    payload: BreakOptionPayload,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_manager_break_access(db, current_user, "edit")
    name = (payload.name or "").strip()
    if not name:
        raise HTTPException(400, "Break option name is required.")
    duration = int(payload.duration_minutes or 0)
    if duration < 1 or duration > 480:
        raise HTTPException(400, "Break duration must be between 1 and 480 minutes.")
    cfg = _get_break_settings(db)
    breaks = cfg.get("break_types", [])
    target = next((b for b in breaks if int(b.get("id", 0)) == break_id), None)
    if not target:
        raise HTTPException(404, "Break option not found.")
    prev = f"{target.get('name')} ({target.get('duration_minutes')}m)"
    target["name"] = name
    target["duration_minutes"] = duration
    target["description"] = (payload.description or "").strip()
    target["is_active"] = bool(payload.is_active)
    target["color"] = payload.color or target.get("color", "amber")
    saved = _save_break_settings(db, cfg)
    log_audit(db, current_user, "UPDATE_BREAK_OPTION", "employee_break_settings", record_id=str(break_id), prev_val=prev, new_val=f"{name} ({duration}m)")
    return {"item": target, **saved, "can_manage": True}


@app.delete("/api/v1/employee-break-settings/breaks/{break_id}")
def delete_employee_break_option(
    break_id: int,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_manager_break_access(db, current_user, "delete")
    cfg = _get_break_settings(db)
    breaks = cfg.get("break_types", [])
    target = next((b for b in breaks if int(b.get("id", 0)) == break_id), None)
    if not target:
        raise HTTPException(404, "Break option not found.")
    remaining = [b for b in breaks if int(b.get("id", 0)) != break_id]
    if not any(b.get("is_active", True) for b in remaining):
        raise HTTPException(400, "At least one active break option must remain configured.")
    cfg["break_types"] = remaining
    saved = _save_break_settings(db, cfg)
    log_audit(db, current_user, "DELETE_BREAK_OPTION", "employee_break_settings", record_id=str(break_id), prev_val=str(target.get("name")))
    return {**saved, "can_manage": True}


@app.put("/api/v1/employee-break-settings/employee-overrides/{emp_id}")
def update_employee_break_overrides(
    emp_id: int,
    payload: EmployeeBreakOverridePayload,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_manager_break_access(db, current_user, "edit")
    emp = db.query(HrEmployee).filter(HrEmployee.id == emp_id).first()
    if not emp:
        raise HTTPException(404, "Employee not found.")
    cfg = _get_break_settings(db)
    overrides = cfg.setdefault("employee_overrides", {})
    clean_map = {}
    for code, mins in (payload.overrides or {}).items():
        if mins is None or mins == "":
            continue
        m_int = int(mins)
        if m_int < 1 or m_int > 480:
            raise HTTPException(400, f"Override for {code} must be between 1 and 480 minutes.")
        clean_map[str(code).upper().strip()] = m_int
    if clean_map:
        overrides[str(emp_id)] = clean_map
    else:
        overrides.pop(str(emp_id), None)
    saved = _save_break_settings(db, cfg)
    log_audit(db, current_user, "UPDATE_EMP_BREAK_OVERRIDE", "employee_break_settings", record_id=str(emp_id), new_val=json.dumps(clean_map))
    return {**saved, "can_manage": True}


@app.put("/api/v1/attendance/{att_id}")
def update_attendance(att_id: int, payload: dict, db: Session = Depends(get_db)):
    att = db.query(HrAttendance).filter(HrAttendance.id == att_id).first()
    if not att:
        raise HTTPException(404, "Attendance record not found")
    if att.validated:
        raise HTTPException(400, "Validated attendances can no longer be modified.")
    for k in ("check_in", "check_out", "break_minutes", "location_name"):
        if k in payload:
            setattr(att, k, payload[k])
    if att.check_in and att.check_out:
        try:
            dt_in = datetime.strptime(att.check_in, "%Y-%m-%d %H:%M:%S")
            dt_out = datetime.strptime(att.check_out, "%Y-%m-%d %H:%M:%S")
            att.worked_hours = max(0.0, round((dt_out - dt_in).total_seconds() / 3600.0 - (int(att.break_minutes or 0) / 60.0), 2))
        except Exception:
            pass
    db.commit()
    return to_dict(att)


@app.post("/api/v1/devices/{device_id}/sync")
def sync_device(device_id: int, db: Session = Depends(get_db)):
    dev = db.query(BiometricDevice).filter(BiometricDevice.id == device_id).first()
    if not dev:
        raise HTTPException(404, "Device not found")
    dev.status = "online"
    dev.last_sync = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    dev.total_punches += 14
    db.commit()
    return to_dict(dev)


@app.post("/api/v1/leaves")
def create_leave(req: LeaveCreate, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    require_permission(db, current_user, "timeoff", "create")
    emp = db.query(HrEmployee).filter(HrEmployee.id == req.employee_id).first()
    if not emp:
        raise HTTPException(404, "Employee not found")
    lv = HrLeave(
        employee_id=emp.id, employee_name=emp.name, country_code=emp.country_code,
        leave_type_name=req.leave_type_name, date_from=req.date_from, date_to=req.date_to,
        number_of_days=0.5 if req.half_day else req.number_of_days, half_day=req.half_day,
        state="confirm", reason=req.reason,
    )
    db.add(lv)
    db.commit()
    db.refresh(lv)
    add_chatter(db, "hr.leave", lv.id, emp.name, f"Requested {lv.number_of_days} day(s) of {lv.leave_type_name}: {lv.reason}")
    push_notification(db, ["manager", "hr_admin"], "Leave Submitted", f"{emp.name} requested {lv.number_of_days}d {lv.leave_type_name}.", "timeoff", emp.id)
    log_audit(db, current_user, "CREATE_LEAVE", "timeoff", record_id=str(lv.id), new_val=f"{lv.leave_type_name} ({lv.number_of_days}d)")
    return to_dict(lv)


@app.patch("/api/v1/leaves/{leave_id}/action")
def action_leave(leave_id: int, req: LeaveAction, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    lv = db.query(HrLeave).filter(HrLeave.id == leave_id).first()
    if not lv:
        raise HTTPException(404, "Leave not found")
    if req.action not in ("validate1", "validate", "refuse", "cancel"):
        raise HTTPException(400, "Invalid state transition")
    if req.action == "cancel":
        if current_user.get("role_key") == "employee" and lv.employee_id != current_user.get("employee_id"):
            raise HTTPException(403, "Cannot cancel another employee's leave")
    else:
        require_permission(db, current_user, "timeoff", "approve" if req.action in ("validate1", "validate") else "reject")
        if lv.employee_id == current_user.get("employee_id") and current_user.get("role_key") in ("employee", "manager"):
            raise HTTPException(403, "You cannot approve or reject your own leave request")
    prev_state = lv.state
    lv.state = req.action
    if req.remark:
        lv.manager_remark = req.remark
    if req.action == "validate":
        db.add(HrWorkEntry(employee_id=lv.employee_id, employee_name=lv.employee_name, name=lv.leave_type_name, work_entry_type="LEAVE100", date_start=lv.date_from, date_stop=lv.date_to, duration_hours=lv.number_of_days * 8, state="validated"))
    db.commit()
    add_chatter(db, "hr.leave", lv.id, current_user.get("name", "Approver"), f"Leave state changed to {lv.state}. {req.remark}")
    push_notification(db, ["employee", "manager", "hr_admin"], f"Leave {lv.state.upper()}", f"{lv.employee_name}'s {lv.leave_type_name} moved to {lv.state}.", "timeoff", lv.employee_id)
    log_audit(db, current_user, f"LEAVE_{lv.state.upper()}", "timeoff", record_id=str(lv.id), prev_val=prev_state, new_val=lv.state, reason=req.remark)
    return to_dict(lv)


@app.post("/api/v1/payroll/run")
def run_payroll(req: PayrollRunRequest, db: Session = Depends(get_db)):
    q = db.query(HrEmployee).filter(HrEmployee.active == True)
    if req.country_code != "ALL":
        q = q.filter(HrEmployee.country_code == req.country_code)
    created = []
    for emp in q.all():
        exists = db.query(HrPayslip).filter(HrPayslip.employee_id == emp.id, HrPayslip.period_label == req.period_label).first()
        if exists:
            continue
        comp = db.query(ResCompany).filter(ResCompany.id == emp.company_id).first()
        calc = compute_country_payroll(emp.country_code, emp.wage, emp.allowances, emp.is_national)
        slip = HrPayslip(
            number=f"SLIP/{req.period_label.replace('-', '/')}/{emp.employee_code}",
            employee_id=emp.id, employee_name=emp.name, company_id=emp.company_id,
            country_code=emp.country_code, currency=comp.currency, period_label=req.period_label,
            basic_wage=emp.wage, allowances=emp.allowances,
            employee_statutory=calc["employee_statutory"], employer_statutory=calc["employer_statutory"],
            tax_tds=calc["tax_tds"], net_salary=calc["net_salary"],
            statutory_breakdown_json=calc["breakdown_json"], state="verify",
        )
        db.add(slip)
        created.append(slip)
    db.commit()
    return {"generated": len(created), "period": req.period_label}


@app.patch("/api/v1/payroll/{slip_id}/state")
def update_payslip_state(slip_id: int, state: str, db: Session = Depends(get_db)):
    slip = db.query(HrPayslip).filter(HrPayslip.id == slip_id).first()
    if not slip:
        raise HTTPException(404, "Payslip not found")
    slip.state = state
    db.commit()
    return to_dict(slip)


@app.post("/api/v1/recruitment/applicants")
def create_applicant(req: ApplicantCreate, db: Session = Depends(get_db)):
    comp = db.query(ResCompany).filter(ResCompany.id == req.company_id).first()
    app_rec = HrApplicant(
        partner_name=req.partner_name, email_from=req.email_from, phone=req.phone,
        job_name=req.job_name, company_id=req.company_id,
        country_code=comp.country_code if comp else "IN",
        salary_expected=req.salary_expected, source=req.source,
    )
    db.add(app_rec)
    db.commit()
    db.refresh(app_rec)
    return to_dict(app_rec)


@app.patch("/api/v1/recruitment/applicants/{app_id}/stage")
def move_applicant_stage(app_id: int, stage: str, db: Session = Depends(get_db)):
    app_rec = db.query(HrApplicant).filter(HrApplicant.id == app_id).first()
    if not app_rec:
        raise HTTPException(404, "Applicant not found")
    app_rec.stage = stage
    db.commit()
    return to_dict(app_rec)


@app.post("/api/v1/expenses")
def create_expense(req: ExpenseCreate, db: Session = Depends(get_db)):
    emp = db.query(HrEmployee).filter(HrEmployee.id == req.employee_id).first()
    if not emp:
        raise HTTPException(404, "Employee not found")
    comp = db.query(ResCompany).filter(ResCompany.id == emp.company_id).first()
    exp = HrExpense(employee_id=emp.id, employee_name=emp.name, name=req.name, category=req.category, total_amount=req.total_amount, currency=comp.currency if comp else "INR", date=req.date, state="reported")
    db.add(exp)
    db.commit()
    db.refresh(exp)
    return to_dict(exp)


@app.patch("/api/v1/expenses/{exp_id}/state")
def update_expense_state(exp_id: int, state: str, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    require_permission(db, current_user, "expenses", "approve" if state != "refused" else "reject")
    exp = db.query(HrExpense).filter(HrExpense.id == exp_id).first()
    if not exp:
        raise HTTPException(404, "Expense not found")
    if exp.employee_id == current_user.get("employee_id") and current_user.get("role_key") in ("employee", "manager"):
        raise HTTPException(403, "You cannot approve your own expense claim")
    prev = exp.state
    exp.state = state
    db.commit()
    push_notification(db, ["employee", "hr_admin"], "Expense Updated", f"{exp.employee_name}'s expense ({exp.name}) is now {state}.", "expenses", exp.employee_id)
    log_audit(db, current_user, "EXPENSE_STATE", "expenses", record_id=str(exp.id), prev_val=prev, new_val=state)
    return to_dict(exp)


@app.post("/api/v1/timesheets")
def create_timesheet(req: TimesheetCreate, db: Session = Depends(get_db)):
    emp = db.query(HrEmployee).filter(HrEmployee.id == req.employee_id).first()
    if not emp:
        raise HTTPException(404, "Employee not found")
    ts = HrTimesheet(employee_id=emp.id, employee_name=emp.name, project_name=req.project_name, task_name=req.task_name, date=req.date, unit_amount=req.unit_amount, description=req.description)
    db.add(ts)
    db.commit()
    db.refresh(ts)
    return to_dict(ts)


@app.post("/api/v1/separations")
def create_separation(req: SeparationCreate, db: Session = Depends(get_db)):
    emp = db.query(HrEmployee).filter(HrEmployee.id == req.employee_id).first()
    if not emp:
        raise HTTPException(404, "Employee not found")
    comp = db.query(ResCompany).filter(ResCompany.id == emp.company_id).first()
    eosb = compute_eosb(emp.country_code, emp.wage, req.years_of_service)
    final_amt = round(eosb + req.leave_encashment - req.loan_deduction, 2)
    sep = HrSeparation(
        employee_id=emp.id, employee_name=emp.name, country_code=emp.country_code,
        currency=comp.currency if comp else "INR", resignation_date=req.resignation_date,
        last_working_day=req.last_working_day, years_of_service=req.years_of_service,
        eosb_amount=eosb, leave_encashment=req.leave_encashment,
        loan_deduction=req.loan_deduction, final_settlement=final_amt, state="submitted",
    )
    db.add(sep)
    db.commit()
    db.refresh(sep)
    return to_dict(sep)


@app.get("/api/v1/chatter/{model_name}/{res_id}")
def get_chatter(model_name: str, res_id: int, db: Session = Depends(get_db)):
    msgs = db.query(ChatterMessage).filter(ChatterMessage.model_name == model_name, ChatterMessage.res_id == res_id).order_by(ChatterMessage.id.desc()).all()
    return [to_dict(m) for m in msgs]


@app.post("/api/v1/chatter")
def post_chatter(req: ChatterCreate, db: Session = Depends(get_db)):
    m = ChatterMessage(model_name=req.model_name, res_id=req.res_id, author=req.author, body=req.body, message_type=req.message_type)
    db.add(m)
    db.commit()
    db.refresh(m)
    return to_dict(m)


@app.patch("/api/v1/employees/{emp_id}")
def update_employee(emp_id: int, payload: dict, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    emp = db.query(HrEmployee).filter(HrEmployee.id == emp_id).first()
    if not emp:
        raise HTTPException(404, "Employee not found")
    prev_active = bool(emp.active) if emp.active is not None else True
    for k, v in payload.items():
        if hasattr(emp, k) and k != "id":
            if k == "active":
                setattr(emp, k, bool(v))
            else:
                setattr(emp, k, v)
    db.commit()
    db.refresh(emp)
    new_active = bool(emp.active) if emp.active is not None else True
    if "active" in payload and prev_active != new_active:
        act_word = "Unarchived" if new_active else "Archived"
        add_chatter(db, "hr.employee", emp.id, current_user.get("name", "HR Administrator"), f"{act_word} employee record.", "notification")
        log_audit(
            db,
            current_user,
            "UNARCHIVE_EMPLOYEE" if new_active else "ARCHIVE_EMPLOYEE",
            "employees",
            record_id=str(emp.id),
            prev_val=emp.name,
            new_val="Active" if new_active else "Archived",
        )
    else:
        add_chatter(db, "hr.employee", emp.id, current_user.get("name", "HR Administrator"), "Updated employee profile details.", "notification")
    return to_dict(emp)


@app.get("/api/v1/employees/{emp_id}/resume-pdf")
def download_employee_resume_pdf(
    emp_id: int,
    download: bool = False,
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    emp = db.query(HrEmployee).filter(HrEmployee.id == emp_id).first()
    if not emp:
        raise HTTPException(404, "Employee not found")
    all_emps = [to_dict(e) for e in db.query(HrEmployee).all()]
    if current_user.get("role_key") in ("employee", "manager") and not can_access_record(db, current_user, "employees", emp.id, all_emps):
        raise HTTPException(403, "Permission denied to export this employee resume.")
    comp = db.query(ResCompany).filter(ResCompany.id == emp.company_id).first()
    att_count = db.query(HrAttendance).filter(HrAttendance.employee_id == emp.id).count()
    leave_count = db.query(HrLeave).filter(HrLeave.employee_id == emp.id).count()
    slip_count = db.query(HrPayslip).filter(HrPayslip.employee_id == emp.id).count()
    cfg = get_json_setting(db, "salary_rules_settings", {})
    pdf_bytes = generate_employee_resume_pdf(
        emp,
        company=comp,
        attendance_count=att_count,
        leave_count=leave_count,
        payslip_count=slip_count,
        settings=cfg,
    )
    safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", emp.name or "Employee").strip("_")
    filename = f"Resume_{emp.employee_code}_{safe_name}.pdf"
    disp = "attachment" if download else "inline"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'{disp}; filename="{filename}"'},
    )


@app.post("/api/v1/departments")
def create_department(payload: dict, db: Session = Depends(get_db)):
    dept = HrDepartment(
        name=payload["name"],
        company_id=int(payload.get("company_id", 1)),
        manager_name=payload.get("manager_name", ""),
        parent_department=payload.get("parent_department", "Corporate"),
    )
    db.add(dept)
    db.commit()
    db.refresh(dept)
    return to_dict(dept)


@app.post("/api/v1/jobs")
def create_job(payload: dict, db: Session = Depends(get_db)):
    job = HrJob(
        name=payload["name"],
        company_id=int(payload.get("company_id", 1)),
        no_of_recruitment=int(payload.get("no_of_recruitment", 1)),
        is_published=bool(payload.get("is_published", True)),
        location=payload.get("location", "Head Office"),
        description=payload.get("description", ""),
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return to_dict(job)


@app.patch("/api/v1/jobs/{job_id}/toggle")
def toggle_job_publish(job_id: int, db: Session = Depends(get_db)):
    job = db.query(HrJob).filter(HrJob.id == job_id).first()
    if not job:
        raise HTTPException(404, "Job not found")
    job.is_published = not job.is_published
    db.commit()
    return to_dict(job)


@app.post("/api/v1/devices")
def create_device(payload: dict, db: Session = Depends(get_db)):
    dev = BiometricDevice(
        name=payload["name"],
        ip_address=payload["ip_address"],
        protocol=payload.get("protocol", "ZKTeco TCP/IP"),
        branch=payload.get("branch", "Head Office"),
        company_id=int(payload.get("company_id", 1)),
        status="online",
        last_sync=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        total_punches=0,
    )
    db.add(dev)
    db.commit()
    db.refresh(dev)
    return to_dict(dev)


@app.post("/api/v1/leave-allocations")
def create_leave_allocation(payload: dict, db: Session = Depends(get_db)):
    emp = db.query(HrEmployee).filter(HrEmployee.id == int(payload["employee_id"])).first()
    if not emp:
        raise HTTPException(404, "Employee not found")
    alloc = HrLeaveAllocation(
        employee_id=emp.id,
        employee_name=emp.name,
        leave_type_name=payload["leave_type_name"],
        number_of_days=float(payload.get("number_of_days", 10)),
        state="validate",
    )
    db.add(alloc)
    db.commit()
    db.refresh(alloc)
    return to_dict(alloc)


@app.post("/api/v1/holidays")
def create_holiday(payload: dict, db: Session = Depends(get_db)):
    hol = PublicHoliday(
        name=payload["name"],
        country_code=payload.get("country_code", "IN"),
        date=payload["date"],
        is_optional=bool(payload.get("is_optional", False)),
    )
    db.add(hol)
    db.commit()
    db.refresh(hol)
    return to_dict(hol)


@app.patch("/api/v1/work-entries/{entry_id}/state")
def update_work_entry_state(entry_id: int, state: str, db: Session = Depends(get_db)):
    we = db.query(HrWorkEntry).filter(HrWorkEntry.id == entry_id).first()
    if not we:
        raise HTTPException(404, "Work entry not found")
    we.state = state
    db.commit()
    return to_dict(we)


@app.post("/api/v1/payroll/simulate")
def simulate_payroll(payload: dict):
    return compute_country_payroll(
        country_code=payload.get("country_code", "IN"),
        basic_wage=float(payload.get("basic_wage", 50000)),
        allowances=float(payload.get("allowances", 15000)),
        is_national=bool(payload.get("is_national", True)),
        overtime_pay=float(payload.get("overtime_pay", 0)),
        bonus_arrears=float(payload.get("bonus_arrears", 0)),
        unpaid_deduction=float(payload.get("unpaid_deduction", 0)),
        loan_recovery=float(payload.get("loan_recovery", 0)),
    )


@app.patch("/api/v1/separations/{sep_id}/state")
def update_separation_state(sep_id: int, state: str, db: Session = Depends(get_db)):
    sep = db.query(HrSeparation).filter(HrSeparation.id == sep_id).first()
    if not sep:
        raise HTTPException(404, "Separation case not found")
    sep.state = state
    db.commit()
    return to_dict(sep)


@app.put("/api/v1/settings")
def update_settings(payload: dict, db: Session = Depends(get_db)):
    row = db.query(SystemSetting).filter(SystemSetting.key == "attendance_config").first()
    if not row:
        row = SystemSetting(key="attendance_config", value_json=json.dumps(payload))
        db.add(row)
    else:
        curr = json.loads(row.value_json)
        curr.update(payload)
        row.value_json = json.dumps(curr)
    db.commit()
    return json.loads(row.value_json)


def _may_manage_users(current_user: dict, payload: dict):
    """Creating a login or changing its role decides what someone can reach."""
    if current_user["role_key"] not in ("system_admin", "hr_admin"):
        raise HTTPException(403, "Only an administrator can manage users")
    if current_user["role_key"] != "system_admin" and "sys" in str(payload.get("role", "")).lower():
        raise HTTPException(403, "Only a system administrator can grant that role")


def _login_fields(db: Session, payload: dict, user: Optional[SysUser]) -> dict:
    """Checks a new name, username and email; returns the ones to store."""
    fields = {}
    if "name" in payload:
        fields["name"] = str(payload["name"] or "").strip()
        if not fields["name"]:
            raise HTTPException(400, "Enter a name")
    others = [u for u in db.query(SysUser).all() if not user or u.id != user.id]
    taken = {v.lower() for u in others for v in (u.email, u.username) if v} | set(PERSONA_DIRECTORY)
    if "email" in payload:
        email = str(payload["email"] or "").strip().lower()
        if not user or email != user.email.lower():
            if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
                raise HTTPException(400, "Enter a valid email address")
            if user and user.email.lower() in PERSONA_DIRECTORY:
                raise HTTPException(400, "This is a built-in sample account: its email cannot change. Create a new user instead.")
            if email in taken:
                raise HTTPException(400, "Another account already uses that email")
            fields["email"] = email
    if "username" in payload:
        username = str(payload["username"] or "").strip().lower()
        if not username:
            fields["username"] = None
        elif not user or username != (user.username or "").lower():
            if not re.fullmatch(r"[a-z0-9._-]{3,40}", username):
                raise HTTPException(400, "A username is 3 to 40 letters, numbers, dots, dashes or underscores")
            if username in taken:
                raise HTTPException(400, "That username is taken")
            fields["username"] = username
    return fields


@app.post("/api/v1/users")
def create_user(payload: dict, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    _may_manage_users(current_user, payload)
    fields = _login_fields(db, {"username": "", **payload}, None)
    if "name" not in fields or "email" not in fields:
        raise HTTPException(400, "Name and email are required")
    u = SysUser(
        **fields,
        role=payload.get("role", "User"),
        company_name=payload.get("company_name", "Nexus Tech India Pvt Ltd"),
        self_attendance_edit=bool(payload.get("self_attendance_edit", True)),
        portal_access=bool(payload.get("portal_access", True)),
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return to_dict(u)


@app.patch("/api/v1/users/{user_id}")
def update_user(user_id: int, payload: dict, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    _may_manage_users(current_user, payload)
    u = db.query(SysUser).filter(SysUser.id == user_id).first()
    if not u:
        raise HTTPException(404, "User not found")
    if current_user["role_key"] != "system_admin" and "sys" in (u.role or "").lower():
        raise HTTPException(403, "Only a system administrator can change this account")
    fields = _login_fields(db, payload, u)
    if "email" in fields:
        # The password moves with the account; anyone signed in under the old email is signed out.
        db.query(UserCredential).filter(UserCredential.email == fields["email"]).delete()
        db.query(UserCredential).filter(UserCredential.email == u.email.lower()).update({"email": fields["email"]})
    for k, v in fields.items():
        setattr(u, k, v)
    for k in ("role", "self_attendance_edit", "portal_access", "active", "company_name"):
        if k in payload:
            setattr(u, k, payload[k])
    db.commit()
    return to_dict(u)


@app.post("/api/v1/employees/{emp_id}/duplicate")
def duplicate_employee(emp_id: int, db: Session = Depends(get_db)):
    src = db.query(HrEmployee).filter(HrEmployee.id == emp_id).first()
    if not src:
        raise HTTPException(404, "Employee not found")
    count, free_code = _next_employee_code(db, src.country_code)
    copy = HrEmployee(
        employee_code=free_code,
        name=f"{src.name} (Copy)",
        job_title=src.job_title,
        work_email=src.work_email,
        work_phone=src.work_phone,
        mobile_phone=src.mobile_phone,
        company_id=src.company_id,
        country_code=src.country_code,
        branch=src.branch,
        department_name=src.department_name,
        manager_name=src.manager_name,
        wage=src.wage,
        allowances=src.allowances,
    )
    db.add(copy)
    db.commit()
    db.refresh(copy)
    return to_dict(copy)


@app.delete("/api/v1/employees/{emp_id}")
def delete_employee(emp_id: int, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    require_permission(db, current_user, "employees", "delete")
    emp = db.query(HrEmployee).filter(HrEmployee.id == emp_id).first()
    if not emp:
        raise HTTPException(404, "Employee not found")
    name = emp.name
    db.delete(emp)
    db.commit()
    log_audit(db, current_user, "DELETE_EMPLOYEE", "employees", record_id=str(emp_id), prev_val=name)
    return {"deleted": emp_id}


# --- RBAC, Configurable Workflows, Attendance Corrections, Audit Logs & Notifications ---
@app.get("/api/v1/rbac/config")
def get_rbac(current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    return get_rbac_config(db)


@app.put("/api/v1/rbac/config")
def update_rbac(payload: dict, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    require_permission(db, current_user, "settings", "configure")
    saved = set_json_setting(db, "rbac_config", payload)
    log_audit(db, current_user, "UPDATE_RBAC_MATRIX", "settings", record_id="rbac_config", new_val="Updated role permissions")
    return saved


@app.get("/api/v1/workflows/config")
def get_workflows(current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    return get_approval_workflows(db)


@app.put("/api/v1/workflows/config")
def update_workflows(payload: dict, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    require_permission(db, current_user, "settings", "configure")
    saved = set_json_setting(db, "approval_workflows", payload)
    log_audit(db, current_user, "UPDATE_APPROVAL_WORKFLOWS", "settings", record_id="approval_workflows", new_val="Updated workflow stages")
    return saved


@app.get("/api/v1/attendance-corrections")
def list_attendance_corrections(current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    items = get_json_setting(db, "attendance_corrections", [])
    if current_user.get("role_key") == "employee":
        return [c for c in items if c.get("employee_id") == current_user.get("employee_id")]
    return items


@app.post("/api/v1/attendance-corrections")
def create_attendance_correction(payload: dict, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    require_permission(db, current_user, "attendance", "create")
    emp_id = int(payload.get("employee_id") or current_user.get("employee_id") or 1)
    emp = db.query(HrEmployee).filter(HrEmployee.id == emp_id).first()
    items = get_json_setting(db, "attendance_corrections", [])
    rec = {
        "id": (max([c.get("id", 0) for c in items], default=0) + 1),
        "employee_id": emp_id,
        "employee_name": emp.name if emp else current_user.get("name", "Employee"),
        "date": payload.get("date", datetime.utcnow().strftime("%Y-%m-%d")),
        "requested_check_in": payload.get("requested_check_in", "09:00"),
        "requested_check_out": payload.get("requested_check_out", "18:00"),
        "reason": payload.get("reason", ""),
        "state": "manager_pending",
        "created_at": datetime.utcnow().strftime("%Y-%m-%d %H:%M"),
    }
    items.insert(0, rec)
    set_json_setting(db, "attendance_corrections", items)
    notify.correction(db, rec, True)
    push_notification(db, ["manager", "hr_admin"], "Attendance Correction", f"{rec['employee_name']} requested attendance correction for {rec['date']}.", "attendance", emp_id)
    log_audit(db, current_user, "CREATE_ATT_CORRECTION", "attendance", record_id=str(rec["id"]), new_val=rec["date"], reason=rec["reason"])
    return rec


@app.patch("/api/v1/attendance-corrections/{corr_id}/action")
def action_attendance_correction(corr_id: int, payload: dict, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    require_permission(db, current_user, "attendance", "approve")
    action = payload.get("action", "approve")
    items = get_json_setting(db, "attendance_corrections", [])
    target = next((c for c in items if c.get("id") == corr_id), None)
    if not target:
        raise HTTPException(404, "Correction request not found")
    if target.get("employee_id") == current_user.get("employee_id") and current_user.get("role_key") in ("employee", "manager"):
        raise HTTPException(403, "Cannot approve your own attendance correction")
    prev = target["state"]
    if action == "reject":
        target["state"] = "rejected"
    elif current_user.get("role_key") == "manager" and prev == "manager_pending":
        target["state"] = "hr_pending"
    else:
        target["state"] = "approved"
    set_json_setting(db, "attendance_corrections", items)
    notify.correction(db, target, False)
    push_notification(db, ["employee", "manager", "hr_admin"], "Attendance Correction Updated", f"{target['employee_name']}'s correction ({target['date']}) is {target['state']}.", "attendance", target["employee_id"])
    log_audit(db, current_user, f"ATT_CORRECTION_{target['state'].upper()}", "attendance", record_id=str(corr_id), prev_val=prev, new_val=target["state"])
    return target


@app.get("/api/v1/audit-logs")
def get_audit_logs(current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    if current_user.get("role_key") not in ("system_admin", "hr_admin"):
        raise HTTPException(403, "Audit logs are restricted to Administrators")
    return get_json_setting(db, "audit_logs", [])


@app.post("/api/v1/notifications/read-all")
def mark_notifications_read(current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    items = get_json_setting(db, "notifications", [])
    for n in items:
        n["read"] = True
    set_json_setting(db, "notifications", items)
    return {"ok": True}


@app.get("/api/v1/auth/me")
def auth_me(current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    rbac = get_rbac_config(db)
    role_cfg = rbac.get(current_user.get("role_key", "employee"), DEFAULT_ROLE_PERMISSIONS["employee"])
    return {
        **current_user,
        "dashboard_type": role_cfg.get("dashboard_type"),
        "allowed_modules": role_cfg.get("allowed_modules", []),
        "permissions": role_cfg.get("modules", {}),
    }


@app.get("/api/v1/auth/my-permissions")
def auth_my_permissions(current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    rbac = get_rbac_config(db)
    role_cfg = rbac.get(current_user.get("role_key", "employee"), DEFAULT_ROLE_PERMISSIONS["employee"])
    return {"role_key": current_user.get("role_key"), "scope": role_cfg.get("scope"), "modules": role_cfg.get("modules", {})}


@app.get("/api/v1/approvals/my-inbox")
def get_approval_inbox(current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    all_emps = [to_dict(e) for e in db.query(HrEmployee).all()]
    inbox = []

    if has_permission(db, current_user, "timeoff.view"):
        for lv in db.query(HrLeave).order_by(HrLeave.id.desc()).all():
            if can_access_record(db, current_user, "timeoff", lv.employee_id, all_emps):
                status = "pending" if lv.state in ("confirm", "validate1") else "approved" if lv.state == "validate" else "rejected"
                inbox.append({
                    "uid": f"leave-{lv.id}",
                    "module": "leave",
                    "record_id": lv.id,
                    "employee_id": lv.employee_id,
                    "employee_name": lv.employee_name,
                    "request_type": f"Leave: {lv.leave_type_name}",
                    "submission_date": lv.date_from,
                    "details": f"{lv.date_from} → {lv.date_to} ({lv.number_of_days}d)",
                    "previous_stage": "Manager Approved" if lv.state == "validate1" else "Submitted",
                    "raw_state": lv.state,
                    "status": status,
                })

    if has_permission(db, current_user, "attendance.view"):
        for c in get_json_setting(db, "attendance_corrections", []):
            if can_access_record(db, current_user, "attendance", c.get("employee_id", 0), all_emps):
                st = c.get("state", "manager_pending")
                status = "pending" if st in ("manager_pending", "hr_pending") else "approved" if st == "approved" else "rejected"
                inbox.append({
                    "uid": f"att-{c['id']}",
                    "module": "attendance",
                    "record_id": c["id"],
                    "employee_id": c.get("employee_id"),
                    "employee_name": c.get("employee_name"),
                    "request_type": "Attendance Correction",
                    "submission_date": c.get("date"),
                    "details": f"{c.get('requested_check_in')}–{c.get('requested_check_out')} • {c.get('reason', '')}",
                    "previous_stage": "Manager Approved" if st == "hr_pending" else "Submitted",
                    "raw_state": st,
                    "status": status,
                })

    if has_permission(db, current_user, "expenses.view"):
        for ex in db.query(HrExpense).order_by(HrExpense.id.desc()).all():
            if can_access_record(db, current_user, "expenses", ex.employee_id, all_emps):
                status = "pending" if ex.state == "reported" else "approved" if ex.state in ("approved", "done") else "rejected"
                inbox.append({
                    "uid": f"exp-{ex.id}",
                    "module": "expenses",
                    "record_id": ex.id,
                    "employee_id": ex.employee_id,
                    "employee_name": ex.employee_name,
                    "request_type": f"Expense: {ex.name}",
                    "submission_date": ex.date,
                    "details": f"{ex.currency} {ex.total_amount}",
                    "previous_stage": "Submitted",
                    "raw_state": ex.state,
                    "status": status,
                })

    return inbox


@app.post("/api/v1/approvals/{module}/{record_id}/action")
def unified_approval_action(module: str, record_id: int, payload: dict, current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    action = payload.get("action", "approve")  # approve | reject | request_changes
    comment = payload.get("comments", "")
    role_key = current_user.get("role_key", "employee")

    if module == "leave":
        mapped = "validate1" if (action == "approve" and role_key == "manager") else "validate" if action == "approve" else "refuse"
        return action_leave(record_id, LeaveAction(action=mapped, remark=comment or f"{action} via Approval Inbox"), current_user, db)
    if module == "attendance":
        return action_attendance_correction(record_id, {"action": "approve" if action == "approve" else "reject"}, current_user, db)
    if module == "expenses":
        mapped = "approved" if action == "approve" else "refused"
        return update_expense_state(record_id, mapped, current_user, db)
    raise HTTPException(400, f"Unsupported approval module: {module}")
