import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import OrgCalendarModule from '../components/OrgCalendarModule';
import SecondaryNavLayout from '../components/SecondaryNavLayout';
import {
  Building2,
  Users,
  GraduationCap,
  ClipboardCheck,
  Calendar as CalendarIcon,
  BarChart3,
  Megaphone,
  Settings,
  Plus,
  Search,
  Eye,
  Lock,
  CheckCircle2,
  Trash2,
  RefreshCw,
  AlertTriangle,
  Send,
  UserPlus,
  Download,
  ArrowLeft
} from 'lucide-react';

function SubTabs({ tabs, active, onChange }) {
  return (
    <div className="flex items-center gap-6 overflow-x-auto border-b border-[#1E304D]">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={`py-2.5 border-b-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
            active === t.id
              ? 'border-[#34D399] text-[#34D399]'
              : 'border-transparent text-[#CBD5E1] hover:text-white'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export default function OrgAdminConsoleView({ activeRoute = 'oa-dashboard', setActiveRoute }) {
  const { accessToken, user } = useAuth();
  const route = activeRoute === 'admin-dashboard' ? 'oa-dashboard' : activeRoute;

  const [subTab, setSubTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  // Data states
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
  const [bulkRows, setBulkRows] = useState([]);
  const [bulkDeptId, setBulkDeptId] = useState('');
  const [bulkUploading, setBulkUploading] = useState(false);
  const [bulkResult, setBulkResult] = useState(null);

  const handleDownloadCsvTemplate = () => {
    const sample = 'fullName,email,studentCode\nRiya Sharma,riya.sharma@college.edu,STU-2026-001\nArjun Verma,arjun.verma@college.edu,STU-2026-002\n';
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'qubeix_student_enrollment_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBulkCsvFile = (file) => {
    if (!file) return;
    setBulkResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '').replace(/^\uFEFF/, '');
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      if (lines.length === 0) {
        setBulkRows([]);
        return;
      }
      const hasHeader = /email|name/i.test(lines[0]);
      const dataLines = hasHeader ? lines.slice(1) : lines;
      const parsed = dataLines.map((line) => {
        const cols = line.split(',').map(c => c.replace(/^"|"$/g, '').trim());
        return { fullName: cols[0] || '', email: cols[1] || '', studentCode: cols[2] || '' };
      }).filter(r => r.fullName || r.email);
      setBulkRows(parsed);
    };
    reader.readAsText(file);
  };

  const handleBulkUploadSubmit = async () => {
    if (bulkRows.length === 0) return;
    setBulkUploading(true);
    setBulkResult(null);
    try {
      const data = await apiCall('/api/v1/org-admin/students/bulk-invite', {
        method: 'POST',
        body: JSON.stringify({ students: bulkRows, departmentId: bulkDeptId || null })
      });
      setBulkResult(data);
      if (data?.invitedCount > 0) {
        setBulkRows([]);
        if (typeof refreshUsers === 'function') refreshUsers();
      }
    } catch (err) {
      setBulkResult({ error: err?.message || 'Bulk upload failed.' });
    } finally {
      setBulkUploading(false);
    }
  };
  const [onboardForm, setOnboardForm] = useState({ targetRole: 'TEACHER', email: '', fullName: '', departmentId: '', designation: '' });

  // Assessments + 7-tab detail
  const [assessments, setAssessments] = useState([]);
  const [assessSearch, setAssessSearch] = useState('');
  const [detailQuiz, setDetailQuiz] = useState(null);
  const [detailTab, setDetailTab] = useState('overview');
  const [submissionsList, setSubmissionsList] = useState([]);
  const [selectedSubmission, setSelectedSubmission] = useState(null);
  const [resultsList, setResultsList] = useState([]);
  const [correctionModal, setCorrectionModal] = useState(null);
  const [correctionScore, setCorrectionScore] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');

  // Calendar
  const [calendarData, setCalendarData] = useState({ events: [], assessments: [], sessions: [] });

  // Analytics, Announcements, Settings & Security History
  const [analyticsData, setAnalyticsData] = useState(null);
  const [analyticsDeptFilter, setAnalyticsDeptFilter] = useState('ALL');
  const [announcements, setAnnouncements] = useState([]);
  const [announceForm, setAnnounceForm] = useState({
    title: '', body: '', targetAudience: 'ALL', status: 'PUBLISHED', scheduleAt: '', expiresAt: '', targetDepartmentId: ''
  });
  const [settingsData, setSettingsData] = useState(null);
  const [settingsDraft, setSettingsDraft] = useState({});
  const [securityHistory, setSecurityHistory] = useState({ auditLogs: [], resultModifications: [] });

  // Reset subTab cleanly when switching primary sidebar routes
  useEffect(() => {
    if (route === 'oa-announcements') setSubTab('all');
    else if (route === 'oa-settings') setSubTab('general');
    else if (route === 'oa-invitations') setSubTab('student-invites');
    else setSubTab('overview');
    setDetailQuiz(null);
    setSelectedSubmission(null);
  }, [route]);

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
      const err = new Error(data?.error?.message || data?.message || (typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`));
      if (data?.error?.conflicts) err.conflicts = data.error.conflicts;
      throw err;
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
        const [d, cal, uData] = await Promise.all([
          apiCall('/api/v1/org-admin/dashboard'),
          apiCall('/api/v1/org-admin/calendar'),
          apiCall('/api/v1/org-admin/users')
        ]);
        setDashboard(d);
        setCalendarData(cal);
        setUsersData(uData);
      } else if (['oa-institution', 'oa-academics', 'oa-users', 'oa-invitations'].includes(route)) {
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
      } else if (route === 'oa-assessments') {
        const data = await apiCall('/api/v1/org-admin/assessments');
        setAssessments(data.assessments || []);
      } else if (route === 'oa-calendar') {
        const [cal, inst] = await Promise.all([
          apiCall('/api/v1/org-admin/calendar'),
          apiCall('/api/v1/org-admin/institution')
        ]);
        setCalendarData(cal);
        setInstitutionData(inst);
      } else if (route === 'oa-analytics') {
        const [an, inst] = await Promise.all([
          apiCall('/api/v1/org-admin/analytics'),
          apiCall('/api/v1/org-admin/institution')
        ]);
        setAnalyticsData(an);
        setInstitutionData(inst);
      } else if (route === 'oa-announcements') {
        const [anData, inst] = await Promise.all([
          apiCall('/api/v1/org-admin/announcements'),
          apiCall('/api/v1/org-admin/institution')
        ]);
        setAnnouncements(anData.announcements || []);
        setInstitutionData(inst);
      } else if (route === 'oa-settings') {
        const [sData, hist, uData] = await Promise.all([
          apiCall('/api/v1/org-admin/settings'),
          apiCall('/api/v1/org-admin/security-history'),
          apiCall('/api/v1/org-admin/users')
        ]);
        setSettingsData(sData);
        setSettingsDraft({ fullscreen_anticheat: true, audit_logging: true, ...(sData.orgSettings || {}) });
        setSecurityHistory(hist);
        setUsersData(uData);
      }
    } catch (e) {
      notifyError(e);
    } finally {
      setLoading(false);
    }
  }, [accessToken, route, apiCall]);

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

  const handleCreateSession = async (sessionPayload) => {
    try {
      await apiCall('/api/v1/org-admin/academic/sessions', { method: 'POST', body: JSON.stringify(sessionPayload) });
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
      notifySuccess('Course / Stream created.');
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
      setOnboardForm({ targetRole: roleOverride || 'TEACHER', email: '', fullName: '', departmentId: '', designation: '' });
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

  const openAssessmentDetail = async (quizId) => {
    try {
      const [detail, subs, resData] = await Promise.all([
        apiCall(`/api/v1/org-admin/assessments/${quizId}/detail`),
        apiCall(`/api/v1/org-admin/submissions/${quizId}`).catch(() => ({ submissions: [] })),
        apiCall(`/api/v1/org-admin/results/${quizId}`).catch(() => ({ results: [] }))
      ]);
      setDetailQuiz(detail);
      setSubmissionsList(subs.submissions || []);
      setResultsList(resData.results || []);
      setDetailTab('overview');
      setSelectedSubmission(null);
    } catch (err) { notifyError(err); }
  };

  const handleInspectSubmission = async (attemptId) => {
    if (!detailQuiz) return;
    try {
      const detail = await apiCall(`/api/v1/org-admin/submissions/${detailQuiz.quiz.id}/${attemptId}`);
      setSelectedSubmission(detail);
    } catch (err) { notifyError(err); }
  };

  const handleApplyResultCorrection = async (e) => {
    e.preventDefault();
    if (!correctionModal || !detailQuiz) return;
    try {
      await apiCall(`/api/v1/org-admin/results/${correctionModal.id}/modify`, {
        method: 'POST',
        body: JSON.stringify({ newScore: Number(correctionScore), reason: correctionReason })
      });
      setCorrectionModal(null);
      setCorrectionScore('');
      setCorrectionReason('');
      notifySuccess('Result correction recorded and student notified.');
      openAssessmentDetail(detailQuiz.quiz.id);
    } catch (err) { notifyError(err); }
  };

  const handlePublishAnnouncement = async (e) => {
    e.preventDefault();
    try {
      await apiCall('/api/v1/org-admin/announcements', { method: 'POST', body: JSON.stringify(announceForm) });
      setAnnounceForm({ title: '', body: '', targetAudience: 'ALL', status: 'PUBLISHED', scheduleAt: '', expiresAt: '', targetDepartmentId: '' });
      notifySuccess('Announcement saved.');
      setSubTab('all');
      loadRouteData();
    } catch (err) { notifyError(err); }
  };

  const handleAnnouncementStatus = async (id, status) => {
    try {
      await apiCall(`/api/v1/org-admin/announcements/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notifySuccess(`Announcement marked ${status}.`);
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
    if (subTab === 'students' && m.role !== 'STUDENT') return false;
    if (subTab === 'teachers' && m.role !== 'TEACHER') return false;
    if (subTab === 'administrators' && !['ORG_ADMIN', 'ADMIN'].includes(m.role)) return false;
    if (userStatusFilter !== 'ALL' && m.status !== userStatusFilter) return false;
    if (userSearch) {
      const q = userSearch.toLowerCase();
      return (m.name || '').toLowerCase().includes(q) || (m.email || '').toLowerCase().includes(q) || (m.student_code || '').toLowerCase().includes(q);
    }
    return true;
  });

  const filteredAssessments = assessments.filter((a) => {
    if (subTab === 'drafts' && a.status !== 'DRAFT') return false;
    if (subTab === 'scheduled' && (!a.start_at || a.status === 'ARCHIVED')) return false;
    if (subTab === 'active' && a.status !== 'PUBLISHED') return false;
    if (subTab === 'completed' && a.status !== 'COMPLETED') return false;
    if (subTab === 'archived' && a.status !== 'ARCHIVED') return false;
    if (assessSearch) {
      const q = assessSearch.toLowerCase();
      return (a.title || '').toLowerCase().includes(q) || (a.category || '').toLowerCase().includes(q) || (a.creator_name || '').toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="w-full max-w-[1440px] mx-auto space-y-5 pb-16 text-[#F1F5F9]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#1E304D] bg-[#0B1628] p-5">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#34D399]">
            <Building2 className="h-4 w-4" />
            <span>Organizational Admin</span>
          </div>
          <h1 className="mt-1 text-xl sm:text-2xl font-bold text-white">
            {dashboard?.organization?.name || institutionData?.organization?.name || user?.organizationName || 'Institution Workspace'}
          </h1>
          <p className="text-xs text-[#94A3B8]">
            Status:{' '}
            <span className="font-semibold text-[#34D399]">
              {dashboard?.organization?.status || institutionData?.organization?.status || 'ACTIVE'}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={loadRouteData}
          className="inline-flex items-center gap-2 rounded-lg border border-[#1E304D] bg-[#101E34] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-[#182842]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {msg && (
        <div className="flex items-center gap-2 rounded-xl border border-[#34D399]/40 bg-[#064E3B]/50 px-4 py-3 text-xs text-[#A7F3D0]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}
      {errMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-[#F87171]/40 bg-[#7F1D1D]/40 px-4 py-3 text-xs text-[#FECACA]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errMsg}</span>
        </div>
      )}

      {/* 1. DASHBOARD */}
      {route === 'oa-dashboard' && (
        <div className="space-y-5">
          <SubTabs
            tabs={[
              { id: 'overview', label: 'Overview' },
              { id: 'activity', label: 'Institutional Activity' },
              { id: 'pending', label: `Pending Actions (${dashboard?.metrics?.pendingOnboarding || 0})` },
              { id: 'updates', label: 'Recent Updates' }
            ]}
            active={subTab}
            onChange={setSubTab}
          />

          {dashboard && subTab === 'overview' && (
            <div className="space-y-5">
              <section aria-label="Key institutional metrics" className="bg-[#0B1628] border border-[#1E304D] rounded-lg grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 divide-y lg:divide-y-0 lg:divide-x divide-[#1E304D]">
                {[
                  { label: 'Total Students', value: dashboard.metrics.students, sub: `${dashboard.metrics.departments} departments`, color: 'text-white', go: 'oa-users' },
                  { label: 'Total Teachers', value: dashboard.metrics.teachers, sub: `${dashboard.metrics.sections} sections`, color: 'text-white', go: 'oa-users' },
                  { label: 'Active Assessments', value: dashboard.metrics.assessmentsActive, sub: 'Live now', color: 'text-[#34D399]', go: 'oa-assessments' },
                  { label: 'Scheduled', value: dashboard.metrics.assessmentsScheduled, sub: `${dashboard.metrics.assessmentsDraft} drafts`, color: 'text-[#38BDF8]', go: 'oa-assessments' },
                  { label: 'Completed', value: dashboard.metrics.assessmentsCompleted, sub: `${dashboard.metrics.assessmentsTotal} total`, color: 'text-white', go: 'oa-assessments' },
                  { label: 'Pending Approvals', value: dashboard.metrics.pendingOnboarding, sub: `${dashboard.metrics.pendingInvites || 0} invites`, color: 'text-[#FBBF24]', go: 'oa-users' }
                ].map((m) => (
                  <button
                    key={m.label}
                    type="button"
                    onClick={() => setActiveRoute?.(m.go)}
                    className="p-4 flex flex-col gap-1 text-left hover:bg-[#101E34] transition-colors"
                  >
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">{m.label}</span>
                    <span className={`text-2xl font-bold tabular-nums ${m.color}`}>{m.value}</span>
                    <span className="text-xs text-[#CBD5E1]">{m.sub}</span>
                  </button>
                ))}
              </section>

              <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-4 flex flex-wrap gap-2">
                <button type="button" onClick={() => setActiveRoute?.('oa-users')} className="rounded-lg bg-[#34D399] px-3.5 py-2 text-xs font-bold text-[#022C22]">Invite Student</button>
                <button type="button" onClick={() => setActiveRoute?.('oa-academics')} className="rounded-lg border border-[#1E304D] bg-[#101E34] px-3.5 py-2 text-xs font-semibold text-white">Manage Academics</button>
                <button type="button" onClick={() => setActiveRoute?.('oa-assessments')} className="rounded-lg border border-[#1E304D] bg-[#101E34] px-3.5 py-2 text-xs font-semibold text-white">Assessments</button>
                <button type="button" onClick={() => setActiveRoute?.('oa-calendar')} className="rounded-lg border border-[#1E304D] bg-[#101E34] px-3.5 py-2 text-xs font-semibold text-white">Open Calendar</button>
                <button type="button" onClick={() => setActiveRoute?.('oa-announcements')} className="rounded-lg border border-[#1E304D] bg-[#101E34] px-3.5 py-2 text-xs font-semibold text-white">Announcements</button>
              </div>

              <div className="grid gap-5 lg:grid-cols-2">
                <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-2.5">
                  <h2 className="text-sm font-bold text-white">Upcoming Calendar Events</h2>
                  {(calendarData.events || []).length === 0 ? (
                    <p className="text-xs text-[#94A3B8]">No upcoming events scheduled.</p>
                  ) : (calendarData.events || []).slice(0, 5).map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between rounded-lg border border-[#1E304D] bg-[#101E34] px-3 py-2 text-xs">
                      <span className="font-semibold text-white">{ev.title}</span>
                      <span className="font-mono text-[#38BDF8]">{new Date(ev.start_at).toLocaleDateString()}</span>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-2.5">
                  <h2 className="text-sm font-bold text-white">Recent Assessments</h2>
                  {(dashboard.recentAssessments || []).length === 0 ? (
                    <p className="text-xs text-[#94A3B8]">No assessments yet.</p>
                  ) : (dashboard.recentAssessments || []).map((a) => (
                    <div key={a.id} className="flex items-center justify-between rounded-lg border border-[#1E304D] bg-[#101E34] px-3 py-2 text-xs">
                      <span className="font-semibold text-white">{a.title}</span>
                      <span className="rounded bg-[#182842] px-2 py-0.5 text-[10px] font-bold text-[#34D399]">{a.status}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {dashboard && subTab === 'activity' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-2.5">
              <h2 className="text-sm font-bold text-white">Institutional Activity</h2>
              {(dashboard.recentAudits || []).map((log) => (
                <div key={log.id} className="flex items-center justify-between rounded-lg border border-[#1E304D] bg-[#101E34] px-3.5 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-white">{log.action}</p>
                    <p className="text-[#94A3B8]">{log.details || log.target_entity}</p>
                  </div>
                  <span className="font-mono text-[11px] text-[#64748B]">{new Date(log.created_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}

          {subTab === 'pending' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-3">
              <h2 className="text-sm font-bold text-white">Pending Onboarding Approvals</h2>
              {(usersData.onboardingRequests || []).filter(r => r.status === 'PENDING_APPROVAL').length === 0 ? (
                <p className="text-xs text-[#94A3B8]">No pending approval requests.</p>
              ) : (usersData.onboardingRequests || []).filter(r => r.status === 'PENDING_APPROVAL').map(r => (
                <div key={r.id} className="flex items-center justify-between rounded-lg border border-[#1E304D] bg-[#101E34] px-3.5 py-2.5 text-xs">
                  <div>
                    <p className="font-bold text-white">{r.name} ({r.email})</p>
                    <p className="text-[#94A3B8]">Role: {r.target_role}</p>
                  </div>
                  {r.target_role === 'TEACHER' && (
                    <div className="flex gap-2">
                      <button type="button" onClick={() => handleOnboardingDecision(r.id, 'APPROVED')} className="rounded bg-[#064E3B] px-2.5 py-1 text-[#A7F3D0]">Approve</button>
                      <button type="button" onClick={() => handleOnboardingDecision(r.id, 'REJECTED')} className="rounded bg-[#7F1D1D] px-2.5 py-1 text-[#FECACA]">Reject</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {dashboard && subTab === 'updates' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-2.5">
              <h2 className="text-sm font-bold text-white">Recent Institutional Announcements</h2>
              {(dashboard.announcements || []).length === 0 ? (
                <p className="text-xs text-[#94A3B8]">No recent updates.</p>
              ) : (dashboard.announcements || []).map((a) => (
                <div key={a.id} className="rounded-lg border border-[#1E304D] bg-[#101E34] p-3 text-xs">
                  <p className="font-bold text-white">{a.title}</p>
                  <p className="mt-1 text-[#CBD5E1]">{a.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. INSTITUTION */}
      {route === 'oa-institution' && institutionData && (
        <div className="space-y-5">
          <SubTabs
            tabs={[
              { id: 'overview', label: 'Overview' },
              { id: 'profile', label: 'Profile' },
              { id: 'structure', label: 'Academic Structure' },
              { id: 'sessions', label: 'Academic Sessions' }
            ]}
            active={subTab}
            onChange={setSubTab}
          />

          {subTab === 'overview' && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-4"><p className="text-xs text-[#94A3B8]">Code</p><p className="mt-1 text-lg font-bold text-white font-mono">{institutionData.organization?.code}</p></div>
              <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-4"><p className="text-xs text-[#94A3B8]">Departments</p><p className="mt-1 text-lg font-bold text-[#34D399]">{departments.length}</p></div>
              <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-4"><p className="text-xs text-[#94A3B8]">Courses</p><p className="mt-1 text-lg font-bold text-[#38BDF8]">{classes.length}</p></div>
              <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-4"><p className="text-xs text-[#94A3B8]">Active Sessions</p><p className="mt-1 text-lg font-bold text-[#FBBF24]">{sessions.length}</p></div>
            </div>
          )}

          {subTab === 'profile' && (
            <form onSubmit={handleSaveInstitution} className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-6 grid gap-4 sm:grid-cols-2">
              <div><label className="mb-1 block text-xs text-[#94A3B8]">Institution Name</label><input value={instForm.name} onChange={(e) => setInstForm({ ...instForm, name: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" /></div>
              <div><label className="mb-1 block text-xs text-[#94A3B8]">Contact Email</label><input type="email" value={instForm.contact_email} onChange={(e) => setInstForm({ ...instForm, contact_email: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" /></div>
              <div><label className="mb-1 block text-xs text-[#94A3B8]">Contact Phone</label><input value={instForm.contact_phone} onChange={(e) => setInstForm({ ...instForm, contact_phone: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" /></div>
              <div><label className="mb-1 block text-xs text-[#94A3B8]">Website</label><input value={instForm.website} onChange={(e) => setInstForm({ ...instForm, website: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" /></div>
              <div className="sm:col-span-2"><label className="mb-1 block text-xs text-[#94A3B8]">Address</label><input value={instForm.address} onChange={(e) => setInstForm({ ...instForm, address: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" /></div>
              <div className="sm:col-span-2"><button type="submit" className="rounded-lg bg-[#34D399] px-5 py-2 text-xs font-bold text-[#022C22]">Save Profile</button></div>
            </form>
          )}

          {subTab === 'structure' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between"><h3 className="font-bold text-white">Institutional Hierarchy Summary</h3><button type="button" onClick={() => setActiveRoute?.('oa-academics')} className="text-[#34D399] font-semibold">Edit in Academics →</button></div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg bg-[#101E34] p-3"><p className="font-bold text-[#34D399] mb-1">Departments ({departments.length})</p>{departments.map(d => <div key={d.id}>{d.name} ({d.code})</div>)}</div>
                <div className="rounded-lg bg-[#101E34] p-3"><p className="font-bold text-[#38BDF8] mb-1">Courses ({classes.length})</p>{classes.map(c => <div key={c.id}>{c.name}</div>)}</div>
                <div className="rounded-lg bg-[#101E34] p-3"><p className="font-bold text-[#FBBF24] mb-1">Sections ({sections.length})</p>{sections.map(s => <div key={s.id}>Section {s.name}</div>)}</div>
              </div>
            </div>
          )}

          {subTab === 'sessions' && (
            <div className="grid gap-5 lg:grid-cols-2">
              <form onSubmit={(e) => { e.preventDefault(); handleCreateSession(sessionForm); }} className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">Add Academic Session</h3>
                <input placeholder="Session Name (e.g. 2026-27)" value={sessionForm.name} onChange={e => setSessionForm(p => ({ ...p, name: e.target.value }))} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
                <div className="grid grid-cols-2 gap-2">
                  <input type="date" value={sessionForm.startDate} onChange={e => setSessionForm(p => ({ ...p, startDate: e.target.value }))} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" />
                  <input type="date" value={sessionForm.endDate} onChange={e => setSessionForm(p => ({ ...p, endDate: e.target.value }))} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" />
                </div>
                <button type="submit" className="rounded-lg bg-[#34D399] px-4 py-2 text-xs font-bold text-[#022C22]">Create Session</button>
              </form>
              <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-2 text-xs">
                <h3 className="text-sm font-bold text-white">Academic Sessions</h3>
                {sessions.map(s => <div key={s.id} className="flex justify-between rounded-lg bg-[#101E34] px-3 py-2"><span>{s.name}</span><span className="text-[#94A3B8]">{s.start_date || '—'}</span></div>)}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. USERS */}
      {route === 'oa-users' && (
        <div className="space-y-5">
          <SubTabs
            tabs={[
              { id: 'overview', label: 'Overview' },
              { id: 'students', label: 'Students' },
              { id: 'teachers', label: 'Teachers' },
              { id: 'administrators', label: 'Administrators' },
              { id: 'invitations', label: `Invitations (${usersData.invitations?.length || 0})` },
              { id: 'memberships', label: 'Memberships' }
            ]}
            active={subTab}
            onChange={setSubTab}
          />

          {subTab === 'invitations' && (
            <div className="space-y-5">
              <div className="grid gap-5 lg:grid-cols-2">
                <form onSubmit={handleInviteStudent} className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white">Invite Student</h3>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input placeholder="Full Name *" value={inviteForm.fullName} onChange={(e) => setInviteForm({ ...inviteForm, fullName: e.target.value })} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
                    <input type="email" placeholder="Student Email *" value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
                    <input placeholder="Enrollment / Student ID" value={inviteForm.studentCode} onChange={(e) => setInviteForm({ ...inviteForm, studentCode: e.target.value })} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" />
                    <select value={inviteForm.departmentId} onChange={(e) => setInviteForm({ ...inviteForm, departmentId: e.target.value })} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white">
                      <option value="">Department (Optional)</option>
                      {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </div>
                  <button type="submit" className="rounded-lg bg-[#34D399] px-4 py-2 text-xs font-bold text-[#022C22]">Send Invitation</button>
                </form>

                {/* Bulk CSV Mass Upload Card */}
                <div className="rounded-xl border border-[#38BDF8]/40 bg-[#0B1628] p-5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-white">Mass Upload Students (CSV)</h3>
                      <p className="text-[11px] text-[#94A3B8]">Upload up to 500 students at once using columns: <code className="text-[#38BDF8]">fullName,email,studentCode</code></p>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadCsvTemplate}
                      className="rounded-lg border border-[#1E304D] bg-[#101E34] px-3 py-1.5 text-[11px] font-bold text-[#38BDF8] hover:bg-[#1E304D]"
                    >
                      Download Template
                    </button>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={(e) => handleBulkCsvFile(e.target.files?.[0])}
                      className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-1.5 text-[11px] text-[#CBD5E1] file:mr-2 file:rounded file:border-0 file:bg-[#38BDF8]/20 file:px-2 file:py-1 file:text-[11px] file:font-bold file:text-[#38BDF8]"
                    />
                    <select value={bulkDeptId} onChange={(e) => setBulkDeptId(e.target.value)} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white">
                      <option value="">Assign Department (Optional)</option>
                      {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </div>

                  {bulkRows.length > 0 && (
                    <div className="space-y-2">
                      <div className="max-h-36 overflow-y-auto rounded-lg border border-[#1E304D] bg-[#07101D]">
                        <table className="w-full text-left text-[11px]">
                          <thead className="bg-[#101E34] text-[#94A3B8]">
                            <tr><th className="p-2">Name</th><th className="p-2">Email</th><th className="p-2">Student ID</th></tr>
                          </thead>
                          <tbody className="divide-y divide-[#1E304D]">
                            {bulkRows.slice(0, 10).map((r, i) => (
                              <tr key={i}><td className="p-2 text-white">{r.fullName}</td><td className="p-2 text-[#CBD5E1]">{r.email}</td><td className="p-2 font-mono text-[#34D399]">{r.studentCode || '—'}</td></tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#94A3B8]">{bulkRows.length} row(s) ready{bulkRows.length > 10 ? ' (showing first 10)' : ''}</span>
                        <button
                          type="button"
                          disabled={bulkUploading}
                          onClick={handleBulkUploadSubmit}
                          className="rounded-lg bg-[#34D399] px-4 py-2 text-xs font-bold text-[#022C22] disabled:opacity-50"
                        >
                          {bulkUploading ? 'Uploading...' : `Upload & Invite All (${bulkRows.length})`}
                        </button>
                      </div>
                    </div>
                  )}

                  {bulkResult && (
                    <div className={`rounded-lg border p-2.5 text-[11px] ${bulkResult.error ? 'border-[#F43F5E]/40 bg-[#F43F5E]/10 text-[#FB7185]' : 'border-[#10B981]/40 bg-[#10B981]/10 text-[#34D399]'}`}>
                      {bulkResult.error ? (
                        <p>{bulkResult.error}</p>
                      ) : (
                        <>
                          <p className="font-bold">Invited: {bulkResult.invitedCount} · Skipped: {bulkResult.skippedCount}</p>
                          {(bulkResult.errors || []).length > 0 && (
                            <ul className="mt-1 list-disc pl-4 text-[#FBBF24]">
                              {bulkResult.errors.slice(0, 5).map((e, i) => <li key={i}>{e}</li>)}
                            </ul>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-2 text-xs">
                <h3 className="text-sm font-bold text-white">Student Invitations ({(usersData.invitations || []).length})</h3>
                {(usersData.invitations || []).length === 0 ? (
                  <p className="text-[#64748B]">No invitations sent yet. Use single invite or CSV mass upload above.</p>
                ) : (usersData.invitations || []).map(inv => (
                  <div key={inv.id} className="flex items-center justify-between rounded-lg bg-[#101E34] px-3 py-2">
                    <div><p className="font-bold text-white">{inv.name} ({inv.email})</p><p className="text-[#94A3B8]">Status: {inv.status}</p></div>
                    {inv.status === 'PENDING' && <button type="button" onClick={() => handleInvitationStatus(inv.id, 'CANCELLED')} className="text-[#F87171]">Cancel</button>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {['teachers', 'administrators'].includes(subTab) && (
            <div className="grid gap-5 lg:grid-cols-2">
              <form onSubmit={(e) => handleSubmitOnboarding(e, subTab === 'teachers' ? 'TEACHER' : 'ORG_ADMIN')} className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">Request {subTab === 'teachers' ? 'Teacher' : 'Administrator'} Onboarding (Approval Required)</h3>
                <input placeholder="Full Name *" value={onboardForm.fullName} onChange={(e) => setOnboardForm({ ...onboardForm, fullName: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
                <input type="email" placeholder="Institutional Email *" value={onboardForm.email} onChange={(e) => setOnboardForm({ ...onboardForm, email: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
                <input placeholder="Proposed Responsibilities / Designation" value={onboardForm.designation} onChange={(e) => setOnboardForm({ ...onboardForm, designation: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" />
                <button type="submit" className="rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-bold text-[#082F49]">Submit Onboarding Request</button>
              </form>
              <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-2 text-xs">
                <h3 className="text-sm font-bold text-white">Onboarding Requests</h3>
                {(usersData.onboardingRequests || []).filter(r => subTab === 'teachers' ? r.target_role === 'TEACHER' : r.target_role === 'ORG_ADMIN').map(req => (
                  <div key={req.id} className="flex items-center justify-between rounded-lg bg-[#101E34] px-3 py-2">
                    <div><p className="font-bold text-white">{req.name} ({req.email})</p><p className="text-[#94A3B8]">Status: {req.status}</p></div>
                    {req.status === 'PENDING_APPROVAL' && req.target_role === 'TEACHER' && (
                      <div className="flex gap-2">
                        <button type="button" onClick={() => handleOnboardingDecision(req.id, 'APPROVED')} className="text-[#34D399]">Approve</button>
                        <button type="button" onClick={() => handleOnboardingDecision(req.id, 'REJECTED')} className="text-[#F87171]">Reject</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {['overview', 'students', 'teachers', 'administrators', 'memberships'].includes(subTab) && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-white">Directory ({filteredMembers.length})</h3>
                <div className="flex gap-2">
                  <input value={userSearch} onChange={(e) => setUserSearch(e.target.value)} placeholder="Search name or email..." className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-1.5 text-xs text-white" />
                  <select value={userStatusFilter} onChange={(e) => setUserStatusFilter(e.target.value)} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-1.5 text-xs text-white">
                    <option value="ALL">All Statuses</option>
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="SUSPENDED">SUSPENDED</option>
                  </select>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#1E304D] text-[#94A3B8]">
                    <tr><th className="py-2 pr-3">Name</th><th className="py-2 pr-3">Email</th><th className="py-2 pr-3">Role</th><th className="py-2 pr-3">Status</th><th className="py-2">Action</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E304D]/60">
                    {filteredMembers.map(m => (
                      <tr key={m.id}>
                        <td className="py-2.5 pr-3 font-semibold text-white">{m.name} {m.is_hod ? <span className="ml-1 rounded bg-[#0C4A6E] px-1.5 py-0.5 text-[10px] text-[#BAE6FD]">HOD</span> : null}</td>
                        <td className="py-2.5 pr-3 text-[#CBD5E1]">{m.email}</td>
                        <td className="py-2.5 pr-3 text-[#38BDF8] font-mono">{m.role}</td>
                        <td className="py-2.5 pr-3">{m.account_status || m.status || 'ACTIVE'}</td>
                        <td className="py-2.5">
                          {(m.account_status || m.status || 'ACTIVE') === 'ACTIVE'
                            ? <button type="button" onClick={() => handleUserStatus(m.id, 'SUSPENDED')} className="text-[#F87171]">Suspend</button>
                            : <button type="button" onClick={() => handleUserStatus(m.id, 'ACTIVE')} className="text-[#34D399]">Reactivate</button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. ACADEMICS */}
      {route === 'oa-academics' && (
        <div className="space-y-5">
          <SubTabs
            tabs={[
              { id: 'overview', label: 'Overview' },
              { id: 'departments', label: 'Departments' },
              { id: 'courses', label: 'Courses & Streams' },
              { id: 'sections', label: 'Sections & Batches' },
              { id: 'subjects', label: 'Subjects' },
              { id: 'enrollments', label: 'Enrollments' },
              { id: 'assignments', label: 'Teacher Assignments' }
            ]}
            active={subTab}
            onChange={setSubTab}
          />

          {subTab === 'overview' && (
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-4"><p className="text-xs text-[#94A3B8]">Departments</p><p className="mt-1 text-2xl font-bold text-[#34D399]">{departments.length}</p></div>
              <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-4"><p className="text-xs text-[#94A3B8]">Courses</p><p className="mt-1 text-2xl font-bold text-[#38BDF8]">{classes.length}</p></div>
              <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-4"><p className="text-xs text-[#94A3B8]">Sections</p><p className="mt-1 text-2xl font-bold text-[#FBBF24]">{sections.length}</p></div>
              <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-4"><p className="text-xs text-[#94A3B8]">Subjects</p><p className="mt-1 text-2xl font-bold text-[#2DD4BF]">{subjects.length}</p></div>
            </div>
          )}

          {subTab === 'departments' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-4">
              <form onSubmit={handleCreateDept} className="flex flex-wrap gap-2">
                <input placeholder="Department Name *" value={deptForm.name} onChange={e => setDeptForm({ ...deptForm, name: e.target.value })} className="flex-1 rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
                <input placeholder="Code *" value={deptForm.code} onChange={e => setDeptForm({ ...deptForm, code: e.target.value })} className="w-28 rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
                <button type="submit" className="rounded-lg bg-[#34D399] px-4 py-2 text-xs font-bold text-[#022C22]">Add Department</button>
              </form>
              <div className="space-y-2 text-xs">{departments.map(d => <div key={d.id} className="flex justify-between rounded-lg bg-[#101E34] px-3 py-2"><span>{d.name} ({d.code})</span><button type="button" onClick={() => handleDeleteStructure('department', d.id)} className="text-[#F87171]"><Trash2 className="h-3.5 w-3.5" /></button></div>)}</div>
            </div>
          )}

          {subTab === 'courses' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-4">
              <form onSubmit={handleCreateClass} className="grid gap-2 sm:grid-cols-4">
                <select value={classForm.departmentId} onChange={e => setClassForm({ ...classForm, departmentId: e.target.value })} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required><option value="">Select Department</option>{departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
                <input placeholder="Course Name *" value={classForm.name} onChange={e => setClassForm({ ...classForm, name: e.target.value })} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
                <input placeholder="Code *" value={classForm.code} onChange={e => setClassForm({ ...classForm, code: e.target.value })} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
                <button type="submit" className="rounded-lg bg-[#34D399] px-4 py-2 text-xs font-bold text-[#022C22]">Add Course</button>
              </form>
              <div className="space-y-2 text-xs">{classes.map(c => <div key={c.id} className="flex justify-between rounded-lg bg-[#101E34] px-3 py-2"><span>{c.name} ({c.code})</span><button type="button" onClick={() => handleDeleteStructure('class', c.id)} className="text-[#F87171]"><Trash2 className="h-3.5 w-3.5" /></button></div>)}</div>
            </div>
          )}

          {subTab === 'sections' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-4">
              <form onSubmit={handleCreateSection} className="flex flex-wrap gap-2">
                <select value={sectionForm.classId} onChange={e => setSectionForm({ ...sectionForm, classId: e.target.value })} className="flex-1 rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required><option value="">Select Course</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                <input placeholder="Section (e.g. A) *" value={sectionForm.name} onChange={e => setSectionForm({ ...sectionForm, name: e.target.value })} className="w-32 rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
                <button type="submit" className="rounded-lg bg-[#34D399] px-4 py-2 text-xs font-bold text-[#022C22]">Add Section</button>
              </form>
              <div className="space-y-2 text-xs">{sections.map(s => <div key={s.id} className="flex justify-between rounded-lg bg-[#101E34] px-3 py-2"><span>Section {s.name} (Cap: {s.capacity})</span><button type="button" onClick={() => handleDeleteStructure('section', s.id)} className="text-[#F87171]"><Trash2 className="h-3.5 w-3.5" /></button></div>)}</div>
            </div>
          )}

          {subTab === 'subjects' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-4">
              <form onSubmit={handleCreateSubject} className="grid gap-2 sm:grid-cols-4">
                <select value={subjectForm.departmentId} onChange={e => setSubjectForm({ ...subjectForm, departmentId: e.target.value })} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required><option value="">Select Department</option>{departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
                <input placeholder="Subject Name *" value={subjectForm.name} onChange={e => setSubjectForm({ ...subjectForm, name: e.target.value })} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
                <input placeholder="Code *" value={subjectForm.code} onChange={e => setSubjectForm({ ...subjectForm, code: e.target.value })} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
                <button type="submit" className="rounded-lg bg-[#34D399] px-4 py-2 text-xs font-bold text-[#022C22]">Add Subject</button>
              </form>
              <div className="space-y-2 text-xs">{subjects.map(sub => <div key={sub.id} className="flex justify-between rounded-lg bg-[#101E34] px-3 py-2"><span>{sub.name} ({sub.code})</span><button type="button" onClick={() => handleDeleteStructure('subject', sub.id)} className="text-[#F87171]"><Trash2 className="h-3.5 w-3.5" /></button></div>)}</div>
            </div>
          )}

          {subTab === 'enrollments' && (
            <form onSubmit={handleEnrollStudent} className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-3 max-w-xl">
              <h3 className="text-sm font-bold text-white">Enroll Student to Academic Structure</h3>
              <select value={enrollForm.userId} onChange={e => setEnrollForm({ ...enrollForm, userId: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required><option value="">Select Student</option>{(usersData.members || []).filter(m => m.role === 'STUDENT').map(s => <option key={s.id} value={s.id}>{s.name} ({s.email})</option>)}</select>
              <select value={enrollForm.departmentId} onChange={e => setEnrollForm({ ...enrollForm, departmentId: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required><option value="">Select Department</option>{departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
              <select value={enrollForm.classId} onChange={e => setEnrollForm({ ...enrollForm, classId: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required><option value="">Select Course</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
              <select value={enrollForm.sectionId} onChange={e => setEnrollForm({ ...enrollForm, sectionId: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required><option value="">Select Section</option>{sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              <input placeholder="Roll / Enrollment Number" value={enrollForm.rollNumber} onChange={e => setEnrollForm({ ...enrollForm, rollNumber: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" />
              <button type="submit" className="rounded-lg bg-[#34D399] px-5 py-2 text-xs font-bold text-[#022C22]">Save Enrollment</button>
            </form>
          )}

          {subTab === 'assignments' && (
            <form onSubmit={handleAssignTeacher} className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-3 max-w-xl">
              <h3 className="text-sm font-bold text-white">Assign Teacher (Department, Section, Subject, HOD Privilege)</h3>
              <select value={teacherAssignForm.userId} onChange={e => setTeacherAssignForm({ ...teacherAssignForm, userId: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required><option value="">Select Teacher</option>{(usersData.members || []).filter(m => m.role === 'TEACHER').map(t => <option key={t.id} value={t.id}>{t.name} ({t.email})</option>)}</select>
              <select value={teacherAssignForm.departmentId} onChange={e => setTeacherAssignForm({ ...teacherAssignForm, departmentId: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required><option value="">Select Department</option>{departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
              <select value={teacherAssignForm.sectionId} onChange={e => setTeacherAssignForm({ ...teacherAssignForm, sectionId: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required><option value="">Select Section</option>{sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              <select value={teacherAssignForm.subjectId} onChange={e => setTeacherAssignForm({ ...teacherAssignForm, subjectId: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required><option value="">Select Subject</option>{subjects.map(sub => <option key={sub.id} value={sub.id}>{sub.name}</option>)}</select>
              <label className="flex items-center gap-2 text-xs text-[#CBD5E1]"><input type="checkbox" checked={teacherAssignForm.isHod} onChange={e => setTeacherAssignForm({ ...teacherAssignForm, isHod: e.target.checked })} /> Grant HOD Department Coordinator Privilege</label>
              <button type="submit" className="rounded-lg bg-[#38BDF8] px-5 py-2 text-xs font-bold text-[#082F49]">Assign Teacher</button>
            </form>
          )}
        </div>
      )}

      {/* 5. ASSESSMENTS + 7-TAB DETAIL VIEW */}
      {route === 'oa-assessments' && !detailQuiz && (
        <div className="space-y-5">
          <SubTabs
            tabs={[
              { id: 'overview', label: 'Overview' },
              { id: 'all', label: `All Assessments (${assessments.length})` },
              { id: 'create', label: 'Create Assessment' },
              { id: 'drafts', label: 'Drafts' },
              { id: 'scheduled', label: 'Scheduled' },
              { id: 'active', label: 'Active' },
              { id: 'completed', label: 'Completed' },
              { id: 'archived', label: 'Archived' }
            ]}
            active={subTab}
            onChange={(id) => {
              if (id === 'create') setActiveRoute?.('quiz-studio');
              else setSubTab(id);
            }}
          />

          <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input value={assessSearch} onChange={e => setAssessSearch(e.target.value)} placeholder="Search assessments..." className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-1.5 text-xs text-white w-64" />
              <button type="button" onClick={() => setActiveRoute?.('quiz-studio')} className="inline-flex items-center gap-1.5 rounded-lg bg-[#34D399] px-3.5 py-2 text-xs font-bold text-[#022C22]">
                <Plus className="h-3.5 w-3.5" /> Create Assessment
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#1E304D] text-[#94A3B8]">
                  <tr><th className="py-2 pr-3">Title</th><th className="py-2 pr-3">Creator</th><th className="py-2 pr-3">Attempts</th><th className="py-2 pr-3">Status</th><th className="py-2">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-[#1E304D]/60">
                  {filteredAssessments.map(a => (
                    <tr key={a.id}>
                      <td className="py-2.5 pr-3 font-semibold text-white">{a.title}</td>
                      <td className="py-2.5 pr-3 text-[#CBD5E1]">{a.creator_name}</td>
                      <td className="py-2.5 pr-3">{a.attempt_count || 0}</td>
                      <td className="py-2.5 pr-3"><span className="rounded bg-[#182842] px-2 py-0.5 text-[10px] font-bold text-[#34D399]">{a.status}</span></td>
                      <td className="py-2.5 flex flex-wrap gap-1.5">
                        <button type="button" onClick={() => openAssessmentDetail(a.id)} className="rounded border border-[#38BDF8]/40 px-2.5 py-1 text-[11px] text-[#38BDF8]">Inspect (7 Tabs)</button>
                        {a.status !== 'PUBLISHED' && <button type="button" onClick={() => handleQuizLifecycle(a.id, 'PUBLISHED')} className="rounded bg-[#064E3B] px-2 py-1 text-[11px] text-[#A7F3D0]">Publish</button>}
                        {a.status === 'PUBLISHED' && <button type="button" onClick={() => handleQuizLifecycle(a.id, 'DRAFT')} className="rounded bg-[#78350F] px-2 py-1 text-[11px] text-[#FDE68A]">Pause</button>}
                        {a.status !== 'ARCHIVED' && <button type="button" onClick={() => handleQuizLifecycle(a.id, 'ARCHIVED')} className="rounded bg-[#182842] px-2 py-1 text-[11px] text-slate-300">Archive</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ASSESSMENT 7-TAB DETAIL WORKSPACE */}
      {route === 'oa-assessments' && detailQuiz && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setDetailQuiz(null)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#38BDF8]">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Assessments
            </button>
            <span className="text-xs font-bold text-white">{detailQuiz.quiz.title} ({detailQuiz.quiz.status})</span>
          </div>

          <SubTabs
            tabs={[
              { id: 'overview', label: 'Overview' },
              { id: 'questions', label: `Questions (${detailQuiz.questions?.length || 0})` },
              { id: 'participants', label: `Participants (${detailQuiz.assignments?.length || 0})` },
              { id: 'submissions', label: `Submissions (${submissionsList.length})` },
              { id: 'results', label: `Results (${resultsList.length})` },
              { id: 'analytics', label: 'Analytics' },
              { id: 'history', label: 'Activity History' }
            ]}
            active={detailTab}
            onChange={setDetailTab}
          />

          {detailTab === 'overview' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 grid gap-4 sm:grid-cols-4 text-xs">
              <div><p className="text-[#94A3B8]">Creator</p><p className="font-bold text-white mt-1">{detailQuiz.quiz.creator_name}</p></div>
              <div><p className="text-[#94A3B8]">Questions</p><p className="font-bold text-[#34D399] mt-1">{detailQuiz.questions?.length || 0}</p></div>
              <div><p className="text-[#94A3B8]">Total Attempts</p><p className="font-bold text-[#38BDF8] mt-1">{detailQuiz.submissionStats?.total_attempts || 0}</p></div>
              <div><p className="text-[#94A3B8]">Average %</p><p className="font-bold text-[#FBBF24] mt-1">{detailQuiz.submissionStats?.avg_pct ?? '—'}%</p></div>
            </div>
          )}

          {detailTab === 'questions' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-2 text-xs">
              {(detailQuiz.questions || []).map((q, i) => (
                <div key={q.id} className="rounded-lg bg-[#101E34] p-3 flex justify-between">
                  <span><strong>Q{i + 1}.</strong> {q.question_text}</span>
                  <span className="text-[#94A3B8] font-mono">{q.question_type} · {q.marks}m</span>
                </div>
              ))}
            </div>
          )}

          {detailTab === 'participants' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-2 text-xs">
              {(detailQuiz.assignments || []).length === 0 ? <p className="text-[#94A3B8]">No scoped assignments.</p> : detailQuiz.assignments.map(a => (
                <div key={a.id} className="rounded-lg bg-[#101E34] p-3">{[a.department_name, a.class_name, a.section_name].filter(Boolean).join(' · ') || 'Institution-wide'}</div>
              ))}
            </div>
          )}

          {detailTab === 'submissions' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#FBBF24]/40 bg-[#78350F]/30 px-4 py-2.5 text-xs text-[#FDE68A] flex items-center gap-2">
                <Eye className="h-4 w-4" />
                <span><strong>Read-Only Submission Inspection:</strong> Every submission open is logged in audit history. Student answers cannot be edited.</span>
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-4 space-y-2 text-xs">
                  {submissionsList.map(s => (
                    <div key={s.id} className="flex items-center justify-between rounded-lg bg-[#101E34] px-3 py-2">
                      <div><p className="font-bold text-white">{s.student_name}</p><p className="text-[#94A3B8]">Score: {s.score}/{s.max_score}</p></div>
                      <button type="button" onClick={() => handleInspectSubmission(s.id)} className="rounded bg-[#0C4A6E] px-2.5 py-1 text-[#BAE6FD]">View</button>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-4 text-xs space-y-2">
                  {!selectedSubmission ? <p className="text-[#94A3B8]">Select a submission to inspect question-by-question responses.</p> : (
                    (selectedSubmission.answers || []).map((ans, idx) => (
                      <div key={ans.id || idx} className="rounded-lg bg-[#101E34] p-3">
                        <p className="font-semibold text-white">Q{idx + 1}. {ans.question_text}</p>
                        <p className="text-[#CBD5E1] mt-1">Answer: {ans.user_answer || '—'}</p>
                        <p className="text-[#94A3B8]">Marks: {ans.earned_score ?? 0}/{ans.max_marks}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {detailTab === 'results' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-3 text-xs">
              {resultsList.map(r => (
                <div key={r.id} className="flex items-center justify-between rounded-lg bg-[#101E34] px-3.5 py-2.5">
                  <div><p className="font-bold text-white">{r.student_name} ({r.student_email})</p><p className="text-[#94A3B8]">Score: {r.score}/{r.max_score}</p></div>
                  <button type="button" onClick={() => { setCorrectionModal(r); setCorrectionScore(String(r.score ?? 0)); setCorrectionReason(''); }} className="rounded border border-[#FBBF24]/40 px-2.5 py-1 text-[#FBBF24]">Modify Result</button>
                </div>
              ))}
              {correctionModal && (
                <form onSubmit={handleApplyResultCorrection} className="rounded-xl border border-[#FBBF24]/40 bg-[#07101D] p-4 space-y-2.5">
                  <p className="font-bold text-[#FBBF24]">Modify Result — {correctionModal.student_name} (Original: {correctionModal.score})</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input type="number" step="0.5" value={correctionScore} onChange={e => setCorrectionScore(e.target.value)} className="rounded-lg border border-[#1E304D] bg-[#0B1628] px-3 py-2 text-white" required />
                    <input placeholder="Mandatory Reason *" value={correctionReason} onChange={e => setCorrectionReason(e.target.value)} className="rounded-lg border border-[#1E304D] bg-[#0B1628] px-3 py-2 text-white" required />
                  </div>
                  <div className="flex gap-2">
                    <button type="submit" className="rounded-lg bg-[#FBBF24] px-4 py-1.5 font-bold text-[#451A03]">Confirm &amp; Audit</button>
                    <button type="button" onClick={() => setCorrectionModal(null)} className="rounded-lg border border-[#1E304D] px-4 py-1.5 text-slate-300">Cancel</button>
                  </div>
                </form>
              )}
            </div>
          )}

          {detailTab === 'analytics' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 text-xs">
              <p>Completed Submissions: {detailQuiz.submissionStats?.completed || 0} / {detailQuiz.submissionStats?.total_attempts || 0} &bull; Average Score: {detailQuiz.submissionStats?.avg_pct ?? '—'}%</p>
            </div>
          )}

          {detailTab === 'history' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-2 text-xs">
              {(detailQuiz.audits || []).map(a => <div key={a.id} className="rounded-lg bg-[#101E34] px-3 py-2">{a.action} — {a.details}</div>)}
            </div>
          )}
        </div>
      )}

      {/* 6. CALENDAR */}
      {route === 'oa-calendar' && (
        <OrgCalendarModule
          events={calendarData.events}
          assessments={calendarData.assessments}
          sessions={calendarData.sessions}
          departments={departments}
          classes={classes}
          sections={sections}
          onCreateEvent={async (payload) => {
            await apiCall('/api/v1/org-admin/calendar/events', { method: 'POST', body: JSON.stringify(payload) });
            notifySuccess('Calendar event scheduled.');
            loadRouteData();
          }}
          onUpdateEvent={async (id, payload) => {
            await apiCall(`/api/v1/org-admin/calendar/events/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
            notifySuccess('Calendar event updated.');
            loadRouteData();
          }}
          onCancelEvent={async (id) => {
            await apiCall(`/api/v1/org-admin/calendar/events/${id}/cancel`, { method: 'PATCH' });
            notifySuccess('Calendar event cancelled.');
            loadRouteData();
          }}
          onCreateSession={handleCreateSession}
        />
      )}

      {/* 7. ANALYTICS & REPORTS */}
      {route === 'oa-analytics' && analyticsData && (
        <div className="space-y-5">
          <SubTabs
            tabs={[
              { id: 'overview', label: 'Overview' },
              { id: 'assessments', label: 'Assessment Analytics' },
              { id: 'students', label: 'Student Analytics' },
              { id: 'teachers', label: 'Teacher Analytics' },
              { id: 'departments', label: 'Department Analytics' },
              { id: 'reports', label: 'Reports' }
            ]}
            active={subTab}
            onChange={setSubTab}
          />
          <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <select value={analyticsDeptFilter} onChange={e => setAnalyticsDeptFilter(e.target.value)} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-1.5 text-xs text-white">
                <option value="ALL">All Departments</option>
                {departments.map(d => <option key={d.id} value={d.name}>{d.name}</option>)}
              </select>
              <button type="button" onClick={handleExportAnalyticsCsv} className="inline-flex items-center gap-1.5 rounded-lg bg-[#34D399] px-3.5 py-1.5 text-xs font-bold text-[#022C22]">
                <Download className="h-3.5 w-3.5" /> Export CSV Report
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg border border-[#1E304D] bg-[#101E34] p-3.5">
                <span className="text-[#94A3B8] block">Departments</span>
                <span className="text-xl font-black text-white font-mono mt-1 block">{(analyticsData.deptStats || []).length}</span>
              </div>
              <div className="rounded-lg border border-[#1E304D] bg-[#101E34] p-3.5">
                <span className="text-[#94A3B8] block">Active Students</span>
                <span className="text-xl font-black text-[#34D399] font-mono mt-1 block">
                  {(analyticsData.deptStats || []).reduce((s, d) => s + Number(d.students || 0), 0)}
                </span>
              </div>
              <div className="rounded-lg border border-[#1E304D] bg-[#101E34] p-3.5">
                <span className="text-[#94A3B8] block">Total Quizzes</span>
                <span className="text-xl font-black text-[#38BDF8] font-mono mt-1 block">
                  {(analyticsData.subjectPerf || []).reduce((s, r) => s + Number(r.quiz_count || 0), 0)}
                </span>
              </div>
              <div className="rounded-lg border border-[#1E304D] bg-[#101E34] p-3.5">
                <span className="text-[#94A3B8] block">Completed Attempts</span>
                <span className="text-xl font-black text-[#FBBF24] font-mono mt-1 block">
                  {(analyticsData.subjectPerf || []).reduce((s, r) => s + Number(r.attempt_count || 0), 0)}
                </span>
              </div>
            </div>

            {(subTab === 'overview' || subTab === 'departments' || subTab === 'teachers') && (
              <div className={`grid gap-4 text-xs ${subTab === 'overview' ? 'lg:grid-cols-2' : 'grid-cols-1'}`}>
                {(subTab === 'overview' || subTab === 'departments') && (
                  <div className="rounded-lg bg-[#101E34] p-4 space-y-3 border border-[#1E304D]">
                    <h3 className="font-bold text-white">Department Participation</h3>
                    {(() => {
                      const list = (analyticsData.deptStats || []).filter(d => analyticsDeptFilter === 'ALL' || d.name === analyticsDeptFilter);
                      const maxVal = Math.max(1, ...list.map(x => Number(x.students || 0)));
                      return list.length === 0 ? (
                        <p className="text-[#64748B]">No department data recorded yet.</p>
                      ) : list.map(d => (
                        <div key={d.id} className="space-y-1">
                          <div className="flex justify-between">
                            <span className="text-[#E2E8F0] font-semibold">{d.name}</span>
                            <span className="font-bold text-[#34D399] font-mono">{d.students} Students</span>
                          </div>
                          <div className="h-2.5 rounded-full bg-[#07101D] overflow-hidden">
                            <div className="h-full rounded-full bg-[#34D399]" style={{ width: `${Math.round((Number(d.students || 0) / maxVal) * 100)}%` }} />
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                )}

                {(subTab === 'overview' || subTab === 'teachers') && (
                  <div className="rounded-lg bg-[#101E34] p-4 space-y-3 border border-[#1E304D]">
                    <h3 className="font-bold text-white">Teacher Workload (Quizzes Authored)</h3>
                    {(() => {
                      const list = analyticsData.teacherActivity || [];
                      const maxVal = Math.max(1, ...list.map(x => Number(x.quizzes_created || 0)));
                      return list.length === 0 ? (
                        <p className="text-[#64748B]">No teacher activity recorded yet.</p>
                      ) : list.map(t => (
                        <div key={t.id} className="space-y-1">
                          <div className="flex justify-between">
                            <span className="text-[#E2E8F0] font-semibold">{t.name}</span>
                            <span className="font-bold text-[#38BDF8] font-mono">{t.quizzes_created} Quizzes</span>
                          </div>
                          <div className="h-2.5 rounded-full bg-[#07101D] overflow-hidden">
                            <div className="h-full rounded-full bg-[#38BDF8]" style={{ width: `${Math.round((Number(t.quizzes_created || 0) / maxVal) * 100)}%` }} />
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                )}
              </div>
            )}

            {(subTab === 'overview' || subTab === 'assessments') && (
              <div className="rounded-lg bg-[#101E34] p-4 space-y-3 border border-[#1E304D] text-xs">
                <h3 className="font-bold text-white">Subject &amp; Assessment Performance Breakdown</h3>
                {(analyticsData.subjectPerf || []).length === 0 ? (
                  <p className="text-[#64748B]">No subject attempts recorded yet.</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {(analyticsData.subjectPerf || []).map((s, idx) => (
                      <div key={s.subject || idx} className="rounded-lg bg-[#0B1628] border border-[#1E304D] p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-white truncate">{s.subject || 'General'}</span>
                          <span className="font-mono font-bold text-[#34D399]">{s.avg_pct != null ? `${s.avg_pct}%` : '—'}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#07101D] overflow-hidden">
                          <div className="h-full rounded-full bg-[#10B981]" style={{ width: `${Math.min(100, Number(s.avg_pct || 0))}%` }} />
                        </div>
                        <p className="text-[11px] text-[#94A3B8] font-mono">{s.quiz_count} quizzes · {s.attempt_count} attempts</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {subTab === 'students' && (
              <div className="rounded-lg bg-[#101E34] p-4 space-y-3 border border-[#1E304D] text-xs">
                <h3 className="font-bold text-white">Student Participation Summary by Department</h3>
                {(analyticsData.deptStats || []).length === 0 ? (
                  <p className="text-[#64748B]">No student enrollment data available.</p>
                ) : (
                  <table className="w-full text-left">
                    <thead className="text-[10px] uppercase text-[#94A3B8] font-mono border-b border-[#1E304D]">
                      <tr><th className="py-2">Department</th><th className="py-2">Active Students</th><th className="py-2">Status</th></tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E304D]">
                      {(analyticsData.deptStats || []).filter(d => analyticsDeptFilter === 'ALL' || d.name === analyticsDeptFilter).map(d => (
                        <tr key={d.id}>
                          <td className="py-2.5 font-semibold text-white">{d.name}</td>
                          <td className="py-2.5 font-mono font-bold text-[#34D399]">{d.students}</td>
                          <td className="py-2.5"><span className="px-2 py-0.5 rounded bg-[#10B981]/15 text-[#34D399] text-[10px] font-bold">Active</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {subTab === 'reports' && (
              <div className="rounded-lg bg-[#101E34] p-5 space-y-3 border border-[#1E304D] text-xs">
                <h3 className="font-bold text-white text-sm">Downloadable Institutional Reports</h3>
                <p className="text-[#94A3B8]">Export real-time department, teacher, and subject performance snapshots as CSV spreadsheets for academic reviews.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg bg-[#0B1628] border border-[#1E304D] p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-white">Subject &amp; Department Analytics CSV</p>
                      <p className="text-[11px] text-[#94A3B8]">Includes quiz counts, attempt volume, and average scores.</p>
                    </div>
                    <button type="button" onClick={handleExportAnalyticsCsv} className="shrink-0 rounded-lg bg-[#34D399] px-3 py-1.5 text-xs font-bold text-[#022C22]">
                      Export CSV
                    </button>
                  </div>
                  <div className="rounded-lg bg-[#0B1628] border border-[#1E304D] p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-white">Department Participation Snapshot</p>
                      <p className="text-[11px] text-[#94A3B8]">{(analyticsData.deptStats || []).length} department(s) · {(analyticsData.teacherActivity || []).length} active teacher(s).</p>
                    </div>
                    <button type="button" onClick={handleExportAnalyticsCsv} className="shrink-0 rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-3 py-1.5 text-xs font-bold text-[#38BDF8]">
                      Download
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 7B. INVITATIONS & APPROVALS */}
      {route === 'oa-invitations' && (
        <SecondaryNavLayout
          title="Invitations & Approvals"
          accent="emerald"
          activeId={subTab}
          onChange={setSubTab}
          items={[
            { id: 'student-invites', label: 'Student Invitations', badge: (usersData.invitations || []).filter(i => i.status === 'PENDING').length },
            { id: 'teacher-invites', label: 'Teacher Invitations' },
            { id: 'admin-invites', label: 'Administrator Invitations' },
            { id: 'pending', label: 'Pending Approvals', badge: (usersData.onboardingRequests || []).filter(r => r.status === 'PENDING').length },
            { id: 'history', label: 'Invitation History', badge: (usersData.invitations || []).length }
          ]}
        >
          <div className="space-y-4">
            {subTab === 'student-invites' && (
              <div className="space-y-4">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await apiCall('/api/v1/org-admin/students/invite', { method: 'POST', body: JSON.stringify(inviteForm) });
                      notifySuccess('Student invitation sent.');
                      setInviteForm({ email: '', fullName: '', studentCode: '', departmentId: '', classId: '', sectionId: '' });
                      loadRouteData();
                    } catch (err) {
                      notifyError(err);
                    }
                  }}
                  className="dashboard-card p-5 space-y-3"
                >
                  <h3 className="text-sm font-bold text-white">Invite Individual Student</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input type="text" required placeholder="Full Name *" value={inviteForm.fullName} onChange={e => setInviteForm(p => ({ ...p, fullName: e.target.value }))} className="input-field text-xs py-2" />
                    <input type="email" required placeholder="Student Email *" value={inviteForm.email} onChange={e => setInviteForm(p => ({ ...p, email: e.target.value }))} className="input-field text-xs py-2" />
                    <input type="text" placeholder="Student ID / Roll Code" value={inviteForm.studentCode} onChange={e => setInviteForm(p => ({ ...p, studentCode: e.target.value }))} className="input-field text-xs py-2" />
                  </div>
                  <div className="flex flex-wrap gap-3 items-center">
                    <select value={inviteForm.departmentId} onChange={e => setInviteForm(p => ({ ...p, departmentId: e.target.value }))} className="input-field text-xs py-2">
                      <option value="">Select Department (optional)</option>
                      {(institutionData?.departments || []).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                    <button type="submit" className="btn-emerald-primary text-xs py-2 px-4 font-bold flex items-center gap-1.5"><Send size={13} /> Send Student Invite</button>
                    <button type="button" onClick={handleDownloadCsvTemplate} className="btn-secondary text-xs py-2 px-3 flex items-center gap-1.5"><Download size={13} /> CSV Template</button>
                  </div>
                </form>

                <div className="dashboard-card p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white">Bulk CSV Student Upload</h3>
                  <input type="file" accept=".csv,text/csv" onChange={e => handleBulkCsvFile(e.target.files?.[0])} className="text-xs text-[#CBD5E1]" />
                  {bulkRows.length > 0 && (
                    <div className="flex items-center justify-between gap-3 pt-2">
                      <span className="text-xs text-[#34D399] font-semibold">{bulkRows.length} rows ready to import</span>
                      <button type="button" disabled={bulkUploading} onClick={handleBulkUploadSubmit} className="btn-emerald-primary text-xs py-1.5 px-4 font-bold">
                        {bulkUploading ? 'Uploading...' : 'Import Students'}
                      </button>
                    </div>
                  )}
                  {bulkResult?.error && <p className="text-xs text-[#F43F5E]">{bulkResult.error}</p>}
                  {bulkResult?.invitedCount !== undefined && <p className="text-xs text-[#34D399]">Imported {bulkResult.invitedCount} students.</p>}
                </div>
              </div>
            )}

            {(subTab === 'teacher-invites' || subTab === 'admin-invites') && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const roleTarget = subTab === 'admin-invites' ? 'ORG_ADMIN' : 'TEACHER';
                    await apiCall('/api/v1/org-admin/onboarding/request', {
                      method: 'POST',
                      body: JSON.stringify({ ...onboardForm, targetRole: roleTarget })
                    });
                    notifySuccess(`${roleTarget} onboarding request submitted for approval.`);
                    setOnboardForm({ targetRole: roleTarget, email: '', fullName: '', departmentId: '', designation: '' });
                    loadRouteData();
                  } catch (err) {
                    notifyError(err);
                  }
                }}
                className="dashboard-card p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-white">
                    {subTab === 'admin-invites' ? 'Request Organizational Administrator Onboarding' : 'Request Teacher Onboarding'}
                  </h3>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30">
                    REQUIRES APPROVAL
                  </span>
                </div>
                {subTab === 'admin-invites' && (
                  <p className="text-xs text-[#94A3B8]">Organizational Admins can request institutional administrators only — Super Admin accounts cannot be created from this workspace.</p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input type="text" required placeholder="Full Name *" value={onboardForm.fullName} onChange={e => setOnboardForm(p => ({ ...p, fullName: e.target.value }))} className="input-field text-xs py-2" />
                  <input type="email" required placeholder="Official Email *" value={onboardForm.email} onChange={e => setOnboardForm(p => ({ ...p, email: e.target.value }))} className="input-field text-xs py-2" />
                  <input type="text" placeholder="Designation (e.g., Assistant Professor)" value={onboardForm.designation} onChange={e => setOnboardForm(p => ({ ...p, designation: e.target.value }))} className="input-field text-xs py-2" />
                  <select value={onboardForm.departmentId} onChange={e => setOnboardForm(p => ({ ...p, departmentId: e.target.value }))} className="input-field text-xs py-2">
                    <option value="">Select Department (optional)</option>
                    {(institutionData?.departments || []).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <button type="submit" className="btn-emerald-primary text-xs py-2 px-4 font-bold">Submit Onboarding Request</button>
              </form>
            )}

            {subTab === 'pending' && (
              <div className="dashboard-card overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-[#1E304D] text-[10px] uppercase text-[#94A3B8]">
                    <tr><th className="p-3">Applicant</th><th className="p-3">Role</th><th className="p-3">Email</th><th className="p-3">Status</th><th className="p-3">Action</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E304D]/60">
                    {(usersData.onboardingRequests || []).filter(r => r.status === 'PENDING').length === 0 ? (
                      <tr><td colSpan={5} className="p-6 text-center text-[#94A3B8]">No pending onboarding approvals.</td></tr>
                    ) : (usersData.onboardingRequests || []).filter(r => r.status === 'PENDING').map((r) => (
                      <tr key={r.id}>
                        <td className="p-3 font-semibold text-white">{r.full_name}</td>
                        <td className="p-3 font-mono text-[#38BDF8]">{r.target_role}</td>
                        <td className="p-3 text-[#CBD5E1]">{r.email}</td>
                        <td className="p-3"><span className="px-2 py-0.5 rounded bg-[#F59E0B]/20 text-[#FBBF24] text-[10px] font-bold">{r.status}</span></td>
                        <td className="p-3 flex gap-2">
                          <button type="button" onClick={async () => { try { await apiCall(`/api/v1/org-admin/onboarding/${r.id}/decision`, { method: 'POST', body: JSON.stringify({ decision: 'APPROVED' }) }); notifySuccess('Approved.'); loadRouteData(); } catch (e) { notifyError(e); } }} className="px-2.5 py-1 rounded bg-[#10B981]/20 text-[#34D399] font-bold">Approve</button>
                          <button type="button" onClick={async () => { try { await apiCall(`/api/v1/org-admin/onboarding/${r.id}/decision`, { method: 'POST', body: JSON.stringify({ decision: 'REJECTED' }) }); notifySuccess('Rejected.'); loadRouteData(); } catch (e) { notifyError(e); } }} className="px-2.5 py-1 rounded bg-[#F43F5E]/20 text-[#F43F5E] font-bold">Reject</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {subTab === 'history' && (
              <div className="dashboard-card overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-[#1E304D] text-[10px] uppercase text-[#94A3B8]">
                    <tr><th className="p-3">Student</th><th className="p-3">Email</th><th className="p-3">Code</th><th className="p-3">Status</th><th className="p-3">Sent</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E304D]/60">
                    {(usersData.invitations || []).length === 0 ? (
                      <tr><td colSpan={5} className="p-6 text-center text-[#94A3B8]">No student invitations sent yet.</td></tr>
                    ) : (usersData.invitations || []).map((inv) => (
                      <tr key={inv.id}>
                        <td className="p-3 font-semibold text-white">{inv.full_name}</td>
                        <td className="p-3 text-[#CBD5E1]">{inv.email}</td>
                        <td className="p-3 font-mono text-[#38BDF8]">{inv.student_code || '—'}</td>
                        <td className="p-3"><span className="px-2 py-0.5 rounded bg-[#1E304D] text-[#CBD5E1] text-[10px] font-bold">{inv.status}</span></td>
                        <td className="p-3 text-[#64748B]">{inv.created_at ? new Date(inv.created_at).toLocaleDateString() : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </SecondaryNavLayout>
      )}

      {/* 8. ANNOUNCEMENTS */}
      {route === 'oa-announcements' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SubTabs
              tabs={[
                { id: 'all', label: `All (${announcements.length})` },
                { id: 'create', label: 'Create' },
                { id: 'scheduled', label: 'Scheduled' },
                { id: 'published', label: 'Published' },
                { id: 'archived', label: 'Archived' }
              ]}
              active={subTab}
              onChange={setSubTab}
            />
            {subTab !== 'create' && (
              <button
                type="button"
                onClick={() => setSubTab('create')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#34D399] px-3.5 py-2 text-xs font-bold text-[#022C22] hover:bg-[#10B981]"
              >
                + New Announcement
              </button>
            )}
          </div>
          {subTab === 'create' ? (
            <form onSubmit={handlePublishAnnouncement} className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-3 max-w-2xl text-xs">
              <input placeholder="Title *" value={announceForm.title} onChange={e => setAnnounceForm({ ...announceForm, title: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-white" required />
              <div className="grid gap-2 sm:grid-cols-3">
                <select value={announceForm.targetAudience} onChange={e => setAnnounceForm({ ...announceForm, targetAudience: e.target.value })} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-white">
                  <option value="ALL">Entire Institution</option>
                  <option value="STUDENTS">Students</option>
                  <option value="TEACHERS">Teachers</option>
                </select>
                <select value={announceForm.status} onChange={e => setAnnounceForm({ ...announceForm, status: e.target.value })} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-white">
                  <option value="PUBLISHED">Publish Immediately</option>
                  <option value="DRAFT">Save as Draft</option>
                  <option value="SCHEDULED">Schedule</option>
                </select>
                <select value={announceForm.targetDepartmentId} onChange={e => setAnnounceForm({ ...announceForm, targetDepartmentId: e.target.value })} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-white">
                  <option value="">All Departments</option>
                  {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <textarea rows={4} placeholder="Announcement message..." value={announceForm.body} onChange={e => setAnnounceForm({ ...announceForm, body: e.target.value })} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-white" required />
              <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-[#34D399] px-4 py-2 font-bold text-[#022C22]">
                <Send className="h-3.5 w-3.5" /> Save Announcement
              </button>
            </form>
          ) : (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-2.5 text-xs">
              {announcements
                .filter(a => subTab === 'all' ? true : (a.status || 'PUBLISHED') === subTab.toUpperCase())
                .map(a => (
                  <div key={a.id} className="rounded-lg bg-[#101E34] p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-white">{a.title} <span className="ml-1 text-[10px] text-[#34D399]">({a.status || 'PUBLISHED'})</span></p>
                      <p className="text-[#CBD5E1] mt-1">{a.body}</p>
                    </div>
                    {(a.status || 'PUBLISHED') !== 'ARCHIVED' && (
                      <button type="button" onClick={() => handleAnnouncementStatus(a.id, 'ARCHIVED')} className="text-[#94A3B8] hover:text-white">Archive</button>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* 9. SETTINGS (NO SUPPORT) */}
      {route === 'oa-settings' && (
        <div className="space-y-5">
          <SubTabs
            tabs={[
              { id: 'general', label: 'General' },
              { id: 'features', label: 'Features' },
              { id: 'permissions', label: 'Permissions' },
              { id: 'notifications', label: 'Notifications' },
              { id: 'security', label: 'Security' },
              { id: 'history', label: 'History' }
            ]}
            active={subTab}
            onChange={setSubTab}
          />

          {['general', 'features', 'notifications', 'security'].includes(subTab) && settingsData && (
            <form onSubmit={handleSaveSettings} className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-6 space-y-3 text-xs">
              {[
                { key: 'fullscreen_anticheat', label: 'Fullscreen Anti-Cheat Monitoring (Mandatory Platform Lock)', locked: true },
                { key: 'audit_logging', label: 'Immutable Security Audit Logging (Mandatory Platform Lock)', locked: true },
                { key: 'allowStudentSelfRegistration', label: 'Allow Student Self-Registration with Organization Code', locked: false },
                { key: 'allowGuestLiveJoin', label: 'Allow Guest Live PIN Join for Public Quizzes', locked: false }
              ].map(item => (
                <label key={item.key} className="flex items-center justify-between rounded-lg border border-[#1E304D] bg-[#101E34] px-4 py-3">
                  <span className="flex items-center gap-2 font-medium text-white">
                    {item.locked && <Lock className="h-3.5 w-3.5 text-[#FBBF24]" />}
                    {item.label}
                  </span>
                  <input type="checkbox" disabled={item.locked} checked={Boolean(settingsDraft[item.key])} onChange={e => setSettingsDraft({ ...settingsDraft, [item.key]: e.target.checked })} />
                </label>
              ))}
              <button type="submit" className="rounded-lg bg-[#34D399] px-5 py-2 font-bold text-[#022C22]">Save Settings</button>
            </form>
          )}

          {subTab === 'permissions' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 text-xs space-y-2">
              <h3 className="font-bold text-white">Explicit Result &amp; Evaluation Permission Governance</h3>
              <p className="text-[#94A3B8]">Submission viewing is strictly read-only. Modifying unpublished or published marks requires explicit Super Admin / Organizational governance permissions.</p>
            </div>
          )}

          {subTab === 'history' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-2 text-xs">
              <h3 className="font-bold text-white">Organizational Audit &amp; Result Modification History</h3>
              {(securityHistory.auditLogs || []).map(log => (
                <div key={log.id} className="flex justify-between rounded-lg bg-[#101E34] px-3 py-2">
                  <span><strong className="text-[#34D399]">{log.action}</strong> — {log.details}</span>
                  <span className="font-mono text-[#64748B]">{new Date(log.created_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav aria-label="Mobile Organizational Admin navigation" className="md:hidden fixed bottom-0 inset-x-0 h-16 bg-[#0B1628] border-t border-[#1E304D] grid grid-cols-5 z-30">
        {[
          { id: 'oa-dashboard', label: 'Dashboard', icon: Building2 },
          { id: 'oa-assessments', label: 'Assessments', icon: ClipboardCheck },
          { id: 'oa-calendar', label: 'Calendar', icon: CalendarIcon },
          { id: 'oa-users', label: 'Users', icon: Users },
          { id: 'oa-settings', label: 'Settings', icon: Settings }
        ].map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveRoute?.(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${active ? 'text-[#34D399]' : 'text-[#CBD5E1]'}`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
