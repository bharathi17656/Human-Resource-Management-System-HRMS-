import React, { useRef, useState } from 'react';
import { Briefcase, Receipt, Timer, Car, UserMinus, Building2, Plus, CheckCircle2, GripVertical, ChevronLeft, ChevronRight, Upload, RotateCcw } from 'lucide-react';
import { api } from '../api';
import { normalizeBrandingImageFile } from '../utils/imageNormalize';

const STAGES = ['New', 'Initial Qualification', 'First Interview', 'Contract Proposal', 'Contract Signed'];
const COUNTRY_DEFAULTS = {
  IN: { currency: 'INR', timezone: 'Asia/Kolkata', name: 'India' },
  OM: { currency: 'OMR', timezone: 'Asia/Muscat', name: 'Oman' },
  SA: { currency: 'SAR', timezone: 'Asia/Riyadh', name: 'Saudi Arabia' },
  AE: { currency: 'AED', timezone: 'Asia/Dubai', name: 'United Arab Emirates' },
};

const EMPTY_COMPANY = {
  id: null,
  name: '',
  tagline: '',
  country_code: 'IN',
  currency: 'INR',
  timezone: 'Asia/Kolkata',
  registration_no: '',
  street: '',
  street2: '',
  city: '',
  state: '',
  zip: '',
  tax_id: '',
  phone: '',
  email: '',
  website: '',
  linkedin: '',
  twitter: '',
  instagram: '',
  facebook: '',
  logo_data_url: '',
  signature_data_url: '',
  config_status: 'draft',
};

const TIMEZONES = ['Asia/Kolkata', 'Asia/Muscat', 'Asia/Riyadh', 'Asia/Dubai', 'Asia/Qatar', 'Asia/Kuwait', 'Asia/Bahrain', 'Asia/Karachi', 'Asia/Dhaka', 'Asia/Colombo', 'Asia/Kathmandu', 'Asia/Singapore', 'Asia/Hong_Kong', 'Europe/London', 'Europe/Paris', 'America/New_York', 'America/Los_Angeles', 'Australia/Sydney', 'UTC'];

