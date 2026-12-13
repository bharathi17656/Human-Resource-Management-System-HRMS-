import json
from datetime import datetime
from typing import Optional
from fastapi import Depends, HTTPException, Header
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.models import HrEmployee, SysUser, SystemSetting

ROLE_LABELS = {
    "employee": "Employee",
    "manager": "Manager",
    "hr_admin": "HR Administrator",
    "system_admin": "System Administrator",
}

DEFAULT_ROLE_PERMISSIONS = {
    "employee": {
        "dashboard_type": "employee",
        "allowed_modules": ["home", "employees", "attendance", "timeoff", "timesheets_fleet", "expenses", "payroll"],
        "scope": "own",
        "modules": {
            "employees": {"view": True, "create": False, "edit": True, "delete": False, "scope": "own"},
            "attendance": {"view": True, "create": True, "edit": True, "approve": False, "scope": "own"},
            "timeoff": {"view": True, "create": True, "edit": True, "approve": False, "reject": False, "delete": True, "scope": "own"},
            "timesheets_fleet": {"view": True, "create": True, "approve": False, "scope": "own"},
            "expenses": {"view": True, "create": True, "approve": False, "scope": "own"},
            "payroll": {"view": True, "create": False, "edit": False, "approve": False, "rules_settings": False, "scope": "own"},
            "recruitment": {"view": False, "create": False, "edit": False, "scope": "none"},
            "separation": {"view": False, "create": False, "approve": False, "scope": "none"},
            "companies": {"view": False, "create": False, "edit": False, "scope": "none"},
            "settings": {"view": False, "edit": False, "configure": False, "scope": "none"},
            "break_settings": {"view": True, "create": False, "edit": False, "delete": False, "scope": "own"},
        },
    },
    "manager": {
        "dashboard_type": "manager",
        "allowed_modules": ["home", "employees", "attendance", "timeoff", "timesheets_fleet", "expenses", "payroll", "recruitment"],
        "scope": "assigned_team",
        "modules": {
            "employees": {"view": True, "create": False, "edit": False, "delete": False, "scope": "assigned_team"},
            "attendance": {"view": True, "create": True, "edit": True, "approve": True, "scope": "assigned_team"},
            "timeoff": {"view": True, "create": True, "edit": True, "approve": True, "reject": True, "delete": False, "scope": "assigned_team"},
            "timesheets_fleet": {"view": True, "create": True, "approve": True, "scope": "assigned_team"},
            "expenses": {"view": True, "create": True, "approve": True, "reject": True, "scope": "assigned_team"},
            "payroll": {"view": True, "create": False, "edit": False, "approve": False, "rules_settings": False, "scope": "assigned_team"},
            "recruitment": {"view": True, "create": False, "edit": True, "scope": "assigned_team"},
            "separation": {"view": False, "create": False, "approve": False, "scope": "none"},
            "companies": {"view": False, "create": False, "edit": False, "scope": "none"},
            "settings": {"view": False, "edit": False, "configure": False, "scope": "none"},
            "break_settings": {"view": True, "create": True, "edit": True, "delete": True, "scope": "assigned_team"},
        },
    },
    "hr_admin": {
        "dashboard_type": "hr_admin",
        "allowed_modules": [
            "home", "employees", "recruitment", "attendance", "timeoff",
            "timesheets_fleet", "payroll", "expenses", "separation", "companies",
        ],
        "scope": "company",
        "modules": {
            "employees": {"view": True, "create": True, "edit": True, "delete": True, "scope": "company"},
            "attendance": {"view": True, "create": True, "edit": True, "approve": True, "scope": "company"},
            "timeoff": {"view": True, "create": True, "edit": True, "approve": True, "reject": True, "configure": True, "scope": "company"},
            "timesheets_fleet": {"view": True, "create": True, "approve": True, "scope": "company"},
            "expenses": {"view": True, "create": True, "approve": True, "reject": True, "scope": "company"},
            "payroll": {"view": True, "create": True, "edit": True, "submit": True, "approve": False, "lock": False, "configure": True, "rules_settings": True, "scope": "company"},
            "recruitment": {"view": True, "create": True, "edit": True, "scope": "company"},
            "separation": {"view": True, "create": True, "approve": True, "scope": "company"},
            "companies": {"view": True, "create": False, "edit": False, "scope": "company"},
            "settings": {"view": False, "edit": False, "configure": False, "scope": "none"},
            "break_settings": {"view": True, "create": False, "edit": False, "delete": False, "scope": "company"},
        },
    },
    "system_admin": {
        "dashboard_type": "system_admin",
        "allowed_modules": ["home", "payroll", "companies", "settings"],
        "scope": "system",
        "modules": {
            "employees": {"view": False, "create": False, "edit": False, "delete": False, "scope": "none"},
            "attendance": {"view": False, "create": False, "edit": False, "approve": False, "scope": "none"},
            "timeoff": {"view": False, "create": False, "edit": False, "approve": False, "reject": False, "scope": "none"},
            "timesheets_fleet": {"view": False, "create": False, "approve": False, "scope": "none"},
            "expenses": {"view": False, "create": False, "approve": False, "reject": False, "scope": "none"},
            "payroll": {"view": True, "create": True, "edit": True, "approve": True, "lock": True, "configure": True, "rules_settings": False, "scope": "system"},
            "recruitment": {"view": False, "create": False, "edit": False, "scope": "none"},
            "separation": {"view": False, "create": False, "approve": False, "scope": "none"},
            "companies": {"view": True, "create": True, "edit": True, "scope": "system"},
            "settings": {"view": True, "edit": True, "configure": True, "scope": "system"},
            "break_settings": {"view": True, "create": False, "edit": False, "delete": False, "scope": "system"},
        },
    },
}

