from datetime import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, Text, ForeignKey
from app.database import Base


class ResCompany(Base):
    __tablename__ = "res_company"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    country_code = Column(String(4), nullable=False)  # IN, OM, SA, AE
    country_name = Column(String(60), nullable=False)
    currency = Column(String(8), nullable=False)
    timezone = Column(String(60), nullable=False)
    registration_no = Column(String(80), default="")
    statutory_config_json = Column(Text, default="{}")
    config_status = Column(String(20), default="active")  # draft, active


class HrDepartment(Base):
    __tablename__ = "hr_department"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    company_id = Column(Integer, ForeignKey("res_company.id"), nullable=False)
    manager_name = Column(String(100), default="")
    parent_department = Column(String(100), default="")


class HrJob(Base):
    __tablename__ = "hr_job"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    department_id = Column(Integer, ForeignKey("hr_department.id"), nullable=True)
    company_id = Column(Integer, ForeignKey("res_company.id"), nullable=False)
    no_of_recruitment = Column(Integer, default=1)
    is_published = Column(Boolean, default=True)
    description = Column(Text, default="")
    location = Column(String(100), default="")


class HrEmployee(Base):
    __tablename__ = "hr_employee"
    id = Column(Integer, primary_key=True, index=True)
    employee_code = Column(String(30), unique=True, nullable=False)
    name = Column(String(120), nullable=False)
    job_title = Column(String(100), default="")
    work_email = Column(String(120), default="")
    work_phone = Column(String(40), default="")
    mobile_phone = Column(String(40), default="")
    company_id = Column(Integer, ForeignKey("res_company.id"), nullable=False)
    country_code = Column(String(4), nullable=False)
    branch = Column(String(80), default="Main Office")
    department_id = Column(Integer, ForeignKey("hr_department.id"), nullable=True)
    department_name = Column(String(100), default="")
    manager_id = Column(Integer, nullable=True)
    manager_name = Column(String(120), default="")
    work_location_type = Column(String(20), default="office")  # office, home, other
    attendance_state = Column(String(30), default="absent")  # present, on_break, absent, out_of_working_hour, archive
    active_break_code = Column(String(40), default="")
    active_break_name = Column(String(80), default="")
    active_break_minutes = Column(Integer, default=0)
    break_started_at = Column(String(40), default="")
    break_expected_end_at = Column(String(40), default="")
    active_break_att_id = Column(Integer, default=0)
    break_reason = Column(String(200), default="")
    biometric_id = Column(String(40), default="")
    nationality = Column(String(60), default="")
    is_national = Column(Boolean, default=True)
    identification_id = Column(String(60), default="")  # Aadhaar/PAN, Civil ID, Iqama, Emirates ID
    passport_id = Column(String(60), default="")
    visa_no = Column(String(60), default="")
    visa_expire = Column(String(20), default="")
    contract_start = Column(String(20), default="2024-01-01")
    contract_end = Column(String(20), default="2027-12-31")
    wage = Column(Float, default=0.0)
    allowances = Column(Float, default=0.0)
    bank_iban = Column(String(60), default="")
    emergency_contact = Column(String(100), default="")
    emergency_phone = Column(String(40), default="")
    private_address = Column(String(200), default="")
    personal_email = Column(String(120), default="")
    gender = Column(String(20), default="Not Specified")
    marital_status = Column(String(20), default="Single")
    birthday = Column(String(20), default="1992-05-15")
    employee_type = Column(String(30), default="Full-Time Employee")
    working_hours = Column(String(40), default="40 Hours/Week")
    work_permit_no = Column(String(60), default="")
    pin_code = Column(String(10), default="1234")
    skills_json = Column(Text, default="[]")
    resume_json = Column(Text, default="[]")
    documents_json = Column(Text, default="[]")
    avatar_url = Column(Text, default="")
    active = Column(Boolean, default=True)


class BiometricDevice(Base):
    __tablename__ = "biometric_device"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    ip_address = Column(String(45), nullable=False)
    protocol = Column(String(40), default="ZKTeco TCP/IP")
    branch = Column(String(80), default="Head Office")
    company_id = Column(Integer, ForeignKey("res_company.id"), nullable=False)
    status = Column(String(20), default="online")  # online, syncing, offline
    last_sync = Column(String(30), default="")
    total_punches = Column(Integer, default=0)


class HrAttendance(Base):
    __tablename__ = "hr_attendance"
    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(Integer, ForeignKey("hr_employee.id"), nullable=False)
    employee_name = Column(String(120), nullable=False)
    country_code = Column(String(4), nullable=False)
    check_in = Column(String(30), nullable=False)
    check_out = Column(String(30), default="")
    worked_hours = Column(Float, default=0.0)
    overtime_hours = Column(Float, default=0.0)
    break_minutes = Column(Integer, default=0)
    check_out_type = Column(String(30), default="shift")  # shift | break
    break_type_code = Column(String(40), default="")
    break_type_name = Column(String(80), default="")
    allowed_break_minutes = Column(Integer, default=0)
    break_started_at = Column(String(40), default="")
    in_mode = Column(String(30), default="web_kiosk")  # mobile_app, biometric, web_kiosk, systray
    location_name = Column(String(100), default="Main Office")
    gps_coords = Column(String(80), default="")
    browser_info = Column(String(120), default="")
    ip_address = Column(String(45), default="127.0.0.1")
    validated = Column(Boolean, default=False)


