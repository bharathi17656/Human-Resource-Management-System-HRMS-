import { activeCompanyId } from '../utils/companyScope';
import React, { useState, useEffect } from 'react';
import {
  Users, Clock, CalendarDays, Wallet, Check, X as XIcon, Shield,
  Server, Activity, AlertTriangle, ChevronRight, Receipt, Send, MessageSquare
} from 'lucide-react';
import { api } from '../api';

export default function RoleDashboard({ user, data, refresh, notify, navigateTo, t }) {
  const roleKey = user?.role_key || user?.dashboard_type || 'hr_admin';
  const [corrForm, setCorrForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    requested_check_in: '09:00',
    requested_check_out: '18:00',
    reason: '',
  });
  const [showCorrModal, setShowCorrModal] = useState(false);
  const [allInbox, setInbox] = useState([]);
  // With one company selected, only that company's requests are listed.
  const companyIds = activeCompanyId() ? new Set((data?.employees || []).map((e) => e.id)) : null;
  const inbox = companyIds ? allInbox.filter((i) => companyIds.has(i.employee_id)) : allInbox;
  const [inboxTab, setInboxTab] = useState('pending'); // all | leave | attendance | expenses | pending | approved | rejected

  useEffect(() => {
    if (roleKey === 'manager' || roleKey === 'hr_admin') {
      api.getMyInbox().then(setInbox).catch(() => {});
    }
  }, [roleKey, data]);

  const employees = data?.employees || [];
  const attendances = data?.attendances || [];
  const leaves = data?.leaves || [];
  const expenses = data?.expenses || [];
  const payslips = data?.payslips || [];
  const holidays = data?.holidays || [];
  const corrections = data?.attendance_corrections || [];
  const users = data?.users || [];
  const auditLogs = data?.audit_logs || [];
  const notifications = data?.notifications || [];

  // 1. EMPLOYEE DASHBOARD (My Workspace)
  if (roleKey === 'employee') {
    const me = employees[0] || {};
    const myLeaves = leaves;
    const myPending = myLeaves.filter((l) => l.state === 'confirm' || l.state === 'validate1');
    const latestAtt = attendances[0];
    const latestSlip = payslips[0];

    return (
      <div className="w-full px-4 sm:px-6 py-5 space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Attendance Status', val: me.attendance_state === 'present' ? 'Checked In' : 'Checked Out', sub: latestAtt ? `In: ${latestAtt.check_in?.slice(11, 16) || '—'}` : 'No punch today', icon: Clock, accent: 'border-t-[#64BE69]', go: 'attendance' },
            { label: 'Leave Balance', val: '21 Days', sub: `${myPending.length} pending request(s)`, icon: CalendarDays, accent: 'border-t-[#FFCA01]', go: 'timeoff' },
            { label: 'Latest Payslip', val: latestSlip ? `${latestSlip.currency} ${latestSlip.net_salary?.toLocaleString()}` : '—', sub: latestSlip?.period_label || 'No payslip', icon: Wallet, accent: 'border-t-[#4D87C6]', go: 'payroll' },
            { label: 'My Expenses', val: expenses.length, sub: `${expenses.filter((x) => x.state === 'reported').length} awaiting approval`, icon: Receipt, accent: 'border-t-[#2C5A82]', go: 'expenses' },
          ].map((k) => (
            <button
              key={k.label}
              onClick={() => navigateTo(k.go)}
              className={`bg-white border border-[#D3DDE8] border-t-4 ${k.accent} p-5 text-left hover:border-[#4D87C6] transition flex items-start justify-between cursor-pointer`}
            >
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#56697C]">{k.label}</div>
                <div className="text-2xl font-extrabold text-[#13263A] mt-2 tabular-nums leading-none">{k.val}</div>
                <div className="text-xs text-[#56697C] mt-2">{k.sub}</div>
              </div>
              <div className="w-9 h-9 bg-[#E3ECF5] text-[#1B3A57] flex items-center justify-center shrink-0">
                <k.icon className="w-4 h-4" />
              </div>
            </button>
          ))}
        </div>

        <div className="grid lg:grid-cols-3 gap-5">
          {/* Quick Self-Service Actions + Attendance Correction */}
          <div className="lg:col-span-2 bg-white border border-[#D3DDE8] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D3DDE8] pb-3">
              <h2 className="font-bold text-base text-[#13263A]">My Workspace — Personal HR Actions</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={async () => {
                    await api.punchAttendance({ employee_id: user.employee_id || me.id || 5, mode: 'web_kiosk' });
                    notify('Attendance punch recorded');
                    refresh();
                  }}
                  className="o_btn_primary px-3.5 py-1.5 text-xs cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5" /> {me.attendance_state === 'present' ? 'Check Out' : 'Check In'}
                </button>
                <button onClick={() => setShowCorrModal(true)} className="o_btn_secondary px-3.5 py-1.5 text-xs cursor-pointer">
                  Request Attendance Correction
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 text-sm">
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase text-[#56697C]">My Recent Leave Requests</div>
                {myLeaves.slice(0, 4).map((lv) => (
                  <div key={lv.id} className="p-3 border border-[#D3DDE8] bg-[#F5F8FB] flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-xs text-[#13263A]">{lv.leave_type_name}</div>
                      <div className="text-[11px] text-[#56697C]">{lv.date_from} → {lv.date_to} ({lv.number_of_days}d)</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 uppercase">{lv.state}</span>
                  </div>
                ))}
                {myLeaves.length === 0 && <p className="text-xs text-[#56697C]">No leave requests submitted.</p>}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold uppercase text-[#56697C]">Attendance Corrections</div>
                {corrections.slice(0, 4).map((c) => (
                  <div key={c.id} className="p-3 border border-[#D3DDE8] bg-[#F5F8FB] flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-xs text-[#13263A]">{c.date} ({c.requested_check_in}–{c.requested_check_out})</div>
                      <div className="text-[11px] text-[#56697C]">{c.reason || 'Correction request'}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#E3ECF5] text-[#1B3A57] uppercase">{c.state}</span>
                  </div>
                ))}
                {corrections.length === 0 && <p className="text-xs text-[#56697C]">No attendance correction requests.</p>}
              </div>
            </div>
          </div>

          {/* Upcoming Holidays & Announcements */}
          <div className="bg-white border border-[#D3DDE8] p-6 space-y-4">
            <h2 className="font-bold text-base text-[#13263A] border-b border-[#D3DDE8] pb-3">Upcoming Holidays &amp; Alerts</h2>
            <div className="space-y-2.5 text-xs">
              {holidays.slice(0, 4).map((h) => (
                <div key={h.id} className="flex items-center justify-between border-b border-[#D3DDE8] pb-2">
                  <div>
                    <div className="font-bold text-[#13263A]">{h.name}</div>
                    <div className="text-[#56697C]">{h.country_code}</div>
                  </div>
                  <span className="font-mono font-bold text-[#2C5A82]">{h.date}</span>
                </div>
              ))}
              {notifications.slice(0, 2).map((n) => (
                <div key={n.id} className="p-2.5 bg-[#F5F8FB] border border-[#D3DDE8]">
                  <div className="font-bold text-[#13263A]">{n.title}</div>
                  <div className="text-[#56697C]">{n.message}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {showCorrModal && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await api.createAttendanceCorrection({ ...corrForm, employee_id: user.employee_id || me.id });
                setShowCorrModal(false);
                setCorrForm({ ...corrForm, reason: '' });
                notify('Attendance correction submitted to Manager');
                refresh();
              }}
              className="bg-white border border-[#D3DDE8] rounded-lg shadow-xl w-full max-w-md overflow-hidden"
            >
              <div className="px-5 py-3 bg-[#12283D] text-white font-bold text-sm flex justify-between items-center">
                <span>Request Attendance Correction</span>
                <button type="button" onClick={() => setShowCorrModal(false)}><XIcon className="w-4 h-4" /></button>
              </div>
              <div className="p-5 space-y-3 text-sm">
                <div>
                  <label className="text-xs font-semibold block mb-1">Date</label>
                  <input type="date" required value={corrForm.date} onChange={(e) => setCorrForm({ ...corrForm, date: e.target.value })} className="w-full border border-[#D3DDE8] rounded px-3 py-2" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold block mb-1">Check-In</label>
                    <input type="time" required value={corrForm.requested_check_in} onChange={(e) => setCorrForm({ ...corrForm, requested_check_in: e.target.value })} className="w-full border border-[#D3DDE8] rounded px-3 py-2" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold block mb-1">Check-Out</label>
                    <input type="time" required value={corrForm.requested_check_out} onChange={(e) => setCorrForm({ ...corrForm, requested_check_out: e.target.value })} className="w-full border border-[#D3DDE8] rounded px-3 py-2" />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-semibold block mb-1">Reason</label>
                  <textarea required value={corrForm.reason} onChange={(e) => setCorrForm({ ...corrForm, reason: e.target.value })} placeholder="Biometric missed / Client visit..." className="w-full border border-[#D3DDE8] rounded px-3 py-2" rows={2} />
                </div>
                <button type="submit" className="o_btn_primary w-full py-2.5 flex items-center justify-center gap-1.5 cursor-pointer">
                  <Send className="w-3.5 h-3.5" /> Submit for Manager Approval
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // 2. MANAGER DASHBOARD (Team Workspace)
  if (roleKey === 'manager') {
    const presentCount = employees.filter((e) => e.attendance_state === 'present').length;
    const absentCount = Math.max(0, employees.length - presentCount);
    const pendingLeaves = leaves.filter((l) => l.state === 'confirm' && l.employee_id !== user.employee_id);
    const pendingCorr = corrections.filter((c) => c.state === 'manager_pending');
    const pendingExp = expenses.filter((x) => x.state === 'reported' && x.employee_id !== user.employee_id);

    return (
      <div className="w-full px-4 sm:px-6 py-5 space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Team Members', val: employees.length, sub: `${presentCount} present • ${absentCount} away`, icon: Users, accent: 'border-t-[#FFCA01]', go: 'employees' },
            { label: 'Pending Leave Approvals', val: pendingLeaves.length, sub: 'Awaiting manager review', icon: CalendarDays, accent: 'border-t-[#4D87C6]', go: 'timeoff' },
            { label: 'Attendance Corrections', val: pendingCorr.length, sub: 'Team requests', icon: Clock, accent: 'border-t-[#64BE69]', go: 'attendance' },
            { label: 'Expense Approvals', val: pendingExp.length, sub: 'Team claims', icon: Receipt, accent: 'border-t-[#2C5A82]', go: 'expenses' },
          ].map((k) => (
            <button
              key={k.label}
              onClick={() => navigateTo(k.go)}
              className={`bg-white border border-[#D3DDE8] border-t-4 ${k.accent} p-5 text-left hover:border-[#4D87C6] transition flex items-start justify-between cursor-pointer`}
            >
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#56697C]">{k.label}</div>
                <div className="text-3xl font-extrabold text-[#13263A] mt-2 tabular-nums leading-none">{k.val}</div>
                <div className="text-xs text-[#56697C] mt-2">{k.sub}</div>
              </div>
              <div className="w-9 h-9 bg-[#E3ECF5] text-[#1B3A57] flex items-center justify-center shrink-0">
                <k.icon className="w-4 h-4" />
              </div>
            </button>
          ))}
        </div>

        <div className="grid lg:grid-cols-2 gap-5">
          {/* Centralized Approval Inbox */}
          <div className="bg-white border border-[#D3DDE8] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D3DDE8] pb-3">
              <h2 className="font-bold text-base text-[#13263A]">Centralized Approval Inbox</h2>
              <div className="flex flex-wrap gap-1">
                {['pending', 'all', 'leave', 'attendance', 'expenses', 'approved', 'rejected'].map((tb) => (
                  <button
                    key={tb}
                    onClick={() => setInboxTab(tb)}
                    className={`px-2 py-0.5 text-[11px] font-bold uppercase rounded cursor-pointer ${
                      inboxTab === tb ? 'bg-[#1B3A57] text-white' : 'bg-[#E3ECF5] text-[#1B3A57]'
                    }`}
                  >
                    {tb}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-3 text-xs max-h-80 overflow-y-auto">
              {inbox
                .filter((item) => {
                  if (inboxTab === 'all') return true;
                  if (['pending', 'approved', 'rejected'].includes(inboxTab)) return item.status === inboxTab;
                  return item.module === inboxTab;
                })
                .filter((item) => item.employee_id !== user.employee_id)
                .map((item) => (
                  <div key={item.uid} className="p-3 border border-[#D3DDE8] bg-[#F5F8FB] flex items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-[#13263A]">{item.employee_name} — {item.request_type}</div>
                      <div className="text-[#56697C]">{item.details} • <span className="font-semibold uppercase">{item.previous_stage}</span></div>
                    </div>
                    {item.status === 'pending' ? (
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          onClick={async () => {
                            await api.actionApproval(item.module, item.record_id, 'approve');
                            notify('Approved and forwarded');
                            refresh();
                          }}
                          className="h-7 px-2.5 bg-[#1B3A57] text-white rounded font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3 h-3" /> Approve
                        </button>
                        <button
                          onClick={async () => {
                            await api.actionApproval(item.module, item.record_id, 'reject');
                            notify('Request rejected');
                            refresh();
                          }}
                          className="h-7 px-2.5 bg-rose-600 text-white rounded font-semibold cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase bg-[#E3ECF5] text-[#1B3A57]">
                        {item.status}
                      </span>
                    )}
                  </div>
                ))}
              {inbox.filter((i) => i.employee_id !== user.employee_id).length === 0 && (
                <p className="text-sm text-[#56697C]">No team requests in this view.</p>
              )}
            </div>
          </div>

          {/* Assigned Team Roster */}
          <div className="bg-white border border-[#D3DDE8] p-6 space-y-4">
            <h2 className="font-bold text-base text-[#13263A] border-b border-[#D3DDE8] pb-3">Assigned Team Roster</h2>
            <div className="space-y-2.5 text-xs">
              {employees.map((e) => (
                <div key={e.id} className="p-3 border border-[#D3DDE8] flex items-center justify-between">
                  <div>
                    <div className="font-bold text-[#13263A]">{e.name}</div>
                    <div className="text-[#56697C]">{e.job_title} • {e.department_name}</div>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full font-bold ${e.attendance_state === 'present' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                    {e.attendance_state === 'present' ? 'Present' : 'Away'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. SYSTEM ADMINISTRATOR DASHBOARD (System Workspace)
  if (roleKey === 'system_admin') {
    const activeUsers = users.filter((u) => u.active !== false).length;
    const inactiveUsers = users.length - activeUsers;

    return (
      <div className="w-full px-4 sm:px-6 py-5 space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total App Users', val: users.length, sub: `${activeUsers} active • ${inactiveUsers} inactive`, icon: Users, accent: 'border-t-[#FFCA01]', go: 'settings' },
            { label: 'System Health', val: '100%', sub: 'FastAPI + SQLite Online', icon: Server, accent: 'border-t-[#64BE69]', go: 'settings' },
            { label: 'Companies Configured', val: (data?.companies || []).length, sub: 'Multi-country entities', icon: Shield, accent: 'border-t-[#4D87C6]', go: 'companies' },
            { label: 'Audit Events', val: auditLogs.length, sub: 'Security & access log', icon: Activity, accent: 'border-t-[#2C5A82]', go: 'settings' },
          ].map((k) => (
            <button
              key={k.label}
              onClick={() => navigateTo(k.go)}
              className={`bg-white border border-[#D3DDE8] border-t-4 ${k.accent} p-5 text-left hover:border-[#4D87C6] transition flex items-start justify-between cursor-pointer`}
            >
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#56697C]">{k.label}</div>
                <div className="text-3xl font-extrabold text-[#13263A] mt-2 tabular-nums leading-none">{k.val}</div>
                <div className="text-xs text-[#56697C] mt-2">{k.sub}</div>
              </div>
              <div className="w-9 h-9 bg-[#E3ECF5] text-[#1B3A57] flex items-center justify-center shrink-0">
                <k.icon className="w-4 h-4" />
              </div>
            </button>
          ))}
        </div>

        <div className="grid lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white border border-[#D3DDE8] p-6 space-y-3">
            <div className="flex items-center justify-between border-b border-[#D3DDE8] pb-3">
              <h2 className="font-bold text-base text-[#13263A]">Recent Security &amp; System Audit Logs</h2>
              <button onClick={() => navigateTo('settings')} className="text-xs font-bold text-[#2C5A82] hover:underline cursor-pointer">
                Manage RBAC &amp; Logs →
              </button>
            </div>
            <div className="space-y-2 text-xs max-h-72 overflow-y-auto">
              {auditLogs.slice(0, 8).map((log, i) => (
                <div key={i} className="p-2.5 border border-[#D3DDE8] bg-[#F5F8FB] flex items-center justify-between gap-3">
                  <div>
                    <span className="font-mono font-bold text-[#1B3A57]">{log.action}</span>{' '}
                    <span className="text-[#3B4D5F]">by {log.user_name} ({log.module})</span>
                    {log.new_value && <span className="text-[#56697C]"> → {log.new_value}</span>}
                  </div>
                  <span className="font-mono text-[11px] text-[#56697C] whitespace-nowrap">{log.timestamp}</span>
                </div>
              ))}
              {auditLogs.length === 0 && <p className="text-[#56697C]">No audit events recorded yet.</p>}
            </div>
          </div>

          <div className="bg-white border border-[#D3DDE8] p-6 space-y-3">
            <h2 className="font-bold text-base text-[#13263A] border-b border-[#D3DDE8] pb-3">System Administration</h2>
            {[
              { label: 'User & Role Management', sub: 'Create users, assign roles', go: 'settings' },
              { label: 'Permission Matrix (RBAC)', sub: 'Configure module & scope rules', go: 'settings' },
              { label: 'Approval Workflows', sub: 'Leave, Attendance, Expense stages', go: 'settings' },
              { label: 'Company & Branch Setup', sub: 'Multi-country configuration', go: 'companies' },
            ].map((qa) => (
              <button
                key={qa.label}
                onClick={() => navigateTo(qa.go)}
                className="w-full text-left p-3 border border-[#D3DDE8] bg-[#F5F8FB] hover:border-[#4D87C6] transition flex items-center justify-between cursor-pointer"
              >
                <div>
                  <div className="font-bold text-xs text-[#13263A]">{qa.label}</div>
                  <div className="text-[11px] text-[#56697C]">{qa.sub}</div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#4D87C6]" />
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 4. HR ADMINISTRATOR DASHBOARD (HR Workspace - Default)
  const expiringContracts = employees.filter((e) => e.contract_end && e.contract_end <= '2027-06-30');

  return (
    <div className="w-full px-4 sm:px-6 py-5 space-y-6">
      {data?.kpis && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: t.totalEmployees, val: data.kpis.total_employees, sub: 'Active workforce', icon: Users, accent: 'border-t-[#FFCA01]', go: 'employees' },
            { label: t.presentToday, val: data.kpis.present_today, sub: 'Checked in now', icon: Clock, accent: 'border-t-[#64BE69]', go: 'attendance' },
            { label: t.pendingLeaves, val: data.kpis.pending_leaves, sub: 'Awaiting HR approval', icon: CalendarDays, accent: 'border-t-[#4D87C6]', go: 'timeoff' },
            { label: t.payslipsGenerated, val: data.kpis.total_payslips, sub: '4-country payroll', icon: Wallet, accent: 'border-t-[#2C5A82]', go: 'payroll' },
          ].map((k) => (
            <button
              key={k.label}
              onClick={() => navigateTo(k.go)}
              className={`bg-white border border-[#D3DDE8] border-t-4 ${k.accent} p-5 text-left hover:border-[#4D87C6] transition flex items-start justify-between cursor-pointer`}
            >
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#56697C]">{k.label}</div>
                <div className="text-3xl font-extrabold text-[#13263A] mt-2 tabular-nums leading-none">{k.val}</div>
                <div className="text-xs text-[#56697C] mt-2">{k.sub}</div>
              </div>
              <div className="w-9 h-9 bg-[#E3ECF5] text-[#1B3A57] flex items-center justify-center shrink-0">
                <k.icon className="w-4 h-4" />
              </div>
            </button>
          ))}
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white border border-[#D3DDE8] p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#D3DDE8] pb-3">
            <h2 className="font-bold text-base text-[#13263A]">{t.regionalDist}</h2>
            <button onClick={() => navigateTo('companies')} className="text-xs font-bold text-[#2C5A82] hover:underline cursor-pointer">
              Company Setup →
            </button>
          </div>
          <div className="space-y-4">
            {[
              { code: 'IN', name: 'India (INR)', count: employees.filter((e) => e.country_code === 'IN').length, color: 'bg-[#FFCA01]' },
              { code: 'OM', name: 'Oman (OMR)', count: employees.filter((e) => e.country_code === 'OM').length, color: 'bg-[#64BE69]' },
              { code: 'SA', name: 'Saudi Arabia (SAR)', count: employees.filter((e) => e.country_code === 'SA').length, color: 'bg-[#4D87C6]' },
              { code: 'AE', name: 'United Arab Emirates (AED)', count: employees.filter((e) => e.country_code === 'AE').length, color: 'bg-[#2C5A82]' },
            ].map((r) => (
              <div key={r.code} className="space-y-1.5">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-[#3B4D5F]">{r.name}</span>
                  <span className="text-[#13263A] tabular-nums font-bold">{r.count} employees</span>
                </div>
                <div className="w-full bg-[#E3ECF5] h-2 overflow-hidden">
                  <div className={`${r.color} h-2`} style={{ width: `${Math.max(8, (r.count / Math.max(1, employees.length)) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
          {expiringContracts.length > 0 && (
            <button
              type="button"
              onClick={() => navigateTo('employees', 'contract_warning')}
              className="w-full pt-3 border-t border-[#D3DDE8] flex items-center justify-between gap-2 text-xs text-amber-700 font-semibold hover:underline cursor-pointer text-left"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{expiringContracts.length} employee contract(s) / document(s) approaching renewal.</span>
              </span>
              <span className="text-[#2C5A82] font-bold shrink-0">View Employees →</span>
            </button>
          )}
        </div>

        <div className="bg-white border border-[#D3DDE8] p-6 space-y-3">
          <h2 className="font-bold text-base text-[#13263A] border-b border-[#D3DDE8] pb-3 mb-2">{t.quickActions}</h2>
          {[
            { label: 'Review Leave Approvals', sub: `${data?.kpis?.pending_leaves || 0} pending`, go: 'timeoff' },
            { label: 'Sync Biometric Terminals', sub: `${data?.devices?.length || 0} devices`, go: 'attendance' },
            { label: 'Run Monthly Payroll', sub: 'EPF, SPF, GOSI, GPSSA', go: 'payroll' },
            { label: 'Recruitment Pipeline', sub: `${data?.kpis?.open_applicants || 0} applicants`, go: 'recruitment' },
            { label: 'Company & Branch Setup', sub: `${(data?.companies || []).length} companies`, go: 'companies' },
          ].map((qa) => (
            <button
              key={qa.label}
              onClick={() => navigateTo(qa.go)}
              className="w-full text-left p-3 border border-[#D3DDE8] bg-[#F5F8FB] hover:border-[#4D87C6] transition flex items-center justify-between cursor-pointer"
            >
              <div>
                <div className="font-bold text-xs text-[#13263A]">{qa.label}</div>
                <div className="text-[11px] text-[#56697C]">{qa.sub}</div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#4D87C6]" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