DEFAULT_APPROVAL_WORKFLOWS = {
    "leave": {
        "name": "Leave Management Workflow",
        "steps": ["Employee Submit", "Manager Approval", "HR Administrator Verification", "Approved"],
        "require_manager": True,
        "require_hr": True,
    },
    "attendance_correction": {
        "name": "Attendance Correction Workflow",
        "steps": ["Employee Request", "Manager Approval", "HR Administrator Approval"],
        "require_manager": True,
        "require_hr": True,
    },
    "expense": {
        "name": "Expense Management Workflow",
        "steps": ["Employee Claim", "Manager Approval", "HR Verification", "Paid"],
        "require_manager": True,
        "require_hr": True,
    },
    "timesheet": {
        "name": "Timesheet Workflow",
        "steps": ["Employee Submit", "Manager Approval"],
        "require_manager": True,
        "require_hr": False,
    },
}


def get_json_setting(db: Session, key: str, default):
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    if not row:
        return default
    try:
        return json.loads(row.value_json)
    except Exception:
        return default


def set_json_setting(db: Session, key: str, value):
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    if not row:
        row = SystemSetting(key=key, value_json=json.dumps(value))
        db.add(row)
    else:
        row.value_json = json.dumps(value)
    db.commit()
    return value


def get_rbac_config(db: Session):
    return get_json_setting(db, "rbac_config", DEFAULT_ROLE_PERMISSIONS)


def get_approval_workflows(db: Session):
    return get_json_setting(db, "approval_workflows", DEFAULT_APPROVAL_WORKFLOWS)


def log_audit(
    db: Session,
    user: dict,
    action: str,
    module: str,
    record_id: str = "",
    prev_val: str = "",
    new_val: str = "",
    reason: str = "",
):
    logs = get_json_setting(db, "audit_logs", [])
    logs.insert(0, {
        "id": len(logs) + 1,
        "timestamp": datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S UTC"),
        "user_name": user.get("name", "System"),
        "user_email": user.get("email", ""),
        "role_key": user.get("role_key", "hr_admin"),
        "employee_id": user.get("employee_id"),
        "action": action,
        "module": module,
        "record_id": str(record_id),
        "prev_value": str(prev_val),
        "new_value": str(new_val),
        "reason": reason,
    })
    set_json_setting(db, "audit_logs", logs[:150])


