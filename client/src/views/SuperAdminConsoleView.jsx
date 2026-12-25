import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import SecondaryNavLayout from '../components/SecondaryNavLayout';
import ActionMenu from '../components/ActionMenu';
import {
  LayoutDashboard,
  Building2,
  Users,
  BarChart3,
  Sliders,
  LifeBuoy,
  Server,
  ShieldAlert,
  Megaphone,
  GraduationCap,
  ClipboardCheck,
  CheckCircle2,
  XCircle,
  PauseCircle,
  Archive,
  RotateCcw,
  Plus,
  Search,
  Eye,
  Lock,
  Unlock,
  KeyRound,
  LogOut,
  FileEdit,
  UserCheck,
  Database,
  Wrench,
  AlertTriangle,
  RefreshCw,
  X,
  Crown
} from 'lucide-react';

function SaSubTabs({ tabs, activeId, onChange }) {
  return (
    <div className="border-b border-[#1E304D] flex items-center gap-5 overflow-x-auto no-scrollbar">
      {tabs.map((t) => {
        const active = activeId === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange(t.id)}
            className={`pb-2.5 text-xs whitespace-nowrap transition-colors border-b-2 ${
              active
                ? 'border-[#34D399] text-[#34D399] font-bold'
                : 'border-transparent text-[#94A3B8] hover:text-white font-semibold'
            }`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

export default function SuperAdminConsoleView({ activeRoute = 'sa-dashboard', setActiveRoute }) {
  const { accessToken, user, setSession } = useAuth();
  const isMaster = Boolean(user?.isMasterAdmin);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  // Module data states
  const [dashboard, setDashboard] = useState(null);
  const [orgsData, setOrgsData] = useState({ organizations: [], requests: [] });
  const [orgFilter, setOrgFilter] = useState('ALL');
  const [orgSearch, setOrgSearch] = useState('');
  const [orgDetail, setOrgDetail] = useState(null);
  const [orgDetailTab, setOrgDetailTab] = useState('overview');
  const [manualOrgForm, setManualOrgForm] = useState({
    name: '', code: '', type: 'COLLEGE_UNIVERSITY',
    officialEmail: '', contactNumber: '', address: '', city: '', state: '', country: 'India', website: '', logoUrl: '',
    adminName: '', adminEmail: '',
    metadata: { institutionCategory: '', affiliation: '', departments: '', academicStructure: '', schoolType: '', educationBoard: '', classesSections: '', instituteCategory: '', coursesPrograms: '', batches: '', industry: '', employeeGroups: '' }
  });
  const [editOrgModal, setEditOrgModal] = useState(null);
  const [submittingReqId, setSubmittingReqId] = useState(null);
  const [infoModal, setInfoModal] = useState(null); // { id, collegeName, decision, notes }

  const [usersList, setUsersList] = useState([]);
  const [userFilters, setUserFilters] = useState({ accountType: 'ALL', orgId: 'ALL', role: 'ALL', status: 'ALL', verified: 'ALL', search: '' });
  const [userDetail, setUserDetail] = useState(null);
  const [userDetailTab, setUserDetailTab] = useState('overview');

  const [adminsData, setAdminsData] = useState({ admins: [], availablePermissions: [], permissionGroups: [] });
  const [newAdminForm, setNewAdminForm] = useState({ name: '', email: '', expiresAt: '', permissions: ['sa:dashboard:view'] });
  const [permEditAdmin, setPermEditAdmin] = useState(null);

  const [insights, setInsights] = useState(null);
  const [insightFilters, setInsightFilters] = useState({ orgId: 'ALL', startDate: '', endDate: '' });
  const [configData, setConfigData] = useState(null);
  const [selectedOverrideOrg, setSelectedOverrideOrg] = useState('');

  const [supportData, setSupportData] = useState({ tickets: [], agents: [] });
  const [newAgentForm, setNewAgentForm] = useState({ name: '', email: '' });

  const [infraData, setInfraData] = useState(null);
  const [maintDraft, setMaintDraft] = useState({ enabled: false, message: '' });
  const [restoreConfirm, setRestoreConfirm] = useState('');

  const [securityData, setSecurityData] = useState({ logs: [], incidents: [], activeSessions: [] });
  const [incidentForm, setIncidentForm] = useState({ title: '', severity: 'MEDIUM', description: '' });

  const [announcements, setAnnouncements] = useState([]);
  const [annForm, setAnnForm] = useState({ title: '', body: '', status: 'PUBLISHED', isUrgent: false, targetRoles: ['ALL'], scheduledAt: '', expiresAt: '' });

  // New Academic Management, Quiz Oversight & Categorized Audit states
  const [academicsData, setAcademicsData] = useState(null);
  const [acadSub, setAcadSub] = useState('subjects');
  const [acadSearch, setAcadSearch] = useState('');
  const [acadOrgFilter, setAcadOrgFilter] = useState('ALL');
  const [acadDeptFilter, setAcadDeptFilter] = useState('ALL');
  const [acadStatusFilter, setAcadStatusFilter] = useState('ALL');
  const [acadMappingMode, setAcadMappingMode] = useState('org_to_sub');
  const [quizzesData, setQuizzesData] = useState(null);
  const [quizSub, setQuizSub] = useState('all');
  const [quizSearch, setQuizSearch] = useState('');
  const [auditSub, setAuditSub] = useState('ALL');
  const [auditLogsData, setAuditLogsData] = useState([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditDetail, setAuditDetail] = useState(null);

  const api = useCallback(async (path, opts = {}) => {
    const res = await fetch(`/api/v1/super-admin${path}`, {
      ...opts,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        ...(opts.headers || {})
      }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      throw new Error(data.error?.message || `Request failed (${res.status})`);
    }
    return data.data;
  }, [accessToken]);

  const notify = (text) => {
    setErrMsg('');
    setMsg(text);
    setTimeout(() => setMsg(''), 4000);
  };

  const loadSection = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setErrMsg('');
    try {
      if (activeRoute === 'sa-dashboard' || activeRoute === 'admin-dashboard') {
        const d = await api('/dashboard');
        setDashboard(d);
      } else if (activeRoute.startsWith('sa-org')) {
        const d = await api('/organizations');
        setOrgsData(d);
      } else if (activeRoute === 'sa-users') {
        const qs = new URLSearchParams(userFilters).toString();
        const [uData, oData] = await Promise.all([api(`/users?${qs}`), api('/organizations')]);
        setUsersList(uData.users || []);
        setOrgsData(oData);
      } else if (activeRoute === 'sa-academics') {
        const d = await api('/academics');
        setAcademicsData(d);
      } else if (activeRoute === 'sa-quizzes') {
        const qs = quizSearch.trim() ? `?search=${encodeURIComponent(quizSearch.trim())}` : '';
        const d = await api(`/quizzes${qs}`);
        setQuizzesData(d);
      } else if (activeRoute === 'sa-admins') {
        const d = await api('/admins');
        setAdminsData(d);
      } else if (activeRoute === 'sa-insights') {
        const qs = new URLSearchParams(insightFilters).toString();
        const d = await api(`/insights?${qs}`);
        setInsights(d);
      } else if (activeRoute === 'sa-config') {
        const d = await api('/config');
        setConfigData(d);
        if (!selectedOverrideOrg && d.organizations?.[0]) setSelectedOverrideOrg(d.organizations[0].id);
      } else if (activeRoute === 'sa-support') {
        const d = await api('/support');
        setSupportData(d);
      } else if (activeRoute === 'sa-infra') {
        const d = await api('/infrastructure');
        setInfraData(d);
        setMaintDraft(d.maintenance || { enabled: false, message: '' });
      } else if (activeRoute === 'sa-security') {
        const [secRes, audRes] = await Promise.all([
          api('/security/audit'),
          api(`/audit-logs?category=${encodeURIComponent(auditSub)}`)
        ]);
        setSecurityData(secRes);
        setAuditLogsData(audRes.logs || []);
      } else if (activeRoute === 'sa-announcements') {
        const d = await api('/announcements');
        setAnnouncements(d.announcements || []);
      }
    } catch (err) {
      setErrMsg(err.message);
    } finally {
      setLoading(false);
    }
  }, [accessToken, activeRoute, api, userFilters, insightFilters, selectedOverrideOrg, quizSearch, auditSub]);

  useEffect(() => {
    loadSection();
  }, [loadSection]);

  const handleOrgStatus = async (orgId, status) => {
    let reason = '';
    if (status === 'SUSPENDED') {
      reason = window.prompt('Enter suspension reason (mandatory):') || '';
      if (!reason.trim()) return;
    }
    try {
      await api(`/organizations/${orgId}/status`, { method: 'PATCH', body: JSON.stringify({ status, reason }) });
      notify(`Organization updated to ${status}.`);
      loadSection();
    } catch (e) { setErrMsg(e.message); }
  };

  const handleOrgDecision = async (reqId, decision, explicitNotes = null) => {
    if (submittingReqId) return;
    const notes = explicitNotes !== null ? explicitNotes : (decision === 'APPROVE' ? 'Approved by Super Admin' : '');
    if (['REQUEST_INFO', 'REJECT'].includes(decision) && explicitNotes === null) {
      const target = (orgsData.requests || []).find(r => r.id === reqId);
      setInfoModal({ id: reqId, collegeName: target?.college_name || 'Organization', decision, notes: '' });
      return;
    }
    setSubmittingReqId(reqId);
    try {
      const res = await api(`/organizations/requests/${reqId}/decision`, { method: 'POST', body: JSON.stringify({ decision, notes }) });
      setInfoModal(null);
      notify(`Registration request updated: ${res?.status || decision}.`);
      await loadSection();
    } catch (e) {
      setErrMsg(e.message);
      await loadSection();
    } finally {
      setSubmittingReqId(null);
    }
  };

  const handleCreateManualOrg = async (e) => {
    e.preventDefault();
    try {
      await api('/organizations/manual', { method: 'POST', body: JSON.stringify(manualOrgForm) });
      notify('Organization created and initial Org Admin activated.');
      setManualOrgForm({ name: '', code: '', type: 'COLLEGE', adminName: '', adminEmail: '', adminPassword: '' });
      setActiveRoute('sa-orgs');
    } catch (e) { setErrMsg(e.message); }
  };

  const handleUserAction = async (userId, action) => {
    const reason = ['SUSPEND', 'LOCK'].includes(action) ? (window.prompt(`Reason for ${action}:`) || 'Administrative action') : '';
    try {
      await api(`/users/${userId}/status`, { method: 'PATCH', body: JSON.stringify({ action, reason }) });
      notify(`Applied ${action} to user.`);
      if (userDetail?.user?.id === userId) {
        const d = await api(`/users/${userId}`);
        setUserDetail(d);
      }
      loadSection();
    } catch (e) { setErrMsg(e.message); }
  };

  const handleCreateDelegatedAdmin = async (e) => {
    e.preventDefault();
    try {
      const created = await api('/admins', { method: 'POST', body: JSON.stringify(newAdminForm) });
      notify(created?.setupToken
        ? `Delegated Super Admin invited. Secure setup token issued for ${created.email}.`
        : 'Delegated Super Admin created.');
      setNewAdminForm({ name: '', email: '', expiresAt: '', permissions: ['sa:dashboard:view'] });
      loadSection();
    } catch (e) { setErrMsg(e.message); }
  };

  const handleSaveAdminPerms = async () => {
    if (!permEditAdmin) return;
    try {
      await api(`/admins/${permEditAdmin.id}/permissions`, { method: 'PATCH', body: JSON.stringify({ permissions: permEditAdmin.permList }) });
      notify('Updated delegated permissions.');
      setPermEditAdmin(null);
      loadSection();
    } catch (e) { setErrMsg(e.message); }
  };

  const handleAdminStatus = async (adminId, action) => {
    try {
      await api(`/admins/${adminId}/status`, { method: 'PATCH', body: JSON.stringify({ action }) });
      notify(`Updated administrator status (${action}).`);
      loadSection();
    } catch (e) { setErrMsg(e.message); }
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto space-y-6 pb-24 md:pb-16">
      {/* Header */}
      <div className="pb-4 border-b border-[#1E304D] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${
              isMaster ? 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/40' : 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/40'
            }`}>
              {isMaster ? 'Master Super Admin' : 'Delegated Super Admin'}
            </span>
            <span className="text-[11px] font-mono text-[#64748B]">QUBEIX Platform Console</span>
          </div>
          <h1 className="text-2xl font-black text-white mt-1">
            {activeRoute === 'sa-dashboard' || activeRoute === 'admin-dashboard' ? 'Platform Overview' :
             activeRoute.startsWith('sa-org') ? 'Organizations' :
             activeRoute === 'sa-users' ? 'User Management' :
             activeRoute === 'sa-academics' ? 'Academic Management' :
             activeRoute === 'sa-quizzes' ? 'Quiz & Content Oversight' :
             activeRoute === 'sa-admins' ? 'Roles & Permissions' :
             activeRoute === 'sa-insights' ? 'Platform Insights' :
             activeRoute === 'sa-config' ? 'Platform Settings' :
             activeRoute === 'sa-support' ? 'Support Operations' :
             activeRoute === 'sa-infra' ? 'Infrastructure, Backups & Maintenance' :
             activeRoute === 'sa-security' ? 'Audit Logs & Security Events' :
             'Global Announcement Manager'}
          </h1>
        </div>
        <button type="button" onClick={loadSection} className="btn-secondary text-xs py-2 px-3.5 flex items-center gap-1.5">
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-[#10B981]/15 border border-[#10B981]/30 text-xs text-[#34D399] font-semibold">
          {msg}
        </div>
      )}
      {errMsg && (
        <div className="p-3 rounded-xl bg-[#F43F5E]/15 border border-[#F43F5E]/30 text-xs text-[#F43F5E] font-semibold">
          {errMsg}
        </div>
      )}

      {loading ? (
        <div className="dashboard-card p-10 text-center text-xs text-[#94A3B8]">Loading console data...</div>
      ) : (
        <>
          {/* 1. DASHBOARD */}
          {(activeRoute === 'sa-dashboard' || activeRoute === 'admin-dashboard') && dashboard && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <button type="button" onClick={() => setActiveRoute('sa-orgs')} className="dashboard-card p-4 space-y-1.5 text-left hover:border-[#38BDF8]/40 transition-colors">
                  <span className="text-[10px] font-bold uppercase text-[#64748B]">Organizations</span>
                  <div className="text-2xl font-black text-white">{dashboard.organizations.total}</div>
                  <div className="text-[11px] text-[#94A3B8] flex flex-wrap gap-2">
                    <span className="text-[#34D399]">{dashboard.organizations.active} Active</span>
                    <span className="text-[#FBBF24]">{dashboard.organizations.pendingApprovals} Pending</span>
                    <span className="text-[#F43F5E]">{dashboard.organizations.suspended} Suspended</span>
                    <span>{dashboard.organizations.archived} Archived</span>
                  </div>
                </button>
                <button type="button" onClick={() => setActiveRoute('sa-users')} className="dashboard-card p-4 space-y-1.5 text-left hover:border-[#38BDF8]/40 transition-colors">
                  <span className="text-[10px] font-bold uppercase text-[#64748B]">Global Users</span>
                  <div className="text-2xl font-black text-white">{dashboard.users.total}</div>
                  <div className="text-[11px] text-[#94A3B8] flex flex-wrap gap-2">
                    <span className="text-[#38BDF8]">{dashboard.users.institutional} Institutional</span>
                    <span>{dashboard.users.individual} Individual</span>
                    <span className="text-[#34D399]">{dashboard.users.verified} Verified</span>
                    <span className="text-[#FBBF24]">{dashboard.users.pendingVerification || 0} Unverified</span>
                  </div>
                </button>
                <button type="button" onClick={() => setActiveRoute('sa-insights')} className="dashboard-card p-4 space-y-1.5 text-left hover:border-[#38BDF8]/40 transition-colors">
                  <span className="text-[10px] font-bold uppercase text-[#64748B]">Platform Usage</span>
                  <div className="text-2xl font-black text-white">{dashboard.usage.totalAttempts} Attempts</div>
                  <div className="text-[11px] text-[#94A3B8]">
                    {dashboard.usage.totalAssessments} Assessments &bull; DAU: {dashboard.usage.dau} &bull; MAU: {dashboard.usage.mau}
                  </div>
                </button>
                <button type="button" onClick={() => setActiveRoute('sa-infra')} className="dashboard-card p-4 space-y-1.5 text-left hover:border-[#38BDF8]/40 transition-colors">
                  <span className="text-[10px] font-bold uppercase text-[#64748B]">Infrastructure Health</span>
                  <div className="text-2xl font-black text-[#34D399]">{dashboard.infrastructure.status}</div>
                  <div className="text-[11px] text-[#94A3B8] font-mono">
                    DB: {dashboard.infrastructure.dbLatencyMs}ms &bull; RAM: {dashboard.infrastructure.memoryMb}MB &bull; Escalations: {dashboard.openEscalations}
                  </div>
                </button>
              </div>

              {/* Quick Actions */}
              <div className="dashboard-card p-4 flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-bold text-[#94A3B8] mr-2">Quick Actions:</span>
                <button type="button" onClick={() => setActiveRoute('sa-org-manual')} className="btn-emerald-primary text-xs py-1.5 px-3">Register Organization</button>
                <button type="button" onClick={() => setActiveRoute('sa-org-approvals')} className="btn-secondary text-xs py-1.5 px-3">Pending Approvals ({dashboard.organizations.pendingApprovals})</button>
                <button type="button" onClick={() => setActiveRoute('sa-users')} className="btn-secondary text-xs py-1.5 px-3">Global Users</button>
                {isMaster && <button type="button" onClick={() => setActiveRoute('sa-admins')} className="btn-secondary text-xs py-1.5 px-3">Create Delegated Admin</button>}
                <button type="button" onClick={() => setActiveRoute('sa-announcements')} className="btn-secondary text-xs py-1.5 px-3">Publish Announcement</button>
                <button type="button" onClick={() => setActiveRoute('sa-security')} className="btn-secondary text-xs py-1.5 px-3">Security Incidents ({dashboard.openIncidents?.length || 0})</button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="dashboard-card p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white">Recent Administrative Audit Activity</h3>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {(dashboard.recentAudits || []).map(a => (
                      <div key={a.id} className="p-2.5 rounded-xl bg-[#0B111D] border border-[#1E2D4A] text-xs flex justify-between gap-2">
                        <div>
                          <span className="font-bold text-[#38BDF8]">{a.action}</span>
                          <p className="text-[#CBD5E1]">{a.details}</p>
                        </div>
                        <span className="text-[10px] text-[#64748B] shrink-0">{new Date(a.created_at).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="dashboard-card p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white">Open Security Incidents</h3>
                  {(dashboard.openIncidents || []).length === 0 ? (
                    <p className="text-xs text-[#64748B]">No open security incidents.</p>
                  ) : (
                    dashboard.openIncidents.map(inc => (
                      <div key={inc.id} className="p-3 rounded-xl bg-[#0B111D] border border-[#F43F5E]/30 text-xs">
                        <div className="flex justify-between font-bold text-white">
                          <span>{inc.title}</span>
                          <span className="text-[#F43F5E]">{inc.severity}</span>
                        </div>
                        <p className="text-[#94A3B8] mt-1">{inc.description}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. ORGANIZATIONS */}
          {activeRoute.startsWith('sa-org') && (
            <div className="space-y-5">
              <SaSubTabs
                tabs={[
                  { id: 'sa-orgs', label: 'All Organizations' },
                  { id: 'sa-org-approvals', label: `Pending Approvals (${orgsData.requests.filter(r => ['PENDING', 'INFO_REQUESTED', 'HOLD'].includes(r.status)).length})` },
                  { id: 'sa-org-manual', label: 'Manual Registration' },
                  { id: 'sa-org-archived', label: 'Archived Organizations' }
                ]}
                activeId={activeRoute}
                onChange={(id) => setActiveRoute(id)}
              />

              {activeRoute === 'sa-org-manual' && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setErrMsg('');
                    try {
                      const res = await api('/organizations/manual', { method: 'POST', body: JSON.stringify(manualOrgForm) });
                      notify(res?.message || 'Organization created and activated. Admin password setup pending.');
                      setManualOrgForm({
                        name: '', code: '', type: 'COLLEGE_UNIVERSITY',
                        officialEmail: '', contactNumber: '', address: '', city: '', state: '', country: 'India', website: '', logoUrl: '',
                        adminName: '', adminEmail: '',
                        metadata: { institutionCategory: '', affiliation: '', departments: '', academicStructure: '', schoolType: '', educationBoard: '', classesSections: '', instituteCategory: '', coursesPrograms: '', batches: '', industry: '', employeeGroups: '' }
                      });
                      setActiveRoute('sa-orgs');
                      loadSection();
                    } catch (err) { setErrMsg(err.message); }
                  }}
                  className="dashboard-card p-6 space-y-5 max-w-4xl"
                >
                  <div className="flex items-center justify-between border-b border-[#1E304D] pb-3">
                    <div>
                      <h3 className="text-base font-bold text-white">Manual Organization Registration</h3>
                      <p className="text-xs text-[#94A3B8]">Select an organization type to display relevant fields. Admin receives a password-setup flow (no default password).</p>
                    </div>
                  </div>

                  {/* 4 Organization Types */}
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-[#94A3B8] mb-2">Organization Type *</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {[
                        { id: 'COLLEGE_UNIVERSITY', label: 'College / University', desc: 'Depts, affiliation & semesters' },
                        { id: 'SCHOOL', label: 'School', desc: 'Board, classes & sections' },
                        { id: 'COACHING', label: 'Coaching / Training', desc: 'Courses, programs & batches' },
                        { id: 'CORPORATE', label: 'Corporate Org', desc: 'Industry & employee groups' }
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setManualOrgForm((p) => ({ ...p, type: t.id }))}
                          className={`p-3 rounded-xl border text-left transition-all ${
                            manualOrgForm.type === t.id
                              ? 'bg-[#10B981]/15 border-[#34D399] text-white'
                              : 'bg-[#07101D] border-[#1E304D] text-[#94A3B8] hover:border-[#38BDF8]/50'
                          }`}
                        >
                          <div className="text-xs font-bold">{t.label}</div>
                          <div className="text-[10px] opacity-80 mt-0.5">{t.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Common Fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <input type="text" placeholder="Organization Name *" value={manualOrgForm.name} onChange={e => setManualOrgForm(p => ({ ...p, name: e.target.value }))} className="input-field text-xs py-2" required />
                    <input type="text" placeholder="Organization Code (e.g. AMRU-26) *" value={manualOrgForm.code} onChange={e => setManualOrgForm(p => ({ ...p, code: e.target.value }))} className="input-field text-xs py-2" required />
                    <input type="email" placeholder="Official Email" value={manualOrgForm.officialEmail} onChange={e => setManualOrgForm(p => ({ ...p, officialEmail: e.target.value }))} className="input-field text-xs py-2" />
                    <input type="text" placeholder="Contact Number" value={manualOrgForm.contactNumber} onChange={e => setManualOrgForm(p => ({ ...p, contactNumber: e.target.value }))} className="input-field text-xs py-2" />
                    <input type="text" placeholder="Street Address" value={manualOrgForm.address} onChange={e => setManualOrgForm(p => ({ ...p, address: e.target.value }))} className="input-field text-xs py-2" />
                    <input type="text" placeholder="City" value={manualOrgForm.city} onChange={e => setManualOrgForm(p => ({ ...p, city: e.target.value }))} className="input-field text-xs py-2" />
                    <input type="text" placeholder="State" value={manualOrgForm.state} onChange={e => setManualOrgForm(p => ({ ...p, state: e.target.value }))} className="input-field text-xs py-2" />
                    <input type="text" placeholder="Country" value={manualOrgForm.country} onChange={e => setManualOrgForm(p => ({ ...p, country: e.target.value }))} className="input-field text-xs py-2" />
                    <input type="url" placeholder="Website (optional)" value={manualOrgForm.website} onChange={e => setManualOrgForm(p => ({ ...p, website: e.target.value }))} className="input-field text-xs py-2" />
                    <input type="url" placeholder="Logo URL (optional)" value={manualOrgForm.logoUrl} onChange={e => setManualOrgForm(p => ({ ...p, logoUrl: e.target.value }))} className="input-field text-xs py-2 sm:col-span-2 lg:col-span-3" />
                  </div>

                  {/* Type-Specific Fields */}
                  <div className="p-4 rounded-xl bg-[#07101D] border border-[#1E304D] space-y-3">
                    <p className="text-[10px] font-bold uppercase text-[#38BDF8]">
                      {manualOrgForm.type === 'COLLEGE_UNIVERSITY' ? 'College / University Details' :
                       manualOrgForm.type === 'SCHOOL' ? 'School Details' :
                       manualOrgForm.type === 'COACHING' ? 'Coaching / Training Institute Details' :
                       'Corporate Organization Details'}
                    </p>
                    {manualOrgForm.type === 'COLLEGE_UNIVERSITY' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input type="text" placeholder="Institution Category (e.g. Private University)" value={manualOrgForm.metadata.institutionCategory} onChange={e => setManualOrgForm(p => ({ ...p, metadata: { ...p.metadata, institutionCategory: e.target.value } }))} className="input-field text-xs py-2" />
                        <input type="text" placeholder="Affiliation / University Details" value={manualOrgForm.metadata.affiliation} onChange={e => setManualOrgForm(p => ({ ...p, metadata: { ...p.metadata, affiliation: e.target.value } }))} className="input-field text-xs py-2" />
                        <input type="text" placeholder="Departments (comma-separated)" value={manualOrgForm.metadata.departments} onChange={e => setManualOrgForm(p => ({ ...p, metadata: { ...p.metadata, departments: e.target.value } }))} className="input-field text-xs py-2" />
                        <input type="text" placeholder="Academic Structure (e.g. Semester / Annual)" value={manualOrgForm.metadata.academicStructure} onChange={e => setManualOrgForm(p => ({ ...p, metadata: { ...p.metadata, academicStructure: e.target.value } }))} className="input-field text-xs py-2" />
                      </div>
                    )}
                    {manualOrgForm.type === 'SCHOOL' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input type="text" placeholder="School Type (e.g. Senior Secondary)" value={manualOrgForm.metadata.schoolType} onChange={e => setManualOrgForm(p => ({ ...p, metadata: { ...p.metadata, schoolType: e.target.value } }))} className="input-field text-xs py-2" />
                        <input type="text" placeholder="Education Board (e.g. CBSE / ICSE)" value={manualOrgForm.metadata.educationBoard} onChange={e => setManualOrgForm(p => ({ ...p, metadata: { ...p.metadata, educationBoard: e.target.value } }))} className="input-field text-xs py-2" />
                        <input type="text" placeholder="Classes & Sections" value={manualOrgForm.metadata.classesSections} onChange={e => setManualOrgForm(p => ({ ...p, metadata: { ...p.metadata, classesSections: e.target.value } }))} className="input-field text-xs py-2" />
                      </div>
                    )}
                    {manualOrgForm.type === 'COACHING' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input type="text" placeholder="Institute Category (e.g. JEE / GATE)" value={manualOrgForm.metadata.instituteCategory} onChange={e => setManualOrgForm(p => ({ ...p, metadata: { ...p.metadata, instituteCategory: e.target.value } }))} className="input-field text-xs py-2" />
                        <input type="text" placeholder="Courses / Programs" value={manualOrgForm.metadata.coursesPrograms} onChange={e => setManualOrgForm(p => ({ ...p, metadata: { ...p.metadata, coursesPrograms: e.target.value } }))} className="input-field text-xs py-2" />
                        <input type="text" placeholder="Batches" value={manualOrgForm.metadata.batches} onChange={e => setManualOrgForm(p => ({ ...p, metadata: { ...p.metadata, batches: e.target.value } }))} className="input-field text-xs py-2" />
                      </div>
                    )}
                    {manualOrgForm.type === 'CORPORATE' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input type="text" placeholder="Industry (e.g. IT Services)" value={manualOrgForm.metadata.industry} onChange={e => setManualOrgForm(p => ({ ...p, metadata: { ...p.metadata, industry: e.target.value } }))} className="input-field text-xs py-2" />
                        <input type="text" placeholder="Departments" value={manualOrgForm.metadata.departments} onChange={e => setManualOrgForm(p => ({ ...p, metadata: { ...p.metadata, departments: e.target.value } }))} className="input-field text-xs py-2" />
                        <input type="text" placeholder="Employee Groups" value={manualOrgForm.metadata.employeeGroups} onChange={e => setManualOrgForm(p => ({ ...p, metadata: { ...p.metadata, employeeGroups: e.target.value } }))} className="input-field text-xs py-2" />
                      </div>
                    )}
                  </div>

                  {/* Primary Admin */}
                  <div className="p-4 rounded-xl bg-[#07101D] border border-[#1E304D] space-y-3">
                    <p className="text-[10px] font-bold uppercase text-[#34D399]">Primary Organizational Administrator</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input type="text" placeholder="Primary Administrator Name *" value={manualOrgForm.adminName} onChange={e => setManualOrgForm(p => ({ ...p, adminName: e.target.value }))} className="input-field text-xs py-2" required />
                      <input type="email" placeholder="Primary Administrator Email *" value={manualOrgForm.adminEmail} onChange={e => setManualOrgForm(p => ({ ...p, adminEmail: e.target.value }))} className="input-field text-xs py-2" required />
                    </div>
                    <p className="text-[11px] text-[#94A3B8]">A secure random secret is assigned and password setup is required on first sign-in. Account status will remain <span className="text-[#FBBF24] font-semibold">INVITATION_PENDING</span> until activated by the admin.</p>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <button type="submit" className="btn-emerald-primary text-xs py-2.5 px-5 font-bold">Activate Organization &amp; Org Admin</button>
                    <button type="button" onClick={() => setActiveRoute('sa-orgs')} className="btn-secondary text-xs py-2.5 px-4">Cancel</button>
                  </div>
                </form>
              )}

              {activeRoute === 'sa-org-approvals' && (
                <div className="dashboard-card p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white">Organization Registration Requests</h3>
                  {orgsData.requests.filter(r => ['PENDING', 'INFO_REQUESTED', 'HOLD'].includes(r.status)).length === 0 ? (
                    <p className="text-xs text-[#64748B]">No pending registration requests.</p>
                  ) : (
                    orgsData.requests
                      .filter(r => ['PENDING', 'INFO_REQUESTED', 'HOLD'].includes(r.status))
                      .map(r => (
                        <div key={r.id} className="p-4 rounded-xl bg-[#0B111D] border border-[#1E2D4A] flex flex-wrap items-center justify-between gap-3">
                          <div className="text-xs">
                            <div className="font-bold text-white">{r.college_name} <span className="text-[#38BDF8] font-mono">({r.status})</span></div>
                            <div className="text-[#94A3B8]">Primary Contact (First Org Admin): {r.requester_name} ({r.requester_email}) &bull; {r.requester_role} &bull; {r.city || 'N/A'}</div>
                            {r.admin_notes && <div className="text-[#FBBF24] mt-1">Admin Notes: {r.admin_notes}</div>}
                            {r.info_response_notes && <div className="text-[#34D399] mt-1">Applicant Response: {r.info_response_notes}</div>}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={submittingReqId === r.id}
                              onClick={() => handleOrgDecision(r.id, 'APPROVE')}
                              className="px-3 py-1 rounded-lg bg-[#10B981]/15 text-[#34D399] text-xs font-bold disabled:opacity-50"
                            >
                              {submittingReqId === r.id ? 'Processing...' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              disabled={submittingReqId === r.id}
                              onClick={() => handleOrgDecision(r.id, 'HOLD', 'Held pending verification')}
                              className="px-3 py-1 rounded-lg bg-[#F59E0B]/15 text-[#FBBF24] text-xs font-bold disabled:opacity-50"
                            >
                              Hold
                            </button>
                            <button
                              type="button"
                              disabled={submittingReqId === r.id}
                              onClick={() => handleOrgDecision(r.id, 'REQUEST_INFO')}
                              className="px-3 py-1 rounded-lg bg-[#38BDF8]/15 text-[#38BDF8] text-xs font-bold disabled:opacity-50"
                            >
                              Request Info
                            </button>
                            <button
                              type="button"
                              disabled={submittingReqId === r.id}
                              onClick={() => handleOrgDecision(r.id, 'REJECT')}
                              className="px-3 py-1 rounded-lg bg-[#F43F5E]/15 text-[#F43F5E] text-xs font-bold disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      ))
                  )}

                  {infoModal && (
                    <div className="p-4 rounded-xl bg-[#070B14] border border-[#38BDF8]/40 space-y-3">
                      <h4 className="text-xs font-bold text-[#38BDF8]">
                        {infoModal.decision === 'REQUEST_INFO' ? 'Request Additional Information' : 'Reject Registration'} — {infoModal.collegeName}
                      </h4>
                      <textarea
                        rows={3}
                        placeholder="Enter required message / reason for the applicant..."
                        value={infoModal.notes}
                        onChange={e => setInfoModal(p => ({ ...p, notes: e.target.value }))}
                        className="input-field text-xs w-full"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={submittingReqId === infoModal.id || !infoModal.notes.trim()}
                          onClick={() => handleOrgDecision(infoModal.id, infoModal.decision, infoModal.notes.trim())}
                          className="btn-emerald-primary text-xs py-1.5 px-4 disabled:opacity-50"
                        >
                          {submittingReqId === infoModal.id ? 'Sending...' : 'Confirm & Notify'}
                        </button>
                        <button type="button" onClick={() => setInfoModal(null)} className="btn-secondary text-xs py-1.5 px-3">Cancel</button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(activeRoute === 'sa-orgs' || activeRoute === 'sa-org-archived') && (
                <div className="dashboard-card p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <input type="text" placeholder="Search organizations..." value={orgSearch} onChange={e => setOrgSearch(e.target.value)} className="input-field text-xs py-1.5 w-64" />
                    <select value={orgFilter} onChange={e => setOrgFilter(e.target.value)} className="input-field text-xs py-1.5">
                      <option value="ALL">All Statuses</option>
                      <option value="ACTIVE">Active</option>
                      <option value="SUSPENDED">Suspended</option>
                      <option value="ARCHIVED">Archived</option>
                    </select>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1E2D4A] text-[10px] uppercase text-[#64748B]">
                          <th className="py-2 pr-3">Organization</th>
                          <th className="py-2 pr-3">Type</th>
                          <th className="py-2 pr-3">Primary Admin</th>
                          <th className="py-2 pr-3">Members</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E2D4A]/60">
                        {orgsData.organizations
                          .filter(o => {
                            const st = o.is_archived ? 'ARCHIVED' : (o.status || 'ACTIVE');
                            if (activeRoute === 'sa-org-archived' && st !== 'ARCHIVED') return false;
                            if (orgFilter !== 'ALL' && st !== orgFilter) return false;
                            if (orgSearch && !`${o.name} ${o.code}`.toLowerCase().includes(orgSearch.toLowerCase())) return false;
                            return true;
                          })
                          .map(o => {
                            const st = o.is_archived ? 'ARCHIVED' : (o.status || 'ACTIVE');
                            return (
                              <tr key={o.id} className="hover:bg-[#0E1626]/60">
                                <td className="py-2.5 pr-3 font-bold text-white">{o.name} <span className="text-[10px] font-mono text-[#64748B]">({o.code})</span></td>
                                <td className="py-2.5 pr-3 text-[#94A3B8]">{o.type}</td>
                                <td className="py-2.5 pr-3 text-[#CBD5E1]">{o.primary_admin_name || 'Unassigned'}</td>
                                <td className="py-2.5 pr-3 font-mono">{o.member_count || 0}</td>
                                <td className="py-2.5 pr-3 font-bold text-[#38BDF8]">{st}</td>
                                <td className="py-2.5 text-right whitespace-nowrap">
                                  <ActionMenu
                                    ariaLabel={`Actions for ${o.name}`}
                                    items={[
                                      {
                                        label: 'View Details',
                                        icon: Eye,
                                        onClick: async () => {
                                          try {
                                            setOrgDetail(await api(`/organizations/${o.id}`));
                                            setOrgDetailTab('overview');
                                          } catch (err) { setErrMsg(err.message); }
                                        }
                                      },
                                      {
                                        label: 'Edit Organization',
                                        icon: FileEdit,
                                        onClick: () => setEditOrgModal({
                                          id: o.id,
                                          name: o.name || '',
                                          code: o.code || '',
                                          type: o.type || 'COLLEGE_UNIVERSITY',
                                          contact_email: o.contact_email || '',
                                          contact_phone: o.contact_phone || '',
                                          address: o.address || '',
                                          website: o.website || ''
                                        })
                                      },
                                      {
                                        label: 'Suspend Organization',
                                        icon: PauseCircle,
                                        warning: true,
                                        hidden: st === 'SUSPENDED' || st === 'ARCHIVED',
                                        onClick: () => handleOrgStatus(o.id, 'SUSPENDED')
                                      },
                                      {
                                        label: 'Reactivate Organization',
                                        icon: RotateCcw,
                                        success: true,
                                        hidden: st !== 'SUSPENDED',
                                        onClick: () => {
                                          if (window.confirm(`Reactivate "${o.name}"?`)) handleOrgStatus(o.id, 'ACTIVE');
                                        }
                                      },
                                      {
                                        label: 'Archive Organization',
                                        icon: Archive,
                                        danger: true,
                                        hidden: st === 'ARCHIVED',
                                        onClick: () => {
                                          if (window.confirm(`Archive "${o.name}"? Existing academic records will be preserved.`)) handleOrgStatus(o.id, 'ARCHIVED');
                                        }
                                      },
                                      {
                                        label: 'Restore Organization',
                                        icon: RotateCcw,
                                        success: true,
                                        hidden: st !== 'ARCHIVED',
                                        onClick: () => {
                                          if (window.confirm(`Restore "${o.name}" from archive?`)) handleOrgStatus(o.id, 'ACTIVE');
                                        }
                                      }
                                    ]}
                                  />
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. UNIFIED GLOBAL USER DIRECTORY */}
          {activeRoute === 'sa-users' && (
            <div className="dashboard-card p-5 space-y-4">
              <div className="flex flex-wrap gap-2">
                <input type="text" placeholder="Search ID, name, email, org..." value={userFilters.search} onChange={e => setUserFilters(p => ({ ...p, search: e.target.value }))} className="input-field text-xs py-1.5 w-60" />
                <select value={userFilters.accountType} onChange={e => setUserFilters(p => ({ ...p, accountType: e.target.value }))} className="input-field text-xs py-1.5">
                  <option value="ALL">All Account Types</option>
                  <option value="INDIVIDUAL">Individual</option>
                  <option value="INSTITUTIONAL">Institutional</option>
                </select>
                <select value={userFilters.role} onChange={e => setUserFilters(p => ({ ...p, role: e.target.value }))} className="input-field text-xs py-1.5">
                  <option value="ALL">All Roles</option>
                  <option value="STUDENT">Student</option>
                  <option value="TEACHER">Teacher</option>
                  <option value="ORG_ADMIN">Org Admin</option>
                  <option value="SUPPORT">Support</option>
                  <option value="SUPER_ADMIN">Super Admin</option>
                </select>
                <select value={userFilters.status} onChange={e => setUserFilters(p => ({ ...p, status: e.target.value }))} className="input-field text-xs py-1.5">
                  <option value="ALL">All Statuses</option>
                  <option value="ACTIVE">Active</option>
                  <option value="SUSPENDED">Suspended</option>
                  <option value="LOCKED">Locked</option>
                </select>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#1E2D4A] text-[10px] uppercase text-[#64748B]">
                      <th className="py-2 pr-3">User & ID</th>
                      <th className="py-2 pr-3">Account Type</th>
                      <th className="py-2 pr-3">Role</th>
                      <th className="py-2 pr-3">Organization / Dept</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2D4A]/60">
                    {usersList.map(u => (
                      <tr key={u.id} className="hover:bg-[#0E1626]/60">
                        <td className="py-2.5 pr-3">
                          <div className="font-bold text-white">{u.name}</div>
                          <div className="text-[10px] text-[#64748B]">{u.email}</div>
                          <div className="text-[10px] font-mono text-[#475569]">{u.id}</div>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px]">{u.account_type || 'INSTITUTIONAL'}</td>
                        <td className="py-2.5 pr-3 font-bold text-[#38BDF8]">{u.role}{u.is_master_admin ? ' (MASTER)' : ''}</td>
                        <td className="py-2.5 pr-3 text-[#94A3B8]">{u.organization_name || 'Personal'} {u.department_name ? `• ${u.department_name}` : ''}</td>
                        <td className="py-2.5 pr-3 font-bold">{u.account_status || 'ACTIVE'}</td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <ActionMenu
                            ariaLabel={`Actions for ${u.name}`}
                            items={[
                              {
                                label: 'View Details',
                                icon: Eye,
                                onClick: async () => {
                                  try {
                                    setUserDetail(await api(`/users/${u.id}`));
                                    setUserDetailTab('overview');
                                  } catch (err) { setErrMsg(err.message); }
                                }
                              },
                              {
                                label: 'Send Password Reset',
                                icon: KeyRound,
                                onClick: async () => {
                                  if (!window.confirm(`Initiate a secure password reset and revoke active sessions for ${u.email}?`)) return;
                                  try {
                                    await api(`/users/${u.id}/send-reset`, { method: 'POST' });
                                    notify(`Password reset initiated for ${u.email}. Active sessions revoked.`);
                                  } catch (err) { setErrMsg(err.message); }
                                }
                              },
                              {
                                label: 'Suspend Account',
                                icon: PauseCircle,
                                warning: true,
                                hidden: (u.account_status || 'ACTIVE') !== 'ACTIVE',
                                onClick: () => handleUserAction(u.id, 'SUSPEND')
                              },
                              {
                                label: 'Reactivate Account',
                                icon: RotateCcw,
                                success: true,
                                hidden: (u.account_status || 'ACTIVE') === 'ACTIVE',
                                onClick: () => {
                                  if (window.confirm(`Reactivate account for ${u.email}?`)) handleUserAction(u.id, 'REACTIVATE');
                                }
                              },
                              {
                                label: 'Revoke Active Sessions',
                                icon: LogOut,
                                danger: true,
                                onClick: () => {
                                  if (window.confirm(`Revoke all active login sessions for ${u.email}?`)) handleUserAction(u.id, 'REVOKE_SESSIONS');
                                }
                              }
                            ]}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ADMINISTRATOR & PERMISSION MANAGEMENT */}
          {activeRoute === 'sa-admins' && (
            <div className="space-y-5">
              {isMaster && (
                <form onSubmit={handleCreateDelegatedAdmin} className="dashboard-card p-5 space-y-4">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2"><Crown size={15} className="text-[#FBBF24]" /> Create Delegated Super Admin (Master Only)</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input type="text" placeholder="Full Name *" value={newAdminForm.name} onChange={e => setNewAdminForm(p => ({ ...p, name: e.target.value }))} className="input-field text-xs py-2" required />
                    <input type="email" placeholder="Institutional Email *" value={newAdminForm.email} onChange={e => setNewAdminForm(p => ({ ...p, email: e.target.value }))} className="input-field text-xs py-2" required />
                    <input type="date" title="Optional Expiry / Review Date" value={newAdminForm.expiresAt} onChange={e => setNewAdminForm(p => ({ ...p, expiresAt: e.target.value }))} className="input-field text-xs py-2" />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {(adminsData.permissionGroups || []).map(grp => (
                      <div key={grp.group} className="p-3 rounded-xl bg-[#0B111D] border border-[#1E2D4A] space-y-1.5">
                        <div className="text-[11px] font-bold text-[#38BDF8] uppercase">{grp.group}</div>
                        {grp.permissions.map(p => (
                          <label key={p.key} className="flex items-center gap-2 text-[11px] text-[#CBD5E1]">
                            <input
                              type="checkbox"
                              checked={newAdminForm.permissions.includes(p.key)}
                              onChange={e => setNewAdminForm(prev => ({
                                ...prev,
                                permissions: e.target.checked ? [...prev.permissions, p.key] : prev.permissions.filter(x => x !== p.key)
                              }))}
                            />
                            <span>{p.label}</span>
                          </label>
                        ))}
                      </div>
                    ))}
                  </div>
                  <button type="submit" className="btn-emerald-primary text-xs py-2 px-4 font-bold">Invite Delegated Admin (Secure Setup)</button>
                </form>
              )}

              <div className="dashboard-card p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">Platform Administrators</h3>
                {adminsData.admins.map(a => {
                  let pList = [];
                  try { pList = JSON.parse(a.permissions || '[]'); } catch {}
                  return (
                    <div key={a.id} className="p-3.5 rounded-xl bg-[#0B111D] border border-[#1E2D4A] flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-bold text-white">{a.name} {a.is_master_admin ? <span className="text-[#FBBF24]">(MASTER)</span> : <span className="text-[#38BDF8]">(DELEGATED)</span>}</div>
                        <div className="text-[#64748B]">{a.email} &bull; {a.account_status || 'ACTIVE'} {a.expires_at ? `• Review: ${String(a.expires_at).slice(0, 10)}` : ''}</div>
                        <div className="text-[10px] text-[#94A3B8] mt-1 font-mono">{a.is_master_admin ? 'ALL (*)' : (pList.join(', ') || 'None')}</div>
                      </div>
                      {isMaster && !a.is_master_admin && (
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => setPermEditAdmin({ ...a, permList: pList })} className="btn-secondary text-xs py-1.5 px-3">Edit Permissions</button>
                          <button type="button" onClick={() => handleAdminStatus(a.id, a.account_status === 'SUSPENDED' ? 'REACTIVATE' : 'SUSPEND')} className="btn-secondary text-xs py-1.5 px-3">
                            {a.account_status === 'SUSPENDED' ? 'Reactivate' : 'Suspend'}
                          </button>
                          <button type="button" onClick={() => handleAdminStatus(a.id, 'REVOKE_SESSIONS')} className="btn-secondary text-xs py-1.5 px-3">Revoke Sessions</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5. PLATFORM INSIGHTS */}
          {activeRoute === 'sa-insights' && insights && (
            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 text-xs text-[#34D399]">
                Privacy Enforced: Displays aggregated platform metadata only. Confidential student answer submissions are inaccessible.
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="dashboard-card p-5 space-y-2">
                  <h3 className="text-sm font-bold text-white">Organization Usage &amp; Adoption</h3>
                  {insights.orgUsage.map(o => (
                    <div key={o.id} className="p-2.5 rounded-lg bg-[#0B111D] border border-[#1E2D4A] flex justify-between text-xs">
                      <span className="font-bold text-white">{o.name}</span>
                      <span className="text-[#94A3B8] font-mono">{o.members} users &bull; {o.quizzes} quizzes &bull; {o.attempts} attempts</span>
                    </div>
                  ))}
                </div>
                <div className="dashboard-card p-5 space-y-2">
                  <h3 className="text-sm font-bold text-white">Subject Distribution &amp; Difficulty</h3>
                  {insights.subjectDist.map(s => (
                    <div key={s.subject} className="p-2.5 rounded-lg bg-[#0B111D] border border-[#1E2D4A] flex justify-between text-xs">
                      <span className="text-[#CBD5E1]">{s.subject || 'General'}</span>
                      <span className="font-mono text-[#38BDF8]">{s.quiz_count} quizzes</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 6. PLATFORM CONFIGURATION */}
          {activeRoute === 'sa-config' && configData && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="dashboard-card p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">Global Feature Defaults</h3>
                {Object.entries(configData.globalDefaults).map(([fKey, fVal]) => (
                  <div key={fKey} className="p-3 rounded-xl bg-[#0B111D] border border-[#1E2D4A] flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-white">{fVal.label}</div>
                      <div className="text-[10px] text-[#64748B]">{fVal.securityMandatory ? 'Mandatory Security Restriction' : 'Configurable'}</div>
                    </div>
                    <button
                      type="button"
                      disabled={fVal.securityMandatory}
                      onClick={async () => {
                        await api('/config/global', { method: 'PUT', body: JSON.stringify({ key: `feature:${fKey}`, value: { enabled: !fVal.enabled } }) });
                        notify(`Global ${fKey} updated.`);
                        loadSection();
                      }}
                      className={`px-3 py-1 rounded-lg font-bold ${fVal.enabled ? 'bg-[#10B981]/15 text-[#34D399]' : 'bg-[#F43F5E]/15 text-[#F43F5E]'} disabled:opacity-50`}
                    >
                      {fVal.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                ))}
              </div>
              <div className="dashboard-card p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">Organization Feature Overrides</h3>
                <select value={selectedOverrideOrg} onChange={e => setSelectedOverrideOrg(e.target.value)} className="input-field text-xs py-2 w-full">
                  {configData.organizations.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
                {Object.entries(configData.globalDefaults).map(([fKey, fVal]) => {
                  const ov = configData.overrides.find(x => x.organization_id === selectedOverrideOrg && x.feature_key === fKey);
                  const eff = ov ? Boolean(ov.enabled) : fVal.enabled;
                  return (
                    <div key={fKey} className="p-2.5 rounded-lg bg-[#0B111D] border border-[#1E2D4A] flex items-center justify-between text-xs">
                      <span>{fVal.label} {ov ? <span className="text-[#FBBF24]">(Override)</span> : <span className="text-[#64748B]">(Default)</span>}</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api(`/config/overrides/${selectedOverrideOrg}`, { method: 'PUT', body: JSON.stringify({ featureKey: fKey, enabled: !eff }) });
                              notify('Override saved.');
                              loadSection();
                            } catch (e) { setErrMsg(e.message); }
                          }}
                          className="px-2.5 py-1 rounded bg-[#132238] text-[#38BDF8] font-bold"
                        >
                          Set {eff ? 'OFF' : 'ON'}
                        </button>
                        {ov && (
                          <button type="button" onClick={async () => { await api(`/config/overrides/${selectedOverrideOrg}/${fKey}`, { method: 'DELETE' }); loadSection(); }} className="px-2 py-1 rounded bg-[#64748B]/20 text-[#94A3B8]">Reset</button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 7. SUPPORT OPERATIONS */}
          {activeRoute === 'sa-support' && (
            <div className="space-y-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api('/support/agents', { method: 'POST', body: JSON.stringify(newAgentForm) });
                    notify('Support agent created.');
                    setNewAgentForm({ name: '', email: '' });
                    loadSection();
                  } catch (err) { setErrMsg(err.message); }
                }}
                className="dashboard-card p-4 flex flex-wrap gap-2 items-center"
              >
                <span className="text-xs font-bold text-white mr-2">Create Support Agent:</span>
                <input type="text" placeholder="Agent Name" value={newAgentForm.name} onChange={e => setNewAgentForm(p => ({ ...p, name: e.target.value }))} className="input-field text-xs py-1.5" required />
                <input type="email" placeholder="Agent Email" value={newAgentForm.email} onChange={e => setNewAgentForm(p => ({ ...p, email: e.target.value }))} className="input-field text-xs py-1.5" required />
                <button type="submit" className="btn-emerald-primary text-xs py-1.5 px-4 font-bold">Add Agent</button>
              </form>
              <div className="dashboard-card p-5 space-y-2">
                <h3 className="text-sm font-bold text-white">Support Agents ({(supportData.agents || []).length})</h3>
                {(supportData.agents || []).length === 0 ? (
                  <p className="text-xs text-[#64748B]">No support agents configured yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {supportData.agents.map(ag => (
                      <div key={ag.id} className="p-3 rounded-xl bg-[#0B111D] border border-[#1E2D4A] flex items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-bold text-white">{ag.name}</div>
                          <div className="text-[#94A3B8]">{ag.email}</div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-[#10B981]/15 text-[#34D399] font-bold text-[10px]">
                          {ag.account_status || 'ACTIVE'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="dashboard-card p-5 space-y-2">
                <h3 className="text-sm font-bold text-white">Global &amp; Institutional Tickets ({supportData.tickets.length})</h3>
                {supportData.tickets.map(t => (
                  <div key={t.id} className="p-3 rounded-xl bg-[#0B111D] border border-[#1E2D4A] flex flex-wrap justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-white">{t.subject} <span className="text-[#38BDF8]">({t.status})</span></div>
                      <div className="text-[#94A3B8]">{t.requester_name} &bull; {t.organization_name || 'Global'} &bull; Priority: {t.priority}</div>
                    </div>
                    <button type="button" onClick={async () => { await api(`/support/tickets/${t.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'RESOLVED' }) }); loadSection(); }} className="px-3 py-1 rounded bg-[#10B981]/15 text-[#34D399] font-bold h-fit">Resolve</button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 8. INFRASTRUCTURE & OPERATIONS */}
          {activeRoute === 'sa-infra' && infraData && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="dashboard-card p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white">Backups &amp; Recovery</h3>
                  <button type="button" onClick={async () => { await api('/infrastructure/backups', { method: 'POST', body: JSON.stringify({ notes: 'Console snapshot' }) }); notify('Backup created.'); loadSection(); }} className="btn-emerald-primary text-xs py-1.5 px-4 font-bold">Create Backup Snapshot</button>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {infraData.backups.map(b => (
                      <div key={b.id} className="p-2.5 rounded-lg bg-[#0B111D] border border-[#1E2D4A] text-xs flex items-center justify-between gap-2">
                        <div>
                          <div className="font-mono text-white">{b.backup_name}</div>
                          <div className="text-[10px] text-[#64748B]">{b.status} &bull; Checksum: {b.checksum}</div>
                        </div>
                        <div className="flex gap-1.5">
                          <button type="button" onClick={async () => { await api(`/infrastructure/backups/${b.id}/verify`, { method: 'POST' }); loadSection(); }} className="px-2 py-1 rounded bg-[#38BDF8]/15 text-[#38BDF8] font-bold">Verify</button>
                          {isMaster && (
                            <button type="button" onClick={async () => {
                              const c = window.prompt('Type CONFIRM_RESTORE to execute authorized recovery:');
                              if (!c) return;
                              try { await api(`/infrastructure/backups/${b.id}/restore`, { method: 'POST', body: JSON.stringify({ confirm: c }) }); notify('Recovery checkpoint executed.'); loadSection(); } catch (e) { setErrMsg(e.message); }
                            }} className="px-2 py-1 rounded bg-[#F59E0B]/15 text-[#FBBF24] font-bold">Restore</button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="dashboard-card p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white">Maintenance Mode</h3>
                  <label className="flex items-center gap-2 text-xs text-white">
                    <input type="checkbox" checked={maintDraft.enabled} onChange={e => setMaintDraft(p => ({ ...p, enabled: e.target.checked }))} />
                    Enable Platform Maintenance Mode
                  </label>
                  <input type="text" placeholder="Maintenance notice..." value={maintDraft.message} onChange={e => setMaintDraft(p => ({ ...p, message: e.target.value }))} className="input-field text-xs py-2 w-full" />
                  <button type="button" onClick={async () => { await api('/infrastructure/maintenance', { method: 'PUT', body: JSON.stringify(maintDraft) }); notify('Maintenance configuration saved.'); }} className="btn-secondary text-xs py-1.5 px-4 font-bold">Save Maintenance Setting</button>
                </div>
              </div>
            </div>
          )}

          {/* 4. ACADEMIC MANAGEMENT */}
          {activeRoute === 'sa-academics' && academicsData && (
            <SecondaryNavLayout
              title="Academic Management"
              accent="cyan"
              activeId={acadSub}
              onChange={setAcadSub}
              items={[
                { id: 'subjects', label: 'Subjects', badge: academicsData.summary?.totalSubjects },
                { id: 'topics', label: 'Topics', badge: academicsData.summary?.totalTopics },
                { id: 'structure', label: 'Academic Structure', badge: academicsData.summary?.totalDepartments },
                { id: 'config', label: 'Academic Configuration' },
                { id: 'records', label: 'Academic Records', badge: academicsData.records?.length || 0 }
              ]}
            >
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Subjects', val: academicsData.summary?.totalSubjects || 0 },
                    { label: 'Topics', val: academicsData.summary?.totalTopics || 0 },
                    { label: 'Departments', val: academicsData.summary?.totalDepartments || 0 },
                    { label: 'Classes / Sections', val: `${academicsData.summary?.totalClasses || 0} / ${academicsData.summary?.totalSections || 0}` }
                  ].map((k) => (
                    <div key={k.label} className="dashboard-card p-3.5">
                      <p className="text-[10px] font-bold uppercase text-[#94A3B8]">{k.label}</p>
                      <p className="text-xl font-black text-white mt-1">{k.val}</p>
                    </div>
                  ))}
                </div>

                {acadSub === 'subjects' && (() => {
                  const allSubs = academicsData.subjects || [];
                  const q = acadSearch.trim().toLowerCase();
                  const filteredSubs = allSubs.filter((s) => {
                    if (acadOrgFilter !== 'ALL' && s.organization_id !== acadOrgFilter) return false;
                    if (acadDeptFilter !== 'ALL' && s.department_id !== acadDeptFilter) return false;
                    if (acadStatusFilter === 'ACTIVE' && s.is_archived) return false;
                    if (acadStatusFilter === 'ARCHIVED' && !s.is_archived) return false;
                    if (q && !`${s.name} ${s.code} ${s.org_name || ''} ${s.department_name || ''}`.toLowerCase().includes(q)) return false;
                    return true;
                  });
                  const orgOptions = Array.from(new Map(allSubs.map((s) => [s.organization_id, s.org_name])).entries()).filter(([id]) => id);
                  const deptOptions = Array.from(new Map(allSubs.map((s) => [s.department_id, s.department_name])).entries()).filter(([id]) => id);

                  return (
                    <div className="space-y-3">
                      {/* Search & Filters */}
                      <div className="dashboard-card p-3.5 flex flex-wrap gap-2.5 items-center">
                        <input
                          type="text"
                          placeholder="Search subject, code, university, or department..."
                          value={acadSearch}
                          onChange={(e) => setAcadSearch(e.target.value)}
                          className="input-field text-xs py-1.5 flex-1 min-w-[200px]"
                        />
                        <select value={acadOrgFilter} onChange={(e) => setAcadOrgFilter(e.target.value)} className="input-field text-xs py-1.5">
                          <option value="ALL">All Organizations</option>
                          {orgOptions.map(([id, name]) => <option key={id} value={id}>{name || id}</option>)}
                        </select>
                        <select value={acadDeptFilter} onChange={(e) => setAcadDeptFilter(e.target.value)} className="input-field text-xs py-1.5">
                          <option value="ALL">All Departments</option>
                          {deptOptions.map(([id, name]) => <option key={id} value={id}>{name || id}</option>)}
                        </select>
                        <select value={acadStatusFilter} onChange={(e) => setAcadStatusFilter(e.target.value)} className="input-field text-xs py-1.5">
                          <option value="ALL">All Statuses</option>
                          <option value="ACTIVE">Active</option>
                          <option value="ARCHIVED">Archived</option>
                        </select>
                      </div>

                      {/* Two-Way Mapping Toggle */}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setAcadMappingMode('org_to_sub')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${acadMappingMode === 'org_to_sub' ? 'bg-[#10B981]/20 text-[#34D399] border-[#34D399]/50' : 'bg-[#0B1628] text-[#94A3B8] border-[#1E304D]'}`}
                        >
                          View: Organization &rarr; Subjects
                        </button>
                        <button
                          type="button"
                          onClick={() => setAcadMappingMode('sub_to_org')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${acadMappingMode === 'sub_to_org' ? 'bg-[#38BDF8]/20 text-[#38BDF8] border-[#38BDF8]/50' : 'bg-[#0B1628] text-[#94A3B8] border-[#1E304D]'}`}
                        >
                          View: Subject &rarr; Organizations
                        </button>
                      </div>

                      {filteredSubs.length === 0 ? (
                        <div className="dashboard-card p-8 text-center text-xs text-[#94A3B8]">No subjects found matching the selected filters.</div>
                      ) : acadMappingMode === 'org_to_sub' ? (
                        <div className="dashboard-card overflow-x-auto">
                          <table className="w-full text-xs text-left">
                            <thead className="border-b border-[#1E304D] text-[10px] uppercase text-[#94A3B8]">
                              <tr><th className="p-3">Organization</th><th className="p-3">Subject</th><th className="p-3">Code</th><th className="p-3">Department</th><th className="p-3">Status</th></tr>
                            </thead>
                            <tbody className="divide-y divide-[#1E304D]/60">
                              {filteredSubs.map((s) => (
                                <tr key={s.id} className="hover:bg-[#101E34]/60">
                                  <td className="p-3 font-semibold text-[#38BDF8]">{s.org_name || '—'}</td>
                                  <td className="p-3 font-semibold text-white">{s.name}</td>
                                  <td className="p-3 font-mono text-[#CBD5E1]">{s.code}</td>
                                  <td className="p-3 text-[#94A3B8]">{s.department_name || '—'}</td>
                                  <td className="p-3"><span className={`px-2 py-0.5 rounded text-[10px] font-bold ${s.is_archived ? 'bg-[#64748B]/20 text-[#94A3B8]' : 'bg-[#10B981]/20 text-[#34D399]'}`}>{s.is_archived ? 'ARCHIVED' : 'ACTIVE'}</span></td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {Array.from(
                            filteredSubs.reduce((acc, s) => {
                              const key = s.name;
                              if (!acc.has(key)) acc.set(key, []);
                              acc.get(key).push(s);
                              return acc;
                            }, new Map()).entries()
                          ).map(([subName, mappings]) => (
                            <div key={subName} className="dashboard-card p-4 space-y-2">
                              <div className="flex items-center justify-between">
                                <h4 className="text-xs font-bold text-white">{subName}</h4>
                                <span className="text-[10px] font-mono text-[#38BDF8]">{mappings.length} institution mapping{mappings.length === 1 ? '' : 's'}</span>
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                {mappings.map((m) => (
                                  <div key={m.id} className="p-2.5 rounded-lg bg-[#07101D] border border-[#1E304D] flex items-center justify-between text-[11px]">
                                    <div>
                                      <div className="font-semibold text-[#CBD5E1]">{m.org_name || '—'}</div>
                                      <div className="text-[10px] text-[#94A3B8]">{m.department_name || 'General Dept'} &bull; <span className="font-mono">{m.code}</span></div>
                                    </div>
                                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${m.is_archived ? 'bg-[#64748B]/20 text-[#94A3B8]' : 'bg-[#10B981]/20 text-[#34D399]'}`}>{m.is_archived ? 'ARCHIVED' : 'ACTIVE'}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {acadSub === 'topics' && (
                  <div className="dashboard-card overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="border-b border-[#1E304D] text-[10px] uppercase text-[#94A3B8]">
                        <tr><th className="p-3">Topic / Category</th><th className="p-3">Quizzes</th><th className="p-3">Questions</th></tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E304D]/60">
                        {(academicsData.topics || []).map((t) => (
                          <tr key={t.topic} className="hover:bg-[#101E34]/60">
                            <td className="p-3 font-semibold text-white">{t.topic}</td>
                            <td className="p-3 font-mono text-[#34D399]">{t.quiz_count}</td>
                            <td className="p-3 font-mono text-[#38BDF8]">{t.question_count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {acadSub === 'structure' && (
                  <div className="dashboard-card p-4 space-y-3">
                    <h3 className="text-sm font-bold text-white">Departments Across Institutions</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {(academicsData.departments || []).map((d) => (
                        <div key={d.id} className="p-3 rounded-xl bg-[#07101D] border border-[#1E304D] flex items-center justify-between">
                          <div>
                            <p className="text-xs font-bold text-white">{d.name} <span className="font-mono text-[10px] text-[#38BDF8]">({d.code})</span></p>
                            <p className="text-[11px] text-[#94A3B8]">{d.org_name}</p>
                          </div>
                          <div className="text-right text-[10px] text-[#CBD5E1] font-mono">
                            <div>{d.class_count} classes</div>
                            <div>{d.subject_count} subjects</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {acadSub === 'config' && (
                  <div className="dashboard-card p-5 space-y-3">
                    <h3 className="text-sm font-bold text-white">Academic Configuration & Active Sessions</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {(academicsData.academicYears || []).map((ay) => (
                        <div key={ay.id} className="p-3 rounded-xl bg-[#07101D] border border-[#1E304D] flex items-center justify-between">
                          <div>
                            <p className="text-xs font-bold text-white">{ay.name}</p>
                            <p className="text-[11px] text-[#94A3B8]">{ay.org_name || 'Global'}</p>
                          </div>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${ay.is_current ? 'bg-[#10B981]/20 text-[#34D399]' : 'bg-[#1E304D] text-[#94A3B8]'}`}>
                            {ay.is_current ? 'CURRENT' : 'HISTORICAL'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {acadSub === 'records' && (
                  <div className="dashboard-card overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="border-b border-[#1E304D] text-[10px] uppercase text-[#94A3B8]">
                        <tr><th className="p-3">Organization</th><th className="p-3">Depts</th><th className="p-3">Classes</th><th className="p-3">Subjects</th><th className="p-3">Quizzes</th><th className="p-3">Students</th></tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E304D]/60">
                        {(academicsData.records || []).map((r) => (
                          <tr key={r.org_id} className="hover:bg-[#101E34]/60">
                            <td className="p-3 font-semibold text-white">{r.org_name}</td>
                            <td className="p-3 font-mono">{r.departments}</td>
                            <td className="p-3 font-mono">{r.classes}</td>
                            <td className="p-3 font-mono">{r.subjects}</td>
                            <td className="p-3 font-mono text-[#34D399]">{r.quizzes}</td>
                            <td className="p-3 font-mono text-[#38BDF8]">{r.students}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </SecondaryNavLayout>
          )}

          {/* 5. QUIZ & CONTENT OVERSIGHT (METADATA ONLY — NO ANSWER KEYS) */}
          {activeRoute === 'sa-quizzes' && quizzesData && (
            <SecondaryNavLayout
              title="Quiz & Content Oversight"
              accent="amber"
              activeId={quizSub}
              onChange={setQuizSub}
              items={[
                { id: 'all', label: 'All Quizzes', badge: quizzesData.summary?.total },
                { id: 'active', label: 'Active Quizzes', badge: quizzesData.summary?.published },
                { id: 'completed', label: 'Completed Quizzes', badge: (quizzesData.quizzes || []).filter(q => Number(q.attempt_count || 0) > 0).length },
                { id: 'drafts', label: 'Drafts', badge: quizzesData.summary?.draft },
                { id: 'config', label: 'Quiz Configuration' },
                { id: 'quality', label: 'Content Quality', badge: quizzesData.summary?.flaggedForQuality },
                { id: 'reports', label: 'Quiz Reports' }
              ]}
            >
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs text-[#FDE68A] flex items-center gap-2">
                  <Lock size={14} className="shrink-0" />
                  <span>{quizzesData.confidentialityNotice}</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Total Quizzes', val: quizzesData.summary?.total || 0 },
                    { label: 'Published', val: quizzesData.summary?.published || 0 },
                    { label: 'Drafts', val: quizzesData.summary?.draft || 0 },
                    { label: 'Quality Flags', val: quizzesData.summary?.flaggedForQuality || 0 }
                  ].map((k) => (
                    <div key={k.label} className="dashboard-card p-3.5">
                      <p className="text-[10px] font-bold uppercase text-[#94A3B8]">{k.label}</p>
                      <p className="text-xl font-black text-white mt-1">{k.val}</p>
                    </div>
                  ))}
                </div>

                {(quizSub === 'all' || quizSub === 'active' || quizSub === 'completed' || quizSub === 'drafts' || quizSub === 'reports') && (() => {
                  const rows = (quizzesData.quizzes || []).filter((q) => {
                    const st = String(q.status || '').toUpperCase();
                    if (quizSub === 'active') return st === 'PUBLISHED';
                    if (quizSub === 'completed') return Number(q.attempt_count || 0) > 0;
                    if (quizSub === 'drafts') return st === 'DRAFT';
                    return true;
                  });
                  return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-2 items-center">
                      <input
                        type="text"
                        placeholder="Search quiz title or category..."
                        value={quizSearch}
                        onChange={(e) => setQuizSearch(e.target.value)}
                        className="input-field text-xs py-1.5 flex-1 min-w-[200px]"
                      />
                      <button type="button" onClick={loadSection} className="btn-secondary text-xs py-1.5 px-3">Filter</button>
                    </div>
                    {rows.length === 0 ? (
                      <div className="dashboard-card p-8 text-center text-xs text-[#94A3B8]">
                        {quizSub === 'reports' ? 'No quiz reports available.' : 'No quizzes found in this category.'}
                      </div>
                    ) : (
                    <div className="dashboard-card overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="border-b border-[#1E304D] text-[10px] uppercase text-[#94A3B8]">
                          <tr><th className="p-3">Quiz Title</th><th className="p-3">Category</th><th className="p-3">Organization</th><th className="p-3">Status</th><th className="p-3">Qs</th><th className="p-3">Attempts</th><th className="p-3">Avg %</th></tr>
                        </thead>
                        <tbody className="divide-y divide-[#1E304D]/60">
                          {rows.map((q) => (
                            <tr key={q.id} className="hover:bg-[#101E34]/60">
                              <td className="p-3 font-semibold text-white">{q.title}</td>
                              <td className="p-3 text-[#CBD5E1]">{q.category}</td>
                              <td className="p-3 text-[#94A3B8]">{q.org_name || 'Individual'}</td>
                              <td className="p-3"><span className={`px-2 py-0.5 rounded text-[10px] font-bold ${q.status === 'PUBLISHED' ? 'bg-[#10B981]/20 text-[#34D399]' : 'bg-[#F59E0B]/20 text-[#FBBF24]'}`}>{q.status}</span></td>
                              <td className="p-3 font-mono">{q.question_count}</td>
                              <td className="p-3 font-mono text-[#38BDF8]">{q.attempt_count}</td>
                              <td className="p-3 font-mono text-[#34D399]">{q.avg_score_pct !== null && q.avg_score_pct !== undefined ? `${q.avg_score_pct}%` : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    )}
                  </div>
                  );
                })()}

                {quizSub === 'quality' && (
                  <div className="dashboard-card overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="border-b border-[#1E304D] text-[10px] uppercase text-[#94A3B8]">
                        <tr><th className="p-3">Quiz Title</th><th className="p-3">Organization</th><th className="p-3">Status</th><th className="p-3">Questions</th><th className="p-3">Quality Flag</th></tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E304D]/60">
                        {(quizzesData.qualityFlags || []).length === 0 ? (
                          <tr><td colSpan={5} className="p-6 text-center text-[#94A3B8]">No content quality issues detected.</td></tr>
                        ) : (quizzesData.qualityFlags || []).map((f) => (
                          <tr key={f.id}>
                            <td className="p-3 font-semibold text-white">{f.title}</td>
                            <td className="p-3 text-[#94A3B8]">{f.org_name || 'Individual'}</td>
                            <td className="p-3">{f.status}</td>
                            <td className="p-3 font-mono">{f.question_count}</td>
                            <td className="p-3"><span className="px-2 py-0.5 rounded bg-[#F43F5E]/20 text-[#F43F5E] text-[10px] font-bold">{f.quality_flag}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {quizSub === 'config' && (
                  <div className="dashboard-card p-5 space-y-2 text-xs text-[#CBD5E1]">
                    <h3 className="text-sm font-bold text-white">Global Quiz Policy & Oversight Rules</h3>
                    <p>• Super Admin can inspect quiz metadata, attempt volume, and content quality flags only.</p>
                    <p>• Confidential answer keys and raw student submission texts remain strictly hidden.</p>
                    <p>• Configure platform feature toggles under <button type="button" onClick={() => setActiveRoute('sa-config')} className="text-[#34D399] underline font-semibold">Platform Settings</button>.</p>
                  </div>
                )}
              </div>
            </SecondaryNavLayout>
          )}

          {/* 9. SECURITY & AUDIT */}
          {activeRoute === 'sa-security' && (
            <SecondaryNavLayout
              title="Audit Logs (Append-Only)"
              accent="amber"
              activeId={auditSub}
              onChange={(cat) => setAuditSub(cat)}
              items={[
                { id: 'ALL', label: 'All Activity', badge: auditLogsData.length },
                { id: 'ORGANIZATION', label: 'Organization Changes' },
                { id: 'USER', label: 'User Changes' },
                { id: 'ACADEMIC', label: 'Academic Changes' },
                { id: 'PERMISSION', label: 'Permission Changes' },
                { id: 'SECURITY', label: 'Security Events' }
              ]}
            >
            <div className="space-y-4">
              <div className="dashboard-card p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">Filtered Append-Only Audit Trail ({auditSub})</h3>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30">IMMUTABLE</span>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#1E304D]/60">
                  {auditLogsData.length === 0 ? (
                    <p className="text-xs text-[#94A3B8] py-4 text-center">No audit entries in this category.</p>
                  ) : auditLogsData.map((l) => (
                    <div key={l.id} className="py-2 text-xs flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] text-[#FBBF24] font-bold">{l.action}</span>
                        <p className="text-[#CBD5E1] truncate">{l.details}</p>
                        <p className="text-[10px] text-[#64748B]">{l.actor_name || l.actor_email || l.actor_role} {l.org_name ? `• ${l.org_name}` : ''}</p>
                      </div>
                      <span className="text-[10px] text-[#64748B] shrink-0">{new Date(l.created_at).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await api('/security/incidents', { method: 'POST', body: JSON.stringify(incidentForm) });
                  notify('Security incident logged.');
                  setIncidentForm({ title: '', severity: 'MEDIUM', description: '' });
                  loadSection();
                }}
                className="dashboard-card p-4 flex flex-wrap gap-2 items-center"
              >
                <input type="text" placeholder="Incident Title" value={incidentForm.title} onChange={e => setIncidentForm(p => ({ ...p, title: e.target.value }))} className="input-field text-xs py-1.5" required />
                <select value={incidentForm.severity} onChange={e => setIncidentForm(p => ({ ...p, severity: e.target.value }))} className="input-field text-xs py-1.5">
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
                <input type="text" placeholder="Description" value={incidentForm.description} onChange={e => setIncidentForm(p => ({ ...p, description: e.target.value }))} className="input-field text-xs py-1.5 flex-1" required />
                <button type="submit" className="btn-emerald-primary text-xs py-1.5 px-4 font-bold">Log Incident</button>
              </form>
              <div className="dashboard-card p-5 space-y-2">
                <h3 className="text-sm font-bold text-white">Security Incidents ({(securityData.incidents || []).length})</h3>
                {(securityData.incidents || []).length === 0 ? (
                  <p className="text-xs text-[#64748B]">No security incidents recorded.</p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {securityData.incidents.map(inc => (
                      <div key={inc.id} className="p-3 rounded-xl bg-[#0B111D] border border-[#1E2D4A] flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-bold text-white">
                            {inc.title} <span className="text-[#F43F5E]">[{inc.severity}]</span> <span className="text-[#38BDF8]">({inc.status})</span>
                          </div>
                          <div className="text-[#94A3B8]">{inc.description}</div>
                        </div>
                        {inc.status !== 'RESOLVED' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await api(`/security/incidents/${inc.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'RESOLVED' }) });
                              notify('Security incident resolved.');
                              loadSection();
                            }}
                            className="px-3 py-1 rounded bg-[#10B981]/15 text-[#34D399] font-bold h-fit"
                          >
                            Resolve
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="dashboard-card p-5 space-y-2">
                <h3 className="text-sm font-bold text-white">Immutable Global Audit Logs ({securityData.logs.length})</h3>
                <div className="max-h-96 overflow-y-auto space-y-1.5">
                  {securityData.logs.map(l => (
                    <div key={l.id} className="p-2.5 rounded-lg bg-[#0B111D] border border-[#1E2D4A] text-xs flex justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#38BDF8]">{l.action}</span> &bull; <span className="text-white">{l.actor_email || l.user_id}</span>
                        <div className="text-[#94A3B8]">{l.details} {l.reason ? `(Reason: ${l.reason})` : ''}</div>
                      </div>
                      <span className="text-[10px] text-[#64748B] shrink-0">{new Date(l.created_at).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            </SecondaryNavLayout>
          )}

          {/* 12. GLOBAL ANNOUNCEMENT MANAGER */}
          {activeRoute === 'sa-announcements' && (
            <div className="space-y-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await api('/announcements', { method: 'POST', body: JSON.stringify(annForm) });
                  notify('Announcement saved.');
                  setAnnForm({ title: '', body: '', status: 'PUBLISHED', isUrgent: false, targetRoles: ['ALL'], scheduledAt: '', expiresAt: '' });
                  loadSection();
                }}
                className="dashboard-card p-5 space-y-3"
              >
                <h3 className="text-sm font-bold text-white">Global Announcement Manager</h3>
                <input type="text" placeholder="Announcement Title *" value={annForm.title} onChange={e => setAnnForm(p => ({ ...p, title: e.target.value }))} className="input-field text-xs py-2 w-full" required />
                <textarea rows={2} placeholder="Announcement Body *" value={annForm.body} onChange={e => setAnnForm(p => ({ ...p, body: e.target.value }))} className="input-field text-xs py-2 w-full" required />
                <div className="flex flex-wrap gap-3 items-center">
                  <select value={annForm.status} onChange={e => setAnnForm(p => ({ ...p, status: e.target.value }))} className="input-field text-xs py-1.5">
                    <option value="PUBLISHED">Publish Immediately</option>
                    <option value="DRAFT">Save as Draft</option>
                    <option value="SCHEDULED">Schedule</option>
                  </select>
                  <label className="flex items-center gap-1.5 text-xs text-[#FBBF24]">
                    <input type="checkbox" checked={annForm.isUrgent} onChange={e => setAnnForm(p => ({ ...p, isUrgent: e.target.checked }))} />
                    Urgent Notice
                  </label>
                  <button type="submit" className="btn-emerald-primary text-xs py-1.5 px-4 font-bold">Save Announcement</button>
                </div>
              </form>
              <div className="dashboard-card p-5 space-y-2">
                {announcements.map(a => (
                  <div key={a.id} className="p-3 rounded-xl bg-[#0B111D] border border-[#1E2D4A] text-xs flex justify-between gap-2">
                    <div>
                      <span className="font-bold text-white">{a.title}</span> <span className="text-[#38BDF8]">({a.status || 'PUBLISHED'})</span>
                      <p className="text-[#94A3B8]">{a.body}</p>
                    </div>
                    {a.status === 'DRAFT' && (
                      <button type="button" onClick={async () => { await api(`/announcements/${a.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'PUBLISHED' }) }); loadSection(); }} className="px-2.5 py-1 rounded bg-[#10B981]/15 text-[#34D399] font-bold h-fit">Publish</button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* ORGANIZATION DETAIL 7-TAB MODAL */}
      {orgDetail && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl bg-[#0B111D] border border-[#1E2D4A] p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-[#1E2D4A] pb-3">
              <h3 className="text-lg font-bold text-white">{orgDetail.organization.name}</h3>
              <button type="button" onClick={() => setOrgDetail(null)}><X size={18} className="text-[#94A3B8]" /></button>
            </div>
            <SaSubTabs
              tabs={['overview', 'institutional', 'admins', 'usage', 'features', 'verification', 'audit'].map((t) => ({
                id: t,
                label: t.charAt(0).toUpperCase() + t.slice(1)
              }))}
              activeId={orgDetailTab}
              onChange={(t) => setOrgDetailTab(t)}
            />
            <div className="text-xs text-[#CBD5E1] space-y-2">
              {orgDetailTab === 'overview' && <p>Code: {orgDetail.organization.code} &bull; Status: {orgDetail.organization.status || 'ACTIVE'} &bull; Members: {orgDetail.memberCounts?.total || 0}</p>}
              {orgDetailTab === 'institutional' && <p>Type: {orgDetail.organization.type} &bull; Dept Term: {orgDetail.organization.dept_term} &bull; Class Term: {orgDetail.organization.class_term}</p>}
              {orgDetailTab === 'admins' && orgDetail.admins.map(a => <div key={a.id}>{a.name} ({a.email}) — {a.role}</div>)}
              {orgDetailTab === 'usage' && <p>Quizzes: {orgDetail.usage?.quizzes || 0} &bull; Attempts: {orgDetail.usage?.attempts || 0}</p>}
              {orgDetailTab === 'features' && (orgDetail.overrides.length === 0 ? <p>Using global defaults.</p> : orgDetail.overrides.map(ov => <div key={ov.id}>{ov.feature_key}: {ov.enabled ? 'ON' : 'OFF'}</div>))}
              {orgDetailTab === 'verification' && <p>Created: {orgDetail.organization.created_at}</p>}
              {orgDetailTab === 'audit' && orgDetail.audits.map(au => <div key={au.id}>{au.action} — {au.details}</div>)}
            </div>
          </div>
        </div>
      )}

      {/* USER DETAIL 6-TAB MODAL */}
      {userDetail && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-[#0B111D] border border-[#1E2D4A] p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-[#1E2D4A] pb-3">
              <h3 className="text-lg font-bold text-white">{userDetail.user.name}</h3>
              <button type="button" onClick={() => setUserDetail(null)}><X size={18} className="text-[#94A3B8]" /></button>
            </div>
            <SaSubTabs
              tabs={['overview', 'identity', 'membership', 'activity', 'sessions', 'audit'].map((t) => ({
                id: t,
                label: t.charAt(0).toUpperCase() + t.slice(1)
              }))}
              activeId={userDetailTab}
              onChange={(t) => setUserDetailTab(t)}
            />
            <div className="text-xs text-[#CBD5E1] space-y-2">
              {userDetailTab === 'overview' && <p>{userDetail.user.email} &bull; {userDetail.user.role} &bull; Status: {userDetail.user.account_status || 'ACTIVE'}</p>}
              {userDetailTab === 'identity' && <p>Account Type: {userDetail.user.account_type} &bull; Verified: {userDetail.user.is_verified ? 'Yes' : 'No'}</p>}
              {userDetailTab === 'membership' && <p>{userDetail.user.organization_name || 'Personal'} {userDetail.enrollment ? `• ${userDetail.enrollment.department_name} / ${userDetail.enrollment.section_name}` : ''}</p>}
              {userDetailTab === 'activity' && <p>Attempts: {userDetail.activityCounts?.attempts_count || 0} &bull; Created Quizzes: {userDetail.activityCounts?.created_quizzes_count || 0}</p>}
              {userDetailTab === 'sessions' && userDetail.sessions.map(s => <div key={s.id}>Session {s.id.slice(0, 8)} — {s.revoked_at ? 'Revoked' : 'Active'}</div>)}
              {userDetailTab === 'audit' && userDetail.adminHistory.map(h => <div key={h.id}>{h.action} — {h.details}</div>)}
            </div>
          </div>
        </div>
      )}

      {/* DELEGATED ADMIN PERMISSIONS MODAL */}
      {permEditAdmin && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#0B111D] border border-[#1E2D4A] p-6 space-y-4">
            <h3 className="text-sm font-bold text-white">Delegated Permissions: {permEditAdmin.name}</h3>
            <div className="flex flex-wrap gap-2 max-h-60 overflow-y-auto">
              {adminsData.availablePermissions.map(p => (
                <label key={p} className="flex items-center gap-1.5 text-[11px] bg-[#0E1626] px-2.5 py-1 rounded border border-[#1E2D4A]">
                  <input
                    type="checkbox"
                    checked={permEditAdmin.permList.includes(p)}
                    onChange={e => setPermEditAdmin(prev => ({
                      ...prev,
                      permList: e.target.checked ? [...prev.permList, p] : prev.permList.filter(x => x !== p)
                    }))}
                  />
                  {p}
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPermEditAdmin(null)} className="btn-secondary text-xs py-1.5 px-3">Cancel</button>
              <button type="button" onClick={handleSaveAdminPerms} className="btn-emerald-primary text-xs py-1.5 px-4 font-bold">Save Permissions</button>
            </div>
          </div>
        </div>
      )}

      {/* MOBILE "MORE" QUICK DRAWER */}
      {mobileMoreOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-black/70 flex items-end" onClick={() => setMobileMoreOpen(false)}>
          <div className="w-full rounded-t-2xl bg-[#0B1628] border-t border-[#1E304D] p-4 space-y-2" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-2 border-b border-[#1E304D]">
              <span className="text-xs font-bold uppercase tracking-wider text-[#94A3B8]">Platform Console Sections</span>
              <button type="button" onClick={() => setMobileMoreOpen(false)} className="text-[#94A3B8]"><X size={16} /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'sa-admins', label: 'Admins & Perms', icon: Crown },
                { id: 'sa-insights', label: 'Platform Insights', icon: BarChart3 },
                { id: 'sa-config', label: 'Configuration', icon: Sliders },
                { id: 'sa-support', label: 'Support Ops', icon: LifeBuoy },
                { id: 'sa-infra', label: 'Infrastructure', icon: Server },
                { id: 'sa-announcements', label: 'Announcements', icon: Megaphone }
              ].map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => { setActiveRoute(item.id); setMobileMoreOpen(false); }}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold ${
                      active ? 'bg-[#34D399]/15 border-[#34D399]/40 text-[#34D399]' : 'bg-[#101E34] border-[#1E304D] text-[#CBD5E1]'
                    }`}
                  >
                    <Icon size={14} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav
        aria-label="Super Admin mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#0B1628]/95 backdrop-blur border-t border-[#1E304D] grid grid-cols-5"
      >
        {[
          { id: 'sa-dashboard', label: 'Console', icon: LayoutDashboard, match: (r) => r === 'sa-dashboard' || r === 'admin-dashboard' },
          { id: 'sa-orgs', label: 'Orgs', icon: Building2, match: (r) => r.startsWith('sa-org') },
          { id: 'sa-users', label: 'Users', icon: Users, match: (r) => r === 'sa-users' },
          { id: 'sa-security', label: 'Security', icon: ShieldAlert, match: (r) => r === 'sa-security' }
        ].map((item) => {
          const Icon = item.icon;
          const active = item.match(activeRoute);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveRoute(item.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-bold ${
                active ? 'text-[#34D399]' : 'text-[#94A3B8]'
              }`}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen((v) => !v)}
          className={`flex flex-col items-center justify-center gap-1 text-[10px] font-bold ${
            ['sa-admins', 'sa-insights', 'sa-config', 'sa-support', 'sa-infra', 'sa-announcements'].includes(activeRoute)
              ? 'text-[#34D399]'
              : 'text-[#94A3B8]'
          }`}
        >
          <Sliders size={18} />
          <span>More</span>
        </button>
      </nav>
      {/* Edit Organization Modal */}
      {editOrgModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api(`/organizations/${editOrgModal.id}`, {
                  method: 'PUT',
                  body: JSON.stringify(editOrgModal)
                });
                notify(`Organization "${editOrgModal.name}" updated.`);
                setEditOrgModal(null);
                loadSection();
              } catch (err) {
                setErrMsg(err.message);
              }
            }}
            className="w-full max-w-lg rounded-2xl bg-[#0B1628] border border-[#2E4468] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Edit Organization</h3>
              <button type="button" onClick={() => setEditOrgModal(null)} className="text-[#94A3B8] hover:text-white"><X size={16} /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input type="text" required placeholder="Organization Name" value={editOrgModal.name} onChange={e => setEditOrgModal(p => ({ ...p, name: e.target.value }))} className="input-field text-xs py-2" />
              <input type="text" required placeholder="Code" value={editOrgModal.code} onChange={e => setEditOrgModal(p => ({ ...p, code: e.target.value }))} className="input-field text-xs py-2" />
              <select value={editOrgModal.type} onChange={e => setEditOrgModal(p => ({ ...p, type: e.target.value }))} className="input-field text-xs py-2">
                <option value="COLLEGE_UNIVERSITY">College / University</option>
                <option value="SCHOOL">School</option>
                <option value="COACHING">Coaching / Training Institute</option>
                <option value="CORPORATE">Corporate Organization</option>
              </select>
              <input type="email" placeholder="Official Email" value={editOrgModal.contact_email} onChange={e => setEditOrgModal(p => ({ ...p, contact_email: e.target.value }))} className="input-field text-xs py-2" />
              <input type="text" placeholder="Contact Number" value={editOrgModal.contact_phone} onChange={e => setEditOrgModal(p => ({ ...p, contact_phone: e.target.value }))} className="input-field text-xs py-2" />
              <input type="text" placeholder="Website" value={editOrgModal.website} onChange={e => setEditOrgModal(p => ({ ...p, website: e.target.value }))} className="input-field text-xs py-2" />
              <input type="text" placeholder="Address" value={editOrgModal.address} onChange={e => setEditOrgModal(p => ({ ...p, address: e.target.value }))} className="input-field text-xs py-2 sm:col-span-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditOrgModal(null)} className="btn-secondary text-xs py-2 px-4">Cancel</button>
              <button type="submit" className="btn-emerald-primary text-xs py-2 px-5 font-bold">Save Changes</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
