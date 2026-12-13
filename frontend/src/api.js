import { activeCompanyId } from './utils/companyScope';

const API_BASE =
  window.location.protocol === 'https:'
    ? '/api/v1'
    : `http://${window.location.hostname}:8001/api/v1`;

// Payroll is stored per company on the server: send the selected one.
function forCompany(path, options) {
  const id = activeCompanyId();
  if (!id || !path.startsWith('/payroll')) return [path, options];
  const [route, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  params.set('company_id', id);
  let { body } = options;
  if (body) {
    const parsed = JSON.parse(body);
    if (parsed && !Array.isArray(parsed)) body = JSON.stringify({ ...parsed, company_id: id });
  }
  return [`${route}?${params}`, body ? { ...options, body } : options];
}

async function request(rawPath, rawOptions = {}) {
  const [path, options] = forCompany(rawPath, rawOptions);
  const token = localStorage.getItem('nx_token');
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });
  if (!res.ok) {
    if (res.status === 401 && token && path !== '/auth/login') {
      // The session ended (expired, or the password changed): back to the sign-in page.
      localStorage.removeItem('nx_token');
      window.location.reload();
    }
    const text = await res.text();
    let detail = text;
    try {
      detail = JSON.parse(text).detail || text;
    } catch {
      // not JSON
    }
    throw new Error(typeof detail === 'string' && detail ? detail : text || `HTTP ${res.status}`);
  }
  return res.json();
}

