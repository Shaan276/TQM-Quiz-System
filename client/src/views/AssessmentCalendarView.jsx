import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { Calendar, Clock, CheckCircle2, ChevronLeft, ChevronRight, List } from 'lucide-react';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function dateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function AssessmentCalendarView({ onStartAttempt }) {
  const { accessToken, user } = useAuth();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState('calendar'); // 'calendar' | 'list'
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDayKey, setSelectedDayKey] = useState(() => dateKey(new Date()));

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
          id: r.recipient_id || r.id,
          quizId: r.quiz_id || r.id,
          title: r.assignment_title || r.title || r.quiz_title,
          subject: r.quiz_category || r.category || 'General',
          startAt: r.quiz_start_at || r.start_at || r.start_date || r.created_at,
          dueAt: r.due_date || r.end_at || null,
          status: r.recipient_status || r.status || 'PUBLISHED',
          isOverdue: Boolean(r.isOverdue),
          teacherName: r.teacher_name || r.creator_name || null
        }));
        setEvents(normalized);
      } catch {}
      finally { setLoading(false); }
    }
    if (accessToken) loadCalendar();
  }, [accessToken, wsType, role]);

  // Map events onto calendar day keys (prefer dueAt; fallback to startAt)
  const eventsByDay = useMemo(() => {
    const map = {};
    for (const ev of events) {
      const targetStr = ev.dueAt || ev.startAt;
      if (!targetStr) continue;
      const d = new Date(targetStr);
      if (isNaN(d.getTime())) continue;
      const k = dateKey(d);
      if (!map[k]) map[k] = [];
      map[k].push(ev);
    }
    return map;
  }, [events]);

  // Build 6-row (or 5-row) month grid
  const calendarCells = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    const cells = [];
    // Leading days from previous month
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevMonthDays - i);
      cells.push({ date: d, key: dateKey(d), inMonth: false });
    }
    // Current month days
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      cells.push({ date: d, key: dateKey(d), inMonth: true });
    }
    // Trailing days to complete 7-col rows
    const remainder = cells.length % 7;
    if (remainder !== 0) {
      const need = 7 - remainder;
      for (let i = 1; i <= need; i++) {
        const d = new Date(year, month + 1, i);
        cells.push({ date: d, key: dateKey(d), inMonth: false });
      }
    }
    return cells;
  }, [cursor]);

  const todayKey = dateKey(new Date());
  const selectedDayEvents = eventsByDay[selectedDayKey] || [];

  const pillClass = (ev) => {
    const st = String(ev.status || '').toUpperCase();
    if (st === 'SUBMITTED' || st === 'LATE' || st === 'COMPLETED') {
      return 'bg-[#10B981]/20 text-[#34D399] border-[#10B981]/40';
    }
    if (ev.isOverdue || st === 'OVERDUE') {
      return 'bg-[#F43F5E]/20 text-[#FB7185] border-[#F43F5E]/40';
    }
    return 'bg-[#F59E0B]/20 text-[#FBBF24] border-[#F59E0B]/40';
  };

  const goPrevMonth = () => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1));
  const goNextMonth = () => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1));
  const goToday = () => {
    const now = new Date();
    setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelectedDayKey(dateKey(now));
  };

  return (
    <div className="w-full max-w-[1400px] mx-auto space-y-6 pb-16">
      <div className="pb-5 border-b border-[#1E2D4A] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-3">
            <Calendar className="text-[#34D399]" size={26} />
            Assessment Calendar
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
            Monthly schedule of deadlines and assessment windows for your {wsType === 'INDIVIDUAL' ? 'Individual' : 'Institutional'} workspace.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-colors ${
              viewMode === 'calendar'
                ? 'bg-[#10B981]/20 text-[#34D399] border-[#10B981]/40'
                : 'bg-[#0B1628] text-[#94A3B8] border-[#1E304D] hover:text-white'
            }`}
          >
            <Calendar size={14} /> Calendar
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-colors ${
              viewMode === 'list'
                ? 'bg-[#10B981]/20 text-[#34D399] border-[#10B981]/40'
                : 'bg-[#0B1628] text-[#94A3B8] border-[#1E304D] hover:text-white'
            }`}
          >
            <List size={14} /> List
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-[#94A3B8] font-mono">Loading assessment schedule...</div>
      ) : viewMode === 'calendar' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Interactive Monthly Grid */}
          <div className="lg:col-span-8 bg-[#0B1628] border border-[#1E304D] rounded-xl overflow-hidden">
            {/* Month Controls */}
            <div className="p-4 border-b border-[#1E304D] bg-[#101E34] flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-white">
                {MONTHS[cursor.getMonth()]} {cursor.getFullYear()}
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={goPrevMonth}
                  className="p-1.5 rounded-lg bg-[#0B1628] border border-[#1E304D] text-[#CBD5E1] hover:text-white hover:border-[#34D399]/50"
                  title="Previous month"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  onClick={goToday}
                  className="px-3 py-1.5 rounded-lg bg-[#0B1628] border border-[#1E304D] text-xs font-bold text-[#34D399] hover:border-[#34D399]/50"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={goNextMonth}
                  className="p-1.5 rounded-lg bg-[#0B1628] border border-[#1E304D] text-[#CBD5E1] hover:text-white hover:border-[#34D399]/50"
                  title="Next month"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            {/* Day Headers */}
            <div className="grid grid-cols-7 border-b border-[#1E304D] bg-[#0E192D]">
              {DAYS.map((d) => (
                <div key={d} className="py-2 text-center text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
                  {d}
                </div>
              ))}
            </div>

            {/* Day Cells */}
            <div className="grid grid-cols-7 divide-x divide-y divide-[#1E304D]">
              {calendarCells.map((cell) => {
                const dayEvents = eventsByDay[cell.key] || [];
                const isToday = cell.key === todayKey;
                const isSelected = cell.key === selectedDayKey;
                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => setSelectedDayKey(cell.key)}
                    className={`min-h-[88px] sm:min-h-[104px] p-1.5 sm:p-2 text-left flex flex-col gap-1 transition-colors ${
                      isSelected
                        ? 'bg-[#10B981]/10 ring-1 ring-inset ring-[#34D399]/70'
                        : cell.inMonth
                        ? 'bg-[#0B1628] hover:bg-[#101E34]'
                        : 'bg-[#07101D] opacity-45 hover:opacity-75'
                    }`}
                  >
                    <span
                      className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-mono font-bold ${
                        isToday
                          ? 'bg-[#34D399] text-[#022C22]'
                          : cell.inMonth
                          ? 'text-[#E2E8F0]'
                          : 'text-[#64748B]'
                      }`}
                    >
                      {cell.date.getDate()}
                    </span>

                    <div className="space-y-1 w-full overflow-hidden">
                      {dayEvents.slice(0, 2).map((ev) => (
                        <div
                          key={ev.id}
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold truncate ${pillClass(ev)}`}
                          title={ev.title}
                        >
                          {ev.title}
                        </div>
                      ))}
                      {dayEvents.length > 2 && (
                        <div className="text-[10px] text-[#94A3B8] font-mono pl-1">
                          +{dayEvents.length - 2} more
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Legend */}
            <div className="p-3 border-t border-[#1E304D] bg-[#0E192D] flex flex-wrap items-center gap-4 text-[11px] text-[#94A3B8]">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#F59E0B]/60" /> Upcoming / Due</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]/60" /> Submitted / Done</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#F43F5E]/60" /> Overdue</span>
            </div>
          </div>

          {/* Selected Day Details Panel */}
          <div className="lg:col-span-4 bg-[#0B1628] border border-[#1E304D] rounded-xl overflow-hidden">
            <div className="p-4 border-b border-[#1E304D] bg-[#101E34]">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#34D399]">Selected Date</p>
              <h3 className="text-sm font-bold text-white mt-0.5">
                {new Date(selectedDayKey + 'T00:00:00').toLocaleDateString(undefined, {
                  weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
                })}
              </h3>
            </div>
            <div className="p-4 space-y-3">
              {selectedDayEvents.length === 0 ? (
                <div className="py-10 text-center space-y-1.5">
                  <Calendar size={24} className="text-[#64748B] mx-auto opacity-60" />
                  <p className="text-xs font-semibold text-[#CBD5E1]">No assessments on this day</p>
                  <p className="text-[11px] text-[#64748B]">Click any highlighted date in the calendar to view details.</p>
                </div>
              ) : (
                selectedDayEvents.map((ev) => (
                  <div key={ev.id} className="p-3.5 rounded-xl bg-[#101E34] border border-[#1E304D] space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="px-2 py-0.5 rounded bg-[#0B1628] text-[#38BDF8] font-bold truncate">{ev.subject}</span>
                      <span className={`px-2 py-0.5 rounded border font-mono font-bold uppercase ${pillClass(ev)}`}>
                        {ev.isOverdue && ev.status !== 'SUBMITTED' ? 'OVERDUE' : ev.status}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-white">{ev.title}</p>
                    <div className="space-y-1 text-[11px] text-[#94A3B8]">
                      {ev.dueAt && (
                        <p className="flex items-center gap-1.5 text-[#FBBF24]">
                          <CheckCircle2 size={12} /> Due: {new Date(ev.dueAt).toLocaleString()}
                        </p>
                      )}
                      {ev.teacherName && <p>Instructor: {ev.teacherName}</p>}
                    </div>
                    {role === 'STUDENT' && onStartAttempt && !ev.isOverdue && (
                      <button
                        type="button"
                        onClick={() => onStartAttempt(ev.quizId)}
                        className="w-full btn-emerald-primary text-xs py-1.5 font-bold mt-1"
                      >
                        Open Assessment
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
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
                  <span className={`px-2 py-0.5 rounded border font-mono ${pillClass(ev)}`}>{ev.status}</span>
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
              {role === 'STUDENT' && onStartAttempt && !ev.isOverdue && (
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
