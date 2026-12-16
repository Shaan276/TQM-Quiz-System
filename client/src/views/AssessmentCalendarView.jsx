import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Calendar, Clock, CheckCircle2 } from 'lucide-react';

export default function AssessmentCalendarView({ onStartAttempt }) {
  const { accessToken, user } = useAuth();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  const wsType = (user?.workspaceType || user?.accountType || 'INSTITUTIONAL').toUpperCase();
  const role = (user?.role || '').toUpperCase();

  useEffect(() => {
    async function loadCalendar() {
      setLoading(true);
      try {
        const headers = { Authorization: `Bearer ${accessToken}` };
        const endpoint =
          wsType === 'INSTITUTIONAL' && role === 'STUDENT'
            ? '/api/v1/assignments/my-assigned'
            : wsType === 'INSTITUTIONAL' && ['TEACHER', 'CREATOR'].includes(role)
            ? '/api/v1/assignments/teacher'
            : '/api/v1/quizzes/discover';

        const res = await fetch(endpoint, { headers });
        const data = await res.json();
        const rows = data.data?.assignments || data.data?.quizzes || [];
        const normalized = rows.map((r) => ({
          id: r.id,
          quizId: r.quiz_id || r.id,
          title: r.assignment_title || r.title || r.quiz_title,
          subject: r.quiz_category || r.category || 'General',
          startAt: r.quiz_start_at || r.start_at || r.start_date || r.created_at,
          dueAt: r.due_date || r.end_at || null,
          status: r.status || 'PUBLISHED',
          teacherName: r.teacher_name || r.creator_name || null
        }));
        setEvents(normalized);
      } catch {}
      finally { setLoading(false); }
    }
    if (accessToken) loadCalendar();
  }, [accessToken, wsType, role]);

  return (
    <div className="w-full max-w-[1400px] mx-auto space-y-6 pb-16">
      <div className="pb-5 border-b border-[#1E2D4A]">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-3">
          <Calendar className="text-[#34D399]" size={26} />
          Assessment Calendar
        </h1>
        <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
          Scheduled assessment windows and deadlines scoped to your {wsType === 'INDIVIDUAL' ? 'Individual' : 'Institutional'} workspace.
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-[#94A3B8] font-mono">Loading assessment schedule...</div>
      ) : events.length === 0 ? (
        <div className="dashboard-card p-12 text-center space-y-2 border-dashed border-[#1F304E]">
          <Calendar size={32} className="text-[#64748B] mx-auto" />
          <p className="text-sm font-bold text-white">No Scheduled Assessments</p>
          <p className="text-xs text-[#94A3B8]">Upcoming deadlines and open quiz windows will appear here.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {events.map((ev) => (
            <div key={ev.id} className="dashboard-card p-5 border border-[#1E2D4A] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-[#10B981]/15 text-[#34D399] font-bold">{ev.subject}</span>
                  <span className="px-2 py-0.5 rounded bg-[#132238] text-[#CBD5E1] font-mono">{ev.status}</span>
                </div>
                <p className="text-sm font-bold text-white">{ev.title}</p>
                <div className="flex flex-wrap items-center gap-4 text-xs text-[#94A3B8]">
                  {ev.startAt && (
                    <span className="flex items-center gap-1">
                      <Clock size={12} /> Opens: {new Date(ev.startAt).toLocaleString()}
                    </span>
                  )}
                  {ev.dueAt && (
                    <span className="flex items-center gap-1 text-[#FBBF24]">
                      <CheckCircle2 size={12} /> Due: {new Date(ev.dueAt).toLocaleString()}
                    </span>
                  )}
                  {ev.teacherName && <span>Instructor: {ev.teacherName}</span>}
                </div>
              </div>
              {role === 'STUDENT' && onStartAttempt && (
                <button
                  type="button"
                  onClick={() => onStartAttempt(ev.quizId)}
                  className="btn-emerald-primary text-xs py-2 px-4 font-bold shrink-0"
                >
                  Open Assessment
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