class HrLeaveType(Base):
    __tablename__ = "hr_leave_type"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    country_code = Column(String(4), default="ALL")
    max_leaves = Column(Float, default=21.0)
    carry_forward = Column(Boolean, default=True)
    encashable = Column(Boolean, default=True)
    is_unpaid = Column(Boolean, default=False)
    is_optional_holiday = Column(Boolean, default=False)


class HrLeaveAllocation(Base):
    __tablename__ = "hr_leave_allocation"
    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(Integer, ForeignKey("hr_employee.id"), nullable=False)
    employee_name = Column(String(120), nullable=False)
    leave_type_name = Column(String(100), nullable=False)
    number_of_days = Column(Float, default=21.0)
    state = Column(String(20), default="validate")


class HrLeave(Base):
    __tablename__ = "hr_leave"
    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(Integer, ForeignKey("hr_employee.id"), nullable=False)
    employee_name = Column(String(120), nullable=False)
    country_code = Column(String(4), nullable=False)
    leave_type_name = Column(String(100), nullable=False)
    date_from = Column(String(20), nullable=False)
    date_to = Column(String(20), nullable=False)
    number_of_days = Column(Float, default=1.0)
    half_day = Column(Boolean, default=False)
    state = Column(String(20), default="confirm")  # confirm, validate1, validate, refuse, cancel
    reason = Column(Text, default="")
    manager_remark = Column(Text, default="")


class PublicHoliday(Base):
    __tablename__ = "resource_calendar_leaves"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    country_code = Column(String(4), nullable=False)
    date = Column(String(20), nullable=False)
    is_optional = Column(Boolean, default=False)


class HrWorkEntry(Base):
    __tablename__ = "hr_work_entry"
    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(Integer, ForeignKey("hr_employee.id"), nullable=False)
    employee_name = Column(String(120), nullable=False)
    name = Column(String(100), nullable=False)
    work_entry_type = Column(String(30), default="WORK100")  # WORK100, OVERTIME, LEAVE100, UNPAID
    date_start = Column(String(30), nullable=False)
    date_stop = Column(String(30), nullable=False)
    duration_hours = Column(Float, default=8.0)
    state = Column(String(20), default="draft")  # draft, conflict, validated, cancelled


class HrPayslip(Base):
    __tablename__ = "hr_payslip"
    id = Column(Integer, primary_key=True, index=True)
    number = Column(String(40), nullable=False)
    employee_id = Column(Integer, ForeignKey("hr_employee.id"), nullable=False)
    employee_name = Column(String(120), nullable=False)
    company_id = Column(Integer, ForeignKey("res_company.id"), nullable=False)
    country_code = Column(String(4), nullable=False)
    currency = Column(String(8), nullable=False)
    period_label = Column(String(30), nullable=False)  # e.g. 2026-12
    basic_wage = Column(Float, default=0.0)
    allowances = Column(Float, default=0.0)
    overtime_pay = Column(Float, default=0.0)
    bonus_arrears = Column(Float, default=0.0)
    unpaid_deduction = Column(Float, default=0.0)
    loan_recovery = Column(Float, default=0.0)
    employee_statutory = Column(Float, default=0.0)
    employer_statutory = Column(Float, default=0.0)
    tax_tds = Column(Float, default=0.0)
    net_salary = Column(Float, default=0.0)
    statutory_breakdown_json = Column(Text, default="{}")
    state = Column(String(20), default="draft")  # draft, verify, done, locked


class HrApplicant(Base):
    __tablename__ = "hr_applicant"
    id = Column(Integer, primary_key=True, index=True)
    partner_name = Column(String(120), nullable=False)
    email_from = Column(String(120), default="")
    phone = Column(String(40), default="")
    job_name = Column(String(100), nullable=False)
    company_id = Column(Integer, ForeignKey("res_company.id"), nullable=False)
    country_code = Column(String(4), nullable=False)
    stage = Column(String(50), default="New")  # New, Initial Qualification, First Interview, Contract Proposal, Contract Signed
    kanban_state = Column(String(20), default="normal")  # normal, done, waiting, blocked
    salary_expected = Column(Float, default=0.0)
    source = Column(String(60), default="Website Careers")


class HrExpense(Base):
    __tablename__ = "hr_expense"
    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(Integer, ForeignKey("hr_employee.id"), nullable=False)
    employee_name = Column(String(120), nullable=False)
    name = Column(String(120), nullable=False)
    category = Column(String(60), default="Travel & Accommodation")
    total_amount = Column(Float, default=0.0)
    currency = Column(String(8), default="INR")
    date = Column(String(20), nullable=False)
    state = Column(String(20), default="reported")  # draft, reported, approved, done, refused


