import React, { useState, useMemo } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  Clock,
  AlertTriangle,
  X,
  CheckCircle2,
  Ban,
  Edit3
} from 'lucide-react';

const CATEGORIES = [
  { id: 'EXAMINATION', label: 'Examination', badge: 'bg-rose-500/20 text-rose-300 border-rose-500/40', dot: 'bg-rose-400' },
  { id: 'ASSESSMENT', label: 'Assessment', badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', dot: 'bg-emerald-400' },
  { id: 'ACADEMIC_SESSION', label: 'Academic Session', badge: 'bg-sky-500/20 text-sky-300 border-sky-500/40', dot: 'bg-sky-400' },
  { id: 'HOLIDAY', label: 'Holiday', badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40', dot: 'bg-amber-400' },
  { id: 'REGISTRATION_DEADLINE', label: 'Registration Deadline', badge: 'bg-purple-500/20 text-purple-300 border-purple-500/40', dot: 'bg-purple-400' },
  { id: 'INSTITUTIONAL_EVENT', label: 'Institutional Event', badge: 'bg-teal-500/20 text-teal-300 border-teal-500/40', dot: 'bg-teal-400' },
  { id: 'ASSIGNMENT_DEADLINE', label: 'Assignment Deadline', badge: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40', dot: 'bg-indigo-400' }
];

const catMeta = (cat) => CATEGORIES.find(c => c.id === cat) || CATEGORIES[5];

function toDateKey(d) {
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export default function OrgCalendarModule({
  events = [],
  assessments = [],
  sessions = [],
  departments = [],
  classes = [],
  sections = [],
  onCreateEvent,
  onUpdateEvent,
  onCancelEvent,
  onCreateSession
}) {
  const [subTab, setSubTab] = useState('calendar'); // calendar | events | exams | sessions
  const [viewMode, setViewMode] = useState('month'); // month | week | day | agenda
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [selectedDateKey, setSelectedDateKey] = useState(() => toDateKey(new Date()));
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [detailEvent, setDetailEvent] = useState(null);
  const [conflictAlert, setConflictAlert] = useState(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    title: '',
    category: 'INSTITUTIONAL_EVENT',
    startAt: '',
    endAt: '',
    description: '',
    departmentId: '',
    classId: '',
    sectionId: '',
    audience: 'ALL',
    linkedQuizId: '',
    reminderMinutes: 60
  });

  const [sessionForm, setSessionForm] = useState({ name: '', startDate: '', endDate: '', isCurrent: false });

  // Merge calendar_events + scheduled assessments into unified calendar items
  const unifiedItems = useMemo(() => {
    const evItems = (events || []).map(e => ({
      ...e,
      source: 'EVENT',
      dateKey: toDateKey(e.start_at)
    }));
    const quizItems = (assessments || [])
      .filter(a => a.start_at || a.created_at)
      .map(a => ({
        id: `quiz-${a.id}`,
        quizId: a.id,
        title: a.title,
        category: 'ASSESSMENT',
        start_at: a.start_at || a.created_at,
        end_at: a.end_at || a.start_at || a.created_at,
        status: a.status,
        description: `Assessment (${a.status}) by ${a.creator_name || 'Instructor'}`,
        source: 'ASSESSMENT',
        dateKey: toDateKey(a.start_at || a.created_at)
      }));
    return [...evItems, ...quizItems].filter(item =>
      categoryFilter === 'ALL' ? true : item.category === categoryFilter
    );
  }, [events, assessments, categoryFilter]);

  const itemsByDate = useMemo(() => {
    const map = {};
    for (const item of unifiedItems) {
      if (!item.dateKey) continue;
      if (!map[item.dateKey]) map[item.dateKey] = [];
      map[item.dateKey].push(item);
    }
    return map;
  }, [unifiedItems]);

  const todayKey = toDateKey(new Date());

  const monthDays = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const gridStart = new Date(year, month, 1 - startOffset);
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      cells.push({
        date: d,
        key: toDateKey(d),
        inMonth: d.getMonth() === month
      });
    }
    return cells;
  }, [cursorDate]);

  const weekDays = useMemo(() => {
    const base = new Date(selectedDateKey ? `${selectedDateKey}T00:00:00` : cursorDate);
    const start = new Date(base);
    start.setDate(base.getDate() - base.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return { date: d, key: toDateKey(d) };
    });
  }, [selectedDateKey, cursorDate]);

  const shiftPeriod = (dir) => {
    const next = new Date(cursorDate);
    if (viewMode === 'month') next.setMonth(next.getMonth() + dir);
    else if (viewMode === 'week') {
      next.setDate(next.getDate() + dir * 7);
      setSelectedDateKey(toDateKey(next));
    } else {
      next.setDate(next.getDate() + dir);
      setSelectedDateKey(toDateKey(next));
    }
    setCursorDate(next);
  };

  const openCreateForDate = (dateKey = selectedDateKey || todayKey) => {
    setEditingEvent(null);
    setConflictAlert(null);
    setForm({
      title: '',
      category: 'INSTITUTIONAL_EVENT',
      startAt: `${dateKey}T09:00`,
      endAt: `${dateKey}T10:00`,
      description: '',
      departmentId: '',
      classId: '',
      sectionId: '',
      audience: 'ALL',
      linkedQuizId: '',
      reminderMinutes: 60
    });
    setModalOpen(true);
  };

  const openEditEvent = (ev) => {
    setEditingEvent(ev);
    setConflictAlert(null);
    const fmtLocal = (iso) => {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return '';
      return `${toDateKey(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    };
    setForm({
      title: ev.title || '',
      category: ev.category || 'INSTITUTIONAL_EVENT',
      startAt: fmtLocal(ev.start_at),
      endAt: fmtLocal(ev.end_at),
      description: ev.description || '',
      departmentId: ev.department_id || '',
      classId: ev.class_id || '',
      sectionId: ev.section_id || '',
      audience: ev.audience || 'ALL',
      linkedQuizId: ev.linked_quiz_id || '',
      reminderMinutes: ev.reminder_minutes ?? 60
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e, ignoreConflicts = false) => {
    if (e) e.preventDefault();
    setSaving(true);
    setConflictAlert(null);
    try {
      const payload = { ...form, ignoreConflicts };
      if (editingEvent) {
        await onUpdateEvent(editingEvent.id, payload);
      } else {
        await onCreateEvent(payload);
      }
      setModalOpen(false);
    } catch (err) {
      if (err?.conflicts) {
        setConflictAlert({ message: err.message, conflicts: err.conflicts });
      } else {
        setConflictAlert({ message: err?.message || 'Failed to save event.', conflicts: [] });
      }
    } finally {
      setSaving(false);
    }
  };

  const selectedDayItems = itemsByDate[selectedDateKey] || [];

  return (
    <div className="space-y-5">
      {/* Horizontal Sub-Navigation */}
      <div className="flex items-center justify-between gap-3 border-b border-[#1E304D] pb-3 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          {[
            { id: 'calendar', label: 'Calendar' },
            { id: 'events', label: `Events (${events.length})` },
            { id: 'exams', label: 'Examination Schedule' },
            { id: 'sessions', label: `Academic Sessions (${sessions.length})` }
          ].map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-[#064E3B] text-[#A7F3D0] border border-[#34D399]/40'
                  : 'bg-[#0B1628] text-[#CBD5E1] border border-[#1E304D] hover:bg-[#101E34]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => openCreateForDate()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#34D399] px-3.5 py-2 text-xs font-bold text-[#022C22] hover:bg-[#10B981] shrink-0"
        >
          <Plus className="h-3.5 w-3.5" /> New Event
        </button>
      </div>

      {/* TAB 1: REAL INTERACTIVE CALENDAR */}
      {subTab === 'calendar' && (
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1E304D] bg-[#0B1628] p-3.5">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => shiftPeriod(-1)} className="rounded-lg border border-[#1E304D] bg-[#101E34] p-2 text-slate-200 hover:bg-[#182842]" aria-label="Previous">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => { const now = new Date(); setCursorDate(now); setSelectedDateKey(toDateKey(now)); }}
                className="rounded-lg border border-[#1E304D] bg-[#101E34] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-[#182842]"
              >
                Today
              </button>
              <button type="button" onClick={() => shiftPeriod(1)} className="rounded-lg border border-[#1E304D] bg-[#101E34] p-2 text-slate-200 hover:bg-[#182842]" aria-label="Next">
                <ChevronRight className="h-4 w-4" />
              </button>
              <h2 className="ml-2 text-base font-bold text-white">
                {cursorDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={categoryFilter}
                onChange={e => setCategoryFilter(e.target.value)}
                className="rounded-lg border border-[#1E304D] bg-[#101E34] px-3 py-1.5 text-xs text-slate-200"
              >
                <option value="ALL">All Categories</option>
                {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <div className="flex rounded-lg border border-[#1E304D] bg-[#101E34] p-0.5">
                {['month', 'week', 'day', 'agenda'].map(m => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setViewMode(m)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold capitalize ${
                      viewMode === m ? 'bg-[#34D399] text-[#022C22]' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* MONTH VIEW (Desktop full cells + Mobile compact grid + selected-day panel) */}
          {viewMode === 'month' && (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-xl border border-[#1E304D] bg-[#0B1628]">
                <div className="grid grid-cols-7 border-b border-[#1E304D] bg-[#101E34] text-center text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                    <div key={day} className="py-2.5">{day}</div>
                  ))}
                </div>
                <div className="grid grid-cols-7">
                  {monthDays.map(cell => {
                    const dayItems = itemsByDate[cell.key] || [];
                    const isToday = cell.key === todayKey;
                    const isSelected = cell.key === selectedDateKey;
                    return (
                      <button
                        key={cell.key}
                        type="button"
                        onClick={() => setSelectedDateKey(cell.key)}
                        className={`min-h-[64px] md:min-h-[108px] border-b border-r border-[#1E304D]/70 p-1.5 md:p-2 text-left align-top transition-colors ${
                          isSelected
                            ? 'bg-[#182842] ring-1 ring-inset ring-[#34D399]'
                            : cell.inMonth
                            ? 'bg-[#0B1628] hover:bg-[#101E34]'
                            : 'bg-[#07101D]/60 text-slate-500'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                            isToday ? 'bg-[#34D399] text-[#022C22]' : cell.inMonth ? 'text-slate-200' : 'text-slate-500'
                          }`}>
                            {cell.date.getDate()}
                          </span>
                          {dayItems.length > 0 && (
                            <span className="md:hidden flex gap-0.5">
                              {dayItems.slice(0, 3).map(it => (
                                <span key={it.id} className={`h-1.5 w-1.5 rounded-full ${catMeta(it.category).dot}`} />
                              ))}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 hidden md:space-y-1 md:block">
                          {dayItems.slice(0, 2).map(it => (
                            <div
                              key={it.id}
                              onClick={(e) => { e.stopPropagation(); setDetailEvent(it); }}
                              className={`truncate rounded border px-1.5 py-0.5 text-[10px] font-semibold ${catMeta(it.category).badge} ${it.status === 'CANCELLED' ? 'line-through opacity-50' : ''}`}
                            >
                              {it.title}
                            </div>
                          ))}
                          {dayItems.length > 2 && (
                            <div className="text-[10px] font-semibold text-[#38BDF8]">+{dayItems.length - 2} more</div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Date Events Panel (Always visible for mobile & desktop quick inspection) */}
              <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">
                    Events on {selectedDateKey} ({selectedDayItems.length})
                  </h3>
                  <button type="button" onClick={() => openCreateForDate(selectedDateKey)} className="text-xs font-semibold text-[#34D399] hover:underline">
                    + Add on this date
                  </button>
                </div>
                {selectedDayItems.length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">No events or assessments scheduled for this date.</p>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {selectedDayItems.map(it => (
                      <div key={it.id} onClick={() => setDetailEvent(it)} className="cursor-pointer rounded-lg border border-[#1E304D] bg-[#101E34] p-3 hover:border-[#34D399]/50">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`rounded border px-2 py-0.5 text-[10px] font-bold ${catMeta(it.category).badge}`}>{catMeta(it.category).label}</span>
                          <span className="text-[11px] text-[#94A3B8] font-mono">
                            {new Date(it.start_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className={`mt-1.5 text-xs font-bold text-white ${it.status === 'CANCELLED' ? 'line-through opacity-60' : ''}`}>{it.title}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* WEEK VIEW */}
          {viewMode === 'week' && (
            <div className="grid gap-3 md:grid-cols-7">
              {weekDays.map(wd => {
                const items = itemsByDate[wd.key] || [];
                return (
                  <div key={wd.key} className={`rounded-xl border p-3 space-y-2 ${wd.key === todayKey ? 'border-[#34D399]/60 bg-[#101E34]' : 'border-[#1E304D] bg-[#0B1628]'}`}>
                    <div className="flex items-center justify-between border-b border-[#1E304D] pb-2">
                      <span className="text-xs font-bold text-white">{wd.date.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' })}</span>
                      <button type="button" onClick={() => openCreateForDate(wd.key)} className="text-xs text-[#34D399]">+</button>
                    </div>
                    {items.length === 0 ? (
                      <p className="text-[11px] text-[#64748B]">Free</p>
                    ) : items.map(it => (
                      <div key={it.id} onClick={() => setDetailEvent(it)} className={`cursor-pointer rounded border p-2 text-[11px] ${catMeta(it.category).badge}`}>
                        <div className="font-bold truncate">{it.title}</div>
                        <div className="text-[10px] opacity-80">{new Date(it.start_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}

          {/* DAY VIEW */}
          {viewMode === 'day' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Day Schedule — {selectedDateKey}</h3>
                <button type="button" onClick={() => openCreateForDate(selectedDateKey)} className="text-xs font-bold text-[#34D399]">+ Add Event</button>
              </div>
              {selectedDayItems.length === 0 ? (
                <p className="text-xs text-[#94A3B8]">No events scheduled for {selectedDateKey}.</p>
              ) : selectedDayItems.map(it => (
                <div key={it.id} onClick={() => setDetailEvent(it)} className="cursor-pointer flex items-center justify-between rounded-lg border border-[#1E304D] bg-[#101E34] p-3">
                  <div>
                    <span className={`rounded border px-2 py-0.5 text-[10px] font-bold ${catMeta(it.category).badge}`}>{catMeta(it.category).label}</span>
                    <p className="mt-1 text-sm font-bold text-white">{it.title}</p>
                    {it.description && <p className="text-xs text-[#94A3B8]">{it.description}</p>}
                  </div>
                  <div className="text-xs font-mono text-[#CBD5E1]">
                    {new Date(it.start_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} – {new Date(it.end_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* AGENDA VIEW */}
          {viewMode === 'agenda' && (
            <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-2.5">
              <h3 className="text-sm font-bold text-white">Upcoming Institutional Agenda ({unifiedItems.length})</h3>
              {unifiedItems.length === 0 ? (
                <p className="text-xs text-[#94A3B8]">No scheduled events or assessments.</p>
              ) : unifiedItems.map(it => (
                <div key={it.id} onClick={() => setDetailEvent(it)} className="cursor-pointer flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1E304D] bg-[#101E34] px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2.5">
                    <span className={`h-2.5 w-2.5 rounded-full ${catMeta(it.category).dot}`} />
                    <span className="font-bold text-white">{it.title}</span>
                    <span className={`rounded border px-2 py-0.5 text-[10px] ${catMeta(it.category).badge}`}>{catMeta(it.category).label}</span>
                  </div>
                  <span className="font-mono text-[#94A3B8]">{new Date(it.start_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: EVENTS DIRECTORY */}
      {subTab === 'events' && (
        <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Institutional Events ({events.length})</h3>
          {events.length === 0 ? <p className="text-xs text-[#94A3B8]">No institutional events created yet.</p> : (
            <div className="space-y-2">
              {events.map(ev => (
                <div key={ev.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#1E304D] bg-[#101E34] p-3 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white">{ev.title}</span>
                      <span className={`rounded border px-2 py-0.5 text-[10px] ${catMeta(ev.category).badge}`}>{catMeta(ev.category).label}</span>
                      {ev.status === 'CANCELLED' && <span className="rounded bg-rose-500/20 px-2 py-0.5 text-[10px] text-rose-300">CANCELLED</span>}
                    </div>
                    <p className="text-[#94A3B8] mt-1">{new Date(ev.start_at).toLocaleString()} → {new Date(ev.end_at).toLocaleString()}</p>
                  </div>
                  {ev.status !== 'CANCELLED' && (
                    <div className="flex gap-2">
                      <button type="button" onClick={() => openEditEvent(ev)} className="rounded border border-[#1E304D] px-2.5 py-1 text-slate-200 hover:bg-[#182842]"><Edit3 className="h-3.5 w-3.5 inline mr-1" />Edit</button>
                      <button type="button" onClick={() => onCancelEvent(ev.id)} className="rounded border border-rose-500/40 px-2.5 py-1 text-rose-300 hover:bg-rose-500/10"><Ban className="h-3.5 w-3.5 inline mr-1" />Cancel</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: EXAMINATION SCHEDULE */}
      {subTab === 'exams' && (
        <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Examination &amp; Assessment Schedule</h3>
          <div className="space-y-2 text-xs">
            {unifiedItems.filter(i => ['EXAMINATION', 'ASSESSMENT'].includes(i.category)).map(item => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1E304D] bg-[#101E34] px-3.5 py-2.5">
                <div>
                  <p className="font-bold text-white">{item.title}</p>
                  <p className="text-[#94A3B8]">{item.description || item.category}</p>
                </div>
                <span className="font-mono text-[#38BDF8]">{new Date(item.start_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: ACADEMIC SESSIONS */}
      {subTab === 'sessions' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onCreateSession(sessionForm);
              setSessionForm({ name: '', startDate: '', endDate: '', isCurrent: false });
            }}
            className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-3"
          >
            <h3 className="text-sm font-bold text-white">Create Academic Session</h3>
            <input placeholder="Session Name (e.g. 2026-2027)" value={sessionForm.name} onChange={e => setSessionForm(p => ({ ...p, name: e.target.value }))} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={sessionForm.startDate} onChange={e => setSessionForm(p => ({ ...p, startDate: e.target.value }))} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" />
              <input type="date" value={sessionForm.endDate} onChange={e => setSessionForm(p => ({ ...p, endDate: e.target.value }))} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#CBD5E1]">
              <input type="checkbox" checked={sessionForm.isCurrent} onChange={e => setSessionForm(p => ({ ...p, isCurrent: e.target.checked }))} />
              Set as Active Academic Session
            </label>
            <button type="submit" className="rounded-lg bg-[#34D399] px-4 py-2 text-xs font-bold text-[#022C22]">Save Session</button>
          </form>

          <div className="rounded-xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-2.5">
            <h3 className="text-sm font-bold text-white">Configured Sessions</h3>
            {sessions.map(s => (
              <div key={s.id} className="flex items-center justify-between rounded-lg border border-[#1E304D] bg-[#101E34] px-3.5 py-2.5 text-xs">
                <span className="font-bold text-white">{s.name} {s.is_current ? <span className="ml-1 text-[#34D399]">(Current)</span> : ''}</span>
                <span className="font-mono text-[#94A3B8]">{s.start_date || '—'} → {s.end_date || '—'}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* EVENT DETAIL SHEET / MODAL */}
      {detailEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className={`rounded border px-2 py-0.5 text-[10px] font-bold ${catMeta(detailEvent.category).badge}`}>{catMeta(detailEvent.category).label}</span>
              <button type="button" onClick={() => setDetailEvent(null)} className="text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <h3 className="text-base font-bold text-white">{detailEvent.title}</h3>
            <p className="text-xs text-[#94A3B8] font-mono">
              <Clock className="inline h-3.5 w-3.5 mr-1" />
              {new Date(detailEvent.start_at).toLocaleString()} → {new Date(detailEvent.end_at).toLocaleString()}
            </p>
            {detailEvent.description && <p className="text-xs text-[#CBD5E1]">{detailEvent.description}</p>}
            {detailEvent.source === 'EVENT' && detailEvent.status !== 'CANCELLED' && (
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => { const ev = detailEvent; setDetailEvent(null); openEditEvent(ev); }} className="rounded-lg bg-[#182842] px-3 py-1.5 text-xs font-semibold text-white">Edit Event</button>
                <button type="button" onClick={async () => { await onCancelEvent(detailEvent.id); setDetailEvent(null); }} className="rounded-lg bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-300">Cancel Event</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* EVENT CREATE / EDIT MODAL WITH CONFLICT DETECTION */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={(e) => handleSubmit(e, false)} className="w-full max-w-lg rounded-2xl border border-[#1E304D] bg-[#0B1628] p-5 space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">{editingEvent ? 'Edit Calendar Event' : 'Schedule Calendar Event'}</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>
            </div>

            {conflictAlert && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-1.5">
                <div className="flex items-center gap-2 font-bold"><AlertTriangle className="h-4 w-4" />{conflictAlert.message}</div>
                {conflictAlert.conflicts?.map((c, idx) => (
                  <div key={idx} className="text-[11px] text-amber-300">• {c.title} ({c.category}) — {new Date(c.start_at).toLocaleString()}</div>
                ))}
                {conflictAlert.conflicts?.length > 0 && (
                  <button type="button" onClick={() => handleSubmit(null, true)} className="mt-1 rounded bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950">
                    Override &amp; Schedule Anyway
                  </button>
                )}
              </div>
            )}

            <input placeholder="Event Title *" value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value }))} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white">
                {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <select value={form.audience} onChange={e => setForm(p => ({ ...p, audience: e.target.value }))} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white">
                <option value="ALL">Entire Institution</option>
                <option value="STUDENTS">Students</option>
                <option value="TEACHERS">Teachers</option>
              </select>
              <div>
                <label className="text-[10px] text-[#94A3B8]">Start Date &amp; Time *</label>
                <input type="datetime-local" value={form.startAt} onChange={e => setForm(p => ({ ...p, startAt: e.target.value }))} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
              </div>
              <div>
                <label className="text-[10px] text-[#94A3B8]">End Date &amp; Time *</label>
                <input type="datetime-local" value={form.endAt} onChange={e => setForm(p => ({ ...p, endAt: e.target.value }))} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" required />
              </div>
              <select value={form.departmentId} onChange={e => setForm(p => ({ ...p, departmentId: e.target.value }))} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white">
                <option value="">All Departments</option>
                {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <select value={form.classId} onChange={e => setForm(p => ({ ...p, classId: e.target.value }))} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white">
                <option value="">All Courses</option>
                {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={form.sectionId} onChange={e => setForm(p => ({ ...p, sectionId: e.target.value }))} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white">
                <option value="">All Sections</option>
                {sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select value={form.linkedQuizId} onChange={e => setForm(p => ({ ...p, linkedQuizId: e.target.value }))} className="rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white">
                <option value="">Link Assessment (Optional)</option>
                {assessments.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}
              </select>
            </div>
            <textarea rows={2} placeholder="Description / Instructions" value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} className="w-full rounded-lg border border-[#1E304D] bg-[#07101D] px-3 py-2 text-xs text-white" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-[#1E304D] px-4 py-2 text-xs text-slate-300">Cancel</button>
              <button type="submit" disabled={saving} className="rounded-lg bg-[#34D399] px-4 py-2 text-xs font-bold text-[#022C22] disabled:opacity-50">
                {saving ? 'Saving...' : (editingEvent ? 'Save Changes' : 'Create Event')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
