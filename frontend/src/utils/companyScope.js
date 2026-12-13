// The top-bar selector shows one company at a time. The server returns everything
// (country=ALL) and the records are narrowed here.
const KEY = 'nx_company';

export const activeCompanyId = () => Number(localStorage.getItem(KEY)) || 0;

export const saveCompanyId = (id) => localStorage.setItem(KEY, String(id || 0));

export function scopeToCompany(data, companyId) {
  if (!data || !companyId) return data;
  const company = (data.companies || []).find((c) => c.id === companyId);
  if (!company) return data;

  const own = (list) => (list || []).filter((r) => r.company_id === companyId);
  const employees = own(data.employees);
  const ids = new Set(employees.map((e) => e.id));
  const byEmployee = (list) => (list || []).filter((r) => ids.has(r.employee_id));
  const byCountry = (list) =>
    (list || []).filter((r) => !r.country_code || r.country_code === 'ALL' || r.country_code === company.country_code);

  const leaves = byEmployee(data.leaves);
  const payslips = own(data.payslips);
  const applicants = own(data.applicants);
  const active = employees.filter((e) => e.active !== false);

  return {
    ...data,
    employees,
    departments: own(data.departments),
    jobs: own(data.jobs),
    devices: own(data.devices),
    fleet: own(data.fleet),
    applicants,
    payslips,
    leaves,
    attendances: byEmployee(data.attendances),
    attendance_corrections: byEmployee(data.attendance_corrections),
    leave_allocations: byEmployee(data.leave_allocations),
    work_entries: byEmployee(data.work_entries),
    expenses: byEmployee(data.expenses),
    timesheets: byEmployee(data.timesheets),
    separations: byEmployee(data.separations),
    holidays: byCountry(data.holidays),
    leave_types: byCountry(data.leave_types),
    kpis: {
      total_employees: active.length,
      present_today: active.filter((e) => e.attendance_state === 'present').length,
      pending_leaves: leaves.filter((l) => l.state === 'confirm' || l.state === 'validate1').length,
      total_payslips: payslips.length,
      open_applicants: applicants.length,
    },
  };
}
