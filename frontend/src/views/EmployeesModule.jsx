import React, { useState, useEffect, useRef } from 'react';
import OrgChart from './OrgChart';
import {
  LayoutGrid, List, Clock, Search, Building2, Network, CalendarDays,
  Wallet, FileText, ChevronLeft, ChevronRight, Printer, Settings,
  Filter, Layers, Star, MessageSquare, Camera, Plus, Trash2, X,
  ClipboardList, Briefcase, Archive, ArchiveRestore, Download
} from 'lucide-react';
import { api } from '../api';
import OdooChatter from '../components/OdooChatter';
import EmployeeBreakSettingsPanel from './EmployeeBreakSettingsPanel';

export default function EmployeesModule({
  user, data, refresh, notify, onNavigateApp, initialEmployeeId, initialFilter, subMenuOverride, onSubMenuChange
}) {
  const [subMenu, setSubMenu] = useState(subMenuOverride || 'employees'); // employees | departments | jobs | org
  const [viewMode, setViewMode] = useState('kanban'); // kanban | list | form
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [groupBy, setGroupBy] = useState('none'); // none | manager | department | job
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [customGroupField, setCustomGroupField] = useState('Active');
  const [selected, setSelected] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [activeTab, setActiveTab] = useState('resume'); // resume | work | private | hr
  const [relatedPanel, setRelatedPanel] = useState(null); // contracts | timeoff | documents | payslips | timesheets | loans | attendance | expenses | separation
  const [moreOpen, setMoreOpen] = useState(false);
  const [actionOpen, setActionOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState('');
  const [pdfLoading, setPdfLoading] = useState(false);

  // Modals & Inline Forms
  const [skillModal, setSkillModal] = useState(false);
  const [resumeModal, setResumeModal] = useState(false);
  const [planModal, setPlanModal] = useState(false);
  const [planType, setPlanType] = useState('Onboarding Plan');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState(() => {
    try { return JSON.parse(localStorage.getItem('nx_fav_emps') || '[]'); } catch { return []; }
  });
  const [skillForm, setSkillForm] = useState({ skill_type: 'Skills', skill: '', level: 'Advanced', progress: 85 });
  const [resumeForm, setResumeForm] = useState({ type: 'Experience', title: '', org: '', period: '2024 - Current' });
  const [docForm, setDocForm] = useState({ name: '', doc_type: 'Identity / Contract', ref_no: '' });
  const [inlineTsForm, setInlineTsForm] = useState({ project_name: 'HRMS Flutter App', task_name: '', unit_amount: 2.0 });
  const [newDept, setNewDept] = useState({ name: '', company_id: 1, manager_name: '' });
  const [newJob, setNewJob] = useState({ name: '', company_id: 1, no_of_recruitment: 1, location: 'Bengaluru, India' });

  const filterRef = useRef(null);
  const groupRef = useRef(null);
  const moreRef = useRef(null);
  const actionRef = useRef(null);
  const relatedPanelRef = useRef(null);

  useEffect(() => {
    if (initialFilter) {
      setActiveFilter(initialFilter);
      setViewMode('kanban');
    }
  }, [initialFilter]);

  useEffect(() => {
    if (subMenuOverride) {
      setSubMenu(subMenuOverride);
      if (subMenuOverride === 'employees' && viewMode === 'form' && !initialEmployeeId) {
        setViewMode('kanban');
      }
    }
  }, [subMenuOverride]);

  useEffect(() => {
    const onOut = (e) => {
      if (filterRef.current && !filterRef.current.contains(e.target)) setFiltersOpen(false);
      if (groupRef.current && !groupRef.current.contains(e.target)) setGroupOpen(false);
      if (moreRef.current && !moreRef.current.contains(e.target)) setMoreOpen(false);
      if (actionRef.current && !actionRef.current.contains(e.target)) setActionOpen(false);
    };
    document.addEventListener('mousedown', onOut);
    return () => document.removeEventListener('mousedown', onOut);
  }, []);

  const allEmployees = data?.employees || [];
  const companies = data?.companies || [];
  const departments = data?.departments || [];

  useEffect(() => {
    if (initialEmployeeId && allEmployees.length > 0) {
      const found = allEmployees.find((e) => e.id === initialEmployeeId);
      if (found) openForm(found);
    }
  }, [initialEmployeeId, allEmployees.length]);

  useEffect(() => {
    if (selected?.id && allEmployees.length > 0) {
      const fresh = allEmployees.find((e) => e.id === selected.id);
      if (fresh) {
        setSelected(fresh);
        if (!editMode) setEditForm({ ...fresh });
      }
    }
  }, [allEmployees]);

  useEffect(() => () => {
    if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
  }, [pdfPreviewUrl]);

  const filteredEmployees = allEmployees.filter((e) => {
    const isArchived = e.active === false;
    if (activeFilter === 'archived') {
      if (!isArchived) return false;
    } else if (isArchived) {
      return false;
    }
    const matchSearch =
      (e.name || '').toLowerCase().includes(search.toLowerCase()) ||
      (e.employee_code || '').toLowerCase().includes(search.toLowerCase()) ||
      (e.job_title || '').toLowerCase().includes(search.toLowerCase());
    if (!matchSearch) return false;
    if (companyFilter !== 'ALL' && e.company_id !== Number(companyFilter)) return false;
    if (deptFilter !== 'ALL' && e.department_name !== deptFilter) return false;
    if (activeFilter === 'absent') return e.attendance_state !== 'present';
    if (activeFilter === 'resigned') return (data?.separations || []).some((s) => s.employee_id === e.id && s.status !== 'cancelled');
    if (activeFilter === 'newly_hired') return (e.contract_start || '') >= '2026-01-01';
    if (activeFilter === 'contract_warning') return Boolean(e.contract_end) && e.contract_end <= '2027-06-30';
    if (favoritesOnly) return favoriteIds.includes(e.id);
    return true;
  });

  const toggleFavorite = (empId) => {
    const next = favoriteIds.includes(empId)
      ? favoriteIds.filter((id) => id !== empId)
      : [...favoriteIds, empId];
    setFavoriteIds(next);
    localStorage.setItem('nx_fav_emps', JSON.stringify(next));
    notify(favoriteIds.includes(empId) ? 'Removed from Favorites' : 'Saved to Favorites');
  };

  const openForm = (emp) => {
    setSelected(emp);
    setEditForm({ ...emp });
    setEditMode(false);
    setRelatedPanel(null);
    setMoreOpen(false);
    setActionOpen(false);
    setSubMenu('employees');
    onSubMenuChange?.('employees');
    setViewMode('form');
    setActiveTab('resume');
  };

  const openNewForm = () => {
    const blank = {
      id: null,
      name: '',
      job_title: '',
      mobile_phone: '',
      work_phone: '',
      work_email: '',
      company_id: companies[0]?.id || 1,
      department_name: departments[0]?.name || 'Engineering & Platform',
      manager_name: '',
      branch: 'Main Office',
      work_location_type: 'office',
      working_hours: 'Standard 40 hours/week',
      employee_type: 'Employee',
      wage: 50000,
      allowances: 15000,
      identification_id: '',
      pin_code: '1234',
      skills_json: '[]',
      resume_json: '[]',
      documents_json: '[]',
    };
    setSelected(blank);
    setEditForm(blank);
    setEditMode(true);
    setRelatedPanel(null);
    setMoreOpen(false);
    setActionOpen(false);
    setSubMenu('employees');
    setViewMode('form');
    setActiveTab('resume');
  };

  const openRelatedPanel = (panelId) => {
    setRelatedPanel((prev) => (prev === panelId ? null : panelId));
    setTimeout(() => {
      relatedPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleToggleArchive = async (targetActive) => {
    if (!selected?.id) return;
    setActionOpen(false);
    try {
      const updated = await api.updateEmployee(selected.id, { active: targetActive });
      setSelected(updated);
      setEditForm({ ...updated });
      notify(targetActive ? `Restored ${updated.name} to Active directory` : `Archived ${updated.name}`);
      await refresh();
    } catch (err) {
      notify(err?.message || 'Unable to update archive status');
    }
  };

  const handlePrintResume = async () => {
    setMoreOpen(false);
    setActionOpen(false);
    if (!selected?.id) {
      window.print();
      return;
    }
    setPdfLoading(true);
    try {
      const blob = await api.fetchEmployeeResumePdf(selected.id, false);
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
      const url = URL.createObjectURL(blob);
      setPdfPreviewUrl(url);
    } catch (err) {
      notify(err?.message || 'Failed to generate Employee Résumé PDF');
    } finally {
      setPdfLoading(false);
    }
  };

  const handleDownloadResumePdf = async () => {
    if (!selected?.id) return;
    try {
      const blob = await api.fetchEmployeeResumePdf(selected.id, true);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Resume_${selected.employee_code || selected.id}_${(selected.name || 'Employee').replace(/\s+/g, '_')}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      notify(err?.message || 'Download failed');
    }
  };

  const handleSave = async () => {
    if (!editForm.name?.trim()) {
      notify('Please enter Employee Name');
      return;
    }
    setSaving(true);
    try {
      const payload = { ...editForm };
      delete payload.id;
      delete payload.created_at;
      if (selected?.id && payload.avatar_url === selected.avatar_url) {
        delete payload.avatar_url;
      }
      if (!selected?.id) {
        const created = await api.createEmployee(payload);
        setSelected(created);
        setEditForm(created);
        setEditMode(false);
        notify('Employee record created');
        refresh();
      } else {
        const updated = await api.updateEmployee(selected.id, payload);
        setSelected(updated);
        setEditForm(updated);
        setEditMode(false);
        notify('Employee profile saved');
        refresh();
      }
    } catch (err) {
      notify(`Save failed: ${err?.message || 'Unable to save changes'}`);
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const maxSide = 400;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        setEditForm((prev) => ({ ...prev, avatar_url: dataUrl }));
        if (selected?.id) {
          try {
            const updated = await api.updateEmployee(selected.id, { avatar_url: dataUrl });
            setSelected(updated);
            notify('Profile photo updated');
            refresh();
          } catch (err) {
            notify(`Photo upload failed: ${err?.message || 'Error'}`);
          }
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setEditForm((prev) => ({ ...prev, avatar_url: '' }));
    if (selected?.id) {
      const updated = await api.updateEmployee(selected.id, { avatar_url: '' });
      setSelected(updated);
      notify('Profile photo removed');
      refresh();
    }
  };

  const handleAddSkill = async (e) => {
    e.preventDefault();
    if (!skillForm.skill.trim() || !selected?.id) return;
    const list = [...JSON.parse(selected.skills_json || '[]'), skillForm];
    const updated = await api.updateEmployee(selected.id, { skills_json: JSON.stringify(list) });
    setSelected(updated);
    setSkillForm({ skill_type: 'Skills', skill: '', level: 'Advanced', progress: 85 });
    setSkillModal(false);
    notify('Skill added');
    refresh();
  };

  const handleAddResume = async (e) => {
    e.preventDefault();
    if (!resumeForm.title.trim() || !selected?.id) return;
    const list = [...JSON.parse(selected.resume_json || '[]'), resumeForm];
    const updated = await api.updateEmployee(selected.id, { resume_json: JSON.stringify(list) });
    setSelected(updated);
    setResumeForm({ type: 'Experience', title: '', org: '', period: '2024 - Current' });
    setResumeModal(false);
    notify('Résumé entry added');
    refresh();
  };

  const currentIdx = selected?.id ? filteredEmployees.findIndex((e) => e.id === selected.id) : -1;

  return (
    <div className="flex-1 h-full min-h-0 flex flex-col bg-white overflow-hidden">
      {/* Compact Sub-Navigation Strip for Employees & Employee Settings (Pinned & Scrollable) */}
      <div className="bg-white border-b border-slate-200 px-5 py-2 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto nx-scroll max-w-full pb-0.5">
          {[
            { id: 'employees', label: 'Employees' },
            { id: 'departments', label: 'Departments' },
            { id: 'org', label: 'Org Chart' },
            { id: 'break_settings', label: 'Employee Settings' },
          ].map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => {
                setSubMenu(nav.id);
                onSubMenuChange?.(nav.id);
                if (nav.id === 'employees') setViewMode('kanban');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                subMenu === nav.id
                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                  : 'text-slate-600 hover:bg-slate-100 border border-transparent'
              }`}
            >
              {nav.label}
            </button>
          ))}
        </div>
        <div className="text-[11px] text-slate-500 hidden sm:flex items-center gap-1.5 shrink-0">
          <Settings className="w-3.5 h-3.5 text-slate-400" />
          <span>Break Settings Access:</span>
          <span className={`font-semibold ${user?.role_key === 'manager' ? 'text-emerald-700' : 'text-slate-700'}`}>
            {user?.role_key === 'manager' ? 'Manager (Create & Edit)' : 'View Only (Manager Only)'}
          </span>
        </div>
      </div>

      {/* Independent Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto nx-scroll flex flex-col">

      {/* Control Panel (Screenshots 2, 3, 4, 5, 6) */}
      {subMenu === 'employees' && (
        <div className="bg-white border-b border-slate-200 px-5 py-2.5">
          {viewMode !== 'form' ? (
            <div className="flex flex-wrap items-start justify-between gap-4">
              {/* Left: Title + Create */}
              <div className="flex flex-col gap-2">
                <span className="text-lg font-normal text-slate-800 leading-tight">Employees</span>
                <button
                  onClick={openNewForm}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-1.5 rounded-xs text-xs w-fit"
                >
                  Create
                </button>
              </div>

              {/* Right: Search + Filters / Group By / Favorites + Pager + View Icons */}
              <div className="flex flex-col items-end gap-2 flex-1 max-w-2xl">
                <div className="relative w-full">
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search..."
                    className="w-full border-b border-slate-300 pr-8 pl-1 py-1 text-sm focus:outline-none focus:border-indigo-600"
                  />
                  <Search className="w-4 h-4 text-slate-500 absolute right-1 top-1.5" />
                </div>

                <div className="w-full flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
                  <div className="flex items-center gap-4">
                    {/* Filters Dropdown (Screenshot 3) */}
                    <div className="relative" ref={filterRef}>
                      <button onClick={() => { setFiltersOpen(!filtersOpen); setGroupOpen(false); }} className="flex items-center gap-1 font-medium hover:text-indigo-600">
                        <Filter className="w-3.5 h-3.5" /> Filters
                      </button>
                      {filtersOpen && (
                        <div className="absolute left-0 mt-1.5 w-52 bg-white border border-slate-200 rounded shadow-lg py-1 z-50 text-xs">
                          {[
                            { id: 'all', label: 'All Employees' },
                            { id: 'resigned', label: 'Resigned Employees' },
                            { id: 'fired', label: 'Fired Employees' },
                            { id: 'newly_hired', label: 'Newly Hired' },
                            { id: 'absent', label: 'Absent Today' },
                            { id: 'contract_warning', label: 'Contract Warning' },
                            { id: 'archived', label: 'Archived' },
                          ].map((f) => (
                            <button
                              key={f.id}
                              onClick={() => { setActiveFilter(f.id); setFiltersOpen(false); }}
                              className={`w-full text-left px-4 py-2 hover:bg-slate-100 ${activeFilter === f.id ? 'bg-slate-100 font-semibold' : ''}`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Group By Dropdown (Screenshot 4) */}
                    <div className="relative" ref={groupRef}>
                      <button onClick={() => { setGroupOpen(!groupOpen); setFiltersOpen(false); }} className="flex items-center gap-1 font-medium hover:text-indigo-600">
                        <Layers className="w-3.5 h-3.5" /> Group By
                      </button>
                      {groupOpen && (
                        <div className="absolute left-0 mt-1.5 w-52 bg-white border border-slate-200 rounded shadow-lg py-1 z-50 text-xs">
                          {[
                            { id: 'none', label: 'None' },
                            { id: 'manager', label: 'Manager' },
                            { id: 'department', label: 'Department' },
                            { id: 'job', label: 'Job' },
                          ].map((g) => (
                            <button
                              key={g.id}
                              onClick={() => { setGroupBy(g.id); setGroupOpen(false); }}
                              className={`w-full text-left px-4 py-2 hover:bg-slate-100 ${groupBy === g.id ? 'bg-slate-100 font-semibold' : ''}`}
                            >
                              {g.label}
                            </button>
                          ))}
                          <div className="border-t border-slate-200 p-2 space-y-2">
                            <select value={customGroupField} onChange={(e) => setCustomGroupField(e.target.value)} className="w-full border border-slate-300 rounded px-2 py-1 text-xs">
                              <option>Active</option><option>Country</option><option>Work Location</option>
                            </select>
                            <button onClick={() => { setGroupBy('department'); setGroupOpen(false); }} className="w-full bg-indigo-600 text-white py-1 rounded text-xs font-semibold">
                              Apply
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <button onClick={() => notify('Saved to Favorites')} className="flex items-center gap-1 font-medium hover:text-indigo-600">
                      <Star className="w-3.5 h-3.5" /> Favorites
                    </button>
                  </div>

                  <div className="flex items-center gap-3 flex-wrap">
                    {activeFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setActiveFilter('all')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 font-semibold cursor-pointer"
                        title="Clear active filter"
                      >
                        <span>Filter: {activeFilter.replace('_', ' ')}</span>
                        <X className="w-3 h-3" />
                      </button>
                    )}
                    <span className="text-slate-600">1-{filteredEmployees.length} / {filteredEmployees.length}</span>
                    <div className="flex items-center gap-1">
                      <button className="p-1 border border-slate-300 rounded-xs bg-white text-slate-500"><ChevronLeft className="w-3.5 h-3.5" /></button>
                      <button className="p-1 border border-slate-300 rounded-xs bg-white text-slate-500"><ChevronRight className="w-3.5 h-3.5" /></button>
                    </div>
                    <div className="flex border border-slate-300 rounded-xs overflow-hidden">
                      <button
                        onClick={() => setViewMode('kanban')}
                        className={`p-1.5 transition cursor-pointer ${
                          viewMode === 'kanban'
                            ? 'bg-indigo-600 text-white'
                            : 'bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                        title="Kanban View"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setViewMode('list')}
                        className={`p-1.5 transition cursor-pointer ${
                          viewMode === 'list'
                            ? 'bg-indigo-600 text-white'
                            : 'bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                        title="List View"
                      >
                        <List className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => { setSubMenu('org'); onSubMenuChange?.('org'); }} className="p-1.5 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer" title="Org Chart">
                        <Clock className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Form View Header (Screenshot 5 & 8) */
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2 text-base">
                  <button onClick={() => setViewMode('kanban')} className="text-indigo-600 hover:underline font-normal cursor-pointer">Employees</button>
                  <span className="text-slate-400">/</span>
                  <span className="text-slate-700 font-normal">{selected?.id ? selected.name : 'New'}</span>
                  {selected?.id && selected.active === false && (
                    <span className="px-2 py-0.5 rounded bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-bold uppercase tracking-wide">
                      Archived
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {editMode ? (
                    <>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleSave}
                        className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white px-4 py-1.5 rounded-xs text-xs font-medium cursor-pointer"
                      >
                        {saving ? 'Saving...' : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!selected?.id) setViewMode('kanban');
                          else { setEditForm({ ...selected }); setEditMode(false); }
                        }}
                        className="border border-slate-300 bg-white hover:bg-slate-50 px-4 py-1.5 rounded-xs text-xs font-medium cursor-pointer"
                      >
                        Discard
                      </button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => setEditMode(true)} className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-1.5 rounded-xs text-xs font-medium cursor-pointer">Edit</button>
                      {selected?.id && selected.active === false && (
                        <button
                          type="button"
                          onClick={() => handleToggleArchive(true)}
                          className="border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 px-3 py-1.5 rounded-xs text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          <ArchiveRestore className="w-3.5 h-3.5" /> Unarchive
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-700">
                <button
                  type="button"
                  disabled={pdfLoading}
                  onClick={handlePrintResume}
                  className="border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 px-3 py-1.5 rounded-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> {pdfLoading ? 'Generating PDF...' : 'Print'}
                </button>
                <div className="relative" ref={actionRef}>
                  <button type="button" onClick={() => setActionOpen(!actionOpen)} className="border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 rounded-xs flex items-center gap-1.5 cursor-pointer">
                    <Settings className="w-3.5 h-3.5" /> Action
                  </button>
                  {actionOpen && selected?.id && (
                    <div className="absolute right-0 mt-1 w-48 bg-white border border-slate-200 rounded shadow-lg py-1 z-50 text-xs">
                      <button
                        type="button"
                        onClick={async () => {
                          setActionOpen(false);
                          const c = await api.duplicateEmployee(selected.id);
                          notify(`Duplicated ${c.name}`);
                          await refresh();
                          openForm(c);
                        }}
                        className="w-full text-left px-4 py-2 hover:bg-slate-100 cursor-pointer"
                      >
                        Duplicate
                      </button>
                      {selected.active !== false ? (
                        <button
                          type="button"
                          onClick={() => handleToggleArchive(false)}
                          className="w-full text-left px-4 py-2 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
                        >
                          <Archive className="w-3.5 h-3.5 text-amber-600" /> Archive
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleToggleArchive(true)}
                          className="w-full text-left px-4 py-2 hover:bg-slate-100 flex items-center gap-2 text-emerald-700 font-semibold cursor-pointer"
                        >
                          <ArchiveRestore className="w-3.5 h-3.5" /> Unarchive
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          setActionOpen(false);
                          await api.deleteEmployee(selected.id);
                          notify('Deleted');
                          refresh();
                          setViewMode('kanban');
                        }}
                        className="w-full text-left px-4 py-2 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
                {currentIdx >= 0 && (
                  <div className="flex items-center gap-2 ml-3">
                    <span>{currentIdx + 1} / {filteredEmployees.length}</span>
                    <button disabled={currentIdx <= 0} onClick={() => openForm(filteredEmployees[currentIdx - 1])} className="p-1.5 border border-slate-300 rounded-xs bg-white disabled:opacity-40 cursor-pointer">
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button disabled={currentIdx >= filteredEmployees.length - 1} onClick={() => openForm(filteredEmployees[currentIdx + 1])} className="p-1.5 border border-slate-300 rounded-xs bg-white disabled:opacity-40 cursor-pointer">
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* DIRECTORY: Full-Width Kanban/List */}
      {subMenu === 'employees' && viewMode !== 'form' && (
        <div className="flex-1 flex bg-white">
          <div className="flex-1 p-5 bg-[#F8FAFC]">
            {viewMode === 'kanban' ? (
              <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredEmployees.map((emp) => (
                  <div
                    key={emp.id}
                    onClick={() => openForm(emp)}
                    className="bg-white border border-slate-200 hover:border-indigo-400 cursor-pointer transition flex items-stretch min-h-[104px] overflow-hidden"
                  >
                    <div className="w-24 bg-indigo-50 text-indigo-700 font-bold flex items-center justify-center text-lg shrink-0 overflow-hidden">
                      {emp.avatar_url ? (
                        <img src={emp.avatar_url} alt={emp.name} className="w-full h-full object-cover" />
                      ) : (
                        emp.name.split(' ').map((n) => n[0]).join('').slice(0, 2)
                      )}
                    </div>
                    <div className="min-w-0 flex-1 p-3 text-xs flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-bold text-slate-900 text-sm truncate">{emp.name}</h3>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {emp.active === false && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-100 border border-rose-200 text-rose-700 text-[9px] font-bold uppercase">
                                Archived
                              </span>
                            )}
                            <span
                              title={emp.attendance_state === 'on_break' ? `On ${emp.active_break_name || 'Break'}` : emp.attendance_state === 'present' ? 'Checked In' : 'Checked Out'}
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                emp.attendance_state === 'present'
                                  ? 'bg-emerald-500'
                                  : emp.attendance_state === 'on_break'
                                    ? 'bg-amber-500 animate-pulse'
                                    : 'bg-slate-300'
                              }`}
                            />
                          </div>
                        </div>
                        <p className="text-slate-600 truncate">{emp.job_title}</p>
                        <p className="text-slate-500 truncate mt-0.5">{emp.work_email}</p>
                        <p className="text-slate-500 truncate">{emp.mobile_phone || emp.work_phone}</p>
                      </div>
                      <div className="flex items-center justify-end gap-1.5 pt-1 text-slate-400">
                        <MessageSquare className="w-3.5 h-3.5 text-indigo-500" />
                        <Clock className="w-3.5 h-3.5" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* List View (Screenshot 6) */
              <div className="bg-white border border-slate-200 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                    <tr>
                      <th className="p-3 w-8"><input type="checkbox" /></th>
                      <th className="p-3">Employee Name</th>
                      <th className="p-3">Work Phone</th>
                      <th className="p-3">Work Email</th>
                      <th className="p-3">Department</th>
                      <th className="p-3">Job Position</th>
                      <th className="p-3">Manager</th>
                      <th className="p-3">Next Activity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEmployees.map((emp) => (
                      <tr key={emp.id} onClick={() => openForm(emp)} className="hover:bg-slate-50 cursor-pointer">
                        <td className="p-3" onClick={(e) => e.stopPropagation()}><input type="checkbox" /></td>
                        <td className="p-3 font-medium text-slate-900">
                          <div className="flex items-center gap-2">
                            <span>{emp.name}</span>
                            {emp.active === false && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-100 border border-rose-200 text-rose-700 text-[9px] font-bold uppercase">
                                Archived
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3 text-slate-600">{emp.mobile_phone || emp.work_phone}</td>
                        <td className="p-3 text-slate-600">{emp.work_email}</td>
                        <td className="p-3 text-slate-600">{emp.department_name}</td>
                        <td className="p-3 text-slate-600">{emp.job_title}</td>
                        <td className="p-3 text-slate-600">{emp.manager_name || '—'}</td>
                        <td className="p-3 text-slate-400"><Clock className="w-3.5 h-3.5" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* EMPLOYEE PROFILE FORM VIEW (Screenshots 5, 7, 8) */}
      {subMenu === 'employees' && viewMode === 'form' && selected && (
        <div className="flex-1 bg-[#F8FAFC] p-4 lg:p-6 space-y-3">
          {/* Launch Plan Ribbon */}
          <div>
            <button onClick={() => setPlanModal(true)} className="border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 rounded-xs text-xs font-medium text-slate-700 cursor-pointer">
              Launch Plan
            </button>
          </div>

          <div className="relative bg-white border border-slate-200 shadow-2xs overflow-hidden">
            {selected.active === false && (
              <div className="pointer-events-none absolute top-4 -right-9 w-36 rotate-45 bg-rose-600 text-white text-[10px] font-extrabold tracking-widest text-center py-1 shadow-md z-20 uppercase">
                Archived
              </div>
            )}
            {/* Smart Buttons Strip (All Related Screens Display Inline Below) */}
            <div className="border-b border-slate-200 flex flex-wrap items-stretch divide-x divide-slate-200 bg-white relative">
              <button
                type="button"
                onClick={() => openRelatedPanel('attendance')}
                className={`px-4 py-2.5 flex items-center gap-2 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer transition ${
                  relatedPanel === 'attendance' ? 'bg-blue-50 text-blue-700 font-semibold border-b-2 border-b-blue-600' : ''
                }`}
              >
                <span className={`w-3.5 h-3.5 rounded-full ${
                  selected.attendance_state === 'present'
                    ? 'bg-emerald-500'
                    : selected.attendance_state === 'on_break'
                      ? 'bg-amber-500 animate-pulse'
                      : 'bg-rose-400'
                }`} />
                <span>
                  {selected.attendance_state === 'present'
                    ? 'Connected'
                    : selected.attendance_state === 'on_break'
                      ? `On ${selected.active_break_name || 'Break'}`
                      : 'Not Connected'}
                </span>
              </button>
              {[
                { id: 'contracts', icon: ClipboardList, val: selected.contract_end ? '1' : '0', label: 'Contracts' },
                { id: 'timeoff', icon: CalendarDays, val: `${(data?.leaves || []).filter((l) => l.employee_id === selected.id).length} / 21d`, label: 'Time Off' },
                { id: 'documents', icon: FileText, val: JSON.parse(selected.documents_json || '[]').length, label: 'Documents' },
                { id: 'payslips', icon: Wallet, val: (data?.payslips || []).filter((p) => p.employee_id === selected.id).length, label: 'Payslips' },
                { id: 'timesheets', icon: Clock, val: (data?.timesheets || []).filter((t) => t.employee_id === selected.id).length, label: 'Timesheets' },
                { id: 'loans', icon: Briefcase, val: '0', label: 'Loans' },
              ].map((sb) => {
                const isActivePanel = relatedPanel === sb.id;
                return (
                  <button
                    key={sb.id}
                    type="button"
                    onClick={() => openRelatedPanel(sb.id)}
                    className={`px-4 py-2.5 flex items-center gap-2 hover:bg-slate-50 text-left cursor-pointer transition ${
                      isActivePanel ? 'bg-blue-50 border-b-2 border-b-blue-600' : ''
                    }`}
                  >
                    <sb.icon className={`w-4 h-4 shrink-0 ${isActivePanel ? 'text-blue-600' : 'text-slate-500'}`} />
                    <div>
                      <div className="text-xs font-bold text-indigo-600 leading-none">{sb.val}</div>
                      <div className={`text-xs ${isActivePanel ? 'text-blue-700 font-semibold' : 'text-slate-600'}`}>{sb.label}</div>
                    </div>
                  </button>
                );
              })}
              <div className="relative" ref={moreRef}>
                <button
                  type="button"
                  onClick={() => setMoreOpen(!moreOpen)}
                  className={`px-4 py-2.5 h-full text-xs font-medium hover:bg-slate-50 cursor-pointer ${
                    ['attendance', 'expenses', 'separation'].includes(relatedPanel)
                      ? 'bg-blue-50 text-blue-700 font-semibold border-b-2 border-b-blue-600'
                      : 'text-slate-600'
                  }`}
                >
                  More ▾
                </button>
                {moreOpen && (
                  <div className="absolute left-0 top-full mt-0.5 w-48 bg-white border border-slate-200 rounded shadow-lg py-1 z-50 text-xs">
                    <button type="button" onClick={() => { setMoreOpen(false); openRelatedPanel('attendance'); }} className="w-full text-left px-4 py-2 hover:bg-slate-100 cursor-pointer">Attendance Logs</button>
                    <button type="button" onClick={() => { setMoreOpen(false); openRelatedPanel('expenses'); }} className="w-full text-left px-4 py-2 hover:bg-slate-100 cursor-pointer">Expenses</button>
                    <button type="button" onClick={() => { setMoreOpen(false); openRelatedPanel('separation'); }} className="w-full text-left px-4 py-2 hover:bg-slate-100 cursor-pointer">Separation / EOSB</button>
                  </div>
                )}
              </div>
            </div>

            <div className="p-6 lg:p-8 space-y-6">
              {/* Photo Upload + Employee Name */}
              <div className="flex justify-between items-start gap-6">
                <div className="flex-1 space-y-2 pt-4">
                  {editMode ? (
                    <>
                      <input value={editForm.name || ''} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} placeholder="Employee's Name" className="w-full text-2xl font-bold text-slate-900 border-b border-slate-300 focus:outline-none pb-1" />
                      <input value={editForm.job_title || ''} onChange={(e) => setEditForm({ ...editForm, job_title: e.target.value })} placeholder="Job Position" className="w-full text-base text-slate-700 border-b border-slate-300 focus:outline-none pb-1" />
                    </>
                  ) : (
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h1 className="text-2xl font-bold text-slate-900">{selected.name}</h1>
                        <MessageSquare className="w-5 h-5 text-indigo-600" />
                      </div>
                      {(selected.job_title || selected.employee_code) && (
                        <div className="text-sm text-slate-600 font-medium mt-0.5">
                          {selected.job_title || ''}{selected.job_title && selected.employee_code ? ' • ' : ''}{selected.employee_code || ''}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <label className="group relative w-24 h-24 border border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-slate-400 shrink-0 cursor-pointer overflow-hidden" title="Upload photo">
                  <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                  {(editForm.avatar_url || selected.avatar_url) ? (
                    <>
                      <img src={editForm.avatar_url || selected.avatar_url} alt={selected.name} className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2 text-white">
                        <Camera className="w-4 h-4" />
                        <button type="button" onClick={handleRemovePhoto} className="p-1 bg-rose-600 rounded"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </>
                  ) : (
                    <Camera className="w-7 h-7" />
                  )}
                </label>
              </div>

              {/* 2-Column Header Grid (Screenshots 5 & 8) */}
              <div className="grid md:grid-cols-2 gap-x-12 gap-y-2.5 text-sm">
                <div className="space-y-2.5">
                  {[
                    { key: 'mobile_phone', label: 'Work Mobile' },
                    { key: 'work_phone', label: 'Work Phone' },
                    { key: 'work_email', label: 'Work Email' },
                  ].map((f) => (
                    <div key={f.key} className="grid grid-cols-3 items-center gap-2">
                      <span className="font-bold text-slate-800">{f.label}</span>
                      <div className="col-span-2 border-l border-slate-200 pl-3">
                        {editMode ? (
                          <input value={editForm[f.key] || ''} onChange={(e) => setEditForm({ ...editForm, [f.key]: e.target.value })} className="w-full border border-slate-300 rounded-xs px-2 py-1 text-sm" />
                        ) : (
                          <span className="text-slate-700">{selected[f.key] || ''}</span>
                        )}
                      </div>
                    </div>
                  ))}
                  <div className="grid grid-cols-3 items-center gap-2">
                    <span className="font-bold text-slate-800">Company</span>
                    <div className="col-span-2 border-l border-slate-200 pl-3">
                      {editMode ? (
                        <select
                          value={editForm.company_id || 1}
                          onChange={(e) => {
                            const cid = Number(e.target.value);
                            const comp = companies.find((c) => c.id === cid);
                            setEditForm({ ...editForm, company_id: cid, country_code: comp?.country_code || editForm.country_code });
                          }}
                          className="w-full border border-slate-300 rounded-xs px-2 py-1 text-sm"
                        >
                          {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      ) : (
                        <span className="text-slate-700">{companies.find((c) => c.id === selected.company_id)?.name || 'Nexus Tech'}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 items-center gap-2">
                    <span className="font-bold text-slate-800">Department</span>
                    <div className="col-span-2 border-l border-slate-200 pl-3">
                      {editMode ? (
                        <select value={editForm.department_name || ''} onChange={(e) => setEditForm({ ...editForm, department_name: e.target.value })} className="w-full border border-slate-300 rounded-xs px-2 py-1 text-sm">
                          {departments.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
                        </select>
                      ) : (
                        <span className="text-slate-700">{selected.department_name || ''}</span>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 items-center gap-2">
                    <span className="font-bold text-slate-800">Manager</span>
                    <div className="col-span-2 border-l border-slate-200 pl-3">
                      {editMode ? (
                        <select value={editForm.manager_name || ''} onChange={(e) => setEditForm({ ...editForm, manager_name: e.target.value })} className="w-full border border-slate-300 rounded-xs px-2 py-1 text-sm">
                          <option value="">None</option>
                          {allEmployees.map((e) => <option key={e.id} value={e.name}>{e.name}</option>)}
                        </select>
                      ) : (
                        <span className="text-slate-700">{selected.manager_name || ''}</span>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 items-center gap-2">
                    <span className="font-bold text-slate-800">Coach</span>
                    <div className="col-span-2 border-l border-slate-200 pl-3 text-slate-700">{selected.manager_name || ''}</div>
                  </div>
                </div>
              </div>

              {/* 4 Standard Tabs (Screenshot 7) */}
              <div className="border-b border-slate-200 flex gap-6 text-sm pt-2">
                {[
                  { id: 'resume', label: 'Résumé' },
                  { id: 'work', label: 'Work Information' },
                  { id: 'private', label: 'Private Information' },
                  { id: 'hr', label: 'HR Settings' },
                ].map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setActiveTab(t.id)}
                    className={`pb-2 border-b-2 transition ${
                      activeTab === t.id ? 'border-indigo-600 text-slate-900 font-semibold' : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* TAB 1: RÉSUMÉ & SKILLS (Screenshot 7) */}
              {activeTab === 'resume' && (
                <div className="grid md:grid-cols-2 gap-10 pt-2">
                  <div className="space-y-3">
                    {JSON.parse(selected.resume_json || '[]').length === 0 ? (
                      <div className="text-xs italic text-slate-500 border-b border-slate-200 pb-2">Résumé empty</div>
                    ) : (
                      <div className="space-y-2 border-l-2 border-indigo-200 pl-3 text-xs">
                        {JSON.parse(selected.resume_json || '[]').map((r, idx) => (
                          <div key={idx}>
                            <div className="font-bold text-slate-900">{r.title}</div>
                            <div className="text-slate-500">{r.org} • {r.period}</div>
                          </div>
                        ))}
                      </div>
                    )}
                    {selected.id && (
                      <button onClick={() => setResumeModal(true)} className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xs text-xs font-medium uppercase">
                        Create a New Entry
                      </button>
                    )}
                  </div>

                  <div className="space-y-3">
                    <div className="text-xs font-bold italic text-slate-800 border-b border-slate-200 pb-1">Skills</div>
                    <div className="space-y-2">
                      {JSON.parse(selected.skills_json || '[]').map((sk, idx) => (
                        <div key={idx} className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800">{sk.skill} ({sk.level})</span>
                          <span className="text-indigo-600 font-bold">{sk.progress || 85}%</span>
                        </div>
                      ))}
                    </div>
                    {selected.id && (
                      <button onClick={() => setSkillModal(true)} className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xs text-xs font-medium uppercase">
                        Create a New Entry
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: WORK INFORMATION + INLINE ORGANIZATION CHART (Screenshot 8) */}
              {activeTab === 'work' && (
                <div className="grid md:grid-cols-2 gap-10 pt-2 text-sm">
                  <div className="space-y-4">
                    <div className="text-xs font-semibold text-indigo-600 border-b border-slate-200 pb-1">Location</div>
                    <div className="grid grid-cols-3 gap-2 items-start">
                      <span className="font-bold text-slate-800">Work Address</span>
                      <div className="col-span-2 border-l border-slate-200 pl-3 text-slate-700 space-y-1.5">
                        <div className="font-medium">{companies.find((c) => c.id === (editMode ? editForm.company_id : selected.company_id))?.name || 'Nexus Tech'}</div>
                        {editMode ? (
                          <input
                            value={editForm.branch || ''}
                            onChange={(e) => setEditForm({ ...editForm, branch: e.target.value })}
                            placeholder="Branch / City"
                            className="w-full border border-slate-300 rounded-xs px-2 py-1 text-xs"
                          />
                        ) : (
                          <div className="text-xs text-slate-500 mt-0.5">{selected.branch}, {selected.country_code}</div>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 items-center">
                      <span className="font-bold text-slate-800">Work Location</span>
                      <div className="col-span-2 border-l border-slate-200 pl-3 capitalize text-slate-700">
                        {editMode ? (
                          <select
                            value={editForm.work_location_type || 'office'}
                            onChange={(e) => setEditForm({ ...editForm, work_location_type: e.target.value })}
                            className="w-full border border-slate-300 rounded-xs px-2 py-1 text-sm"
                          >
                            <option value="office">Office</option>
                            <option value="hybrid">Hybrid</option>
                            <option value="remote">Remote</option>
                          </select>
                        ) : (
                          selected.work_location_type
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 items-center">
                      <span className="font-bold text-slate-800">Working Hours</span>
                      <div className="col-span-2 border-l border-slate-200 pl-3 text-slate-700">
                        {editMode ? (
                          <input
                            value={editForm.working_hours || ''}
                            onChange={(e) => setEditForm({ ...editForm, working_hours: e.target.value })}
                            placeholder="Standard 40 hours/week"
                            className="w-full border border-slate-300 rounded-xs px-2 py-1 text-sm"
                          />
                        ) : (
                          selected.working_hours || 'Standard 40 hours/week'
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="font-bold text-slate-800 text-base mb-4">Organization Chart</h4>
                    <div className="space-y-3 text-xs">
                      {selected.manager_name && (
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center">
                            {selected.manager_name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900">{selected.manager_name}</div>
                            <div className="text-slate-500">Manager</div>
                          </div>
                        </div>
                      )}
                      <div className={`flex items-center gap-3 ${selected.manager_name ? 'pl-6 border-l-2 border-slate-200 ml-5' : ''}`}>
                        <div className="w-10 h-10 rounded-full bg-slate-200 text-slate-700 font-bold flex items-center justify-center overflow-hidden">
                          {selected.avatar_url ? <img src={selected.avatar_url} alt={selected.name} className="w-full h-full object-cover" /> : selected.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                        </div>
                        <div>
                          <div className="font-bold text-slate-900">{selected.name}</div>
                          <div className="text-slate-500">{selected.job_title}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: PRIVATE INFORMATION */}
              {activeTab === 'private' && (
                <div className="grid md:grid-cols-2 gap-8 pt-2 text-sm">
                  {[
                    { key: 'nationality', label: 'Nationality' },
                    { key: 'identification_id', label: 'Identification No' },
                    { key: 'passport_id', label: 'Passport No' },
                    { key: 'bank_iban', label: 'Bank Account / IBAN' },
                    { key: 'private_address', label: 'Private Address' },
                    { key: 'emergency_contact', label: 'Emergency Contact' },
                  ].map((f) => (
                    <div key={f.key} className="grid grid-cols-3 items-center gap-2">
                      <span className="font-bold text-slate-800">{f.label}</span>
                      <div className="col-span-2 border-l border-slate-200 pl-3">
                        {editMode ? (
                          <input value={editForm[f.key] || ''} onChange={(e) => setEditForm({ ...editForm, [f.key]: e.target.value })} className="w-full border border-slate-300 rounded-xs px-2 py-1 text-sm" />
                        ) : (
                          <span>{selected[f.key] || '—'}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* TAB 4: HR SETTINGS */}
              {activeTab === 'hr' && (
                <div className="space-y-6 pt-2 text-sm">
                  <div className="grid md:grid-cols-2 gap-8">
                    {[
                      { key: 'employee_type', label: 'Employee Type' },
                      { key: 'wage', label: 'Basic Wage', type: 'number' },
                      { key: 'allowances', label: 'Allowances', type: 'number' },
                      { key: 'contract_end', label: 'Contract End' },
                      { key: 'pin_code', label: 'PIN Code' },
                      { key: 'biometric_id', label: 'Badge / Biometric ID' },
                    ].map((f) => (
                      <div key={f.key} className="grid grid-cols-3 items-center gap-2">
                        <span className="font-bold text-slate-800">{f.label}</span>
                        <div className="col-span-2 border-l border-slate-200 pl-3">
                          {editMode ? (
                            <input type={f.type || 'text'} value={editForm[f.key] ?? ''} onChange={(e) => setEditForm({ ...editForm, [f.key]: f.type === 'number' ? Number(e.target.value) : e.target.value })} className="w-full border border-slate-300 rounded-xs px-2 py-1 text-sm" />
                          ) : (
                            <span>{selected[f.key] || '—'}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Break Time Allowance Summary (Manager Editable via Employee Settings) */}
                  <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/60 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-xs uppercase tracking-wider text-slate-700">
                          Break Check-Out Time Allowance
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Configured in Employee Settings (Create &amp; Edit restricted to Manager role).
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => { setSubMenu('break_settings'); onSubMenuChange?.('break_settings'); }}
                        className="px-3 py-1.5 rounded-lg border border-blue-200 bg-white hover:bg-blue-50 text-blue-700 text-xs font-semibold cursor-pointer"
                      >
                        {user?.role_key === 'manager' ? 'Configure Break Settings' : 'View Break Settings'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                      {((data?.break_settings?.break_types) || []).filter((b) => b.is_active !== false).map((b) => {
                        const empOv = ((data?.break_settings?.employee_overrides || {})[String(selected.id)] || {})[b.code];
                        return (
                          <div key={b.code} className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
                            <span className="font-medium text-slate-700">{b.name}</span>
                            <span className="font-mono font-bold text-blue-700">
                              {empOv ? `${empOv}m *` : `${b.duration_minutes}m`}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* INLINE RELATED MODULE PANEL (Displays below without navigating to a separate screen) */}
          {relatedPanel && selected.id && (() => {
            const empAtts = (data?.attendances || []).filter((a) => a.employee_id === selected.id);
            const empLeaves = (data?.leaves || []).filter((l) => l.employee_id === selected.id);
            const empAllocs = (data?.leave_allocations || []).filter((a) => a.employee_id === selected.id);
            const empSlips = (data?.payslips || []).filter((p) => p.employee_id === selected.id);
            const empTs = (data?.timesheets || []).filter((t) => t.employee_id === selected.id);
            const empExps = (data?.expenses || []).filter((x) => x.employee_id === selected.id);
            const empSeps = (data?.separations || []).filter((s) => s.employee_id === selected.id);
            let empDocs = [];
            try { empDocs = JSON.parse(selected.documents_json || '[]'); } catch { empDocs = []; }

            const PANEL_META = {
              contracts: { title: 'Employment Contracts', icon: ClipboardList },
              timeoff: { title: 'Time Off & Leave Requests', icon: CalendarDays },
              documents: { title: 'Employee Documents & Statutory Records', icon: FileText },
              payslips: { title: 'Payslips & Compensation History', icon: Wallet },
              timesheets: { title: 'Project Timesheets & Logged Hours', icon: Clock },
              loans: { title: 'Loans & Salary Advances', icon: Briefcase },
              attendance: { title: 'Attendance Check-In / Break Logs', icon: Clock },
              expenses: { title: 'Expense Claims & Reimbursements', icon: FileText },
              separation: { title: 'Separation & EOSB Summary', icon: Archive },
            }[relatedPanel] || { title: 'Related Records', icon: FileText };
            const PanelIcon = PANEL_META.icon;

            return (
              <div ref={relatedPanelRef} className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
                <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <PanelIcon className="w-4 h-4 text-blue-600" />
                    <span>{PANEL_META.title} — {selected.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRelatedPanel(null)}
                    className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
                    title="Close panel"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 text-xs space-y-4">
                  {relatedPanel === 'contracts' && (
                    <div className="grid sm:grid-cols-3 gap-4">
                      {[
                        { lbl: 'Contract Status', val: selected.active === false ? 'Archived / Inactive' : 'Active Running Contract' },
                        { lbl: 'Employee Type', val: selected.employee_type || 'Full-Time Employee' },
                        { lbl: 'Start Date', val: selected.contract_start || '2024-01-01' },
                        { lbl: 'End Date', val: selected.contract_end || '2027-12-31' },
                        { lbl: 'Basic Monthly Wage', val: Number(selected.wage || 0).toLocaleString() },
                        { lbl: 'Monthly Allowances', val: Number(selected.allowances || 0).toLocaleString() },
                        { lbl: 'Working Schedule', val: selected.working_hours || '40 Hours/Week' },
                        { lbl: 'Department', val: selected.department_name || '—' },
                        { lbl: 'Work Branch', val: `${selected.branch || 'Main Office'} (${selected.country_code || ''})` },
                      ].map((c) => (
                        <div key={c.lbl} className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{c.lbl}</div>
                          <div className="font-bold text-slate-900 mt-0.5 text-sm">{c.val}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {relatedPanel === 'timeoff' && (
                    <div className="space-y-4">
                      {empAllocs.length > 0 && (
                        <div className="grid sm:grid-cols-3 gap-3">
                          {empAllocs.map((al) => (
                            <div key={al.id} className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 flex items-center justify-between">
                              <span className="font-semibold text-slate-800">{al.leave_type_name}</span>
                              <span className="font-mono font-bold text-blue-700">{al.number_of_days} days</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {empLeaves.length === 0 ? (
                        <div className="text-slate-500 py-3">No leave requests recorded for {selected.name}.</div>
                      ) : (
                        <div className="overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                              <tr>
                                <th className="p-3">Leave Type</th>
                                <th className="p-3">Period</th>
                                <th className="p-3">Days</th>
                                <th className="p-3">Reason</th>
                                <th className="p-3">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {empLeaves.map((lv) => (
                                <tr key={lv.id}>
                                  <td className="p-3 font-semibold text-slate-900">{lv.leave_type_name}</td>
                                  <td className="p-3 font-mono">{lv.date_from} → {lv.date_to}</td>
                                  <td className="p-3 font-semibold">{lv.number_of_days}d</td>
                                  <td className="p-3 text-slate-600">{lv.reason || '—'}</td>
                                  <td className="p-3 uppercase font-bold text-indigo-600">{lv.state}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {relatedPanel === 'documents' && (
                    <div className="space-y-4">
                      <div className="grid sm:grid-cols-3 gap-3">
                        <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                          <div className="text-[10px] uppercase text-slate-500 font-semibold">National / Tax ID</div>
                          <div className="font-bold text-slate-900 mt-0.5">{selected.identification_id || '—'}</div>
                        </div>
                        <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                          <div className="text-[10px] uppercase text-slate-500 font-semibold">Passport Number</div>
                          <div className="font-bold text-slate-900 mt-0.5">{selected.passport_id || '—'}</div>
                        </div>
                        <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                          <div className="text-[10px] uppercase text-slate-500 font-semibold">Visa / Work Permit</div>
                          <div className="font-bold text-slate-900 mt-0.5">{selected.work_permit_no || selected.visa_no || '—'}</div>
                        </div>
                      </div>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!docForm.name.trim()) return;
                          const next = [...empDocs, { ...docForm, uploaded_at: new Date().toISOString().slice(0, 10) }];
                          const updated = await api.updateEmployee(selected.id, { documents_json: JSON.stringify(next) });
                          setSelected(updated);
                          setDocForm({ name: '', doc_type: 'Identity / Contract', ref_no: '' });
                          notify('Document entry saved');
                          refresh();
                        }}
                        className="flex flex-wrap gap-2 items-end bg-slate-50/70 p-3 rounded-lg border border-slate-200"
                      >
                        <input
                          required
                          value={docForm.name}
                          onChange={(e) => setDocForm({ ...docForm, name: e.target.value })}
                          placeholder="Document Name (e.g., Signed Contract)"
                          className="flex-1 min-w-[180px] border border-slate-300 rounded px-2.5 py-1.5"
                        />
                        <input
                          value={docForm.ref_no}
                          onChange={(e) => setDocForm({ ...docForm, ref_no: e.target.value })}
                          placeholder="Ref / ID No"
                          className="w-40 border border-slate-300 rounded px-2.5 py-1.5"
                        />
                        <button type="submit" className="bg-indigo-600 text-white px-3.5 py-1.5 rounded font-semibold cursor-pointer">
                          Add Document
                        </button>
                      </form>
                      {empDocs.length === 0 ? (
                        <div className="text-slate-500">No additional documents uploaded yet.</div>
                      ) : (
                        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                          {empDocs.map((d, idx) => (
                            <div key={idx} className="p-3 flex items-center justify-between">
                              <div>
                                <div className="font-bold text-slate-900">{d.name}</div>
                                <div className="text-slate-500">{d.doc_type} {d.ref_no ? `• Ref: ${d.ref_no}` : ''}</div>
                              </div>
                              <span className="font-mono text-slate-500">{d.uploaded_at || 'Verified'}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {relatedPanel === 'payslips' && (
                    empSlips.length === 0 ? (
                      <div className="text-slate-500 py-2">
                        No generated legacy payslips visible for this scope. Estimated monthly package: Basic {Number(selected.wage || 0).toLocaleString()} + Allowances {Number(selected.allowances || 0).toLocaleString()}.
                      </div>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                            <tr>
                              <th className="p-3">Reference</th>
                              <th className="p-3">Period</th>
                              <th className="p-3 text-right">Basic / Gross</th>
                              <th className="p-3 text-right">Deductions</th>
                              <th className="p-3 text-right">Net Salary</th>
                              <th className="p-3">State</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {empSlips.map((ps) => (
                              <tr key={ps.id}>
                                <td className="p-3 font-mono font-bold text-blue-700">{ps.number || `SLIP-${ps.id}`}</td>
                                <td className="p-3">{ps.period_label}</td>
                                <td className="p-3 text-right font-mono">{ps.currency} {Number(ps.gross_salary || 0).toLocaleString()}</td>
                                <td className="p-3 text-right font-mono text-rose-600">-{Number(ps.statutory_employee_deduction || 0).toLocaleString()}</td>
                                <td className="p-3 text-right font-mono font-bold text-emerald-700">{ps.currency} {Number(ps.net_salary || 0).toLocaleString()}</td>
                                <td className="p-3 uppercase font-bold">{ps.state}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  )}

                  {relatedPanel === 'timesheets' && (
                    <div className="space-y-4">
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!inlineTsForm.task_name.trim()) return;
                          await api.createTimesheet({
                            employee_id: selected.id,
                            project_name: inlineTsForm.project_name,
                            task_name: inlineTsForm.task_name,
                            date: new Date().toISOString().slice(0, 10),
                            unit_amount: Number(inlineTsForm.unit_amount || 1),
                          });
                          setInlineTsForm({ ...inlineTsForm, task_name: '' });
                          notify(`Logged ${inlineTsForm.unit_amount}h timesheet for ${selected.name}`);
                          refresh();
                        }}
                        className="flex flex-wrap gap-2 items-end bg-slate-50/70 p-3 rounded-lg border border-slate-200"
                      >
                        <input
                          required
                          value={inlineTsForm.project_name}
                          onChange={(e) => setInlineTsForm({ ...inlineTsForm, project_name: e.target.value })}
                          placeholder="Project"
                          className="w-44 border border-slate-300 rounded px-2.5 py-1.5"
                        />
                        <input
                          required
                          value={inlineTsForm.task_name}
                          onChange={(e) => setInlineTsForm({ ...inlineTsForm, task_name: e.target.value })}
                          placeholder="Task description..."
                          className="flex-1 min-w-[180px] border border-slate-300 rounded px-2.5 py-1.5"
                        />
                        <input
                          type="number"
                          step="0.5"
                          min="0.5"
                          value={inlineTsForm.unit_amount}
                          onChange={(e) => setInlineTsForm({ ...inlineTsForm, unit_amount: e.target.value })}
                          className="w-20 border border-slate-300 rounded px-2.5 py-1.5 font-mono"
                        />
                        <button type="submit" className="bg-indigo-600 text-white px-3.5 py-1.5 rounded font-semibold cursor-pointer">
                          Log Hours
                        </button>
                      </form>
                      {empTs.length === 0 ? (
                        <div className="text-slate-500">No timesheets logged for {selected.name} yet.</div>
                      ) : (
                        <div className="overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                              <tr>
                                <th className="p-3">Date</th>
                                <th className="p-3">Project</th>
                                <th className="p-3">Task</th>
                                <th className="p-3 text-right">Hours</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {empTs.map((ts) => (
                                <tr key={ts.id}>
                                  <td className="p-3 font-mono">{ts.date}</td>
                                  <td className="p-3 font-semibold text-slate-900">{ts.project_name}</td>
                                  <td className="p-3 text-slate-600">{ts.task_name}</td>
                                  <td className="p-3 text-right font-mono font-bold text-blue-700">{ts.unit_amount}h</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {relatedPanel === 'loans' && (
                    <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2">
                      <div className="font-bold text-slate-900">Active Loans &amp; Salary Advances</div>
                      <p className="text-slate-600">
                        No active salary loans on record for {selected.name}. Maximum eligible advance limit (50% Monthly Basic): {Math.round(Number(selected.wage || 0) * 0.5).toLocaleString()}.
                      </p>
                    </div>
                  )}

                  {relatedPanel === 'attendance' && (
                    empAtts.length === 0 ? (
                      <div className="text-slate-500 py-2">No attendance punches recorded for {selected.name} yet.</div>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                            <tr>
                              <th className="p-3">Check In</th>
                              <th className="p-3">Check Out</th>
                              <th className="p-3">Break / Type</th>
                              <th className="p-3 text-right">Worked</th>
                              <th className="p-3">Mode</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {empAtts.slice(0, 15).map((a) => (
                              <tr key={a.id}>
                                <td className="p-3 font-mono">{a.check_in}</td>
                                <td className="p-3 font-mono">{a.check_out || 'Active'}</td>
                                <td className="p-3">{a.break_type_name || (a.break_minutes ? `${a.break_minutes}m` : 'Shift')}</td>
                                <td className="p-3 text-right font-semibold">{a.worked_hours} hrs</td>
                                <td className="p-3 capitalize text-slate-500">{(a.in_mode || 'systray').replace('_', ' ')}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  )}

                  {relatedPanel === 'expenses' && (
                    empExps.length === 0 ? (
                      <div className="text-slate-500 py-2">No expense claims submitted by {selected.name}.</div>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                            <tr>
                              <th className="p-3">Description</th>
                              <th className="p-3">Category</th>
                              <th className="p-3">Date</th>
                              <th className="p-3 text-right">Amount</th>
                              <th className="p-3">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {empExps.map((ex) => (
                              <tr key={ex.id}>
                                <td className="p-3 font-semibold text-slate-900">{ex.name}</td>
                                <td className="p-3 text-slate-600">{ex.category}</td>
                                <td className="p-3 font-mono">{ex.date}</td>
                                <td className="p-3 text-right font-mono font-bold">{ex.currency} {Number(ex.total_amount || 0).toLocaleString()}</td>
                                <td className="p-3 uppercase font-bold">{ex.state}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  )}

                  {relatedPanel === 'separation' && (
                    empSeps.length === 0 ? (
                      <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 text-slate-600">
                        Active employment status — no separation or EOSB exit settlement filings for {selected.name}.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {empSeps.map((sp) => (
                          <div key={sp.id} className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="font-bold text-slate-900">Resignation: {sp.resignation_date} • LWD: {sp.last_working_day}</div>
                              <div className="text-slate-500">Tenure: {sp.years_of_service} yrs • EOSB: {sp.eosb_amount?.toLocaleString()}</div>
                            </div>
                            <span className="px-2.5 py-1 rounded bg-blue-50 text-blue-700 font-bold uppercase">{sp.status}</span>
                          </div>
                        ))}
                      </div>
                    )
                  )}
                </div>
              </div>
            );
          })()}

          {selected.id && <OdooChatter modelName="hr.employee" resId={selected.id} />}
        </div>
      )}

      {/* DEPARTMENTS */}
      {subMenu === 'departments' && (
        <div className="p-6 max-w-6xl mx-auto w-full space-y-5">
          <form onSubmit={async (e) => { e.preventDefault(); await api.createDepartment(newDept); setNewDept({ ...newDept, name: '', manager_name: '' }); notify('Department created'); refresh(); }} className="bg-white border border-slate-200 rounded p-4 flex flex-wrap gap-3 items-end text-sm">
            <input required value={newDept.name} onChange={(e) => setNewDept({ ...newDept, name: e.target.value })} placeholder="Department Name" className="flex-1 border border-slate-300 rounded px-3 py-1.5" />
            <input value={newDept.manager_name} onChange={(e) => setNewDept({ ...newDept, manager_name: e.target.value })} placeholder="Manager" className="border border-slate-300 rounded px-3 py-1.5" />
            <button type="submit" className="bg-indigo-600 text-white px-4 py-1.5 rounded text-xs font-semibold">Create</button>
          </form>
          <div className="grid sm:grid-cols-3 gap-4">
            {departments.map((d) => (
              <div key={d.id} className="bg-white border border-slate-200 rounded p-4">
                <div className="font-bold text-slate-900">{d.name}</div>
                <div className="text-xs text-slate-500 mt-1">Manager: {d.manager_name || 'Unassigned'}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* DOCUMENT TEMPLATES / JOB POSITIONS */}
      {subMenu === 'jobs' && (
        <div className="p-6 max-w-6xl mx-auto w-full space-y-5">
          <form onSubmit={async (e) => { e.preventDefault(); await api.createJob(newJob); setNewJob({ ...newJob, name: '' }); notify('Created'); refresh(); }} className="bg-white border border-slate-200 rounded p-4 flex flex-wrap gap-3 items-end text-sm">
            <input required value={newJob.name} onChange={(e) => setNewJob({ ...newJob, name: e.target.value })} placeholder="Job / Template Title" className="flex-1 border border-slate-300 rounded px-3 py-1.5" />
            <button type="submit" className="bg-indigo-600 text-white px-4 py-1.5 rounded text-xs font-semibold">Create</button>
          </form>
          <div className="grid sm:grid-cols-3 gap-4">
            {(data?.jobs || []).map((j) => (
              <div key={j.id} className="bg-white border border-slate-200 rounded p-4">
                <div className="font-bold text-slate-900">{j.name}</div>
                <div className="text-xs text-slate-500 mt-1">{j.location}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* EMPLOYEE BREAK SETTINGS */}
      {subMenu === 'break_settings' && (
        <EmployeeBreakSettingsPanel user={user} data={data} refresh={refresh} notify={notify} />
      )}

      {/* ORG CHART */}
      {subMenu === 'org' && <OrgChart employees={allEmployees.filter((e) => e.attendance_state !== 'archive')} onOpen={openForm} />}
      </div>

      {/* Skill Modal */}
      {skillModal && (
        <div className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleAddSkill} className="bg-white rounded shadow-xl w-full max-w-md border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b flex justify-between items-center font-bold text-sm">
              <span>Create Skills</span>
              <button type="button" onClick={() => setSkillModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-sm">
              <input required value={skillForm.skill} onChange={(e) => setSkillForm({ ...skillForm, skill: e.target.value })} placeholder="Skill name" className="w-full border border-slate-300 rounded px-3 py-2" />
              <input type="range" min="10" max="100" step="5" value={skillForm.progress} onChange={(e) => setSkillForm({ ...skillForm, progress: Number(e.target.value) })} className="w-full accent-indigo-600" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSkillModal(false)} className="o_btn_secondary">Discard</button>
                <button type="submit" className="o_btn_primary">Save &amp; Close</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Résumé Modal */}
      {resumeModal && (
        <div className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleAddResume} className="bg-white rounded shadow-xl w-full max-w-md border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b flex justify-between items-center font-bold text-sm">
              <span>Create Résumé Entry</span>
              <button type="button" onClick={() => setResumeModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-sm">
              <input required value={resumeForm.title} onChange={(e) => setResumeForm({ ...resumeForm, title: e.target.value })} placeholder="Title / Role" className="w-full border border-slate-300 rounded px-3 py-2" />
              <input required value={resumeForm.org} onChange={(e) => setResumeForm({ ...resumeForm, org: e.target.value })} placeholder="Organization" className="w-full border border-slate-300 rounded px-3 py-2" />
              <input value={resumeForm.period} onChange={(e) => setResumeForm({ ...resumeForm, period: e.target.value })} placeholder="Period" className="w-full border border-slate-300 rounded px-3 py-2" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setResumeModal(false)} className="o_btn_secondary">Discard</button>
                <button type="submit" className="o_btn_primary">Save &amp; Close</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Launch Plan Modal */}
      {planModal && selected && (
        <div className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (selected.id) {
                await api.postChatter({
                  model_name: 'hr.employee',
                  res_id: selected.id,
                  author: 'HR Administrator',
                  body: `Launched ${planType} for ${selected.name}.`,
                });
              }
              setPlanModal(false);
              notify(`${planType} launched for ${selected.name}`);
              refresh();
            }}
            className="bg-white rounded shadow-xl w-full max-w-md border border-slate-200 overflow-hidden"
          >
            <div className="px-5 py-3 border-b flex justify-between items-center font-bold text-sm">
              <span>Launch Activity Plan — {selected.name}</span>
              <button type="button" onClick={() => setPlanModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">Select Plan</label>
                <select value={planType} onChange={(e) => setPlanType(e.target.value)} className="w-full border border-slate-300 rounded px-3 py-2">
                  <option value="Onboarding Plan">Onboarding Plan</option>
                  <option value="Annual Appraisal">Annual Appraisal</option>
                  <option value="Probation Review">Probation Review</option>
                  <option value="Offboarding Checklist">Offboarding Checklist</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPlanModal(false)} className="o_btn_secondary">Cancel</button>
                <button type="submit" className="o_btn_primary">Launch Plan</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Standard Odoo Employee Résumé PDF Print & Preview Modal */}
      {pdfPreviewUrl && selected && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl h-[86vh] flex flex-col border border-slate-200 overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                <Printer className="w-4 h-4 text-blue-600" />
                <span>Employee Résumé PDF — {selected.name} ({selected.employee_code})</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadResumePdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Download PDF
                </button>
                <a
                  href={pdfPreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="o_btn_secondary px-3 py-1.5 text-xs"
                >
                  Open Full Tab / Print
                </a>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(pdfPreviewUrl);
                    setPdfPreviewUrl('');
                  }}
                  className="p-1.5 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 p-3 min-h-0">
              <iframe
                title={`Employee Resume ${selected.name}`}
                src={pdfPreviewUrl}
                className="w-full h-full rounded border border-slate-300 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
