import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  BarChart3,
  TrendingUp,
  Users,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  HelpCircle,
  Filter,
  Search,
  Award,
  BookOpen,
  Layers,
  ChevronDown,
  ChevronUp,
  ArrowUpDown,
  Flame,
  ShieldAlert,
  Sparkles,
  ArrowRight,
  RefreshCw,
  FolderKanban,
  Target,
  Percent
} from 'lucide-react';

export default function TeacherInsightsView({ onNavigateToQuizStudio }) {
  const { accessToken, user } = useAuth();
  const isHodUser = Boolean(user?.isHOD || (user?.role || '').toUpperCase() === 'HOD');
  const isEvaluatorUser = (user?.role || '').toUpperCase() === 'EVALUATOR';

  // Active view sub-tab
  const [activeTab, setActiveTab] = useState(isEvaluatorUser ? 'grading' : 'overview');

  // Loading and error states
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Overview metrics state
  const [overviewData, setOverviewData] = useState(null);

  // Filters state
  const [selectedQuizId, setSelectedQuizId] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Questions analysis state
  const [questionsData, setQuestionsData] = useState([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [qSortBy, setQSortBy] = useState('lowest_accuracy');
  const [qDifficulty, setQDifficulty] = useState('');
  const [qType, setQType] = useState('');
  const [expandedQuestionId, setExpandedQuestionId] = useState(null);
  const [expandedOptionKey, setExpandedOptionKey] = useState(null);

  // Students roster state
  const [studentsData, setStudentsData] = useState([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [studentAttempts, setStudentAttempts] = useState([]);
  const [loadingStudentAttempts, setLoadingStudentAttempts] = useState(false);
  const [expandedAttemptId, setExpandedAttemptId] = useState(null);

  // Section comparison state
  const [sectionsData, setSectionsData] = useState([]);
  const [sectionGroupBy, setSectionGroupBy] = useState('section'); // 'section' | 'class' | 'department' | 'semester'
  const [loadingSections, setLoadingSections] = useState(false);

  // Matrix & Grading Queue state
  const [matrixData, setMatrixData] = useState({ questions: [], matrix: [] });
  const [loadingMatrix, setLoadingMatrix] = useState(false);
  const [pendingEvalList, setPendingEvalList] = useState([]);
  const [loadingGrading, setLoadingGrading] = useState(false);
  const [evalDrafts, setEvalDrafts] = useState({});
  const [requestSignals, setRequestSignals] = useState({ requests: [], topicGroups: [], reportedQuestionGroups: [], summary: {} });
  const [signalsDeptScope, setSignalsDeptScope] = useState(false);
  const [loadingSignals, setLoadingSignals] = useState(false);

  const fetchMatrix = useCallback(async (quizIdOverride) => {
    const qId = quizIdOverride || selectedQuizId || overviewData?.filterOptions?.quizzes?.[0]?.id;
    if (!qId) return;
    setLoadingMatrix(true);
    try {
      const res = await fetch(`/api/v1/analytics/teacher/insights/matrix?quizId=${qId}`, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const json = await res.json();
      if (json.success) {
        setMatrixData(json.data);
      }
    } catch (e) {
      console.error('Failed to fetch matrix:', e);
    } finally {
      setLoadingMatrix(false);
    }
  }, [accessToken, selectedQuizId, overviewData]);

  const fetchPendingEvaluations = useCallback(async () => {
    setLoadingGrading(true);
    try {
      const res = await fetch('/api/v1/attempts/pending-evaluations', {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const json = await res.json();
      if (json.success) {
        setPendingEvalList(json.data.pendingEvaluations || []);
      }
    } catch (e) {
      console.error('Failed to fetch pending evaluations:', e);
    } finally {
      setLoadingGrading(false);
    }
  }, [accessToken]);

  const handleEvaluateAnswer = async (item) => {
    const draft = evalDrafts[item.answer_id] || {};
    const score = draft.score !== undefined ? Number(draft.score) : 0;
    const feedback = draft.feedback || '';
    try {
      const res = await fetch(`/api/v1/attempts/${item.attempt_id}/answers/${item.answer_id}/evaluate`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ manualScore: score, feedback })
      });
      const json = await res.json();
      if (json.success) {
        setPendingEvalList(prev => prev.filter(p => p.answer_id !== item.answer_id));
      } else {
        alert(json.error?.message || 'Failed to save evaluation');
      }
    } catch (e) {
      console.error(e);
    }
  };

  // 1. Fetch Overview Data
  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams();
      if (selectedQuizId) params.append('quizId', selectedQuizId);
      if (selectedSectionId) params.append('sectionId', selectedSectionId);
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);

      const res = await fetch(`/api/v1/analytics/teacher/insights/overview?${params.toString()}`, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const json = await res.json();
      if (json.success) {
        setOverviewData(json.data);
      } else {
        setErrorMsg(json.error?.message || 'Failed to load insights overview');
      }
    } catch (err) {
      setErrorMsg('Network error fetching assessment insights');
    } finally {
      setLoading(false);
    }
  }, [accessToken, selectedQuizId, selectedSectionId, startDate, endDate]);

  // 2. Fetch Questions Data
  const fetchQuestions = useCallback(async () => {
    setLoadingQuestions(true);
    try {
      const params = new URLSearchParams();
      if (selectedQuizId) params.append('quizId', selectedQuizId);
      if (qSortBy) params.append('sortBy', qSortBy);
      if (qDifficulty) params.append('difficulty', qDifficulty);
      if (qType) params.append('type', qType);

      const res = await fetch(`/api/v1/analytics/teacher/insights/questions?${params.toString()}`, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const json = await res.json();
      if (json.success) {
        setQuestionsData(json.data.questions || []);
      }
    } catch (err) {
      console.error('Failed to load question analytics', err);
    } finally {
      setLoadingQuestions(false);
    }
  }, [accessToken, selectedQuizId, qSortBy, qDifficulty, qType]);

  // 3. Fetch Students Data
  const fetchStudents = useCallback(async () => {
    setLoadingStudents(true);
    try {
      const params = new URLSearchParams();
      if (selectedQuizId) params.append('quizId', selectedQuizId);
      if (selectedSectionId) params.append('sectionId', selectedSectionId);
      if (studentSearch) params.append('search', studentSearch);

      const res = await fetch(`/api/v1/analytics/teacher/insights/students?${params.toString()}`, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const json = await res.json();
      if (json.success) {
        setStudentsData(json.data.students || []);
      }
    } catch (err) {
      console.error('Failed to load student insights', err);
    } finally {
      setLoadingStudents(false);
    }
  }, [accessToken, selectedQuizId, selectedSectionId, studentSearch]);

  const handleSelectStudent = async (st) => {
    if (selectedStudent?.id === st.id) {
      setSelectedStudent(null);
      setStudentAttempts([]);
      setExpandedAttemptId(null);
      return;
    }
    setSelectedStudent(st);
    setStudentAttempts([]);
    setExpandedAttemptId(null);
    setLoadingStudentAttempts(true);
    try {
      const res = await fetch(`/api/v1/analytics/teacher/insights/students/${encodeURIComponent(st.id)}/attempts`, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const json = await res.json();
      if (json.success) {
        const list = json.data.attempts || [];
        setStudentAttempts(list);
        if (list.length > 0) setExpandedAttemptId(list[0].attemptId);
      }
    } catch (e) {
      console.error('Failed to load student attempts:', e);
    } finally {
      setLoadingStudentAttempts(false);
    }
  };

  // 4. Fetch Sections Data
  const fetchSections = useCallback(async (groupOverride) => {
    const gb = groupOverride || sectionGroupBy;
    setLoadingSections(true);
    try {
      const res = await fetch(`/api/v1/analytics/teacher/insights/sections?groupBy=${encodeURIComponent(gb)}`, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      const json = await res.json();
      if (json.success) {
        setSectionsData(json.data.comparisons || json.data.sections || []);
      }
    } catch (err) {
      console.error('Failed to load section comparison', err);
    } finally {
      setLoadingSections(false);
    }
  }, [accessToken, sectionGroupBy]);

  // Initial load
  useEffect(() => {
    if (accessToken) {
      fetchOverview();
    }
  }, [fetchOverview, accessToken]);

  // Load tab-specific data on tab change
  useEffect(() => {
    if (!accessToken) return;
    if (activeTab === 'questions' || activeTab === 'focus') {
      fetchQuestions();
    } else if (activeTab === 'students') {
      fetchStudents();
    } else if (activeTab === 'sections') {
      fetchSections();
    } else if (activeTab === 'matrix') {
      fetchMatrix();
    } else if (activeTab === 'grading') {
      fetchPendingEvaluations();
    } else if (activeTab === 'signals') {
      setLoadingSignals(true);
      fetch(`/api/v1/requests/teacher?departmentScope=${signalsDeptScope ? 'true' : 'false'}`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      })
        .then(r => r.json())
        .then(d => {
          if (d.success) setRequestSignals(d.data);
        })
        .catch(() => {})
        .finally(() => setLoadingSignals(false));
    }
  }, [activeTab, accessToken, signalsDeptScope, fetchQuestions, fetchStudents, fetchSections, fetchMatrix, fetchPendingEvaluations]);

  return (
    <div className="w-full max-w-[1400px] mx-auto space-y-8 pb-16">
      
      {/* Top Header */}
      <div className="pb-6 border-b border-[#1E2D4A] flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] animate-pulse" />
            <span className="text-xs text-[#34D399] font-bold tracking-widest uppercase">
              TQM Analytics &amp; Assessment Intelligence
            </span>
          </div>
          <h1 className="text-3xl font-extrabold text-white tracking-tight flex items-center gap-3 mt-1.5">
            <BarChart3 className="text-[#38BDF8]" size={28} />
            Advanced Assessment Insights
          </h1>
          <p className="text-sm text-[#94A3B8] mt-1.5">
            Authoritative question-level analytics, distractor analysis, student mastery tracking, and section comparisons.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              fetchOverview();
              if (activeTab === 'questions') fetchQuestions();
              if (activeTab === 'students') fetchStudents();
              if (activeTab === 'sections') fetchSections();
            }}
            className="btn-secondary text-xs py-2.5 px-4 font-semibold flex items-center gap-2"
            title="Refresh analytics data"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Global Filter Bar */}
      <div className="dashboard-card p-4 space-y-3">
        <div className="flex items-center justify-between text-xs font-bold text-[#CBD5E1]">
          <span className="flex items-center gap-2">
            <Filter size={15} className="text-[#38BDF8]" />
            Scoping &amp; Assessment Filters
          </span>
          {(selectedQuizId || selectedSectionId || startDate || endDate) && (
            <button
              onClick={() => {
                setSelectedQuizId('');
                setSelectedSectionId('');
                setStartDate('');
                setEndDate('');
              }}
              className="text-[11px] text-[#F43F5E] hover:underline"
            >
              Clear Filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          {/* Quiz Filter */}
          <div>
            <label className="block text-[10px] uppercase font-bold text-[#64748B] mb-1">Assessment / Quiz</label>
            <select
              value={selectedQuizId}
              onChange={(e) => setSelectedQuizId(e.target.value)}
              className="w-full bg-[#0B111D] border border-[#1F304E] rounded-xl px-3 py-2 text-white font-medium focus:border-[#38BDF8] outline-none"
            >
              <option value="">All My Authored Assessments</option>
              {(overviewData?.filterOptions?.quizzes || []).map((q) => (
                <option key={q.id} value={q.id}>
                  {q.title} ({q.category})
                </option>
              ))}
            </select>
          </div>

          {/* Section Filter */}
          <div>
            <label className="block text-[10px] uppercase font-bold text-[#64748B] mb-1">Class / Section</label>
            <select
              value={selectedSectionId}
              onChange={(e) => setSelectedSectionId(e.target.value)}
              className="w-full bg-[#0B111D] border border-[#1F304E] rounded-xl px-3 py-2 text-white font-medium focus:border-[#38BDF8] outline-none"
            >
              <option value="">All Assigned Sections</option>
              {(overviewData?.filterOptions?.sections || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Date Range Start */}
          <div>
            <label className="block text-[10px] uppercase font-bold text-[#64748B] mb-1">From Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full bg-[#0B111D] border border-[#1F304E] rounded-xl px-3 py-1.5 text-white font-mono text-xs focus:border-[#38BDF8] outline-none"
            />
          </div>

          {/* Date Range End */}
          <div>
            <label className="block text-[10px] uppercase font-bold text-[#64748B] mb-1">To Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full bg-[#0B111D] border border-[#1F304E] rounded-xl px-3 py-1.5 text-white font-mono text-xs focus:border-[#38BDF8] outline-none"
            />
          </div>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex items-center gap-2 border-b border-[#1B2A44] pb-2 overflow-x-auto">
        {!isEvaluatorUser && (
          <button
            onClick={() => setActiveTab('overview')}
            className={`pb-2 px-3 text-xs font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'overview'
                ? 'border-[#38BDF8] text-[#38BDF8]'
                : 'border-transparent text-[#94A3B8] hover:text-white'
            }`}
          >
            <BarChart3 size={15} />
            Overview &amp; KPIs
          </button>
        )}

        <button
          onClick={() => setActiveTab('questions')}
          className={`pb-2 px-3 text-xs font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
            activeTab === 'questions'
              ? 'border-[#10B981] text-[#34D399]'
              : 'border-transparent text-[#94A3B8] hover:text-white'
          }`}
        >
          <HelpCircle size={15} />
          Question-Level Analysis &amp; Distractors
        </button>

        {!isEvaluatorUser && (
          <button
            onClick={() => setActiveTab('focus')}
            className={`pb-2 px-3 text-xs font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'focus'
                ? 'border-[#F43F5E] text-[#FB7185]'
                : 'border-transparent text-[#94A3B8] hover:text-white'
            }`}
          >
            <Target size={15} />
            Questions to Focus (&lt;50%)
          </button>
        )}

        {!isEvaluatorUser && (
          <button
            onClick={() => setActiveTab('students')}
            className={`pb-2 px-3 text-xs font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'students'
                ? 'border-[#A78BFA] text-[#C4B5FD]'
                : 'border-transparent text-[#94A3B8] hover:text-white'
            }`}
          >
            <Users size={15} />
            Student Performance Roster
          </button>
        )}

        {!isEvaluatorUser && (
          <button
            onClick={() => setActiveTab('sections')}
            className={`pb-2 px-3 text-xs font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'sections'
                ? 'border-[#F59E0B] text-[#FBBF24]'
                : 'border-transparent text-[#94A3B8] hover:text-white'
            }`}
          >
            <Layers size={15} />
            Section &amp; Assignment Comparisons
          </button>
        )}

        <button
          onClick={() => setActiveTab('matrix')}
          className={`pb-2 px-3 text-xs font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
            activeTab === 'matrix'
              ? 'border-[#38BDF8] text-[#38BDF8]'
              : 'border-transparent text-[#94A3B8] hover:text-white'
          }`}
        >
          <Target size={15} />
          Student × Question Matrix
        </button>

        <button
          onClick={() => setActiveTab('grading')}
          className={`pb-2 px-3 text-xs font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
            activeTab === 'grading'
              ? 'border-[#10B981] text-[#34D399]'
              : 'border-transparent text-[#94A3B8] hover:text-white'
          }`}
        >
          <CheckCircle2 size={15} />
          {isEvaluatorUser ? 'Final Checking Queue' : 'Descriptive Grading Queue'}
        </button>

        <button
          onClick={() => setActiveTab('signals')}
          className={`pb-2 px-3 text-xs font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
            activeTab === 'signals'
              ? 'border-[#F43F5E] text-[#F43F5E]'
              : 'border-transparent text-[#94A3B8] hover:text-white'
          }`}
        >
          <ShieldAlert size={15} />
          {isEvaluatorUser ? 'Rechecking & Answer Challenges' : 'Reports & Clarification Signals'}
        </button>
      </div>

      {activeTab === 'signals' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white">Reported Questions, Clarifications &amp; Topic Demand</h2>
              <p className="text-xs text-[#94A3B8]">
                Distinguishes explicit student error reports and conceptual clarification requests from wrong answers and skips.
              </p>
            </div>
            {isHodUser && (
              <button
                type="button"
                onClick={() => setSignalsDeptScope(v => !v)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                  signalsDeptScope ? 'bg-[#10B981]/20 text-[#34D399] border-[#10B981]/40' : 'bg-[#0B111D] text-[#94A3B8] border-[#1E2D4A]'
                }`}
              >
                {signalsDeptScope ? 'Showing: HOD Department Scope' : 'Showing: My Assessments'}
              </button>
            )}
          </div>

          {loadingSignals ? (
            <div className="dashboard-card p-8 text-center text-xs text-[#94A3B8]">Loading request signals...</div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="dashboard-card p-5 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#F43F5E]">Reported Questions</h3>
                {(requestSignals.reportedQuestionGroups || []).length === 0 ? (
                  <p className="text-xs text-[#64748B]">No questions reported by students.</p>
                ) : (
                  requestSignals.reportedQuestionGroups.map((rg, idx) => (
                    <div key={rg.groupId || idx} className="p-3 rounded-xl bg-[#0B111D] border border-[#1E2D4A] flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold text-[#F43F5E] uppercase">{rg.issue_category}</span>
                        <p className="text-xs font-semibold text-white truncate">{rg.question_text || 'Question'}</p>
                        <p className="text-[10px] text-[#94A3B8]">{rg.quiz_title} &bull; Status: {rg.resolutionStatus}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded-lg bg-[#F43F5E]/15 text-[#F43F5E] font-mono text-xs font-bold shrink-0">
                        {rg.reportCount}x
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div className="dashboard-card p-5 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#FBBF24]">Topics Receiving Explanation Requests</h3>
                {(requestSignals.topicGroups || []).length === 0 ? (
                  <p className="text-xs text-[#64748B]">No topic explanation requests yet.</p>
                ) : (
                  requestSignals.topicGroups.map(tg => (
                    <div key={tg.key} className="p-3 rounded-xl bg-[#0B111D] border border-[#1E2D4A] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white">{tg.topic}</p>
                        <p className="text-[10px] text-[#38BDF8]">{tg.subject}</p>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-lg bg-[#F59E0B]/15 text-[#FBBF24] font-mono text-xs font-bold shrink-0">
                        {tg.requestCount} student{tg.requestCount > 1 ? 's' : ''}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-xl bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-[#FB7185] text-xs flex items-center gap-2">
          <AlertTriangle size={16} className="shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-TAB 1: OVERVIEW DASHBOARD */}
      {/* ============================================================ */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          
          {/* Top Key Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="dashboard-card p-4 space-y-1 border border-[#1B2A44]">
              <p className="text-[10px] uppercase font-bold text-[#64748B]">Total Attempts</p>
              <p className="text-2xl font-black text-white">{overviewData?.totalAttempts ?? 0}</p>
              <span className="text-[10px] text-[#38BDF8] font-medium">{overviewData?.uniqueStudents ?? 0} Unique Students</span>
            </div>

            <div className="dashboard-card p-4 space-y-1 border border-[#1B2A44]">
              <p className="text-[10px] uppercase font-bold text-[#64748B]">Average Score</p>
              <p className="text-2xl font-black text-[#34D399]">
                {overviewData?.averageScore ?? 0}<span className="text-xs font-normal">%</span>
              </p>
              <span className="text-[10px] text-[#94A3B8]">Median: {overviewData?.medianScore ?? 0}%</span>
            </div>

            <div className="dashboard-card p-4 space-y-1 border border-[#1B2A44]">
              <p className="text-[10px] uppercase font-bold text-[#64748B]">Pass Rate</p>
              <p className="text-2xl font-black text-[#38BDF8]">
                {overviewData?.passRate ?? 0}<span className="text-xs font-normal">%</span>
              </p>
              <span className="text-[10px] text-[#94A3B8]">Completion: {overviewData?.completionRate ?? 100}%</span>
            </div>

            <div className="dashboard-card p-4 space-y-1 border border-[#1B2A44]">
              <p className="text-[10px] uppercase font-bold text-[#64748B]">Overall Accuracy</p>
              <p className="text-2xl font-black text-[#A78BFA]">
                {overviewData?.overallAccuracy ?? 0}<span className="text-xs font-normal">%</span>
              </p>
              <span className="text-[10px] text-[#94A3B8]">{overviewData?.totalQuestionsAnswered ?? 0} Ans Total</span>
            </div>

            <div className="dashboard-card p-4 space-y-1 border border-[#1B2A44]">
              <p className="text-[10px] uppercase font-bold text-[#64748B]">Score Range</p>
              <p className="text-xl font-black text-white font-mono">
                {overviewData?.lowestScore ?? 0}% – {overviewData?.highestScore ?? 0}%
              </p>
              <span className="text-[10px] text-[#64748B]">
                Spread: {Math.round(((overviewData?.highestScore ?? 0) - (overviewData?.lowestScore ?? 0)) * 10) / 10}%
              </span>
            </div>

            <div className="dashboard-card p-4 space-y-1 border border-[#1B2A44]">
              <p className="text-[10px] uppercase font-bold text-[#64748B]">Average Time</p>
              <p className="text-2xl font-black text-[#FBBF24]">
                {Math.round((overviewData?.averageTimeSec || 0) / 60)}<span className="text-xs font-normal">m</span>
              </p>
              <span className="text-[10px] text-[#94A3B8]">{overviewData?.averageTimeSec ?? 0} Seconds</span>
            </div>
          </div>

          {/* Secondary Row: Score Distribution & Students Needing Practice */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Score Distribution Breakdown */}
            <div className="dashboard-card p-5 space-y-4 border border-[#1B2A44]">
              <div className="flex items-center justify-between pb-2 border-b border-[#1B2A44]">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <BarChart3 size={15} className="text-[#38BDF8]" />
                  Score Distribution (Completed Attempts)
                </h3>
                <span className="text-[10px] font-mono text-[#64748B]">
                  N = {overviewData?.totalAttempts || 0}
                </span>
              </div>

              <div className="space-y-3">
                {[
                  { range: '81-100%', label: 'Mastery / Distinction', color: 'bg-[#10B981]', count: overviewData?.scoreDistribution?.['81-100%'] || 0 },
                  { range: '61-80%', label: 'Proficient / Passing', color: 'bg-[#38BDF8]', count: overviewData?.scoreDistribution?.['61-80%'] || 0 },
                  { range: '41-60%', label: 'Needs Practice / Marginal', color: 'bg-[#F59E0B]', count: overviewData?.scoreDistribution?.['41-60%'] || 0 },
                  { range: '0-40%', label: 'Critical Intervention Needed', color: 'bg-[#F43F5E]', count: overviewData?.scoreDistribution?.['0-40%'] || 0 }
                ].map((bucket) => {
                  const total = overviewData?.totalAttempts || 1;
                  const pct = Math.round((bucket.count / total) * 100);

                  return (
                    <div key={bucket.range} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between font-mono">
                        <span className="text-white font-bold">{bucket.range} ({bucket.label})</span>
                        <span className="text-[#94A3B8]">{bucket.count} attempts ({pct}%)</span>
                      </div>
                      <div className="w-full h-3 bg-[#0B111D] rounded-full overflow-hidden border border-[#1F304E]">
                        <div
                          className={`h-full ${bucket.color} transition-all duration-500 rounded-full`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Students Needing Additional Practice Alert */}
            <div className="dashboard-card p-5 space-y-4 border border-[#1B2A44]">
              <div className="flex items-center justify-between pb-2 border-b border-[#1B2A44]">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <ShieldAlert size={15} className="text-[#F43F5E]" />
                  Learners Requiring Additional Practice
                </h3>
                <span className="text-[10px] font-bold text-[#F43F5E] bg-[#F43F5E]/15 px-2 py-0.5 rounded-full border border-[#F43F5E]/30">
                  {overviewData?.studentsNeedingPractice?.length || 0} Flagged
                </span>
              </div>

              {(!overviewData?.studentsNeedingPractice || overviewData.studentsNeedingPractice.length === 0) ? (
                <div className="py-8 text-center text-xs text-[#64748B] space-y-2">
                  <CheckCircle2 size={28} className="text-[#10B981] mx-auto opacity-70" />
                  <p>All students are performing at or above the expected passing thresholds!</p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                  {overviewData.studentsNeedingPractice.map((st) => (
                    <button
                      type="button"
                      key={st.studentId}
                      onClick={() => {
                        setActiveTab('students');
                        if (typeof handleSelectStudent === 'function') {
                          handleSelectStudent(st.studentId);
                        } else if (typeof fetchStudentDetail === 'function') {
                          fetchStudentDetail(st.studentId);
                        }
                      }}
                      className="w-full text-left p-3 rounded-xl bg-[#121D32] border border-[#1F304E] hover:border-[#34D399]/60 hover:bg-[#16233B] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div>
                        <p className="text-xs font-bold text-white hover:text-[#34D399]">{st.name} →</p>
                        <p className="text-[10px] text-[#64748B]">{st.email}</p>
                      </div>

                      <div className="text-right">
                        <span className="px-2 py-0.5 rounded bg-[#F43F5E]/20 text-[#FB7185] border border-[#F43F5E]/40 text-xs font-mono font-bold">
                          Avg: {st.avgScore}%
                        </span>
                        <p className="text-[10px] text-[#94A3B8] mt-0.5">
                          {st.attempts} attempt(s) &bull; {st.passRate}% pass
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

          </div>

        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-TAB 2: QUESTION-LEVEL ANALYSIS & DISTRACTORS (CORE MVP) */}
      {/* ============================================================ */}
      {activeTab === 'questions' && (
        <div className="space-y-4">
          
          {/* Question Controls & Sort Filter */}
          <div className="dashboard-card p-3.5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs border border-[#1B2A44]">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <span className="font-bold text-white flex items-center gap-1.5 shrink-0">
                <ArrowUpDown size={14} className="text-[#38BDF8]" />
                Sort Questions By:
              </span>
              <select
                value={qSortBy}
                onChange={(e) => setQSortBy(e.target.value)}
                className="bg-[#0B111D] border border-[#1F304E] rounded-lg px-2.5 py-1.5 text-white font-medium outline-none text-xs"
              >
                <option value="lowest_accuracy">Lowest Accuracy (Hardest First)</option>
                <option value="highest_accuracy">Highest Accuracy (Easiest First)</option>
                <option value="most_incorrect">Most Incorrect Responses</option>
                <option value="most_skipped">Most Skipped / Unanswered</option>
              </select>
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <select
                value={qDifficulty}
                onChange={(e) => setQDifficulty(e.target.value)}
                className="bg-[#0B111D] border border-[#1F304E] rounded-lg px-2.5 py-1.5 text-white font-medium outline-none text-xs"
              >
                <option value="">All Realized Difficulties</option>
                <option value="Hard">Hard (&lt; 40% accuracy)</option>
                <option value="Medium">Medium (40-74% accuracy)</option>
                <option value="Easy">Easy (&ge; 75% accuracy)</option>
              </select>

              <select
                value={qType}
                onChange={(e) => setQType(e.target.value)}
                className="bg-[#0B111D] border border-[#1F304E] rounded-lg px-2.5 py-1.5 text-white font-medium outline-none text-xs"
              >
                <option value="">All Types</option>
                <option value="MCQ_SINGLE">Single Choice MCQ</option>
                <option value="MCQ_MULTI">Multiple Choice MCQ</option>
                <option value="TRUE_FALSE">True / False</option>
                <option value="FILL_BLANK">Fill in Blanks</option>
                <option value="NUMERICAL">Numerical Answer</option>
              </select>
            </div>
          </div>

          {loadingQuestions ? (
            <div className="py-16 text-center text-xs text-[#94A3B8] font-mono">
              <RefreshCw size={24} className="animate-spin text-[#38BDF8] mx-auto mb-2" />
              Computing question performance &amp; option distribution across attempts...
            </div>
          ) : questionsData.length === 0 ? (
            <div className="dashboard-card p-12 text-center text-xs text-[#64748B] space-y-2">
              <HelpCircle size={32} className="mx-auto text-[#64748B] opacity-50" />
              <p className="font-bold text-white">No Question Analytics Found</p>
              <p>No student attempts have been submitted for the selected filter scope yet.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {questionsData.map((q, idx) => {
                const isExpanded = expandedQuestionId === q.id;
                const difficultyColor = 
                  q.realizedDifficulty === 'Easy' 
                    ? 'bg-[#10B981]/20 text-[#34D399] border-[#10B981]/40' 
                    : q.realizedDifficulty === 'Hard'
                    ? 'bg-[#F43F5E]/20 text-[#FB7185] border-[#F43F5E]/40'
                    : 'bg-[#F59E0B]/20 text-[#FBBF24] border-[#F59E0B]/40';

                return (
                  <div
                    key={q.id}
                    className="dashboard-card p-5 space-y-4 border border-[#1B2A44] hover:border-[#2C3F63] transition-all"
                  >
                    {/* Header Row */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#1B2A44]">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono font-bold text-[#64748B]">#{idx + 1}</span>
                        <span className={`px-2 py-0.5 rounded text-[11px] font-bold border ${difficultyColor}`}>
                          {q.realizedDifficulty} ({q.accuracy}%)
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#132238] border border-[#1F304E] text-[10px] font-bold text-[#38BDF8]">
                          {q.questionType?.replace('_', ' ')}
                        </span>
                        <span className="text-[11px] text-[#94A3B8] font-medium truncate max-w-xs">
                          {q.quizTitle}
                        </span>
                      </div>

                      {/* Stat Counters Pill */}
                      <div className="flex items-center gap-3 text-xs font-mono">
                        <span className="text-[#34D399] font-bold" title="Correct Responses">
                          ✓ {q.correctCount}
                        </span>
                        <span className="text-[#FB7185] font-bold" title="Incorrect Responses">
                          ✗ {q.incorrectCount}
                        </span>
                        <span className="text-[#94A3B8]" title="Skipped / Unanswered">
                          ⊘ {q.skippedCount} Skipped
                        </span>
                        <span className="text-[#64748B]" title="Total attempts on this question">
                          ({q.attemptedCount} attempted)
                        </span>
                      </div>
                    </div>

                    {/* Question Prompt */}
                    <div className="text-sm font-semibold text-white leading-relaxed">
                      {q.questionText}
                    </div>

                    {/* Accuracy Progress Bar */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-mono">
                        <span className="text-[#94A3B8]">Accuracy Rate</span>
                        <span className="font-bold text-white">{q.accuracy}% Correct</span>
                      </div>
                      <div className="w-full h-2 bg-[#0B111D] rounded-full overflow-hidden border border-[#1F304E]">
                        <div
                          className={`h-full ${q.accuracy >= 75 ? 'bg-[#10B981]' : q.accuracy >= 40 ? 'bg-[#F59E0B]' : 'bg-[#F43F5E]'} rounded-full transition-all`}
                          style={{ width: `${q.accuracy}%` }}
                        />
                      </div>
                    </div>

                    {/* Most Common Distractor Callout (Core Feature) */}
                    {q.mostCommonDistractor && (
                      <div className="p-3 rounded-xl bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-[#FB7185]">
                          <Flame size={16} className="shrink-0" />
                          <span>
                            <strong>Most Common Distractor:</strong> Option {q.mostCommonDistractor.option_key} &mdash; &ldquo;{q.mostCommonDistractor.option_text}&rdquo;
                          </span>
                        </div>
                        <span className="text-xs font-mono font-bold text-[#FB7185] shrink-0">
                          {q.mostCommonDistractor.count} students ({q.mostCommonDistractor.percentage}%)
                        </span>
                      </div>
                    )}

                    {/* Option Choices Distribution Breakdown */}
                    {Array.isArray(q.optionDistribution) && q.optionDistribution.length > 0 && (
                      <div className="space-y-2 pt-2">
                        <p className="text-[10px] uppercase font-bold text-[#64748B] tracking-wider">
                          Option Choice Selection Distribution (Click an option to see who chose it):
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          {q.optionDistribution.map((opt) => {
                            const optKey = `${q.id}:${opt.id}`;
                            const isOptOpen = expandedOptionKey === optKey;
                            const optStudents = Array.isArray(opt.students) ? opt.students : [];
                            return (
                              <div key={opt.id} className="space-y-1.5">
                                <button
                                  type="button"
                                  onClick={() => setExpandedOptionKey(isOptOpen ? null : optKey)}
                                  className={`w-full p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-all text-left cursor-pointer hover:border-[#38BDF8] ${
                                    opt.is_correct
                                      ? 'bg-[#10B981]/15 border-[#10B981]/50 text-white'
                                      : 'bg-[#121D32] border-[#1F304E] text-[#94A3B8]'
                                  } ${isOptOpen ? 'ring-2 ring-[#38BDF8]/40' : ''}`}
                                >
                                  <div className="flex items-center gap-2 overflow-hidden">
                                    <span className={`w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold shrink-0 ${
                                      opt.is_correct ? 'bg-[#10B981] text-[#042F2E]' : 'bg-[#1F304E] text-[#CBD5E1]'
                                    }`}>
                                      {opt.option_key}
                                    </span>
                                    <span className={`truncate text-xs ${opt.is_correct ? 'font-bold text-[#34D399]' : ''}`}>
                                      {opt.option_text}
                                    </span>
                                  </div>

                                  <div className="text-right shrink-0 font-mono text-[11px] flex items-center gap-1.5">
                                    <span className={opt.is_correct ? 'text-[#34D399] font-bold' : 'text-white'}>
                                      {opt.count}
                                    </span>
                                    <span className="text-[#64748B] text-[10px]">({opt.percentage}%)</span>
                                    {isOptOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                  </div>
                                </button>

                                {isOptOpen && (
                                  <div className="p-2.5 rounded-xl bg-[#0B111D] border border-[#1F304E] text-[11px] space-y-1.5 animate-fadeIn">
                                    <div className="text-[10px] font-bold uppercase text-[#94A3B8]">
                                      Students who selected Option {opt.option_key} ({optStudents.length}):
                                    </div>
                                    {optStudents.length === 0 ? (
                                      <p className="text-[#64748B]">No students selected this option.</p>
                                    ) : (
                                      <div className="flex flex-wrap gap-1.5">
                                        {optStudents.map((stu, idx) => (
                                          <span
                                            key={`${stu.studentId}-${idx}`}
                                            className="px-2 py-0.5 rounded-lg bg-[#121D32] border border-[#1F304E] text-white inline-flex items-center gap-1.5"
                                          >
                                            <span>{stu.studentName}</span>
                                            {stu.isGuest && (
                                              <span className="text-[9px] font-extrabold uppercase bg-[#38BDF8]/20 text-[#38BDF8] px-1 rounded">
                                                GUEST
                                              </span>
                                            )}
                                            <span className="text-[9px] text-[#64748B]">
                                              ({stu.source === 'LIVE' ? 'Live' : 'Exam'})
                                            </span>
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Expandable Teacher Key & Explanation */}
                    <div className="pt-2 border-t border-[#1B2A44] flex items-center justify-between">
                      <button
                        onClick={() => setExpandedQuestionId(isExpanded ? null : q.id)}
                        className="text-xs text-[#38BDF8] hover:underline flex items-center gap-1 font-semibold"
                      >
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        {isExpanded ? 'Hide Answer & Explanation' : 'View Correct Answer & Explanation'}
                      </button>

                      <span className="text-[10px] text-[#64748B] font-mono">
                        Points: {q.marks}
                      </span>
                    </div>

                    {isExpanded && (
                      <div className="p-3.5 rounded-xl bg-[#0B111D] border border-[#1F304E] space-y-2 text-xs animate-fadeIn">
                        <div>
                          <span className="text-[10px] font-bold uppercase text-[#10B981] tracking-wider block">
                            Authoritative Correct Answer:
                          </span>
                          <p className="text-white font-medium mt-0.5">{q.correctAnswerText || 'See options marked correct'}</p>
                        </div>

                        {q.explanation && (
                          <div className="pt-2 border-t border-[#1F304E]">
                            <span className="text-[10px] font-bold uppercase text-[#38BDF8] tracking-wider block">
                              Pedagogical Explanation:
                            </span>
                            <p className="text-[#CBD5E1] mt-0.5">{q.explanation}</p>
                          </div>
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

      {/* SUB-TAB 2B: QUESTIONS TO FOCUS (<50% ACCURACY) */}
      {activeTab === 'focus' && (() => {
        const focusQuestions = questionsData
          .filter(q => (q.attemptedCount || 0) > 0 && (q.accuracy || 0) < 50)
          .sort((a, b) => (a.accuracy || 0) - (b.accuracy || 0));
        return (
          <div className="space-y-4">
            <div className="dashboard-card p-5 border border-[#F43F5E]/30 bg-[#170E14]/60 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-[#FB7185] flex items-center gap-2">
                  <Target size={16} /> Questions &amp; Topics Requiring Re-Teaching (&lt;50% Accuracy)
                </h3>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  Automatically highlights low-accuracy questions so you can revisit and teach these concepts in class.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-[#F43F5E]/20 border border-[#F43F5E]/40 text-xs font-bold text-[#FB7185]">
                {focusQuestions.length} Focus Question(s)
              </span>
            </div>

            {loadingQuestions ? (
              <div className="py-12 text-center text-xs text-[#94A3B8]">Analyzing low-accuracy questions...</div>
            ) : focusQuestions.length === 0 ? (
              <div className="dashboard-card p-10 text-center text-xs text-[#34D399]">
                No attempted questions currently below 50% accuracy! Great class mastery.
              </div>
            ) : (
              <div className="space-y-3">
                {focusQuestions.map(q => (
                  <div key={q.id} className="dashboard-card p-5 border-l-4 border-l-[#F43F5E] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="px-2 py-0.5 rounded bg-[#F43F5E]/20 text-[#FB7185] font-mono font-bold">
                          {q.accuracy}% Accuracy
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#121D32] text-[#38BDF8] font-semibold">
                          Topic: {q.topic || q.quizCategory || 'General'}
                        </span>
                        <span className="text-[#94A3B8]">{q.quizTitle}</span>
                      </div>
                      {onNavigateToQuizStudio && (
                        <button
                          type="button"
                          onClick={() => onNavigateToQuizStudio(q.quizId)}
                          className="text-xs text-[#38BDF8] hover:underline font-semibold"
                        >
                          Open Quiz &rarr;
                        </button>
                      )}
                    </div>
                    <p className="text-sm font-bold text-white">{q.questionText}</p>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-[#94A3B8]">
                      <span>Correct: <strong className="text-[#34D399]">{q.correctCount}</strong></span>
                      <span>Incorrect: <strong className="text-[#FB7185]">{q.incorrectCount}</strong></span>
                      <span>Answer Key: <strong className="text-white">{q.correctAnswerText}</strong></span>
                    </div>
                    {q.mostCommonDistractor && (
                      <div className="p-2.5 rounded-xl bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs text-[#FB7185]">
                        <strong>Common Misconception:</strong> {q.mostCommonDistractor.count} student(s) ({q.mostCommonDistractor.percentage}%) chose Option {q.mostCommonDistractor.option_key} (&ldquo;{q.mostCommonDistractor.option_text}&rdquo;). Recommend re-teaching <strong>{q.topic || q.quizCategory || 'this topic'}</strong>.
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* ============================================================ */}
      {/* SUB-TAB 3: STUDENT ROSTER INSIGHTS */}
      {/* ============================================================ */}
      {activeTab === 'students' && (
        <div className="space-y-4">
          
          {/* Search bar */}
          <div className="dashboard-card p-3 flex items-center gap-3 border border-[#1B2A44]">
            <Search size={16} className="text-[#64748B]" />
            <input
              type="text"
              placeholder="Search student by name, email, or roll number..."
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              className="bg-transparent border-none text-white text-xs w-full focus:outline-none"
            />
          </div>

          {loadingStudents ? (
            <div className="py-16 text-center text-xs text-[#94A3B8] font-mono">
              <RefreshCw size={24} className="animate-spin text-[#A78BFA] mx-auto mb-2" />
              Loading student mastery records...
            </div>
          ) : studentsData.length === 0 ? (
            <div className="dashboard-card p-12 text-center text-xs text-[#64748B]">
              No student attempt records matching the search criteria.
            </div>
          ) : (
            <div className="dashboard-card overflow-hidden border border-[#1B2A44]">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#0B111D] border-b border-[#1B2A44] text-[10px] uppercase font-bold text-[#64748B]">
                      <th className="py-3 px-4">Student</th>
                      <th className="py-3 px-4">Section / Class</th>
                      <th className="py-3 px-4 text-center">Attempts</th>
                      <th className="py-3 px-4 text-center">Avg Score</th>
                      <th className="py-3 px-4 text-center">Accuracy</th>
                      <th className="py-3 px-4 text-center">Pass Rate</th>
                      <th className="py-3 px-4 text-center">Unresolved Mistakes</th>
                      <th className="py-3 px-4 text-right">Last Attempt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1B2A44] font-medium">
                    {studentsData.map((st) => (
                      <tr
                        key={st.id}
                        onClick={() => handleSelectStudent(st)}
                        className={`hover:bg-[#121D32] transition-colors cursor-pointer ${selectedStudent?.id === st.id ? 'bg-[#121D32] ring-1 ring-inset ring-[#38BDF8]/40' : ''}`}
                      >
                        <td className="py-3 px-4">
                          <p className="font-bold text-white flex items-center gap-2">
                            <span>{st.name}</span>
                            {st.isGuest && (
                              <span className="text-[10px] font-extrabold uppercase bg-[#38BDF8]/20 text-[#38BDF8] px-1.5 py-0.5 rounded border border-[#38BDF8]/30">
                                GUEST
                              </span>
                            )}
                          </p>
                          <p className="text-[10px] text-[#64748B]">{st.email}</p>
                        </td>

                        <td className="py-3 px-4">
                          <p className="text-[#CBD5E1]">{st.sectionName}</p>
                          <p className="text-[10px] text-[#64748B]">Roll: {st.rollNumber}</p>
                        </td>

                        <td className="py-3 px-4 text-center font-mono text-white">
                          {st.completedAttempts} / {st.totalAttempts}
                        </td>

                        <td className="py-3 px-4 text-center font-mono">
                          <span className={`px-2 py-0.5 rounded font-bold text-xs ${
                            st.averageScore >= 75 ? 'text-[#34D399] bg-[#10B981]/15' :
                            st.averageScore >= 50 ? 'text-[#FBBF24] bg-[#F59E0B]/15' :
                            'text-[#FB7185] bg-[#F43F5E]/15'
                          }`}>
                            {st.averageScore}%
                          </span>
                        </td>

                        <td className="py-3 px-4 text-center font-mono text-[#A78BFA]">
                          {st.accuracy}%
                        </td>

                        <td className="py-3 px-4 text-center font-mono text-white">
                          {st.passRate}%
                        </td>

                        <td className="py-3 px-4 text-center">
                          {st.unresolvedMistakes > 0 ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F43F5E]/15 text-[#FB7185] border border-[#F43F5E]/30">
                              {st.unresolvedMistakes} active
                            </span>
                          ) : (
                            <span className="text-[#64748B] text-[10px]">None</span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right font-mono text-[11px] text-[#94A3B8]">
                          {st.lastAttemptDate ? new Date(st.lastAttemptDate).toLocaleDateString() : 'Never'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Student Quiz & Answer Sheet Drilldown */}
          {selectedStudent && (
            <div className="dashboard-card p-5 space-y-4 border border-[#38BDF8]/40 bg-[#0B111D] animate-fadeIn">
              <div className="flex items-center justify-between gap-3 border-b border-[#1B2A44] pb-3">
                <div>
                  <h4 className="text-sm font-black text-white flex items-center gap-2">
                    <span>{selectedStudent.name}</span>
                    {selectedStudent.isGuest && (
                      <span className="text-[10px] font-extrabold uppercase bg-[#38BDF8]/20 text-[#38BDF8] px-1.5 py-0.5 rounded">GUEST</span>
                    )}
                    <span className="text-xs font-normal text-[#94A3B8]">&mdash; Quiz History &amp; Marked Answers</span>
                  </h4>
                  <p className="text-[11px] text-[#64748B]">Click any quiz below to inspect the exact answers marked for each question.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedStudent(null)}
                  className="text-xs text-[#94A3B8] hover:text-white px-2.5 py-1 rounded-lg bg-[#121D32] border border-[#1F304E]"
                >
                  Close
                </button>
              </div>

              {loadingStudentAttempts ? (
                <p className="text-xs text-[#94A3B8]">Loading quiz attempts &amp; marked answers...</p>
              ) : studentAttempts.length === 0 ? (
                <p className="text-xs text-[#64748B]">No quiz attempts found for this student.</p>
              ) : (
                <div className="space-y-3">
                  {studentAttempts.map((att) => {
                    const isAttOpen = expandedAttemptId === att.attemptId;
                    return (
                      <div key={att.attemptId} className="rounded-xl border border-[#1F304E] bg-[#101A2E] overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setExpandedAttemptId(isAttOpen ? null : att.attemptId)}
                          className="w-full p-3.5 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-[#14223B] transition-colors"
                        >
                          <div className="space-y-0.5">
                            <div className="text-xs font-bold text-white flex items-center gap-2">
                              <span>{att.quizTitle}</span>
                              <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${att.source === 'LIVE' ? 'bg-[#10B981]/20 text-[#34D399]' : 'bg-[#38BDF8]/20 text-[#38BDF8]'}`}>
                                {att.source === 'LIVE' ? `LIVE${att.joinCode ? ` #${att.joinCode}` : ''}` : 'SELF-PACED'}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#94A3B8]">
                              {att.submittedAt ? new Date(att.submittedAt).toLocaleString() : 'N/A'} &bull; {att.correctCount}/{att.totalQuestions} Correct
                            </div>
                          </div>
                          <div className="flex items-center gap-3 font-mono text-xs">
                            <span className="font-black text-[#34D399]">{att.scorePercentage}%</span>
                            {att.livePoints !== undefined && (
                              <span className="text-[11px] text-[#38BDF8]">({att.livePoints} pts)</span>
                            )}
                            {isAttOpen ? <ChevronUp size={14} className="text-[#94A3B8]" /> : <ChevronDown size={14} className="text-[#94A3B8]" />}
                          </div>
                        </button>

                        {isAttOpen && (
                          <div className="p-3.5 border-t border-[#1F304E] bg-[#0B111D] space-y-2">
                            {(att.answers || []).map((ans, qIdx) => (
                              <div key={ans.questionId} className="p-2.5 rounded-lg bg-[#121D32] border border-[#1F304E] text-xs space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <span className="font-semibold text-white">Q{qIdx + 1}. {ans.questionText}</span>
                                  <span className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold ${
                                    ans.isCorrect === true ? 'bg-[#10B981]/20 text-[#34D399]' :
                                    ans.isCorrect === false ? 'bg-[#F43F5E]/20 text-[#FB7185]' :
                                    'bg-[#1E293B] text-[#94A3B8]'
                                  }`}>
                                    {ans.isCorrect === true ? '✓ Correct' : ans.isCorrect === false ? '✗ Incorrect' : 'Skipped / No Log'}
                                  </span>
                                </div>
                                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                                  <span className="text-[#CBD5E1]">Marked: <strong className="text-white">{ans.userAnswer}</strong></span>
                                  <span className="text-[#94A3B8]">Correct: <strong className="text-[#34D399]">{ans.correctAnswer}</strong></span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        </div>
      )}

      {/* ============================================================ */}
      {/* SUB-TAB 4: SECTION COMPARISONS */}
      {/* ============================================================ */}
      {activeTab === 'sections' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#94A3B8]">Compare performance across sections, programmes, semesters, or departments:</span>
            <div className="flex items-center gap-1.5 text-xs">
              {[
                { key: 'section', label: 'Section' },
                { key: 'class', label: 'Programme / Class' },
                { key: 'semester', label: 'Semester' },
                { key: 'department', label: 'Department' }
              ].map(g => (
                <button
                  key={g.key}
                  onClick={() => {
                    setSectionGroupBy(g.key);
                    fetchSections(g.key);
                  }}
                  className={`px-3 py-1.5 rounded-lg border font-semibold transition-all ${
                    sectionGroupBy === g.key
                      ? 'bg-[#F59E0B]/20 border-[#F59E0B] text-[#FBBF24]'
                      : 'bg-[#0B111D] border-[#1B2A44] text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
          {loadingSections ? (
            <div className="py-16 text-center text-xs text-[#94A3B8] font-mono">
              <RefreshCw size={24} className="animate-spin text-[#FBBF24] mx-auto mb-2" />
              Aggregating section cohort statistics...
            </div>
          ) : sectionsData.length === 0 ? (
            <div className="dashboard-card p-12 text-center text-xs text-[#64748B]">
              No section allocations or assignments found for this account.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {sectionsData.map((sec) => (
                <div
                  key={sec.sectionId || sec.groupKey}
                  className="dashboard-card p-5 space-y-4 border border-[#1B2A44] hover:border-[#F59E0B]/50 transition-all"
                >
                  <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
                    <div>
                      <h4 className="text-sm font-bold text-white">{sec.groupLabel || sec.sectionName}</h4>
                      {sec.className && <p className="text-[10px] text-[#94A3B8]">{sec.className} &bull; {sec.departmentName}</p>}
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30">
                      {sec.enrolledStudents} Enrolled
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 font-mono text-xs">
                    <div className="p-2.5 rounded-lg bg-[#0B111D] border border-[#1F304E]">
                      <span className="text-[10px] text-[#64748B] block">Average Score</span>
                      <span className="text-base font-bold text-[#34D399]">{sec.averageScore}%</span>
                    </div>

                    <div className="p-2.5 rounded-lg bg-[#0B111D] border border-[#1F304E]">
                      <span className="text-[10px] text-[#64748B] block">Pass Rate</span>
                      <span className="text-base font-bold text-[#38BDF8]">{sec.passRate}%</span>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between text-[#94A3B8]">
                      <span>Assigned Tasks:</span>
                      <span className="text-white font-mono">{sec.totalAssigned}</span>
                    </div>
                    <div className="flex justify-between text-[#94A3B8]">
                      <span>Submissions:</span>
                      <span className="text-[#10B981] font-mono">{sec.submittedCount}</span>
                    </div>
                    {sec.lateCount > 0 && (
                      <div className="flex justify-between text-[#F59E0B]">
                        <span>Late Submissions:</span>
                        <span className="font-mono">{sec.lateCount}</span>
                      </div>
                    )}
                    {sec.overdueCount > 0 && (
                      <div className="flex justify-between text-[#F43F5E]">
                        <span>Overdue / Missing:</span>
                        <span className="font-mono">{sec.overdueCount}</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 5: STUDENT x QUESTION MATRIX */}
      {activeTab === 'matrix' && (
        <div className="dashboard-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">Student × Question Performance Matrix</h3>
              <p className="text-xs text-[#94A3B8]">Inspect per-question outcomes across all completed attempts.</p>
            </div>
            <select
              value={selectedQuizId || overviewData?.filterOptions?.quizzes?.[0]?.id || ''}
              onChange={(e) => {
                setSelectedQuizId(e.target.value);
                fetchMatrix(e.target.value);
              }}
              className="bg-[#0B111D] border border-[#1F304E] rounded-lg px-3 py-1.5 text-xs text-white"
            >
              {(overviewData?.filterOptions?.quizzes || []).map(q => (
                <option key={q.id} value={q.id}>{q.title}</option>
              ))}
            </select>
          </div>

          {loadingMatrix ? (
            <p className="text-xs text-[#94A3B8]">Loading matrix...</p>
          ) : matrixData.matrix.length === 0 ? (
            <p className="text-xs text-[#64748B]">No completed attempts found for this quiz.</p>
          ) : (
            <div className="overflow-x-auto">
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#94A3B8] mb-3 pb-2 border-b border-[#1B2A44]">
                <span className="text-[#34D399] font-semibold">✓ Correct</span>
                <span className="text-[#FB7185] font-semibold">✗ Incorrect</span>
                <span className="text-[#FBBF24] font-semibold">… Pending Manual Grading</span>
                <span className="text-[#64748B]">• Summary score only (no per-question log saved)</span>
                <span className="text-[#64748B]">— Skipped</span>
              </div>
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#1B2A44] text-[#94A3B8]">
                    <th className="py-2 pr-4">Student</th>
                    <th className="py-2 px-3">Score</th>
                    {matrixData.questions.map((q, idx) => (
                      <th key={q.id} className="py-2 px-2 text-center font-mono" title={q.question_text}>
                        Q{idx + 1}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1B2A44]">
                  {matrixData.matrix.map(row => (
                    <tr key={row.attemptId} className="hover:bg-[#0E1626]">
                      <td className="py-2 pr-4 font-medium text-white whitespace-nowrap">{row.studentName}</td>
                      <td className="py-2 px-3 font-mono text-[#38BDF8]">{row.scorePercentage}%</td>
                      {row.cells.map(cell => (
                        <td key={cell.questionId} className="py-2 px-2 text-center" title={`Answer: ${cell.userAnswer || 'Skipped'} (${cell.earnedScore}/${cell.maxMarks})`}>
                          <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                            cell.status === 'CORRECT' ? 'bg-[#10B981]/20 text-[#34D399]' :
                            cell.status === 'INCORRECT' ? 'bg-[#F43F5E]/20 text-[#FB7185]' :
                            cell.status === 'PENDING_REVIEW' ? 'bg-[#F59E0B]/20 text-[#FBBF24]' :
                            'bg-[#1E293B] text-[#64748B]'
                          }`}>
                            {cell.status === 'CORRECT' ? '✓' : cell.status === 'INCORRECT' ? '✗' : cell.status === 'PENDING_REVIEW' ? '…' : cell.status === 'NO_LOG' ? '•' : '—'}
                          </span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 6: DESCRIPTIVE GRADING QUEUE */}
      {activeTab === 'grading' && (
        <div className="dashboard-card p-6 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-white">Examiner Descriptive Evaluation Queue</h3>
            <p className="text-xs text-[#94A3B8]">Manually grade open-ended responses and award feedback.</p>
          </div>
          {loadingGrading ? (
            <p className="text-xs text-[#94A3B8]">Loading pending evaluations...</p>
          ) : pendingEvalList.length === 0 ? (
            <p className="text-xs text-[#34D399]">All descriptive responses have been evaluated.</p>
          ) : (
            <div className="space-y-4">
              {pendingEvalList.map(item => (
                <div key={item.answer_id} className="p-4 rounded-xl bg-[#0B111D] border border-[#1B2A44] space-y-3">
                  <div className="flex flex-wrap justify-between gap-2 text-xs">
                    <span className="font-bold text-white">{item.student_name} <span className="text-[#64748B] font-normal">({item.quiz_title})</span></span>
                    <span className="font-mono text-[#FBBF24]">Max Marks: {item.max_marks}</span>
                  </div>
                  <p className="text-xs text-[#CBD5E1] font-medium">{item.question_text}</p>
                  <div className="p-3 rounded-lg bg-[#111C30] text-xs text-white whitespace-pre-wrap">
                    {item.user_answer}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="number"
                      min="0"
                      max={item.max_marks}
                      step="0.5"
                      placeholder={`0 - ${item.max_marks}`}
                      value={evalDrafts[item.answer_id]?.score ?? ''}
                      onChange={(e) => setEvalDrafts(prev => ({
                        ...prev,
                        [item.answer_id]: { ...prev[item.answer_id], score: e.target.value }
                      }))}
                      className="w-28 bg-[#121D32] border border-[#1F304E] rounded px-2.5 py-1.5 text-xs text-white"
                    />
                    <input
                      type="text"
                      placeholder="Examiner feedback (optional)"
                      value={evalDrafts[item.answer_id]?.feedback ?? ''}
                      onChange={(e) => setEvalDrafts(prev => ({
                        ...prev,
                        [item.answer_id]: { ...prev[item.answer_id], feedback: e.target.value }
                      }))}
                      className="flex-1 min-w-[200px] bg-[#121D32] border border-[#1F304E] rounded px-2.5 py-1.5 text-xs text-white"
                    />
                    <button
                      onClick={() => handleEvaluateAnswer(item)}
                      className="btn-emerald-primary text-xs py-1.5 px-4 font-bold"
                    >
                      Save Grade
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

    </div>
  );
}
