"""Email notifications.

Most are triggered from the records themselves: whatever route saves a leave, payslip or
employee, the email follows once the change is committed. Sending happens in the background,
through the company's outgoing server, and every attempt is written to the email log.
"""
import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from sqlalchemy import event, inspect
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models.models import (
    EmailLog, HrApplicant, HrEmployee, HrExpense, HrLeave, HrLeaveAllocation, HrPayslip, HrSeparation,
    HrTimesheet, PublicHoliday, ResCompany, SysUser, UserCredential,
)
from app.models.payroll_models import EmployeeSalaryRevision, PayrollPayslip, PayrollPeriod, PayrollRun
from app.services import mail

log = logging.getLogger("hrms.notify")

EVENTS = {
    "login": "New sign-in to an account",
    "password": "Password set, changed or reset",
    "onboarding": "New employee added",
    "leave_request": "Leave requested (to manager and HR)",
    "leave_decision": "Leave approved, refused or moved on (to employee)",
    "leave_allocation": "Leave days allocated",
    "attendance_correction": "Attendance correction requested or decided",
    "expense": "Expense submitted or decided",
    "timesheet": "Timesheet submitted (to manager)",
    "payslip": "Salary: payslip ready and salary paid",
    "payroll_approval": "Payroll run waiting for approval or returned",
    "salary_revision": "Salary revised",
    "holiday": "Holiday added to the calendar",
    "recruitment": "Job application received or moved",
    "separation": "Resignation / separation",
}
# The sample accounts that ship with the app are not real mailboxes.
DEMO_DOMAINS = ("nexushrms.com", "nexushrms.in")
OFF_KEY = "email_events_off"

# One worker: mail providers dislike many connections at once.
_outbox = ThreadPoolExecutor(max_workers=1, thread_name_prefix="email")


def _real(address) -> bool:
    address = (address or "").strip().lower()
    return "@" in address and address.rsplit("@", 1)[1] not in DEMO_DOMAINS


def _address(employee) -> str:
    if not employee:
        return ""
    return employee.work_email if _real(employee.work_email) else (getattr(employee, "personal_email", "") or "")


def _admins(db: Session, company_id, system: bool = False) -> list:
    users = [u for u in db.query(SysUser).filter(SysUser.active != False).all()
             if ("sys" in (u.role or "").lower()) == system and "admin" in (u.role or "").lower() and _real(u.email)]
    company = db.get(ResCompany, company_id) if company_id else None
    own = [u for u in users if company and u.company_name == company.name]
    return [u.email for u in (own or users)]


def _manager(db: Session, employee) -> list:
    boss = db.get(HrEmployee, employee.manager_id) if employee and employee.manager_id else None
    return [_address(boss)] if boss else []


def queue(db: Session, key: str, company_id, recipients, subject: str, body: str) -> None:
    """Records and sends one email per recipient, unless the event is switched off."""
    from app.services.rbac import get_json_setting

    if key in get_json_setting(db, OFF_KEY, []):
        return
    server = mail.server_for(db, "outgoing", company_id)
    if not server:
        return
    for to in {r.strip().lower() for r in recipients if _real(r)}:
        row = EmailLog(event=key, company_id=company_id, recipient=to, subject=subject[:250], status="queued",
                       created=datetime.utcnow().strftime("%Y-%m-%d %H:%M"))
        db.add(row)
        db.commit()
        _outbox.submit(_deliver, row.id, server.id, f"{body}\n\n-- Aixobee")


def _deliver(log_id: int, server_id: int, body: str) -> None:
    with SessionLocal() as db:
        row = db.get(EmailLog, log_id)
        try:
            mail.send(db.get(mail.MailServer, server_id), row.recipient, row.subject, body)
            row.status = "sent"
        except Exception as exc:  # a failed email must never break anything else
            row.status, row.error = "failed", str(exc)[:250]
            log.warning("Email to %s failed: %s", row.recipient, exc)
        db.commit()


# --- What each saved record means ---
def _leave(db, leave, is_new):
    emp = db.get(HrEmployee, leave.employee_id)
    company = emp.company_id if emp else None
    what = f"{leave.leave_type_name}, {leave.number_of_days} day(s), {leave.date_from} to {leave.date_to}"
    if is_new:
        queue(db, "leave_request", company, _manager(db, emp) + _admins(db, company),
              f"Leave request from {leave.employee_name}", f"{leave.employee_name} requested {what}.\nReason: {leave.reason or '-'}\n\nOpen Approvals to decide.")
    else:
        status = {"validate1": "approved by the manager, waiting for HR", "validate": "approved", "refuse": "refused", "cancel": "cancelled"}.get(leave.state, leave.state)
        queue(db, "leave_decision", company, [_address(emp)], f"Your leave is {status.split(',')[0]}",
              f"Hello {leave.employee_name},\n\nYour request ({what}) is {status}.\n{leave.manager_remark or ''}".rstrip())


