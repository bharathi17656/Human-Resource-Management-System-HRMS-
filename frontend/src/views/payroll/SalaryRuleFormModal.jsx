import { activeCompanyId } from '../../utils/companyScope';
import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Code2,
  Play,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../../api';
import SalaryRuleVariablesPanel from './SalaryRuleVariablesPanel';

const LEGACY_METHODS = [
  { id: 'fixed', label: 'Fixed Amount' },
  { id: 'pct_ctc', label: 'Percentage of CTC' },
  { id: 'pct_gross', label: 'Percentage of Gross Target' },
  { id: 'pct_basic', label: 'Percentage of Basic Salary' },
  { id: 'pct_component', label: 'Percentage of Another Component' },
  { id: 'balance', label: 'Balance Remainder' },
  { id: 'formula', label: 'Formula-Based (Safe AST)' },
  { id: 'attendance', label: 'Attendance-Based' },
  { id: 'daily', label: 'Daily Rate' },
  { id: 'hourly', label: 'Hourly / Overtime Rate' },
  { id: 'statutory', label: 'Statutory / Slab-Based' },
];

const EMPTY_FORM = {
  company_id: 1,
  name: '',
  code: '',
  description: '',
  category: 'earning',
  category_id: '',
  category_code: 'ALLOWANCE',
  component_id: '',
  structure_id: '',
  structure_ids: [],
  parent_rule_id: '',
  country_code: 'IN',
  sequence: 50,
  is_active: true,
  appears_on_payslip: true,
  display_policy: 'always',
  contributes_to_employer_cost: false,
  view_on_employer_cost_dashboard: false,
  view_on_payroll_reporting: true,
  effective_from: '2026-04-01',
  effective_to: '',
  calc_method: 'fixed',
  base_component_code: 'BASIC',
  percentage: 0,
  fixed_amount: 0,
  formula_expr: '',
  statutory_type: '',
  is_prorated: false,
  rounding_mode: 'nearest_rupee',
  condition_select: 'none',
  condition_range: 'contract.wage',
  condition_range_min: 0,
  condition_range_max: 25000,
  condition_other_input_code: '',
  condition_python: 'result = employee.pf_applicable',
  input_usage: 'payslip',
  input_section: 'Inputs',
  input_unit: 'monetary',
  input_description: '',
  input_default_value: 0,
  input_suffix: '',
  depends_on_rule_id: '',
  amount_select: 'percentage',
  quantity_expr: '1.0',
  amount_fix: 0,
  amount_percentage_base: 'categories.BASIC',
  amount_percentage: 50,
  amount_other_input_code: '',
  amount_python_compute: 'result = contract.wage * 0.10\nresult_qty = 1.0\nresult_rate = 100.0',
  partner_name: '',
  is_employer_contribution: false,
  contribution_type: '',
  contribution_description: '',
  internal_description: '',
  calculation_explanation: '',
  payslip_description: '',
  internal_notes: '',
  display_color: '#0F172A',
  is_title_only: false,
  is_indented: false,
  space_above: false,
  is_bold: false,
  is_underline: false,
  is_italic: false,
  debit_account: '',
  credit_account: '',
  analytic_account: '',
  split_on_names: false,
  exclude_from_net: false,
  set_employee_on_account_line: false,
  conditions: [],
};