export default function HrOperationsModules({ activeApp, data, refresh, notify }) {
  const [companyView, setCompanyView] = useState('list'); // list | form
  const [companyTab, setCompanyTab] = useState('general'); // general | statutory | social
  const [companyForm, setCompanyForm] = useState(EMPTY_COMPANY);
  const [savingCompany, setSavingCompany] = useState(false);
  const companyLogoInputRef = useRef(null);
  const [sepEmpId, setSepEmpId] = useState(5);
  const [sepYears, setSepYears] = useState(3);
  const [expName, setExpName] = useState('');
  const [expAmt, setExpAmt] = useState(1200);
  const [tsForm, setTsForm] = useState({ employee_id: 1, project_name: 'HRMS Flutter App', task_name: '', date: '2026-12-04', unit_amount: 2.0 });
  const [draggingId, setDraggingId] = useState(null);
  const [dragOverStage, setDragOverStage] = useState(null);

  const moveStage = async (applicant, targetStage) => {
    if (!applicant || !targetStage || applicant.stage === targetStage) return;
    await api.moveApplicantStage(applicant.id, targetStage);
    notify(`Moved ${applicant.partner_name} to ${targetStage}`);
    refresh();
  };

  if (activeApp === 'recruitment') {
    return (
      <div className="w-full px-4 sm:px-6 py-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-indigo-600" /> Recruitment Pipeline
          </h2>
          <span className="text-xs text-slate-500">Drag cards between stages or use quick move controls</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 items-start">
          {STAGES.map((stage) => {
            const stageApplicants = (data?.applicants || []).filter((a) => a.stage === stage);
            const isOver = dragOverStage === stage;
            return (
              <div
                key={stage}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverStage !== stage) setDragOverStage(stage);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) {
                    setDragOverStage((prev) => (prev === stage ? null : prev));
                  }
                }}
                onDrop={async (e) => {
                  e.preventDefault();
                  const droppedId = Number(e.dataTransfer.getData('text/plain') || draggingId);
                  setDragOverStage(null);
                  setDraggingId(null);
                  const applicant = (data?.applicants || []).find((a) => a.id === droppedId);
                  await moveStage(applicant, stage);
                }}
                className={`bg-slate-100 border rounded-xl p-3 min-h-[360px] transition ${
                  isOver ? 'border-indigo-500 ring-2 ring-indigo-500/30 bg-indigo-50/40' : 'border-slate-200'
                }`}
              >
                <div className="font-bold text-sm text-gray-700 mb-3 flex items-center justify-between gap-2">
                  <span className="truncate">{stage}</span>
                  <span className="bg-white px-2 py-0.5 rounded text-xs shrink-0">
                    {stageApplicants.length}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {stageApplicants.map((a) => {
                    const idx = STAGES.indexOf(a.stage);
                    return (
                      <div
                        key={a.id}
                        draggable
                        onDragStart={(e) => {
                          setDraggingId(a.id);
                          e.dataTransfer.setData('text/plain', String(a.id));
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setDragOverStage(null);
                        }}
                        className={`bg-white border border-[#E2E8F0] rounded-lg p-3 text-sm shadow-xs cursor-grab active:cursor-grabbing transition ${
                          draggingId === a.id ? 'opacity-50 ring-2 ring-indigo-500' : 'hover:border-indigo-400'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-bold text-gray-900 leading-snug">{a.partner_name}</div>
                          <GripVertical className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                        </div>
                        <div className="text-gray-600 text-xs mt-0.5">{a.job_name}</div>
                        <div className="text-xs text-indigo-600 mt-1 font-medium">{a.country_code} • {a.source}</div>
                        <div className="mt-2.5 flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={idx <= 0}
                            onClick={() => moveStage(a, STAGES[idx - 1])}
                            title="Move to previous stage"
                            className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded border border-gray-200 text-gray-600 hover:bg-gray-100 disabled:opacity-35 disabled:pointer-events-none"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <select
                            value={a.stage}
                            onChange={(e) => moveStage(a, e.target.value)}
                            className="h-7 flex-1 min-w-0 border border-gray-200 rounded px-2 text-xs"
                          >
                            {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                          </select>
                          <button
                            type="button"
                            disabled={idx >= STAGES.length - 1}
                            onClick={() => moveStage(a, STAGES[idx + 1])}
                            title="Move to next stage"
                            className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded border border-gray-200 text-gray-600 hover:bg-gray-100 disabled:opacity-35 disabled:pointer-events-none"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (activeApp === 'expenses') {
    return (
      <div className="w-full px-4 sm:px-6 py-5 space-y-5">
        <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
          <Receipt className="w-5 h-5 text-indigo-600" /> Employee Expenses
        </h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api.createExpense({ employee_id: 1, name: expName, total_amount: Number(expAmt), date: '2026-12-04' });
            setExpName('');
            notify('Expense submitted');
            refresh();
          }}
          className="o_form_sheet p-5 flex flex-wrap gap-3 items-end text-sm"
        >
          <div className="flex-1 min-w-[240px]">
            <label className="text-xs font-semibold block mb-1">Expense Description</label>
            <input required value={expName} onChange={(e) => setExpName(e.target.value)} placeholder="e.g. Client Travel Flight" className="w-full border border-gray-300 rounded px-3 py-2" />
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">Amount</label>
            <input type="number" value={expAmt} onChange={(e) => setExpAmt(e.target.value)} className="w-36 border border-gray-300 rounded px-3 py-2" />
          </div>
          <button type="submit" className="o_btn_primary px-5 py-2 flex items-center gap-1.5"><Plus className="w-4 h-4" /> Submit Expense</button>
        </form>
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 border-b text-gray-600 uppercase text-xs">
              <tr><th className="p-4">Employee</th><th className="p-4">Description</th><th className="p-4">Amount</th><th className="p-4">State</th><th className="p-4">Actions</th></tr>
            </thead>
            <tbody className="divide-y">
              {(data?.expenses || []).map((x) => (
                <tr key={x.id}>
                  <td className="p-4 font-bold">{x.employee_name}</td>
                  <td className="p-4">{x.name}</td>
                  <td className="p-4 font-bold">{x.currency} {x.total_amount.toLocaleString()}</td>
                  <td className="p-4 uppercase font-bold text-xs text-indigo-600">{x.state}</td>
                  <td className="p-4 flex gap-2">
                    {x.state === 'reported' && (
                      <>
                        <button onClick={async () => { await api.updateExpenseState(x.id, 'approved'); notify('Expense approved'); refresh(); }} className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded text-xs font-semibold">Approve</button>
                        <button onClick={async () => { await api.updateExpenseState(x.id, 'refused'); notify('Expense refused'); refresh(); }} className="px-3 py-1 bg-rose-600 text-white rounded text-xs font-semibold">Refuse</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (activeApp === 'timesheets_fleet') {
    return (
      <div className="w-full px-4 sm:px-6 py-5 grid lg:grid-cols-2 gap-6">
        <div className="o_form_sheet p-6 space-y-4">
          <h3 className="font-bold text-base text-gray-800 flex items-center gap-2"><Timer className="w-5 h-5 text-indigo-600" /> Timesheets</h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await api.createTimesheet(tsForm);
              setTsForm({ ...tsForm, task_name: '' });
              notify('Timesheet logged');
              refresh();
            }}
            className="grid sm:grid-cols-3 gap-2 text-xs pb-3 border-b"
          >
            <input required value={tsForm.task_name} onChange={(e) => setTsForm({ ...tsForm, task_name: e.target.value })} placeholder="Task worked on..." className="border border-gray-300 rounded px-2.5 py-2" />
            <input type="number" step="0.5" value={tsForm.unit_amount} onChange={(e) => setTsForm({ ...tsForm, unit_amount: Number(e.target.value) })} className="border border-gray-300 rounded px-2.5 py-2" />
            <button type="submit" className="o_btn_primary px-3 py-2">Log Hours</button>
          </form>
          <div className="space-y-2.5 text-sm">
            {(data?.timesheets || []).map((t) => (
              <div key={t.id} className="border border-gray-200 rounded-lg p-3.5 flex justify-between">
                <div>
                  <div className="font-bold">{t.project_name} — {t.task_name}</div>
                  <div className="text-xs text-gray-500">{t.employee_name} • {t.date}</div>
                </div>
                <span className="font-bold text-indigo-600">{t.unit_amount} hrs</span>
              </div>
            ))}
          </div>
        </div>
        <div className="o_form_sheet p-6">
          <h3 className="font-bold text-base text-gray-800 mb-4 flex items-center gap-2"><Car className="w-5 h-5 text-indigo-600" /> Fleet Vehicles</h3>
          <div className="space-y-3 text-sm">
            {(data?.fleet || []).map((f) => (
              <div key={f.id} className="border border-gray-200 rounded-lg p-4 flex justify-between items-center">
                <div>
                  <div className="font-bold">{f.model_name} ({f.license_plate})</div>
                  <div className="text-xs text-gray-500">Driver: {f.driver_name} • {f.country_code}</div>
                </div>
                <span className="font-mono font-semibold text-gray-700">{f.odometer.toLocaleString()} km</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (activeApp === 'separation') {
    return (
      <div className="w-full px-4 sm:px-6 py-5 space-y-5">
        <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
          <UserMinus className="w-5 h-5 text-indigo-600" /> Employee Separation &amp; EOSB Final Settlement
        </h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api.createSeparation({ employee_id: Number(sepEmpId), resignation_date: '2026-12-04', last_working_day: '2027-01-03', years_of_service: Number(sepYears), leave_encashment: 1500, loan_deduction: 0 });
            notify('Separation & statutory EOSB calculated');
            refresh();
          }}
          className="o_form_sheet p-5 flex flex-wrap gap-3 items-end text-sm"
        >
          <div>
            <label className="text-xs font-semibold block mb-1">Employee</label>
            <select value={sepEmpId} onChange={(e) => setSepEmpId(e.target.value)} className="border border-gray-300 rounded px-3 py-2">
              {(data?.employees || []).map((e) => <option key={e.id} value={e.id}>{e.name} ({e.country_code})</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">Years of Service</label>
            <input type="number" step="0.5" value={sepYears} onChange={(e) => setSepYears(e.target.value)} className="w-32 border border-gray-300 rounded px-3 py-2" />
          </div>
          <button type="submit" className="o_btn_primary px-5 py-2">Calculate EOSB &amp; Submit</button>
        </form>
        <div className="grid md:grid-cols-2 gap-5">
          {(data?.separations || []).map((s) => (
            <div key={s.id} className="o_form_sheet p-5 text-sm space-y-2">
              <div className="flex justify-between font-bold text-base">
                <span>{s.employee_name} ({s.country_code})</span>
                <span className="text-indigo-600 uppercase text-xs">{s.state}</span>
              </div>
              <div className="text-xs text-gray-500">Service: {s.years_of_service} yrs • LWD: {s.last_working_day}</div>
              <div className="flex justify-between pt-2 border-t"><span>Statutory EOSB / Gratuity:</span><span className="font-semibold">{s.currency} {s.eosb_amount.toLocaleString()}</span></div>
              <div className="flex justify-between font-bold text-emerald-700 text-base"><span>Final Settlement:</span><span>{s.currency} {s.final_settlement.toLocaleString()}</span></div>
              {s.state !== 'settled' && (
                <div className="pt-2 flex gap-2">
                  <button
                    onClick={async () => { await api.updateSeparationState(s.id, 'settled'); notify('Final settlement marked as Settled'); refresh(); }}
                    className="o_btn_primary px-3 py-1.5 text-xs"
                  >
                    Mark as Settled
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  const openNewCompany = () => {
    setCompanyForm({ ...EMPTY_COMPANY });
    setCompanyTab('general');
    setCompanyView('form');
  };

  const openEditCompany = (c) => {
    let parsedStat = {};
    try { parsedStat = JSON.parse(c.statutory_config_json || '{}'); } catch { parsedStat = {}; }
    const det = parsedStat.company_details || {};
    setCompanyForm({
      ...EMPTY_COMPANY,
      ...det,
      id: c.id,
      name: c.name || '',
      country_code: c.country_code || 'IN',
      currency: c.currency || 'INR',
      timezone: c.timezone || 'Asia/Kolkata',
      registration_no: c.registration_no || '',
      config_status: c.config_status || 'draft',
      statutory_rules: parsedStat,
    });
    setCompanyTab('general');
    setCompanyView('form');
  };

  const handleSaveCompany = async (e) => {
    if (e) e.preventDefault();
    if (!companyForm.name?.trim()) {
      notify('Please enter Company Name');
      return;
    }
    setSavingCompany(true);
    try {
      const details = {
        tagline: companyForm.tagline,
        street: companyForm.street,
        street2: companyForm.street2,
        city: companyForm.city,
        state: companyForm.state,
        zip: companyForm.zip,
        tax_id: companyForm.tax_id,
        phone: companyForm.phone,
        email: companyForm.email,
        website: companyForm.website,
        linkedin: companyForm.linkedin,
        twitter: companyForm.twitter,
        instagram: companyForm.instagram,
        facebook: companyForm.facebook,
        logo_data_url: companyForm.logo_data_url || '',
        signature_data_url: companyForm.signature_data_url || '',
      };
      if (!companyForm.id) {
        await api.createCompany({
          name: companyForm.name.trim(),
          country_code: companyForm.country_code,
          registration_no: companyForm.registration_no,
          currency: companyForm.currency,
          timezone: companyForm.timezone,
          details,
        });
        notify(`Company "${companyForm.name.trim()}" created`);
      } else {
        await api.updateCompany(companyForm.id, {
          name: companyForm.name.trim(),
          country_code: companyForm.country_code,
          registration_no: companyForm.registration_no,
          currency: companyForm.currency,
          timezone: companyForm.timezone,
          details,
        });
        notify(`Company "${companyForm.name.trim()}" updated`);
      }
      setCompanyView('list');
      refresh();
    } catch (err) {
      notify(`Save failed: ${err?.message || 'Error'}`);
    } finally {
      setSavingCompany(false);
    }
  };

  if (companyView === 'form') {
    return (
      <div className="w-full px-4 sm:px-6 py-5 space-y-4">
        {/* Odoo Form Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-base">
            <button type="button" onClick={() => setCompanyView('list')} className="text-indigo-600 hover:underline font-medium cursor-pointer">
              Companies
            </button>
            <span className="text-slate-400">/</span>
            <span className="font-semibold text-slate-800">{companyForm.id ? companyForm.name : 'New'}</span>
          </div>
          <div className="flex items-center gap-2">
            {companyForm.id && companyForm.config_status === 'draft' && (
              <button
                type="button"
                onClick={async () => {
                  await api.activateCompany(companyForm.id);
                  setCompanyForm({ ...companyForm, config_status: 'active' });
                  notify(`${companyForm.name} activated!`);
                  refresh();
                }}
                className="o_btn_secondary px-3.5 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Approve &amp; Activate
              </button>
            )}
            <button
              type="button"
              disabled={savingCompany}
              onClick={handleSaveCompany}
              className="o_btn_primary px-4 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {savingCompany ? 'Saving...' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => setCompanyView('list')}
              className="o_btn_secondary px-4 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Discard
            </button>
          </div>
        </div>

        {/* Standard Odoo Company Form Sheet */}
        <form onSubmit={handleSaveCompany} className="o_form_sheet p-6 lg:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="flex-1 min-w-[260px] space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Company Name</label>
              <input
                required
                value={companyForm.name}
                onChange={(e) => setCompanyForm({ ...companyForm, name: e.target.value })}
                placeholder="e.g. Muscat Energy Services LLC"
                className="w-full text-2xl font-bold text-slate-900 border-b border-slate-300 focus:outline-none focus:border-[#1B3A57] pb-1.5 bg-transparent"
              />
              <input
                value={companyForm.tagline}
                onChange={(e) => setCompanyForm({ ...companyForm, tagline: e.target.value })}
                placeholder="Company Tagline / Subtitle (optional)"
                className="w-full text-sm text-slate-600 border-b border-slate-200 focus:outline-none focus:border-[#1B3A57] pb-1 bg-transparent"
              />
            </div>

            <div className="flex flex-col items-end gap-1.5 shrink-0">
              <div
                onClick={() => companyLogoInputRef.current?.click()}
                title="Upload or change company logo"
                className="w-28 h-24 border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 rounded-lg flex flex-col items-center justify-center text-slate-500 cursor-pointer overflow-hidden p-1.5"
              >
                {companyForm.logo_data_url ? (
                  <img src={companyForm.logo_data_url} alt={companyForm.name || 'Company Logo'} className="max-h-20 max-w-full object-contain" />
                ) : (
                  <>
                    <Building2 className="w-7 h-7 text-[#2C5A82]" />
                    <span className="text-[10px] font-bold uppercase mt-1">{companyForm.country_code}</span>
                  </>
                )}
              </div>
              <input
                ref={companyLogoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  try {
                    const dataUrl = await normalizeBrandingImageFile(file, {
                      maxWidth: 1000,
                      maxHeight: 420,
                      trimWhitespace: true,
                      format: 'png',
                    });
                    setCompanyForm((prev) => ({ ...prev, logo_data_url: dataUrl }));
                    notify('High-resolution company logo loaded — click Save to persist');
                  } catch (err) {
                    notify(err?.message || 'Invalid logo file');
                  }
                }}
                className="hidden"
              />
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => companyLogoInputRef.current?.click()}
                  className="text-indigo-600 hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3 h-3" /> {companyForm.logo_data_url ? 'Edit Logo' : 'Upload Logo'}
                </button>
                {companyForm.logo_data_url && (
                  <button
                    type="button"
                    onClick={() => setCompanyForm((prev) => ({ ...prev, logo_data_url: '' }))}
                    className="text-slate-500 hover:text-red-600 flex items-center gap-0.5 cursor-pointer"
                    title="Clear logo"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Odoo Notebook Tabs */}
          <div className="border-b border-slate-200 flex gap-6 text-sm">
            {[
              { id: 'general', label: 'General Information' },
              { id: 'statutory', label: 'Branches & Statutory' },
              { id: 'social', label: 'Social Media' },
            ].map((tb) => (
              <button
                key={tb.id}
                type="button"
                onClick={() => setCompanyTab(tb.id)}
                className={`pb-2.5 border-b-2 transition cursor-pointer ${
                  companyTab === tb.id ? 'border-indigo-600 text-slate-900 font-semibold' : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {tb.label}
              </button>
            ))}
          </div>

          {companyTab === 'general' && (
            <div className="grid md:grid-cols-2 gap-x-12 gap-y-4 text-sm">
              {/* Left Column: Address & Registration */}
              <div className="space-y-3.5">
                <div className="grid grid-cols-3 items-start gap-2">
                  <span className="font-bold text-slate-800 pt-1">Address</span>
                  <div className="col-span-2 border-l border-slate-200 pl-3 space-y-2">
                    <input value={companyForm.street} onChange={(e) => setCompanyForm({ ...companyForm, street: e.target.value })} placeholder="Street..." className="w-full border border-slate-300 rounded-xs px-2.5 py-1.5 text-sm" />
                    <input value={companyForm.street2} onChange={(e) => setCompanyForm({ ...companyForm, street2: e.target.value })} placeholder="Street 2..." className="w-full border border-slate-300 rounded-xs px-2.5 py-1.5 text-sm" />
                    <div className="grid grid-cols-3 gap-2">
                      <input value={companyForm.city} onChange={(e) => setCompanyForm({ ...companyForm, city: e.target.value })} placeholder="City" className="border border-slate-300 rounded-xs px-2.5 py-1.5 text-sm" />
                      <input value={companyForm.state} onChange={(e) => setCompanyForm({ ...companyForm, state: e.target.value })} placeholder="State" className="border border-slate-300 rounded-xs px-2.5 py-1.5 text-sm" />
                      <input value={companyForm.zip} onChange={(e) => setCompanyForm({ ...companyForm, zip: e.target.value })} placeholder="ZIP" className="border border-slate-300 rounded-xs px-2.5 py-1.5 text-sm" />
                    </div>
                    <select
                      value={companyForm.country_code}
                      onChange={(e) => {
                        const code = e.target.value;
                        const def = COUNTRY_DEFAULTS[code] || COUNTRY_DEFAULTS.IN;
                        setCompanyForm({ ...companyForm, country_code: code, currency: def.currency, timezone: def.timezone });
                      }}
                      className="w-full border border-slate-300 rounded-xs px-2.5 py-1.5 text-sm"
                    >
                      <option value="IN">India (IN)</option>
                      <option value="OM">Oman (OM)</option>
                      <option value="SA">Saudi Arabia (SA)</option>
                      <option value="AE">United Arab Emirates (AE)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 items-center gap-2">
                  <span className="font-bold text-slate-800">Tax ID</span>
                  <div className="col-span-2 border-l border-slate-200 pl-3">
                    <input value={companyForm.tax_id} onChange={(e) => setCompanyForm({ ...companyForm, tax_id: e.target.value })} placeholder="GSTIN / VAT / TRN" className="w-full border border-slate-300 rounded-xs px-2.5 py-1.5 text-sm" />
                  </div>
                </div>

                <div className="grid grid-cols-3 items-center gap-2">
                  <span className="font-bold text-slate-800">Company ID</span>
                  <div className="col-span-2 border-l border-slate-200 pl-3">
                    <input value={companyForm.registration_no} onChange={(e) => setCompanyForm({ ...companyForm, registration_no: e.target.value })} placeholder="Company Registry / CR No" className="w-full border border-slate-300 rounded-xs px-2.5 py-1.5 text-sm" />
                  </div>
                </div>

                <div className="grid grid-cols-3 items-center gap-2">
                  <span className="font-bold text-slate-800">Currency</span>
                  <div className="col-span-2 border-l border-slate-200 pl-3">
                    <select value={companyForm.currency} onChange={(e) => setCompanyForm({ ...companyForm, currency: e.target.value })} className="w-full border border-slate-300 rounded-xs px-2.5 py-1.5 text-sm">
                      <option value="INR">INR</option>
                      <option value="OMR">OMR</option>
                      <option value="SAR">SAR</option>
                      <option value="AED">AED</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Right Column: Contact & System */}
              <div className="space-y-3.5">
                <div className="grid grid-cols-3 items-center gap-2">
                  <span className="font-bold text-slate-800">Phone</span>
                  <div className="col-span-2 border-l border-slate-200 pl-3">
                    <input value={companyForm.phone} onChange={(e) => setCompanyForm({ ...companyForm, phone: e.target.value })} placeholder="+971 4 000 0000" className="w-full border border-slate-300 rounded-xs px-2.5 py-1.5 text-sm" />
                  </div>
                </div>

                <div className="grid grid-cols-3 items-center gap-2">
                  <span className="font-bold text-slate-800">Email</span>
                  <div className="col-span-2 border-l border-slate-200 pl-3">
                    <input type="email" value={companyForm.email} onChange={(e) => setCompanyForm({ ...companyForm, email: e.target.value })} placeholder="info@company.com" className="w-full border border-slate-300 rounded-xs px-2.5 py-1.5 text-sm" />
                  </div>
                </div>

                <div className="grid grid-cols-3 items-center gap-2">
                  <span className="font-bold text-slate-800">Website</span>
                  <div className="col-span-2 border-l border-slate-200 pl-3">
                    <input value={companyForm.website} onChange={(e) => setCompanyForm({ ...companyForm, website: e.target.value })} placeholder="https://company.com" className="w-full border border-slate-300 rounded-xs px-2.5 py-1.5 text-sm" />
                  </div>
                </div>

                <div className="grid grid-cols-3 items-center gap-2">
                  <span className="font-bold text-slate-800">Timezone</span>
                  <div className="col-span-2 border-l border-slate-200 pl-3">
                    <select value={companyForm.timezone} onChange={(e) => setCompanyForm({ ...companyForm, timezone: e.target.value })} className="w-full border border-slate-300 rounded-xs px-2.5 py-1.5 text-sm bg-white">
                      {[...new Set([companyForm.timezone, ...TIMEZONES].filter(Boolean))].map((z) => (
                        <option key={z} value={z}>{z}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 items-center gap-2">
                  <span className="font-bold text-slate-800">Status</span>
                  <div className="col-span-2 border-l border-slate-200 pl-3">
                    <span className={`px-2.5 py-0.5 rounded-full font-semibold uppercase text-xs ${
                      companyForm.config_status === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }`}>
                      {companyForm.config_status}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {companyTab === 'statutory' && (
            <div className="text-sm space-y-3">
              <p className="text-xs text-slate-500">
                Country statutory payroll rules are automatically generated for <strong>{companyForm.country_code}</strong> ({companyForm.currency}).
              </p>
              <div className="bg-slate-50 border border-slate-200 p-4 font-mono text-xs overflow-x-auto">
                {JSON.stringify(companyForm.statutory_rules || { jurisdiction: companyForm.country_code, currency: companyForm.currency, timezone: companyForm.timezone }, null, 2)}
              </div>
            </div>
          )}

          {companyTab === 'social' && (
            <div className="grid md:grid-cols-2 gap-6 text-sm">
              {[
                { key: 'linkedin', label: 'LinkedIn Account', ph: 'https://linkedin.com/company/...' },
                { key: 'twitter', label: 'X / Twitter Account', ph: 'https://x.com/...' },
                { key: 'instagram', label: 'Instagram Account', ph: 'https://instagram.com/...' },
                { key: 'facebook', label: 'Facebook Account', ph: 'https://facebook.com/...' },
              ].map((s) => (
                <div key={s.key} className="grid grid-cols-3 items-center gap-2">
                  <span className="font-bold text-slate-800">{s.label}</span>
                  <div className="col-span-2 border-l border-slate-200 pl-3">
                    <input value={companyForm[s.key] || ''} onChange={(e) => setCompanyForm({ ...companyForm, [s.key]: e.target.value })} placeholder={s.ph} className="w-full border border-slate-300 rounded-xs px-2.5 py-1.5 text-sm" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </form>
      </div>
    );
  }

  return (
    <div className="w-full px-4 sm:px-6 py-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
          <Building2 className="w-5 h-5 text-indigo-600" /> Companies
        </h2>
        <button
          type="button"
          onClick={openNewCompany}
          className="o_btn_primary px-4 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Create Company
        </button>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {(data?.companies || []).map((c) => {
          let compLogo = '';
          try { compLogo = JSON.parse(c.statutory_config_json || '{}')?.company_details?.logo_data_url || ''; } catch { compLogo = ''; }
          return (
          <div
            key={c.id}
            onClick={() => openEditCompany(c)}
            className="o_form_sheet p-5 text-sm space-y-2.5 cursor-pointer hover:border-[#4D87C6] transition"
          >
            <div className="flex justify-between items-center gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {compLogo && (
                  <img src={compLogo} alt={c.name} className="w-7 h-7 rounded object-contain border border-slate-200 bg-white shrink-0" />
                )}
                <span className="font-bold text-base text-gray-900 truncate">{c.name}</span>
              </div>
              <span className={`px-2.5 py-0.5 rounded-full font-semibold uppercase text-xs shrink-0 ${
                c.config_status === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}>{c.config_status}</span>
            </div>
            <div className="text-gray-600">{c.country_name} ({c.country_code}) • {c.currency} • {c.timezone}</div>
            <div className="text-xs text-slate-500 font-mono">{c.registration_no}</div>
            {c.config_status === 'draft' && (
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  await api.activateCompany(c.id);
                  notify(`${c.name} activated!`);
                  refresh();
                }}
                className="o_btn_primary px-3.5 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" /> Approve &amp; Activate
              </button>
            )}
          </div>
          );
        })}
      </div>
    </div>
  );
}