def _expense(db, expense, is_new):
    emp = db.get(HrEmployee, expense.employee_id)
    company = emp.company_id if emp else None
    what = f"{expense.name} ({expense.currency} {expense.total_amount:,.2f})"
    if is_new:
        queue(db, "expense", company, _manager(db, emp) + _admins(db, company), f"Expense from {expense.employee_name}", f"{expense.employee_name} submitted {what}.")
    else:
        queue(db, "expense", company, [_address(emp)], f"Your expense is {expense.state}", f"Hello {expense.employee_name},\n\n{what} is now {expense.state}.")


def _employee(db, emp, is_new):
    if emp.name.endswith("(Copy)"):
        return
    company = db.get(ResCompany, emp.company_id)
    name = company.name if company else "the company"
    queue(db, "onboarding", emp.company_id, [_address(emp)], f"Welcome to {name}",
          f"Hello {emp.name},\n\nWelcome to {name}. Your employee code is {emp.employee_code} and your role is {emp.job_title}.\n"
          "Your HR team will give you access to Aixobee. Once your login exists, use \"Forgot password\" to choose your password.")
    queue(db, "onboarding", emp.company_id, _admins(db, emp.company_id) + _manager(db, emp), f"New employee: {emp.name}",
          f"{emp.name} ({emp.employee_code}), {emp.job_title}, joined {name}.")


def _allocation(db, row, is_new):
    emp = db.get(HrEmployee, row.employee_id)
    queue(db, "leave_allocation", emp.company_id if emp else None, [_address(emp)], "Leave days allocated",
          f"Hello {row.employee_name},\n\n{row.number_of_days} day(s) of {row.leave_type_name} have been added to your leave.")


def _holiday(db, row, is_new):
    for company in db.query(ResCompany).filter(ResCompany.country_code == row.country_code).all():
        staff = db.query(HrEmployee).filter(HrEmployee.company_id == company.id, HrEmployee.attendance_state != "archive").all()
        queue(db, "holiday", company.id, [_address(e) for e in staff], f"Holiday: {row.name} on {row.date}",
              f"{row.name} on {row.date} has been added to the {company.name} holiday calendar.")


def _timesheet(db, row, is_new):
    emp = db.get(HrEmployee, row.employee_id)
    queue(db, "timesheet", emp.company_id if emp else None, _manager(db, emp), f"Timesheet from {row.employee_name}",
          f"{row.employee_name} logged {row.unit_amount} hour(s) on {row.project_name} / {row.task_name} for {row.date}.")


def _applicant(db, row, is_new):
    if is_new:
        # Nothing is sent to the applicant here: the public form would let anyone mail any address.
        queue(db, "recruitment", row.company_id, _admins(db, row.company_id), f"New application: {row.job_name}",
              f"{row.partner_name} ({row.email_from or 'no email'}) applied for {row.job_name}.")
    else:
        queue(db, "recruitment", row.company_id, [row.email_from], f"Your application for {row.job_name}",
              f"Hello {row.partner_name},\n\nYour application for {row.job_name} is now at the \"{str(row.stage).replace('_', ' ')}\" stage.")


def _separation(db, row, is_new):
    emp = db.get(HrEmployee, row.employee_id)
    company = emp.company_id if emp else None
    if is_new:
        queue(db, "separation", company, _manager(db, emp) + _admins(db, company), f"Separation request: {row.employee_name}",
              f"Resignation dated {row.resignation_date}, last working day {row.last_working_day}.")
    else:
        queue(db, "separation", company, [_address(emp)], f"Your separation is {row.state}",
              f"Hello {row.employee_name},\n\nYour separation (last working day {row.last_working_day}) is now {row.state}.")


def _payslip_email(db, company_id, emp, period: str, amount: str, paid: bool):
    subject = f"Salary paid for {period}" if paid else f"Payslip ready for {period}"
    body = "Your salary has been paid." if paid else "Your payslip is ready."
    queue(db, "payslip", company_id, [_address(emp)], subject,
          f"Hello {emp.name if emp else ''},\n\n{body}\nPeriod: {period}\nNet pay: {amount}\n\nSign in to Aixobee to see the payslip.")


def _run(db, run, is_new):
    period = db.get(PayrollPeriod, run.period_id)
    label = period.name if period else run.run_number
    if run.status in ("locked", "paid"):
        for slip in db.query(PayrollPayslip).filter(PayrollPayslip.payroll_run_id == run.id).all():
            _payslip_email(db, run.company_id, db.get(HrEmployee, slip.employee_id), label,
                           f"{slip.currency} {float(slip.net_payable):,.2f}", run.status == "paid")
    elif run.status == "submitted":
        queue(db, "payroll_approval", run.company_id, _admins(db, run.company_id, system=True), f"Payroll {run.run_number} needs approval",
              f"Payroll run {run.run_number} for {label} is waiting for your approval.")
    elif run.status == "rejected":
        queue(db, "payroll_approval", run.company_id, _admins(db, run.company_id), f"Payroll {run.run_number} was returned",
              f"Payroll run {run.run_number} for {label} was returned: {run.rejected_reason or '-'}")


