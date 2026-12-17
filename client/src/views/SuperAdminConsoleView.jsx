import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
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

export default function SuperAdminConsoleView({ activeRoute = 'sa-dashboard', setActiveRoute }) {
  const { accessToken, user, setSession } = useAuth();
  const isMaster = Boolean(user?.isMasterAdmin);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  // Module data states
  const [dashboard, setDashboard] = useState(null);
  const [orgsData, setOrgsData] = useState({ organizations: [], requests: [] });
  const [orgFilter, setOrgFilter] = useState('ALL');
  const [orgSearch, setOrgSearch] = useState('');
  const [orgDetail, setOrgDetail] = useState(null);
  const [orgDetailTab, setOrgDetailTab] = useState('overview');
  const [manualOrgForm, setManualOrgForm] = useState({ name: '', code: '', type: 'COLLEGE', adminName: '', adminEmail: '', adminPassword: 'Password123!' });

  const [usersList, setUsersList] = useState([]);
  const [userFilters, setUserFilters] = useState({ accountType: 'ALL', orgId: 'ALL', role: 'ALL', status: 'ALL', search: '' });
  const [userDetail, setUserDetail] = useState(null);
  const [userDetailTab, setUserDetailTab] = useState('overview');

  const [adminsData, setAdminsData] = useState({ admins: [], availablePermissions: [] });
  const [newAdminForm, setNewAdminForm] = useState({ name: '', email: '', password: 'Password123!', permissions: ['sa:dashboard:view'] });
  const [permEditAdmin, setPermEditAdmin] = useState(null);

  const [insights, setInsights] = useState(null);
  const [configData, setConfigData] = useState(null);
  const [selectedOverrideOrg, setSelectedOverrideOrg] = useState('');

  const [supportData, setSupportData] = useState({ tickets: [], agents: [] });
  const [newAgentForm, setNewAgentForm] = useState({ name: '', email: '', password: 'Password123!' });

  const [infraData, setInfraData] = useState(null);
  const [maintDraft, setMaintDraft] = useState({ enabled: false, message: '' });
  const [restoreConfirm, setRestoreConfirm] = useState('');

  const [securityData, setSecurityData] = useState({ logs: [], incidents: [], activeSessions: [] });
  const [incidentForm, setIncidentForm] = useState({ title: '', severity: 'MEDIUM', description: '' });

  const [interventionsData, setInterventionsData] = useState({ interventions: [], organizations: [] });
  const [intForm, setIntForm] = useState({ organizationId: '', category: 'IDENTITY_ENROLLMENT', targetId: '', fieldName: 'roll_number', newValue: '', reason: '' });
  const [intRecords, setIntRecords] = useState([]);

  const [impersonationList, setImpersonationList] = useState([]);
  const [impForm, setImpForm] = useState({ targetUserId: '', reason: '', durationMinutes: 30 });

  const [announcements, setAnnouncements] = useState([]);
  const [annForm, setAnnForm] = useState({ title: '', body: '', status: 'PUBLISHED', isUrgent: false, targetRoles: ['ALL'], scheduledAt: '', expiresAt: '' });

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
      } else if (activeRoute === 'sa-admins') {
        const d = await api('/admins');
        setAdminsData(d);
      } else if (activeRoute === 'sa-insights') {
        const d = await api('/insights');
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
        const d = await api('/security/audit');
        setSecurityData(d);
      } else if (activeRoute === 'sa-interventions') {
        const d = await api('/interventions');
        setInterventionsData(d);
      } else if (activeRoute === 'sa-impersonation') {
        const [imp, uData] = await Promise.all([api('/impersonation'), api('/users')]);
        setImpersonationList(imp.requests || []);
        setUsersList(uData.users || []);
      } else if (activeRoute === 'sa-announcements') {
        const d = await api('/announcements');
        setAnnouncements(d.announcements || []);
      }
    } catch (err) {
      setErrMsg(err.message);
    } finally {
      setLoading(false);
    }
  }, [accessToken, activeRoute, api, userFilters, selectedOverrideOrg]);

  useEffect(() => {
    loadSection();
  }, [loadSection]);

  useEffect(() => {
    if (activeRoute === 'sa-interventions' && intForm.organizationId) {
      api(`/interventions/records?organizationId=${encodeURIComponent(intForm.organizationId)}&category=${encodeURIComponent(intForm.category)}`)
        .then(d => setIntRecords(d.records || []))
        .catch(() => setIntRecords([]));
    }
  }, [activeRoute, intForm.organizationId, intForm.category, api]);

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

  const handleOrgDecision = async (reqId, decision) => {
    const notes = decision === 'APPROVE' ? 'Approved by Super Admin' : (window.prompt(`Notes / Reason for ${decision}:`) || '');
    try {
      await api(`/organizations/requests/${reqId}/decision`, { method: 'POST', body: JSON.stringify({ decision, notes }) });
      notify(`Registration request: ${decision}.`);
      loadSection();
    } catch (e) { setErrMsg(e.message); }
  };

  const handleCreateManualOrg = async (e) => {
    e.preventDefault();
    try {
      await api('/organizations/manual', { method: 'POST', body: JSON.stringify(manualOrgForm) });
      notify('Organization created and initial Org Admin activated.');
      setManualOrgForm({ name: '', code: '', type: 'COLLEGE', adminName: '', adminEmail: '', adminPassword: 'Password123!' });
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
      await api('/admins', { method: 'POST', body: JSON.stringify(newAdminForm) });
      notify('Delegated Super Admin created.');
      setNewAdminForm({ name: '', email: '', password: 'Password123!', permissions: ['sa:dashboard:view'] });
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

  const handleStartImpersonation = async (impId) => {
    try {
      const d = await api(`/impersonation/${impId}/start`, { method: 'POST' });
      localStorage.setItem('qubeix_admin_restore_token', accessToken);
      localStorage.setItem('qubeix_admin_restore_user', JSON.stringify(user));
      setSession(d.accessToken, null, { ...d.targetUser, impersonationSessionId: d.impersonationSessionId });
      setActiveRoute(d.targetUser.role === 'TEACHER' ? 'creator-dashboard' : 'learner-dashboard');
    } catch (e) { setErrMsg(e.message); }
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto space-y-6 pb-16">
      {/* Header */}
      <div className="pb-4 border-b border-[#1E2D4A] flex flex-wrap items-center justify-between gap-3">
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
            {activeRoute === 'sa-dashboard' || activeRoute === 'admin-dashboard' ? 'Platform Command Center' :
             activeRoute.startsWith('sa-org') ? 'Organization Management' :
             activeRoute === 'sa-users' ? 'Unified Global User Directory' :
             activeRoute === 'sa-admins' ? 'Administrator & Permission Management' :
             activeRoute === 'sa-insights' ? 'Platform Insights (Aggregated Metadata)' :
             activeRoute === 'sa-config' ? 'Platform Configuration & Organization Overrides' :
             activeRoute === 'sa-support' ? 'Support Operations' :
             activeRoute === 'sa-infra' ? 'Infrastructure, Backups & Maintenance' :
             activeRoute === 'sa-security' ? 'Security Incidents & Global Audit' :
             activeRoute === 'sa-interventions' ? 'Academic Record Intervention' :
             activeRoute === 'sa-impersonation' ? 'User-Consent Assisted Access' :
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
                <div className="dashboard-card p-4 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase text-[#64748B]">A. Organizations</span>
                  <div className="text-2xl font-black text-white">{dashboard.organizations.total}</div>
                  <div className="text-[11px] text-[#94A3B8] flex flex-wrap gap-2">
                    <span className="text-[#34D399]">{dashboard.organizations.active} Active</span>
                    <span className="text-[#FBBF24]">{dashboard.organizations.pendingApprovals} Pending</span>
                    <span className="text-[#F43F5E]">{dashboard.organizations.suspended} Suspended</span>
                  </div>
                </div>
                <div className="dashboard-card p-4 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase text-[#64748B]">B. Global Users</span>
                  <div className="text-2xl font-black text-white">{dashboard.users.total}</div>
                  <div className="text-[11px] text-[#94A3B8] flex flex-wrap gap-2">
                    <span className="text-[#38BDF8]">{dashboard.users.institutional} Institutional</span>
                    <span>{dashboard.users.individual} Individual</span>
                    <span className="text-[#34D399]">{dashboard.users.verified} Verified</span>
                  </div>
                </div>
                <div className="dashboard-card p-4 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase text-[#64748B]">C. Platform Usage</span>
                  <div className="text-2xl font-black text-white">{dashboard.usage.totalAttempts} Attempts</div>
                  <div className="text-[11px] text-[#94A3B8]">
                    {dashboard.usage.totalAssessments} Assessments &bull; DAU: {dashboard.usage.dau} &bull; MAU: {dashboard.usage.mau}
                  </div>
                </div>
                <div className="dashboard-card p-4 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase text-[#64748B]">D. Infrastructure Health</span>
                  <div className="text-2xl font-black text-[#34D399]">{dashboard.infrastructure.status}</div>
                  <div className="text-[11px] text-[#94A3B8] font-mono">
                    DB: {dashboard.infrastructure.dbLatencyMs}ms &bull; RAM: {dashboard.infrastructure.memoryMb}MB &bull; Escalations: {dashboard.openEscalations}
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="dashboard-card p-4 flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-bold text-[#94A3B8] mr-2">Quick Actions:</span>
                <button type="button" onClick={() => setActiveRoute('sa-org-manual')} className="btn-emerald-primary text-xs py-1.5 px-3">Register Organization</button>
                <button type="button" onClick={() => setActiveRoute('sa-org-approvals')} className="btn-secondary text-xs py-1.5 px-3">Pending Approvals ({dashboard.organizations.pendingApprovals})</button>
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
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'sa-orgs', label: 'All Organizations' },
                  { id: 'sa-org-approvals', label: `Pending Approvals (${orgsData.requests.filter(r => r.status === 'PENDING').length})` },
                  { id: 'sa-org-manual', label: 'Manual Registration' },
                  { id: 'sa-org-archived', label: 'Archived Organizations' }
                ].map(t => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveRoute(t.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold ${activeRoute === t.id ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/40' : 'bg-[#0B111D] text-[#94A3B8] border border-[#1E2D4A]'}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {activeRoute === 'sa-org-manual' && (
                <form onSubmit={handleCreateManualOrg} className="dashboard-card p-6 space-y-4 max-w-2xl">
                  <h3 className="text-sm font-bold text-white">Manual Organization Registration</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input type="text" placeholder="Organization Name *" value={manualOrgForm.name} onChange={e => setManualOrgForm(p => ({ ...p, name: e.target.value }))} className="input-field text-xs py-2" required />
                    <input type="text" placeholder="Code (e.g. MIT-2026) *" value={manualOrgForm.code} onChange={e => setManualOrgForm(p => ({ ...p, code: e.target.value }))} className="input-field text-xs py-2" required />
                    <select value={manualOrgForm.type} onChange={e => setManualOrgForm(p => ({ ...p, type: e.target.value }))} className="input-field text-xs py-2">
                      <option value="COLLEGE">College / University</option>
                      <option value="SCHOOL">School</option>
                      <option value="INSTITUTE">Coaching / Training Institute</option>
                      <option value="CORPORATE">Corporate Organization</option>
                    </select>
                    <input type="text" placeholder="Initial Org Admin Name *" value={manualOrgForm.adminName} onChange={e => setManualOrgForm(p => ({ ...p, adminName: e.target.value }))} className="input-field text-xs py-2" required />
                    <input type="email" placeholder="Org Admin Email *" value={manualOrgForm.adminEmail} onChange={e => setManualOrgForm(p => ({ ...p, adminEmail: e.target.value }))} className="input-field text-xs py-2" required />
                    <input type="text" placeholder="Initial Password" value={manualOrgForm.adminPassword} onChange={e => setManualOrgForm(p => ({ ...p, adminPassword: e.target.value }))} className="input-field text-xs py-2" />
                  </div>
                  <button type="submit" className="btn-emerald-primary text-xs py-2 px-5 font-bold">Activate Organization &amp; Org Admin</button>
                </form>
              )}

              {activeRoute === 'sa-org-approvals' && (
                <div className="dashboard-card p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white">Organization Registration Requests</h3>
                  {orgsData.requests.length === 0 ? <p className="text-xs text-[#64748B]">No registration requests.</p> : (
                    orgsData.requests.map(r => (
                      <div key={r.id} className="p-4 rounded-xl bg-[#0B111D] border border-[#1E2D4A] flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs">
                          <div className="font-bold text-white">{r.college_name} <span className="text-[#38BDF8] font-mono">({r.status})</span></div>
                          <div className="text-[#94A3B8]">Contact: {r.requester_name} ({r.requester_email}) &bull; {r.city || 'N/A'}</div>
                          {r.admin_notes && <div className="text-[#FBBF24] mt-1">Notes: {r.admin_notes}</div>}
                        </div>
                        {r.status === 'PENDING' && (
                          <div className="flex flex-wrap gap-2">
                            <button type="button" onClick={() => handleOrgDecision(r.id, 'APPROVE')} className="px-3 py-1 rounded-lg bg-[#10B981]/15 text-[#34D399] text-xs font-bold">Approve</button>
                            <button type="button" onClick={() => handleOrgDecision(r.id, 'HOLD')} className="px-3 py-1 rounded-lg bg-[#F59E0B]/15 text-[#FBBF24] text-xs font-bold">Hold</button>
                            <button type="button" onClick={() => handleOrgDecision(r.id, 'REQUEST_INFO')} className="px-3 py-1 rounded-lg bg-[#38BDF8]/15 text-[#38BDF8] text-xs font-bold">Request Info</button>
                            <button type="button" onClick={() => handleOrgDecision(r.id, 'REJECT')} className="px-3 py-1 rounded-lg bg-[#F43F5E]/15 text-[#F43F5E] text-xs font-bold">Reject</button>
                          </div>
                        )}
                      </div>
                    ))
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
                                <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                                  <button type="button" onClick={async () => { setOrgDetail(await api(`/organizations/${o.id}`)); setOrgDetailTab('overview'); }} className="px-2 py-1 rounded bg-[#132238] text-[#38BDF8] text-[11px] font-bold">Details</button>
                                  {st !== 'SUSPENDED' && st !== 'ARCHIVED' && (
                                    <button type="button" onClick={() => handleOrgStatus(o.id, 'SUSPENDED')} className="px-2 py-1 rounded bg-[#F59E0B]/15 text-[#FBBF24] text-[11px] font-bold">Suspend</button>
                                  )}
                                  {st === 'SUSPENDED' && (
                                    <button type="button" onClick={() => handleOrgStatus(o.id, 'ACTIVE')} className="px-2 py-1 rounded bg-[#10B981]/15 text-[#34D399] text-[11px] font-bold">Reactivate</button>
                                  )}
                                  {st !== 'ARCHIVED' ? (
                                    <button type="button" onClick={() => handleOrgStatus(o.id, 'ARCHIVED')} className="px-2 py-1 rounded bg-[#64748B]/20 text-[#94A3B8] text-[11px] font-bold">Archive</button>
                                  ) : (
                                    <button type="button" onClick={() => handleOrgStatus(o.id, 'ACTIVE')} className="px-2 py-1 rounded bg-[#10B981]/15 text-[#34D399] text-[11px] font-bold">Restore</button>
                                  )}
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
                      <th className="py-2 pr-3">User</th>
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
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px]">{u.account_type || 'INSTITUTIONAL'}</td>
                        <td className="py-2.5 pr-3 font-bold text-[#38BDF8]">{u.role}{u.is_master_admin ? ' (MASTER)' : ''}</td>
                        <td className="py-2.5 pr-3 text-[#94A3B8]">{u.organization_name || 'Personal'} {u.department_name ? `• ${u.department_name}` : ''}</td>
                        <td className="py-2.5 pr-3 font-bold">{u.account_status || 'ACTIVE'}</td>
                        <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                          <button type="button" onClick={async () => { setUserDetail(await api(`/users/${u.id}`)); setUserDetailTab('overview'); }} className="px-2 py-1 rounded bg-[#132238] text-[#38BDF8] text-[11px] font-bold">Inspect</button>
                          {(u.account_status || 'ACTIVE') === 'ACTIVE' ? (
                            <button type="button" onClick={() => handleUserAction(u.id, 'SUSPEND')} className="px-2 py-1 rounded bg-[#F59E0B]/15 text-[#FBBF24] text-[11px] font-bold">Suspend</button>
                          ) : (
                            <button type="button" onClick={() => handleUserAction(u.id, 'REACTIVATE')} className="px-2 py-1 rounded bg-[#10B981]/15 text-[#34D399] text-[11px] font-bold">Reactivate</button>
                          )}
                          <button type="button" onClick={() => handleUserAction(u.id, 'REVOKE_SESSIONS')} className="px-2 py-1 rounded bg-[#F43F5E]/15 text-[#F43F5E] text-[11px] font-bold">Revoke</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. ADMINISTRATOR & PERMISSION MANAGEMENT */}
          {activeRoute === 'sa-admins' && (
            <div className="space-y-5">
              {isMaster && (
                <form onSubmit={handleCreateDelegatedAdmin} className="dashboard-card p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2"><Crown size={15} className="text-[#FBBF24]" /> Create Delegated Super Admin (Master Only)</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input type="text" placeholder="Full Name" value={newAdminForm.name} onChange={e => setNewAdminForm(p => ({ ...p, name: e.target.value }))} className="input-field text-xs py-2" required />
                    <input type="email" placeholder="Email Address" value={newAdminForm.email} onChange={e => setNewAdminForm(p => ({ ...p, email: e.target.value }))} className="input-field text-xs py-2" required />
                    <input type="text" placeholder="Temporary Password" value={newAdminForm.password} onChange={e => setNewAdminForm(p => ({ ...p, password: e.target.value }))} className="input-field text-xs py-2" required />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {adminsData.availablePermissions.map(p => (
                      <label key={p} className="flex items-center gap-1.5 text-[11px] bg-[#0B111D] px-2.5 py-1 rounded-lg border border-[#1E2D4A]">
                        <input
                          type="checkbox"
                          checked={newAdminForm.permissions.includes(p)}
                          onChange={e => setNewAdminForm(prev => ({
                            ...prev,
                            permissions: e.target.checked ? [...prev.permissions, p] : prev.permissions.filter(x => x !== p)
                          }))}
                        />
                        {p}
                      </label>
                    ))}
                  </div>
                  <button type="submit" className="btn-emerald-primary text-xs py-2 px-4 font-bold">Create Delegated Admin</button>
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
                        <div className="text-[#64748B]">{a.email} &bull; {a.account_status || 'ACTIVE'}</div>
                        <div className="text-[10px] text-[#94A3B8] mt-1 font-mono">{a.is_master_admin ? 'ALL (*)' : (pList.join(', ') || 'None')}</div>
                      </div>
                      {isMaster && !a.is_master_admin && (
                        <button type="button" onClick={() => setPermEditAdmin({ ...a, permList: pList })} className="btn-secondary text-xs py-1.5 px-3">Edit Permissions</button>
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
                    setNewAgentForm({ name: '', email: '', password: 'Password123!' });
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

          {/* 9. SECURITY & AUDIT */}
          {activeRoute === 'sa-security' && (
            <div className="space-y-4">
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
          )}

          {/* 10. ACADEMIC RECORD INTERVENTION */}
          {activeRoute === 'sa-interventions' && (
            <div className="space-y-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!window.confirm(`Confirm academic intervention on ${intForm.fieldName} = "${intForm.newValue}"? This will be audited and notify the Organization Admin.`)) return;
                  try {
                    await api('/interventions', { method: 'POST', body: JSON.stringify(intForm) });
                    notify('Academic intervention applied and audited.');
                    setIntForm(p => ({ ...p, newValue: '', reason: '' }));
                    loadSection();
                  } catch (err) { setErrMsg(err.message); }
                }}
                className="dashboard-card p-5 space-y-3"
              >
                <h3 className="text-sm font-bold text-white">Authorized Academic Record Intervention (Zero Raw Answer Exposure)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select value={intForm.organizationId} onChange={e => setIntForm(p => ({ ...p, organizationId: e.target.value, targetId: '' }))} className="input-field text-xs py-2" required>
                    <option value="">1. Select Organization...</option>
                    {interventionsData.organizations.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                  <select value={intForm.category} onChange={e => setIntForm(p => ({ ...p, category: e.target.value, targetId: '', fieldName: e.target.value === 'MARKS_RESULTS' ? 'score' : e.target.value === 'QUIZ_QUESTION' ? 'title' : 'roll_number' }))} className="input-field text-xs py-2">
                    <option value="IDENTITY_ENROLLMENT">A. Academic Identity &amp; Enrollment</option>
                    <option value="MARKS_RESULTS">B. Marks &amp; Published Results</option>
                    <option value="QUIZ_QUESTION">C. Quiz &amp; Question Metadata</option>
                  </select>
                  <select value={intForm.targetId} onChange={e => setIntForm(p => ({ ...p, targetId: e.target.value }))} className="input-field text-xs py-2" required>
                    <option value="">2. Select Record...</option>
                    {intRecords.map(r => (
                      <option key={r.id} value={r.id}>
                        {r.name || r.student_name || r.title} ({r.roll_number || r.quiz_title || r.status})
                      </option>
                    ))}
                  </select>
                  <input type="text" placeholder="Field (e.g. roll_number, score, title)" value={intForm.fieldName} onChange={e => setIntForm(p => ({ ...p, fieldName: e.target.value }))} className="input-field text-xs py-2" required />
                  <input type="text" placeholder="Proposed New Value" value={intForm.newValue} onChange={e => setIntForm(p => ({ ...p, newValue: e.target.value }))} className="input-field text-xs py-2" required />
                  <input type="text" placeholder="Mandatory Audit Reason *" value={intForm.reason} onChange={e => setIntForm(p => ({ ...p, reason: e.target.value }))} className="input-field text-xs py-2" required />
                </div>
                <button type="submit" className="btn-emerald-primary text-xs py-2 px-5 font-bold">Apply Confirmed Intervention</button>
              </form>
              <div className="dashboard-card p-5 space-y-2">
                <h3 className="text-sm font-bold text-white">Intervention History</h3>
                {interventionsData.interventions.map(i => (
                  <div key={i.id} className="p-2.5 rounded-lg bg-[#0B111D] border border-[#1E2D4A] text-xs">
                    <span className="font-bold text-[#38BDF8]">{i.category}</span> &bull; {i.target_table}.{i.field_name}: <span className="text-[#F43F5E]">{i.previous_value}</span> &rarr; <span className="text-[#34D399]">{i.new_value}</span> (Reason: {i.reason})
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 11. USER-CONSENT IMPERSONATION */}
          {activeRoute === 'sa-impersonation' && (
            <div className="space-y-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api('/impersonation/request', { method: 'POST', body: JSON.stringify(impForm) });
                    notify('Consent request sent to user. Impersonation stays blocked until user approves.');
                    setImpForm({ targetUserId: '', reason: '', durationMinutes: 30 });
                    loadSection();
                  } catch (err) { setErrMsg(err.message); }
                }}
                className="dashboard-card p-5 space-y-3"
              >
                <h3 className="text-sm font-bold text-white">Request Assisted Access (Explicit User Consent Required)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select value={impForm.targetUserId} onChange={e => setImpForm(p => ({ ...p, targetUserId: e.target.value }))} className="input-field text-xs py-2" required>
                    <option value="">Select User...</option>
                    {usersList.filter(u => u.id !== user.id).map(u => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
                  </select>
                  <input type="text" placeholder="Mandatory Reason *" value={impForm.reason} onChange={e => setImpForm(p => ({ ...p, reason: e.target.value }))} className="input-field text-xs py-2" required />
                  <button type="submit" className="btn-emerald-primary text-xs py-2 px-4 font-bold">Send Consent Request</button>
                </div>
              </form>
              <div className="dashboard-card p-5 space-y-2">
                <h3 className="text-sm font-bold text-white">Assisted-Access Requests &amp; Sessions</h3>
                {impersonationList.map(r => (
                  <div key={r.id} className="p-3 rounded-xl bg-[#0B111D] border border-[#1E2D4A] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-bold text-white">{r.target_name} ({r.target_email})</span> &bull; <span className="text-[#38BDF8]">{r.status}</span>
                      <div className="text-[#94A3B8]">Reason: {r.reason}</div>
                    </div>
                    {r.status === 'APPROVED' && (
                      <button type="button" onClick={() => handleStartImpersonation(r.id)} className="btn-emerald-primary text-xs py-1 px-3 font-bold">Start Assisted Session</button>
                    )}
                  </div>
                ))}
              </div>
            </div>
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
            <div className="flex flex-wrap gap-1.5">
              {['overview', 'institutional', 'admins', 'usage', 'features', 'verification', 'audit'].map(t => (
                <button key={t} type="button" onClick={() => setOrgDetailTab(t)} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize ${orgDetailTab === t ? 'bg-[#38BDF8]/15 text-[#38BDF8]' : 'text-[#94A3B8]'}`}>{t}</button>
              ))}
            </div>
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
            <div className="flex flex-wrap gap-1.5">
              {['overview', 'identity', 'membership', 'activity', 'sessions', 'audit'].map(t => (
                <button key={t} type="button" onClick={() => setUserDetailTab(t)} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize ${userDetailTab === t ? 'bg-[#38BDF8]/15 text-[#38BDF8]' : 'text-[#94A3B8]'}`}>{t}</button>
              ))}
            </div>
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
    </div>
  );
}
