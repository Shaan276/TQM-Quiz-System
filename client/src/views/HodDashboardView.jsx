import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { ClipboardCheck, Users, BarChart3, Layers, Clock } from 'lucide-react';

export default function HodDashboardView() {
  const { accessToken, user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('overview');

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await fetch('/api/v1/monitoring/hod-overview', {
          headers: { Authorization: `Bearer ${accessToken}` }
        });
        const json = await res.json();
        if (json.success) setData(json.data);
      } catch {}
      finally { setLoading(false); }
    }
    if (accessToken) load();
  }, [accessToken]);

  return (
    <div className="w-full max-w-[1400px] mx-auto space-y-6 pb-16">
      <div className="pb-5 border-b border-[#1E2D4A]">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#F472B6]">HOD / Coordinator Oversight</p>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-0.5">
          Department Monitoring &amp; Academic Insights
        </h1>
        <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
          Welcome, {user?.name}. Inspect department-wide assessments, faculty activity, section performance, and evaluation completion.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'overview', label: 'Department Overview' },
          { id: 'teachers', label: 'Teacher Overview' },
          { id: 'sections', label: 'Class & Section Insights' },
          { id: 'assessments', label: 'Assessment Oversight' }
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
              tab === t.id ? 'bg-[#EC4899]/15 text-[#F472B6] border border-[#EC4899]/40' : 'bg-[#0E1626] text-[#94A3B8] border border-[#1F304E] hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-[#94A3B8] font-mono">Loading department oversight metrics...</div>
      ) : !data ? (
        <div className="dashboard-card p-10 text-center text-xs text-[#94A3B8]">Unable to load department metrics.</div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="dashboard-card p-5 border border-[#1E2D4A]">
              <p className="text-[11px] text-[#94A3B8] font-bold uppercase">Department Faculty</p>
              <p className="text-2xl font-black text-white font-mono mt-1">{data.teachers?.length || 0}</p>
            </div>
            <div className="dashboard-card p-5 border border-[#1E2D4A]">
              <p className="text-[11px] text-[#94A3B8] font-bold uppercase">Active Sections</p>
              <p className="text-2xl font-black text-[#38BDF8] font-mono mt-1">{data.sections?.length || 0}</p>
            </div>
            <div className="dashboard-card p-5 border border-[#1E2D4A]">
              <p className="text-[11px] text-[#94A3B8] font-bold uppercase">Scoped Assessments</p>
              <p className="text-2xl font-black text-[#34D399] font-mono mt-1">{data.assessments?.length || 0}</p>
            </div>
            <div className="dashboard-card p-5 border border-[#F59E0B]/30">
              <p className="text-[11px] text-[#FBBF24] font-bold uppercase">Pending Evaluations</p>
              <p className="text-2xl font-black text-[#FBBF24] font-mono mt-1">{data.pendingEvaluations || 0}</p>
            </div>
          </div>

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
