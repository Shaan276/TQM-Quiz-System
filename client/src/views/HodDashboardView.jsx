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
  BookOpen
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
                        <tr key={q.id} className="hover:bg-[#101E34]/50">
                          <td className="p-3 font-bold text-white">{q.title}</td>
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
                        <tr key={st.id} className="hover:bg-[#101E34]/50">
                          <td className="p-3">
                            <p className="font-bold text-white">{st.name}</p>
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
                  <div key={i} className="p-4 rounded-xl bg-[#0B111D] border border-[#1F304E] flex items-center justify-between">
                    <div>
                      <p className="text-sm font-bold text-white">{sp.class_name} — {sp.section_name}</p>
                      <p className="text-xs text-[#94A3B8]">{sp.attempts || 0} completed attempts</p>
                    </div>
                    <span className="text-lg font-black font-mono text-[#34D399]">{sp.avg_percentage ?? 0}%</span>
                  </div>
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
                  <div key={t.id} className="p-3.5 rounded-xl bg-[#0B111D] border border-[#1F304E] flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-white">{t.name}</p>
                      <p className="text-[#94A3B8]">{t.email} • {t.designation || 'Faculty'}</p>
                    </div>
                    <div className="flex items-center gap-4 font-mono">
                      <span className="text-[#38BDF8]">{t.quiz_count} Quizzes</span>
                      <span className="text-[#34D399]">{t.assignment_count} Assignments</span>
                    </div>
                  </div>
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
                  <div key={a.id} className="p-3.5 rounded-xl bg-[#0B111D] border border-[#1F304E] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-white">{a.title} ({a.quiz_title})</p>
                      <p className="text-[#94A3B8]">{a.subject} • Instructor: {a.teacher_name}</p>
                    </div>
                    <div className="flex items-center gap-3 font-mono">
                      <span className="text-[#34D399]">{a.submitted_count}/{a.total_recipients} Submitted</span>
                      {a.due_date && <span className="text-[#FBBF24] flex items-center gap-1"><Clock size={12} /> {new Date(a.due_date).toLocaleDateString()}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
