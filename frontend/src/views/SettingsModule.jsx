import React, { useState, useEffect } from 'react';
import PasswordDialog from '../components/PasswordDialog';
import MailServersPanel from './MailServersPanel';
import { Settings, Users, Shield, Globe, Check, Building2, Plus, Trash2, GitBranch, Activity } from 'lucide-react';
import { api } from '../api';
import CompanyBrandingSettingsPanel from './payroll/CompanyBrandingSettingsPanel';
import EmployeeBreakSettingsPanel from './EmployeeBreakSettingsPanel';

const DEFAULT_ACCESS_RULES = [
  { name: 'hr.employee.user', model: 'Employee Directory', r: true, w: false, c: false, d: false },
  { name: 'hr.employee.manager', model: 'Employee Directory', r: true, w: true, c: true, d: true },
  { name: 'hr.attendance.self_edit', model: 'Attendance Sessions', r: true, w: true, c: true, d: false },
  { name: 'hr.leave.approver', model: 'Time Off Requests', r: true, w: true, c: true, d: false },
  { name: 'hr.payroll.officer', model: 'Payslips & Statutory', r: true, w: true, c: true, d: false },
];

export default function SettingsModule({ user, data, refresh, notify }) {
  const [section, setSection] = useState('attendances'); // attendances | users | portal | access
  const [cfg, setCfg] = useState(data?.settings || {});
  const [inviteEmail, setInviteEmail] = useState('');
  const [selectedUser, setSelectedUser] = useState(null);
  const [passwordFor, setPasswordFor] = useState(null);
  const [newRule, setNewRule] = useState({ name: '', model: 'Employee Directory', r: true, w: false, c: false, d: false });
  const [rbacConfig, setRbacConfig] = useState(data?.rbac_config || {});
  const [workflows, setWorkflows] = useState(data?.approval_workflows || {});
  const [selectedRoleKey, setSelectedRoleKey] = useState('employee');

  useEffect(() => {
    if (data?.settings) setCfg(data.settings);
    if (data?.rbac_config) setRbacConfig(data.rbac_config);
    if (data?.approval_workflows) setWorkflows(data.approval_workflows);
  }, [data?.settings, data?.rbac_config, data?.approval_workflows]);

  const accessRules = Array.isArray(cfg.access_rules) && cfg.access_rules.length > 0
    ? cfg.access_rules
    : DEFAULT_ACCESS_RULES;

  const handleSaveSettings = async (nextCfg = cfg, msg = 'Settings saved') => {
    try {
      await api.updateSettings(nextCfg);
      notify(msg);
      refresh();
    } catch (err) {
      notify(`Failed to save settings: ${err?.message || 'Error'}`);
    }
  };

  const handleToggleRule = (idx, field) => {
    const updated = accessRules.map((rule, i) => (i === idx ? { ...rule, [field]: !rule[field] } : rule));
    setCfg({ ...cfg, access_rules: updated });
  };

  const handleAddRule = async (e) => {
    e.preventDefault();
    if (!newRule.name.trim()) return;
    const updated = [...accessRules, { ...newRule, name: newRule.name.trim() }];
    const nextCfg = { ...cfg, access_rules: updated };
    setCfg(nextCfg);
    setNewRule({ name: '', model: 'Employee Directory', r: true, w: false, c: false, d: false });
    await handleSaveSettings(nextCfg, `Rule "${newRule.name.trim()}" created & saved`);
  };

  const handleDeleteRule = async (idx) => {
    const target = accessRules[idx];
    const updated = accessRules.filter((_, i) => i !== idx);
    const nextCfg = { ...cfg, access_rules: updated };
    setCfg(nextCfg);
    await handleSaveSettings(nextCfg, `Removed rule "${target.name}"`);
  };

  const handleInvite = async (e) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    try {
      await api.createUser({
        name: inviteEmail.split('@')[0].replace('.', ' ').toUpperCase(),
        email: inviteEmail.trim(),
        role: 'User',
      });
      setInviteEmail('');
      notify('User invited');
      refresh();
    } catch (err) {
      notify(`Invite failed: ${err?.message || 'Error'}`);
    }
  };

  const users = data?.users || [];

  return (
    <div className="flex-1 min-h-0 h-full flex flex-col md:flex-row bg-[#F5F8FB] overflow-hidden">
      {/* Left Sidebar (Independent Scroll) */}
      <aside className="w-full md:w-60 bg-white border-b md:border-b-0 md:border-r border-slate-200 text-slate-700 shrink-0 md:h-full overflow-x-auto md:overflow-x-hidden md:overflow-y-auto nx-scroll py-2.5 md:py-4 px-3 flex md:flex-col gap-1 md:gap-0 md:space-y-1 text-sm">
        {[
          { id: 'attendances', label: 'Attendance & General', icon: Settings },
          { id: 'branding', label: 'Company Logo & Signature', icon: Building2 },
          { id: 'users', label: 'Users & Companies', icon: Users },
          { id: 'portal', label: 'Portal Access Management', icon: Globe },
          { id: 'access', label: 'Access Rights Matrix', icon: Shield },
          { id: 'rbac', label: 'Role Permissions (4 Roles)', icon: Shield },
          { id: 'workflows', label: 'Approval Workflows', icon: GitBranch },
          { id: 'audit', label: 'System Audit Logs', icon: Activity },
          ...(user?.role_key === 'system_admin' ? [{ id: 'mail', label: 'Email Servers', icon: Globe }] : []),
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => {
              setSection(item.id);
              setSelectedUser(null);
            }}
            className={`nx-sidebar-item w-auto md:w-full text-left px-3.5 py-2.5 rounded-lg flex items-center gap-3 whitespace-nowrap md:whitespace-normal shrink-0 transition cursor-pointer ${
              section === item.id ? 'active font-semibold' : 'text-slate-600'
            }`}
          >
            <item.icon className="w-4 h-4 shrink-0" /> {item.label}
          </button>
        ))}
      </aside>

      {/* Main Content (Independent Scroll) */}
      <div className="flex-1 min-w-0 min-h-0 h-full overflow-y-auto nx-scroll p-6 lg:p-8 space-y-6">
        {section === 'mail' && <MailServersPanel companies={data?.companies || []} notify={notify} />}

        {section === 'attendances' && (
          <div className="space-y-5 max-w-5xl">
            <div className="flex items-center justify-between border-b pb-4">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Settings — Attendances &amp; System</h2>
                <p className="text-xs text-gray-500">Configure Backend Check-In/Out Systray, GPS Tracking, Break Management &amp; Single Check-In.</p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => handleSaveSettings(cfg, 'Settings saved')} className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-5 py-2 rounded text-xs uppercase cursor-pointer">Save</button>
                <button onClick={() => { setCfg(data?.settings || {}); notify('Discarded unsaved changes'); }} className="o_btn_secondary px-4 py-2 text-xs uppercase font-semibold cursor-pointer">Discard</button>
              </div>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded divide-y">
              {[
                { key: 'attendances_from_backend', title: 'Attendances from Backend', desc: 'Show the red/green Attendance icon in the top navbar for direct Check-In and Check-Out.' },
                { key: 'device_location_tracking', title: 'Device & Location Tracking', desc: 'Log IP address, browser details, and GPS coordinates on check-in and check-out.' },
                { key: 'take_pictures_on_checkin', title: 'Take Pictures on Check-In', desc: 'Capture a webcam photo on check-in (gracefully falls back if camera unavailable).' },
                { key: 'break_management', title: 'Break Check-Out & Timer', desc: 'Enable Lunch Break, Short Break & Other Break checkout options with countdown timer in Systray for all users.' },
                { key: 'self_attendance_edit', title: 'Self Attendance Edit', desc: 'Allow employees to edit their unvalidated Check-In / Check-Out times in the widget.' },
                { key: 'single_check_in', title: 'Single Check-In Mode', desc: 'Encourage single daily shift check-in while still allowing Lunch/Other Break check-outs and end-of-shift Check out.' },
                { key: 'must_validate_attendances', title: 'Validate Attendances', desc: 'Lock validated attendances so employees can no longer modify them.' },
              ].map((opt) => (
                <label key={opt.key} className="p-4 flex items-start gap-4 cursor-pointer hover:bg-gray-50">
                  <input
                    type="checkbox"
                    checked={Boolean(cfg[opt.key])}
                    onChange={(e) => setCfg({ ...cfg, [opt.key]: e.target.checked })}
                    className="mt-1 w-4 h-4 accent-indigo-600"
                  />
                  <div>
                    <div className="font-bold text-sm text-gray-900">{opt.title}</div>
                    <div className="text-xs text-gray-500 mt-0.5">{opt.desc}</div>
                  </div>
                </label>
              ))}
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded p-5">
              <EmployeeBreakSettingsPanel user={user} data={data} refresh={refresh} notify={notify} embedded />
            </div>
          </div>
        )}

        {section === 'branding' && (
          <div className="max-w-5xl">
            <CompanyBrandingSettingsPanel notify={notify} refresh={refresh} />
          </div>
        )}

        {section === 'users' && (
          <div className="space-y-5 max-w-5xl">
            <div className="bg-white border border-[#E2E8F0] rounded p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="font-bold text-base text-gray-900">Invite New Users</h3>
                <p className="text-xs text-gray-500">{users.length} Active Users across multi-country companies</p>
              </div>
              <form onSubmit={handleInvite} className="flex gap-2">
                <input required type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="Enter e-mail address" className="border-b border-gray-300 px-3 py-1.5 text-sm w-64 focus:outline-none focus:border-indigo-600" />
                <button type="submit" className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-4 py-1.5 rounded text-xs font-semibold uppercase">Invite</button>
              </form>
            </div>

            {selectedUser ? (
              <div className="o_form_sheet p-6 space-y-5">
                <div className="flex justify-between items-center border-b pb-3">
                  <div>
                    <h3 className="font-bold text-lg text-gray-900">{selectedUser.name}</h3>
                    <p className="text-xs text-gray-500">{selectedUser.email}</p>
                    <button type="button" onClick={() => setPasswordFor(selectedUser.email)} className="mt-1 text-xs font-semibold text-indigo-600 hover:underline">
                      Set password
                    </button>
                    {passwordFor && <PasswordDialog login={passwordFor} onClose={() => setPasswordFor(null)} onDone={notify} />}
                  </div>
                  <button onClick={() => setSelectedUser(null)} className="o_btn_secondary px-3 py-1.5 text-xs">← Back to Users</button>
                </div>
                <form
                  key={selectedUser.id}
                  className="grid md:grid-cols-4 gap-3 items-end text-sm"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      const u = await api.updateUser(selectedUser.id, Object.fromEntries(new FormData(e.currentTarget)));
                      setSelectedUser(u);
                      notify('User saved');
                      refresh();
                    } catch (err) {
                      notify(err.message);
                    }
                  }}
                >
                  {[['name', 'Name', true], ['username', 'Username', false], ['email', 'Email', true]].map(([field, label, required]) => (
                    <label key={field} className="block text-xs font-semibold text-gray-600">
                      {label}
                      <input name={field} required={required} defaultValue={selectedUser[field] || ''} className="mt-1 w-full border border-slate-300 rounded px-3 py-2 text-sm bg-white text-gray-900" />
                    </label>
                  ))}
                  <button type="submit" className="o_btn_primary">Save</button>
                </form>
                <div className="grid md:grid-cols-2 gap-6 text-sm">
                  <div className="space-y-3">
                    <h4 className="font-bold text-xs uppercase text-gray-500 border-b pb-1">Roles &amp; Companies</h4>
                    <div className="flex items-center gap-4">
                      <span className="font-semibold">Role:</span>
                      <label className="flex items-center gap-1.5">
                        <input type="radio" checked={selectedUser.role === 'User'} onChange={async () => { const u = await api.updateUser(selectedUser.id, { role: 'User' }); setSelectedUser(u); refresh(); }} /> User
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input type="radio" checked={selectedUser.role === 'Administrator'} onChange={async () => { const u = await api.updateUser(selectedUser.id, { role: 'Administrator' }); setSelectedUser(u); refresh(); }} /> Administrator
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-indigo-600" />
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-semibold">{selectedUser.company_name}</span>
                    </div>
                  </div>
                  <div className="space-y-3">
                    <h4 className="font-bold text-xs uppercase text-gray-500 border-b pb-1">HR &amp; Attendance Permissions</h4>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={selectedUser.self_attendance_edit} onChange={async (e) => { const u = await api.updateUser(selectedUser.id, { self_attendance_edit: e.target.checked }); setSelectedUser(u); notify('Permission updated'); refresh(); }} />
                      <span>Self Attendance Edit Access Right</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={selectedUser.portal_access} onChange={async (e) => { const u = await api.updateUser(selectedUser.id, { portal_access: e.target.checked }); setSelectedUser(u); notify('Portal access updated'); refresh(); }} />
                      <span>ESS / Portal Access Enabled</span>
                    </label>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-white border border-[#E2E8F0] rounded overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 border-b text-xs uppercase text-gray-600">
                    <tr><th className="p-3.5">Name</th><th className="p-3.5">Email</th><th className="p-3.5">Role</th><th className="p-3.5">Company</th><th className="p-3.5">Self Edit</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {users.map((u) => (
                      <tr key={u.id} onClick={() => setSelectedUser(u)} className="hover:bg-indigo-600/5 cursor-pointer">
                        <td className="p-3.5 font-bold">{u.name}</td>
                        <td className="p-3.5">{u.email}</td>
                        <td className="p-3.5 font-semibold text-indigo-600">{u.role}</td>
                        <td className="p-3.5">{u.company_name}</td>
                        <td className="p-3.5">{u.self_attendance_edit ? 'Yes' : 'No'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {section === 'portal' && (
          <div className="o_form_sheet p-6 max-w-4xl space-y-4">
            <h3 className="font-bold text-lg text-gray-900">Portal Access Management</h3>
            <p className="text-xs text-gray-500">Grant or revoke Employee Self-Service &amp; Portal access for users.</p>
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 border-b text-xs uppercase text-gray-600">
                <tr><th className="p-3">Contact</th><th className="p-3">Email</th><th className="p-3">Status</th><th className="p-3">Latest Authentication</th><th className="p-3">Action</th></tr>
              </thead>
              <tbody className="divide-y">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="p-3 font-bold">{u.name}</td>
                    <td className="p-3">{u.email}</td>
                    <td className="p-3">{u.portal_access ? <Check className="w-4 h-4 text-emerald-600" /> : '—'}</td>
                    <td className="p-3 text-xs font-mono text-gray-500">{u.last_auth}</td>
                    <td className="p-3">
                      <button
                        onClick={async () => {
                          await api.updateUser(u.id, { portal_access: !u.portal_access });
                          notify(`${u.portal_access ? 'Revoked' : 'Granted'} portal access for ${u.name}`);
                          refresh();
                        }}
                        className="px-3 py-1 border rounded text-xs font-semibold hover:bg-gray-100"
                      >
                        {u.portal_access ? 'Revoke Access' : 'Grant Access'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {section === 'access' && (
          <div className="o_form_sheet p-6 max-w-5xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
              <div>
                <h3 className="font-bold text-lg text-gray-900">Access Rights Matrix &amp; Rules</h3>
                <p className="text-xs text-gray-500">Create, edit, or toggle read/write/create/delete permissions and save directly to the database.</p>
              </div>
              <button
                onClick={() => handleSaveSettings({ ...cfg, access_rules: accessRules }, 'Access rules saved')}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-4 py-2 rounded text-xs uppercase cursor-pointer"
              >
                Save Rules
              </button>
            </div>

            <form onSubmit={handleAddRule} className="flex flex-wrap items-end gap-3 p-4 bg-slate-50 border border-slate-200 rounded text-xs">
              <div className="flex-1 min-w-[180px]">
                <label className="block font-semibold mb-1">Rule Name</label>
                <input
                  required
                  value={newRule.name}
                  onChange={(e) => setNewRule({ ...newRule, name: e.target.value })}
                  placeholder="e.g. hr.expense.approver"
                  className="w-full border border-gray-300 rounded px-3 py-1.5 text-sm"
                />
              </div>
              <div className="min-w-[180px]">
                <label className="block font-semibold mb-1">Module / Model</label>
                <select
                  value={newRule.model}
                  onChange={(e) => setNewRule({ ...newRule, model: e.target.value })}
                  className="w-full border border-gray-300 rounded px-3 py-1.5 text-sm"
                >
                  <option>Employee Directory</option>
                  <option>Attendance Sessions</option>
                  <option>Time Off Requests</option>
                  <option>Payslips &amp; Statutory</option>
                  <option>Recruitment Pipeline</option>
                  <option>Expenses &amp; Claims</option>
                </select>
              </div>
              <button type="submit" className="o_btn_primary px-4 py-1.5 text-xs flex items-center gap-1 cursor-pointer">
                <Plus className="w-3.5 h-3.5" /> Add Rule
              </button>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 border-b text-xs uppercase text-gray-600">
                  <tr>
                    <th className="p-3">Rule Name</th>
                    <th className="p-3">Model</th>
                    <th className="p-3 text-center">Read</th>
                    <th className="p-3 text-center">Write</th>
                    <th className="p-3 text-center">Create</th>
                    <th className="p-3 text-center">Delete</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-xs">
                  {accessRules.map((r, idx) => (
                    <tr key={`${r.name}-${idx}`}>
                      <td className="p-3 font-mono font-semibold">{r.name}</td>
                      <td className="p-3">{r.model}</td>
                      {['r', 'w', 'c', 'd'].map((perm) => (
                        <td key={perm} className="p-3 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(r[perm])}
                            onChange={() => handleToggleRule(idx, perm)}
                            className="w-4 h-4 accent-[#1B3A57] cursor-pointer"
                          />
                        </td>
                      ))}
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteRule(idx)}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          title="Delete Rule"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {section === 'rbac' && (
          <div className="o_form_sheet p-6 max-w-5xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
              <div>
                <h3 className="font-bold text-lg text-gray-900">Role-Based Permission Engine</h3>
                <p className="text-xs text-gray-500">Configure module permissions and data scope for Employee, Manager, HR Administrator, and System Administrator.</p>
              </div>
              <button
                onClick={async () => {
                  try {
                    await api.updateRbacConfig(rbacConfig);
                    notify('Role permissions saved');
                    refresh();
                  } catch (err) {
                    notify(`Error: ${err?.message}`);
                  }
                }}
                className="o_btn_primary px-4 py-2 text-xs uppercase cursor-pointer"
              >
                Save Role Permissions
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { key: 'employee', label: 'Employee' },
                { key: 'manager', label: 'Manager' },
                { key: 'hr_admin', label: 'HR Administrator' },
                { key: 'system_admin', label: 'System Administrator' },
              ].map((rk) => (
                <button
                  key={rk.key}
                  type="button"
                  onClick={() => setSelectedRoleKey(rk.key)}
                  className={`px-3.5 py-1.5 rounded text-xs font-bold cursor-pointer ${
                    selectedRoleKey === rk.key ? 'bg-[#1B3A57] text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {rk.label}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b uppercase text-gray-600">
                  <tr>
                    <th className="p-3">Module</th>
                    <th className="p-3">Scope</th>
                    <th className="p-3 text-center">View</th>
                    <th className="p-3 text-center">Create</th>
                    <th className="p-3 text-center">Edit</th>
                    <th className="p-3 text-center">Approve</th>
                    <th className="p-3 text-center">Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {Object.entries(rbacConfig?.[selectedRoleKey]?.modules || {}).map(([mod, perms]) => (
                    <tr key={mod}>
                      <td className="p-3 font-mono font-bold">{mod}</td>
                      <td className="p-3 uppercase font-semibold text-[#2C5A82]">{perms.scope || 'none'}</td>
                      {['view', 'create', 'edit', 'approve', 'delete'].map((act) => (
                        <td key={act} className="p-3 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(perms[act])}
                            onChange={(e) => {
                              const next = structuredClone(rbacConfig);
                              next[selectedRoleKey].modules[mod][act] = e.target.checked;
                              setRbacConfig(next);
                            }}
                            className="w-4 h-4 accent-[#1B3A57] cursor-pointer"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {section === 'workflows' && (
          <div className="o_form_sheet p-6 max-w-5xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
              <div>
                <h3 className="font-bold text-lg text-gray-900">Configurable Approval Workflows</h3>
                <p className="text-xs text-gray-500">Toggle Manager and HR approval stages without modifying application code.</p>
              </div>
              <button
                onClick={async () => {
                  try {
                    await api.updateWorkflowsConfig(workflows);
                    notify('Approval workflows saved');
                    refresh();
                  } catch (err) {
                    notify(`Error: ${err?.message}`);
                  }
                }}
                className="o_btn_primary px-4 py-2 text-xs uppercase cursor-pointer"
              >
                Save Workflows
              </button>
            </div>
            <div className="grid md:grid-cols-2 gap-4 text-sm">
              {Object.entries(workflows || {}).map(([wfKey, wf]) => (
                <div key={wfKey} className="border border-slate-200 p-4 rounded space-y-3 bg-slate-50/50">
                  <div className="font-bold text-slate-900">{wf.name}</div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {(wf.steps || []).map((s, i) => (
                      <span key={s} className="px-2 py-0.5 bg-[#E3ECF5] text-[#1B3A57] font-semibold rounded">
                        {i + 1}. {s}
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-4 text-xs pt-1">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(wf.require_manager)}
                        onChange={(e) => setWorkflows({ ...workflows, [wfKey]: { ...wf, require_manager: e.target.checked } })}
                      />
                      Require Manager Approval
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(wf.require_hr)}
                        onChange={(e) => setWorkflows({ ...workflows, [wfKey]: { ...wf, require_hr: e.target.checked } })}
                      />
                      Require HR Verification
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {section === 'audit' && (
          <div className="o_form_sheet p-6 max-w-5xl space-y-4">
            <h3 className="font-bold text-lg text-gray-900">System Audit Logs (Immutable)</h3>
            <div className="overflow-x-auto max-h-[520px]">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b uppercase text-gray-600">
                  <tr>
                    <th className="p-3">Timestamp</th>
                    <th className="p-3">User</th>
                    <th className="p-3">Role</th>
                    <th className="p-3">Action</th>
                    <th className="p-3">Module</th>
                    <th className="p-3">Change</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(data?.audit_logs || []).map((log, i) => (
                    <tr key={i}>
                      <td className="p-3 font-mono whitespace-nowrap">{log.timestamp}</td>
                      <td className="p-3 font-semibold">{log.user_name}</td>
                      <td className="p-3 uppercase text-[#2C5A82] font-bold">{log.role_key}</td>
                      <td className="p-3 font-mono font-bold">{log.action}</td>
                      <td className="p-3">{log.module}</td>
                      <td className="p-3 text-gray-600">{log.prev_value ? `${log.prev_value} → ` : ''}{log.new_value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
