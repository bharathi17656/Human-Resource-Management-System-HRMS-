import { activeCompanyId } from '../../utils/companyScope';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Building2,
  Calculator,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  IndianRupee,
  Loader2,
  Lock,
  MinusCircle,
  MoreVertical,
  Paperclip,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../../api';
import PayrollRunDrawer, { RUN_STATUS_META, formatInr } from './PayrollRunDrawer';

const WORKFLOW_STAGES = [
  { key: 'draft', label: 'Draft' },
  { key: 'calculated', label: 'Calculated' },
  { key: 'under_review', label: 'Under Review' },
  { key: 'submitted', label: 'Submitted' },
  { key: 'approved', label: 'Approved' },
  { key: 'locked', label: 'Locked' },
  { key: 'paid', label: 'Paid' },
];

const ADJUSTMENT_TYPES = [
  { value: 'bonus', label: 'Bonus', code: 'BONUS', kind: 'Earning' },
  { value: 'incentive', label: 'Incentive', code: 'INCENTIVE', kind: 'Earning' },
  { value: 'arrears', label: 'Arrears', code: 'ARREARS', kind: 'Earning' },
  { value: 'overtime', label: 'Overtime', code: 'OT', kind: 'Earning' },
  { value: 'salary_correction', label: 'Salary Correction', code: 'SPECIAL', kind: 'Earning' },
  { value: 'additional_earnings', label: 'Additional Earnings', code: 'SPECIAL', kind: 'Earning' },
  { value: 'additional_deductions', label: 'Additional Deductions', code: 'ADV_REC', kind: 'Deduction' },
  { value: 'loan_recovery', label: 'Loan Recovery', code: 'LOAN_REC', kind: 'Deduction' },
];

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function buildPeriodDates(year, month) {
  const y = Number(year) || 2026;
  const m = Math.min(12, Math.max(1, Number(month) || 1));
  const mm = String(m).padStart(2, '0');
  const lastDay = new Date(y, m, 0).getDate();
  const dd = String(lastDay).padStart(2, '0');
  // Estimate Mon-Fri working days for the month
  let wd = 0;
  for (let d = 1; d <= lastDay; d += 1) {
    const dayOfWeek = new Date(y, m - 1, d).getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) wd += 1;
  }
  return {
    name: `${MONTH_NAMES[m - 1]} ${y}`,
    period_code: `${y}-${mm}`,
    date_start: `${y}-${mm}-01`,
    date_end: `${y}-${mm}-${dd}`,
    calendar_days: lastDay,
    scheduled_working_days: wd,
    deadline_date: `${y}-${mm}-${String(Math.min(lastDay, 25)).padStart(2, '0')}`,
  };
}

