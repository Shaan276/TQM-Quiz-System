import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  LayoutDashboard,
  Building2,
  Users,
  GraduationCap,
  ClipboardList,
  BarChart3,
  Megaphone,
  Settings,
  ShieldCheck,
  Plus,
  Search,
  Eye,
  Lock,
  CheckCircle2,
  XCircle,
  PauseCircle,
  Archive,
  Play,
  Trash2,
  RefreshCw,
  FileEdit,
  AlertTriangle,
  Send,
  UserPlus,
  Download,
  BookOpen
} from 'lucide-react';

export default function OrgAdminConsoleView({ activeRoute = 'oa-dashboard', setActiveRoute }) {
  const { accessToken, user } = useAuth();
  const route = activeRoute === 'admin-dashboard' ? 'oa-dashboard' : activeRoute;

  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  // Core data states
  const [dashboard, setDashboard] = useState(null);
  const [institutionData, setInstitutionData] = useState(null);
  const [instForm, setInstForm] = useState({ name: '', contact_email: '', contact_phone: '', address: '', website: '' });

  // Structure & Academic forms
  const [sessionForm, setSessionForm] = useState({ name: '', startDate: '', endDate: '', isCurrent: false });
  const [deptForm, setDeptForm] = useState({ name: '', code: '' });
  const [classForm, setClassForm] = useState({ departmentId: '', name: '', code: '', semester: '1' });
  const [sectionForm, setSectionForm] = useState({ classId: '', name: '', capacity: 60 });
  const [subjectForm, setSubjectForm] = useState({ departmentId: '', name: '', code: '' });
  const [enrollForm, setEnrollForm] = useState({ userId: '', departmentId: '', classId: '', sectionId: '', rollNumber: '' });
  const [teacherAssignForm, setTeacherAssignForm] = useState({ userId: '', departmentId: '', sectionId: '', subjectId: '', isHod: false });

  // Users, Invitations & Onboarding
  const [usersData, setUsersData] = useState({ members: [], invitations: [], onboardingRequests: [] });
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('ALL');
  const [inviteForm, setInviteForm] = useState({ email: '', fullName: '', studentCode: '', departmentId: '', classId: '', sectionId: '' });
  const [onboardForm, setOnboardForm] = useState({ targetRole: 'TEACHER', email: '', fullName: '', departmentId: '', designation: '', responsibilities: '' });

  // Assessments
  const [assessments, setAssessments] = useState([]);
  const [assessStatusFilter, setAssessStatusFilter] = useState('ALL');
  const [assessSearch, setAssessSearch] = useState('');

  // Submissions Inspection (Read-Only)
  const [selectedQuizId, setSelectedQuizId] = useState('');
  const [submissionsList, setSubmissionsList] = useState([]);
  const [selectedSubmission, setSelectedSubmission] = useState(null);

  // Results Governance
  const [resultsList, setResultsList] = useState([]);
  const [resultQuizTitle, setResultQuizTitle] = useState('');
  const [correctionModal, setCorrectionModal] = useState(null);
  const [correctionScore, setCorrectionScore] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');

  // Analytics, Announcements, Settings, Support & Audit
  const [analyticsData, setAnalyticsData] = useState(null);
  const [analyticsDeptFilter, setAnalyticsDeptFilter] = useState('ALL');
  const [announcements, setAnnouncements] = useState([]);
  const [announceForm, setAnnounceForm] = useState({ title: '', body: '', targetAudience: 'ALL' });
  const [settingsData, setSettingsData] = useState(null);
  const [settingsDraft, setSettingsDraft] = useState({});
  const [supportAuditData, setSupportAuditData] = useState({ tickets: [], auditLogs: [] });

  const apiCall = useCallback(async (path, opts = {}) => {
    const res = await fetch(path, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        ...(opts.headers || {})
      }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || data?.message || (typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`));
    }
    return data?.data !== undefined ? data.data : data;
  }, [accessToken]);

  const notifySuccess = (text) => {
    setErrMsg('');
    setMsg(text);
    setTimeout(() => setMsg(''), 4000);
  };

  const notifyError = (err) => {
    setMsg('');
    setErrMsg(err?.message || String(err));
  };

  const loadRouteData = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setErrMsg('');
    try {
      if (route === 'oa-dashboard') {
        const d = await apiCall('/api/v1/org-admin/dashboard');
        setDashboard(d);
      } else if (['oa-institution', 'oa-structure', 'oa-academic'].includes(route)) {
        const [inst, uData] = await Promise.all([
          apiCall('/api/v1/org-admin/institution'),
          apiCall('/api/v1/org-admin/users')
        ]);
        setInstitutionData(inst);
        setInstForm({
          name: inst.organization?.name || '',
          contact_email: inst.organization?.contact_email || '',
          contact_phone: inst.organization?.contact_phone || '',
          address: inst.organization?.address || '',
          website: inst.organization?.website || ''
        });
        setUsersData(uData);
      } else if (['oa-students', 'oa-teachers', 'oa-admins'].includes(route)) {
        const [uData, inst] = await Promise.all([
          apiCall('/api/v1/org-admin/users'),
          apiCall('/api/v1/org-admin/institution')
        ]);
        setUsersData(uData);
        setInstitutionData(inst);
      } else if (route === 'oa-assessments') {
        const data = await apiCall('/api/v1/org-admin/assessments');
        setAssessments(data.assessments || []);
      } else if (route === 'oa-submissions') {
        const data = await apiCall('/api/v1/org-admin/assessments');
        const list = data.assessments || [];
        setAssessments(list);
        const qid = selectedQuizId || list[0]?.id || '';
        if (qid) {
          setSelectedQuizId(qid);
          const subs = await apiCall(`/api/v1/org-admin/submissions/${qid}`);
          setSubmissionsList(subs.submissions || []);
        }
      } else if (route === 'oa-results') {
        const data = await apiCall('/api/v1/org-admin/assessments');
        const list = data.assessments || [];
        setAssessments(list);
        const qid = selectedQuizId || list[0]?.id || '';
        if (qid) {
          setSelectedQuizId(qid);
          const resData = await apiCall(`/api/v1/org-admin/results/${qid}`);
          setResultsList(resData.results || []);
          setResultQuizTitle(resData.quizTitle || '');
        }
      } else if (route === 'oa-analytics') {
        const [an, inst] = await Promise.all([
          apiCall('/api/v1/org-admin/analytics'),
          apiCall('/api/v1/org-admin/institution')
        ]);
        setAnalyticsData(an);
        setInstitutionData(inst);
      } else if (route === 'oa-announcements') {
        const data = await apiCall('/api/v1/org-admin/announcements');
        setAnnouncements(data.announcements || []);
      } else if (route === 'oa-settings') {
        const data = await apiCall('/api/v1/org-admin/settings');
        setSettingsData(data);
        setSettingsDraft({ fullscreen_anticheat: true, audit_logging: true, ...(data.orgSettings || {}) });
      } else if (route === 'oa-support-audit') {
        const data = await apiCall('/api/v1/org-admin/support-audit');
        setSupportAuditData({ tickets: data.tickets || [], auditLogs: data.audits || data.auditLogs || [] });
      }
    } catch (e) {
      notifyError(e);
    } finally {
      setLoading(false);
    }
  }, [accessToken, route, selectedQuizId, apiCall]);

  useEffect(() => {
    loadRouteData();
  }, [loadRouteData]);

  // Handlers
  const handleSaveInstitution = async (e) => {
    e.preventDefault();
    try {
      await apiCall('/api/v1/org-admin/institution', { method: 'PUT', body: JSON.stringify(instForm) });
      notifySuccess('Institution profile updated.');
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleCreateSession = async (e) => {
    e.preventDefault();
    try {
      await apiCall('/api/v1/org-admin/academic/sessions', { method: 'POST', body: JSON.stringify(sessionForm) });
      setSessionForm({ name: '', startDate: '', endDate: '', isCurrent: false });
      notifySuccess('Academic session created.');
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleCreateDept = async (e) => {
    e.preventDefault();
    try {
      await apiCall('/api/v1/institutions/departments', {
        method: 'POST',
        body: JSON.stringify({ ...deptForm, organizationId: institutionData?.organization?.id })
      });
      setDeptForm({ name: '', code: '' });
      notifySuccess('Department created.');
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleCreateClass = async (e) => {
    e.preventDefault();
    try {
      await apiCall('/api/v1/institutions/classes', {
        method: 'POST',
        body: JSON.stringify({ ...classForm, semester: Number(classForm.semester) || 1 })
      });
      setClassForm({ departmentId: '', name: '', code: '', semester: '1' });
      notifySuccess('Course / Class created.');
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleCreateSection = async (e) => {
    e.preventDefault();
    try {
      await apiCall('/api/v1/institutions/sections', {
        method: 'POST',
        body: JSON.stringify({ ...sectionForm, capacity: Number(sectionForm.capacity) || 60 })
      });
      setSectionForm({ classId: '', name: '', capacity: 60 });
      notifySuccess('Section created.');
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleCreateSubject = async (e) => {
    e.preventDefault();
    try {
      await apiCall('/api/v1/institutions/subjects', { method: 'POST', body: JSON.stringify(subjectForm) });
      setSubjectForm({ departmentId: '', name: '', code: '' });
      notifySuccess('Subject created.');
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleDeleteStructure = async (entityType, id) => {
    try {
      await apiCall(`/api/v1/org-admin/academic/${entityType}/${id}`, { method: 'DELETE' });
      notifySuccess(`${entityType} deleted.`);
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleEnrollStudent = async (e) => {
    e.preventDefault();
    try {
      await apiCall('/api/v1/institutions/students/enroll', { method: 'POST', body: JSON.stringify(enrollForm) });
      setEnrollForm({ userId: '', departmentId: '', classId: '', sectionId: '', rollNumber: '' });
      notifySuccess('Student enrolled / updated.');
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleAssignTeacher = async (e) => {
    e.preventDefault();
    try {
      await apiCall('/api/v1/institutions/teachers/assign', { method: 'POST', body: JSON.stringify(teacherAssignForm) });
      setTeacherAssignForm({ userId: '', departmentId: '', sectionId: '', subjectId: '', isHod: false });
      notifySuccess('Teacher assignment saved.');
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleInviteStudent = async (e) => {
    e.preventDefault();
    try {
      await apiCall('/api/v1/org-admin/students/invite', { method: 'POST', body: JSON.stringify(inviteForm) });
      setInviteForm({ email: '', fullName: '', studentCode: '', departmentId: '', classId: '', sectionId: '' });
      notifySuccess('Student invitation generated.');
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleInvitationStatus = async (id, status) => {
    try {
      await apiCall(`/api/v1/org-admin/students/invitations/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notifySuccess(`Invitation marked ${status}.`);
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleSubmitOnboarding = async (e, roleOverride) => {
    e.preventDefault();
    try {
      await apiCall('/api/v1/org-admin/onboarding/request', {
        method: 'POST',
        body: JSON.stringify({ ...onboardForm, targetRole: roleOverride || onboardForm.targetRole })
      });
      setOnboardForm({ targetRole: roleOverride || 'TEACHER', email: '', fullName: '', departmentId: '', designation: '', responsibilities: '' });
      notifySuccess('Onboarding approval request submitted.');
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleOnboardingDecision = async (id, decision) => {
    try {
      await apiCall(`/api/v1/org-admin/onboarding/${id}/decision`, { method: 'POST', body: JSON.stringify({ decision }) });
      notifySuccess(`Onboarding request ${decision.toLowerCase()}.`);
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleUserStatus = async (id, status) => {
    try {
      await apiCall(`/api/v1/org-admin/users/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notifySuccess(`Account status updated to ${status}.`);
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleQuizLifecycle = async (quizId, status) => {
    try {
      await apiCall(`/api/v1/org-admin/assessments/${quizId}/lifecycle`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notifySuccess(`Assessment updated to ${status}.`);
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleSelectQuizForSubs = async (quizId) => {
    setSelectedQuizId(quizId);
    setSelectedSubmission(null);
    if (!quizId) return;
    try {
      const subs = await apiCall(`/api/v1/org-admin/submissions/${quizId}`);
      setSubmissionsList(subs.submissions || []);
    } catch (err) { notifyError(err); }
  };

  const handleInspectSubmission = async (attemptId) => {
    try {
      const detail = await apiCall(`/api/v1/org-admin/submissions/${selectedQuizId}/${attemptId}`);
      setSelectedSubmission(detail);
    } catch (err) { notifyError(err); }
  };

  const handleSelectQuizForResults = async (quizId) => {
    setSelectedQuizId(quizId);
    if (!quizId) return;
    try {
      const resData = await apiCall(`/api/v1/org-admin/results/${quizId}`);
      setResultsList(resData.results || []);
      setResultQuizTitle(resData.quizTitle || '');
    } catch (err) { notifyError(err); }
  };

  const handleApplyResultCorrection = async (e) => {
    e.preventDefault();
    if (!correctionModal) return;
    try {
      await apiCall(`/api/v1/org-admin/results/${correctionModal.id}/modify`, {
        method: 'POST',
        body: JSON.stringify({
          newScore: Number(correctionScore),
          reason: correctionReason
        })
      });
      setCorrectionModal(null);
      setCorrectionScore('');
      setCorrectionReason('');
      notifySuccess('Result correction recorded and student notified.');
      handleSelectQuizForResults(selectedQuizId);
    } catch (err) { notifyError(err); }
  };

  const handlePublishAnnouncement = async (e) => {
    e.preventDefault();
    try {
      await apiCall('/api/v1/org-admin/announcements', { method: 'POST', body: JSON.stringify(announceForm) });
      setAnnounceForm({ title: '', body: '', targetAudience: 'ALL' });
      notifySuccess('Announcement published.');
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      await apiCall('/api/v1/org-admin/settings', { method: 'PUT', body: JSON.stringify({ orgSettings: settingsDraft }) });
      notifySuccess('Organization settings saved.');
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleExportAnalyticsCsv = () => {
    if (!analyticsData) return;
    const rows = [
      ['Department', 'Students'],
      ...(analyticsData.deptStats || []).map((d) => [d.name, d.students])
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `org-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const departments = institutionData?.departments || [];
  const classes = institutionData?.classes || [];
  const sections = institutionData?.sections || [];
  const subjects = institutionData?.subjects || [];
  const sessions = institutionData?.sessions || [];

  const filteredMembers = (usersData.members || []).filter((m) => {
    if (route === 'oa-students' && m.role !== 'STUDENT') return false;
    if (route === 'oa-teachers' && m.role !== 'TEACHER') return false;
    if (route === 'oa-admins' && !['ORG_ADMIN', 'ADMIN'].includes(m.role)) return false;
    if (userStatusFilter !== 'ALL' && m.status !== userStatusFilter) return false;
    if (userSearch) {
      const q = userSearch.toLowerCase();
      return (m.name || '').toLowerCase().includes(q) || (m.email || '').toLowerCase().includes(q) || (m.student_code || '').toLowerCase().includes(q);
    }
    return true;
  });

  const filteredAssessments = assessments.filter((a) => {
    if (assessStatusFilter !== 'ALL' && a.status !== assessStatusFilter) return false;
    if (assessSearch) {
      const q = assessSearch.toLowerCase();
      return (a.title || '').toLowerCase().includes(q) || (a.subject || '').toLowerCase().includes(q) || (a.creator_name || '').toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="space-y-6 text-slate-100">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
            <Building2 className="h-4 w-4" />
            <span>Organizational Admin Console</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-white">
            {dashboard?.organization?.name || institutionData?.organization?.name || user?.organizationName || 'Institution Workspace'}
          </h1>
          <p className="text-xs text-slate-400">
            Scoped strictly to your assigned institution. Status:{' '}
            <span className="font-semibold text-emerald-400">
              {dashboard?.organization?.status || institutionData?.organization?.status || 'ACTIVE'}
            </span>
          </p>
        </div>
        <button
          onClick={loadRouteData}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {msg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}
      {errMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errMsg}</span>
        </div>
      )}

      {/* 1. DASHBOARD */}
      {route === 'oa-dashboard' && dashboard && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Total Students', value: dashboard.metrics.students, color: 'text-emerald-400' },
              { label: 'Total Teachers', value: dashboard.metrics.teachers, color: 'text-sky-400' },
              { label: 'Active Users', value: dashboard.metrics.activeUsers, color: 'text-teal-400' },
              { label: 'Inactive Users', value: dashboard.metrics.inactiveUsers, color: 'text-amber-400' },
              { label: 'Departments', value: dashboard.metrics.departments, color: 'text-indigo-400' },
              { label: 'Sections', value: dashboard.metrics.sections, color: 'text-purple-400' },
              { label: 'Total Assessments', value: dashboard.metrics.assessmentsTotal, color: 'text-white' },
              { label: 'Draft', value: dashboard.metrics.assessmentsDraft, color: 'text-slate-300' },
              { label: 'Scheduled', value: dashboard.metrics.assessmentsScheduled, color: 'text-cyan-400' },
              { label: 'Active', value: dashboard.metrics.assessmentsActive, color: 'text-emerald-400' },
              { label: 'Completed', value: dashboard.metrics.assessmentsCompleted, color: 'text-blue-400' },
              { label: 'Pending Approvals', value: dashboard.metrics.pendingOnboarding, color: 'text-rose-400' }
            ].map((m) => (
              <div key={m.label} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                <p className="text-xs text-slate-400">{m.label}</p>
                <p className={`mt-1 text-2xl font-bold ${m.color}`}>{m.value}</p>
              </div>
            ))}
          </div>

          {/* Quick Actions */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-300">Quick Actions</h2>
            <div className="flex flex-wrap gap-2.5">
              {[
                { label: 'Invite Student', target: 'oa-students', icon: UserPlus },
                { label: 'Request Teacher Onboarding', target: 'oa-teachers', icon: Users },
                { label: 'Manage Academic Structure', target: 'oa-structure', icon: GraduationCap },
                { label: 'Manage Assessments', target: 'oa-assessments', icon: ClipboardList },
                { label: 'Publish Announcement', target: 'oa-announcements', icon: Megaphone },
                { label: 'Open Quiz Studio', target: 'teacher-studio', icon: Plus }
              ].map((qa) => (
                <button
                  key={qa.label}
                  onClick={() => setActiveRoute?.(qa.target)}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-amber-500/50 hover:text-amber-300"
                >
                  <qa.icon className="h-3.5 w-3.5" />
                  {qa.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <h2 className="mb-3 text-sm font-bold text-white">Recent Institutional Assessments</h2>
              <div className="space-y-2.5">
                {(dashboard.recentAssessments || []).length === 0 && (
                  <p className="text-xs text-slate-400">No assessments created yet.</p>
                )}
                {(dashboard.recentAssessments || []).map((a) => (
                  <div key={a.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/50 px-3.5 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-white">{a.title}</p>
                      <p className="text-slate-400">{a.subject || 'General'} · By {a.creator_name || 'Instructor'}</p>
                    </div>
                    <span className="rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-amber-300">{a.status}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <h2 className="mb-3 text-sm font-bold text-white">Recent Administrative Activity</h2>
              <div className="space-y-2.5">
                {(dashboard.recentAudits || []).length === 0 && (
                  <p className="text-xs text-slate-400">No recent audit activity.</p>
                )}
                {(dashboard.recentAudits || []).map((log) => (
                  <div key={log.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/50 px-3.5 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-slate-200">{log.action}</p>
                      <p className="text-slate-400">{log.actor_name || 'System'} · {log.entity_type}</p>
                    </div>
                    <span className="text-[11px] text-slate-500">{new Date(log.created_at).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. INSTITUTION PROFILE */}
      {route === 'oa-institution' && institutionData && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
          <h2 className="mb-4 text-lg font-bold text-white">Institution Profile</h2>
          <form onSubmit={handleSaveInstitution} className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Institution Name</label>
              <input
                value={instForm.name}
                onChange={(e) => setInstForm({ ...instForm, name: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Institution Code (Read-only)</label>
              <input
                value={institutionData.organization?.code || ''}
                disabled
                className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-400"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Contact Email</label>
              <input
                type="email"
                value={instForm.contact_email}
                onChange={(e) => setInstForm({ ...instForm, contact_email: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Contact Phone</label>
              <input
                value={instForm.contact_phone}
                onChange={(e) => setInstForm({ ...instForm, contact_phone: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs text-slate-400">Institutional Address</label>
              <input
                value={instForm.address}
                onChange={(e) => setInstForm({ ...instForm, address: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Website</label>
              <input
                value={instForm.website}
                onChange={(e) => setInstForm({ ...instForm, website: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Verification & Status</label>
              <input
                value={`${institutionData.organization?.status || 'ACTIVE'} (Verified)`}
                disabled
                className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-emerald-400"
              />
            </div>
            <div className="sm:col-span-2">
              <button type="submit" className="rounded-xl bg-amber-500 px-5 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400">
                Save Institution Profile
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 3. ACADEMIC STRUCTURE */}
      {route === 'oa-structure' && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Sessions */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h3 className="mb-3 font-bold text-white">Academic Sessions</h3>
            <form onSubmit={handleCreateSession} className="mb-4 grid grid-cols-2 gap-2">
              <input placeholder="Session Name (e.g. 2026-27)" value={sessionForm.name} onChange={(e) => setSessionForm({ ...sessionForm, name: e.target.value })} className="col-span-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" required />
              <input type="date" value={sessionForm.startDate} onChange={(e) => setSessionForm({ ...sessionForm, startDate: e.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" />
              <input type="date" value={sessionForm.endDate} onChange={(e) => setSessionForm({ ...sessionForm, endDate: e.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" />
              <button className="col-span-2 rounded-lg bg-amber-500 py-1.5 text-xs font-bold text-slate-950">Add Session</button>
            </form>
            <div className="space-y-1.5 text-xs">
              {sessions.map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-lg bg-slate-950 px-3 py-2">
                  <span>{s.name} {s.is_current ? '(Current)' : ''}</span>
                  <span className="text-slate-400">{s.start_date || '—'}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Departments */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h3 className="mb-3 font-bold text-white">Departments</h3>
            <form onSubmit={handleCreateDept} className="mb-4 flex gap-2">
              <input placeholder="Department Name" value={deptForm.name} onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" required />
              <input placeholder="Code" value={deptForm.code} onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })} className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" required />
              <button className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950">Add</button>
            </form>
            <div className="space-y-1.5 text-xs">
              {departments.map((d) => (
                <div key={d.id} className="flex items-center justify-between rounded-lg bg-slate-950 px-3 py-2">
                  <span>{d.name} ({d.code})</span>
                  <button onClick={() => handleDeleteStructure('department', d.id)} className="text-rose-400 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </div>
          </div>

          {/* Courses / Classes */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h3 className="mb-3 font-bold text-white">Courses / Programmes</h3>
            <form onSubmit={handleCreateClass} className="mb-4 grid grid-cols-2 gap-2">
              <select value={classForm.departmentId} onChange={(e) => setClassForm({ ...classForm, departmentId: e.target.value })} className="col-span-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" required>
                <option value="">Select Department</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input placeholder="Course Name (e.g. B.Tech CSE)" value={classForm.name} onChange={(e) => setClassForm({ ...classForm, name: e.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" required />
              <input placeholder="Code" value={classForm.code} onChange={(e) => setClassForm({ ...classForm, code: e.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" required />
              <button className="col-span-2 rounded-lg bg-amber-500 py-1.5 text-xs font-bold text-slate-950">Add Course</button>
            </form>
            <div className="space-y-1.5 text-xs">
              {classes.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-lg bg-slate-950 px-3 py-2">
                  <span>{c.name} ({c.code}) · Sem {c.semester}</span>
                  <button onClick={() => handleDeleteStructure('class', c.id)} className="text-rose-400 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </div>
          </div>

          {/* Sections & Subjects */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h3 className="mb-3 font-bold text-white">Sections & Subjects</h3>
            <form onSubmit={handleCreateSection} className="mb-3 flex gap-2">
              <select value={sectionForm.classId} onChange={(e) => setSectionForm({ ...sectionForm, classId: e.target.value })} className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" required>
                <option value="">Select Course</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input placeholder="Section (e.g. A)" value={sectionForm.name} onChange={(e) => setSectionForm({ ...sectionForm, name: e.target.value })} className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" required />
              <button className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950">Add Sec</button>
            </form>
            <form onSubmit={handleCreateSubject} className="mb-4 flex gap-2">
              <select value={subjectForm.departmentId} onChange={(e) => setSubjectForm({ ...subjectForm, departmentId: e.target.value })} className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" required>
                <option value="">Select Dept</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input placeholder="Subject Name" value={subjectForm.name} onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })} className="w-32 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" required />
              <input placeholder="Code" value={subjectForm.code} onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value })} className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" required />
              <button className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950">Add Subj</button>
            </form>
            <div className="space-y-1.5 text-xs">
              {sections.map((sec) => (
                <div key={sec.id} className="flex items-center justify-between rounded-lg bg-slate-950 px-3 py-2">
                  <span>Section {sec.name} (Cap: {sec.capacity})</span>
                  <button onClick={() => handleDeleteStructure('section', sec.id)} className="text-rose-400 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
              {subjects.map((sub) => (
                <div key={sub.id} className="flex items-center justify-between rounded-lg bg-slate-950/70 px-3 py-2">
                  <span>Subject: {sub.name} ({sub.code})</span>
                  <button onClick={() => handleDeleteStructure('subject', sub.id)} className="text-rose-400 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. ACADEMIC ADMINISTRATION (Enrollments & Teacher/HOD Assignments) */}
      {route === 'oa-academic' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h3 className="mb-3 font-bold text-white">Enroll / Assign Student to Academic Structure</h3>
            <form onSubmit={handleEnrollStudent} className="space-y-3">
              <select value={enrollForm.userId} onChange={(e) => setEnrollForm({ ...enrollForm, userId: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs" required>
                <option value="">Select Student</option>
                {(usersData.members || []).filter((m) => m.role === 'STUDENT').map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.email})</option>
                ))}
              </select>
              <select value={enrollForm.departmentId} onChange={(e) => setEnrollForm({ ...enrollForm, departmentId: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs" required>
                <option value="">Select Department</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <select value={enrollForm.classId} onChange={(e) => setEnrollForm({ ...enrollForm, classId: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs" required>
                <option value="">Select Course / Class</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={enrollForm.sectionId} onChange={(e) => setEnrollForm({ ...enrollForm, sectionId: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs" required>
                <option value="">Select Section</option>
                {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <input placeholder="Roll / Enrollment Number" value={enrollForm.rollNumber} onChange={(e) => setEnrollForm({ ...enrollForm, rollNumber: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs" />
              <button className="w-full rounded-xl bg-emerald-500 py-2 text-xs font-bold text-slate-950">Save Student Enrollment</button>
            </form>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h3 className="mb-3 font-bold text-white">Assign Teacher (Department, Section, Subject, HOD Privilege)</h3>
            <form onSubmit={handleAssignTeacher} className="space-y-3">
              <select value={teacherAssignForm.userId} onChange={(e) => setTeacherAssignForm({ ...teacherAssignForm, userId: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs" required>
                <option value="">Select Teacher</option>
                {(usersData.members || []).filter((m) => m.role === 'TEACHER').map((t) => (
                  <option key={t.id} value={t.id}>{t.name} ({t.email})</option>
                ))}
              </select>
              <select value={teacherAssignForm.departmentId} onChange={(e) => setTeacherAssignForm({ ...teacherAssignForm, departmentId: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs" required>
                <option value="">Select Department</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <select value={teacherAssignForm.sectionId} onChange={(e) => setTeacherAssignForm({ ...teacherAssignForm, sectionId: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs" required>
                <option value="">Select Section</option>
                {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select value={teacherAssignForm.subjectId} onChange={(e) => setTeacherAssignForm({ ...teacherAssignForm, subjectId: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs" required>
                <option value="">Select Subject</option>
                {subjects.map((sub) => <option key={sub.id} value={sub.id}>{sub.name}</option>)}
              </select>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={teacherAssignForm.isHod} onChange={(e) => setTeacherAssignForm({ ...teacherAssignForm, isHod: e.target.checked })} />
                Grant HOD / Department Coordinator Privilege
              </label>
              <button className="w-full rounded-xl bg-sky-500 py-2 text-xs font-bold text-slate-950">Assign Teacher</button>
            </form>
          </div>
        </div>
      )}

      {/* 5. USER MANAGEMENT (Students / Teachers / Institutional Admins) */}
      {['oa-students', 'oa-teachers', 'oa-admins'].includes(route) && (
        <div className="space-y-6">
          {/* Student Invitations */}
          {route === 'oa-students' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <h3 className="mb-3 font-bold text-white">Invite Student</h3>
                <form onSubmit={handleInviteStudent} className="grid gap-2.5 sm:grid-cols-2">
                  <input placeholder="Full Name" value={inviteForm.fullName} onChange={(e) => setInviteForm({ ...inviteForm, fullName: e.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs" required />
                  <input type="email" placeholder="Student Email" value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs" required />
                  <input placeholder="Student / Enrollment ID" value={inviteForm.studentCode} onChange={(e) => setInviteForm({ ...inviteForm, studentCode: e.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs" />
                  <select value={inviteForm.departmentId} onChange={(e) => setInviteForm({ ...inviteForm, departmentId: e.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs">
                    <option value="">Department (Optional)</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <select value={inviteForm.classId} onChange={(e) => setInviteForm({ ...inviteForm, classId: e.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs">
                    <option value="">Course (Optional)</option>
                    {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <select value={inviteForm.sectionId} onChange={(e) => setInviteForm({ ...inviteForm, sectionId: e.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs">
                    <option value="">Section (Optional)</option>
                    {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  <button className="sm:col-span-2 rounded-xl bg-emerald-500 py-2 text-xs font-bold text-slate-950">Send Student Invitation</button>
                </form>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <h3 className="mb-3 font-bold text-white">Student Invitations ({usersData.invitations?.length || 0})</h3>
                <div className="max-h-60 space-y-2 overflow-y-auto text-xs">
                  {(usersData.invitations || []).map((inv) => (
                    <div key={inv.id} className="flex items-center justify-between rounded-xl bg-slate-950 px-3 py-2">
                      <div>
                        <p className="font-semibold text-white">{inv.full_name} ({inv.email})</p>
                        <p className="text-slate-400">Status: <span className="text-amber-300">{inv.status}</span> · Code: {inv.invite_token}</p>
                      </div>
                      {inv.status === 'PENDING' && (
                        <button onClick={() => handleInvitationStatus(inv.id, 'CANCELLED')} className="rounded-lg border border-rose-500/40 px-2 py-1 text-[11px] text-rose-300">Cancel</button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Teacher / Institutional Admin Onboarding Requests */}
          {['oa-teachers', 'oa-admins'].includes(route) && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <h3 className="mb-3 font-bold text-white">
                  Request {route === 'oa-teachers' ? 'Teacher' : 'Institutional Admin'} Onboarding (Approval Required)
                </h3>
                <form onSubmit={(e) => handleSubmitOnboarding(e, route === 'oa-teachers' ? 'TEACHER' : 'ORG_ADMIN')} className="space-y-2.5">
                  <input placeholder="Full Name" value={onboardForm.fullName} onChange={(e) => setOnboardForm({ ...onboardForm, fullName: e.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs" required />
                  <input type="email" placeholder="Institutional Email" value={onboardForm.email} onChange={(e) => setOnboardForm({ ...onboardForm, email: e.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs" required />
                  <select value={onboardForm.departmentId} onChange={(e) => setOnboardForm({ ...onboardForm, departmentId: e.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs">
                    <option value="">Select Department (Optional)</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <input placeholder="Designation / Responsibilities" value={onboardForm.designation} onChange={(e) => setOnboardForm({ ...onboardForm, designation: e.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs" />
                  <button className="w-full rounded-xl bg-sky-500 py-2 text-xs font-bold text-slate-950">Submit Onboarding Request</button>
                </form>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <h3 className="mb-3 font-bold text-white">Onboarding Requests</h3>
                <div className="max-h-60 space-y-2 overflow-y-auto text-xs">
                  {(usersData.onboardingRequests || [])
                    .filter((r) => (route === 'oa-teachers' ? r.target_role === 'TEACHER' : r.target_role === 'ORG_ADMIN'))
                    .map((req) => (
                      <div key={req.id} className="flex items-center justify-between rounded-xl bg-slate-950 px-3 py-2">
                        <div>
                          <p className="font-semibold text-white">{req.full_name} ({req.email})</p>
                          <p className="text-slate-400">Role: {req.target_role} · Status: <span className="text-amber-300">{req.status}</span></p>
                        </div>
                        {req.status === 'PENDING_APPROVAL' && req.target_role === 'TEACHER' && (
                          <div className="flex gap-1.5">
                            <button onClick={() => handleOnboardingDecision(req.id, 'APPROVED')} className="rounded-lg bg-emerald-500/20 px-2 py-1 text-emerald-300">Approve</button>
                            <button onClick={() => handleOnboardingDecision(req.id, 'REJECTED')} className="rounded-lg bg-rose-500/20 px-2 py-1 text-rose-300">Reject</button>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}

          {/* Member Directory */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-bold text-white">Directory ({filteredMembers.length})</h3>
              <div className="flex gap-2">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input value={userSearch} onChange={(e) => setUserSearch(e.target.value)} placeholder="Search name, email, ID..." className="rounded-xl border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-xs" />
                </div>
                <select value={userStatusFilter} onChange={(e) => setUserStatusFilter(e.target.value)} className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs">
                  <option value="ALL">All Statuses</option>
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="SUSPENDED">SUSPENDED</option>
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Email</th>
                    <th className="py-2 pr-3">Department / Course / Section</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredMembers.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-3 font-semibold text-white">{m.name} {m.is_hod ? <span className="ml-1 rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] text-purple-300">HOD</span> : null}</td>
                      <td className="py-2.5 pr-3 text-slate-300">{m.email}</td>
                      <td className="py-2.5 pr-3 text-slate-400">{[m.department_name, m.class_name, m.section_name].filter(Boolean).join(' · ') || '—'}</td>
                      <td className="py-2.5 pr-3">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${m.status === 'ACTIVE' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>{m.status}</span>
                      </td>
                      <td className="py-2.5">
                        {m.status === 'ACTIVE' ? (
                          <button onClick={() => handleUserStatus(m.id, 'SUSPENDED')} className="rounded-lg border border-rose-500/40 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/10">Suspend</button>
                        ) : (
                          <button onClick={() => handleUserStatus(m.id, 'ACTIVE')} className="rounded-lg border border-emerald-500/40 px-2.5 py-1 text-[11px] text-emerald-300 hover:bg-emerald-500/10">Reactivate</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 6. FULL ASSESSMENT CONTROL */}
      {route === 'oa-assessments' && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-white">Institutional Assessments ({filteredAssessments.length})</h2>
            <div className="flex flex-wrap gap-2">
              <input value={assessSearch} onChange={(e) => setAssessSearch(e.target.value)} placeholder="Search title, subject, creator..." className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" />
              <select value={assessStatusFilter} onChange={(e) => setAssessStatusFilter(e.target.value)} className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs">
                {['ALL', 'DRAFT', 'SCHEDULED', 'PUBLISHED', 'PAUSED', 'COMPLETED', 'CANCELLED', 'ARCHIVED'].map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
              <button onClick={() => setActiveRoute?.('quiz-studio')} className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950">
                <Plus className="h-3.5 w-3.5" /> Create Assessment
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Title & Subject</th>
                  <th className="py-2 pr-3">Creator</th>
                  <th className="py-2 pr-3">Duration / Marks</th>
                  <th className="py-2 pr-3">Submissions</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredAssessments.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-white">{a.title}</p>
                      <p className="text-slate-400">{a.subject || 'General'}</p>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-300">{a.creator_name || '—'}</td>
                    <td className="py-2.5 pr-3 text-slate-300">{a.time_limit_minutes}m · {a.total_marks} pts</td>
                    <td className="py-2.5 pr-3 text-slate-300">{a.attempt_count || 0}</td>
                    <td className="py-2.5 pr-3">
                      <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">{a.status}</span>
                    </td>
                    <td className="py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        {a.status !== 'PUBLISHED' && <button onClick={() => handleQuizLifecycle(a.id, 'PUBLISHED')} className="rounded bg-emerald-500/20 px-2 py-1 text-[11px] text-emerald-300">Publish</button>}
                        {a.status === 'PUBLISHED' && <button onClick={() => handleQuizLifecycle(a.id, 'DRAFT')} className="rounded bg-amber-500/20 px-2 py-1 text-[11px] text-amber-300">Pause (Draft)</button>}
                        {a.status !== 'ARCHIVED' && <button onClick={() => handleQuizLifecycle(a.id, 'ARCHIVED')} className="rounded bg-slate-700 px-2 py-1 text-[11px] text-slate-200">Archive</button>}
                        <button onClick={() => { setSelectedQuizId(a.id); setActiveRoute?.('oa-submissions'); }} className="rounded border border-sky-500/40 px-2 py-1 text-[11px] text-sky-300">Inspect</button>
                        <button onClick={() => { setSelectedQuizId(a.id); setActiveRoute?.('oa-results'); }} className="rounded border border-purple-500/40 px-2 py-1 text-[11px] text-purple-300">Results</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 7. READ-ONLY STUDENT SUBMISSION INSPECTION */}
      {route === 'oa-submissions' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4" />
              <span><strong>Read-Only Submission Inspection:</strong> All submission views are audit-logged. Student answers and timestamps cannot be modified.</span>
            </div>
            <select value={selectedQuizId} onChange={(e) => handleSelectQuizForSubs(e.target.value)} className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white">
              <option value="">Select Assessment</option>
              {assessments.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
            </select>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <h3 className="mb-3 font-bold text-white">Participating Students ({submissionsList.length})</h3>
              <div className="space-y-2 text-xs">
                {submissionsList.map((s) => (
                  <div key={s.id} className="flex items-center justify-between rounded-xl bg-slate-950 px-3.5 py-2.5">
                    <div>
                      <p className="font-semibold text-white">{s.student_name} ({s.student_code || s.student_email})</p>
                      <p className="text-slate-400">Status: {s.status} · Score: {s.score}/{s.total_marks} ({s.percentage}%)</p>
                    </div>
                    <button onClick={() => handleInspectSubmission(s.id)} className="rounded-lg bg-sky-500/20 px-3 py-1.5 font-semibold text-sky-300">Open</button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <h3 className="mb-3 font-bold text-white">Submission Detail (Read-Only)</h3>
              {!selectedSubmission ? (
                <p className="text-xs text-slate-400">Select a student submission to inspect question-wise responses.</p>
              ) : (
                <div className="space-y-3 text-xs">
                  <div className="rounded-xl bg-slate-950 p-3">
                    <p className="font-bold text-white">{selectedSubmission.attempt.student_name}</p>
                    <p className="text-slate-400">Submitted: {selectedSubmission.attempt.submitted_at || 'In Progress'} · Score: {selectedSubmission.attempt.score}/{selectedSubmission.attempt.total_marks}</p>
                  </div>
                  {(selectedSubmission.responses || []).map((r, idx) => (
                    <div key={r.id || idx} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <p className="font-semibold text-slate-200">Q{idx + 1}. {r.question_text}</p>
                      <p className="mt-1 text-slate-400">Student Answer: <span className="text-white">{r.answer_text || '—'}</span></p>
                      <p className="text-slate-400">Marks Awarded: {r.marks_awarded ?? 0} / {r.max_marks}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 8. RESULTS & MARKS GOVERNANCE */}
      {route === 'oa-results' && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white">Results & Marks Governance</h2>
              <p className="text-xs text-slate-400">{resultQuizTitle || 'Select an assessment to view results and apply authorized corrections.'}</p>
            </div>
            <select value={selectedQuizId} onChange={(e) => handleSelectQuizForResults(e.target.value)} className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white">
              <option value="">Select Assessment</option>
              {assessments.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Student</th>
                  <th className="py-2 pr-3">Score</th>
                  <th className="py-2 pr-3">Percentage</th>
                  <th className="py-2 pr-3">Published</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {resultsList.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 pr-3 font-semibold text-white">{r.student_name} ({r.student_email})</td>
                    <td className="py-2.5 pr-3">{r.score} / {r.total_marks}</td>
                    <td className="py-2.5 pr-3">{r.percentage}%</td>
                    <td className="py-2.5 pr-3">{r.results_published ? 'Published' : 'Unpublished'}</td>
                    <td className="py-2.5">
                      <button
                        onClick={() => { setCorrectionModal(r); setCorrectionScore(String(r.score ?? 0)); setCorrectionReason(''); }}
                        className="rounded-lg border border-amber-500/40 px-2.5 py-1 text-[11px] text-amber-300 hover:bg-amber-500/10"
                      >
                        Propose Correction
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {correctionModal && (
            <form onSubmit={handleApplyResultCorrection} className="mt-4 space-y-3 rounded-xl border border-amber-500/40 bg-slate-950 p-4">
              <h4 className="font-bold text-amber-300">Confirm Result Modification — {correctionModal.student_name}</h4>
              <p className="text-xs text-slate-400">Original Score: {correctionModal.score} / {correctionModal.total_marks}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <input type="number" step="0.5" value={correctionScore} onChange={(e) => setCorrectionScore(e.target.value)} placeholder="New Score" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs" required />
                <input value={correctionReason} onChange={(e) => setCorrectionReason(e.target.value)} placeholder="Mandatory Reason for Audit Log" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs" required />
              </div>
              <div className="flex gap-2">
                <button type="submit" className="rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-bold text-slate-950">Apply Correction</button>
                <button type="button" onClick={() => setCorrectionModal(null)} className="rounded-lg border border-slate-700 px-4 py-1.5 text-xs text-slate-300">Cancel</button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* 9. ORGANIZATION ANALYTICS */}
      {route === 'oa-analytics' && analyticsData && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <div>
              <h2 className="text-lg font-bold text-white">Organization Analytics & Reports</h2>
              <p className="text-xs text-slate-400">Aggregated institutional metrics (independent of submission inspection permissions).</p>
            </div>
            <div className="flex gap-2">
              <select value={analyticsDeptFilter} onChange={(e) => setAnalyticsDeptFilter(e.target.value)} className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs">
                <option value="ALL">All Departments</option>
                {departments.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
              </select>
              <button onClick={handleExportAnalyticsCsv} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950">
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <h3 className="mb-3 font-bold text-white">Department Participation & Performance</h3>
              <div className="space-y-2 text-xs">
                {(analyticsData.deptStats || [])
                  .filter((d) => analyticsDeptFilter === 'ALL' || d.name === analyticsDeptFilter)
                  .map((d) => (
                    <div key={d.id} className="flex items-center justify-between rounded-xl bg-slate-950 px-3.5 py-2.5">
                      <div>
                        <p className="font-semibold text-white">{d.name}</p>
                        <p className="text-slate-400">Active Enrollment</p>
                      </div>
                      <span className="font-bold text-emerald-400">{d.students} Students</span>
                    </div>
                  ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <h3 className="mb-3 font-bold text-white">Teacher Assessment Workload</h3>
              <div className="space-y-2 text-xs">
                {(analyticsData.teacherActivity || []).map((t) => (
                  <div key={t.id} className="flex items-center justify-between rounded-xl bg-slate-950 px-3.5 py-2.5">
                    <div>
                      <p className="font-semibold text-white">{t.name}</p>
                    </div>
                    <span className="font-bold text-sky-400">{t.quizzes_created} Quizzes</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 10. ANNOUNCEMENTS */}
      {route === 'oa-announcements' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h3 className="mb-3 font-bold text-white">Publish Institutional Announcement</h3>
            <form onSubmit={handlePublishAnnouncement} className="space-y-3">
              <input placeholder="Announcement Title" value={announceForm.title} onChange={(e) => setAnnounceForm({ ...announceForm, title: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs" required />
              <select value={announceForm.targetAudience} onChange={(e) => setAnnounceForm({ ...announceForm, targetAudience: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs">
                <option value="ALL">All Members</option>
                <option value="STUDENTS">Students Only</option>
                <option value="TEACHERS">Teachers Only</option>
              </select>
              <textarea rows={4} placeholder="Message..." value={announceForm.body} onChange={(e) => setAnnounceForm({ ...announceForm, body: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs" required />
              <button className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950">
                <Send className="h-3.5 w-3.5" /> Publish Announcement
              </button>
            </form>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h3 className="mb-3 font-bold text-white">Recent Institutional Announcements</h3>
            <div className="space-y-2.5 text-xs">
              {announcements.map((a) => (
                <div key={a.id} className="rounded-xl bg-slate-950 p-3">
                  <p className="font-bold text-white">{a.title}</p>
                  <p className="mt-1 text-slate-300">{a.body}</p>
                  <p className="mt-1 text-[11px] text-slate-500">Target: {a.target_audience} · {new Date(a.created_at).toLocaleString()}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 11. ORGANIZATION SETTINGS */}
      {route === 'oa-settings' && settingsData && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
          <h2 className="mb-2 text-lg font-bold text-white">Organization Settings</h2>
          <p className="mb-4 text-xs text-slate-400">Mandatory platform security policies enforced by Super Admin cannot be overridden.</p>
          <form onSubmit={handleSaveSettings} className="space-y-3 text-xs">
            {[
              { key: 'fullscreen_anticheat', label: 'Fullscreen Anti-Cheat Monitoring (Mandatory Platform Policy)', locked: true },
              { key: 'audit_logging', label: 'Immutable Security Audit Logging (Mandatory Platform Policy)', locked: true },
              { key: 'allowStudentSelfRegistration', label: 'Allow Student Self-Registration with Organization Code', locked: false },
              { key: 'allowGuestLiveJoin', label: 'Allow Guest Live PIN Join for Public Quizzes', locked: false }
            ].map((item) => (
              <label key={item.key} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-4 py-3">
                <span className="flex items-center gap-2 font-medium text-slate-200">
                  {item.locked && <Lock className="h-3.5 w-3.5 text-amber-400" />}
                  {item.label}
                </span>
                <input
                  type="checkbox"
                  disabled={item.locked}
                  checked={Boolean(settingsDraft[item.key])}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, [item.key]: e.target.checked })}
                />
              </label>
            ))}
            <button type="submit" className="rounded-xl bg-amber-500 px-5 py-2 text-xs font-bold text-slate-950">Save Settings</button>
          </form>
        </div>
      )}

      {/* 12. SUPPORT & AUDIT */}
      {route === 'oa-support-audit' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h3 className="mb-3 font-bold text-white">Institutional Support Tickets ({supportAuditData.tickets?.length || 0})</h3>
            <div className="space-y-2 text-xs">
              {(supportAuditData.tickets || []).map((t) => (
                <div key={t.id} className="rounded-xl bg-slate-950 p-3">
                  <p className="font-bold text-white">{t.subject}</p>
                  <p className="text-slate-400">Status: {t.status} · Priority: {t.priority}</p>
                </div>
              ))}
              {(supportAuditData.tickets || []).length === 0 && <p className="text-slate-400">No institutional support tickets.</p>}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h3 className="mb-3 font-bold text-white">Immutable Audit Logs ({supportAuditData.auditLogs?.length || 0})</h3>
            <div className="max-h-96 space-y-2 overflow-y-auto text-xs">
              {(supportAuditData.auditLogs || []).map((log) => (
                <div key={log.id} className="rounded-xl bg-slate-950 p-3">
                  <p className="font-semibold text-amber-300">{log.action}</p>
                  <p className="text-slate-300">{log.actor_name || 'System'} · {log.entity_type} {log.entity_id || ''}</p>
                  <p className="text-[11px] text-slate-500">{new Date(log.created_at).toLocaleString()}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
