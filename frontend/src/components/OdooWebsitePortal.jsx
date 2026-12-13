import Brand from './Brand';
import React, { useState } from 'react';
import {
  Users, Clock, CalendarDays, Wallet, Smartphone, ShieldCheck,
  Briefcase, MapPin, ArrowRight, ArrowLeft, CheckCircle2, Globe, X,
  Plus, Minus, Receipt, Timer, Building2, MessageSquare
} from 'lucide-react';
import { api } from '../api';

const PERSONAS = [
  { label: 'employee01 (Employee)', email: 'employee01@nexushrms.com' },
  { label: 'manager01 (Manager)', email: 'manager01@nexushrms.com' },
  { label: 'hradmin01 (HR Admin)', email: 'hradmin01@nexushrms.com' },
  { label: 'admin01 (System Admin)', email: 'admin01@nexushrms.com' },
  { label: 'Group HR Director (All)', email: 'admin@nexushrms.com' },
  { label: 'India HR Manager (IN)', email: 'india@nexushrms.com' },
];

const ORG_MODULES = [
  {
    id: 'people',
    icon: Users,
    title: 'People & Org',
    sub: '360° profiles, skills & visas',
    detail: 'Maintain unified employee directories across India, Oman, Saudi Arabia, and the UAE with contracts, visa/iqama tracking, and reporting hierarchies.',
  },
  {
    id: 'attendance',
    icon: Clock,
    title: 'Attendance & Biometrics',
    sub: 'ZKTeco, Suprema, Hikvision',
    detail: 'Sync biometric terminals and mobile GPS check-ins in real time with automated shift schedules, break tracking, and overtime rules.',
  },
  {
    id: 'timeoff',
    icon: CalendarDays,
    title: 'Time Off & Holidays',
    sub: 'Multi-level approvals & accrual',
    detail: 'Country-specific leave policies, optional public holidays, half-day requests, and two-stage manager validation with full audit chatter.',
  },
  {
    id: 'payroll',
    icon: Wallet,
    title: 'Payroll & Statutory',
    sub: 'EPF, SPF, GOSI, GPSSA & WPS',
    detail: 'Run compliant monthly payroll across 4 currencies with automated statutory deductions, tax/TDS, EOSB gratuity, and bank-ready WPS SIF/CSV exports.',
  },
  {
    id: 'recruitment',
    icon: Briefcase,
    title: 'Recruitment Pipeline',
    sub: 'Kanban stages & career portal',
    detail: 'Publish open roles on your public careers portal and drag-and-drop candidates seamlessly from initial application to signed contract.',
  },
  {
    id: 'expenses',
    icon: Receipt,
    title: 'Expenses & Claims',
    sub: 'Multi-currency reimbursements',
    detail: 'Capture employee expense claims, attach receipts, enforce approval workflows, and sync approved reimbursements directly into payroll.',
  },
  {
    id: 'timesheets',
    icon: Timer,
    title: 'Timesheets & Fleet',
    sub: 'Project hours & company vehicles',
    detail: 'Track billable project hours, manage fleet assignments, and connect operational time entries to monthly payroll runs.',
  },
  {
    id: 'next',
    icon: Building2,
    title: 'Next entity',
    sub: 'Growth, without re-platforming',
    detail: 'Onboard new subsidiaries, legal entities, and country payroll rules onto the same unified Aixobee backbone in minutes.',
    dashed: true,
  },
];