export default function SalaryRuleFormModal({
  open,
  onClose,
  initialRule,
  readOnly = false,
  rules = [],
  components = [],
  structures = [],
  ruleCategories = [],
  inputTypes = [],
  employees = [],
  periods = [],
  reloadAll,
  notify,
}) {
  const [tab, setTab] = useState('general');
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [validationRes, setValidationRes] = useState(null);

  // Preview Tab State
  const [testEmpId, setTestEmpId] = useState('');
  const [testPeriodId, setTestPeriodId] = useState('');
  const [testInputCode, setTestInputCode] = useState('BONUS');
  const [testInputVal, setTestInputVal] = useState('0');
  const [testRunning, setTestRunning] = useState(false);
  const [testResult, setTestResult] = useState(null);

  // Available Payroll Variables Panel State & Caret Tracking
  const [varCategories, setVarCategories] = useState([]);
  const [varMeta, setVarMeta] = useState({});
  const [varLoading, setVarLoading] = useState(false);
  const [varError, setVarError] = useState('');
  const [varSearch, setVarSearch] = useState('');
  const [activeField, setActiveField] = useState('amount_percentage_base');
  const fieldRefs = useRef({});
  const caretRef = useRef({});

  useEffect(() => {
    if (!open) return;
    setTab('general');
    setErrMsg('');
    setValidationRes(null);
    setTestResult(null);
    setVarSearch('');
    caretRef.current = {};
    const firstEmp = employees.find((e) => Number(e.company_id || 1) === (activeCompanyId() || 1) && e.active !== false) || employees[0];
    setTestEmpId(firstEmp ? String(firstEmp.id) : '');
    setTestPeriodId(periods[0] ? String(periods[0].id) : '');

    if (initialRule) {
      const nextAmtSelect = initialRule.amount_select || 'percentage';
      setActiveField(
        nextAmtSelect === 'code'
          ? 'amount_python_compute'
          : nextAmtSelect === 'fix'
            ? 'quantity_expr'
            : nextAmtSelect === 'legacy'
              ? 'formula_expr'
              : 'amount_percentage_base',
      );
      setForm({
        ...EMPTY_FORM,
        ...initialRule,
        category_id: initialRule.category_id ? String(initialRule.category_id) : '',
        component_id: initialRule.component_id ? String(initialRule.component_id) : '',
        structure_id: initialRule.structure_id ? String(initialRule.structure_id) : '',
        structure_ids: initialRule.structure_ids || (initialRule.structure_id ? [initialRule.structure_id] : []),
        parent_rule_id: initialRule.parent_rule_id ? String(initialRule.parent_rule_id) : '',
        depends_on_rule_id: initialRule.depends_on_rule_id ? String(initialRule.depends_on_rule_id) : '',
        conditions: initialRule.conditions || [],
      });
    } else {
      setActiveField('amount_percentage_base');
      const defCat = ruleCategories.find((c) => c.code === 'ALLOWANCE') || ruleCategories[0];
      const defStructIds = structures[0] ? [structures[0].id] : [];
      setForm({
        ...EMPTY_FORM,
        category_id: defCat ? String(defCat.id) : '',
        category_code: defCat ? defCat.code : 'ALLOWANCE',
        structure_id: structures[0] ? String(structures[0].id) : '',
        structure_ids: defStructIds,
      });
    }
  }, [open, initialRule]);

  // Fetch live context-aware Payroll Variables when modal/sequence/structure/employee/period/search change
  const structKey = (form.structure_ids || []).join(',');
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setVarLoading(true);
      try {
        const res = await api.getPayrollVariables({
          company_id: 1,
          structure_id: form.structure_ids[0] || form.structure_id || undefined,
          structure_ids: form.structure_ids?.length ? form.structure_ids : undefined,
          sequence: form.sequence !== '' && form.sequence !== null ? Number(form.sequence) : undefined,
          employee_id: testEmpId ? Number(testEmpId) : undefined,
          period_id: testPeriodId ? Number(testPeriodId) : undefined,
          exclude_rule_code: form.code ? String(form.code).toUpperCase().trim() : undefined,
          search: varSearch || undefined,
        });
        if (!cancelled) {
          setVarCategories(res.categories || []);
          setVarMeta(res.meta || {});
          setVarError('');
        }
      } catch (err) {
        if (!cancelled) setVarError(err.message || 'Could not load payroll variables');
      } finally {
        if (!cancelled) setVarLoading(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, structKey, form.structure_id, form.sequence, form.code, testEmpId, testPeriodId, varSearch]);

  if (!open) return null;

  const isEditing = Boolean(initialRule?.id);

  const recordFieldCaret = (fieldKey, el) => {
    if (!el) return;
    caretRef.current[fieldKey] = {
      start: typeof el.selectionStart === 'number' ? el.selectionStart : (el.value || '').length,
      end: typeof el.selectionEnd === 'number' ? el.selectionEnd : (el.value || '').length,
      focused: true,
    };
  };

  const bindExprField = (fieldKey) => ({
    ref: (el) => { fieldRefs.current[fieldKey] = el; },
    onFocus: (e) => {
      setActiveField(fieldKey);
      recordFieldCaret(fieldKey, e.target);
    },
    onSelect: (e) => recordFieldCaret(fieldKey, e.target),
    onKeyUp: (e) => recordFieldCaret(fieldKey, e.target),
    onClick: (e) => {
      setActiveField(fieldKey);
      recordFieldCaret(fieldKey, e.target);
    },
  });

  const resolveInsertTarget = () => {
    const visibleTargets = new Set();
    if (form.condition_select === 'range') visibleTargets.add('condition_range');
    if (form.condition_select === 'python') visibleTargets.add('condition_python');
    if (form.amount_select === 'percentage') {
      visibleTargets.add('amount_percentage_base');
      visibleTargets.add('quantity_expr');
    } else if (form.amount_select === 'fix') {
      visibleTargets.add('quantity_expr');
    } else if (form.amount_select === 'code') {
      visibleTargets.add('amount_python_compute');
    } else if (form.amount_select === 'legacy') {
      visibleTargets.add('formula_expr');
    }
    if (activeField && visibleTargets.has(activeField)) return activeField;
    if (form.amount_select === 'code') return 'amount_python_compute';
    if (form.amount_select === 'percentage') return 'amount_percentage_base';
    if (form.amount_select === 'fix') return 'quantity_expr';
    if (form.amount_select === 'legacy') return 'formula_expr';
    if (form.condition_select === 'python') return 'condition_python';
    if (form.condition_select === 'range') return 'condition_range';
    return 'amount_percentage_base';
  };

  const handleInsertVariable = (varCode) => {
    if (readOnly) return;
    const target = resolveInsertTarget();
    setActiveField(target);
    const currentText = String(form[target] ?? '');
    const caret = caretRef.current[target];
    const singleExprFields = new Set(['amount_percentage_base', 'condition_range']);
    let nextValue = currentText;
    let nextPos = currentText.length;

    if (!caret?.focused && singleExprFields.has(target)) {
      nextValue = varCode;
      nextPos = varCode.length;
    } else {
      const start = caret?.focused ? caret.start : currentText.length;
      const end = caret?.focused ? caret.end : currentText.length;
      nextValue = `${currentText.slice(0, start)}${varCode}${currentText.slice(end)}`;
      nextPos = start + varCode.length;
    }

    setForm((prev) => ({
      ...prev,
      [target]: nextValue,
      ...(target === 'formula_expr' ? { statutory_type: '' } : {}),
    }));
    caretRef.current[target] = { start: nextPos, end: nextPos, focused: true };
    requestAnimationFrame(() => {
      const el = fieldRefs.current[target];
      if (el && typeof el.focus === 'function') {
        el.focus();
        if (typeof el.setSelectionRange === 'function') {
          el.setSelectionRange(nextPos, nextPos);
        }
      }
    });
  };

  const buildPayload = () => ({
    ...form,
    company_id: 1,
    code: String(form.code || '').toUpperCase().trim(),
    category_id: form.category_id ? Number(form.category_id) : null,
    component_id: form.component_id ? Number(form.component_id) : null,
    structure_id: form.structure_ids[0] || (form.structure_id ? Number(form.structure_id) : null),
    structure_ids: (form.structure_ids || []).map((x) => Number(x)),
    parent_rule_id: form.parent_rule_id ? Number(form.parent_rule_id) : null,
    depends_on_rule_id: form.depends_on_rule_id ? Number(form.depends_on_rule_id) : null,
    sequence: Number(form.sequence || 10),
    percentage: Number(form.percentage || 0),
    fixed_amount: Number(form.fixed_amount || 0),
    condition_range_min: Number(form.condition_range_min || 0),
    condition_range_max: Number(form.condition_range_max || 0),
    input_default_value: Number(form.input_default_value || 0),
    amount_fix: Number(form.amount_fix || 0),
    amount_percentage: Number(form.amount_percentage ?? 100),
  });

  const handleValidate = async () => {
    setValidationRes(null);
    try {
      const res = await api.validateSalaryFormula({
        company_id: 1,
        formula_expr: form.amount_select === 'code' ? form.amount_python_compute : form.formula_expr,
        rule_code: form.code || 'CUSTOM',
        amount_select: form.amount_select,
        condition_select: form.condition_select,
        condition_range: form.condition_range,
        condition_python: form.condition_python,
        amount_percentage_base: form.amount_percentage_base,
        quantity_expr: form.quantity_expr,
        structure_id: form.structure_ids[0] || (form.structure_id ? Number(form.structure_id) : null),
        sequence: form.sequence !== '' && form.sequence !== null ? Number(form.sequence) : null,
        employee_id: testEmpId ? Number(testEmpId) : null,
        period_id: testPeriodId ? Number(testPeriodId) : null,
      });
      setValidationRes(res);
    } catch (err) {
      setValidationRes({ valid: false, error: err.message });
    }
  };

  const handleRunTest = async () => {
    setTestRunning(true);
    setErrMsg('');
    try {
      const payload = buildPayload();
      const extra_inputs = Number(testInputVal || 0) !== 0 && testInputCode
        ? { [testInputCode.toUpperCase()]: Number(testInputVal) }
        : undefined;
      const res = await api.testSalaryRule({
        company_id: 1,
        employee_id: testEmpId ? Number(testEmpId) : null,
        period_id: testPeriodId ? Number(testPeriodId) : null,
        structure_id: payload.structure_ids[0] || null,
        rule_id: initialRule?.id || null,
        rule: payload,
        extra_inputs,
      });
      setTestResult(res);
    } catch (err) {
      setErrMsg(err.message || 'Rule preview execution failed');
    } finally {
      setTestRunning(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (readOnly) return;
    setSaving(true);
    setErrMsg('');
    try {
      const payload = buildPayload();
      if (isEditing) {
        const saved = await api.updateSalaryRule(initialRule.id, payload);
        notify?.(`Updated salary rule ${saved.code}`);
      } else {
        const saved = await api.createSalaryRule(payload);
        notify?.(`Created salary rule ${saved.code}`);
      }
      onClose();
      reloadAll?.();
    } catch (err) {
      setErrMsg(err.message || 'Could not save salary rule');
    } finally {
      setSaving(false);
    }
  };

  const toggleStructure = (sid) => {
    if (readOnly) return;
    const exists = form.structure_ids.includes(sid);
    setForm((prev) => ({
      ...prev,
      structure_ids: exists ? prev.structure_ids.filter((x) => x !== sid) : [...prev.structure_ids, sid],
    }));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-5">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-5xl max-h-[93vh] flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-white flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">
                {readOnly ? `Inspect Salary Rule: ${form.code}` : isEditing ? `Edit Salary Rule: ${form.code}` : 'New Salary Rule'}
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#1D4ED8] border border-blue-200 text-[10px] font-semibold">
                Odoo Engine
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Total = Amount × Quantity × (Rate / 100). Rules execute sequentially in ascending sequence order.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {errMsg && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 rounded-lg flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errMsg}</span>
            </div>
          )}

          {/* TOP SECTION - GENERAL INFORMATION */}
          <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Rule Name *</label>
                <input
                  required
                  disabled={readOnly}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g., Conveyance Allowance"
                  className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Code *</label>
                <input
                  required
                  disabled={readOnly}
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                  placeholder="e.g., CONV"
                  className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg font-mono uppercase"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Category *</label>
                <select
                  disabled={readOnly}
                  value={form.category_id}
                  onChange={(e) => {
                    const cat = ruleCategories.find((c) => String(c.id) === e.target.value);
                    setForm({
                      ...form,
                      category_id: e.target.value,
                      category_code: cat?.code || form.category_code,
                      category:
                        cat?.category_type === 'employee_deduction'
                          ? 'employee_deduction'
                          : cat?.category_type === 'employer_contribution'
                          ? 'employer_contribution'
                          : cat?.category_type === 'subtotal' || cat?.category_type === 'net'
                          ? cat.category_type
                          : 'earning',
                    });
                  }}
                  className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg"
                >
                  {ruleCategories.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Sequence *</label>
                <input
                  required
                  disabled={readOnly}
                  type="number"
                  value={form.sequence}
                  onChange={(e) => setForm({ ...form, sequence: Number(e.target.value) })}
                  className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Parent Salary Rule (Optional)</label>
                <select
                  disabled={readOnly}
                  value={form.parent_rule_id}
                  onChange={(e) => setForm({ ...form, parent_rule_id: e.target.value })}
                  className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg"
                >
                  <option value="">None</option>
                  {rules.filter((x) => x.id !== initialRule?.id).map((r) => (
                    <option key={r.id} value={String(r.id)}>{r.code} — {r.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payslip Visibility Policy</label>
                <select
                  disabled={readOnly}
                  value={form.display_policy}
                  onChange={(e) => setForm({ ...form, display_policy: e.target.value })}
                  className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg"
                >
                  <option value="always">Always Show on Payslip</option>
                  <option value="non_zero">Show Only if Non-Zero</option>
                  <option value="never">Never Show (Internal / Subtotal)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Country Scope</label>
                <select
                  disabled={readOnly}
                  value={form.country_code}
                  onChange={(e) => setForm({ ...form, country_code: e.target.value })}
                  className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg"
                >
                  <option value="IN">India (IN)</option>
                  <option value="OM">Oman (OM)</option>
                  <option value="SA">Saudi Arabia (SA)</option>
                  <option value="AE">UAE (AE)</option>
                  <option value="ALL">All Countries</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Short Description</label>
                <input
                  disabled={readOnly}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Optional rule summary"
                  className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            {/* Salary Structures M2M & Boolean Toggles */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
              <div className="space-y-1">
                <div className="font-semibold text-slate-700">Assigned Salary Structures (M2M)</div>
                <div className="flex flex-wrap gap-1.5">
                  {structures.map((st) => {
                    const checked = form.structure_ids.includes(st.id);
                    return (
                      <button
                        key={st.id}
                        type="button"
                        disabled={readOnly}
                        onClick={() => toggleStructure(st.id)}
                        className={`px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer transition ${
                          checked
                            ? 'bg-[#EFF6FF] text-[#1D4ED8] border-[#93C5FD] font-semibold'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {checked ? '✓ ' : ''}{st.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2 lg:pt-0">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input disabled={readOnly} type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
                  <span>Active</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input disabled={readOnly} type="checkbox" checked={form.appears_on_payslip} onChange={(e) => setForm({ ...form, appears_on_payslip: e.target.checked })} />
                  <span>Appears on Payslip</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input disabled={readOnly} type="checkbox" checked={form.contributes_to_employer_cost} onChange={(e) => setForm({ ...form, contributes_to_employer_cost: e.target.checked, is_employer_contribution: e.target.checked, view_on_employer_cost_dashboard: e.target.checked })} />
                  <span>Employer Cost</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input disabled={readOnly} type="checkbox" checked={form.view_on_payroll_reporting} onChange={(e) => setForm({ ...form, view_on_payroll_reporting: e.target.checked })} />
                  <span>View on Reporting</span>
                </label>
              </div>
            </div>
          </div>

          {/* TABS HEADER */}
          <div className="border-b border-slate-200 flex flex-wrap gap-1.5">
            {[
              { id: 'general', label: 'General (Conditions, Computation, Company Contribution)' },
              { id: 'description', label: 'Description & Display' },
              { id: 'accounting', label: 'Accounting' },
              { id: 'preview', label: 'Preview & Test Calculation' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-2 rounded-t-lg border border-b-0 font-semibold cursor-pointer ${
                  tab === t.id
                    ? 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]'
                    : 'bg-slate-50 text-slate-600 border-transparent hover:bg-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* TAB 1: GENERAL TAB */}
          {tab === 'general' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-8 space-y-5">
                {/* SECTION A: CONDITIONS */}
                <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
                  <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider border-b pb-2">
                    A. Conditions
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Condition Based On</label>
                      <select
                        disabled={readOnly}
                        value={form.condition_select}
                        onChange={(e) => setForm({ ...form, condition_select: e.target.value })}
                        className="w-full px-3 py-1.5 border rounded-lg bg-white"
                      >
                        <option value="none">Always True</option>
                        <option value="range">Range (Min / Max Value)</option>
                        <option value="salary_input">Salary Input (Benefit Field)</option>
                        <option value="input">Other Input (Check Input Code)</option>
                        <option value="domain">Structured Domain Conditions</option>
                        <option value="python">Python Expression (Safe AST)</option>
                      </select>
                    </div>
                  </div>

                  {form.condition_select === 'range' && (
                    <div className="space-y-2 bg-slate-50 p-3 rounded-lg border">
                      <div className="flex justify-between items-center">
                        <span className="text-[11px] font-semibold text-slate-600">Range Expression &amp; Thresholds</span>
                        <button type="button" onClick={handleValidate} className="text-[#1D4ED8] font-semibold hover:underline cursor-pointer text-[11px]">
                          Validate Range Expression
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Range Based On</label>
                          <input
                            {...bindExprField('condition_range')}
                            disabled={readOnly}
                            value={form.condition_range}
                            onChange={(e) => setForm({ ...form, condition_range: e.target.value })}
                            placeholder="contract.wage or categories.BASIC"
                            className={`w-full px-2.5 py-1.5 bg-white border rounded font-mono ${activeField === 'condition_range' ? 'ring-2 ring-blue-500/30 border-blue-500' : ''}`}
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Minimum Range</label>
                          <input
                            disabled={readOnly}
                            type="number"
                            step="0.01"
                            value={form.condition_range_min}
                            onChange={(e) => setForm({ ...form, condition_range_min: e.target.value })}
                            className="w-full px-2.5 py-1.5 bg-white border rounded"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Maximum Range</label>
                          <input
                            disabled={readOnly}
                            type="number"
                            step="0.01"
                            value={form.condition_range_max}
                            onChange={(e) => setForm({ ...form, condition_range_max: e.target.value })}
                            className="w-full px-2.5 py-1.5 bg-white border rounded"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {form.condition_select === 'input' && (
                    <div className="bg-slate-50 p-3 rounded-lg border grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Condition Other Input Code</label>
                        <select
                          disabled={readOnly}
                          value={form.condition_other_input_code}
                          onChange={(e) => setForm({ ...form, condition_other_input_code: e.target.value })}
                          className="w-full px-2.5 py-1.5 bg-white border rounded font-mono"
                        >
                          <option value="">Select Salary Input...</option>
                          {inputTypes.map((it) => <option key={it.code} value={it.code}>{it.code} — {it.name}</option>)}
                        </select>
                      </div>
                    </div>
                  )}

                  {form.condition_select === 'salary_input' && (
                    <div className="bg-slate-50 p-3 rounded-lg border grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Input On</label>
                        <select disabled={readOnly} value={form.input_usage} onChange={(e) => setForm({ ...form, input_usage: e.target.value })} className="w-full px-2.5 py-1.5 bg-white border rounded">
                          <option value="employee">Employee Record</option>
                          <option value="payslip">Payslip Inputs</option>
                          <option value="both">Both Employee &amp; Payslip</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Unit</label>
                        <select disabled={readOnly} value={form.input_unit} onChange={(e) => setForm({ ...form, input_unit: e.target.value })} className="w-full px-2.5 py-1.5 bg-white border rounded">
                          <option value="monetary">Monetary</option>
                          <option value="quantity">Quantity</option>
                          <option value="percentage">Percentage (%)</option>
                          <option value="checkbox">Checkbox</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Default Value &amp; Suffix</label>
                        <div className="flex gap-1.5">
                          <input disabled={readOnly} type="number" step="0.01" value={form.input_default_value} onChange={(e) => setForm({ ...form, input_default_value: e.target.value })} className="w-1/2 px-2 py-1.5 bg-white border rounded" />
                          <input disabled={readOnly} value={form.input_suffix} onChange={(e) => setForm({ ...form, input_suffix: e.target.value })} placeholder="per km" className="w-1/2 px-2 py-1.5 bg-white border rounded" />
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-700 mb-1">Input Description</label>
                        <input disabled={readOnly} value={form.input_description} onChange={(e) => setForm({ ...form, input_description: e.target.value })} className="w-full px-2.5 py-1.5 bg-white border rounded" />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Input Code</label>
                        <input disabled={readOnly} value={form.condition_other_input_code || form.code} onChange={(e) => setForm({ ...form, condition_other_input_code: e.target.value.toUpperCase() })} className="w-full px-2.5 py-1.5 bg-white border rounded font-mono" />
                      </div>
                    </div>
                  )}

                  {form.condition_select === 'python' && (
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <label className="font-semibold text-slate-700">Condition Python Expression (sets boolean `result`)</label>
                        <button type="button" onClick={handleValidate} className="text-[#1D4ED8] font-semibold hover:underline cursor-pointer">
                          Validate Condition
                        </button>
                      </div>
                      <textarea
                        {...bindExprField('condition_python')}
                        disabled={readOnly}
                        rows={3}
                        value={form.condition_python}
                        onChange={(e) => setForm({ ...form, condition_python: e.target.value })}
                        placeholder="result = employee.pf_applicable"
                        className={`w-full p-2.5 border rounded-lg font-mono text-xs bg-slate-900 text-emerald-300 ${activeField === 'condition_python' ? 'ring-2 ring-blue-500/40' : ''}`}
                      />
                    </div>
                  )}

                  {form.condition_select === 'domain' && (
                    <div className="bg-slate-50 p-3 rounded-lg border space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="font-semibold text-slate-700">Structured Domain Rules</span>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => setForm({ ...form, conditions: [...form.conditions, { logic_op: 'AND', left_operand: 'employee.pf_applicable', operator: 'eq', right_value: 'true' }] })}
                            className="text-[#1D4ED8] font-semibold cursor-pointer"
                          >
                            + Add Row
                          </button>
                        )}
                      </div>
                      {form.conditions.map((cond, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                          <select disabled={readOnly} value={cond.logic_op} onChange={(e) => { const n = [...form.conditions]; n[idx].logic_op = e.target.value; setForm({ ...form, conditions: n }); }} className="col-span-2 px-2 py-1 border rounded bg-white">
                            <option value="AND">AND</option><option value="OR">OR</option>
                          </select>
                          <select disabled={readOnly} value={cond.left_operand} onChange={(e) => { const n = [...form.conditions]; n[idx].left_operand = e.target.value; setForm({ ...form, conditions: n }); }} className="col-span-4 px-2 py-1 border rounded bg-white">
                            <option value="employee.pf_applicable">employee.pf_applicable</option>
                            <option value="employee.esi_applicable">employee.esi_applicable</option>
                            <option value="employee.pt_applicable">employee.pt_applicable</option>
                            <option value="employee.tds_applicable">employee.tds_applicable</option>
                            <option value="employee.department">employee.department</option>
                            <option value="attendance.overtime_hours">attendance.overtime_hours</option>
                            <option value="attendance.unpaid_leave_days">attendance.unpaid_leave_days</option>
                          </select>
                          <select disabled={readOnly} value={cond.operator} onChange={(e) => { const n = [...form.conditions]; n[idx].operator = e.target.value; setForm({ ...form, conditions: n }); }} className="col-span-2 px-2 py-1 border rounded bg-white">
                            <option value="eq">=</option><option value="neq">!=</option>
                            <option value="gt">&gt;</option><option value="lt">&lt;</option>
                            <option value="gte">&gt;=</option><option value="lte">&lt;=</option>
                            <option value="contains">contains</option>
                          </select>
                          <input disabled={readOnly} value={cond.right_value} onChange={(e) => { const n = [...form.conditions]; n[idx].right_value = e.target.value; setForm({ ...form, conditions: n }); }} className="col-span-3 px-2 py-1 border rounded bg-white" />
                          {!readOnly && (
                            <button type="button" onClick={() => setForm({ ...form, conditions: form.conditions.filter((_, i) => i !== idx) })} className="col-span-1 text-red-600 flex justify-center cursor-pointer">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* SECTION B: COMPUTATION */}
                <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                    <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider">
                      B. Computation (Total = Amount × Quantity × Rate / 100)
                    </h4>
                    <button
                      type="button"
                      onClick={handleValidate}
                      className="px-2.5 py-1 rounded bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] border border-blue-200 text-[11px] font-semibold cursor-pointer"
                    >
                      Validate Expression
                    </button>
                  </div>

                  {form.condition_select === 'salary_input' ? (
                    <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-[#1E40AF]">
                      When Condition Based On is set to <strong>Salary Input</strong>, the rule directly reads the employee/payslip input amount.
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Amount Type</label>
                          <select
                            disabled={readOnly}
                            value={form.amount_select}
                            onChange={(e) => {
                              const nextType = e.target.value;
                              setForm({ ...form, amount_select: nextType });
                              setActiveField(
                                nextType === 'code'
                                  ? 'amount_python_compute'
                                  : nextType === 'fix'
                                    ? 'quantity_expr'
                                    : nextType === 'legacy'
                                      ? 'formula_expr'
                                      : 'amount_percentage_base',
                              );
                            }}
                            className="w-full px-3 py-1.5 border rounded-lg bg-white"
                          >
                            <option value="fix">Fixed Amount (Amount × Qty × 100%)</option>
                            <option value="percentage">Percentage (%) (Base × Qty × Rate%)</option>
                            <option value="input">Other Input (Fetch Input Line)</option>
                            <option value="code">Python Code (Safe AST Script)</option>
                            <option value="legacy">Classic / Statutory Engine Mode</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Rounding Rule</label>
                          <select
                            disabled={readOnly}
                            value={form.rounding_mode}
                            onChange={(e) => setForm({ ...form, rounding_mode: e.target.value })}
                            className="w-full px-3 py-1.5 border rounded-lg bg-white"
                          >
                            <option value="nearest_rupee">Nearest Rupee (Standard INR)</option>
                            <option value="two_decimals">Two Decimals (0.01)</option>
                          </select>
                        </div>
                      </div>

                      {form.amount_select === 'fix' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border">
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Fixed Amount (₹)</label>
                            <input
                              disabled={readOnly}
                              type="number"
                              step="0.01"
                              value={form.amount_fix}
                              onChange={(e) => setForm({ ...form, amount_fix: e.target.value })}
                              className="w-full px-2.5 py-1.5 bg-white border rounded font-mono"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Quantity Expression</label>
                            <input
                              {...bindExprField('quantity_expr')}
                              disabled={readOnly}
                              value={form.quantity_expr}
                              onChange={(e) => setForm({ ...form, quantity_expr: e.target.value })}
                              placeholder="e.g., 1.0 or worked_days.WORK100.number_of_days"
                              className={`w-full px-2.5 py-1.5 bg-white border rounded font-mono ${activeField === 'quantity_expr' ? 'ring-2 ring-blue-500/30 border-blue-500' : ''}`}
                            />
                          </div>
                        </div>
                      )}

                      {form.amount_select === 'percentage' && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-lg border">
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Percentage Based On</label>
                            <input
                              {...bindExprField('amount_percentage_base')}
                              disabled={readOnly}
                              value={form.amount_percentage_base}
                              onChange={(e) => setForm({ ...form, amount_percentage_base: e.target.value })}
                              placeholder="contract.wage or categories.BASIC"
                              className={`w-full px-2.5 py-1.5 bg-white border rounded font-mono ${activeField === 'amount_percentage_base' ? 'ring-2 ring-blue-500/30 border-blue-500' : ''}`}
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Quantity Expression</label>
                            <input
                              {...bindExprField('quantity_expr')}
                              disabled={readOnly}
                              value={form.quantity_expr}
                              onChange={(e) => setForm({ ...form, quantity_expr: e.target.value })}
                              placeholder="1.0"
                              className={`w-full px-2.5 py-1.5 bg-white border rounded font-mono ${activeField === 'quantity_expr' ? 'ring-2 ring-blue-500/30 border-blue-500' : ''}`}
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Percentage (%)</label>
                            <input
                              disabled={readOnly}
                              type="number"
                              step="0.0001"
                              value={form.amount_percentage}
                              onChange={(e) => setForm({ ...form, amount_percentage: e.target.value })}
                              className="w-full px-2.5 py-1.5 bg-white border rounded font-mono"
                            />
                          </div>
                        </div>
                      )}

                      {form.amount_select === 'input' && (
                        <div className="bg-slate-50 p-3 rounded-lg border grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Amount Other Input Type</label>
                            <select
                              disabled={readOnly}
                              value={form.amount_other_input_code}
                              onChange={(e) => setForm({ ...form, amount_other_input_code: e.target.value })}
                              className="w-full px-2.5 py-1.5 bg-white border rounded font-mono"
                            >
                              <option value="">Select Salary Input...</option>
                              {inputTypes.map((it) => <option key={it.code} value={it.code}>{it.code} — {it.name}</option>)}
                            </select>
                          </div>
                        </div>
                      )}

                      {form.amount_select === 'code' && (
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap justify-between items-center gap-2">
                            <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                              <Code2 className="w-3.5 h-3.5 text-[#1D4ED8]" /> Python Computation Script (Safe AST Sandbox)
                            </span>
                            <button
                              type="button"
                              onClick={handleValidate}
                              className="px-2.5 py-1 rounded bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Validate Syntax &amp; Sandbox
                            </button>
                          </div>
                          <textarea
                            {...bindExprField('amount_python_compute')}
                            disabled={readOnly}
                            rows={6}
                            value={form.amount_python_compute}
                            onChange={(e) => setForm({ ...form, amount_python_compute: e.target.value })}
                            className={`w-full p-3 border rounded-lg font-mono text-xs bg-slate-900 text-slate-100 leading-relaxed ${activeField === 'amount_python_compute' ? 'ring-2 ring-blue-500/40' : ''}`}
                          />
                          <div className="text-[11px] text-slate-500">
                            Assign outputs: <code className="text-[#1D4ED8] font-semibold">result</code>,{' '}
                            <code className="text-[#1D4ED8] font-semibold">result_qty</code> (default 1.0),{' '}
                            <code className="text-[#1D4ED8] font-semibold">result_rate</code> (default 100.0),{' '}
                            <code className="text-[#1D4ED8] font-semibold">result_name</code>.
                          </div>
                        </div>
                      )}

                      {form.amount_select === 'legacy' && (
                        <div className="bg-slate-50 p-3 rounded-lg border grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Classic Method</label>
                            <select disabled={readOnly} value={form.calc_method} onChange={(e) => setForm({ ...form, calc_method: e.target.value })} className="w-full px-2.5 py-1.5 bg-white border rounded">
                              {LEGACY_METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Percentage / Fixed Value</label>
                            <input disabled={readOnly} type="number" step="0.01" value={form.percentage || form.fixed_amount} onChange={(e) => setForm({ ...form, percentage: Number(e.target.value), fixed_amount: Number(e.target.value) })} className="w-full px-2.5 py-1.5 bg-white border rounded font-mono" />
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Formula / Statutory Type</label>
                            <input
                              {...bindExprField('formula_expr')}
                              disabled={readOnly}
                              value={form.statutory_type || form.formula_expr}
                              onChange={(e) => setForm({ ...form, statutory_type: '', formula_expr: e.target.value })}
                              className={`w-full px-2.5 py-1.5 bg-white border rounded font-mono ${activeField === 'formula_expr' ? 'ring-2 ring-blue-500/30 border-blue-500' : ''}`}
                            />
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {validationRes && (
                    <div className={`p-3 rounded-lg border space-y-1.5 ${validationRes.valid ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-800'}`}>
                      <div className="flex items-start gap-2 font-medium">
                        {validationRes.valid ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />}
                        <div className="flex-1 min-w-0">
                          {validationRes.valid ? (
                            <div className="space-y-1">
                              <div>
                                Syntax &amp; Sandbox Passed.
                                {' '}Base/Preview result: <strong>₹{Number(validationRes.sample_output || 0).toLocaleString('en-IN')}</strong>
                                {validationRes.condition_result !== null && validationRes.condition_result !== undefined && (
                                  <span className="ml-2 text-xs font-mono">
                                    | Condition: <strong>{String(validationRes.condition_result)}</strong>
                                  </span>
                                )}
                              </div>
                              {validationRes.evaluated_on && (
                                <div className="text-[11px] text-emerald-700">
                                  Evaluated on: {validationRes.evaluated_on.employee_name} ({validationRes.evaluated_on.employee_code || 'EMP'}) — {validationRes.evaluated_on.period_code}
                                </div>
                              )}
                              {validationRes.variables?.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {validationRes.variables.map((vr) => (
                                    <code key={vr} className="px-1.5 py-0.5 rounded bg-white border border-emerald-200 text-[10px] font-mono text-emerald-800">
                                      {vr}
                                    </code>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span>{validationRes.error}</span>
                          )}
                        </div>
                      </div>
                      {validationRes.warnings?.length > 0 && (
                        <div className="pl-6 text-[11px] text-amber-800 space-y-0.5">
                          {validationRes.warnings.map((w, idx) => <div key={idx}>Warning: {w}</div>)}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* SECTION C: COMPANY CONTRIBUTION */}
                <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
                  <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider border-b pb-2">
                    C. Company Contribution
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Third-Party Partner</label>
                      <input disabled={readOnly} value={form.partner_name} onChange={(e) => setForm({ ...form, partner_name: e.target.value })} placeholder="e.g., EPFO India / ESIC" className="w-full px-2.5 py-1.5 border rounded-lg" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Contribution Type</label>
                      <input disabled={readOnly} value={form.contribution_type} onChange={(e) => setForm({ ...form, contribution_type: e.target.value })} placeholder="e.g., Provident Fund" className="w-full px-2.5 py-1.5 border rounded-lg" />
                    </div>
                    <div className="flex items-end pb-1.5">
                      <label className="flex items-center gap-2 cursor-pointer font-medium">
                        <input disabled={readOnly} type="checkbox" checked={form.is_employer_contribution} onChange={(e) => setForm({ ...form, is_employer_contribution: e.target.checked, contributes_to_employer_cost: e.target.checked })} />
                        <span>Separate Employer Contribution</span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Interactive Odoo Variable Selector */}
              <div className="lg:col-span-4 sticky top-0">
                <SalaryRuleVariablesPanel
                  categories={varCategories}
                  meta={varMeta}
                  loading={varLoading}
                  error={varError}
                  search={varSearch}
                  onSearchChange={setVarSearch}
                  employees={employees}
                  selectedEmployeeId={testEmpId}
                  onEmployeeChange={(empId) => setTestEmpId(empId)}
                  activeField={activeField}
                  readOnly={readOnly}
                  onInsertVariable={handleInsertVariable}
                />
              </div>
            </div>
          )}

          {/* TAB 2: DESCRIPTION & DISPLAY */}
          {tab === 'description' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <h4 className="font-bold text-slate-900 uppercase text-[11px] border-b pb-2">Descriptions &amp; Explanations</h4>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Employee Payslip Line Description</label>
                  <input disabled={readOnly} value={form.payslip_description} onChange={(e) => setForm({ ...form, payslip_description: e.target.value })} placeholder="Subtitle rendered below line on payslip PDF" className="w-full px-3 py-1.5 border rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Calculation Explanation</label>
                  <textarea disabled={readOnly} rows={2} value={form.calculation_explanation} onChange={(e) => setForm({ ...form, calculation_explanation: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Internal HR Notes</label>
                  <textarea disabled={readOnly} rows={2} value={form.internal_notes} onChange={(e) => setForm({ ...form, internal_notes: e.target.value })} className="w-full px-3 py-1.5 border rounded-lg" />
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <h4 className="font-bold text-slate-900 uppercase text-[11px] border-b pb-2">Payslip PDF Aesthetics</h4>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Row Text Color</label>
                  <div className="flex items-center gap-2">
                    <input disabled={readOnly} type="color" value={form.display_color || '#0F172A'} onChange={(e) => setForm({ ...form, display_color: e.target.value })} className="w-10 h-8 border rounded cursor-pointer" />
                    <span className="font-mono text-slate-600">{form.display_color}</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-2">
                  {[
                    ['is_title_only', 'Title Only (Hide Numerical Amount)'],
                    ['is_indented', 'Indented Line'],
                    ['space_above', 'Extra Space Above Line'],
                    ['is_bold', 'Bold Text'],
                    ['is_underline', 'Underline Label'],
                    ['is_italic', 'Italic Text'],
                  ].map(([k, lbl]) => (
                    <label key={k} className="flex items-center gap-2 cursor-pointer">
                      <input disabled={readOnly} type="checkbox" checked={Boolean(form[k])} onChange={(e) => setForm({ ...form, [k]: e.target.checked })} />
                      <span>{lbl}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: ACCOUNTING */}
          {tab === 'accounting' && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Debit Account</label>
                  <input disabled={readOnly} value={form.debit_account} onChange={(e) => setForm({ ...form, debit_account: e.target.value })} placeholder="e.g., 630000 Staff Salaries" className="w-full px-3 py-1.5 border rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Credit Account</label>
                  <input disabled={readOnly} value={form.credit_account} onChange={(e) => setForm({ ...form, credit_account: e.target.value })} placeholder="e.g., 211000 Salary Payable" className="w-full px-3 py-1.5 border rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Analytic Account</label>
                  <input disabled={readOnly} value={form.analytic_account} onChange={(e) => setForm({ ...form, analytic_account: e.target.value })} placeholder="e.g., Cost Center - Engineering" className="w-full px-3 py-1.5 border rounded-lg" />
                </div>
              </div>
              <div className="flex flex-wrap gap-6 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input disabled={readOnly} type="checkbox" checked={form.split_on_names} onChange={(e) => setForm({ ...form, split_on_names: e.target.checked })} />
                  <span>Split Accounting Line Based on Name</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input disabled={readOnly} type="checkbox" checked={form.exclude_from_net} onChange={(e) => setForm({ ...form, exclude_from_net: e.target.checked })} />
                  <span>Exclude From Net Salary Calculation</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input disabled={readOnly} type="checkbox" checked={form.set_employee_on_account_line} onChange={(e) => setForm({ ...form, set_employee_on_account_line: e.target.checked })} />
                  <span>Set Employee on Account Line</span>
                </label>
              </div>
            </div>
          )}

          {/* TAB 4: PREVIEW & TEST CALCULATION */}
          {tab === 'preview' && (
            <div className="space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Test Employee</label>
                  <select value={testEmpId} onChange={(e) => setTestEmpId(e.target.value)} className="w-full px-2.5 py-1.5 bg-white border rounded-lg">
                    {employees.map((emp) => (
                      <option key={emp.id} value={String(emp.id)}>{emp.name} ({emp.employee_code})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Payroll Period</label>
                  <select value={testPeriodId} onChange={(e) => setTestPeriodId(e.target.value)} className="w-full px-2.5 py-1.5 bg-white border rounded-lg">
                    {periods.map((p) => (
                      <option key={p.id} value={String(p.id)}>{p.name} ({p.period_code})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Optional Input Override</label>
                  <select value={testInputCode} onChange={(e) => setTestInputCode(e.target.value)} className="w-full px-2.5 py-1.5 bg-white border rounded-lg font-mono">
                    {inputTypes.map((it) => <option key={it.code} value={it.code}>{it.code}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Override Amount (₹)</label>
                  <input type="number" step="0.01" value={testInputVal} onChange={(e) => setTestInputVal(e.target.value)} className="w-full px-2.5 py-1.5 bg-white border rounded-lg font-mono" />
                </div>
                <button
                  type="button"
                  onClick={handleRunTest}
                  disabled={testRunning}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-semibold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> {testRunning ? 'Running...' : 'Preview Calculation'}
                </button>
              </div>

              {testResult && (
                <div className="space-y-4">
                  {/* Core Rule Output Table matching Odoo Spec */}
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-2.5 bg-[#EFF6FF] border-b border-[#BFDBFE] flex justify-between items-center">
                      <span className="font-bold text-[#1D4ED8]">
                        Test Result: {testResult.employee_name} ({testResult.period_code}) — {testResult.execution_ms} ms
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${testResult.condition_passed ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
                        Condition: {testResult.condition_passed ? 'Passed' : 'Skipped'}
                      </span>
                    </div>
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 border-b text-slate-600 uppercase text-[11px]">
                        <tr>
                          <th className="p-3">Rule</th>
                          <th className="p-3">Condition</th>
                          <th className="p-3 text-right">Amount</th>
                          <th className="p-3 text-right">Quantity</th>
                          <th className="p-3 text-right">Rate</th>
                          <th className="p-3 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="font-semibold text-slate-900">
                          <td className="p-3">{testResult.rule_name || testResult.rule_code} ({testResult.rule_code})</td>
                          <td className="p-3">{testResult.condition_passed ? 'Passed' : 'Failed / Skipped'}</td>
                          <td className="p-3 text-right font-mono">₹{Number(testResult.amount).toLocaleString('en-IN')}</td>
                          <td className="p-3 text-right font-mono">{testResult.quantity}</td>
                          <td className="p-3 text-right font-mono">{testResult.rate}%</td>
                          <td className="p-3 text-right font-mono font-bold text-[#1D4ED8]">₹{Number(testResult.total).toLocaleString('en-IN')}</td>
                        </tr>
                      </tbody>
                    </table>
                    <div className="px-4 py-2.5 bg-slate-50 border-t text-slate-600 font-mono text-[11px]">
                      Explanation: {testResult.explanation}
                    </div>
                  </div>

                  {/* Loaded Employee & Contract Runtime Context */}
                  {(testResult.employee_context || testResult.contract_context) && (
                    <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-800">Loaded Employee &amp; Contract Values</span>
                        {testResult.contract_context?.structure_name && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                            Structure: {testResult.contract_context.structure_name}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                        <div className="px-2.5 py-1.5 bg-slate-50 rounded border">
                          <div className="text-slate-500">Monthly Wage</div>
                          <div className="font-mono font-bold text-slate-900">
                            ₹{Number(testResult.contract_context?.wage || 0).toLocaleString('en-IN')}
                          </div>
                        </div>
                        <div className="px-2.5 py-1.5 bg-slate-50 rounded border">
                          <div className="text-slate-500">Annual CTC</div>
                          <div className="font-mono font-bold text-slate-900">
                            ₹{Number(testResult.contract_context?.annual_ctc || 0).toLocaleString('en-IN')}
                          </div>
                        </div>
                        <div className="px-2.5 py-1.5 bg-slate-50 rounded border">
                          <div className="text-slate-500">Daily / Hourly Rate</div>
                          <div className="font-mono font-semibold text-slate-800">
                            ₹{Number(testResult.contract_context?.daily_rate || 0).toLocaleString('en-IN')} / ₹{Number(testResult.contract_context?.hourly_rate || 0).toLocaleString('en-IN')}
                          </div>
                        </div>
                        <div className="px-2.5 py-1.5 bg-slate-50 rounded border">
                          <div className="text-slate-500">State / Applicability</div>
                          <div className="font-semibold text-slate-800">
                            {testResult.employee_context?.state || '—'} • PF {testResult.employee_context?.pf_applicable ? 'Yes' : 'No'}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Category Totals & Worked Days */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
                      <div className="font-bold text-slate-800">Running Category Totals Snapshot</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {Object.entries(testResult.categories || {}).map(([k, v]) => (
                          <div key={k} className="flex justify-between px-2.5 py-1 bg-slate-50 rounded border text-[11px]">
                            <span className="font-mono text-slate-600">{k}</span>
                            <span className="font-mono font-bold">₹{Number(v).toLocaleString('en-IN')}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
                      <div className="font-bold text-slate-800">Loaded Worked Days</div>
                      <div className="space-y-1">
                        {(testResult.worked_days || []).map((wd) => (
                          <div key={wd.code} className="flex justify-between px-2.5 py-1 bg-slate-50 rounded border text-[11px]">
                            <span className="font-mono font-semibold text-slate-700">{wd.code}</span>
                            <span>{wd.number_of_days}d / {wd.number_of_hours}h</span>
                          </div>
                        ))}
                      </div>
                      {(testResult.inputs || []).length > 0 && (
                        <div className="pt-2 border-t border-slate-100 space-y-1">
                          <div className="font-bold text-slate-700 text-[11px]">Loaded Other Inputs</div>
                          {testResult.inputs.map((inp) => (
                            <div key={`${inp.code}-${inp.source}`} className="flex justify-between px-2.5 py-1 bg-slate-50 rounded border text-[11px]">
                              <span className="font-mono font-semibold text-slate-700">inputs.{inp.code}</span>
                              <span className="font-mono">₹{Number(inp.amount || 0).toLocaleString('en-IN')}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Sequential Prior Rules Execution Trace */}
                  {(testResult.prior_rules || []).length > 0 && (
                    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-50 border-b text-xs font-bold text-slate-800">
                        Sequential Prior Rules Executed Before {testResult.rule_code} ({testResult.prior_rules.length})
                      </div>
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50/70 border-b text-slate-500 uppercase">
                          <tr>
                            <th className="p-2.5">Seq</th>
                            <th className="p-2.5">Code</th>
                            <th className="p-2.5">Rule Name</th>
                            <th className="p-2.5">Category</th>
                            <th className="p-2.5 text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {testResult.prior_rules.map((pr) => (
                            <tr key={`${pr.sequence}-${pr.rule_code}`}>
                              <td className="p-2.5 font-mono text-slate-500">{pr.sequence}</td>
                              <td className="p-2.5 font-mono font-semibold text-[#1D4ED8]">rules.{pr.rule_code}</td>
                              <td className="p-2.5 text-slate-800">{pr.rule_name}</td>
                              <td className="p-2.5 font-mono text-slate-600">{pr.category_code}</td>
                              <td className="p-2.5 text-right font-mono font-semibold">₹{Number(pr.total || 0).toLocaleString('en-IN')}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-between items-center gap-3">
          <button
            type="button"
            onClick={() => setTab('preview')}
            className="o_btn_secondary px-3.5 py-1.5 text-xs cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 text-[#1D4ED8]" /> Test Rule in Sandbox
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="o_btn_secondary px-4 py-1.5 text-xs cursor-pointer">
              Close
            </button>
            {!readOnly && (
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Salary Rule'}
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