class HrTimesheet(Base):
    __tablename__ = "hr_timesheet"
    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(Integer, ForeignKey("hr_employee.id"), nullable=False)
    employee_name = Column(String(120), nullable=False)
    project_name = Column(String(100), nullable=False)
    task_name = Column(String(120), nullable=False)
    date = Column(String(20), nullable=False)
    unit_amount = Column(Float, default=1.0)
    description = Column(Text, default="")


class HrFleetVehicle(Base):
    __tablename__ = "fleet_vehicle"
    id = Column(Integer, primary_key=True, index=True)
    model_name = Column(String(100), nullable=False)
    license_plate = Column(String(40), nullable=False)
    driver_name = Column(String(120), default="")
    company_id = Column(Integer, ForeignKey("res_company.id"), nullable=False)
    country_code = Column(String(4), nullable=False)
    odometer = Column(Float, default=0.0)
    state = Column(String(20), default="active")


class HrSeparation(Base):
    __tablename__ = "hr_separation"
    id = Column(Integer, primary_key=True, index=True)
    employee_id = Column(Integer, ForeignKey("hr_employee.id"), nullable=False)
    employee_name = Column(String(120), nullable=False)
    country_code = Column(String(4), nullable=False)
    currency = Column(String(8), nullable=False)
    resignation_date = Column(String(20), nullable=False)
    last_working_day = Column(String(20), nullable=False)
    years_of_service = Column(Float, default=2.0)
    eosb_amount = Column(Float, default=0.0)
    leave_encashment = Column(Float, default=0.0)
    loan_deduction = Column(Float, default=0.0)
    final_settlement = Column(Float, default=0.0)
    state = Column(String(20), default="submitted")  # submitted, approved, clearance, settled


class ChatterMessage(Base):
    __tablename__ = "mail_message"
    id = Column(Integer, primary_key=True, index=True)
    model_name = Column(String(60), nullable=False)
    res_id = Column(Integer, nullable=False)
    author = Column(String(100), nullable=False)
    body = Column(Text, nullable=False)
    message_type = Column(String(30), default="comment")  # comment, notification, activity
    created_at = Column(DateTime, default=datetime.utcnow)


class SystemSetting(Base):
    __tablename__ = "system_setting"
    id = Column(Integer, primary_key=True, index=True)
    key = Column(String(60), unique=True, nullable=False)
    value_json = Column(Text, default="{}")


class UserCredential(Base):
    __tablename__ = "user_credential"
    email = Column(String(120), primary_key=True)
    password_hash = Column(String(200), nullable=False)


class MailServer(Base):
    __tablename__ = "mail_server"
    id = Column(Integer, primary_key=True)
    name = Column(String(120), nullable=False)
    direction = Column(String(10), nullable=False)  # outgoing | incoming
    protocol = Column(String(10), default="smtp")  # smtp | imap | pop
    host = Column(String(200), nullable=False)
    port = Column(Integer, nullable=False)
    encryption = Column(String(10), default="starttls")
    username = Column(String(200), default="")
    password = Column(String(200), default="")  # needed in clear to log in; never returned by the API
    from_email = Column(String(200), default="")
    company_id = Column(Integer, nullable=True)  # empty: all companies
    priority = Column(Integer, default=10)
    active = Column(Boolean, default=True)
    create_applicants = Column(Boolean, default=False)


class InboundMail(Base):
    __tablename__ = "inbound_mail"
    id = Column(Integer, primary_key=True)
    server_id = Column(Integer, nullable=False)
    company_id = Column(Integer, nullable=True)
    message_id = Column(String(250), nullable=False)
    sender = Column(String(120), default="")
    subject = Column(String(250), default="")
    body = Column(Text, default="")
    received = Column(String(30), default="")


class PasswordReset(Base):
    __tablename__ = "password_reset"
    email = Column(String(120), primary_key=True)
    code_hash = Column(String(200), nullable=False)
    sent_at = Column(Float, nullable=False)
    tries = Column(Integer, default=0)


class EmailLog(Base):
    __tablename__ = "email_log"
    id = Column(Integer, primary_key=True)
    event = Column(String(40), default="")
    company_id = Column(Integer, nullable=True)
    recipient = Column(String(200), default="")
    subject = Column(String(250), default="")
    status = Column(String(10), default="queued")  # queued | sent | failed
    error = Column(String(250), default="")
    created = Column(String(30), default="")


class SysUser(Base):
    __tablename__ = "sys_user"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(120), unique=True, nullable=False)
    username = Column(String(60), nullable=True)  # optional second way to sign in
    role = Column(String(30), default="User")  # User, Administrator
    company_name = Column(String(120), default="Nexus Tech India Pvt Ltd")
    self_attendance_edit = Column(Boolean, default=True)
    portal_access = Column(Boolean, default=True)
    active = Column(Boolean, default=True)
    last_auth = Column(String(30), default="2026-12-04 09:00:00")