export default function PayrollProcessingTab({
  periods = [],
  runs = [],
  adjustments = [],
  departments = [],
  employees = [],
  loading = false,
  reloadAll,
  notify,
  canCreate,
  canApprove,
  onSwitchTab,
  statusPreset,
}) {
  // Top control filters
  const [periodFilter, setPeriodFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [locationFilter, setLocationFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  // Table search, status, sorting, pagination
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState(statusPreset?.status || 'ALL');
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Selection, Drawer & Inline Feedback Banners
  const [focusedRunId, setFocusedRunId] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerRun, setDrawerRun] = useState(null);
  const [previewData, setPreviewData] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [busyMessage, setBusyMessage] = useState('');
  const [calcBanner, setCalcBanner] = useState(null); // { tone: 'info'|'success'|'error', title, detail }
  const [openMenuRunId, setOpenMenuRunId] = useState(null);
  const menuContainerRef = useRef(null);

  // Modals
  const [showRunModal, setShowRunModal] = useState(false);
  const [runScope, setRunScope] = useState({
    period_id: '',
    department_filter: 'ALL',
    location_filter: 'ALL',
    category_filter: 'ALL',
    notes: '',
    autoCalculate: true,
  });

  const [showAdjModal, setShowAdjModal] = useState(false);
  const [adjForm, setAdjForm] = useState({
    employee_id: '',
    period_id: '',
    adjustment_type: 'bonus',
    component_code: 'BONUS',
    amount: '',
    reason: '',
    description: '',
    attachment_name: '',
    attachment_data: '',
  });
  const [adjError, setAdjError] = useState('');

  const initialPeriodDates = buildPeriodDates(2027, 1);
  const [showPeriodModal, setShowPeriodModal] = useState(false);
  const [periodForm, setPeriodForm] = useState({
    year: 2027,
    month: 1,
    ...initialPeriodDates,
    proration_policy: 'working_days',
    applicable_department: 'ALL',
    description: '',
  });
  const [periodError, setPeriodError] = useState('');

  // Action Dialog (Reject / Pay / Cancel / Lock confirmation)
  const [actionDialog, setActionDialog] = useState(null); // { type, run, comments, payment_reference }

  // Default period filter if user hasn't picked anything and periods load
  useEffect(() => {
    if (periods.length > 0 && !runScope.period_id) {
      setRunScope((prev) => ({ ...prev, period_id: String(periods[0].id) }));
    }
    if (periods.length > 0 && !adjForm.period_id) {
      setAdjForm((prev) => ({ ...prev, period_id: String(periods[0].id) }));
    }
    if (employees.length > 0 && !adjForm.employee_id) {
      setAdjForm((prev) => ({ ...prev, employee_id: String(employees[0].id) }));
    }
  }, [periods, employees]);

  // Close 3-dot dropdown on outside click
  useEffect(() => {
    const onDocClick = (e) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target)) {
        setOpenMenuRunId(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Derive distinct location & category options from real employee data
  const locationOptions = useMemo(() => {
    const set = new Set();
    employees.forEach((e) => {
      if (e.branch) set.add(e.branch);
    });
    return Array.from(set).sort();
  }, [employees]);

  const categoryOptions = useMemo(() => {
    const set = new Set();
    employees.forEach((e) => {
      if (e.employee_type) set.add(e.employee_type);
    });
    return Array.from(set).sort();
  }, [employees]);

  const deptOptions = useMemo(() => {
    const set = new Set();
    departments.forEach((d) => {
      if (d.name) set.add(d.name);
    });
    employees.forEach((e) => {
      if (e.department_name) set.add(e.department_name);
    });
    return Array.from(set).sort();
  }, [departments, employees]);

  useEffect(() => {
    if (!statusPreset?.nonce) return;
    setPeriodFilter('ALL');
    setDeptFilter('ALL');
    setLocationFilter('ALL');
    setCategoryFilter('ALL');
    setSearchTerm('');
    setFocusedRunId(null);
    setStatusFilter(statusPreset.status || 'ALL');
  }, [statusPreset?.nonce, statusPreset?.status]);

  // Filtered runs
  const filteredRuns = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = runs.filter((r) => {
      if (periodFilter !== 'ALL' && String(r.period_id) !== String(periodFilter)) return false;
      if (deptFilter !== 'ALL' && r.department_filter !== deptFilter) return false;
      if (locationFilter !== 'ALL' && (r.location_filter || 'ALL') !== locationFilter) return false;
      if (categoryFilter !== 'ALL' && (r.category_filter || 'ALL') !== categoryFilter) return false;
      if (statusFilter === 'pending') {
        if (!['draft', 'calculated', 'under_review', 'submitted'].includes(r.status)) return false;
      } else if (statusFilter === 'approved_locked') {
        if (!['approved', 'locked'].includes(r.status)) return false;
      } else if (statusFilter !== 'ALL' && r.status !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = `${r.run_number} ${r.period_name} ${r.period_code} ${r.department_filter} ${r.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'run_asc') sorted.sort((a, b) => (a.run_number || '').localeCompare(b.run_number || ''));
    else if (sortBy === 'net_desc') sorted.sort((a, b) => Number(b.total_net_payable || 0) - Number(a.total_net_payable || 0));
    else if (sortBy === 'emp_desc') sorted.sort((a, b) => Number(b.employee_count || 0) - Number(a.employee_count || 0));
    else sorted.sort((a, b) => Number(b.id) - Number(a.id));
    return sorted;
  }, [runs, periodFilter, deptFilter, locationFilter, categoryFilter, statusFilter, searchTerm, sortBy]);

  useEffect(() => {
    setPage(1);
  }, [periodFilter, deptFilter, locationFilter, categoryFilter, statusFilter, searchTerm, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredRuns.length / pageSize));
  const pagedRuns = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredRuns.slice(start, start + pageSize);
  }, [filteredRuns, page]);

  // 5 Summary KPI Metrics ( strictly from backend non-cancelled matching runs )
  const kpiSummary = useMemo(() => {
    const activeRuns = filteredRuns.filter((r) => r.status !== 'cancelled');
    return activeRuns.reduce(
      (acc, r) => ({
        runCount: acc.runCount + 1,
        employees: acc.employees + Number(r.employee_count || 0),
        gross: acc.gross + Number(r.total_gross || 0),
        deductions: acc.deductions + Number(r.total_employee_deductions || 0),
        employerCost: acc.employerCost + Number(r.total_employer_contributions || 0),
        netPayable: acc.netPayable + Number(r.total_net_payable || 0),
      }),
      { runCount: 0, employees: 0, gross: 0, deductions: 0, employerCost: 0, netPayable: 0 }
    );
  }, [filteredRuns]);

  // Focused run for the 7-stage Workflow Stepper
  const focusedRun = useMemo(() => {
    if (focusedRunId) {
      const exact = filteredRuns.find((r) => r.id === focusedRunId) || runs.find((r) => r.id === focusedRunId);
      if (exact) return exact;
    }
    return filteredRuns[0] || null;
  }, [focusedRunId, filteredRuns, runs]);

  // Eligible employee count preview inside the Create Payroll Run dialog
  const eligiblePreviewCount = useMemo(() => {
    return employees.filter((e) => {
      if (e.active === false) return false;
      if (Number(e.company_id || 1) !== (activeCompanyId() || 1)) return false;
      if (runScope.department_filter !== 'ALL' && e.department_name !== runScope.department_filter) return false;
      if (runScope.location_filter !== 'ALL' && (e.branch || '') !== runScope.location_filter) return false;
      if (runScope.category_filter !== 'ALL' && (e.employee_type || '') !== runScope.category_filter) return false;
      return true;
    }).length;
  }, [employees, runScope.department_filter, runScope.location_filter, runScope.category_filter]);

  // Filtered Adjustments for History Table
  const filteredAdjustments = useMemo(() => {
    if (periodFilter === 'ALL') return adjustments;
    return adjustments.filter((a) => String(a.period_id) === String(periodFilter));
  }, [adjustments, periodFilter]);

  const openRunDrawer = async (runObj) => {
    setFocusedRunId(runObj.id);
    setDrawerRun(runObj);
    setDrawerOpen(true);
    setPreviewLoading(true);
    try {
      const prev = await api.previewPayrollRun(runObj.id);
      setPreviewData(prev);
      if (prev?.run) setDrawerRun(prev.run);
    } catch (err) {
      setPreviewData({ run: runObj, payslips: [] });
      notify?.(err.message || 'Could not load payslip breakdown');
    } finally {
      setPreviewLoading(false);
    }
  };

  const refreshDrawerIfOpen = async (runId) => {
    if (!drawerOpen || drawerRun?.id !== runId) return;
    try {
      const prev = await api.previewPayrollRun(runId);
      setPreviewData(prev);
      if (prev?.run) setDrawerRun(prev.run);
    } catch (_) {
      // ignore if closed or missing
    }
  };

  const executeWorkflowCall = async (type, targetRun, extra = {}) => {
    if (!targetRun) return;
    setOpenMenuRunId(null);
    setFocusedRunId(targetRun.id);
    try {
      if (type === 'calculate') {
        setBusyMessage(`Calculating ${targetRun.run_number}...`);
        setCalcBanner({ tone: 'info', title: `Calculating ${targetRun.run_number}`, detail: 'Evaluating salary rules, attendance proration, and statutory slabs...' });
        const prev = await api.calculatePayrollRun(targetRun.id);
        const calcRun = prev?.run;
        if (calcRun?.error_message || (calcRun?.employee_count || 0) === 0) {
          setCalcBanner({
            tone: 'error',
            title: 'No Eligible Employees Found',
            detail: calcRun?.error_message || 'No active employees with salary contracts matched your run scope.',
          });
        } else {
          setCalcBanner({
            tone: 'success',
            title: `Calculation Completed for ${targetRun.run_number}`,
            detail: `Computed ${prev?.payslips?.length || calcRun?.employee_count || 0} employee payslips · Net Payable ${formatInr(calcRun?.total_net_payable)}.`,
          });
        }
        await reloadAll?.();
        if (drawerOpen) {
          setPreviewData(prev);
          if (calcRun) setDrawerRun(calcRun);
        }
        notify?.(`Calculated ${targetRun.run_number}`);
      } else if (type === 'review') {
        setBusyMessage(`Moving ${targetRun.run_number} to Under Review...`);
        await api.reviewPayrollRun(targetRun.id, extra.comments || 'Moved to HR verification');
        notify?.(`${targetRun.run_number} moved to Under Review`);
        await reloadAll?.();
        await refreshDrawerIfOpen(targetRun.id);
      } else if (type === 'submit') {
        setBusyMessage(`Submitting ${targetRun.run_number}...`);
        await api.submitPayrollRun(targetRun.id, extra.comments || 'Submitted for approval');
        setCalcBanner({ tone: 'info', title: `${targetRun.run_number} Submitted`, detail: 'Payroll run is awaiting System Administrator approval.' });
        notify?.(`${targetRun.run_number} submitted for approval`);
        await reloadAll?.();
        await refreshDrawerIfOpen(targetRun.id);
      } else if (type === 'approve') {
        setBusyMessage(`Approving ${targetRun.run_number}...`);
        await api.approvePayrollRun(targetRun.id, extra.comments || 'Approved');
        notify?.(`${targetRun.run_number} approved`);
        await reloadAll?.();
        await refreshDrawerIfOpen(targetRun.id);
      } else if (type === 'reject') {
        setBusyMessage(`Returning ${targetRun.run_number}...`);
        await api.rejectPayrollRun(targetRun.id, extra.comments || 'Returned for verification');
        setCalcBanner({ tone: 'error', title: `${targetRun.run_number} Returned for Revision`, detail: extra.comments || 'Rejected by approver and moved back to Calculated stage.' });
        notify?.(`${targetRun.run_number} returned for revision`);
        await reloadAll?.();
        await refreshDrawerIfOpen(targetRun.id);
      } else if (type === 'lock') {
        setBusyMessage(`Locking ${targetRun.run_number}...`);
        await api.lockPayrollRun(targetRun.id, extra.comments || 'Locked & Payslips Published');
        setCalcBanner({ tone: 'success', title: `${targetRun.run_number} Locked`, detail: 'Payslips are published and period figures are sealed.' });
        notify?.(`${targetRun.run_number} locked and payslips published`);
        await reloadAll?.();
        await refreshDrawerIfOpen(targetRun.id);
      } else if (type === 'pay') {
        setBusyMessage(`Recording payment for ${targetRun.run_number}...`);
        await api.payPayrollRun(targetRun.id, extra.payment_reference || '', extra.comments || 'Disbursement completed');
        setCalcBanner({ tone: 'success', title: `${targetRun.run_number} Marked as Paid`, detail: `Bank disbursement recorded (Ref: ${extra.payment_reference || 'Auto'}).` });
        notify?.(`${targetRun.run_number} marked as Paid`);
        await reloadAll?.();
        await refreshDrawerIfOpen(targetRun.id);
      } else if (type === 'cancel') {
        setBusyMessage(`Cancelling ${targetRun.run_number}...`);
        await api.cancelPayrollRun(targetRun.id, extra.comments || 'Cancelled by HR/Admin');
        setCalcBanner({ tone: 'error', title: `${targetRun.run_number} Cancelled`, detail: extra.comments || 'Run was cancelled.' });
        notify?.(`${targetRun.run_number} cancelled`);
        await reloadAll?.();
        await refreshDrawerIfOpen(targetRun.id);
      }
    } catch (err) {
      setCalcBanner({ tone: 'error', title: 'Operation Failed', detail: err.message || 'Unable to update payroll run' });
      notify?.(err.message || 'Operation failed');
    } finally {
      setBusyMessage('');
    }
  };

  const handleWorkflowRequest = (type, targetRun) => {
    if (['reject', 'pay', 'cancel', 'lock'].includes(type)) {
      setOpenMenuRunId(null);
      setActionDialog({
        type,
        run: targetRun,
        comments: '',
        payment_reference: type === 'pay' ? `NEFT-${(targetRun.run_number || '').replace(/\//g, '-')}` : '',
      });
      return;
    }
    executeWorkflowCall(type, targetRun);
  };

  const handleCreateRunSubmit = async (e) => {
    e.preventDefault();
    if (!runScope.period_id) {
      notify?.('Please create or select a payroll period first');
      return;
    }
    try {
      setBusyMessage('Creating payroll run...');
      const created = await api.createPayrollRun({
        company_id: 1,
        period_id: Number(runScope.period_id),
        department_filter: runScope.department_filter,
        location_filter: runScope.location_filter,
        category_filter: runScope.category_filter,
        notes: runScope.notes,
      });
      setShowRunModal(false);
      setFocusedRunId(created.id);
      if (runScope.autoCalculate) {
        await executeWorkflowCall('calculate', created);
        await openRunDrawer(created);
      } else {
        setCalcBanner({ tone: 'info', title: `Draft Run ${created.run_number} Created`, detail: 'Click Calculate when ready to evaluate employee salaries.' });
        notify?.(`Draft run ${created.run_number} created`);
        await reloadAll?.();
      }
    } catch (err) {
      setCalcBanner({ tone: 'error', title: 'Failed to Create Payroll Run', detail: err.message || 'Error creating run' });
      notify?.(err.message || 'Failed to create payroll run');
    } finally {
      setBusyMessage('');
    }
  };

  const handleSavePeriod = async (e) => {
    e.preventDefault();
    setPeriodError('');
    if (periodForm.date_start > periodForm.date_end) {
      setPeriodError('Period start date must be before or equal to end date.');
      return;
    }
    try {
      const created = await api.createPayrollPeriod({
        company_id: 1,
        name: periodForm.name,
        period_code: periodForm.period_code,
        year: Number(periodForm.year),
        month: Number(periodForm.month),
        date_start: periodForm.date_start,
        date_end: periodForm.date_end,
        calendar_days: Number(periodForm.calendar_days || 30),
        scheduled_working_days: Number(periodForm.scheduled_working_days || 22),
        proration_policy: periodForm.proration_policy,
        deadline_date: periodForm.deadline_date,
        applicable_department: periodForm.applicable_department,
        description: periodForm.description,
      });
      setShowPeriodModal(false);
      setPeriodFilter(String(created.id));
      setRunScope((prev) => ({ ...prev, period_id: String(created.id) }));
      notify?.(`Created payroll period ${created.name}`);
      await reloadAll?.();
    } catch (err) {
      setPeriodError(err.message || 'Could not create payroll period');
    }
  };

  const handleAttachmentChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500 * 1024) {
      setAdjError('Attachment must be 500 KB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAdjForm((prev) => ({
        ...prev,
        attachment_name: file.name,
        attachment_data: String(reader.result || ''),
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleSaveAdjustment = async (e) => {
    e.preventDefault();
    setAdjError('');
    const amt = Number(adjForm.amount);
    if (!amt || amt <= 0) {
      setAdjError('Amount must be greater than zero.');
      return;
    }
    if (!adjForm.reason.trim()) {
      setAdjError('Please enter a reason for audit tracking.');
      return;
    }
    try {
      await api.createPayrollAdjustment({
        company_id: 1,
        employee_id: Number(adjForm.employee_id),
        period_id: Number(adjForm.period_id),
        adjustment_type: adjForm.adjustment_type,
        component_code: adjForm.component_code,
        amount: amt,
        reason: adjForm.reason.trim(),
        description: adjForm.description.trim(),
        attachment_name: adjForm.attachment_name,
        attachment_data: adjForm.attachment_data,
      });
      setShowAdjModal(false);
      setAdjForm((prev) => ({
        ...prev,
        amount: '',
        reason: '',
        description: '',
        attachment_name: '',
        attachment_data: '',
      }));
      notify?.('Payroll adjustment added and will apply on next run calculation');
      await reloadAll?.();
    } catch (err) {
      setAdjError(err.message || 'Failed to save adjustment');
    }
  };

  const downloadPeriodRegister = async (runObj, format = 'csv') => {
    try {
      const code = runObj?.period_code || 'ALL';
      await api.downloadPayrollFile(
        `/payroll/reports/salary_register?period_code=${encodeURIComponent(code)}&export=${format}`,
        `salary_register_${code}.${format}`
      );
      notify?.(`Downloaded salary register (${format.toUpperCase()})`);
    } catch (err) {
      notify?.(err.message || 'Export failed');
    }
  };

  const renderPrimaryActions = (r) => {
    const secBtn = 'px-2 py-1 rounded border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer inline-flex items-center gap-1';
    const priBtn = 'inline-flex items-center gap-1 px-2 py-1 rounded bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer';
    if (r.status === 'draft') {
      return (
        <>
          <button onClick={() => openRunDrawer(r)} className={secBtn}>
            View
          </button>
          {canCreate && (
            <button onClick={() => executeWorkflowCall('calculate', r)} className={priBtn}>
              <Play className="w-3 h-3" /> Calculate
            </button>
          )}
        </>
      );
    }
    if (r.status === 'calculated') {
      return (
        <>
          <button onClick={() => openRunDrawer(r)} className={secBtn}>
            <Eye className="w-3 h-3" /> Preview
          </button>
          {canCreate && (
            <>
              <button onClick={() => executeWorkflowCall('calculate', r)} className={secBtn}>
                Recalculate
              </button>
              <button onClick={() => executeWorkflowCall('submit', r)} className={priBtn}>
                <Send className="w-3 h-3" /> Submit
              </button>
            </>
          )}
        </>
      );
    }
    if (r.status === 'under_review') {
      return (
        <>
          <button onClick={() => openRunDrawer(r)} className={secBtn}>
            <Eye className="w-3 h-3" /> View
          </button>
          {canCreate && (
            <button onClick={() => executeWorkflowCall('submit', r)} className={priBtn}>
              <Send className="w-3 h-3" /> Submit
            </button>
          )}
          {canApprove && (
            <button
              onClick={() => handleWorkflowRequest('reject', r)}
              className="px-2 py-1 rounded border border-red-200 text-[11px] font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap cursor-pointer"
            >
              Reject
            </button>
          )}
        </>
      );
    }
    if (r.status === 'submitted') {
      return (
        <>
          <button onClick={() => openRunDrawer(r)} className={secBtn}>
            <Eye className="w-3 h-3" /> View
          </button>
          {canApprove && (
            <>
              <button
                onClick={() => executeWorkflowCall('approve', r)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer"
              >
                <UserCheck className="w-3 h-3" /> Approve
              </button>
              <button
                onClick={() => handleWorkflowRequest('reject', r)}
                className="px-2 py-1 rounded border border-red-200 text-[11px] font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap cursor-pointer"
              >
                Reject
              </button>
            </>
          )}
        </>
      );
    }
    if (r.status === 'approved') {
      return (
        <>
          <button onClick={() => openRunDrawer(r)} className={secBtn}>
            <Eye className="w-3 h-3" /> View
          </button>
          {canApprove && (
            <button onClick={() => handleWorkflowRequest('lock', r)} className={priBtn}>
              <Lock className="w-3 h-3" /> Lock Payroll
            </button>
          )}
        </>
      );
    }
    if (r.status === 'locked') {
      return (
        <>
          <button
            onClick={() => onSwitchTab?.('payslips')}
            className="px-2 py-1 rounded border border-slate-200 text-[11px] font-semibold text-[#1D4ED8] hover:bg-blue-50 whitespace-nowrap cursor-pointer"
          >
            View Payslips
          </button>
          <button onClick={() => downloadPeriodRegister(r, 'csv')} className={secBtn}>
            <Download className="w-3 h-3" /> Reports
          </button>
        </>
      );
    }
    if (r.status === 'paid') {
      return (
        <>
          <button onClick={() => openRunDrawer(r)} className={secBtn}>
            Summary
          </button>
          <button
            onClick={() => onSwitchTab?.('payslips')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-blue-200 bg-blue-50 text-[11px] font-semibold text-[#1D4ED8] hover:bg-blue-100 whitespace-nowrap cursor-pointer"
          >
            Payslips
          </button>
        </>
      );
    }
    return (
      <button onClick={() => openRunDrawer(r)} className={secBtn}>
        View
      </button>
    );
  };

  // Current stage index for the 7-stage indicator
  const focusedIdx = focusedRun
    ? WORKFLOW_STAGES.findIndex((s) => s.key === focusedRun.status)
    : -1;

  return (
    <div className="space-y-4">
      {/* 1. Five Compact Enterprise Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          {
            label: 'Total Employees',
            value: kpiSummary.employees.toLocaleString('en-IN'),
            sub: kpiSummary.runCount > 0 ? `Across ${kpiSummary.runCount} active run${kpiSummary.runCount > 1 ? 's' : ''}` : 'No active payroll run',
            icon: Users,
            tone: 'text-[#1D4ED8] bg-blue-50 border-blue-100',
          },
          {
            label: 'Gross Salary',
            value: formatInr(kpiSummary.gross),
            sub: kpiSummary.runCount > 0 ? 'Earned gross payroll' : 'Awaiting run calculation',
            icon: IndianRupee,
            tone: 'text-[#1D4ED8] bg-blue-50 border-blue-100',
          },
          {
            label: 'Total Deductions',
            value: formatInr(kpiSummary.deductions),
            sub: 'PF, ESI, PT, TDS & recoveries',
            icon: MinusCircle,
            tone: 'text-slate-700 bg-slate-100 border-slate-200',
          },
          {
            label: 'Employer Cost',
            value: formatInr(kpiSummary.employerCost),
            sub: 'Employer PF, ESI & Gratuity',
            icon: Building2,
            tone: 'text-slate-700 bg-slate-100 border-slate-200',
          },
          {
            label: 'Net Payable',
            value: formatInr(kpiSummary.netPayable),
            sub: kpiSummary.runCount > 0 ? 'Disbursable take-home total' : 'No payable run yet',
            icon: Wallet,
            tone: 'text-[#1D4ED8] bg-[#EFF6FF] border-[#BFDBFE]',
            highlight: true,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`bg-white border rounded-xl p-4 shadow-xs transition ${
                card.highlight ? 'border-[#BFDBFE]' : 'border-[#E2E8F0]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">{card.label}</span>
                <span className={`w-7 h-7 rounded-lg border flex items-center justify-center ${card.tone}`}>
                  <Icon className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className={`text-xl font-bold tabular-nums mt-2 ${card.highlight ? 'text-[#1D4ED8]' : 'text-slate-900'}`}>
                {card.value}
              </div>
              <div className="text-[11px] text-slate-500 mt-1 truncate">{card.sub}</div>
            </div>
          );
        })}
      </div>

      {/* 2. Payroll Period Control Panel */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1 whitespace-nowrap">
              Payroll Period
            </label>
            <select
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            >
              <option value="ALL">All Periods ({periods.length})</option>
              {periods.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name} ({p.period_code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1 whitespace-nowrap">
              Department
            </label>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            >
              <option value="ALL">All Departments</option>
              {deptOptions.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1 whitespace-nowrap">
              Location
            </label>
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            >
              <option value="ALL">All Locations</option>
              {locationOptions.map((loc) => (
                <option key={loc} value={loc}>{loc}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1 whitespace-nowrap">
              Employee Category
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            >
              <option value="ALL">All Categories</option>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            Scope filters apply to KPI totals, run list, and new payroll runs
          </span>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canCreate && (
              <>
                <button
                  onClick={() => {
                    setRunScope({
                      period_id: periodFilter !== 'ALL' ? String(periodFilter) : String(periods[0]?.id || ''),
                      department_filter: deptFilter,
                      location_filter: locationFilter,
                      category_filter: categoryFilter,
                      notes: '',
                      autoCalculate: true,
                    });
                    setShowRunModal(true);
                  }}
                  disabled={periods.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 text-white text-xs font-semibold shadow-xs transition cursor-pointer whitespace-nowrap"
                >
                  <Calculator className="w-3.5 h-3.5" /> Create Payroll Run
                </button>
                <button
                  onClick={() => { setAdjError(''); setShowAdjModal(true); }}
                  disabled={periods.length === 0}
                  className="o_btn_secondary px-3 py-2 text-xs disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Adjustment / Bonus
                </button>
                <button
                  onClick={() => { setPeriodError(''); setShowPeriodModal(true); }}
                  className="o_btn_secondary px-3 py-2 text-xs cursor-pointer whitespace-nowrap"
                >
                  <CalendarPlus className="w-3.5 h-3.5" /> New Period
                </button>
              </>
            )}
            <button
              onClick={() => reloadAll?.()}
              className="o_btn_secondary p-2 text-xs cursor-pointer"
              title="Refresh payroll runs and metrics"
              aria-label="Refresh payroll data"
            >
              <RefreshCw className={`w-4 h-4 ${loading || busyMessage ? 'animate-spin text-[#1D4ED8]' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* 3. Compact 7-Stage Workflow Progress Bar */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-800">Payroll Workflow Progress</span>
            {focusedRun ? (
              <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                {focusedRun.run_number}
              </span>
            ) : (
              <span className="text-xs text-slate-400">Select or create a payroll run to track approval stages</span>
            )}
          </div>
          {focusedRun && (
            <div className="flex items-center gap-2">
              {focusedRun.status === 'submitted' && (
                <span className="text-[11px] font-medium text-[#1D4ED8] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                  Awaiting Admin Approval
                </span>
              )}
              {focusedRun.status === 'locked' && (
                <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                  Period Locked · Payslips Published
                </span>
              )}
              {(focusedRun.status === 'cancelled' || focusedRun.error_message) && (
                <span className="text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                  {focusedRun.status === 'cancelled' ? 'Cancelled' : 'Calculation Issue'}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {WORKFLOW_STAGES.map((stage, idx) => {
            const isCancelled = focusedRun?.status === 'cancelled';
            const isError = focusedRun?.error_message && focusedIdx === idx;
            const isCompleted =
              !isCancelled &&
              focusedIdx >= 0 &&
              (idx < focusedIdx || (['approved', 'locked', 'paid'].includes(focusedRun?.status) && idx === focusedIdx));
            const isActiveProcessing =
              !isCancelled &&
              focusedIdx === idx &&
              ['draft', 'calculated', 'under_review', 'submitted'].includes(focusedRun?.status);

            let pillCls = 'bg-slate-50 border-slate-200 text-slate-500';
            let dotCls = 'bg-slate-300 text-white';
            if (isError || isCancelled) {
              pillCls = isCancelled && idx === 0
                ? 'bg-red-50 border-red-200 text-red-700 font-semibold'
                : isError
                ? 'bg-red-50 border-red-200 text-red-700 font-semibold'
                : 'bg-slate-50 border-slate-200 text-slate-400';
              if (isError || (isCancelled && idx === 0)) dotCls = 'bg-red-600 text-white';
            } else if (isCompleted) {
              pillCls = 'bg-emerald-50 border-emerald-200 text-emerald-800 font-semibold';
              dotCls = 'bg-emerald-600 text-white';
            } else if (isActiveProcessing) {
              pillCls = 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8] font-semibold';
              dotCls = 'bg-[#1D4ED8] text-white';
            }

            return (
              <React.Fragment key={stage.key}>
                <div className={`shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs ${pillCls}`}>
                  <span className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center ${dotCls}`}>
                    {isCompleted ? '✓' : idx + 1}
                  </span>
                  <span className="whitespace-nowrap">{stage.label}</span>
                </div>
                {idx < WORKFLOW_STAGES.length - 1 && (
                  <div className={`h-px min-w-4 flex-1 ${isCompleted ? 'bg-emerald-300' : 'bg-slate-200'}`} />
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Dynamic Processing / Empty / Error Notice Banners */}
        {busyMessage && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-[#1E40AF]">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span className="font-medium">{busyMessage}</span>
          </div>
        )}

        {!busyMessage && calcBanner && (
          <div
            className={`rounded-lg px-3.5 py-2.5 flex items-start justify-between gap-3 border text-xs ${
              calcBanner.tone === 'error'
                ? 'bg-red-50 border-red-200 text-red-700'
                : calcBanner.tone === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-blue-50 border-blue-200 text-[#1E40AF]'
            }`}
          >
            <div className="flex items-start gap-2">
              {calcBanner.tone === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div>
                <span className="font-semibold">{calcBanner.title}: </span>
                <span>{calcBanner.detail}</span>
              </div>
            </div>
            <button onClick={() => setCalcBanner(null)} className="text-current opacity-70 hover:opacity-100 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* 4. Empty State: No Payroll Periods */}
      {periods.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-3">
          <div className="w-11 h-11 rounded-full bg-blue-50 text-[#1D4ED8] flex items-center justify-center mx-auto">
            <CalendarPlus className="w-5 h-5" />
          </div>
          <div className="text-base font-bold text-slate-900">No Payroll Periods Configured</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Create your first monthly payroll period before initiating payroll runs, attendance proration, or bonus adjustments.
          </p>
          {canCreate && (
            <button
              onClick={() => { setPeriodError(''); setShowPeriodModal(true); }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold cursor-pointer"
            >
              <CalendarPlus className="w-3.5 h-3.5" /> Create Payroll Period
            </button>
          )}
        </div>
      ) : (
        /* 5. Redesigned Payroll Run Table + Mobile Cards */
        <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-xs overflow-hidden">
          {/* Table Search & Filter Bar */}
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search run number, period, dept..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              >
                <option value="ALL">All Statuses</option>
                <option value="pending">Pending (Draft / Calculated / Review / Submitted)</option>
                <option value="approved_locked">Approved / Locked</option>
                {WORKFLOW_STAGES.map((s) => (
                  <option key={s.key} value={s.key}>{s.label}</option>
                ))}
                <option value="cancelled">Cancelled</option>
              </select>
              {statusFilter !== 'ALL' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8] text-[11px] font-semibold">
                  <span>
                    Filtered:{' '}
                    {statusFilter === 'pending'
                      ? 'Pending'
                      : statusFilter === 'approved_locked'
                      ? 'Approved / Locked'
                      : WORKFLOW_STAGES.find((s) => s.key === statusFilter)?.label || statusFilter}
                  </span>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('ALL')}
                    className="hover:text-[#1E3A8A] underline cursor-pointer"
                  >
                    Clear
                  </button>
                </span>
              )}
              <div className="inline-flex items-center gap-1.5">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                >
                  <option value="newest">Newest First</option>
                  <option value="run_asc">Run Number (A-Z)</option>
                  <option value="net_desc">Net Payable (High-Low)</option>
                  <option value="emp_desc">Employee Count (High-Low)</option>
                </select>
              </div>
            </div>
            <div className="text-xs text-slate-500 tabular-nums">
              Showing {filteredRuns.length} run{filteredRuns.length === 1 ? '' : 's'}
            </div>
          </div>

          {filteredRuns.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div className="text-sm font-bold text-slate-900">No Payroll Runs Found</div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {runs.length === 0
                  ? 'Start a new payroll run for your open period to compute employee salaries, statutory deductions, and net payable.'
                  : 'No runs match the active filters. Reset filters or start a new run for the selected scope.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {runs.length > 0 && (
                  <button
                    onClick={() => {
                      setPeriodFilter('ALL');
                      setDeptFilter('ALL');
                      setLocationFilter('ALL');
                      setCategoryFilter('ALL');
                      setStatusFilter('ALL');
                      setSearchTerm('');
                    }}
                    className="o_btn_secondary px-3 py-1.5 text-xs cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
                {canCreate && (
                  <button
                    onClick={() => setShowRunModal(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Calculator className="w-3.5 h-3.5" /> Create Payroll Run
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Desktop / Tablet Full Enterprise Table */}
              <div className="hidden md:block overflow-x-auto" ref={menuContainerRef}>
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="pl-4 pr-2.5 py-2.5 font-semibold whitespace-nowrap">Run Number</th>
                      <th className="px-2.5 py-2.5 font-semibold whitespace-nowrap">Payroll Period</th>
                      <th className="px-2.5 py-2.5 font-semibold whitespace-nowrap">Department</th>
                      <th className="px-2.5 py-2.5 font-semibold text-center whitespace-nowrap">Employees</th>
                      <th className="px-2.5 py-2.5 font-semibold text-right whitespace-nowrap">Gross Earnings</th>
                      <th className="px-2.5 py-2.5 font-semibold text-right whitespace-nowrap">Deductions</th>
                      <th className="px-2.5 py-2.5 font-semibold text-right whitespace-nowrap">Employer Cost</th>
                      <th className="px-2.5 py-2.5 font-semibold text-right whitespace-nowrap">Net Payable</th>
                      <th className="px-2.5 py-2.5 font-semibold whitespace-nowrap">Status</th>
                      <th className="px-2.5 py-2.5 font-semibold whitespace-nowrap">Created</th>
                      <th className="pl-2.5 pr-4 py-2.5 font-semibold text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedRuns.map((r) => {
                      const statusMeta = RUN_STATUS_META[r.status] || RUN_STATUS_META.draft;
                      const isFocused = focusedRun?.id === r.id;
                      return (
                        <tr
                          key={r.id}
                          onClick={() => setFocusedRunId(r.id)}
                          className={`transition-colors ${
                            isFocused ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <td className="pl-4 pr-2.5 py-2.5 whitespace-nowrap">
                            <button
                              onClick={(e) => { e.stopPropagation(); openRunDrawer(r); }}
                              className="font-mono font-bold text-[#1D4ED8] hover:underline cursor-pointer text-left"
                            >
                              {r.run_number}
                            </button>
                            {r.rejected_reason && (
                              <div className="text-[10px] text-red-600 font-medium truncate max-w-[140px]">
                                Returned: {r.rejected_reason}
                              </div>
                            )}
                          </td>
                          <td className="px-2.5 py-2.5 whitespace-nowrap">
                            <div className="font-semibold text-slate-900">{r.period_name || '—'}</div>
                            <div className="text-[11px] font-mono text-slate-400">{r.period_code}</div>
                          </td>
                          <td className="px-2.5 py-2.5 whitespace-nowrap">
                            <span className="font-medium text-slate-800">
                              {r.department_filter === 'ALL' ? 'All Depts' : r.department_filter}
                            </span>
                            {((r.location_filter && r.location_filter !== 'ALL') ||
                              (r.category_filter && r.category_filter !== 'ALL')) && (
                              <div className="text-[10px] text-slate-500">
                                {[r.location_filter !== 'ALL' ? r.location_filter : null, r.category_filter !== 'ALL' ? r.category_filter : null]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="px-2.5 py-2.5 text-center whitespace-nowrap">
                            <button
                              onClick={(e) => { e.stopPropagation(); openRunDrawer(r); }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 hover:bg-blue-50 text-slate-800 hover:text-[#1D4ED8] font-semibold tabular-nums cursor-pointer"
                              title="Click to inspect included employees"
                            >
                              <Users className="w-3 h-3" /> {r.employee_count ?? 0}
                            </button>
                          </td>
                          <td className="px-2.5 py-2.5 text-right tabular-nums font-medium text-slate-900 whitespace-nowrap">
                            {formatInr(r.total_gross)}
                          </td>
                          <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-600 whitespace-nowrap">
                            {formatInr(r.total_employee_deductions)}
                          </td>
                          <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-600 whitespace-nowrap">
                            {formatInr(r.total_employer_contributions)}
                          </td>
                          <td className="px-2.5 py-2.5 text-right tabular-nums font-bold text-[#1D4ED8] whitespace-nowrap">
                            {formatInr(r.total_net_payable)}
                          </td>
                          <td className="px-2.5 py-2.5 whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${statusMeta.cls}`}>
                              {statusMeta.label}
                            </span>
                          </td>
                          <td className="px-2.5 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                            {r.created_at ? String(r.created_at).slice(0, 10) : '—'}
                          </td>
                          <td className="pl-2.5 pr-4 py-2.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-end gap-1 relative whitespace-nowrap">
                              {renderPrimaryActions(r)}
                              <button
                                onClick={() => setOpenMenuRunId(openMenuRunId === r.id ? null : r.id)}
                                className="p-1 rounded border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
                                title="More workflow options"
                              >
                                <MoreVertical className="w-3.5 h-3.5" />
                              </button>

                              {openMenuRunId === r.id && (
                                <div className="absolute right-0 top-8 z-30 w-48 bg-white border border-slate-200 rounded-lg shadow-lg py-1 text-left">
                                  <button
                                    onClick={() => { setOpenMenuRunId(null); openRunDrawer(r); }}
                                    className="w-full px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5 text-slate-400" /> Open Run Details Drawer
                                  </button>
                                  {r.status === 'calculated' && canCreate && (
                                    <button
                                      onClick={() => executeWorkflowCall('review', r)}
                                      className="w-full px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                    >
                                      <ShieldCheck className="w-3.5 h-3.5 text-slate-400" /> Move to Under Review
                                    </button>
                                  )}
                                  {r.status === 'under_review' && canCreate && (
                                    <button
                                      onClick={() => executeWorkflowCall('calculate', r)}
                                      className="w-full px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                    >
                                      <RefreshCw className="w-3.5 h-3.5 text-slate-400" /> Recalculate Salaries
                                    </button>
                                  )}
                                  {r.status === 'locked' && canApprove && (
                                    <button
                                      onClick={() => handleWorkflowRequest('pay', r)}
                                      className="w-full px-3 py-1.5 text-xs text-emerald-700 hover:bg-emerald-50 flex items-center gap-2 cursor-pointer font-semibold"
                                    >
                                      <Wallet className="w-3.5 h-3.5" /> Mark as Paid
                                    </button>
                                  )}
                                  {['approved', 'locked', 'paid'].includes(r.status) && (
                                    <button
                                      onClick={() => { setOpenMenuRunId(null); downloadPeriodRegister(r, 'csv'); }}
                                      className="w-full px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                    >
                                      <Download className="w-3.5 h-3.5 text-slate-400" /> Export Salary Register
                                    </button>
                                  )}
                                  {['draft', 'calculated', 'under_review', 'submitted'].includes(r.status) && (canCreate || canApprove) && (
                                    <button
                                      onClick={() => handleWorkflowRequest('cancel', r)}
                                      className="w-full px-3 py-1.5 text-xs text-red-700 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                                    >
                                      <XCircle className="w-3.5 h-3.5" /> Cancel Payroll Run
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Responsive Payroll Cards */}
              <div className="md:hidden divide-y divide-slate-200">
                {pagedRuns.map((r) => {
                  const statusMeta = RUN_STATUS_META[r.status] || RUN_STATUS_META.draft;
                  return (
                    <div key={r.id} className="p-4 space-y-3" onClick={() => setFocusedRunId(r.id)}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <button
                            onClick={() => openRunDrawer(r)}
                            className="font-mono text-sm font-bold text-[#1D4ED8] hover:underline"
                          >
                            {r.run_number}
                          </button>
                          <div className="text-xs text-slate-500">
                            {r.period_name} · {r.department_filter === 'ALL' ? 'All Depts' : r.department_filter}
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusMeta.cls}`}>
                          {statusMeta.label}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-lg">
                        <div>
                          <div className="text-slate-400">Employees</div>
                          <button onClick={() => openRunDrawer(r)} className="font-bold text-[#1D4ED8] tabular-nums">
                            {r.employee_count ?? 0} employees
                          </button>
                        </div>
                        <div className="text-right">
                          <div className="text-slate-400">Net Payable</div>
                          <div className="font-bold text-[#1D4ED8] tabular-nums">{formatInr(r.total_net_payable)}</div>
                        </div>
                        <div>
                          <div className="text-slate-400">Gross</div>
                          <div className="font-semibold text-slate-800 tabular-nums">{formatInr(r.total_gross)}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-slate-400">Deductions / Emplr</div>
                          <div className="font-medium text-slate-700 tabular-nums">
                            {formatInr(r.total_employee_deductions)} / {formatInr(r.total_employer_contributions)}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {renderPrimaryActions(r)}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Table Pagination */}
              {totalPages > 1 && (
                <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Page {page} of {totalPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page <= 1}
                      className="o_btn_secondary px-2.5 py-1 text-xs disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" /> Prev
                    </button>
                    <button
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page >= totalPages}
                      className="o_btn_secondary px-2.5 py-1 text-xs disabled:opacity-40 cursor-pointer"
                    >
                      Next <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 6. Adjustments, Bonuses & Recoveries History Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">One-Time Adjustments, Bonuses & Recoveries</h3>
            <p className="text-xs text-slate-500">
              Approved adjustments listed here automatically factor into payroll calculations for their effective period.
            </p>
          </div>
          {canCreate && periods.length > 0 && (
            <button
              onClick={() => { setAdjError(''); setShowAdjModal(true); }}
              className="o_btn_secondary px-3 py-1.5 text-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Adjustment
            </button>
          )}
        </div>

        {filteredAdjustments.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No one-time bonuses, incentives, arrears, or deductions recorded for the selected period.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Employee</th>
                  <th className="px-4 py-2.5 font-semibold">Type</th>
                  <th className="px-4 py-2.5 font-semibold">Effective Period</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Amount</th>
                  <th className="px-4 py-2.5 font-semibold">Reason & Notes</th>
                  <th className="px-4 py-2.5 font-semibold">Attachment</th>
                  <th className="px-4 py-2.5 font-semibold">Recorded By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAdjustments.map((adj) => {
                  const typeMeta = ADJUSTMENT_TYPES.find((t) => t.value === adj.adjustment_type);
                  const isEarning = ['bonus', 'incentive', 'arrears', 'overtime', 'salary_correction', 'additional_earnings'].includes(adj.adjustment_type);
                  return (
                    <tr key={adj.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{adj.employee_name}</div>
                        <div className="text-[11px] font-mono text-slate-400">{adj.employee_code}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            isEarning
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {typeMeta?.label || adj.adjustment_type}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-700">
                        {adj.period_name || adj.period_code || `Period #${adj.period_id}`}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-bold text-slate-900">
                        {isEarning ? '+' : '-'}{formatInr(adj.amount)}
                      </td>
                      <td className="px-4 py-2.5 max-w-xs">
                        <div className="font-medium text-slate-800">{adj.reason || '—'}</div>
                        {adj.description && <div className="text-[11px] text-slate-500 truncate">{adj.description}</div>}
                      </td>
                      <td className="px-4 py-2.5">
                        {adj.attachment_name ? (
                          adj.attachment_data ? (
                            <a
                              href={adj.attachment_data}
                              download={adj.attachment_name}
                              className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline font-medium"
                            >
                              <Paperclip className="w-3 h-3" /> {adj.attachment_name}
                            </a>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-slate-600">
                              <Paperclip className="w-3 h-3" /> {adj.attachment_name}
                            </span>
                          )
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{adj.created_by || 'HR'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Run Details & Employee Breakdown Slide-over Drawer */}
      <PayrollRunDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        run={drawerRun}
        previewData={previewData}
        loading={previewLoading}
        canCreate={canCreate}
        canApprove={canApprove}
        onWorkflowAction={handleWorkflowRequest}
        onSwitchTab={onSwitchTab}
        notify={notify}
      />

      {/* Modal 1: Create Payroll Run Configuration & Confirmation */}
      {showRunModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <form
            onSubmit={handleCreateRunSubmit}
            className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Configure & Create Payroll Run</h3>
                <p className="text-xs text-slate-500">Select payroll period and employee scope before running calculations.</p>
              </div>
              <button type="button" onClick={() => setShowRunModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payroll Period</label>
                <select
                  required
                  value={runScope.period_id}
                  onChange={(e) => setRunScope({ ...runScope, period_id: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                >
                  {periods.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name} ({p.period_code}) — {p.scheduled_working_days} working days
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Department</label>
                  <select
                    value={runScope.department_filter}
                    onChange={(e) => setRunScope({ ...runScope, department_filter: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                  >
                    <option value="ALL">All Departments</option>
                    {deptOptions.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Location</label>
                  <select
                    value={runScope.location_filter}
                    onChange={(e) => setRunScope({ ...runScope, location_filter: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                  >
                    <option value="ALL">All Locations</option>
                    {locationOptions.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={runScope.category_filter}
                    onChange={(e) => setRunScope({ ...runScope, category_filter: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                  >
                    <option value="ALL">All Categories</option>
                    {categoryOptions.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2.5 flex items-center justify-between text-[#1E40AF]">
                <span className="font-medium">Estimated Matching Active Employees</span>
                <span className="font-bold text-sm tabular-nums">{eligiblePreviewCount} employees</span>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Run Notes (Optional)</label>
                <input
                  type="text"
                  value={runScope.notes}
                  onChange={(e) => setRunScope({ ...runScope, notes: e.target.value })}
                  placeholder="e.g., Regular monthly payroll batch with approved LOP & overtime"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={runScope.autoCalculate}
                  onChange={(e) => setRunScope({ ...runScope, autoCalculate: e.target.checked })}
                  className="rounded border-slate-300 text-[#1D4ED8]"
                />
                <span>Calculate draft preview immediately (does not finalize or lock payroll)</span>
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button type="button" onClick={() => setShowRunModal(false)} className="o_btn_secondary px-4 py-2 text-xs cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold cursor-pointer">
                {runScope.autoCalculate ? 'Create & Calculate Preview' : 'Create Draft Run'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: Add Adjustment / Bonus */}
      {showAdjModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <form
            onSubmit={handleSaveAdjustment}
            className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Add Payroll Adjustment / Bonus</h3>
                <p className="text-xs text-slate-500">Applies dynamically on run calculation for the selected payroll period.</p>
              </div>
              <button type="button" onClick={() => setShowAdjModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs max-h-[75vh] overflow-y-auto">
              {adjError && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg font-medium">
                  {adjError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Employee</label>
                  <select
                    required
                    value={adjForm.employee_id}
                    onChange={(e) => setAdjForm({ ...adjForm, employee_id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  >
                    {employees.map((emp) => (
                      <option key={emp.id} value={String(emp.id)}>
                        {emp.name} ({emp.employee_code || `EMP-${emp.id}`})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Effective Payroll Period</label>
                  <select
                    required
                    value={adjForm.period_id}
                    onChange={(e) => setAdjForm({ ...adjForm, period_id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  >
                    {periods.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.name} ({p.period_code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Adjustment Type</label>
                  <select
                    value={adjForm.adjustment_type}
                    onChange={(e) => {
                      const found = ADJUSTMENT_TYPES.find((t) => t.value === e.target.value);
                      setAdjForm({
                        ...adjForm,
                        adjustment_type: e.target.value,
                        component_code: found?.code || 'BONUS',
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  >
                    {ADJUSTMENT_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label} ({t.kind})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Amount (INR ₹)</label>
                  <input
                    required
                    type="number"
                    min="1"
                    step="0.01"
                    value={adjForm.amount}
                    onChange={(e) => setAdjForm({ ...adjForm, amount: e.target.value })}
                    placeholder="e.g., 5000"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Reason *</label>
                <input
                  required
                  type="text"
                  value={adjForm.reason}
                  onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })}
                  placeholder="e.g., Q4 Spot Award / Approved Weekend Overtime"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Description (Optional)</label>
                <textarea
                  rows={2}
                  value={adjForm.description}
                  onChange={(e) => setAdjForm({ ...adjForm, description: e.target.value })}
                  placeholder="Detailed justification or manager approval note..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Attachment (Optional, max 500 KB)</label>
                <div className="flex items-center gap-2">
                  <input type="file" onChange={handleAttachmentChange} className="text-xs text-slate-600" />
                  {adjForm.attachment_name && (
                    <button
                      type="button"
                      onClick={() => setAdjForm({ ...adjForm, attachment_name: '', attachment_data: '' })}
                      className="text-red-600 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdjModal(false)} className="o_btn_secondary px-4 py-2 text-xs cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold cursor-pointer">
                Save Adjustment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 3: New Payroll Period */}
      {showPeriodModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <form
            onSubmit={handleSavePeriod}
            className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Create New Payroll Period</h3>
                <p className="text-xs text-slate-500">Duplicate codes and overlapping period dates are prevented automatically.</p>
              </div>
              <button type="button" onClick={() => setShowPeriodModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs max-h-[75vh] overflow-y-auto">
              {periodError && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg font-medium">
                  {periodError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Month</label>
                  <select
                    value={periodForm.month}
                    onChange={(e) => {
                      const m = Number(e.target.value);
                      setPeriodForm((prev) => ({ ...prev, month: m, ...buildPeriodDates(prev.year, m) }));
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  >
                    {MONTH_NAMES.map((mName, idx) => (
                      <option key={mName} value={idx + 1}>{mName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Year</label>
                  <input
                    required
                    type="number"
                    min="2020"
                    max="2035"
                    value={periodForm.year}
                    onChange={(e) => {
                      const y = Number(e.target.value);
                      setPeriodForm((prev) => ({ ...prev, year: y, ...buildPeriodDates(y, prev.month) }));
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Period Name</label>
                  <input
                    required
                    type="text"
                    value={periodForm.name}
                    onChange={(e) => setPeriodForm({ ...periodForm, name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Period Code</label>
                  <input
                    required
                    type="text"
                    value={periodForm.period_code}
                    onChange={(e) => setPeriodForm({ ...periodForm, period_code: e.target.value })}
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Period Start Date</label>
                  <input
                    required
                    type="date"
                    value={periodForm.date_start}
                    onChange={(e) => setPeriodForm({ ...periodForm, date_start: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Period End Date</label>
                  <input
                    required
                    type="date"
                    value={periodForm.date_end}
                    onChange={(e) => setPeriodForm({ ...periodForm, date_end: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Payroll Deadline</label>
                  <input
                    type="date"
                    value={periodForm.deadline_date}
                    onChange={(e) => setPeriodForm({ ...periodForm, deadline_date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Scheduled Working Days</label>
                  <input
                    required
                    type="number"
                    min="1"
                    max="31"
                    value={periodForm.scheduled_working_days}
                    onChange={(e) => setPeriodForm({ ...periodForm, scheduled_working_days: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Applicable Dept</label>
                  <select
                    value={periodForm.applicable_department}
                    onChange={(e) => setPeriodForm({ ...periodForm, applicable_department: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  >
                    <option value="ALL">All Departments</option>
                    {deptOptions.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Description (Optional)</label>
                <textarea
                  rows={2}
                  value={periodForm.description}
                  onChange={(e) => setPeriodForm({ ...periodForm, description: e.target.value })}
                  placeholder="Optional cycle notes or cutoff reminders..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button type="button" onClick={() => setShowPeriodModal(false)} className="o_btn_secondary px-4 py-2 text-xs cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold cursor-pointer">
                Create Payroll Period
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 4: Workflow Confirmation / Reason / Payment Dialog */}
      {actionDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const dlg = actionDialog;
              setActionDialog(null);
              await executeWorkflowCall(dlg.type, dlg.run, {
                comments: dlg.comments,
                payment_reference: dlg.payment_reference,
              });
            }}
            className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {actionDialog.type === 'reject' && `Return ${actionDialog.run.run_number} for Revision`}
                {actionDialog.type === 'lock' && `Lock Payroll ${actionDialog.run.run_number}`}
                {actionDialog.type === 'pay' && `Record Salary Disbursement`}
                {actionDialog.type === 'cancel' && `Cancel Payroll Run ${actionDialog.run.run_number}`}
              </h3>
              <button type="button" onClick={() => setActionDialog(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {actionDialog.type === 'lock' && (
                <p className="text-slate-600">
                  Locking seals payroll calculations for <strong>{actionDialog.run.period_name}</strong> and publishes final payslips to employees.
                </p>
              )}
              {actionDialog.type === 'pay' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bank Transfer / NEFT Batch Reference</label>
                  <input
                    required
                    type="text"
                    value={actionDialog.payment_reference}
                    onChange={(e) => setActionDialog({ ...actionDialog, payment_reference: e.target.value })}
                    className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {actionDialog.type === 'reject' || actionDialog.type === 'cancel' ? 'Reason / Comments *' : 'Comments (Optional)'}
                </label>
                <textarea
                  required={actionDialog.type === 'reject' || actionDialog.type === 'cancel'}
                  rows={2}
                  value={actionDialog.comments}
                  onChange={(e) => setActionDialog({ ...actionDialog, comments: e.target.value })}
                  placeholder="Enter workflow note for audit log..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button type="button" onClick={() => setActionDialog(null)} className="o_btn_secondary px-3.5 py-1.5 text-xs cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                className={`px-4 py-1.5 rounded-lg text-white text-xs font-semibold cursor-pointer ${
                  actionDialog.type === 'reject' || actionDialog.type === 'cancel'
                    ? 'bg-red-600 hover:bg-red-700'
                    : actionDialog.type === 'pay'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
                }`}
              >
                Confirm
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