const WORKFLOWS = [
  {
    id: 'uae-wps',
    title: 'UAE GPSSA & WPS SIF',
    desc: 'Automated UAE payroll calculation with GPSSA pension for nationals, gratuity/DEWS for expats, and Central Bank WPS SIF export.',
    steps: [
      { title: 'Work entries synced', sub: 'Attendance & overtime locked' },
      { title: 'GPSSA / EOSB calculated', sub: 'National & expat rules applied' },
      { title: 'Payslips validated', sub: 'AED net pay approved & locked' },
      { title: 'WPS SIF exported', sub: 'Bank-ready file & audit trail' },
    ],
  },
  {
    id: 'ksa-gosi',
    title: 'Saudi GOSI & Qiwa',
    desc: 'End-to-end KSA statutory compliance covering GOSI 9% + SANED 0.75% + occupational hazard, Iqama expiry alerts, and Saudisation.',
    steps: [
      { title: 'Contract & Iqama verified', sub: 'Qiwa & residency status active' },
      { title: 'GOSI & SANED computed', sub: 'Saudi vs expat rates split' },
      { title: 'Mudad payroll checked', sub: 'SAR allowances & deductions' },
      { title: 'WPS file generated', sub: 'Every submission on record' },
    ],
  },
  {
    id: 'in-epf',
    title: 'India EPF, ESI & TDS',
    desc: 'Full Indian statutory engine handling EPF 12%, ESI 0.75%/3.25%, Professional Tax, LWF, and Income Tax TDS.',
    steps: [
      { title: 'Attendance & leave closed', sub: 'Half-days & LOP reconciled' },
      { title: 'EPF, ESI & TDS applied', sub: 'Statutory ceilings enforced' },
      { title: 'Payslip & Form 16 data', sub: 'INR breakdown generated' },
      { title: 'Bank payout locked', sub: 'Locked register & audit log' },
    ],
  },
  {
    id: 'om-spf',
    title: 'Oman SPF & Gratuity',
    desc: 'Built for Oman Social Protection Fund (SPF) contributions, Omani vs expat savings schemes, and end-of-service benefits.',
    steps: [
      { title: 'Employee class checked', sub: 'Omani national or expat' },
      { title: 'SPF contribution run', sub: 'Employee & employer shares' },
      { title: 'OMR register reviewed', sub: 'Net salary & EOSB accrued' },
      { title: 'WPS bank CSV exported', sub: 'Ready for local clearing' },
    ],
  },
  {
    id: 'leave-flow',
    title: 'Multi-Level Leave Flow',
    desc: 'Structured leave requests with automatic balance checks, 1st-level manager approval, HR validation, and full chatter history.',
    steps: [
      { title: 'Request submitted', sub: 'Web or Flutter Mobile ESS' },
      { title: '1st Manager approval', sub: 'Team coverage verified' },
      { title: 'HR final validation', sub: 'Deducted from allocation' },
      { title: 'Payroll entry synced', sub: 'Reflected in monthly run' },
    ],
  },
];

