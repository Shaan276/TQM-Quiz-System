import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { 
  Zap, 
  Plus, 
  Search, 
  Filter, 
  Layers, 
  Clock, 
  HelpCircle, 
  CheckCircle2, 
  AlertCircle, 
  Copy, 
  Trash2, 
  Eye, 
  Edit3, 
  FolderPlus, 
  ArrowUpDown,
  BookOpen,
  Database,
  ShieldCheck,
  TrendingUp,
  Sparkles,
  Award,
  Radio,
  FolderKanban,
  Users,
  Play,
  Calendar,
  X,
  Rocket,
  BarChart3,
  GraduationCap,
  RefreshCw,
  ChevronDown,
  Check,
  Share2,
  Download,
  FileSpreadsheet,
  Settings
} from 'lucide-react';

export default function CreatorDashboardView({ setActiveRoute, onOpenStudio, onOpenPreview, onHostLive, initialTab }) {
  // Google Forms Style Share Link & CSV Export
  const [shareModalQuiz, setShareModalQuiz] = useState(null);
  const [copySuccess, setCopySuccess] = useState(false);
  const [exportingCsvId, setExportingCsvId] = useState(null);

  const handleCopyLink = (text) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2500);
    }
  };

  const handleExportCsv = async (quizId, quizTitle) => {
    try {
      setExportingCsvId(quizId);
      const res = await fetch(`/api/v1/quizzes/${quizId}/export-csv`, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(quizTitle || 'Quiz').replace(/[^a-zA-Z0-9_-]/g, '_')}_grades.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      console.error('Failed to export CSV', err);
      alert('Could not export CSV spreadsheet. Please verify completed attempts exist.');
    } finally {
      setExportingCsvId(null);
    }
  };

  const { user, accessToken, setSession } = useAuth();
  const [metrics, setMetrics] = useState({
    totalQuizzes: 0,
    publishedQuizzes: 0,
    draftQuizzes: 0,
    totalQuestions: 0,
    bankQuestionsCount: 0,
    recentQuizzes: []
  });
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  
  // Filtering & Pagination
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [sort, setSort] = useState('updated_desc');
  const [selectedResultQuizId, setSelectedResultQuizId] = useState('');

  // Deletion modal state
  const [quizToDelete, setQuizToDelete] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Student attempts modal state
  const [viewingAttemptsQuiz, setViewingAttemptsQuiz] = useState(null);
  const [quizAttemptsList, setQuizAttemptsList] = useState([]);
  const [loadingAttempts, setLoadingAttempts] = useState(false);
  const [teacherAnalytics, setTeacherAnalytics] = useState(null);

  // Live sessions history state (Phase P4, P6 & P8)
  const [dashboardTab, setDashboardTab] = useState(initialTab || 'quizzes'); // 'quizzes' | 'insights' | 'all-tests' | 'live-history' | 'student-approvals'
  const [liveSessionsHistory, setLiveSessionsHistory] = useState([]);
  const [copiedCodeId, setCopiedCodeId] = useState(null);

  // Pending student enrollments for sections taught by this teacher
  const [pendingEnrollments, setPendingEnrollments] = useState([]);
  const [enrollmentsLoading, setEnrollmentsLoading] = useState(false);

  const fetchPendingEnrollments = async () => {
    if (!accessToken) return;
    try {
      setEnrollmentsLoading(true);
      const res = await fetch('/api/v1/institutions/enrollments/pending', {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setPendingEnrollments(data.data.pendingEnrollments || []);
      }
    } catch (err) {
      console.error('Failed to load pending student enrollments:', err);
    } finally {
      setEnrollmentsLoading(false);
    }
  };

  const handleApproveEnrollment = async (enrollmentId, studentName) => {
    try {
      const res = await fetch(`/api/v1/institutions/enrollments/${enrollmentId}/approve`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        fetchPendingEnrollments();
      } else {
        alert(data.error?.message || 'Error approving student enrollment');
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleRejectEnrollment = async (enrollmentId, studentName) => {
    if (!confirm(`Decline enrollment request for ${studentName}?`)) return;
    try {
      const res = await fetch(`/api/v1/institutions/enrollments/${enrollmentId}/reject`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        fetchPendingEnrollments();
      } else {
        alert(data.error?.message || 'Error declining student enrollment');
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Question Challenges (Student Regrade & Answer Key Disputes)
  const [challenges, setChallenges] = useState([]);
  const [challengesLoading, setChallengesLoading] = useState(false);
  const [resolvingChallengeId, setResolvingChallengeId] = useState(null);
  const [teacherFeedbackMap, setTeacherFeedbackMap] = useState({});
  const [newCorrectAnswerMap, setNewCorrectAnswerMap] = useState({});

  const fetchChallenges = async () => {
    if (!accessToken) return;
    try {
      setChallengesLoading(true);
      const res = await fetch('/api/v1/challenges/teacher', {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setChallenges(data.data.challenges || []);
      }
    } catch (err) {
      console.error('Failed to load challenges:', err);
    } finally {
      setChallengesLoading(false);
    }
  };

  const handleResolveChallenge = async (challengeId, action) => {
    try {
      setResolvingChallengeId(challengeId);
      const res = await fetch(`/api/v1/challenges/${challengeId}/resolve`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          action,
          teacherFeedback: teacherFeedbackMap[challengeId] || '',
          newCorrectAnswer: newCorrectAnswerMap[challengeId] || null,
          awardAllStudents: true
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error?.message || 'Failed to resolve challenge');
      } else {
        alert(action === 'ACCEPT' 
          ? `Challenge accepted! Marks updated and regraded for ${data.data.regradedAttemptsCount || 0} student attempt(s).` 
          : 'Challenge rejected. Student notified.');
        fetchChallenges();
      }
    } catch (err) {
      console.error(err);
      alert(err.message);
    } finally {
      setResolvingChallengeId(null);
    }
  };

  const pendingChallengesCount = challenges.filter(c => c.status === 'PENDING').length;

  useEffect(() => {
    if (initialTab) {
      setDashboardTab(initialTab);
    }
    if (accessToken) {
      fetchPendingEnrollments();
      fetchChallenges();
    }
  }, [initialTab, accessToken]);

  // Phase P6 Unified Assessment Analytics State
  const [allTestsData, setAllTestsData] = useState({ liveBattles: [], selfPacedAttempts: [], scheduledAssignments: [] });
  const [testsSubTab, setTestsSubTab] = useState('live'); // 'live' | 'self-paced' | 'assignments'
  const [selectedAssignmentDrilldown, setSelectedAssignmentDrilldown] = useState(null);

  // Phase P6 Scoped Assignment Modal State
  const [assignmentModalQuiz, setAssignmentModalQuiz] = useState(null);
  const [teacherAllocations, setTeacherAllocations] = useState([]);
  const [eligibleStudents, setEligibleStudents] = useState([]);
  const [instStructure, setInstStructure] = useState({ departments: [], classes: [], sections: [] });
  const [previewCount, setPreviewCount] = useState(null);
  const [publishedInviteCode, setPublishedInviteCode] = useState('');
  const [assignmentForm, setAssignmentForm] = useState({
    title: '',
    instructions: '',
    scopeMode: 'COHORT_SECTIONS', // 'COHORT_SECTIONS' | 'ORG' | 'DEPARTMENT' | 'CLASS' | 'SEMESTER'
    departmentId: '',
    classId: '',
    semester: '',
    selectedSections: [],
    selectedStudents: [],
    dueDate: '',
    timeLimitMins: 10,
    maxAttempts: 1,
    allowLate: false
  });

  // College Course & Student Searchable Dropdown States
  const [courseDropdownOpen, setCourseDropdownOpen] = useState(false);
  const [courseSearch, setCourseSearch] = useState('');
  const [studentDropdownOpen, setStudentDropdownOpen] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');

  // Start Test / Launch Mode Modal state
  const [launchModalQuiz, setLaunchModalQuiz] = useState(null);
  const [showLaunchSettings, setShowLaunchSettings] = useState(false);
  const [launchSettings, setLaunchSettings] = useState({
    shuffleQuestions: false,
    shuffleOptions: false,
    leaderboardMode: 'LIVE',
    anonymousLeaderboard: false,
    tieBreaker: 'FASTEST_TIME',
    showCorrectAnswers: true,
    enforceFullscreen: true,
    allowLateJoin: false,
    timeLimitOverride: ''
  });

  const openLaunchModal = (quiz) => {
    setShowLaunchSettings(false);
    setLaunchSettings({
      shuffleQuestions: Boolean(quiz?.shuffle_questions),
      shuffleOptions: Boolean(quiz?.shuffle_options),
      leaderboardMode: 'LIVE',
      anonymousLeaderboard: false,
      tieBreaker: 'FASTEST_TIME',
      showCorrectAnswers: true,
      enforceFullscreen: true,
      allowLateJoin: false,
      timeLimitOverride: ''
    });
    setLaunchModalQuiz(quiz);
  };

  const isCreatorOrAdmin = ['CREATOR', 'TEACHER', 'ADMIN', 'SUPER_ADMIN'].includes((user?.role || '').toUpperCase());

  const handleOpenAttempts = async (quiz) => {
    setViewingAttemptsQuiz(quiz);
    setLoadingAttempts(true);
    try {
      const res = await fetch(`/api/v1/attempts/quiz/${quiz.id}`, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setQuizAttemptsList(data.data.attempts || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingAttempts(false);
    }
  };

  const fetchMetricsAndQuizzes = async () => {
    if (!accessToken || !isCreatorOrAdmin) return;
    setLoading(true);
    setErrorMsg('');

    try {
      // 1. Fetch metrics
      const mRes = await fetch('/api/v1/quizzes/metrics/summary', {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const mData = await mRes.json();
      if (mData.success) {
        setMetrics(mData.data);
      }

      // 2. Fetch teacher analytics
      const tRes = await fetch('/api/v1/analytics/teacher', {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const tData = await tRes.json();
      if (tData.success) {
        setTeacherAnalytics(tData.data);
      }

      // 3. Fetch all teacher quizzes once for instant client-side filtering
      const params = new URLSearchParams();
      params.append('limit', '200');

      const qRes = await fetch(`/api/v1/quizzes?${params.toString()}`, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const qData = await qRes.json();
      if (qData.success) {
        let loaded = qData.data.quizzes || [];
        try {
          const savedModes = JSON.parse(localStorage.getItem('qubeix_quiz_delivery_modes') || '{}');
          loaded = loaded.map(q => savedModes[q.id] ? { ...q, delivery_mode: savedModes[q.id] } : q);
        } catch {}
        setQuizzes(loaded);
      }

      // 4. Fetch Hosted Live Sessions History
      try {
        const sRes = await fetch('/api/v1/live-sessions/my', {
          headers: { 'Authorization': `Bearer ${accessToken}` }
        });
        const sData = await sRes.json();
        if (sData.success && sData.data?.sessions) {
          setLiveSessionsHistory(sData.data.sessions);
        }
      } catch (e) {
        console.error('Failed to load live sessions history', e);
      }

      // 5. Fetch Unified Assessment Data (Live, Self-Paced, Assignments)
      try {
        const atRes = await fetch('/api/v1/analytics/teacher/all-tests', {
          headers: { 'Authorization': `Bearer ${accessToken}` }
        });
        const atData = await atRes.json();
        if (atData.success && atData.data) {
          setAllTestsData(atData.data);
        }
      } catch (e) {
        console.error('Failed to load all tests data', e);
      }
    } catch (err) {
      setErrorMsg('Failed to load quizzes. Please check server connection.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMetricsAndQuizzes();
  }, [accessToken, isCreatorOrAdmin]);

  // Dynamic unique subject list from all loaded quizzes (never shrinks while filtering)
  const availableSubjects = Array.from(
    new Set(quizzes.map(q => (q.category || '').trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  // Instant client-side filtering & sorting
  const filteredQuizzes = React.useMemo(() => {
    const qLower = search.trim().toLowerCase();
    const list = quizzes.filter((q) => {
      if (category && (q.category || '').trim() !== category) return false;
      if (status && q.status !== status) return false;
      if (difficulty && q.difficulty !== difficulty) return false;
      if (qLower) {
        const hay = `${q.title || ''} ${q.description || ''} ${q.category || ''}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
    const sorted = [...list];
    if (sort === 'title_asc') {
      sorted.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    } else if (sort === 'title_desc') {
      sorted.sort((a, b) => (b.title || '').localeCompare(a.title || ''));
    } else if (sort === 'created_desc') {
      sorted.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    } else {
      sorted.sort((a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0));
    }
    return sorted;
  }, [quizzes, search, category, status, difficulty, sort]);

  // Quiz selector options & filtered results for "Assessment Results & Attempts"
  const resultQuizOptions = React.useMemo(() => {
    const map = new Map();
    quizzes.forEach(q => {
      if (q.id) map.set(q.id, { id: q.id, title: q.title, category: q.category || 'General' });
    });
    (allTestsData?.liveBattles || []).forEach(b => {
      if (b.quiz_id && !map.has(b.quiz_id)) map.set(b.quiz_id, { id: b.quiz_id, title: b.quiz_title, category: b.quiz_category || 'General' });
    });
    (allTestsData?.selfPacedAttempts || []).forEach(a => {
      if (a.quiz_id && !map.has(a.quiz_id)) map.set(a.quiz_id, { id: a.quiz_id, title: a.quiz_title, category: a.quiz_category || 'General' });
    });
    (allTestsData?.scheduledAssignments || []).forEach(a => {
      if (a.quiz_id && !map.has(a.quiz_id)) map.set(a.quiz_id, { id: a.quiz_id, title: a.quiz_title, category: 'Assignment' });
    });
    return Array.from(map.values()).sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  }, [quizzes, allTestsData]);

  const filteredLiveBattles = selectedResultQuizId
    ? (allTestsData?.liveBattles || []).filter(b => b.quiz_id === selectedResultQuizId)
    : [];
  const filteredSelfPacedAttempts = selectedResultQuizId
    ? (allTestsData?.selfPacedAttempts || []).filter(a => a.quiz_id === selectedResultQuizId)
    : [];
  const filteredScheduledAssignments = selectedResultQuizId
    ? (allTestsData?.scheduledAssignments || []).filter(a => a.quiz_id === selectedResultQuizId)
    : [];

  // Phase P6: Open Scoped Assignment Modal
  const handleOpenAssignModal = async (quiz) => {
    setLaunchModalQuiz(null);
    setAssignmentModalQuiz(quiz);
    setPreviewCount(null);
    setPublishedInviteCode('');
    setAssignmentForm({
      title: `${quiz.title} - Cohort Assessment`,
      instructions: '',
      scopeMode: 'COHORT_SECTIONS',
      departmentId: '',
      classId: '',
      semester: '',
      selectedSections: [],
      selectedStudents: [],
      dueDate: '',
      timeLimitMins: quiz.time_limit_sec > 0 ? Math.round(quiz.time_limit_sec / 60) : 10,
      maxAttempts: 1,
      allowLate: false
    });

    try {
      const [allocRes, structRes] = await Promise.all([
        fetch('/api/v1/institutions/my-assignments', { headers: { 'Authorization': `Bearer ${accessToken}` } }),
        fetch('/api/v1/institutions/structure', { headers: { 'Authorization': `Bearer ${accessToken}` } })
      ]);
      const data = await allocRes.json();
      if (data.success) {
        setTeacherAllocations(data.data.allocations || []);
        setEligibleStudents(data.data.eligibleStudents || []);
      }
      const structData = await structRes.json();
      if (structData.success) {
        setInstStructure({
          departments: structData.data.departments || [],
          classes: structData.data.classes || [],
          sections: structData.data.sections || []
        });
      }
    } catch (e) {
      console.error('Failed to load teaching allocations', e);
    }
  };

  const computeAssignmentScopePayload = () => {
    const mode = assignmentForm.scopeMode;
    let scopeType = 'SECTION';
    if (mode === 'ORG') scopeType = 'ORG';
    else if (mode === 'DEPARTMENT') scopeType = 'DEPARTMENT';
    else if (mode === 'CLASS') scopeType = 'CLASS';
    else if (mode === 'SEMESTER') scopeType = 'SEMESTER';
    else {
      scopeType = assignmentForm.selectedSections.length > 0 && assignmentForm.selectedStudents.length > 0
        ? 'COMBINED'
        : assignmentForm.selectedSections.length > 1
        ? 'MULTI_SECTION'
        : assignmentForm.selectedSections.length === 1
        ? 'SECTION'
        : 'INDIVIDUAL';
    }
    return {
      scopeType,
      targetSections: mode === 'COHORT_SECTIONS' ? assignmentForm.selectedSections : [],
      targetStudents: assignmentForm.selectedStudents,
      targetFilters: {
        departmentId: assignmentForm.departmentId || undefined,
        classId: assignmentForm.classId || undefined,
        semester: assignmentForm.semester || undefined
      }
    };
  };

  const handlePreviewRecipients = async () => {
    try {
      const payload = computeAssignmentScopePayload();
      const res = await fetch('/api/v1/assignments/preview-recipients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${accessToken}` },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (json.success) {
        setPreviewCount(json.data.totalEligible);
      }
    } catch (e) {
      console.error('Preview failed:', e);
    }
  };

  // Phase P6: Publish Assignment
  const handlePublishAssignment = async (e) => {
    e.preventDefault();
    if (!assignmentForm.title.trim()) {
      alert('Please enter an assignment title');
      return;
    }
    const scopePayload = computeAssignmentScopePayload();
    if (
      assignmentForm.scopeMode === 'COHORT_SECTIONS' &&
      scopePayload.targetSections.length === 0 &&
      scopePayload.targetStudents.length === 0
    ) {
      alert('Please select at least one section or student recipient.');
      return;
    }

    setActionLoading(true);
    try {
      const res = await fetch('/api/v1/assignments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify({
          quizId: assignmentModalQuiz.id,
          title: assignmentForm.title,
          instructions: assignmentForm.instructions,
          ...scopePayload,
          dueDate: assignmentForm.dueDate ? new Date(assignmentForm.dueDate).toISOString() : null,
          timeLimitSec: (parseInt(assignmentForm.timeLimitMins) || 0) * 60,
          maxAttempts: parseInt(assignmentForm.maxAttempts) || 1,
          allowLate: assignmentForm.allowLate
        })
      });
      const data = await res.json();
      if (data.success) {
        const code = data.data.assignment?.invite_code || '';
        if (code) {
          setPublishedInviteCode(code);
        } else {
          alert(data.data.message || 'Assignment published successfully!');
          setAssignmentModalQuiz(null);
        }
        fetchMetricsAndQuizzes();
      } else {
        alert(data.error?.message || 'Failed to publish assignment');
      }
    } catch (err) {
      console.error(err);
      alert('Network error publishing assignment');
    } finally {
      setActionLoading(false);
    }
  };

  // Create new quiz action — open Quiz Studio Launcher so teacher enters Title & Description first
  const handleCreateNewQuiz = () => {
    onOpenStudio(null);
  };

  // Duplicate quiz action
  const handleDuplicate = async (quizId) => {
    try {
      const res = await fetch(`/api/v1/quizzes/${quizId}/duplicate`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        fetchMetricsAndQuizzes();
      }
    } catch (err) {
      alert('Failed to duplicate quiz');
    }
  };

  // Host live multiplayer or student-paced live session
  const handleHostLiveSession = async (quizId, customOptions = null) => {
    try {
      const opts = customOptions || launchSettings;
      const res = await fetch('/api/v1/live-sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify({
          quizId,
          options: {
            selfPaced: Boolean(opts.selfPaced),
            shuffleQuestions: Boolean(opts.shuffleQuestions),
            shuffleOptions: Boolean(opts.shuffleQuestions && opts.shuffleOptions),
            leaderboardMode: opts.leaderboardMode || 'LIVE',
            anonymousLeaderboard: Boolean(opts.anonymousLeaderboard),
            tieBreaker: opts.tieBreaker || 'FASTEST_TIME',
            showCorrectAnswers: opts.showCorrectAnswers !== false,
            enforceFullscreen: opts.enforceFullscreen !== false,
            allowLateJoin: Boolean(opts.allowLateJoin),
            timeLimitOverride: opts.timeLimitOverride ? Number(opts.timeLimitOverride) : null
          }
        })
      });
      const data = await res.json();
      if (data.success && data.data?.sessionId) {
        if (onHostLive) {
          onHostLive(data.data.sessionId);
        }
      } else {
        alert(data.error?.message || 'Failed to start live session');
      }
    } catch (err) {
      alert('Network error starting live session');
    }
  };

  // Delete live session from history
  const handleDeleteLiveSession = async (sessId) => {
    if (!window.confirm('Are you sure you want to delete this live session record from history?')) return;
    try {
      const res = await fetch(`/api/v1/live-sessions/${sessId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setLiveSessionsHistory(prev => prev.filter(s => s.id !== sessId));
      } else {
        alert(data.error?.message || 'Failed to delete live session');
      }
    } catch (err) {
      alert('Network error deleting live session');
    }
  };

  // Toggle publish/unpublish action
  const handleTogglePublish = async (quiz) => {
    const isPub = quiz.status === 'PUBLISHED';
    const endpoint = isPub ? `/api/v1/quizzes/${quiz.id}/unpublish` : `/api/v1/quizzes/${quiz.id}/publish`;
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        fetchMetricsAndQuizzes();
      } else {
        alert(data.error?.message || 'Action failed');
      }
    } catch (err) {
      alert('Network error while toggling publish status');
    }
  };

  // Confirm delete action
  const handleDeleteQuiz = async () => {
    if (!quizToDelete) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/v1/quizzes/${quizToDelete.id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) {
        setQuizToDelete(null);
        fetchMetricsAndQuizzes();
      }
    } catch {
      alert('Failed to delete quiz');
    } finally {
      setActionLoading(false);
    }
  };

  if (!isCreatorOrAdmin) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-[#F43F5E]/15 border border-[#F43F5E]/30 flex items-center justify-center text-[#FB7185] mx-auto">
          <ShieldCheck size={32} />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-bold text-white">Teacher Privileges Required</h2>
          <p className="text-xs text-[#94A3B8] max-w-md mx-auto leading-relaxed">
            This workspace is reserved for authorized Instructors and Administrators. Roles are separated to ensure institutional security and assessment integrity.
          </p>
        </div>
        <button
          onClick={() => setActiveRoute('learner-dashboard')}
          className="btn-secondary text-xs py-2.5 px-6 font-bold gap-2 inline-flex"
        >
          Return to Learner Portal
        </button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1440px] mx-auto space-y-5 pb-24 md:pb-16">
      
      {/* Top Header & CTAs matching all.html Teacher Dashboard */}
      <div className="bg-[#0B1628] border border-[#1E304D] rounded-md px-6 pt-5 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F1F5F9] tracking-tight">
            Teacher Assessment Command Centre
          </h1>
          <p className="text-sm text-[#CBD5E1] mt-0.5">
            Create assessments, monitor live participation, evaluate descriptive scripts, and publish results.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => setActiveRoute('question-bank')}
            className="px-3 py-2 rounded border border-[#1E304D] text-xs font-bold text-[#F1F5F9] hover:bg-[#101E34] flex items-center gap-1.5"
          >
            <Database size={14} />
            Question Bank ({metrics.bankQuestionsCount})
          </button>
          
          <button
            onClick={handleCreateNewQuiz}
            className="px-3.5 py-2 rounded bg-[#34D399] text-[#022C22] text-xs font-bold hover:bg-[#10B981] flex items-center gap-1.5"
          >
            <Plus size={15} />
            Create Assessment
          </button>
        </div>
      </div>

      {/* Account Pending Approval Banner (Security Gate) */}
      {user?.approvalStatus === 'PENDING' && (
        <div className="p-5 rounded-2xl bg-[#F59E0B]/10 border border-[#F59E0B]/40 flex items-start gap-4 animate-in fade-in">
          <div className="p-2.5 rounded-xl bg-[#F59E0B]/20 text-[#F59E0B] shrink-0 mt-0.5">
            <AlertCircle size={22} />
          </div>
          <div>
            <h4 className="text-sm font-bold text-[#FBBF24]">Teacher Account Pending Administrator Approval</h4>
            <p className="text-xs text-[#94A3B8] mt-1 leading-relaxed">
              Your instructor registration has been logged and is awaiting approval by the Organization Administrator.
              During this pending stage, you can explore the question bank and draft quizzes. Cohort assignment publishing and live multiplayer test hosting will be unlocked upon admin confirmation.
            </p>
          </div>
        </div>
      )}

      {/* 4-Card Metric Grid matching all.html Teacher Dashboard */}
      <section aria-label="Teacher studio metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0B1628] border border-[#1E304D] rounded-md p-4">
          <p className="text-xs font-bold text-[#94A3B8]">Assessments Created</p>
          <p className="font-mono text-2xl font-bold text-[#F1F5F9] tabular-nums mt-1">{metrics.totalQuizzes}</p>
          <p className="font-mono text-xs text-[#94A3B8] mt-1">{metrics.publishedQuizzes} Published · {metrics.draftQuizzes} Draft</p>
        </div>

        <div className="bg-[#0B1628] border border-[#1E304D] rounded-md p-4">
          <p className="text-xs font-bold text-[#94A3B8]">Published Quizzes</p>
          <p className="font-mono text-2xl font-bold text-[#34D399] tabular-nums mt-1">{metrics.publishedQuizzes}</p>
          <p className="font-mono text-xs text-[#94A3B8] mt-1">Live for students</p>
        </div>

        <div className="bg-[#0B1628] border border-[#1E304D] rounded-md p-4">
          <p className="text-xs font-bold text-[#94A3B8]">Pending Requests</p>
          <p className="font-mono text-2xl font-bold text-[#FBBF24] tabular-nums mt-1">{challenges.filter(c => c.status === 'PENDING').length}</p>
          <p className="font-mono text-xs text-[#94A3B8] mt-1">Student clarifications</p>
        </div>

        <div className="bg-[#0B1628] border border-[#1E304D] rounded-md p-4">
          <p className="text-xs font-bold text-[#94A3B8]">Total Questions</p>
          <p className="font-mono text-2xl font-bold text-[#A78BFA] tabular-nums mt-1">{metrics.totalQuestions}</p>
          <p className="font-mono text-xs text-[#94A3B8] mt-1">Across all quizzes</p>
        </div>
      </section>

      {/* 12-Column Overview Split matching all.html Teacher Dashboard */}
      {dashboardTab === 'quizzes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-7 bg-[#0B1628] border border-[#1E304D] rounded-md overflow-hidden">
            <div className="p-3.5 border-b border-[#1E304D] bg-[#101E34] flex items-center justify-between">
              <span className="text-xs font-bold text-[#F1F5F9]">Active &amp; Upcoming Assessments</span>
              <span className="font-mono text-xs text-[#34D399]">{quizzes.filter(q => q.status === 'PUBLISHED').length} Published</span>
            </div>
            <div className="divide-y divide-[#1E304D]">
              {quizzes.slice(0, 5).map((q) => (
                <div key={q.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#F1F5F9] truncate">{q.title}</p>
                    <p className="font-mono text-xs text-[#94A3B8]">{q.category || 'General'} · {q.question_count || 0} Questions</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-xs font-bold shrink-0 ${q.status === 'PUBLISHED' ? 'bg-[#064E3B] text-[#A7F3D0]' : 'bg-[#0C4A6E] text-[#BAE6FD]'}`}>
                    {q.status === 'PUBLISHED' ? 'Active' : q.status}
                  </span>
                </div>
              ))}
              {quizzes.length === 0 && <div className="p-4 text-xs text-[#94A3B8]">No assessments created yet.</div>}
            </div>
          </section>

          <section className="lg:col-span-5 bg-[#0B1628] border border-[#1E304D] rounded-md overflow-hidden">
            <div className="p-3.5 border-b border-[#1E304D] bg-[#101E34]">
              <span className="text-xs font-bold text-[#F1F5F9]">Pending Evaluations &amp; Clarifications</span>
            </div>
            <div className="divide-y divide-[#1E304D]">
              {challenges.filter(c => c.status === 'PENDING').slice(0, 3).map((c) => (
                <div key={c.id} className="p-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#F1F5F9] truncate">{c.quiz_title || 'Assessment Query'}</p>
                    <p className="font-mono text-xs text-[#FBBF24] truncate">{c.student_name} · {c.status}</p>
                  </div>
                  <button type="button" onClick={() => setDashboardTab('challenges')} className="px-2.5 py-1 rounded bg-[#34D399] text-[#022C22] text-xs font-bold shrink-0">
                    Review
                  </button>
                </div>
              ))}
              {challenges.filter(c => c.status === 'PENDING').length === 0 && (
                <div className="p-4 text-xs text-[#94A3B8]">All student queries and evaluations are up to date.</div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Primary Dashboard Navigation Tabs */}
      <div className="flex items-center gap-4 border-b border-[#1B2A44] pb-2 overflow-x-auto">
        <button
          onClick={() => setDashboardTab('quizzes')}
          className={`pb-2 px-1 text-sm font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
            dashboardTab === 'quizzes'
              ? 'border-[#10B981] text-[#34D399]'
              : 'border-transparent text-[#94A3B8] hover:text-white'
          }`}
        >
          <FolderKanban size={16} />
          My Authored Quizzes ({quizzes.length})
        </button>

        <button
          onClick={() => {
            setDashboardTab('all-tests');
            fetchMetricsAndQuizzes();
          }}
          className={`pb-2 px-1 text-sm font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
            dashboardTab === 'all-tests'
              ? 'border-[#10B981] text-[#34D399]'
              : 'border-transparent text-[#94A3B8] hover:text-white'
          }`}
        >
          <Award size={16} className="text-[#38BDF8]" />
          Assessment Results &amp; Attempts ({ (allTestsData?.liveBattles?.length || 0) + (allTestsData?.selfPacedAttempts?.length || 0) + (allTestsData?.scheduledAssignments?.length || 0) })
        </button>

        <button
          onClick={() => setDashboardTab('live-history')}
          className={`pb-2 px-1 text-sm font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
            dashboardTab === 'live-history'
              ? 'border-[#10B981] text-[#34D399]'
              : 'border-transparent text-[#94A3B8] hover:text-white'
          }`}
        >
          <Radio size={16} className={liveSessionsHistory.some(s => s.status !== 'COMPLETED') ? 'animate-pulse text-[#34D399]' : ''} />
          Hosted Live History ({liveSessionsHistory.length})
        </button>

        <button
          onClick={() => {
            setDashboardTab('student-approvals');
            fetchPendingEnrollments();
          }}
          className={`pb-2 px-1 text-sm font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
            dashboardTab === 'student-approvals'
              ? 'border-[#8B5CF6] text-[#A78BFA]'
              : 'border-transparent text-[#94A3B8] hover:text-white'
          }`}
        >
          <GraduationCap size={16} />
          Student Enrollments
          {pendingEnrollments.length > 0 && (
            <span className="px-1.5 py-0.5 text-[10px] font-black rounded-full bg-[#8B5CF6] text-white animate-pulse">
              {pendingEnrollments.length}
            </span>
          )}
        </button>

        <button
          onClick={() => {
            setDashboardTab('challenges');
            fetchChallenges();
          }}
          className={`pb-2 px-1 text-sm font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
            dashboardTab === 'challenges'
              ? 'border-amber-400 text-amber-400'
              : 'border-transparent text-[#94A3B8] hover:text-white'
          }`}
        >
          <HelpCircle size={16} />
          Question Challenges
          {pendingChallengesCount > 0 && (
            <span className="px-1.5 py-0.5 text-[10px] font-black rounded-full bg-amber-500 text-black animate-pulse">
              {pendingChallengesCount}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: AUTHORED QUIZZES */}
      {dashboardTab === 'quizzes' && (
        <div className="space-y-6 animate-fadeIn">
          {/* Filter and Search Bar */}
          <div className="dashboard-card p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          
          {/* Search Input */}
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              placeholder="Search quizzes by title or keywords..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field pl-10 text-xs"
            />
          </div>

          {/* Subject Filter */}
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="input-field text-xs md:w-52"
          >
            <option value="">All Subjects ({availableSubjects.length})</option>
            {availableSubjects.map((subj) => (
              <option key={subj} value={subj}>{subj}</option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="input-field text-xs md:w-32"
          >
            <option value="">All Statuses</option>
            <option value="PUBLISHED">Published</option>
            <option value="DRAFT">Draft</option>
          </select>

          {/* Difficulty Filter */}
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="input-field text-xs md:w-32"
          >
            <option value="">All Levels</option>
            <option value="EASY">Easy</option>
            <option value="MEDIUM">Medium</option>
            <option value="HARD">Hard</option>
          </select>

          {/* Sort */}
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="input-field text-xs md:w-40"
          >
            <option value="updated_desc">Recently Modified</option>
            <option value="created_desc">Recently Created</option>
            <option value="title_asc">Title (A-Z)</option>
            <option value="title_desc">Title (Z-A)</option>
          </select>

        </div>
      </div>

      {/* Quizzes Grid / List */}
      {loading ? (
        <div className="text-center py-16 text-xs text-[#94A3B8] font-mono">
          <div className="inline-block w-4 h-4 border-2 border-[#10B981] border-t-transparent rounded-full animate-spin mb-2" />
          <p>Loading your quizzes...</p>
        </div>
      ) : filteredQuizzes.length === 0 ? (
        <div className="dashboard-card p-12 text-center space-y-4 border-dashed border-[#1F304E]">
          <div className="w-14 h-14 rounded-2xl bg-[#121D32] border border-[#1F304E] flex items-center justify-center text-[#64748B] mx-auto">
            <BookOpen size={26} />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">No quizzes found</h3>
            <p className="text-xs text-[#94A3B8] mt-1 max-w-sm mx-auto">
              {search || category || status || difficulty ? 'No quizzes match your filter criteria.' : 'You have not created any quizzes yet. Click below to author your first assessment.'}
            </p>
          </div>
          <button
            onClick={handleCreateNewQuiz}
            className="btn-emerald-primary text-xs py-2 px-5 font-bold mx-auto gap-2"
          >
            <Plus size={15} />
            Create First Quiz
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredQuizzes.map((quiz) => (
            <div
              key={quiz.id}
              className="dashboard-card p-6 space-y-5 flex flex-col justify-between hover:border-[#34D399] transition-all group shadow-sm hover:shadow-lg hover:shadow-[#10B981]/5"
            >
              
              {/* Header Info */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                      quiz.status === 'PUBLISHED'
                        ? 'bg-[#10B981]/20 text-[#34D399] border border-[#10B981]/30'
                        : 'bg-[#F59E0B]/20 text-[#F59E0B] border border-[#F59E0B]/30'
                    }`}>
                      {quiz.status} &bull; v{quiz.version}
                    </span>

                    {quiz.status === 'PUBLISHED' && (
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        quiz.delivery_mode === 'TIMED_TEACHER_PACED'
                          ? 'bg-[#FBBF24]/15 text-[#FBBF24] border-[#FBBF24]/30'
                          : 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/30'
                      }`}>
                        {quiz.delivery_mode === 'TIMED_TEACHER_PACED'
                          ? 'Teacher-Paced Live'
                          : quiz.delivery_mode === 'TIMED_SELF_PACED'
                          ? 'Timed Self-Paced'
                          : 'Formal Assessment'}
                      </span>
                    )}
                  </div>

                  <span className="text-[11px] font-mono font-medium text-[#34D399] truncate max-w-[140px]" title={quiz.category || 'General'}>
                    {quiz.category || 'General'}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-bold text-white group-hover:text-[#34D399] transition-colors line-clamp-1">
                    {quiz.title}
                  </h3>
                  <p className="text-xs text-[#94A3B8] line-clamp-2 mt-1 min-h-[32px]">
                    {quiz.description || 'No description provided.'}
                  </p>
                </div>

                {/* Badges / Stats */}
                <div className="flex items-center gap-3 pt-2 text-[11px] text-[#94A3B8] border-t border-[#1B2A44]/60">
                  <span className="flex items-center gap-1 font-semibold text-white">
                    <HelpCircle size={13} className="text-[#34D399]" />
                    {quiz.question_count || 0} Questions
                  </span>
                  <span>&bull;</span>
                  <span className="font-semibold text-white">
                    {quiz.total_marks || 0} Pts
                  </span>
                  <span>&bull;</span>
                  <span className="text-[10px] text-[#64748B]">
                    {quiz.difficulty}
                  </span>
                </div>
              </div>

              {/* Action Buttons: Spacious Two-Tier Layout */}
              <div className="pt-3 border-t border-[#1B2A44] space-y-2.5">
                {/* Primary Launch & Publish Row */}
                <div className="flex items-center gap-2">
                  {quiz.status === 'PUBLISHED' ? (
                    <>
                      <button
                        onClick={() => openLaunchModal(quiz)}
                        className="flex-1 btn-emerald-primary text-xs py-2 px-3 font-bold flex items-center justify-center gap-2 shadow-md shadow-[#10B981]/20 hover:scale-[1.01] transition-all"
                        title="Start test: Live Multiplayer, Self-Paced, or Official Assignment"
                      >
                        <Play size={13} className="fill-current" />
                        <span>Start Test</span>
                      </button>

                      <button
                        onClick={() => handleTogglePublish(quiz)}
                        className="text-xs font-semibold px-3 py-2 rounded-xl bg-[#132238] border border-[#1F304E] text-[#94A3B8] hover:bg-[#F43F5E]/15 hover:border-[#F43F5E]/30 hover:text-[#F43F5E] transition-all shrink-0"
                        title="Revert to draft"
                      >
                        Unpublish
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => handleTogglePublish(quiz)}
                      className="w-full text-xs font-bold py-2 px-3 rounded-xl bg-[#10B981]/15 text-[#34D399] hover:bg-[#10B981]/25 border border-[#10B981]/30 flex items-center justify-center gap-2 transition-all"
                    >
                      <Rocket size={13} />
                      <span>Publish to Launch</span>
                    </button>
                  )}
                </div>

                {/* Secondary Utility Toolbar */}
                <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-[#1B2A44]/40">
                  <div className="flex items-center gap-1.5">
                    {/* Edit Studio */}
                    <button
                      onClick={() => onOpenStudio(quiz.id)}
                      className="p-1.5 rounded-lg bg-[#132238] hover:bg-[#1A2D4A] text-[#94A3B8] hover:text-[#34D399] transition-colors"
                      title="Edit in Quiz Studio"
                    >
                      <Edit3 size={14} />
                    </button>

                    {/* Preview */}
                    <button
                      onClick={() => onOpenPreview(quiz.id)}
                      className="p-1.5 rounded-lg bg-[#132238] hover:bg-[#1A2D4A] text-[#94A3B8] hover:text-[#06B6D4] transition-colors"
                      title="Preview Quiz"
                    >
                      <Eye size={14} />
                    </button>

                    {/* Student Attempts (Phase P3) */}
                    {quiz.status === 'PUBLISHED' && (
                      <button
                        onClick={() => handleOpenAttempts(quiz)}
                        className="p-1.5 rounded-lg bg-[#132238] hover:bg-[#1A2D4A] text-[#94A3B8] hover:text-[#38BDF8] transition-colors"
                        title="View Student Assessment Attempts"
                      >
                        <Award size={14} />
                      </button>
                    )}

                                        {/* Google Forms Style Share Direct Link */}
                    {quiz.status === 'PUBLISHED' && (
                      <button
                        onClick={() => setShareModalQuiz(quiz)}
                        className="p-1.5 rounded-lg bg-[#132238] hover:bg-[#1A2D4A] text-[#94A3B8] hover:text-[#38BDF8] transition-colors"
                        title="Share Quiz Link & QR Code (Google Forms Style)"
                      >
                        <Share2 size={14} />
                      </button>
                    )}

                    {/* Google Forms Style CSV Responses Export */}
                    {quiz.status === 'PUBLISHED' && (
                      <button
                        onClick={() => handleExportCsv(quiz.id, quiz.title)}
                        disabled={exportingCsvId === quiz.id}
                        className="p-1.5 rounded-lg bg-[#132238] hover:bg-[#1A2D4A] text-[#94A3B8] hover:text-[#10B981] transition-colors disabled:opacity-50"
                        title="Export Responses to CSV Spreadsheet"
                      >
                        <Download size={14} className={exportingCsvId === quiz.id ? 'animate-bounce' : ''} />
                      </button>
                    )}

                    {/* Duplicate */}
                    <button
                      onClick={() => handleDuplicate(quiz.id)}
                      className="p-1.5 rounded-lg bg-[#132238] hover:bg-[#1A2D4A] text-[#94A3B8] hover:text-[#F59E0B] transition-colors"
                      title="Duplicate Quiz"
                    >
                      <Copy size={14} />
                    </button>
                  </div>

                  {/* Delete */}
                  <button
                    onClick={() => setQuizToDelete(quiz)}
                    className="p-1.5 rounded-lg bg-[#132238] hover:bg-[#F43F5E]/20 text-[#64748B] hover:text-[#F43F5E] transition-colors"
                    title="Delete Quiz"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {dashboardTab === 'quizzes' && !loading && quizzes.length === 0 && (
        <div className="dashboard-card p-12 text-center space-y-4 border-2 border-dashed border-[#1F304E]">
          <div className="w-12 h-12 rounded-2xl bg-[#132238] flex items-center justify-center text-[#64748B] mx-auto">
            <FolderKanban size={24} />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">No Quizzes Found</h3>
            <p className="text-xs text-[#94A3B8] max-w-sm mx-auto mt-1">
              {search || category || status || difficulty
                ? 'Try adjusting your search criteria or filters.'
                : 'Get started by creating your first quiz in the studio.'}
            </p>
          </div>
          <button
            onClick={handleCreateNewQuiz}
            className="btn-emerald-primary text-xs py-2 px-4 font-bold mx-auto"
          >
            Create New Quiz
          </button>
        </div>
      )}
      </div>
      )}

      {/* TAB 2: HOSTED LIVE SESSIONS HISTORY */}
      {dashboardTab === 'live-history' && (
        <div className="space-y-4 animate-fadeIn">
          <div className="dashboard-card p-6 border border-[#1F304E]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#1B2A44]">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Radio size={18} className="text-[#34D399] animate-pulse" />
                  Hosted Live Multiplayer Quiz Sessions
                </h3>
                <p className="text-xs text-[#94A3B8]">
                  Complete audit history of synchronized multiplayer live quiz battles hosted by you.
                </p>
              </div>
            </div>

            {liveSessionsHistory.length === 0 ? (
              <div className="text-center py-12 text-xs text-[#94A3B8] space-y-3">
                <Radio size={32} className="mx-auto text-[#64748B] opacity-50" />
                <p className="font-semibold text-white">No live multiplayer sessions hosted yet.</p>
                <p className="text-[11px] text-[#64748B]">
                  Publish any quiz and click "Host Live" on its card to launch a real-time multiplayer assessment!
                </p>
              </div>
            ) : (
              <div className="space-y-3 pt-3">
                {liveSessionsHistory.map(sess => (
                  <div
                    key={sess.id}
                    className="p-4 rounded-xl bg-[#0E1626] border border-[#1B2A44] hover:border-[#2D436B] transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                          sess.status === 'COMPLETED'
                            ? 'bg-[#10B981]/20 text-[#34D399] border border-[#10B981]/30'
                            : sess.status === 'LOBBY'
                            ? 'bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/30 animate-pulse'
                            : 'bg-[#F59E0B]/20 text-[#F59E0B] border border-[#F59E0B]/30'
                        }`}>
                          {sess.status}
                        </span>
                        <span className="text-xs font-mono font-bold text-white bg-[#0B111D] px-2.5 py-0.5 rounded-lg border border-[#2D436B]">
                          PIN: {sess.join_code}
                        </span>
                        <span className="text-[11px] text-[#38BDF8] font-semibold">
                          {sess.quiz_category}
                        </span>
                      </div>

                      <h4 className="text-sm font-bold text-white truncate max-w-md">
                        {sess.quiz_title}
                      </h4>

                      <p className="text-[11px] text-[#64748B]">
                        Hosted on {new Date(sess.created_at).toLocaleDateString()} at {new Date(sess.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} &bull; {sess.total_questions || 0} Questions
                      </p>
                    </div>

                    <div className="flex items-center gap-5 shrink-0">
                      <div className="text-right">
                        <div className="flex items-center gap-1.5 justify-end text-xs font-bold text-white">
                          <Users size={14} className="text-[#38BDF8]" />
                          <span>{sess.participant_count || 0} Learners</span>
                        </div>
                        {sess.winner_name ? (
                          <p className="text-[10px] text-[#F59E0B] font-semibold mt-0.5">
                            🏆 Top: {sess.winner_name} ({sess.highest_score || 0} pts)
                          </p>
                        ) : (
                          <p className="text-[10px] text-[#64748B] mt-0.5">No responses recorded</p>
                        )}
                      </div>

                      {/* Re-host or Resume */}
                      {sess.status === 'LOBBY' || sess.status === 'QUESTION_ACTIVE' ? (
                        <button
                          onClick={() => onHostLive && onHostLive(sess.id)}
                          className="btn-emerald-primary text-xs py-2 px-3 font-bold"
                        >
                          Resume Lobby
                        </button>
                      ) : (
                        <button
                          onClick={() => handleHostLiveSession(sess.quiz_id)}
                          className="btn-secondary text-xs py-2 px-3 font-bold text-[#34D399] border-[#34D399]/30 hover:bg-[#10B981]/15"
                        >
                          Host Again
                        </button>
                      )}

                      {/* Delete Session From History */}
                      <button
                        onClick={() => handleDeleteLiveSession(sess.id)}
                        className="p-2 rounded-lg bg-[#132238] hover:bg-[#F43F5E]/20 text-[#64748B] hover:text-[#F43F5E] transition-colors border border-transparent hover:border-[#F43F5E]/30"
                        title="Delete Session Record"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: STUDENT ENROLLMENT APPROVALS (Phase P8 / Security Workflows) */}
      {dashboardTab === 'student-approvals' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div className="dashboard-card p-6 border border-[#8B5CF6]/30 bg-gradient-to-r from-[#12142B] via-[#0E1626] to-[#0A1220]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <GraduationCap size={20} className="text-[#A78BFA]" />
                  Section Student Enrollments &amp; Approvals
                </h3>
                <p className="text-xs text-[#94A3B8] mt-1 max-w-2xl leading-relaxed">
                  As an instructor, you can accept student enrollment requests for sections assigned to you. When approved, students immediately gain access to your scheduled assignments and tests.
                </p>
              </div>

              <button
                onClick={fetchPendingEnrollments}
                disabled={enrollmentsLoading}
                className="btn-secondary text-xs py-2 px-3 flex items-center gap-2 self-start sm:self-auto"
              >
                <RefreshCw size={13} className={enrollmentsLoading ? 'animate-spin' : ''} />
                Refresh List
              </button>
            </div>
          </div>

          <div className="dashboard-card p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Users size={16} className="text-[#38BDF8]" />
                Pending Applicants ({pendingEnrollments.length})
              </h4>
              <span className="text-xs text-[#94A3B8]">
                Scoped to sections you teach
              </span>
            </div>

            {pendingEnrollments.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <div className="w-12 h-12 mx-auto rounded-full bg-[#10B981]/10 text-[#34D399] flex items-center justify-center">
                  <CheckCircle2 size={24} />
                </div>
                <p className="text-sm font-bold text-white">No Pending Student Requests</p>
                <p className="text-xs text-[#64748B]">All student applicants for your sections have been reviewed.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#1B2A44] text-[#64748B] uppercase tracking-wider text-[10px]">
                      <th className="py-3 px-4">Student</th>
                      <th className="py-3 px-4">Target Section &amp; Class</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Requested At</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1B2A44]">
                    {pendingEnrollments.map((e) => (
                      <tr key={e.id} className="hover:bg-[#121E36]/40 transition-colors">
                        <td className="py-3 px-4">
                          <p className="font-bold text-white">{e.student_name}</p>
                          <p className="text-[11px] text-[#64748B] font-mono">{e.student_email}</p>
                          {e.roll_number && (
                            <span className="text-[10px] text-[#38BDF8]">Roll: {e.roll_number}</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-bold text-[#34D399]">{e.section_name}</p>
                          <p className="text-[11px] text-[#94A3B8]">{e.class_name} ({e.academic_year_name})</p>
                        </td>
                        <td className="py-3 px-4 text-[#94A3B8]">{e.department_name}</td>
                        <td className="py-3 px-4 text-[#64748B]">
                          {new Date(e.enrolled_at).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4 text-right space-x-2">
                          <button
                            onClick={() => handleRejectEnrollment(e.id, e.student_name)}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#F43F5E] bg-[#F43F5E]/10 hover:bg-[#F43F5E]/20 border border-[#F43F5E]/30 transition-all"
                          >
                            Decline
                          </button>
                          <button
                            onClick={() => handleApproveEnrollment(e.id, e.student_name)}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#10B981] bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/40 transition-all shadow-sm shadow-[#10B981]/10"
                          >
                            Approve Enrollment
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: QUESTION CHALLENGES (P8 - Review & Regrade All) */}
      {dashboardTab === 'challenges' && (
        <div className="space-y-6 animate-fadeIn">
          {/* Header Card */}
          <div className="dashboard-card p-6 border border-amber-500/30 bg-gradient-to-r from-[#1E170A] via-[#141A28] to-[#0A1220]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <HelpCircle size={20} className="text-amber-400" />
                  Question Challenges &amp; Regrade All
                </h3>
                <p className="text-xs text-[#94A3B8] mt-1 max-w-2xl leading-relaxed">
                  Review student disputes regarding incorrect answer keys or valid alternative sentences. Accepting a challenge will authoritatively update marks and recalculated scores for <strong>all affected students</strong> who took the test.
                </p>
              </div>

              <button
                onClick={fetchChallenges}
                className="btn-secondary text-xs py-2 px-3 self-start sm:self-auto gap-1.5"
              >
                <RefreshCw size={14} className={challengesLoading ? 'animate-spin' : ''} />
                Refresh
              </button>
            </div>
          </div>

          {challengesLoading ? (
            <div className="min-h-[250px] flex items-center justify-center text-xs text-[#94A3B8] font-mono">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
                Loading question challenges...
              </div>
            </div>
          ) : challenges.length === 0 ? (
            <div className="dashboard-card p-12 text-center space-y-3 max-w-md mx-auto">
              <CheckCircle2 size={36} className="text-emerald-400 mx-auto" />
              <h4 className="text-sm font-bold text-white">No Question Challenges</h4>
              <p className="text-xs text-[#94A3B8]">
                There are no open or past question challenges submitted for your quizzes.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {challenges.map((c) => {
                const isPending = c.status === 'PENDING';
                const isAccepted = c.status === 'ACCEPTED';

                return (
                  <div
                    key={c.id}
                    className={`dashboard-card p-6 border space-y-4 transition-all ${
                      isPending
                        ? 'border-amber-500/40 bg-[#14120A]'
                        : isAccepted
                        ? 'border-emerald-500/30 bg-[#0A1612]'
                        : 'border-slate-800 bg-[#0D1524] opacity-80'
                    }`}
                  >
                    {/* Challenge Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="text-xs font-bold text-white">
                          Quiz: <span className="text-[#38BDF8]">{c.quiz_title}</span>
                        </span>
                        <span className="text-xs text-slate-400">
                          Student: <strong className="text-slate-200">{c.student_name}</strong> ({c.student_email})
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono">
                          {new Date(c.created_at).toLocaleString()}
                        </span>
                      </div>

                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                          isPending
                            ? 'bg-amber-500/15 text-amber-400 border-amber-500/40'
                            : isAccepted
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                            : 'bg-rose-500/15 text-rose-400 border-rose-500/40'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>

                    {/* Question text & Reason */}
                    <div className="space-y-2">
                      <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 text-xs">
                        <span className="text-[10px] text-[#38BDF8] font-mono block mb-1">
                          QUESTION ({c.question_type || 'MCQ'} - {c.question_marks || 1} mark):
                        </span>
                        <p className="text-white font-medium">{c.question_text || 'Question record'}</p>
                      </div>

                      {/* Answers comparison */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-rose-950/20 border border-rose-500/30 space-y-1">
                          <span className="text-rose-400 font-bold block">Student's Submitted Answer:</span>
                          <p className="text-white font-mono">{c.student_answer || '(Blank)'}</p>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1">
                          <span className="text-slate-400 font-bold block">Official / Expected Answer:</span>
                          <p className="text-emerald-400 font-mono">{c.official_answer || 'N/A'}</p>
                        </div>
                      </div>

                      {/* Dispute Details */}
                      <div className="p-3 rounded-xl bg-amber-950/20 border border-amber-500/30 text-xs space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-amber-400 font-bold">Reason:</span>
                          <span className="text-white font-medium">{c.challenge_reason}</span>
                        </div>
                        {c.student_note && (
                          <div className="text-slate-300 pt-1">
                            <span className="text-slate-400 font-bold">Student Note: </span>
                            "{c.student_note}"
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Action Controls for Pending Challenges */}
                    {isPending && (
                      <div className="pt-3 border-t border-slate-800 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                              New Correct Answer / Resolution:
                            </label>
                            {['MCQ_SINGLE', 'TRUE_FALSE'].includes((c.question_type || '').toUpperCase()) && Array.isArray(c.options) && c.options.length > 0 ? (
                              <select
                                value={newCorrectAnswerMap[c.id] || ''}
                                onChange={(e) =>
                                  setNewCorrectAnswerMap(prev => ({ ...prev, [c.id]: e.target.value }))
                                }
                                className="input-field text-xs"
                              >
                                <option value="">-- Select Option or Award Full Marks --</option>
                                {c.options.map((opt) => (
                                  <option key={opt.id || opt.option_key} value={opt.option_text}>
                                    {opt.option_key ? `${opt.option_key}. ` : ''}{opt.option_text}{opt.is_correct ? ' (Current Key)' : ''}
                                  </option>
                                ))}
                                <option value="__AWARD_ALL__">
                                  Award full marks (+1) to all students (wrong/confusing options)
                                </option>
                              </select>
                            ) : (
                              <input
                                type="text"
                                placeholder={c.student_answer || 'Keep student answer or type new correct key...'}
                                value={newCorrectAnswerMap[c.id] || ''}
                                onChange={(e) =>
                                  setNewCorrectAnswerMap(prev => ({ ...prev, [c.id]: e.target.value }))
                                }
                                className="input-field text-xs font-mono"
                              />
                            )}
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                              Teacher Feedback / Note:
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. Valid alternative sentence accepted, marks updated for all."
                              value={teacherFeedbackMap[c.id] || ''}
                              onChange={(e) =>
                                setTeacherFeedbackMap(prev => ({ ...prev, [c.id]: e.target.value }))
                              }
                              className="input-field text-xs"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-3 pt-1">
                          <button
                            disabled={resolvingChallengeId === c.id}
                            onClick={() => handleResolveChallenge(c.id, 'REJECT')}
                            className="px-4 py-2 rounded-lg text-xs font-bold text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 transition-all disabled:opacity-50"
                          >
                            Reject Challenge
                          </button>
                          <button
                            disabled={resolvingChallengeId === c.id}
                            onClick={() => handleResolveChallenge(c.id, 'ACCEPT')}
                            className="px-4 py-2 rounded-lg text-xs font-bold text-black bg-emerald-400 hover:bg-emerald-300 shadow-md shadow-emerald-500/20 transition-all disabled:opacity-50 flex items-center gap-1.5"
                          >
                            <CheckCircle2 size={13} />
                            Accept &amp; Regrade All Students
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Resolution details for resolved challenges */}
                    {!isPending && (
                      <div className="pt-2 border-t border-slate-800/80 text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          Resolved at: <strong className="text-slate-300">{c.resolved_at ? new Date(c.resolved_at).toLocaleString() : 'N/A'}</strong>
                          {c.regraded_attempts_count > 0 && (
                            <span className="ml-2 text-emerald-400">({c.regraded_attempts_count} student attempts regraded)</span>
                          )}
                        </span>
                        {c.teacher_feedback && (
                          <span className="text-slate-300 italic">Feedback: "{c.teacher_feedback}"</span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ASSESSMENT RESULTS & ATTEMPTS (LIVE, SELF-PACED, ASSIGNMENTS) */}
      {dashboardTab === 'all-tests' && (
        <div className="space-y-6 animate-fadeIn">
          {/* Header */}
          <div className="dashboard-card p-6 border border-[#1F304E] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#1B2A44]">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Award size={20} className="text-[#38BDF8]" />
                  Assessment Results &amp; Attempts
                </h3>
                <p className="text-xs text-[#94A3B8]">
                  Select an assessment first to inspect student scores, anti-cheat audit flags, and completion rates.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedResultQuizId}
                  onChange={(e) => setSelectedResultQuizId(e.target.value)}
                  className="input-field text-xs min-w-[240px]"
                >
                  <option value="">-- Select Assessment / Quiz --</option>
                  {resultQuizOptions.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title} ({q.category})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!selectedResultQuizId ? (
              <div className="text-center py-14 space-y-2 border border-dashed border-[#1F304E] rounded-xl bg-[#0B1628]/60">
                <Award size={28} className="mx-auto text-[#38BDF8]/70" />
                <p className="text-sm font-bold text-white">Choose an assessment to view results</p>
                <p className="text-xs text-[#94A3B8]">
                  Use the dropdown above to select which quiz&apos;s live sessions, self-paced attempts, and cohort assignments to display.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() => setTestsSubTab('live')}
                    className={`text-xs px-3 py-1.5 rounded-lg font-bold transition-all ${
                      testsSubTab === 'live' ? 'bg-[#10B981] text-black shadow-md shadow-[#10B981]/30' : 'bg-[#121D32] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    Live Battles ({filteredLiveBattles.length})
                  </button>
                  <button
                    onClick={() => setTestsSubTab('self-paced')}
                    className={`text-xs px-3 py-1.5 rounded-lg font-bold transition-all ${
                      testsSubTab === 'self-paced' ? 'bg-[#38BDF8] text-black shadow-md shadow-[#38BDF8]/30' : 'bg-[#121D32] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    Self-Paced ({filteredSelfPacedAttempts.length})
                  </button>
                  <button
                    onClick={() => setTestsSubTab('assignments')}
                    className={`text-xs px-3 py-1.5 rounded-lg font-bold transition-all ${
                      testsSubTab === 'assignments' ? 'bg-[#F59E0B] text-black shadow-md shadow-[#F59E0B]/30' : 'bg-[#121D32] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    Assignments ({filteredScheduledAssignments.length})
                  </button>
                </div>

            {/* SUBTAB 1: LIVE BATTLES DATA */}
            {testsSubTab === 'live' && (
              <div className="space-y-4">
                {filteredLiveBattles.length === 0 ? (
                  <div className="text-center py-12 text-xs text-[#94A3B8]">
                    No live quiz battles recorded for this assessment yet.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {filteredLiveBattles.map(battle => (
                      <div key={battle.id} className="p-4 rounded-xl bg-[#0E1626] border border-[#1B2A44] space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1B2A44]/60 pb-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-[#10B981]/20 text-[#34D399]">
                              PIN: {battle.join_code}
                            </span>
                            <h4 className="text-sm font-bold text-white">{battle.quiz_title}</h4>
                            <span className="text-[11px] text-[#64748B]">({battle.quiz_category})</span>
                          </div>
                          <div className="flex items-center gap-3 text-xs">
                            <span className="text-[#94A3B8]">Players: <strong className="text-white">{battle.participant_count}</strong></span>
                            <span className="text-[#94A3B8]">Avg Score: <strong className="text-[#34D399]">{Math.round(battle.average_score || 0)} pts</strong></span>
                            {battle.flagged_count > 0 && (
                              <span className="px-2 py-0.5 rounded bg-[#F43F5E]/20 text-[#FB7185] font-bold text-[10px] border border-[#F43F5E]/40">
                                🚩 {battle.flagged_count} Flagged
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Player Roster & Violations */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                          {battle.participants.map(p => (
                            <div key={p.id} className="p-2.5 rounded-lg bg-[#121D32] border border-[#1F304E] flex items-center justify-between text-xs">
                              <div>
                                <p className="font-bold text-white flex items-center gap-1.5">
                                  <span>#{p.rank || '-'}</span>
                                  <span>{p.display_name}</span>
                                  {(p.isGuest || String(p.user_id || '').startsWith('guest-')) && (
                                    <span className="text-[9px] font-extrabold uppercase bg-[#38BDF8]/20 text-[#38BDF8] px-1.5 py-0.5 rounded border border-[#38BDF8]/30">
                                      GUEST
                                    </span>
                                  )}
                                </p>
                                <p className="text-[10px] text-[#64748B]">{p.correct_count} correct</p>
                              </div>
                              <div className="text-right">
                                <span className="font-mono font-black text-white">{p.score} <span className="text-[10px] text-[#34D399]">pts</span></span>
                                <div>
                                  {p.is_flagged ? (
                                    <span className="text-[9px] font-bold text-[#FB7185] block">🚩 Flagged</span>
                                  ) : p.warning_count > 0 ? (
                                    <span className="text-[9px] font-bold text-[#FBBF24] block">⚠️ 1 Warning</span>
                                  ) : (
                                    <span className="text-[9px] text-[#34D399] block">✓ Clean</span>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* SUBTAB 2: SELF-PACED ATTEMPTS DATA */}
            {testsSubTab === 'self-paced' && (
              <div>
                {filteredSelfPacedAttempts.length === 0 ? (
                  <div className="text-center py-12 text-xs text-[#94A3B8]">
                    No self-paced student attempts recorded for this assessment yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#121D32] text-[#64748B] uppercase font-mono text-[10px]">
                        <tr>
                          <th className="p-3">Student</th>
                          <th className="p-3">Cohort / Section</th>
                          <th className="p-3">Quiz</th>
                          <th className="p-3">Score &amp; %</th>
                          <th className="p-3">Integrity &amp; Anti-Cheat</th>
                          <th className="p-3">Time</th>
                          <th className="p-3">Submitted</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1F304E]">
                        {filteredSelfPacedAttempts.map(att => (
                          <tr key={att.id} className="hover:bg-[#121D32]/50 transition-colors">
                            <td className="p-3">
                              <p className="font-bold text-white">{att.student_name}</p>
                              <p className="text-[11px] text-[#64748B]">{att.student_email}</p>
                            </td>
                            <td className="p-3 text-[#94A3B8]">
                              {att.section_name ? (
                                <span>{att.section_name} {att.roll_number ? `(${att.roll_number})` : ''}</span>
                              ) : (
                                <span className="text-[#64748B]">Independent</span>
                              )}
                            </td>
                            <td className="p-3">
                              <p className="font-semibold text-white">{att.quiz_title}</p>
                              <span className="text-[10px] text-[#64748B]">{att.quiz_category}</span>
                            </td>
                            <td className="p-3">
                              <span className="font-mono font-bold text-white">{att.score} / {att.max_score}</span>
                              <span className={`ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                att.is_passed ? 'bg-[#10B981]/20 text-[#34D399]' : 'bg-[#F43F5E]/20 text-[#FB7185]'
                              }`}>
                                {Math.round(att.score_percentage)}%
                              </span>
                            </td>
                            <td className="p-3">
                              {att.is_flagged ? (
                                <span className="px-2 py-0.5 rounded bg-[#F43F5E]/20 text-[#FB7185] font-bold text-[10px] border border-[#F43F5E]/40" title={att.flag_reason}>
                                  🚩 FLAGGED ({att.warning_count} warnings)
                                </span>
                              ) : att.warning_count > 0 ? (
                                <span className="px-2 py-0.5 rounded bg-[#F59E0B]/20 text-[#FBBF24] font-bold text-[10px] border border-[#F59E0B]/40">
                                  ⚠️ 1 Warning
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded bg-[#10B981]/15 text-[#34D399] text-[10px] font-semibold border border-[#10B981]/30">
                                  ✓ Fullscreen Clean
                                </span>
                              )}
                            </td>
                            <td className="p-3 font-mono text-[#94A3B8]">
                              {att.time_taken_sec > 0 ? `${Math.round(att.time_taken_sec / 60)}m ${att.time_taken_sec % 60}s` : 'Untimed'}
                            </td>
                            <td className="p-3 text-[#64748B]">
                              {new Date(att.submitted_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* SUBTAB 3: SCHEDULED ASSIGNMENTS DATA */}
            {testsSubTab === 'assignments' && (
              <div className="space-y-4">
                {filteredScheduledAssignments.length === 0 ? (
                  <div className="text-center py-12 text-xs text-[#94A3B8]">
                    No scheduled assignments published for this assessment yet. Click &quot;Start Test&quot; on the quiz to create an assignment.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredScheduledAssignments.map(assign => (
                      <div key={assign.id} className="p-4 rounded-xl bg-[#0E1626] border border-[#1B2A44] hover:border-[#F59E0B]/50 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="space-y-1.5 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-white">{assign.title}</span>
                            <span className="text-[10px] font-extrabold uppercase bg-[#F59E0B]/20 text-[#F59E0B] px-2 py-0.5 rounded border border-[#F59E0B]/30">
                              {assign.scope_type}
                            </span>
                            <span className="text-xs text-[#64748B]">
                              Due: {assign.due_date ? new Date(assign.due_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'No Deadline'}
                            </span>
                          </div>

                          <p className="text-xs text-[#94A3B8]">
                            Quiz: <strong className="text-white">{assign.quiz_title}</strong> &bull; {assign.instructions || 'Mandatory scheduled cohort assessment.'}
                          </p>

                          <div className="flex items-center gap-4 text-xs text-[#94A3B8]">
                            <span>Recipients: <strong className="text-white">{assign.total_recipients}</strong></span>
                            <span>&bull;</span>
                            <span className="text-[#34D399]">Submitted: <strong>{assign.submitted_count || 0}</strong></span>
                            <span>&bull;</span>
                            <span className="text-[#FBBF24]">In Progress: <strong>{assign.in_progress_count || 0}</strong></span>
                            <span>&bull;</span>
                            <span className="text-[#64748B]">Pending: <strong>{assign.pending_count || 0}</strong></span>
                            <span>&bull;</span>
                            <span>Avg Score: <strong className="text-[#38BDF8]">{Math.round(assign.average_score || 0)} pts</strong></span>
                          </div>
                        </div>

                        <button
                          onClick={() => setSelectedAssignmentDrilldown(assign)}
                          className="btn-secondary text-xs py-2 px-3 font-bold text-[#F59E0B] border-[#F59E0B]/30 hover:bg-[#F59E0B]/15 shrink-0"
                        >
                          View Student Progress ({assign.total_recipients})
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
              </>
            )}

          </div>
        </div>
      )}

      {/* Student Attempts Breakdown Modal (Phase P3) */}
      {viewingAttemptsQuiz && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="dashboard-card max-w-2xl w-full p-6 space-y-4 border border-[#1B2A44] shadow-2xl animate-in fade-in">
            <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Award size={18} className="text-[#38BDF8]" />
                  Learner Performance &bull; {viewingAttemptsQuiz.title}
                </h3>
                <p className="text-xs text-[#94A3B8]">Review student scores and pass rates for this assessment.</p>
              </div>
              <button onClick={() => setViewingAttemptsQuiz(null)} className="text-[#64748B] hover:text-white">
                ✕
              </button>
            </div>

            {loadingAttempts ? (
              <div className="text-center py-12 text-xs text-[#94A3B8] font-mono">
                Loading attempt records...
              </div>
            ) : quizAttemptsList.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#94A3B8]">
                No completed student attempts yet for this quiz.
              </div>
            ) : (
              <div className="max-h-80 overflow-y-auto space-y-2">
                {quizAttemptsList.map(att => (
                  <div key={att.id} className="p-3.5 rounded-xl bg-[#121D32] border border-[#1F304E] flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-white">{att.student_name}</p>
                      <p className="text-[11px] text-[#64748B] font-mono">{att.student_email}</p>
                    </div>

                    <div className="text-right flex items-center gap-3">
                      {/* Integrity / Anti-Cheat Status */}
                      {att.is_flagged ? (
                        <span className="text-[10px] font-extrabold text-[#FB7185] bg-[#F43F5E]/20 px-2.5 py-0.5 rounded-full border border-[#F43F5E]/40 flex items-center gap-1 animate-pulse" title={att.flag_reason || 'Flagged: Multiple window exits or tab changes'}>
                          <span>🚩</span> FLAGGED
                        </span>
                      ) : att.warning_count > 0 ? (
                        <span className="text-[10px] font-bold text-[#F59E0B] bg-[#F59E0B]/20 px-2.5 py-0.5 rounded-full border border-[#F59E0B]/40 flex items-center gap-1" title="1 tab switch / fullscreen exit warning">
                          <span>⚠️</span> 1 Warning
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-[#10B981] bg-[#10B981]/15 px-2 py-0.5 rounded-full border border-[#10B981]/30">
                          ✓ Fullscreen Clean
                        </span>
                      )}

                      <div>
                        <span className="font-mono font-bold text-white text-sm">
                          {att.score_percentage}%
                        </span>
                        <p className="text-[10px] text-[#64748B] font-mono">{att.score} / {att.max_score} pts</p>
                      </div>

                      {att.is_passed ? (
                        <span className="text-[10px] font-bold text-[#34D399] bg-[#10B981]/20 px-2 py-0.5 rounded-full border border-[#10B981]/30">
                          Passed
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-[#FB7185] bg-[#F43F5E]/20 px-2 py-0.5 rounded-full border border-[#F43F5E]/30">
                          Failed
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button onClick={() => setViewingAttemptsQuiz(null)} className="btn-secondary text-xs py-2 px-4">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

            {/* Google Forms Style Share Modal with Direct Link, Live QR Code, and CSV Gradebook Export */}
      {shareModalQuiz && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-[#0E1626] border border-[#1E2E4A] rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
            
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-[#1E2E4A]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#38BDF8]/15 border border-[#38BDF8]/30 flex items-center justify-center text-lg">
                  🔗
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white line-clamp-1">Share Assessment Access</h3>
                  <p className="text-[11px] text-[#38BDF8] font-mono line-clamp-1">{shareModalQuiz.title}</p>
                </div>
              </div>
              <button
                onClick={() => setShareModalQuiz(null)}
                className="w-8 h-8 rounded-lg bg-[#1E293B]/60 hover:bg-[#1E293B] text-[#94A3B8] hover:text-white flex items-center justify-center transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            {/* Direct Link Section (Google Forms Style) */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-[#94A3B8] uppercase font-mono">
                Direct Student Participation Link
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={`${window.location.origin}/#take-quiz/${shareModalQuiz.id}`}
                  className="input-field text-xs py-2.5 px-3.5 flex-1 font-mono text-[#38BDF8] bg-[#0A111E] select-all cursor-text"
                />
                <button
                  onClick={() => handleCopyLink(`${window.location.origin}/#take-quiz/${shareModalQuiz.id}`)}
                  className="btn-emerald-primary text-xs py-2.5 px-4 font-bold shrink-0 flex items-center gap-1.5 shadow-md shadow-[#10B981]/20"
                >
                  {copySuccess ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copySuccess ? 'Copied!' : 'Copy Link'}</span>
                </button>
              </div>
              <p className="text-[11px] text-[#64748B]">
                Students can directly open this link on laptop, tablet, or phone to take the quiz.
              </p>
            </div>

            {/* QR Code Section (Scan on Mobile) */}
            <div className="p-4 rounded-2xl bg-[#0A111E] border border-[#1E2E4A] flex flex-col sm:flex-row items-center gap-4">
              <div className="bg-white p-2.5 rounded-xl shrink-0 shadow-md">
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=130x130&data=${encodeURIComponent(`${window.location.origin}/#take-quiz/${shareModalQuiz.id}`)}`}
                  alt="Quiz QR Code"
                  className="w-28 h-28 object-contain"
                />
              </div>
              <div className="space-y-1.5 text-center sm:text-left">
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30">
                  Instant Mobile Scan
                </span>
                <h4 className="text-xs font-bold text-white">Scan with Camera or QR Scanner</h4>
                <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                  Display this QR code in classroom projectors or print it on paper test sheets for fast student entry.
                </p>
              </div>
            </div>

            {/* Google Forms Style CSV Responses Export Action */}
            <div className="p-3.5 rounded-2xl bg-[#1E293B]/40 border border-[#1E2E4A] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#10B981]/15 text-[#10B981] flex items-center justify-center">
                  <FileSpreadsheet size={16} />
                </div>
                <div>
                  <p className="text-xs font-bold text-white">Download Student Responses</p>
                  <p className="text-[11px] text-[#94A3B8]">Export complete gradebook spreadsheet to CSV</p>
                </div>
              </div>
              <button
                onClick={() => handleExportCsv(shareModalQuiz.id, shareModalQuiz.title)}
                disabled={exportingCsvId === shareModalQuiz.id}
                className="btn-secondary text-xs py-2 px-3 font-semibold text-[#10B981] border-[#10B981]/40 hover:border-[#10B981] flex items-center gap-1.5 shrink-0"
              >
                <Download size={13} className={exportingCsvId === shareModalQuiz.id ? 'animate-bounce' : ''} />
                <span>Export CSV</span>
              </button>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end pt-2">
              <button
                onClick={() => setShareModalQuiz(null)}
                className="btn-secondary text-xs py-2 px-5"
              >
                Close
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {quizToDelete && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="dashboard-card max-w-md w-full p-6 space-y-4 border-l-4 border-l-[#F43F5E] animate-fadeIn">
            <div className="flex items-center gap-3 text-[#F43F5E]">
              <AlertCircle size={22} />
              <h3 className="text-base font-bold text-white">Confirm Deletion</h3>
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Are you sure you want to permanently delete <strong className="text-white">"{quizToDelete.title}"</strong>? All associated questions and configurations will be removed.
            </p>
            <div className="flex items-center justify-end gap-3 pt-3">
              <button
                onClick={() => setQuizToDelete(null)}
                className="btn-secondary text-xs py-2 px-4"
              >
                Cancel
              </button>
              <button
                disabled={actionLoading}
                onClick={handleDeleteQuiz}
                className="btn-emerald-primary text-xs py-2 px-4 bg-[#F43F5E] hover:bg-[#E11D48] border-none font-bold text-white"
              >
                {actionLoading ? 'Deleting...' : 'Delete Quiz'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Start / Launch Test Mode Modal */}
      {launchModalQuiz && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn overflow-y-auto">
          <div className="dashboard-card max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-7 space-y-5 border-2 border-[#10B981]/40 bg-[#0B111D] shadow-2xl relative my-auto">
            
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#1B2A44]">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#34D399] bg-[#10B981]/15 px-2.5 py-0.5 rounded-full border border-[#10B981]/30">
                  Launch Assessment
                </span>
                <h3 className="text-lg font-black text-white mt-1.5 flex items-center gap-2">
                  <Play size={18} className="text-[#34D399] fill-current" />
                  {launchModalQuiz.title}
                </h3>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  Select how you want your students to experience this assessment.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowLaunchSettings(prev => !prev)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition-colors ${
                    showLaunchSettings
                      ? 'bg-[#10B981]/20 border-[#10B981]/50 text-[#34D399]'
                      : 'bg-[#132238] border-[#1F304E] text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  <Settings size={14} />
                  <span>Settings</span>
                </button>
                <button
                  onClick={() => setLaunchModalQuiz(null)}
                  className="w-8 h-8 rounded-lg bg-[#132238] border border-[#1F304E] flex items-center justify-center text-[#94A3B8] hover:text-white transition-colors"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Launch Modes Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              
              {/* Option 1: Live Multiplayer (Host Live) */}
              <div className="p-4 rounded-xl bg-gradient-to-b from-[#10B981]/10 via-[#0E1626] to-[#0A1220] border-2 border-[#10B981]/40 hover:border-[#10B981] transition-all flex flex-col justify-between space-y-3 shadow-lg shadow-[#10B981]/10">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="w-8 h-8 rounded-lg bg-[#10B981]/20 flex items-center justify-center text-[#34D399]">
                      <Radio size={18} className="animate-pulse" />
                    </span>
                    <span className="text-[10px] font-extrabold uppercase bg-[#10B981]/25 text-[#34D399] px-2 py-0.5 rounded-full">
                      Real-Time Sync
                    </span>
                  </div>
                  <h4 className="text-sm font-black text-white">Live Multiplayer Battle</h4>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">
                    Host a real-time synchronized battle with PIN joining, teacher countdown, synchronized questions, and live podium celebration.
                  </p>
                </div>
                <button
                  onClick={() => {
                    const qId = launchModalQuiz.id;
                    setLaunchModalQuiz(null);
                    handleHostLiveSession(qId);
                  }}
                  className="btn-emerald-primary text-xs py-2 px-3 font-bold w-full justify-center gap-1.5 shadow-md shadow-[#10B981]/25"
                >
                  <Radio size={14} className="animate-pulse" />
                  <span>Host Live Session</span>
                </button>
              </div>

              {/* Option 2: Student-Paced Live Exam (Teacher Starts, Students Control Questions) */}
              <div className="p-4 rounded-xl bg-[#0E1626] border border-[#1B2A44] hover:border-[#38BDF8]/60 transition-all flex flex-col justify-between space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="w-8 h-8 rounded-lg bg-[#38BDF8]/15 flex items-center justify-center text-[#38BDF8]">
                      <Clock size={18} />
                    </span>
                    <span className="text-[10px] font-extrabold uppercase bg-[#38BDF8]/20 text-[#38BDF8] px-2 py-0.5 rounded-full">
                      Student-Controlled
                    </span>
                  </div>
                  <h4 className="text-sm font-black text-white">Student-Paced Live Exam</h4>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">
                    Teacher starts the live session with a PIN; students navigate &amp; control questions themselves while monitored live.
                  </p>
                </div>
                <button
                  onClick={() => {
                    const qId = launchModalQuiz.id;
                    setLaunchModalQuiz(null);
                    handleHostLiveSession(qId, { ...launchSettings, selfPaced: true });
                  }}
                  className="btn-secondary text-xs py-2 px-3 font-bold w-full justify-center gap-1.5 text-[#38BDF8] border-[#38BDF8]/30 hover:bg-[#38BDF8]/15"
                >
                  <Play size={14} />
                  <span>Start Student-Paced Session</span>
                </button>
              </div>

              {/* Option 3: Scheduled Homework / Assignment */}
              <div className="p-4 rounded-xl bg-[#0E1626] border border-[#1B2A44] hover:border-[#F59E0B]/60 transition-all flex flex-col justify-between space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="w-8 h-8 rounded-lg bg-[#F59E0B]/15 flex items-center justify-center text-[#F59E0B]">
                      <Calendar size={18} />
                    </span>
                    <span className="text-[10px] font-extrabold uppercase bg-[#F59E0B]/20 text-[#F59E0B] px-2 py-0.5 rounded-full">
                      Homework / Deadline
                    </span>
                  </div>
                  <h4 className="text-sm font-black text-white">Scheduled Assignment</h4>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">
                    Set a submission deadline, cohort eligibility, and attempt limits for homework assignments.
                  </p>
                </div>
                <button
                  onClick={() => handleOpenAssignModal(launchModalQuiz)}
                  className="btn-secondary text-xs py-2 px-3 font-bold w-full justify-center gap-1.5 text-[#F59E0B] border-[#F59E0B]/30 hover:bg-[#F59E0B]/15"
                >
                  <Calendar size={14} />
                  <span>Configure &amp; Assign Cohort</span>
                </button>
              </div>

            </div>

            {/* Live Session & Examination Settings (toggled via Settings button) */}
            {showLaunchSettings && (
              <div className="p-4 rounded-xl bg-[#0B1220] border border-[#1F304E] space-y-3 animate-fadeIn">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#34D399]">
                  Session &amp; Assessment Settings
                </h4>
                <span className="text-[10px] text-[#94A3B8]">Applies to Teacher-Paced &amp; Student-Paced</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {/* Shuffle Questions + Sub-option Shuffle Options */}
                <div className="p-3 rounded-xl bg-[#101A2E] border border-[#1F304E] space-y-2">
                  <label className="flex items-center gap-2.5 cursor-pointer text-white font-semibold">
                    <input
                      type="checkbox"
                      checked={launchSettings.shuffleQuestions}
                      onChange={(e) => setLaunchSettings(prev => ({
                        ...prev,
                        shuffleQuestions: e.target.checked,
                        shuffleOptions: e.target.checked ? prev.shuffleOptions : false
                      }))}
                      className="rounded border-[#2D436B] bg-[#0B111D] text-[#10B981]"
                    />
                    <span>Shuffle Questions</span>
                  </label>
                  <label className={`flex items-center gap-2.5 pl-6 text-[11px] ${launchSettings.shuffleQuestions ? 'cursor-pointer text-[#CBD5E1]' : 'opacity-45 cursor-not-allowed text-[#64748B]'}`}>
                    <input
                      type="checkbox"
                      disabled={!launchSettings.shuffleQuestions}
                      checked={launchSettings.shuffleOptions}
                      onChange={(e) => setLaunchSettings(prev => ({ ...prev, shuffleOptions: e.target.checked }))}
                      className="rounded border-[#2D436B] bg-[#0B111D] text-[#38BDF8]"
                    />
                    <span>Shuffle Answer Options (sub-option)</span>
                  </label>
                </div>

                {/* Leaderboard Mode & Tie-Breaker */}
                <div className="p-3 rounded-xl bg-[#101A2E] border border-[#1F304E] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#94A3B8] font-semibold">Leaderboard Mode:</span>
                    <select
                      value={launchSettings.leaderboardMode}
                      onChange={(e) => setLaunchSettings(prev => ({ ...prev, leaderboardMode: e.target.value }))}
                      className="bg-[#0B111D] border border-[#2D436B] rounded-lg px-2 py-1 text-[11px] text-white"
                    >
                      <option value="LIVE">Live (During Exam)</option>
                      <option value="AFTER_SUBMISSION">After Submission Only</option>
                      <option value="DISABLED">Disabled (Hidden)</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#94A3B8] font-semibold">Tie-Breaking Rule:</span>
                    <select
                      value={launchSettings.tieBreaker}
                      onChange={(e) => setLaunchSettings(prev => ({ ...prev, tieBreaker: e.target.value }))}
                      className="bg-[#0B111D] border border-[#2D436B] rounded-lg px-2 py-1 text-[11px] text-white"
                    >
                      <option value="FASTEST_TIME">Fastest Response Time</option>
                      <option value="HIGHEST_ACCURACY">Highest Accuracy</option>
                    </select>
                  </div>
                </div>

                {/* Extra Controls */}
                <div className="p-3 rounded-xl bg-[#101A2E] border border-[#1F304E] space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer text-[#CBD5E1]">
                    <input
                      type="checkbox"
                      checked={launchSettings.anonymousLeaderboard}
                      onChange={(e) => setLaunchSettings(prev => ({ ...prev, anonymousLeaderboard: e.target.checked }))}
                      className="rounded border-[#2D436B] bg-[#0B111D] text-[#10B981]"
                    />
                    <span>Anonymous Student Names on Leaderboard</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-[#CBD5E1]">
                    <input
                      type="checkbox"
                      checked={Boolean(launchSettings.allowLateJoin)}
                      onChange={(e) => setLaunchSettings(prev => ({ ...prev, allowLateJoin: e.target.checked }))}
                      className="rounded border-[#2D436B] bg-[#0B111D] text-[#38BDF8]"
                    />
                    <span>Allow Students to Join After Quiz Starts</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-[#CBD5E1]">
                    <input
                      type="checkbox"
                      checked={launchSettings.showCorrectAnswers}
                      onChange={(e) => setLaunchSettings(prev => ({ ...prev, showCorrectAnswers: e.target.checked }))}
                      className="rounded border-[#2D436B] bg-[#0B111D] text-[#10B981]"
                    />
                    <span>Show Correct Answers After Question / Submit</span>
                  </label>
                </div>

                <div className="p-3 rounded-xl bg-[#101A2E] border border-[#1F304E] space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer text-[#CBD5E1]">
                    <input
                      type="checkbox"
                      checked={launchSettings.enforceFullscreen}
                      onChange={(e) => setLaunchSettings(prev => ({ ...prev, enforceFullscreen: e.target.checked }))}
                      className="rounded border-[#2D436B] bg-[#0B111D] text-[#10B981]"
                    />
                    <span>Enforce Fullscreen (3 Exits = Instant Quit)</span>
                  </label>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#94A3B8]">Time Limit Override (sec):</span>
                    <input
                      type="number"
                      min="10"
                      max="3600"
                      placeholder="Default"
                      value={launchSettings.timeLimitOverride}
                      onChange={(e) => setLaunchSettings(prev => ({ ...prev, timeLimitOverride: e.target.value }))}
                      className="w-24 bg-[#0B111D] border border-[#2D436B] rounded-lg px-2 py-1 text-[11px] text-white"
                    />
                  </div>
                </div>
              </div>
            </div>
            )}

            {/* Anti-cheat banner notice */}
            <div className="p-3 rounded-xl bg-[#0E1626] border border-[#1F304E] flex items-center gap-2.5 text-xs text-[#94A3B8]">
              <span className="text-base">🛡️</span>
              <p>
                <strong className="text-white">Built-in Fullscreen &amp; Tab-Switch Protection:</strong> All assessments automatically enforce full screen. The 1st tab switch or exit prompts a warning; subsequent exits permanently flag the test for teacher review.
              </p>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between pt-3 border-t border-[#1B2A44] text-xs text-[#64748B]">
              <span>Questions: <strong className="text-white">{launchModalQuiz.question_count || 0}</strong> &bull; Total Marks: <strong className="text-white">{launchModalQuiz.total_marks || 0} pts</strong></span>
              <button
                onClick={() => setLaunchModalQuiz(null)}
                className="btn-secondary text-xs py-1.5 px-3"
              >
                Cancel
              </button>
            </div>

          </div>
        </div>
      )}

      {/* SCOPED ASSIGNMENT CREATION MODAL (PHASE P6) */}
      {assignmentModalQuiz && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="dashboard-card max-w-2xl w-full p-6 space-y-5 border border-[#1B2A44] shadow-2xl animate-in fade-in max-h-[82vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Calendar size={18} className="text-[#F59E0B]" />
                  Schedule Cohort Assessment &bull; {assignmentModalQuiz.title}
                </h3>
                <p className="text-xs text-[#94A3B8]">
                  Scoped recipient targeting by teaching section or individual learners with de-duplication.
                </p>
              </div>
              <button onClick={() => setAssignmentModalQuiz(null)} className="text-[#64748B] hover:text-white">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handlePublishAssignment} className="space-y-4 text-xs">
              <div>
                <label className="text-[#94A3B8] font-bold block mb-1">Assignment Title *</label>
                <input
                  type="text"
                  required
                  value={assignmentForm.title}
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, title: e.target.value })}
                  className="input-field w-full text-xs"
                  placeholder="e.g. Midterm Evaluation - Operations Batch A"
                />
              </div>

              <div>
                <label className="text-[#94A3B8] font-bold block mb-1">Instructions / Notes (Optional)</label>
                <textarea
                  rows={2}
                  value={assignmentForm.instructions}
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, instructions: e.target.value })}
                  className="input-field w-full text-xs"
                  placeholder="Instructions for students regarding timing, rules, and topics covered..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[#94A3B8] font-bold block mb-1">Submission Deadline</label>
                  <input
                    type="datetime-local"
                    value={assignmentForm.dueDate}
                    onChange={(e) => setAssignmentForm({ ...assignmentForm, dueDate: e.target.value })}
                    className="input-field w-full text-xs"
                  />
                </div>
                <div>
                  <label className="text-[#94A3B8] font-bold block mb-1">Time Limit (Minutes)</label>
                  <input
                    type="number"
                    min="0"
                    value={assignmentForm.timeLimitMins}
                    onChange={(e) => setAssignmentForm({ ...assignmentForm, timeLimitMins: e.target.value })}
                    className="input-field w-full text-xs"
                    placeholder="0 for untimed"
                  />
                </div>
                <div>
                  <label className="text-[#94A3B8] font-bold block mb-1">Max Attempts Allowed</label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={assignmentForm.maxAttempts}
                    onChange={(e) => setAssignmentForm({ ...assignmentForm, maxAttempts: e.target.value })}
                    className="input-field w-full text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="allowLateCheckbox"
                  checked={assignmentForm.allowLate}
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, allowLate: e.target.checked })}
                  className="rounded border-[#1B2A44] bg-[#0E1626]"
                />
                <label htmlFor="allowLateCheckbox" className="text-white text-xs cursor-pointer">
                  Accept Late Submissions after deadline (tagged as LATE)
                </label>
              </div>

              {/* Recipient Selection Section */}
              <div className="pt-3 border-t border-[#1B2A44] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                    Target Scope &amp; Recipients
                  </h4>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePreviewRecipients}
                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/30 hover:bg-[#38BDF8]/25"
                    >
                      Preview Eligible Count
                    </button>
                    {previewCount !== null && (
                      <span className="text-[11px] font-mono text-[#10B981] font-bold">
                        {previewCount} eligible
                      </span>
                    )}
                  </div>
                </div>

                {/* Scope Mode Selector */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-[11px]">
                  {[
                    { key: 'COHORT_SECTIONS', label: 'Sections / Students' },
                    { key: 'ORG', label: 'Entire Org' },
                    { key: 'DEPARTMENT', label: 'Department' },
                    { key: 'CLASS', label: 'Programme / Class' },
                    { key: 'SEMESTER', label: 'Semester' }
                  ].map(m => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => {
                        setPreviewCount(null);
                        setAssignmentForm({ ...assignmentForm, scopeMode: m.key });
                      }}
                      className={`px-2 py-1.5 rounded-lg border font-semibold transition-all ${
                        assignmentForm.scopeMode === m.key
                          ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-white'
                          : 'bg-[#0E1626] border-[#1F304E] text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {/* Hierarchical Filters when Department / Class / Semester chosen */}
                {['DEPARTMENT', 'CLASS', 'SEMESTER'].includes(assignmentForm.scopeMode) && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <select
                      value={assignmentForm.departmentId}
                      onChange={(e) => setAssignmentForm({ ...assignmentForm, departmentId: e.target.value, classId: '' })}
                      className="bg-[#0E1626] border border-[#1F304E] rounded-lg px-2.5 py-2 text-white"
                    >
                      <option value="">All Departments</option>
                      {instStructure.departments.map(d => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                    {['CLASS', 'SEMESTER'].includes(assignmentForm.scopeMode) && (
                      <select
                        value={assignmentForm.classId}
                        onChange={(e) => setAssignmentForm({ ...assignmentForm, classId: e.target.value })}
                        className="bg-[#0E1626] border border-[#1F304E] rounded-lg px-2.5 py-2 text-white"
                      >
                        <option value="">All Classes / Programmes</option>
                        {instStructure.classes
                          .filter(c => !assignmentForm.departmentId || c.department_id === assignmentForm.departmentId)
                          .map(c => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                      </select>
                    )}
                    {assignmentForm.scopeMode === 'SEMESTER' && (
                      <input
                        type="number"
                        min="1"
                        max="12"
                        placeholder="Semester (e.g. 5)"
                        value={assignmentForm.semester}
                        onChange={(e) => setAssignmentForm({ ...assignmentForm, semester: e.target.value })}
                        className="bg-[#0E1626] border border-[#1F304E] rounded-lg px-2.5 py-2 text-white"
                      />
                    )}
                  </div>
                )}

                {publishedInviteCode && (
                  <div className="p-3 rounded-xl bg-[#10B981]/15 border border-[#10B981]/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-[#34D399]">Assignment Published! Share Invite Link:</p>
                      <p className="font-mono text-white text-[11px] select-all">
                        {`${window.location.origin}/join/${publishedInviteCode}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(`${window.location.origin}/join/${publishedInviteCode}`);
                        setAssignmentModalQuiz(null);
                      }}
                      className="btn-emerald-primary text-xs py-1.5 px-3 font-bold"
                    >
                      Copy &amp; Close
                    </button>
                  </div>
                )}

                {/* College Course & Section Searchable Dropdown */}
                <div className="space-y-1.5 relative">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider">
                      College Course(s) &amp; Section(s) (e.g. B.Tech, MBA):
                    </label>
                    <span className="text-[11px] font-mono text-[#38BDF8]">
                      {assignmentForm.selectedSections.length} section(s) selected
                    </span>
                  </div>

                  {teacherAllocations.length === 0 ? (
                    <div className="p-3 rounded-lg bg-[#0E1626] border border-[#1F304E] text-[#64748B] text-xs">
                      No college teaching sections allocated to your account yet. You can still select individual students below.
                    </div>
                  ) : (
                    <div>
                      {/* Dropdown Trigger */}
                      <button
                        type="button"
                        onClick={() => {
                          setCourseDropdownOpen(!courseDropdownOpen);
                          setStudentDropdownOpen(false);
                        }}
                        className="w-full p-2.5 rounded-xl bg-[#0E1626] border border-[#1B2A44] hover:border-[#38BDF8]/50 text-left flex items-center justify-between text-xs transition-all"
                      >
                        <div className="flex items-center gap-2 overflow-hidden">
                          <Search size={14} className="text-[#38BDF8] shrink-0" />
                          <span className="truncate text-white font-medium">
                            {assignmentForm.selectedSections.length === 0
                              ? 'Search & Select Course (e.g. B.Tech, MBA) and Sections...'
                              : `${assignmentForm.selectedSections.length} Section(s) Chosen (${
                                  teacherAllocations
                                    .filter(a => assignmentForm.selectedSections.includes(a.section_id))
                                    .map(a => `${a.class_name} ${a.section_name}`)
                                    .slice(0, 2)
                                    .join(', ')
                                }${assignmentForm.selectedSections.length > 2 ? '...' : ''})`}
                          </span>
                        </div>
                        <ChevronDown size={14} className={`text-[#64748B] transition-transform ${courseDropdownOpen ? 'rotate-180' : ''}`} />
                      </button>

                      {/* Dropdown Menu */}
                      {courseDropdownOpen && (
                        <div className="absolute z-50 left-0 right-0 mt-1 rounded-xl bg-[#0D1524] border border-[#1F304E] shadow-2xl p-2.5 space-y-2 max-h-64 overflow-hidden flex flex-col">
                          {/* Search Input inside Dropdown */}
                          <div className="relative shrink-0">
                            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
                            <input
                              type="text"
                              value={courseSearch}
                              onChange={(e) => setCourseSearch(e.target.value)}
                              placeholder="Search Course (B.Tech, MBA...) or Section..."
                              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#080D14] border border-[#1B2A44] text-xs text-white placeholder-[#64748B] focus:outline-none focus:border-[#38BDF8]"
                              autoFocus
                            />
                          </div>

                          {/* Quick Actions */}
                          <div className="flex items-center justify-between px-1 text-[10px] text-[#64748B] border-b border-[#1B2A44] pb-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setAssignmentForm({
                                ...assignmentForm,
                                selectedSections: teacherAllocations.map(a => a.section_id)
                              })}
                              className="text-[#38BDF8] hover:underline font-semibold"
                            >
                              Select All Courses &amp; Sections
                            </button>
                            <button
                              type="button"
                              onClick={() => setAssignmentForm({ ...assignmentForm, selectedSections: [] })}
                              className="hover:underline"
                            >
                              Clear
                            </button>
                          </div>

                          {/* Filtered Allocations List */}
                          <div className="overflow-y-auto space-y-1 max-h-44 pr-1">
                            {teacherAllocations
                              .filter(a => `${a.class_name} ${a.section_name} ${a.subject_name}`.toLowerCase().includes(courseSearch.toLowerCase()))
                              .map(alloc => {
                                const isChecked = assignmentForm.selectedSections.includes(alloc.section_id);
                                return (
                                  <label
                                    key={alloc.id}
                                    className={`p-2 rounded-lg border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                                      isChecked
                                        ? 'bg-[#10B981]/15 border-[#10B981]/50 text-white'
                                        : 'bg-[#0E1626] border-[#1B2A44] text-[#94A3B8] hover:bg-[#121D32]'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2">
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={(e) => {
                                          if (e.target.checked) {
                                            setAssignmentForm({
                                              ...assignmentForm,
                                              selectedSections: [...assignmentForm.selectedSections, alloc.section_id]
                                            });
                                          } else {
                                            setAssignmentForm({
                                              ...assignmentForm,
                                              selectedSections: assignmentForm.selectedSections.filter(sid => sid !== alloc.section_id)
                                            });
                                          }
                                        }}
                                        className="rounded border-[#1B2A44] bg-[#0E1626]"
                                      />
                                      <div>
                                        <p className="font-bold text-white text-xs">{alloc.class_name} &bull; {alloc.section_name}</p>
                                        <p className="text-[10px] text-[#64748B]">{alloc.subject_name} ({alloc.academic_year_name})</p>
                                      </div>
                                    </div>
                                    {isChecked && <Check size={14} className="text-[#34D399]" />}
                                  </label>
                                );
                              })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Individual Students Searchable Dropdown */}
                {eligibleStudents.length > 0 && (
                  <div className="space-y-1.5 pt-2 relative">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-[#94A3B8] uppercase tracking-wider">
                        Select Specific Individual Student(s):
                      </label>
                      <span className="text-[11px] font-mono text-[#A78BFA]">
                        {assignmentForm.selectedStudents.length} student(s) selected
                      </span>
                    </div>

                    {/* Student Dropdown Trigger */}
                    <button
                      type="button"
                      onClick={() => {
                        setStudentDropdownOpen(!studentDropdownOpen);
                        setCourseDropdownOpen(false);
                      }}
                      className="w-full p-2.5 rounded-xl bg-[#0E1626] border border-[#1B2A44] hover:border-[#A78BFA]/50 text-left flex items-center justify-between text-xs transition-all"
                    >
                      <div className="flex items-center gap-2 overflow-hidden">
                        <Search size={14} className="text-[#A78BFA] shrink-0" />
                        <span className="truncate text-white font-medium">
                          {assignmentForm.selectedStudents.length === 0
                            ? 'Search & Select Specific Students by Name or Roll No...'
                            : `${assignmentForm.selectedStudents.length} Individual Student(s) Selected`}
                        </span>
                      </div>
                      <ChevronDown size={14} className={`text-[#64748B] transition-transform ${studentDropdownOpen ? 'rotate-180' : ''}`} />
                    </button>

                    {/* Student Dropdown Menu */}
                    {studentDropdownOpen && (
                      <div className="absolute z-50 left-0 right-0 mt-1 rounded-xl bg-[#0D1524] border border-[#1F304E] shadow-2xl p-2.5 space-y-2 max-h-64 overflow-hidden flex flex-col">
                        {/* Search Input inside Dropdown */}
                        <div className="relative shrink-0">
                          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
                          <input
                            type="text"
                            value={studentSearch}
                            onChange={(e) => setStudentSearch(e.target.value)}
                            placeholder="Search by student name, roll no, or section..."
                            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#080D14] border border-[#1B2A44] text-xs text-white placeholder-[#64748B] focus:outline-none focus:border-[#A78BFA]"
                            autoFocus
                          />
                        </div>

                        {/* Quick Actions */}
                        <div className="flex items-center justify-between px-1 text-[10px] text-[#64748B] border-b border-[#1B2A44] pb-1.5 shrink-0">
                          <span className="text-[10px] text-[#94A3B8]">
                            Showing {eligibleStudents.filter(st => `${st.name} ${st.email} ${st.roll_number || ''} ${st.section_name || ''}`.toLowerCase().includes(studentSearch.toLowerCase())).length} student(s)
                          </span>
                          <button
                            type="button"
                            onClick={() => setAssignmentForm({ ...assignmentForm, selectedStudents: [] })}
                            className="text-[#FB7185] hover:underline"
                          >
                            Clear Selected
                          </button>
                        </div>

                        {/* Filtered Students List */}
                        <div className="overflow-y-auto space-y-1 max-h-44 pr-1">
                          {eligibleStudents
                            .filter(st => `${st.name} ${st.email} ${st.roll_number || ''} ${st.section_name || ''}`.toLowerCase().includes(studentSearch.toLowerCase()))
                            .map(st => {
                              const isChecked = assignmentForm.selectedStudents.includes(st.id);
                              const isCoveredBySection = assignmentForm.selectedSections.includes(st.section_id);
                              return (
                                <label
                                  key={st.id}
                                  className={`p-2 rounded-lg flex items-center justify-between text-xs cursor-pointer transition-colors ${
                                    isCoveredBySection
                                      ? 'opacity-65 bg-[#121D32] border border-[#1B2A44]'
                                      : isChecked
                                      ? 'bg-[#A78BFA]/15 border border-[#A78BFA]/40 text-white'
                                      : 'hover:bg-[#121D32] border border-transparent'
                                  }`}
                                >
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      disabled={isCoveredBySection}
                                      checked={isChecked || isCoveredBySection}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          setAssignmentForm({
                                            ...assignmentForm,
                                            selectedStudents: [...assignmentForm.selectedStudents, st.id]
                                          });
                                        } else {
                                          setAssignmentForm({
                                            ...assignmentForm,
                                            selectedStudents: assignmentForm.selectedStudents.filter(uid => uid !== st.id)
                                          });
                                        }
                                      }}
                                    />
                                    <div>
                                      <p className="font-semibold text-white">{st.name}</p>
                                      <p className="text-[#64748B] text-[10px]">{st.email}</p>
                                    </div>
                                  </div>
                                  <span className="text-[10px] text-[#38BDF8] font-mono">
                                    {isCoveredBySection ? '(Included via Section)' : `${st.section_name || 'Section'} ${st.roll_number ? `(${st.roll_number})` : ''}`}
                                  </span>
                                </label>
                              );
                            })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Anti-cheat enforcement notice */}
              <div className="p-3 rounded-lg bg-[#0E1626] border border-[#1B2A44] flex items-center gap-2 text-xs text-[#94A3B8]">
                <span>🛡️</span>
                <span>Enforces automatic full-screen monitoring, 1st warning, and 2nd anti-cheat flag alerts for students during this assignment.</span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#1B2A44]">
                <button
                  type="button"
                  onClick={() => setAssignmentModalQuiz(null)}
                  className="btn-secondary text-xs py-2 px-3"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="btn-emerald-primary text-xs py-2 px-4 font-bold shadow-md shadow-[#10B981]/20"
                >
                  {actionLoading ? 'Publishing...' : 'Publish & Assign Assessment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ASSIGNMENT RECIPIENTS DRILLDOWN MODAL */}
      {selectedAssignmentDrilldown && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="dashboard-card max-w-3xl w-full p-6 space-y-4 border border-[#1B2A44] shadow-2xl animate-in fade-in max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Users size={18} className="text-[#F59E0B]" />
                  Recipient Progress &bull; {selectedAssignmentDrilldown.title}
                </h3>
                <p className="text-xs text-[#94A3B8]">
                  Quiz: <strong className="text-white">{selectedAssignmentDrilldown.quiz_title}</strong> &bull; Total Assigned: <strong className="text-white">{selectedAssignmentDrilldown.total_recipients}</strong>
                </p>
              </div>
              <button onClick={() => setSelectedAssignmentDrilldown(null)} className="text-[#64748B] hover:text-white">
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 text-xs">
              {(!selectedAssignmentDrilldown.recipients || selectedAssignmentDrilldown.recipients.length === 0) ? (
                <div className="text-center py-10 text-[#64748B]">No recipient records found.</div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#121D32] text-[#64748B] uppercase font-mono text-[10px]">
                    <tr>
                      <th className="p-2.5">Student</th>
                      <th className="p-2.5">Section</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5">Score</th>
                      <th className="p-2.5">Anti-Cheat Flags</th>
                      <th className="p-2.5">Submitted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1F304E]">
                    {selectedAssignmentDrilldown.recipients.map(r => (
                      <tr key={r.id} className="hover:bg-[#121D32]/50">
                        <td className="p-2.5">
                          <p className="font-bold text-white">{r.student_name}</p>
                          <p className="text-[10px] text-[#64748B]">{r.student_email}</p>
                        </td>
                        <td className="p-2.5 text-[#94A3B8]">
                          {r.section_name || 'Individual'} {r.roll_number ? `(${r.roll_number})` : ''}
                        </td>
                        <td className="p-2.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                            r.status === 'SUBMITTED' ? 'bg-[#10B981]/20 text-[#34D399] border-[#10B981]/30' :
                            r.status === 'LATE' ? 'bg-[#F59E0B]/20 text-[#FBBF24] border-[#F59E0B]/30' :
                            r.status === 'OVERDUE' ? 'bg-[#F43F5E]/20 text-[#FB7185] border-[#F43F5E]/30' :
                            r.status === 'STARTED' ? 'bg-[#38BDF8]/20 text-[#38BDF8] border-[#38BDF8]/30' :
                            'bg-[#64748B]/20 text-[#94A3B8] border-[#64748B]/30'
                          }`}>
                            {r.status}
                          </span>
                        </td>
                        <td className="p-2.5 font-mono">
                          {r.score !== null ? (
                            <span className="font-bold text-white">{r.score} pts ({r.is_passed ? 'PASS' : 'FAIL'})</span>
                          ) : (
                            <span className="text-[#64748B]">-</span>
                          )}
                        </td>
                        <td className="p-2.5">
                          {r.is_flagged ? (
                            <span className="px-2 py-0.5 rounded bg-[#F43F5E]/20 text-[#FB7185] font-bold text-[10px] border border-[#F43F5E]/40" title={r.flag_reason}>
                              🚩 FLAGGED
                            </span>
                          ) : r.warning_count > 0 ? (
                            <span className="px-2 py-0.5 rounded bg-[#F59E0B]/20 text-[#FBBF24] font-bold text-[10px]">
                              ⚠️ 1 Warning
                            </span>
                          ) : (
                            <span className="text-[#34D399] text-[10px]">✓ Clean</span>
                          )}
                        </td>
                        <td className="p-2.5 text-[#64748B] text-[11px]">
                          {r.submitted_at ? new Date(r.submitted_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Pending'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="pt-3 border-t border-[#1B2A44] flex justify-end">
              <button
                onClick={() => setSelectedAssignmentDrilldown(null)}
                className="btn-secondary text-xs py-1.5 px-3"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav aria-label="Teacher mobile navigation" className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#0B1628]/95 backdrop-blur border-t border-[#1E304D] grid grid-cols-4">
        {[
          { label: 'Studio', icon: Zap, onClick: () => setDashboardTab('quizzes'), active: dashboardTab === 'quizzes' },
          { label: 'Bank', icon: Database, onClick: () => setActiveRoute('question-bank'), active: false },
          { label: 'Insights', icon: BarChart3, onClick: () => setActiveRoute('teacher-insights'), active: false },
          { label: 'Create', icon: Plus, onClick: handleCreateNewQuiz, active: false }
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-bold ${item.active ? 'text-[#34D399]' : 'text-[#94A3B8]'}`}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

    </div>
  );
}