def _simple_payslip(db, slip, is_new):
    """Payslips from the quick payroll screen; runs of the payroll engine are covered by _run."""
    if db.query(PayrollPayslip).filter(PayrollPayslip.payslip_number == slip.number).first():
        return
    if is_new or slip.state in ("done", "paid"):
        _payslip_email(db, slip.company_id, db.get(HrEmployee, slip.employee_id), slip.period_label,
                       f"{slip.currency} {slip.net_salary:,.2f}", slip.state == "paid")


def _revision(db, row, is_new):
    emp = db.get(HrEmployee, row.employee_id)
    queue(db, "salary_revision", row.company_id, [_address(emp)], "Your salary has been revised",
          f"Hello {emp.name if emp else ''},\n\nYour salary was revised, effective {row.effective_date}. Sign in to Aixobee for the details.")


def _password(db, row, is_new):
    account = _account(db, row.email)
    queue(db, "password", account[0], [row.email], "Your Aixobee password was set" if is_new else "Your Aixobee password was changed",
          "The password for your account was just set or changed.\nIf this was not you, contact your administrator now.")


def _account(db, email: str):
    """(company id, address) for a login."""
    emp = db.query(HrEmployee).filter(HrEmployee.work_email.ilike(email)).first()
    if emp:
        return emp.company_id, email
    user = db.query(SysUser).filter(SysUser.email.ilike(email)).first()
    company = db.query(ResCompany).filter(ResCompany.name == user.company_name).first() if user else None
    return (company.id if company else None), email


def signed_in(db: Session, email: str) -> None:
    company_id, address = _account(db, email)
    queue(db, "login", company_id, [address], "New sign-in to your Aixobee account",
          f"Your account was signed in at {datetime.utcnow():%Y-%m-%d %H:%M} UTC.\nIf this was not you, change your password now.")


def correction(db: Session, record: dict, is_new: bool) -> None:
    """Attendance corrections are kept as settings, so their endpoints call this."""
    emp = db.get(HrEmployee, record.get("employee_id"))
    company = emp.company_id if emp else None
    if is_new:
        queue(db, "attendance_correction", company, _manager(db, emp) + _admins(db, company),
              f"Attendance correction from {record['employee_name']}", f"{record['employee_name']} asked to correct attendance on {record['date']}.\nReason: {record.get('reason') or '-'}")
    else:
        state = str(record.get("state", "")).replace("_", " ")
        queue(db, "attendance_correction", company, [_address(emp)], "Your attendance correction was updated",
              f"Your correction for {record['date']} is now: {state}.")


# model -> (handler, attribute whose change matters; None means only new records count)
WATCHED = {
    HrEmployee: (_employee, None), HrLeave: (_leave, "state"), HrLeaveAllocation: (_allocation, None),
    PublicHoliday: (_holiday, None), HrTimesheet: (_timesheet, None), HrExpense: (_expense, "state"),
    HrApplicant: (_applicant, "stage"), HrSeparation: (_separation, "state"), PayrollRun: (_run, "status"),
    HrPayslip: (_simple_payslip, "state"), EmployeeSalaryRevision: (_revision, None), UserCredential: (_password, "password_hash"),
}


@event.listens_for(SessionLocal, "after_flush")
def _collect(db, _context):
    for is_new, objects in ((True, db.new), (False, db.dirty)):
        for obj in objects:
            watch = WATCHED.get(type(obj))
            if watch and (is_new or (watch[1] and inspect(obj).attrs[watch[1]].history.has_changes())):
                db.info.setdefault("emails", []).append((type(obj), inspect(obj).mapper.primary_key_from_instance(obj)[0], is_new))


@event.listens_for(SessionLocal, "after_commit")
def _dispatch(db):
    for item in db.info.pop("emails", []):
        _outbox.submit(_compose, *item)


@event.listens_for(SessionLocal, "after_rollback")
def _discard(db):
    db.info.pop("emails", None)


def _compose(model, key, is_new):
    with SessionLocal() as db:
        try:
            record = db.get(model, key)
            if record is not None:
                WATCHED[model][0](db, record, is_new)
        except Exception:
            log.exception("Could not prepare the email for %s %s", model.__name__, key)


def wait_until_sent():
    """For tests: the single worker has finished everything queued before this returns."""
    for _ in range(2):
        _outbox.submit(lambda: None).result()
