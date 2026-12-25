import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  ClipboardCheck,
  Users,
  BarChart3,
  Layers,
  Clock,
  ShieldCheck,
  GraduationCap,
  Search,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  X,
  ChevronRight
} from 'lucide-react';

export default function HodDashboardView() {
  const { accessToken, user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [tab, setTab] = useState('overview'); // 'overview' | 'quizzes' | 'students' | 'teachers' | 'sections' | 'assessments' | 'privileges'

  // Search filters
  const [studentSearch, setStudentSearch] = useState('');
  const [quizSearch, setQuizSearch] = useState('');

  // Extra Privileges state
  const [privDefs, setPrivDefs] = useState([]);
  const [facultyList, setFacultyList] = useState([]);
  const [selectedFacultyId, setSelectedFacultyId] = useState('');
  const [savingPrivKey, setSavingPrivKey] = useState('');
  const [privToast, setPrivToast] = useState(null); // { type: 'ok'|'err', text: string }

  // Interactive Drilldown Modal state (Faculty -> Quizzes, Quiz -> Students, Student -> Attempts)
  const [drilldown, setDrilldown] = useState(null); // { type: 'faculty'|'quiz'|'student', loading: bool, data: obj|null, error: string }

  const openFacultyDrilldown = async (facultyId) => {
    setDrilldown({ type: 'faculty', loading: true, data: null, error: '' });
    try {
      const res = await fetch(`/api/v1/monitoring/hod-faculty/${facultyId}/quizzes`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const json = await res.json();
      if (json.success) setDrilldown({ type: 'faculty', loading: false, data: json.data, error: '' });
      else setDrilldown({ type: 'faculty', loading: false, data: null, error: json.error?.message || 'Failed to load faculty quizzes.' });
    } catch {
      setDrilldown({ type: 'faculty', loading: false, data: null, error: 'Network error.' });
    }
  };

  const openQuizDrilldown = async (quizId) => {
    setDrilldown({ type: 'quiz', loading: true, data: null, error: '' });
    try {
      const res = await fetch(`/api/v1/monitoring/hod-quiz/${quizId}/students`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const json = await res.json();
      if (json.success) setDrilldown({ type: 'quiz', loading: false, data: json.data, error: '' });
      else setDrilldown({ type: 'quiz', loading: false, data: null, error: json.error?.message || 'Failed to load quiz results.' });
    } catch {
      setDrilldown({ type: 'quiz', loading: false, data: null, error: 'Network error.' });
    }
  };

  const openStudentDrilldown = async (studentId) => {
    setDrilldown({ type: 'student', loading: true, data: null, error: '' });
    try {
      const res = await fetch(`/api/v1/monitoring/hod-student/${studentId}/attempts`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const json = await res.json();
      if (json.success) setDrilldown({ type: 'student', loading: false, data: json.data, error: '' });
      else setDrilldown({ type: 'student', loading: false, data: null, error: json.error?.message || 'Failed to load student attempts.' });
    } catch {
      setDrilldown({ type: 'student', loading: false, data: null, error: 'Network error.' });
    }
  };

  const showToast = (text, type = 'ok') => {
    setPrivToast({ text, type });
    setTimeout(() => setPrivToast(prev => (prev?.text === text ? null : prev)), 3500);
  };

  const loadOverview = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/v1/monitoring/hod-overview', {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const json = await res.json();
      if (json.success) {
        setData(json.data);
      } else {
        setErrorMsg(json.error?.message || 'Unable to load department metrics.');
      }
    } catch {
      setErrorMsg('Network error loading department metrics.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  const loadPrivileges = useCallback(async () => {
    if (!accessToken) return;
    try {
      const res = await fetch('/api/v1/monitoring/hod-privileges', {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const json = await res.json();
      if (json.success) {
        setPrivDefs(json.data.definitions || []);
        const list = json.data.faculty || [];
        setFacultyList(list);
        if (!selectedFacultyId && list.length > 0) {
          const selfRow = list.find(f => f.id === user?.id);
          setSelectedFacultyId(selfRow ? selfRow.id : list[0].id);
        }
      }
    } catch {}
  }, [accessToken, selectedFacultyId, user?.id]);

  useEffect(() => {
    loadOverview();
    loadPrivileges();
  }, [accessToken]);

  const selectedFaculty = facultyList.find(f => f.id === selectedFacultyId) || facultyList[0] || null;

  const handleTogglePrivilege = async (targetUser, key, nextEnabled) => {
    if (!targetUser) return;
    setSavingPrivKey(key);
    setPrivToast(null);
    try {
      const res = await fetch(`/api/v1/monitoring/hod-privileges/${targetUser.id}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ key, enabled: nextEnabled, isHod: true })
      });
      const json = await res.json();
      if (json.success) {
        setFacultyList(prev =>
          prev.map(f => (f.id === targetUser.id ? { ...f, isHod: json.data.isHod, privileges: json.data.privileges } : f))
        );
        showToast(`Saved: ${nextEnabled ? 'Enabled' : 'Disabled'} "${privDefs.find(d => d.key === key)?.label || key}"`);
        loadOverview();
      } else {
        showToast(json.error?.message || 'Failed to update privilege.', 'err');
      }
    } catch {
      showToast('Network error updating privilege.', 'err');
    } finally {
      setSavingPrivKey('');
    }
  };

  const filteredQuizzes = (data?.allQuizzes || []).filter(q => {
    const s = quizSearch.trim().toLowerCase();
    if (!s) return true;
    return `${q.title} ${q.subject} ${q.creator_name} ${q.status} ${q.delivery_mode}`.toLowerCase().includes(s);
  });

  const filteredStudents = (data?.studentInsights || []).filter(st => {
    const s = studentSearch.trim().toLowerCase();
    if (!s) return true;
    return `${st.name} ${st.email} ${st.roll_number || ''} ${st.section_name || ''} ${st.class_name || ''}`.toLowerCase().includes(s);
  });

  return (
    <div className="w-full max-w-[1440px] mx-auto space-y-6 pb-16">
      <div className="pb-5 border-b border-[#1E2D4A] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#F472B6]">HOD / Coordinator Oversight</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-0.5">
            Department Monitoring &amp; Institution-Wide Insights
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
            Welcome, {user?.name}. Inspect all authorized college quizzes, student insights across teachers, section comparisons, and manage HOD Extra Privileges.
          </p>
        </div>
      </div>

      {privToast && (
        <div
          role="status"
          className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
            privToast.type === 'err'
              ? 'bg-[#F43F5E]/15 border-[#F43F5E]/40 text-[#FB7185]'
              : 'bg-[#10B981]/15 border-[#10B981]/40 text-[#34D399]'
          }`}
        >
          {privToast.type === 'err' ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
          <span>{privToast.text}</span>
        </div>
      )}

      {/* Horizontal Sub-Navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'overview', label: 'Department Overview' },
          { id: 'quizzes', label: `All Quizzes (${data?.allQuizzes?.length || 0})` },
          { id: 'students', label: `Student Insights (${data?.studentInsights?.length || 0})` },
          { id: 'teachers', label: 'Teacher Overview' },
          { id: 'sections', label: 'Class & Section Insights' },
          { id: 'assessments', label: 'Assessment Oversight' },
          { id: 'privileges', label: 'Extra Privileges' }
        ].map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              tab === t.id
                ? 'bg-[#EC4899]/15 text-[#F472B6] border border-[#EC4899]/40'
                : 'bg-[#0E1626] text-[#94A3B8] border border-[#1F304E] hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-[#94A3B8] font-mono">Loading institutional oversight metrics...</div>
      ) : errorMsg ? (
        <div className="dashboard-card p-8 text-center text-xs text-[#FB7185] border border-[#F43F5E]/30">{errorMsg}</div>
      ) : !data ? (
        <div className="dashboard-card p-10 text-center text-xs text-[#94A3B8]">Unable to load department metrics.</div>
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="dashboard-card p-5 border border-[#1E2D4A]">
              <p className="text-[11px] text-[#94A3B8] font-bold uppercase">College Faculty</p>
              <p className="text-2xl font-black text-white font-mono mt-1">{data.teachers?.length || 0}</p>
            </div>
            <div className="dashboard-card p-5 border border-[#1E2D4A]">
              <p className="text-[11px] text-[#94A3B8] font-bold uppercase">All College Quizzes</p>
              <p className="text-2xl font-black text-[#38BDF8] font-mono mt-1">{data.allQuizzes?.length || 0}</p>
            </div>
            <div className="dashboard-card p-5 border border-[#1E2D4A]">
              <p className="text-[11px] text-[#94A3B8] font-bold uppercase">Institutional Students</p>
              <p className="text-2xl font-black text-[#34D399] font-mono mt-1">{data.studentInsights?.length || 0}</p>
            </div>
            <div className="dashboard-card p-5 border border-[#F59E0B]/30">
              <p className="text-[11px] text-[#FBBF24] font-bold uppercase">Pending Evaluations</p>
              <p className="text-2xl font-black text-[#FBBF24] font-mono mt-1">{data.pendingEvaluations || 0}</p>
            </div>
          </div>

          {/* EXTRA PRIVILEGES TAB */}
          {tab === 'privileges' && (
            <div className="dashboard-card p-6 border border-[#EC4899]/30 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#1E2D4A] pb-4">
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <ShieldCheck size={18} className="text-[#F472B6]" />
                    HOD Extra Privileges Configuration
                  </h2>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    Every toggle persists directly to the database and is enforced on the backend APIs immediately.
                  </p>
                </div>
                <select
                  value={selectedFacultyId}
                  onChange={(e) => setSelectedFacultyId(e.target.value)}
                  className="input-field text-xs py-2 sm:w-72"
                >
                  {facultyList.map(f => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.isHod ? 'HOD' : 'Faculty'}) — {f.email}
                    </option>
                  ))}
                </select>
              </div>

              {!selectedFaculty ? (
                <p className="text-xs text-[#94A3B8]">No faculty members found in this organization.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {privDefs.map((def) => {
                    const enabled = Boolean(selectedFaculty.privileges?.[def.key]);
                    const isSaving = savingPrivKey === def.key;
                    return (
                      <div
                        key={def.key}
                        className={`p-4 rounded-xl border flex items-start justify-between gap-4 transition-colors ${
                          enabled
                            ? 'bg-[#101E34] border-[#10B981]/40'
                            : 'bg-[#0B111D] border-[#1E2D4A]'
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-bold text-white">{def.label}</p>
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                              enabled ? 'bg-[#10B981]/20 text-[#34D399]' : 'bg-[#334155]/50 text-[#94A3B8]'
                            }`}>
                              {enabled ? 'Enabled' : 'Disabled'}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#94A3B8] leading-relaxed">{def.description}</p>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          aria-label={`Toggle ${def.label}`}
                          disabled={isSaving}
                          onClick={() => handleTogglePrivilege(selectedFaculty, def.key, !enabled)}
                          className={`relative shrink-0 w-11 h-6 rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                            enabled ? 'bg-[#10B981]' : 'bg-[#334155]'
                          }`}
                        >
                          <span
                            className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform mt-1 ${
                              enabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ALL QUIZZES ACROSS ALL TEACHERS */}
          {tab === 'quizzes' && (
            <div className="dashboard-card p-5 border border-[#1E2D4A] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
                  <BookOpen size={15} className="text-[#38BDF8]" />
                  All Authorized Institutional Quizzes ({filteredQuizzes.length})
                </h3>
                <div className="relative sm:w-72">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
                  <input
                    type="text"
                    value={quizSearch}
                    onChange={(e) => setQuizSearch(e.target.value)}
                    placeholder="Search quiz, subject, or teacher..."
                    className="input-field text-xs pl-9 py-2 w-full"
                  />
                </div>
              </div>

              {!data.effectivePrivileges?.view_all_quizzes ? (
                <div className="p-6 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs text-[#FBBF24]">
                  Privilege disabled: Enable <strong>View All Institutional Quizzes</strong> in Extra Privileges to inspect quizzes across teachers.
                </div>
              ) : filteredQuizzes.length === 0 ? (
                <p className="text-xs text-[#94A3B8] py-6 text-center">No matching quizzes found.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#101E34] text-[#94A3B8] text-[10px] uppercase font-mono">
                      <tr>
                        <th className="p-3">Quiz Title</th>
                        <th className="p-3">Teacher</th>
                        <th className="p-3">Subject</th>
                        <th className="p-3">Mode</th>
                        <th className="p-3">Questions</th>
                        <th className="p-3">Attempts</th>
                        <th className="p-3">Avg Score</th>
                        <th className="p-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E2D4A]">
                      {filteredQuizzes.map(q => (
                        <tr
                          key={q.id}
                          onClick={() => openQuizDrilldown(q.id)}
                          className="hover:bg-[#101E34] cursor-pointer transition-colors"
                          title="Click to inspect every student's performance"
                        >
                          <td className="p-3 font-bold text-white flex items-center gap-1.5">
                            <span>{q.title}</span>
                            <ChevronRight size={13} className="text-[#38BDF8] shrink-0" />
                          </td>
                          <td className="p-3 text-[#CBD5E1]">{q.creator_name}</td>
                          <td className="p-3 text-[#38BDF8]">{q.subject || 'General'}</td>
                          <td className="p-3 font-mono text-[11px] text-[#94A3B8]">{q.delivery_mode || 'ASSESSMENT'}</td>
                          <td className="p-3 font-mono text-white">{q.question_count || 0}</td>
                          <td className="p-3 font-mono text-[#CBD5E1]">{q.completed_attempts || 0}</td>
                          <td className="p-3 font-mono font-bold text-[#34D399]">{q.avg_score != null ? `${q.avg_score}%` : '—'}</td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              q.status === 'PUBLISHED' ? 'bg-[#10B981]/20 text-[#34D399]' : 'bg-[#F59E0B]/20 text-[#FBBF24]'
                            }`}>
                              {q.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ALL INSTITUTIONAL STUDENT INSIGHTS */}
          {tab === 'students' && (
            <div className="dashboard-card p-5 border border-[#1E2D4A] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
                  <GraduationCap size={15} className="text-[#34D399]" />
                  All Institutional Student Insights ({filteredStudents.length})
                </h3>
                <div className="relative sm:w-72">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search student, roll no, or section..."
                    className="input-field text-xs pl-9 py-2 w-full"
                  />
                </div>
              </div>

              {!data.effectivePrivileges?.view_all_student_insights ? (
                <div className="p-6 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs text-[#FBBF24]">
                  Privilege disabled: Enable <strong>View All Institutional Student Insights</strong> in Extra Privileges to inspect student data.
                </div>
              ) : filteredStudents.length === 0 ? (
                <p className="text-xs text-[#94A3B8] py-6 text-center">No matching students found.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#101E34] text-[#94A3B8] text-[10px] uppercase font-mono">
                      <tr>
                        <th className="p-3">Student</th>
                        <th className="p-3">Roll No</th>
                        <th className="p-3">Class &amp; Section</th>
                        <th className="p-3">Completed</th>
                        <th className="p-3">Passed</th>
                        <th className="p-3">Avg Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E2D4A]">
                      {filteredStudents.map(st => (
                        <tr
                          key={st.id}
                          onClick={() => openStudentDrilldown(st.id)}
                          className="hover:bg-[#101E34] cursor-pointer transition-colors"
                          title="Click to view student's quiz attempt history"
                        >
                          <td className="p-3">
                            <p className="font-bold text-white flex items-center gap-1">
                              <span>{st.name}</span>
                              <ChevronRight size={13} className="text-[#34D399] shrink-0" />
                            </p>
                            <p className="text-[11px] text-[#64748B]">{st.email}</p>
                          </td>
                          <td className="p-3 font-mono text-[#CBD5E1]">{st.roll_number || '—'}</td>
                          <td className="p-3 text-[#38BDF8]">{st.class_name ? `${st.class_name} — ${st.section_name || ''}` : 'Unassigned'}</td>
                          <td className="p-3 font-mono text-white">{st.completed_attempts || 0}</td>
                          <td className="p-3 font-mono text-[#34D399]">{st.passed_count || 0}</td>
                          <td className="p-3 font-mono font-bold text-[#FBBF24]">{st.avg_score != null ? `${st.avg_score}%` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {(tab === 'overview' || tab === 'sections') && (
            <div className="dashboard-card p-5 border border-[#1E2D4A] space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
                <BarChart3 size={15} className="text-[#38BDF8]" /> Section Performance Comparison
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(data.sectionPerformance || []).map((sp, i) => (
                  <button
                    type="button"
                    key={i}
                    onClick={() => { setStudentSearch(sp.section_name || ''); setTab('students'); }}
                    className="p-4 rounded-xl bg-[#0B111D] border border-[#1F304E] hover:border-[#38BDF8]/60 hover:bg-[#101E34] transition-all flex items-center justify-between text-left cursor-pointer"
                  >
                    <div>
                      <p className="text-sm font-bold text-white flex items-center gap-1.5">{sp.class_name} — {sp.section_name} <ChevronRight size={14} className="text-[#38BDF8]" /></p>
                      <p className="text-xs text-[#94A3B8]">{sp.attempts || 0} completed attempts · Click to inspect students</p>
                    </div>
                    <span className="text-lg font-black font-mono text-[#34D399]">{sp.avg_percentage ?? 0}%</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {(tab === 'overview' || tab === 'teachers') && (
            <div className="dashboard-card p-5 border border-[#1E2D4A] space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
                <Users size={15} className="text-[#A78BFA]" /> Faculty Assessment Activity
              </h3>
              <div className="space-y-2">
                {(data.teachers || []).map((t) => (
                  <button
                    type="button"
                    key={t.id}
                    onClick={() => openFacultyDrilldown(t.id)}
                    className="w-full p-3.5 rounded-xl bg-[#0B111D] border border-[#1F304E] hover:border-[#A78BFA]/60 hover:bg-[#101E34] transition-all flex items-center justify-between text-xs text-left cursor-pointer"
                  >
                    <div>
                      <p className="font-bold text-white flex items-center gap-1.5">{t.name} <ChevronRight size={13} className="text-[#A78BFA]" /></p>
                      <p className="text-[#94A3B8]">{t.email} • {t.designation || 'Faculty'} • Click to inspect quizzes</p>
                    </div>
                    <div className="flex items-center gap-4 font-mono">
                      <span className="text-[#38BDF8]">{t.quiz_count} Quizzes</span>
                      <span className="text-[#34D399]">{t.assignment_count} Assignments</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {(tab === 'overview' || tab === 'assessments') && (
            <div className="dashboard-card p-5 border border-[#1E2D4A] space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
                <Layers size={15} className="text-[#34D399]" /> Department Assessment Oversight
              </h3>
              <div className="space-y-2">
                {(data.assessments || []).map((a) => (
                  <button
                    type="button"
                    key={a.id}
                    onClick={() => a.quiz_id && openQuizDrilldown(a.quiz_id)}
                    className="w-full p-3.5 rounded-xl bg-[#0B111D] border border-[#1F304E] hover:border-[#34D399]/60 hover:bg-[#101E34] transition-all flex flex-wrap items-center justify-between gap-2 text-xs text-left cursor-pointer"
                  >
                    <div>
                      <p className="font-bold text-white flex items-center gap-1.5">{a.title} ({a.quiz_title}) <ChevronRight size={13} className="text-[#34D399]" /></p>
                      <p className="text-[#94A3B8]">{a.subject} • Instructor: {a.teacher_name}</p>
                    </div>
                    <div className="flex items-center gap-3 font-mono">
                      <span className="text-[#34D399]">{a.submitted_count}/{a.total_recipients} Submitted</span>
                      {a.due_date && <span className="text-[#FBBF24] flex items-center gap-1"><Clock size={12} /> {new Date(a.due_date).toLocaleDateString()}</span>}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Interactive Drilldown Modal (Faculty -> Quizzes, Quiz -> Students, Student -> Attempts) */}
      {drilldown && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setDrilldown(null)}>
          <div className="bg-[#0B1628] border border-[#1E304D] rounded-2xl w-full max-w-3xl max-h-[82vh] overflow-hidden flex flex-col shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 border-b border-[#1E304D] bg-[#101E34] flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#38BDF8]">
                  {drilldown.type === 'faculty' ? 'Faculty Quizzes & Performance' : drilldown.type === 'quiz' ? 'Quiz — Student Performance Breakdown' : 'Student — Assessment Attempt History'}
                </p>
                <h3 className="text-base font-bold text-white mt-0.5">
                  {drilldown.loading ? 'Loading...' :
                    drilldown.type === 'faculty' ? drilldown.data?.faculty?.name :
                    drilldown.type === 'quiz' ? drilldown.data?.quiz?.title :
                    drilldown.data?.student?.name}
                </h3>
              </div>
              <button type="button" onClick={() => setDrilldown(null)} className="text-[#94A3B8] hover:text-white p-1 cursor-pointer"><X size={18} /></button>
            </div>

            <div className="p-5 overflow-y-auto text-xs space-y-3">
              {drilldown.loading ? (
                <div className="py-12 text-center text-[#94A3B8] font-mono">Loading details...</div>
              ) : drilldown.error ? (
                <div className="p-4 rounded-xl bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-[#FB7185]">{drilldown.error}</div>
              ) : drilldown.type === 'faculty' ? (
                (drilldown.data?.quizzes || []).length === 0 ? (
                  <p className="text-[#94A3B8] py-8 text-center">This faculty member has not created any quizzes yet.</p>
                ) : (
                  <div className="space-y-2">
                    {drilldown.data.quizzes.map(q => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => openQuizDrilldown(q.id)}
                        className="w-full text-left p-3.5 rounded-xl bg-[#101E34] border border-[#1E304D] hover:border-[#34D399]/60 flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div>
                          <p className="font-bold text-white">{q.title}</p>
                          <p className="text-[11px] text-[#94A3B8]">{q.subject} · {q.question_count} Qs · {q.delivery_mode || 'ASSESSMENT'}</p>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <span className="text-[#34D399] font-bold block">{q.avg_score != null ? `${q.avg_score}% avg` : 'No attempts'}</span>
                          <span className="text-[11px] text-[#94A3B8]">{q.completed_attempts || 0} completed →</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )
              ) : drilldown.type === 'quiz' ? (
                (drilldown.data?.attempts || []).length === 0 ? (
                  <p className="text-[#94A3B8] py-8 text-center">No completed student attempts recorded for this quiz yet.</p>
                ) : (
                  <table className="w-full text-left">
                    <thead className="bg-[#101E34] text-[#94A3B8] text-[10px] uppercase font-mono">
                      <tr><th className="p-2.5">Student</th><th className="p-2.5">Roll / Sec</th><th className="p-2.5">Score</th><th className="p-2.5">%</th><th className="p-2.5">Result</th><th className="p-2.5">Time</th></tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E304D]">
                      {drilldown.data.attempts.map(a => (
                        <tr key={a.attempt_id} onClick={() => openStudentDrilldown(a.student_id)} className="hover:bg-[#101E34] cursor-pointer">
                          <td className="p-2.5"><p className="font-bold text-white">{a.student_name}</p><p className="text-[10px] text-[#64748B]">{a.student_email}</p></td>
                          <td className="p-2.5 font-mono text-[#CBD5E1]">{a.roll_number || '—'} {a.section_name ? `(${a.section_name})` : ''}</td>
                          <td className="p-2.5 font-mono text-white">{a.score}/{a.max_score}</td>
                          <td className="p-2.5 font-mono font-bold text-[#38BDF8]">{Math.round(a.score_percentage || 0)}%</td>
                          <td className="p-2.5"><span className={`px-2 py-0.5 rounded text-[10px] font-bold ${a.is_passed ? 'bg-[#10B981]/20 text-[#34D399]' : 'bg-[#F43F5E]/20 text-[#FB7185]'}`}>{a.is_passed ? 'Passed' : 'Failed'}</span></td>
                          <td className="p-2.5 font-mono text-[#94A3B8]">{a.time_taken_sec ? `${Math.round(a.time_taken_sec)}s` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              ) : (
                (drilldown.data?.attempts || []).length === 0 ? (
                  <p className="text-[#94A3B8] py-8 text-center">No completed assessments recorded for this student yet.</p>
                ) : (
                  <div className="space-y-2">
                    {drilldown.data.attempts.map(a => (
                      <button
                        key={a.attempt_id}
                        type="button"
                        onClick={() => openQuizDrilldown(a.quiz_id)}
                        className="w-full text-left p-3.5 rounded-xl bg-[#101E34] border border-[#1E304D] hover:border-[#38BDF8]/60 flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div>
                          <p className="font-bold text-white">{a.quiz_title}</p>
                          <p className="text-[11px] text-[#94A3B8]">{a.subject} · Teacher: {a.teacher_name}</p>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <span className={`font-bold block ${a.is_passed ? 'text-[#34D399]' : 'text-[#FB7185]'}`}>{Math.round(a.score_percentage || 0)}% ({a.score}/{a.max_score})</span>
                          <span className="text-[10px] text-[#64748B]">{a.submitted_at ? new Date(a.submitted_at).toLocaleDateString() : ''}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