export const api = {
  login: async (email, password) => {
    const res = await request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    if (res?.access_token) localStorage.setItem('nx_token', res.access_token);
    return res;
  },
  forgotPassword: (login) => request('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ login }) }),
  resetPassword: (login, code, new_password) => request('/auth/reset-password', { method: 'POST', body: JSON.stringify({ login, code, new_password }) }),
  listMailServers: () => request('/mail/servers'),
  createMailServer: (payload) => request('/mail/servers', { method: 'POST', body: JSON.stringify(payload) }),
  updateMailServer: (id, payload) => request(`/mail/servers/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteMailServer: (id) => request(`/mail/servers/${id}`, { method: 'DELETE' }),
  testMailServer: (id, to = '') => request(`/mail/servers/${id}/test?to=${encodeURIComponent(to)}`, { method: 'POST' }),
  fetchMail: (id) => request(`/mail/servers/${id}/fetch`, { method: 'POST' }),
  mailInbox: () => request('/mail/inbox'),
  mailNotifications: () => request('/mail/notifications'),
  setMailNotification: (key, enabled) => request('/mail/notifications', { method: 'PUT', body: JSON.stringify({ key, enabled }) }),
  mailLog: () => request('/mail/log'),
  publicJobs: () => request('/public/jobs'),
  changePassword: async (current_password, new_password) => {
    const res = await request('/auth/change-password', { method: 'POST', body: JSON.stringify({ current_password, new_password }) });
    localStorage.setItem('nx_token', res.access_token);
  },
  setPassword: (email, password) => request('/auth/set-password', { method: 'POST', body: JSON.stringify({ email, password }) }),
  bootstrap: (country = 'ALL') => request(`/bootstrap?country=${encodeURIComponent(country)}`),
  createCompany: (payload) => request('/companies', { method: 'POST', body: JSON.stringify(payload) }),
  updateCompany: (id, payload) => request(`/companies/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  activateCompany: (id) => request(`/companies/${id}/activate`, { method: 'PATCH' }),
  createEmployee: (payload) => request('/employees', { method: 'POST', body: JSON.stringify(payload) }),
  updateEmployee: (id, payload) => request(`/employees/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  fetchEmployeeResumePdf: async (id, download = false) => {
    const token = localStorage.getItem('nx_token');
    const res = await fetch(`${API_BASE}/employees/${id}/resume-pdf?download=${download ? 'true' : 'false'}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
    return res.blob();
  },
  duplicateEmployee: (id) => request(`/employees/${id}/duplicate`, { method: 'POST' }),
  deleteEmployee: (id) => request(`/employees/${id}`, { method: 'DELETE' }),
  createDepartment: (payload) => request('/departments', { method: 'POST', body: JSON.stringify(payload) }),
  createJob: (payload) => request('/jobs', { method: 'POST', body: JSON.stringify(payload) }),
  toggleJobPublish: (id) => request(`/jobs/${id}/toggle`, { method: 'PATCH' }),
  createDevice: (payload) => request('/devices', { method: 'POST', body: JSON.stringify(payload) }),
  updateAttendance: (id, payload) => request(`/attendance/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  updateSettings: (payload) => request('/settings', { method: 'PUT', body: JSON.stringify(payload) }),
  createUser: (payload) => request('/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (id, payload) => request(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  createLeaveAllocation: (payload) => request('/leave-allocations', { method: 'POST', body: JSON.stringify(payload) }),
  createHoliday: (payload) => request('/holidays', { method: 'POST', body: JSON.stringify(payload) }),
  updateWorkEntryState: (id, state) => request(`/work-entries/${id}/state?state=${encodeURIComponent(state)}`, { method: 'PATCH' }),
  simulatePayroll: (payload) => request('/payroll/simulate', { method: 'POST', body: JSON.stringify(payload) }),
  updateSeparationState: (id, state) => request(`/separations/${id}/state?state=${encodeURIComponent(state)}`, { method: 'PATCH' }),
  punchAttendance: (payload) => request('/attendance/punch', { method: 'POST', body: JSON.stringify(payload) }),
  syncDevice: (id) => request(`/devices/${id}/sync`, { method: 'POST' }),
  createLeave: (payload) => request('/leaves', { method: 'POST', body: JSON.stringify(payload) }),
  actionLeave: (id, action, remark = '') =>
    request(`/leaves/${id}/action`, { method: 'PATCH', body: JSON.stringify({ action, remark }) }),
  runPayroll: (country_code, period_label) =>
    request('/payroll/run', { method: 'POST', body: JSON.stringify({ country_code, period_label }) }),
  updatePayslipState: (id, state) =>
    request(`/payroll/${id}/state?state=${encodeURIComponent(state)}`, { method: 'PATCH' }),
  createApplicant: (payload) =>
    request('/recruitment/applicants', { method: 'POST', body: JSON.stringify(payload) }),
  moveApplicantStage: (id, stage) =>
    request(`/recruitment/applicants/${id}/stage?stage=${encodeURIComponent(stage)}`, { method: 'PATCH' }),
  createExpense: (payload) => request('/expenses', { method: 'POST', body: JSON.stringify(payload) }),
  updateExpenseState: (id, state) =>
    request(`/expenses/${id}/state?state=${encodeURIComponent(state)}`, { method: 'PATCH' }),
  createTimesheet: (payload) => request('/timesheets', { method: 'POST', body: JSON.stringify(payload) }),
  createSeparation: (payload) => request('/separations', { method: 'POST', body: JSON.stringify(payload) }),
  getChatter: (model, resId) => request(`/chatter/${encodeURIComponent(model)}/${resId}`),
  postChatter: (payload) => request('/chatter', { method: 'POST', body: JSON.stringify(payload) }),
  getRbacConfig: () => request('/rbac/config'),
  updateRbacConfig: (payload) => request('/rbac/config', { method: 'PUT', body: JSON.stringify(payload) }),
  getWorkflowsConfig: () => request('/workflows/config'),
  updateWorkflowsConfig: (payload) => request('/workflows/config', { method: 'PUT', body: JSON.stringify(payload) }),
  createAttendanceCorrection: (payload) => request('/attendance-corrections', { method: 'POST', body: JSON.stringify(payload) }),
  actionAttendanceCorrection: (id, action) => request(`/attendance-corrections/${id}/action`, { method: 'PATCH', body: JSON.stringify({ action }) }),
  getAuditLogs: () => request('/audit-logs'),
  markNotificationsRead: () => request('/notifications/read-all', { method: 'POST' }),
  getMyInbox: () => request('/approvals/my-inbox'),
  actionApproval: (module, recordId, action, comments = '') =>
    request(`/approvals/${module}/${recordId}/action`, { method: 'POST', body: JSON.stringify({ action, comments }) }),

  // --- Salary Rules & Payroll Engine ---
  downloadPayrollFile: async (path, filename) => {
    const token = localStorage.getItem('nx_token');
    const res = await fetch(`${API_BASE}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(await res.text() || `HTTP ${res.status}`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  },
  getPayrollDashboard: (params = '') => request(`/payroll/dashboard${params ? `?${params}` : ''}`),
  listSalaryComponents: (params = '') => request(`/payroll/components${params ? `?${params}` : ''}`),
  createSalaryComponent: (payload) => request('/payroll/components', { method: 'POST', body: JSON.stringify(payload) }),
  updateSalaryComponent: (id, payload) => request(`/payroll/components/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteSalaryComponent: (id, archiveOnly = false) => request(`/payroll/components/${id}?archive_only=${archiveOnly}`, { method: 'DELETE' }),
  listSalaryStructures: () => request('/payroll/structures'),
  createSalaryStructure: (payload) => request('/payroll/structures', { method: 'POST', body: JSON.stringify(payload) }),
  updateSalaryStructure: (id, payload) => request(`/payroll/structures/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  duplicateSalaryStructure: (id) => request(`/payroll/structures/${id}/duplicate`, { method: 'POST' }),
  listSalaryRules: (params = '') => request(`/payroll/rules${params ? `?${params}` : ''}`),
  createSalaryRule: (payload) => request('/payroll/rules', { method: 'POST', body: JSON.stringify(payload) }),
  getSalaryRule: (id) => request(`/payroll/rules/${id}`),
  updateSalaryRule: (id, payload) => request(`/payroll/rules/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  duplicateSalaryRule: (id) => request(`/payroll/rules/${id}/duplicate`, { method: 'POST' }),
  archiveSalaryRule: (id, isActive = null) => request(`/payroll/rules/${id}/archive${isActive !== null ? `?is_active=${isActive}` : ''}`, { method: 'POST' }),
  importSalaryRules: (payload) => request('/payroll/rules/import', { method: 'POST', body: JSON.stringify(payload) }),
  exportSalaryRules: () => request('/payroll/rules/export'),
  deleteSalaryRule: (id) => request(`/payroll/rules/${id}`, { method: 'DELETE' }),
  getPayrollVariables: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        qs.set(k, Array.isArray(v) ? v.join(',') : String(v));
      }
    });
    const qStr = qs.toString();
    return request(`/payroll/rules/variables${qStr ? `?${qStr}` : ''}`);
  },
  validateSalaryFormula: (payload) => request('/payroll/rules/validate', { method: 'POST', body: JSON.stringify(payload) }),
  previewSalaryRules: (payload) => request('/payroll/rules/preview', { method: 'POST', body: JSON.stringify(payload) }),
  testSalaryRule: (payload) => request('/payroll/rules/test', { method: 'POST', body: JSON.stringify(payload) }),
  listRuleCategories: () => request('/payroll/rule-categories'),
  createRuleCategory: (payload) => request('/payroll/rule-categories', { method: 'POST', body: JSON.stringify(payload) }),
  updateRuleCategory: (id, payload) => request(`/payroll/rule-categories/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteRuleCategory: (id) => request(`/payroll/rule-categories/${id}`, { method: 'DELETE' }),
  listRuleParameters: () => request('/payroll/rule-parameters'),
  createRuleParameter: (payload) => request('/payroll/rule-parameters', { method: 'POST', body: JSON.stringify(payload) }),
  updateRuleParameter: (id, payload) => request(`/payroll/rule-parameters/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteRuleParameter: (id) => request(`/payroll/rule-parameters/${id}`, { method: 'DELETE' }),
  listSalaryInputTypes: () => request('/payroll/inputs'),
  createSalaryInputType: (payload) => request('/payroll/inputs', { method: 'POST', body: JSON.stringify(payload) }),
  updateSalaryInputType: (id, payload) => request(`/payroll/inputs/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteSalaryInputType: (id) => request(`/payroll/inputs/${id}`, { method: 'DELETE' }),
  listEmployeeRuleInputs: (empId = null) => request(`/payroll/employee-inputs${empId ? `?employee_id=${empId}` : ''}`),
  createEmployeeRuleInput: (payload) => request('/payroll/employee-inputs', { method: 'POST', body: JSON.stringify(payload) }),
  deleteEmployeeRuleInput: (id) => request(`/payroll/employee-inputs/${id}`, { method: 'DELETE' }),
  listStructureRules: (structId) => request(`/payroll/structures/${structId}/rules`),
  assignStructureRule: (structId, payload) => request(`/payroll/structures/${structId}/rules`, { method: 'POST', body: JSON.stringify(payload) }),
  removeStructureRule: (structId, ruleId) => request(`/payroll/structures/${structId}/rules/${ruleId}`, { method: 'DELETE' }),
  reorderStructureRules: (structId, items) => request(`/payroll/structures/${structId}/rules/sequence`, { method: 'PUT', body: JSON.stringify({ items }) }),
  getSalaryRulesSettings: () => request('/payroll/rules-settings'),
  updateSalaryRulesSettings: (payload) => request('/payroll/rules-settings', { method: 'PUT', body: JSON.stringify(payload) }),
  getBrandingSettings: () => request('/payroll/branding-settings'),
  updateBrandingSettings: (payload) => request('/payroll/branding-settings', { method: 'PUT', body: JSON.stringify(payload) }),
  listEmployeeSalaries: () => request('/payroll/employee-salaries'),
  getEmployeeSalary: (empId) => request(`/payroll/employee-salaries/${empId}`),
  assignEmployeeSalary: (payload) => request('/payroll/employee-salaries', { method: 'POST', body: JSON.stringify(payload) }),
  reviseEmployeeSalary: (empId, payload) => request(`/payroll/employee-salaries/${empId}/revision`, { method: 'POST', body: JSON.stringify(payload) }),
  listPayrollAdjustments: (periodId = null) => request(`/payroll/adjustments${periodId ? `?period_id=${periodId}` : ''}`),
  createPayrollAdjustment: (payload) => request('/payroll/adjustments', { method: 'POST', body: JSON.stringify(payload) }),
  listStatutoryConfigs: () => request('/payroll/statutory'),
  createStatutoryConfig: (payload) => request('/payroll/statutory', { method: 'POST', body: JSON.stringify(payload) }),
  updateStatutoryConfig: (id, payload) => request(`/payroll/statutory/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  listPayrollPeriods: () => request('/payroll/periods'),
  createPayrollPeriod: (payload) => request('/payroll/periods', { method: 'POST', body: JSON.stringify(payload) }),
  listPayrollRuns: () => request('/payroll/runs'),
  createPayrollRun: (payload) => request('/payroll/runs', { method: 'POST', body: JSON.stringify(payload) }),
  calculatePayrollRun: (id) => request(`/payroll/runs/${id}/calculate`, { method: 'POST' }),
  previewPayrollRun: (id) => request(`/payroll/runs/${id}/preview`),
  reviewPayrollRun: (id, comments = '') => request(`/payroll/runs/${id}/review`, { method: 'POST', body: JSON.stringify({ comments }) }),
  submitPayrollRun: (id, comments = '') => request(`/payroll/runs/${id}/submit`, { method: 'POST', body: JSON.stringify({ comments }) }),
  approvePayrollRun: (id, comments = '') => request(`/payroll/runs/${id}/approve`, { method: 'POST', body: JSON.stringify({ comments }) }),
  rejectPayrollRun: (id, comments = '') => request(`/payroll/runs/${id}/reject`, { method: 'POST', body: JSON.stringify({ comments }) }),
  lockPayrollRun: (id, comments = '') => request(`/payroll/runs/${id}/lock`, { method: 'POST', body: JSON.stringify({ comments }) }),
  payPayrollRun: (id, payment_reference = '', comments = '') => request(`/payroll/runs/${id}/pay`, { method: 'POST', body: JSON.stringify({ payment_reference, comments }) }),
  cancelPayrollRun: (id, comments = '') => request(`/payroll/runs/${id}/cancel`, { method: 'POST', body: JSON.stringify({ comments }) }),
  listPayrollPayslips: (period = 'ALL') => request(`/payroll/payslips?period_code=${encodeURIComponent(period)}`),
  getPayrollReport: (key, params = '') => request(`/payroll/reports/${key}${params ? `?${params}` : ''}`),
  getPayrollAuditLogs: () => request('/payroll/audit-logs'),

  // --- Employee Break Settings (Manager Create/Edit Only) ---
  getBreakSettings: () => request('/employee-break-settings'),
  createBreakOption: (payload) => request('/employee-break-settings/breaks', { method: 'POST', body: JSON.stringify(payload) }),
  updateBreakOption: (id, payload) => request(`/employee-break-settings/breaks/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteBreakOption: (id) => request(`/employee-break-settings/breaks/${id}`, { method: 'DELETE' }),
  updateEmployeeBreakOverrides: (empId, overrides) => request(`/employee-break-settings/employee-overrides/${empId}`, { method: 'PUT', body: JSON.stringify({ overrides }) }),
};