def push_notification(
    db: Session,
    target_roles: list,
    title: str,
    message: str,
    module: str,
    employee_id: int = None,
):
    items = get_json_setting(db, "notifications", [])
    items.insert(0, {
        "id": len(items) + 1,
        "timestamp": datetime.utcnow().strftime("%Y-%m-%d %H:%M"),
        "target_roles": target_roles,
        "employee_id": employee_id,
        "title": title,
        "message": message,
        "module": module,
        "read": False,
    })
    set_json_setting(db, "notifications", items[:80])


def has_permission(db: Session, user: dict, perm_key: str, action: Optional[str] = None) -> bool:
    """Centralized permission check supporting both 'module.action' and (module, action)."""
    if action is not None:
        module = perm_key
    elif "." in perm_key:
        module, action = perm_key.split(".", 1)
    else:
        return False
    role_key = user.get("role_key", "employee")
    rbac = get_rbac_config(db)
    role_cfg = rbac.get(role_key, DEFAULT_ROLE_PERMISSIONS.get("employee"))
    mod_cfg = role_cfg.get("modules", {}).get(module, {})
    return bool(mod_cfg.get(action, False))


def can_access_record(db: Session, user: dict, module: str, record_emp_id: int, all_emps: list) -> bool:
    """Centralized data-scope validation (own / assigned_team / company / system)."""
    role_key = user.get("role_key", "employee")
    rbac = get_rbac_config(db)
    role_cfg = rbac.get(role_key, DEFAULT_ROLE_PERMISSIONS.get("employee"))
    mod_cfg = role_cfg.get("modules", {}).get(module, {})
    scope = mod_cfg.get("scope", role_cfg.get("scope", "own"))
    if scope in ("company", "system"):
        return True
    if scope == "own":
        return record_emp_id == user.get("employee_id")
    if scope == "assigned_team":
        emp_id = user.get("employee_id")
        me = next((e for e in all_emps if e["id"] == emp_id), None)
        my_name = me["name"] if me else ""
        my_dept = me["department_name"] if me else ""
        team_ids = {
            e["id"] for e in all_emps
            if e["id"] == emp_id or e.get("manager_name") == my_name or e.get("department_name") == my_dept
        }
        return record_emp_id in team_ids
    return False


def require_permission(db: Session, user: dict, module: str, action: str):
    role_key = user.get("role_key", "hr_admin")
    rbac = get_rbac_config(db)
    role_cfg = rbac.get(role_key, DEFAULT_ROLE_PERMISSIONS.get("employee"))
    mod_cfg = role_cfg.get("modules", {}).get(module, {})
    if not mod_cfg.get(action, False):
        raise HTTPException(
            status_code=403,
            detail=f"Permission denied: role '{ROLE_LABELS.get(role_key, role_key)}' cannot '{action}' in '{module}'.",
        )
    return mod_cfg