export default function OdooWebsitePortal({ jobs = [], onLoginSuccess }) {
  const [showLogin, setShowLogin] = useState(false);
  const [email, setEmail] = useState('admin@nexushrms.com');
  const [password, setPassword] = useState('hrms2026');
  const [applyJob, setApplyJob] = useState(null);
  const [applicantName, setApplicantName] = useState('');
  const [applicantEmail, setApplicantEmail] = useState('');
  const [appliedMsg, setAppliedMsg] = useState('');
  const [activeOrg, setActiveOrg] = useState(ORG_MODULES[0]);
  const [activeFlowIdx, setActiveFlowIdx] = useState(0);

  const handleLogin = async (targetEmail) => {
    const res = await api.login(targetEmail || email, password);
    onLoginSuccess(res.user);
  };

  const handleApply = async (e) => {
    e.preventDefault();
    if (!applyJob || !applicantName.trim()) return;
    await api.createApplicant({
      partner_name: applicantName,
      email_from: applicantEmail,
      job_name: applyJob.name,
      company_id: applyJob.company_id || 1,
      source: 'Website Careers',
    });
    setAppliedMsg(`Application submitted for ${applyJob.name}!`);
    setApplicantName('');
    setApplicantEmail('');
    setTimeout(() => {
      setApplyJob(null);
      setAppliedMsg('');
    }, 1800);
  };

  const activeFlow = WORKFLOWS[activeFlowIdx];
  const progressPct = ((activeFlowIdx + 1) / WORKFLOWS.length) * 100;

  return (
    <div className="min-h-screen bg-[#12283D] text-white font-sans selection:bg-[#FFCA01] selection:text-[#12283D]">
      {/* Sticky Architectural Header (#12283D) */}
      <header className="sticky top-0 z-30 bg-[#12283D]/95 backdrop-blur border-b border-white/[0.07]">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 h-20 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <div className="flex flex-col leading-none">
              <div className="flex items-center gap-1.5 font-extrabold text-xl tracking-tight text-white">
                <Brand dark />
              </div>
              <span className="text-[9px] tracking-[0.22em] text-[#93AECB] uppercase mt-1">
                PEOPLE • PAYROLL • COMPLIANCE
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-8 text-[15px] font-medium text-[#BFCDDC]">
            {[
              { href: '#platform', label: 'Platform' },
              { href: '#workflows', label: 'Workflows' },
              { href: '#compliance', label: 'Compliance' },
              { href: '#careers', label: 'Careers' },
            ].map((nav) => (
              <a
                key={nav.href}
                href={nav.href}
                className="relative py-1 hover:text-white transition after:content-[''] after:absolute after:left-0 after:bottom-0 after:w-0 after:h-[2px] after:bg-[#FFCA01] hover:after:w-full after:transition-all"
              >
                {nav.label}
              </a>
            ))}
          </nav>

          <button
            onClick={() => setShowLogin(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[4px] border border-white/25 bg-transparent hover:bg-white/10 text-white text-sm font-bold transition cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 text-[#FFCA01]" />
            Sign In
          </button>
        </div>
      </header>

      {/* Section 1: Hero (#12283D + Blueprint Grid Overlay) */}
      <section className="relative overflow-hidden bg-[#12283D] border-b border-[#2F4B69]/50">
        <div className="absolute inset-0 hc-grid-dark pointer-events-none opacity-80" />
        <div
          className="absolute -top-24 left-1/4 w-[520px] h-[520px] rounded-full pointer-events-none blur-3xl opacity-35"
          style={{ background: 'radial-gradient(circle, #4D87C6 0%, transparent 70%)' }}
        />

        <div className="relative max-w-[1320px] mx-auto px-5 sm:px-8 py-16 lg:py-24 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2.5">
              <span className="px-3 py-1 bg-[#FFCA01] text-[#12283D] text-xs font-extrabold uppercase tracking-wider rounded-[3px]">
                4-Country Suite
              </span>
              <span className="text-xs font-semibold text-[#93AECB] tracking-wide flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[#8FB3DC]" /> India • Oman • Saudi Arabia • UAE
              </span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[56px] font-extrabold text-white tracking-[-0.03em] leading-[1.05]">
              Unified Multi-Country HR &amp; Payroll.{' '}
              <span className="text-[#FFCA01]">Built for control.</span>
            </h1>

            <p className="text-lg sm:text-[19px] text-[#BFCDDC] leading-[1.58] max-w-xl">
              Manage your entire workforce across borders—from employee onboarding, biometric attendance, and multi-level leave approvals to automated statutory payroll and Flutter Mobile ESS.
            </p>

            <div className="flex flex-wrap gap-3.5 pt-2">
              <button
                onClick={() => handleLogin('admin@nexushrms.com')}
                className="inline-flex items-center justify-center gap-2.5 min-h-[56px] px-7 bg-white hover:bg-[#E3ECF5] text-[#1B3A57] font-bold text-[16px] rounded-[4px] shadow-[0_10px_30px_-14px_rgba(0,0,0,0.6)] transition cursor-pointer"
              >
                Open HR Dashboard <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => handleLogin('ess@nexushrms.com')}
                className="inline-flex items-center justify-center gap-2.5 min-h-[56px] px-7 bg-transparent hover:bg-white/[0.06] border border-white/35 text-white font-bold text-[16px] rounded-[4px] transition cursor-pointer"
              >
                Employee Self-Service
              </button>
            </div>
          </div>

          {/* Right Hero Architectural Proof Panel */}
          <div className="lg:col-span-6">
            <div className="relative bg-[#1B3A57] border border-[#2F4B69] p-7 sm:p-9 overflow-hidden shadow-2xl">
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(160deg, rgba(18,40,61,0.92) 20%, rgba(18,40,61,0.68) 65%, rgba(44,90,130,0.45) 100%)',
                }}
              />
              <div className="absolute inset-0 hc-grid-dark opacity-45 pointer-events-none" />

              <div className="relative z-10 grid grid-cols-2 gap-x-8 gap-y-9">
                {[
                  { val: '360°', title: 'Employee Profiles', sub: 'Skills, contracts & visa alerts' },
                  { val: '4', title: 'Biometric Protocols', sub: 'ZKTeco, Suprema, Hikvision' },
                  { val: '4+', title: 'Country Payrolls', sub: 'IN • OM • SA • AE statutory' },
                  { val: 'v1', title: 'Flutter Mobile ESS', sub: 'REST API connected live' },
                ].map((stat) => (
                  <div key={stat.title} className="pt-4 border-t border-white/20 relative">
                    <span className="block w-8 h-[3px] bg-[#FFCA01] absolute top-0 left-0" />
                    <div className="text-4xl sm:text-5xl font-extrabold text-white tracking-[-0.04em] tabular-nums leading-none">
                      {stat.val}
                    </div>
                    <div className="text-[15px] font-bold text-white mt-3">{stat.title}</div>
                    <div className="text-xs sm:text-sm text-[#C9D6E3] mt-1 leading-snug">{stat.sub}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Interactive Platform Org Chart (#F5F8FB + Light Blueprint Grid) */}
      <section id="platform" className="relative bg-[#F5F8FB] text-[#13263A] py-20 lg:py-24 overflow-hidden">
        <div className="absolute inset-0 hc-grid-light pointer-events-none" />
        <div className="relative max-w-[1320px] mx-auto px-5 sm:px-8 space-y-10">
          <div className="grid lg:grid-cols-12 gap-6 items-end">
            <div className="lg:col-span-7">
              <h2 className="text-3xl sm:text-4xl lg:text-[48px] font-extrabold text-[#13263A] tracking-[-0.03em] leading-[1.06]">
                One platform. Every HR function.
              </h2>
            </div>
            <div className="lg:col-span-5">
              <p className="text-base sm:text-[18px] text-[#3B4D5F] leading-relaxed">
                Select any module below to inspect how Aixobee connects workforce operations from hiring to statutory payout.
              </p>
            </div>
          </div>

          {/* Centered Parent Node */}
          <div className="flex flex-col items-center">
            <div className="bg-[#12283D] text-white px-8 py-5 min-w-[280px] sm:min-w-[360px] text-center border border-[#2F4B69] relative shadow-md">
              <span className="inline-block w-2 h-2 rounded-full bg-[#FFCA01] mr-2 align-middle" />
              <span className="font-bold text-lg tracking-tight">Your workforce</span>
              <div className="text-xs text-[#93AECB] mt-1">Every department. Every country.</div>
            </div>
            <div className="w-[1px] h-7 bg-[#8FB3DC]" />
            <div className="w-3/4 h-[1px] bg-[#8FB3DC] hidden lg:block" />
          </div>

          {/* 4x2 Interactive Org Cards */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {ORG_MODULES.map((mod) => {
              const isActive = activeOrg.id === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => setActiveOrg(mod)}
                  className={`text-left p-6 transition relative cursor-pointer flex flex-col justify-between min-h-[148px] ${
                    isActive
                      ? 'bg-[#12283D] text-white border border-[#12283D] border-t-4 border-t-[#FFCA01] shadow-md'
                      : mod.dashed
                      ? 'bg-white text-[#13263A] border border-dashed border-[#8FB3DC] hover:border-[#4D87C6]'
                      : 'bg-white text-[#13263A] border border-[#D3DDE8] hover:border-[#4D87C6]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <mod.icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-[#FFCA01]' : 'text-[#2C5A82]'}`} />
                    {isActive ? (
                      <Minus className="w-4 h-4 text-[#FFCA01] shrink-0" />
                    ) : (
                      <Plus className="w-4 h-4 text-[#8FB3DC] shrink-0" />
                    )}
                  </div>
                  <div className="mt-4">
                    <div className={`font-bold text-lg leading-snug ${isActive ? 'text-white' : 'text-[#13263A]'}`}>
                      {mod.title}
                    </div>
                    <div className={`text-xs sm:text-sm mt-1 ${isActive ? 'text-[#BFCDDC]' : 'text-[#56697C]'}`}>
                      {mod.sub}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Detail Panel (4px left #FFCA01 bar) */}
          <div className="bg-white border border-[#D3DDE8] border-l-4 border-l-[#FFCA01] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-3xl">
              <div className="text-xs font-bold uppercase tracking-wider text-[#2C5A82]">{activeOrg.title}</div>
              <p className="text-lg font-medium text-[#13263A] leading-relaxed">{activeOrg.detail}</p>
            </div>
            <button
              onClick={() => handleLogin('admin@nexushrms.com')}
              className="inline-flex items-center gap-2 text-sm font-bold text-[#1B3A57] hover:text-[#2C5A82] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open module in workspace <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Section 3: Connected Workflows Carousel (#12283D -> #0C1E30 Stage) */}
      <section id="workflows" className="bg-[#12283D] text-white py-20 lg:py-24 border-t border-[#2F4B69]/50">
        <div className="max-w-[1440px] mx-auto px-5 sm:px-8 space-y-12">
          <div className="grid lg:grid-cols-12 gap-6 items-end">
            <div className="lg:col-span-7">
              <h2 className="text-3xl sm:text-4xl lg:text-[48px] font-extrabold text-white tracking-[-0.03em] leading-[1.06]">
                When HR processes connect, compliance scales.
              </h2>
            </div>
            <div className="lg:col-span-5">
              <p className="text-base sm:text-[18px] text-[#BFCDDC] leading-relaxed">
                Statutory rules, attendance sync, and approval controls running end-to-end inside Aixobee.
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-8 items-stretch">
            {/* Left Vertical Workflow Tabs */}
            <div className="lg:col-span-3 flex flex-col border-l border-[#2F4B69]">
              {WORKFLOWS.map((wf, idx) => {
                const active = idx === activeFlowIdx;
                return (
                  <button
                    key={wf.id}
                    type="button"
                    onClick={() => setActiveFlowIdx(idx)}
                    className={`text-left px-5 py-3.5 text-sm sm:text-[15px] transition cursor-pointer -ml-[1px] ${
                      active
                        ? 'border-l-2 border-[#FFCA01] text-white font-bold bg-white/[0.03]'
                        : 'text-[#93AECB] hover:text-white'
                    }`}
                  >
                    {wf.title}
                  </button>
                );
              })}
            </div>

            {/* Right #0C1E30 Flow Stage */}
            <div className="lg:col-span-9 bg-[#0C1E30] border border-[#2F4B69] p-7 sm:p-10 flex flex-col justify-between relative overflow-hidden">
              <div className="space-y-8">
                <div>
                  <h3 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                    {activeFlow.title}
                  </h3>
                  <p className="text-sm sm:text-base text-[#BFCDDC] mt-2 max-w-2xl leading-relaxed">
                    {activeFlow.desc}
                  </p>
                </div>

                {/* 4 Numbered Step Nodes on Dashed Line */}
                <div className="relative pt-2">
                  <div className="hidden md:block absolute top-7 left-6 right-6 border-t border-dashed border-[#8FB3DC]/50" />
                  <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-6 relative z-10">
                    {activeFlow.steps.map((st, i) => (
                      <div key={st.title} className="space-y-3">
                        <div className="w-11 h-11 rounded-full bg-[#2C5A82] border border-[#8FB3DC] text-white font-bold text-sm flex items-center justify-center tabular-nums">
                          {i + 1}
                        </div>
                        <div>
                          <div className="font-bold text-white text-sm sm:text-base">{st.title}</div>
                          <div className="text-xs sm:text-sm text-[#93AECB] mt-1 leading-snug">{st.sub}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Prev / Next Controls + Yellow Progress Bar */}
              <div className="flex items-center justify-end gap-2.5 mt-10">
                <button
                  type="button"
                  onClick={() => setActiveFlowIdx((i) => (i - 1 + WORKFLOWS.length) % WORKFLOWS.length)}
                  className="w-10 h-10 rounded-full border border-[#2F4B69] hover:border-[#8FB3DC] flex items-center justify-center text-[#BFCDDC] hover:text-white transition cursor-pointer"
                  aria-label="Previous workflow"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFlowIdx((i) => (i + 1) % WORKFLOWS.length)}
                  className="w-10 h-10 rounded-full border border-[#2F4B69] hover:border-[#8FB3DC] flex items-center justify-center text-[#BFCDDC] hover:text-white transition cursor-pointer"
                  aria-label="Next workflow"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="absolute bottom-0 left-0 right-0 h-1 bg-[#1B3A57]">
                <div
                  className="h-full bg-[#FFCA01] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: 4-Country Statutory Compliance (#F5F8FB) */}
      <section id="compliance" className="bg-[#F5F8FB] text-[#13263A] py-20 lg:py-24">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 space-y-10">
          <div className="grid lg:grid-cols-12 gap-6 items-end">
            <div className="lg:col-span-7">
              <h2 className="text-3xl sm:text-4xl lg:text-[48px] font-extrabold text-[#13263A] tracking-[-0.03em] leading-[1.06]">
                Built-in 4-country statutory compliance.
              </h2>
            </div>
            <div className="lg:col-span-5">
              <p className="text-base sm:text-[18px] text-[#3B4D5F] leading-relaxed">
                Local labor laws, pension funds, and WPS formats pre-configured for India and GCC operations.
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { code: 'IN', name: 'India (INR)', accent: 'border-t-[#FFCA01]', items: ['EPF 12% + ESI 0.75%/3.25%', 'Income Tax (TDS) & PT / LWF', 'Gratuity & Optional Holidays'] },
              { code: 'OM', name: 'Oman (OMR)', accent: 'border-t-[#4D87C6]', items: ['Social Protection Fund (SPF)', 'Omani vs Expat Savings', 'WPS Bank File & EOSB'] },
              { code: 'SA', name: 'Saudi Arabia (SAR)', accent: 'border-t-[#2C5A82]', items: ['GOSI 9% + SANED 0.75% + 2%', 'Iqama Expiry & Saudisation', 'WPS, Qiwa & Mudad Ready'] },
              { code: 'AE', name: 'UAE (AED)', accent: 'border-t-[#12283D]', items: ['GPSSA National Pension', 'Expat Gratuity / DEWS', 'WPS SIF & Emiratisation'] },
            ].map((c) => (
              <div key={c.code} className={`bg-white border border-[#D3DDE8] border-t-4 ${c.accent} p-6 flex flex-col justify-between`}>
                <div>
                  <div className="flex items-center justify-between mb-5">
                    <span className="font-bold text-lg text-[#13263A]">{c.name}</span>
                    <span className="text-xs font-extrabold px-2.5 py-1 bg-[#E3ECF5] text-[#1B3A57] tracking-wider">
                      {c.code}
                    </span>
                  </div>
                  <ul className="space-y-2.5 text-sm text-[#3B4D5F]">
                    {c.items.map((it) => (
                      <li key={it} className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-[#25A244] shrink-0 mt-0.5" />
                        <span>{it}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 5: Careers / Open Positions (#1B3A57 upper band + #FFFFFF cards) */}
      <section id="careers" className="bg-white text-[#13263A] py-20 lg:py-24 border-t border-[#D3DDE8]">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 space-y-10">
          <div className="grid lg:grid-cols-12 gap-6 items-end">
            <div className="lg:col-span-7">
              <h2 className="text-3xl sm:text-4xl lg:text-[46px] font-extrabold text-[#13263A] tracking-[-0.03em] leading-[1.06]">
                Open positions.
              </h2>
            </div>
            <div className="lg:col-span-5">
              <p className="text-base sm:text-[18px] text-[#3B4D5F]">
                Apply directly online — candidates enter the Aixobee Recruitment Pipeline immediately.
              </p>
            </div>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="bg-[#F5F8FB] border border-[#D3DDE8] p-6 flex flex-col justify-between hover:border-[#4D87C6] transition"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-[#2C5A82] font-bold uppercase tracking-wider mb-3">
                    <span className="flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5" /> {job.no_of_recruitment} Open
                    </span>
                    <span className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" /> {job.location}
                    </span>
                  </div>
                  <h3 className="font-bold text-[#13263A] text-xl">{job.name}</h3>
                  <p className="text-sm text-[#3B4D5F] mt-2 leading-relaxed">{job.description}</p>
                </div>
                <button
                  onClick={() => setApplyJob(job)}
                  className="mt-6 w-full py-3 px-4 bg-[#12283D] hover:bg-[#1B3A57] text-white text-sm font-bold rounded-[4px] transition cursor-pointer flex items-center justify-center gap-2"
                >
                  Apply Now <ArrowRight className="w-4 h-4 text-[#FFCA01]" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 6: Closing CTA (#12283D) */}
      <section className="bg-[#12283D] text-white py-20 lg:py-24 border-t border-[#2F4B69]/50">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            {/* 4-color Brand Bar */}
            <div className="grid grid-cols-4 w-48 h-1.5">
              <span className="bg-[#FFCA01]" />
              <span className="bg-[#64BE69]" />
              <span className="bg-[#4D87C6]" />
              <span className="bg-[#EF4945]" />
            </div>

            <h2 className="text-4xl sm:text-5xl lg:text-[64px] font-extrabold text-white tracking-[-0.035em] leading-[1.02]">
              Let&apos;s streamline your workforce.
            </h2>

            <p className="text-lg text-[#BFCDDC] max-w-xl leading-relaxed">
              Launch multi-country HR, attendance, and statutory payroll in one unified system.
            </p>

            <div className="flex flex-wrap gap-3.5 pt-1">
              <button
                onClick={() => handleLogin('admin@nexushrms.com')}
                className="inline-flex items-center justify-center gap-2 min-h-[56px] px-7 bg-white hover:bg-[#E3ECF5] text-[#1B3A57] font-bold text-[16px] rounded-[4px] transition cursor-pointer"
              >
                Open HR Dashboard <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => setShowLogin(true)}
                className="inline-flex items-center justify-center gap-2 min-h-[56px] px-7 bg-transparent hover:bg-white/[0.06] border border-white/35 text-white font-bold text-[16px] rounded-[4px] transition cursor-pointer"
              >
                Sign In with Persona
              </button>
            </div>

            <div className="grid sm:grid-cols-3 gap-6 pt-6 border-t border-white/15 text-sm">
              <div>
                <div className="text-xs text-[#93AECB]">Regions</div>
                <div className="font-bold text-white mt-1">IN • OM • SA • AE</div>
              </div>
              <div>
                <div className="text-xs text-[#93AECB]">Mobile API</div>
                <div className="font-bold text-white mt-1">REST v1 Connected</div>
              </div>
              <div>
                <div className="text-xs text-[#93AECB]">Platform</div>
                <div className="font-bold text-white mt-1">Aixobee Suite</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="bg-[#1B3A57] border border-[#2F4B69] p-7 space-y-5 relative overflow-hidden">
              <div className="absolute inset-0 hc-grid-dark opacity-40 pointer-events-none" />
              <div className="relative z-10 space-y-4">
                <div className="text-xs font-bold uppercase tracking-wider text-[#FFCA01]">Regional Operations</div>
                {[
                  { city: 'India', detail: 'EPF 12% • ESI • TDS • Professional Tax' },
                  { city: 'Oman', detail: 'Social Protection Fund (SPF) • WPS' },
                  { city: 'Saudi Arabia', detail: 'GOSI • SANED • Qiwa & Mudad' },
                  { city: 'UAE', detail: 'GPSSA • Gratuity / DEWS • WPS SIF' },
                ].map((row) => (
                  <div key={row.city} className="flex items-center justify-between gap-4 border-b border-white/15 pb-3 last:border-none last:pb-0">
                    <span className="font-bold text-white text-sm">{row.city}</span>
                    <span className="text-xs text-[#BFCDDC] text-right">{row.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer (#0C1C2C) */}
      <footer id="mobile" className="bg-[#0C1C2C] text-[#93AECB] border-t border-white/[0.07]">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-4 h-4 text-[#FFCA01]" />
            <span>Flutter Mobile App REST API v1 Ready</span>
          </div>
          <div className="text-xs text-[#93AECB]">
            Aixobee • Multi-Country Enterprise HR &amp; Payroll
          </div>
        </div>
      </footer>

      {/* Floating Quick-Login Launcher */}
      <button
        type="button"
        onClick={() => setShowLogin(true)}
        title="Sign in to Aixobee"
        className="fixed bottom-5 right-5 z-40 w-12 h-12 rounded-full bg-white text-[#12283D] shadow-xl flex items-center justify-center hover:scale-105 transition cursor-pointer"
      >
        <MessageSquare className="w-5 h-5" />
      </button>

      {/* Sign In Modal */}
      {showLogin && (
        <div className="fixed inset-0 bg-[#0C1C2C]/75 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-2xl w-full max-w-md border border-[#D3DDE8] overflow-hidden text-[#13263A]">
            <div className="px-6 py-4 bg-[#12283D] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#FFCA01]" />
                <span className="font-bold text-base">Sign in to Aixobee</span>
              </div>
              <button onClick={() => setShowLogin(false)} className="text-[#93AECB] hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#3B4D5F] mb-1">Work Email</label>
                <input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full border border-[#D3DDE8] rounded-[4px] px-3.5 py-2 text-sm focus:outline-none focus:border-[#1B3A57]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#3B4D5F] mb-1">Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full border border-[#D3DDE8] rounded-[4px] px-3.5 py-2 text-sm focus:outline-none focus:border-[#1B3A57]"
                />
              </div>
              <button
                onClick={() => handleLogin()}
                className="w-full py-2.5 bg-[#12283D] hover:bg-[#1B3A57] text-white font-bold text-sm rounded-[4px] transition cursor-pointer"
              >
                Sign In
              </button>
              <div className="border-t border-[#D3DDE8] pt-4">
                <p className="text-xs text-[#56697C] font-semibold mb-2">Quick Demo Accounts:</p>
                <div className="grid grid-cols-2 gap-2">
                  {PERSONAS.map((p) => (
                    <button
                      key={p.email}
                      onClick={() => handleLogin(p.email)}
                      className="text-left text-xs px-3 py-2 border border-[#D3DDE8] rounded-[4px] hover:border-[#4D87C6] hover:bg-[#F5F8FB] truncate cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Apply Job Modal */}
      {applyJob && (
        <div className="fixed inset-0 bg-[#0C1C2C]/75 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <form onSubmit={handleApply} className="bg-white rounded-lg shadow-2xl w-full max-w-md border border-[#D3DDE8] overflow-hidden text-[#13263A]">
            <div className="px-6 py-4 bg-[#12283D] text-white flex items-center justify-between">
              <span className="font-bold text-base">Apply: {applyJob.name}</span>
              <button type="button" onClick={() => setApplyJob(null)} className="text-[#93AECB] hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {appliedMsg ? (
                <div className="p-3.5 bg-emerald-50 text-emerald-800 text-sm rounded-[4px] font-medium">{appliedMsg}</div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#3B4D5F] mb-1">Full Name</label>
                    <input
                      required
                      value={applicantName}
                      onChange={(e) => setApplicantName(e.target.value)}
                      className="w-full border border-[#D3DDE8] rounded-[4px] px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#3B4D5F] mb-1">Email</label>
                    <input
                      required
                      type="email"
                      value={applicantEmail}
                      onChange={(e) => setApplicantEmail(e.target.value)}
                      className="w-full border border-[#D3DDE8] rounded-[4px] px-3.5 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 bg-[#12283D] hover:bg-[#1B3A57] text-white font-bold text-sm rounded-[4px] transition cursor-pointer"
                  >
                    Submit Application
                  </button>
                </>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