PERSONA_DIRECTORY = {
    "employee01": {"name": "Rohan Verma (employee01)", "role": "Employee", "role_key": "employee", "country_scope": "SA", "employee_id": 5},
    "employee01@nexushrms.com": {"name": "Rohan Verma (employee01)", "role": "Employee", "role_key": "employee", "country_scope": "SA", "employee_id": 5},
    "employee@nexushrms.com": {"name": "Rohan Verma", "role": "Employee", "role_key": "employee", "country_scope": "SA", "employee_id": 5},
    "ess@nexushrms.com": {"name": "Rohan Verma (Employee)", "role": "Employee", "role_key": "employee", "country_scope": "SA", "employee_id": 5},
    "manager01": {"name": "Arjun Mehta (manager01)", "role": "Manager", "role_key": "manager", "country_scope": "IN", "employee_id": 1},
    "manager01@nexushrms.com": {"name": "Arjun Mehta (manager01)", "role": "Manager", "role_key": "manager", "country_scope": "IN", "employee_id": 1},
    "manager@nexushrms.com": {"name": "Arjun Mehta (Manager)", "role": "Manager", "role_key": "manager", "country_scope": "IN", "employee_id": 1},
    "hradmin01": {"name": "Priya Nair (hradmin01)", "role": "HR Administrator", "role_key": "hr_admin", "country_scope": "ALL", "employee_id": 2},
    "hradmin01@nexushrms.com": {"name": "Priya Nair (hradmin01)", "role": "HR Administrator", "role_key": "hr_admin", "country_scope": "ALL", "employee_id": 2},
    "hr@nexushrms.com": {"name": "Priya Nair (HR Admin)", "role": "HR Administrator", "role_key": "hr_admin", "country_scope": "ALL", "employee_id": 2},
    "admin@nexushrms.com": {"name": "Group HR Director", "role": "HR Administrator", "role_key": "hr_admin", "country_scope": "ALL", "employee_id": 1},
    "india@nexushrms.com": {"name": "Priya Nair (India HR)", "role": "HR Administrator", "role_key": "hr_admin", "country_scope": "IN", "employee_id": 2},
    "oman@nexushrms.com": {"name": "Amina Al-Balushi (Oman HR)", "role": "HR Administrator", "role_key": "hr_admin", "country_scope": "OM", "employee_id": 3},
    "saudi@nexushrms.com": {"name": "Tariq Al-Qahtani (KSA HR)", "role": "HR Administrator", "role_key": "hr_admin", "country_scope": "SA", "employee_id": 4},
    "uae@nexushrms.com": {"name": "Fatima Al-Mansoori (UAE HR)", "role": "HR Administrator", "role_key": "hr_admin", "country_scope": "AE", "employee_id": 6},
    "admin01": {"name": "System Administrator (admin01)", "role": "System Administrator", "role_key": "system_admin", "country_scope": "ALL", "employee_id": 0},
    "admin01@nexushrms.com": {"name": "System Administrator (admin01)", "role": "System Administrator", "role_key": "system_admin", "country_scope": "ALL", "employee_id": 0},
    "sysadmin@nexushrms.com": {"name": "System Administrator", "role": "System Administrator", "role_key": "system_admin", "country_scope": "ALL", "employee_id": 0},
}


from app.services.auth import user_from_header


def get_current_user(authorization: Optional[str] = Header(None), db: Session = Depends(get_db)) -> dict:
    user = user_from_header(db, authorization)
    if not user:
        raise HTTPException(401, "Please sign in again")
    return user


def upgrade_rbac_for_payroll(db: Session):
    """Ensure stored rbac_config includes payroll module permissions for all 4 roles."""
    row = db.query(SystemSetting).filter(SystemSetting.key == "rbac_config").first()
    if not row:
        return
    try:
        cfg = json.loads(row.value_json)
    except Exception:
        return
    changed = False
    for rk, default_role in DEFAULT_ROLE_PERMISSIONS.items():
        if rk not in cfg:
            cfg[rk] = default_role
            changed = True
            continue
        mods = cfg[rk].setdefault("allowed_modules", [])
        if "payroll" not in mods and "payroll" in default_role["allowed_modules"]:
            mods.append("payroll")
            changed = True
        mod_map = cfg[rk].setdefault("modules", {})
        if mod_map.get("payroll") != default_role["modules"]["payroll"]:
            mod_map["payroll"] = default_role["modules"]["payroll"]
            changed = True
        if mod_map.get("break_settings") != default_role["modules"]["break_settings"]:
            mod_map["break_settings"] = default_role["modules"]["break_settings"]
            changed = True
    if changed:
        row.value_json = json.dumps(cfg)
        db.commit()
