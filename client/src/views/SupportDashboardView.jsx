import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  LifeBuoy,
  Search,
  AlertTriangle,
  CheckCircle2,
  Building2,
  UserCheck,
  BarChart3,
  BookOpen,
  ShieldCheck,
  Clock,
  Plus,
  X,
  Copy,
  Check,
  RotateCcw,
  Inbox
} from 'lucide-react';

const SLA_RULES = [
  { priority: 'URGENT', firstReply: '15 mins', resolution: '2 hours', escalateAfter: '1 hour', color: 'text-[#FB7185] bg-[#F43F5E]/15 border-[#F43F5E]/30', trigger: 'Exam-blocking outages, live session crashes, or active security incidents.' },
  { priority: 'HIGH', firstReply: '1 hour', resolution: '8 hours', escalateAfter: '4 hours', color: 'text-[#FBBF24] bg-[#F59E0B]/15 border-[#F59E0B]/30', trigger: 'PIN join failures, blocked logins, or institutional verification errors.' },
  { priority: 'MEDIUM', firstReply: '4 hours', resolution: '24 hours', escalateAfter: '12 hours', color: 'text-[#38BDF8] bg-[#38BDF8]/15 border-[#38BDF8]/30', trigger: 'Pending enrollment requests, notification issues, or UI bugs.' },
  { priority: 'LOW', firstReply: '12 hours', resolution: '72 hours', escalateAfter: '48 hours', color: 'text-[#94A3B8] bg-[#1E293B] border-[#334155]', trigger: 'General how-to questions, workspace guidance, or feature suggestions.' }
];

const KB_ARTICLES = [
  { id: 'kb-1', category: 'Authentication', title: 'Password Reset & Verification Emails', body: 'Direct users to Forgot Password on the login screen. Verify email verification status in Users & Organizations lookup. Resending verification invalidates older links immediately.' },
  { id: 'kb-2', category: 'Live Sessions', title: 'Student Cannot Join Live PIN Room', body: 'Confirm the teacher has not closed the lobby or disabled late join. Verify the PIN is entered in uppercase alphanumeric without spaces and the student belongs to the same institution.' },
  { id: 'kb-3', category: 'Anti-Cheat & Fullscreen', title: 'Accidental Fullscreen Exit Warnings', body: 'Exiting fullscreen 3 times triggers automatic attempt submission. Support agents cannot reverse auto-submits or modify marks — escalate to the course Instructor or Org Admin.' },
  { id: 'kb-4', category: 'Enrollment', title: 'Pending Institutional Enrollment Approval', body: 'Students remain in Pending state until approved by a Teacher assigned to that section or the Org Admin. Double-check section ID and student roll number metadata.' },
  { id: 'kb-5', category: 'Grading & Short Answer', title: 'Why Short-Answer Marks Show Provisional Score', body: 'Objective MCQs and VARIANTS/KEYWORDS short answers grade immediately. MANUAL descriptive questions show "Will be evaluated soon" and are excluded from the provisional denominator until graded by the teacher.' },
  { id: 'kb-6', category: 'Dual Workspaces', title: 'Individual vs. Institutional Account Separation', body: 'Personal quizzes and scores remain strictly isolated from college records. Users holding both identities can switch workspaces from the top-right profile menu without merging data.' },
  { id: 'kb-7', category: 'Performance', title: 'Slow First Load After Idle Period', body: 'Serverless PostgreSQL instances may experience a brief cold-start wake-up after extended inactivity. Advise refreshing once if a dashboard request times out on the first hit.' },
  { id: 'kb-8', category: 'Security & RBAC', title: 'Support Agent Scope & Escalation Policy', body: 'Support agents only view metadata and technical ticket context. Never request user passwords, modify academic grades, change answer keys, or view confidential student answer sheets.' }
];

const QUICK_TEMPLATES = [
  { id: 'tpl-1', label: 'Acknowledge & Investigating', text: 'Thank you for contacting QUBEIX Support. We have received your ticket and are actively investigating your issue. We will update you shortly.' },
  { id: 'tpl-2', label: 'Redirect Marks / Academic Query', text: 'Per platform policy, Support cannot modify marks, answer keys, or exam submissions. Please raise this directly with your course teacher under Questions & Requests.' },
  { id: 'tpl-3', label: 'Request Session PIN / Screenshot', text: 'To help us reproduce this quickly, could you please share the Session PIN (if applicable), your browser name, and a screenshot of the error?' },
  { id: 'tpl-4', label: 'Enrollment Pending Guidance', text: 'Your enrollment request is currently pending verification by your section teacher or Organization Admin. Please confirm your roll number and section with them.' },
  { id: 'tpl-5', label: 'Workspace Separation Info', text: 'Your Individual account and Institutional college account are fully isolated. Use the top-right profile menu or login tabs to switch between workspaces safely.' },
  { id: 'tpl-6', label: 'Resolved Confirmation', text: 'We have resolved this issue on our side. Please hard-refresh your browser and try again — feel free to reopen this ticket if anything persists.' }
];

const STATUS_STYLE = {
  OPEN: 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/30',
  IN_PROGRESS: 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/30',
  ESCALATED: 'bg-[#F43F5E]/15 text-[#FB7185] border-[#F43F5E]/30',
  RESOLVED: 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/30',
  CLOSED: 'bg-[#334155]/40 text-[#94A3B8] border-[#475569]/40'
};

const PRIORITY_STYLE = {
  URGENT: 'text-[#FB7185] bg-[#F43F5E]/15 border-[#F43F5E]/30',
  HIGH: 'text-[#FBBF24] bg-[#F59E0B]/15 border-[#F59E0B]/30',
  MEDIUM: 'text-[#38BDF8] bg-[#38BDF8]/15 border-[#38BDF8]/30',
  LOW: 'text-[#94A3B8] bg-[#1E293B] border-[#334155]'
};

function getSlaBadge(ticket) {
  if (['RESOLVED', 'CLOSED'].includes(ticket.status)) {
    return { label: 'SLA Met', cls: 'text-[#34D399] bg-[#10B981]/10 border-[#10B981]/25' };
  }
  const targetHours = ticket.priority === 'URGENT' ? 2 : ticket.priority === 'HIGH' ? 8 : ticket.priority === 'MEDIUM' ? 24 : 72;
  const ageHours = (Date.now() - new Date(ticket.created_at || Date.now()).getTime()) / (1000 * 60 * 60);
  if (ageHours >= targetHours) {
    return { label: `SLA Breached (${targetHours}h)`, cls: 'text-[#FB7185] bg-[#F43F5E]/15 border-[#F43F5E]/30' };
  }
  const rem = Math.max(1, Math.round(targetHours - ageHours));
  return { label: `SLA: ${rem}h left`, cls: 'text-[#38BDF8] bg-[#38BDF8]/10 border-[#38BDF8]/25' };
}

export default function SupportDashboardView() {
  const { accessToken, user } = useAuth();
  const [allTickets, setAllTickets] = useState([]);
  const [tab, setTab] = useState('inbox'); // 'inbox' | 'mine' | 'escalations' | 'analytics' | 'lookup' | 'kb' | 'sla'
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTicketId, setSelectedTicketId] = useState(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupUsers, setLookupUsers] = useState([]);
  const [colleges, setColleges] = useState([]);
  const [lookupLoaded, setLookupLoaded] = useState(false);

  const [kbQuery, setKbQuery] = useState('');
  const [kbCategory, setKbCategory] = useState('ALL');
  const [copiedTplId, setCopiedTplId] = useState(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTicket, setNewTicket] = useState({ category: 'TECHNICAL', priority: 'MEDIUM', subject: '', description: '' });
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchTickets = async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/v1/support-tickets', {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) setAllTickets(data.data.tickets || []);
    } catch {}
    finally { setLoading(false); }
  };

  useEffect(() => {
    fetchTickets();
  }, [accessToken]);

  const loadLookupData = async (q = '') => {
    try {
      const [uRes, cRes] = await Promise.all([
        fetch(`/api/v1/support-tickets/lookup/users?q=${encodeURIComponent(q)}`, {
          headers: { Authorization: `Bearer ${accessToken}` }
        }),
        fetch('/api/v1/institutions/colleges')
      ]);
      const uData = await uRes.json();
      const cData = await cRes.json();
      if (uData.success) setLookupUsers(uData.data.users || []);
      if (cData.success) setColleges(cData.data.colleges || []);
      setLookupLoaded(true);
    } catch {}
  };

  // Auto-load Users & Organizations immediately when switching to lookup tab (never blank!)
  useEffect(() => {
    if (tab === 'lookup' && !lookupLoaded && accessToken) {
      loadLookupData('');
    }
  }, [tab, lookupLoaded, accessToken]);

  const handleLookupSubmit = (e) => {
    e.preventDefault();
    loadLookupData(lookupQuery);
  };

  const handleUpdateTicket = async (id, patch) => {
    try {
      await fetch(`/api/v1/support-tickets/${id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      await fetchTickets();
    } catch {}
  };

  const handleCreateTicket = async (e) => {
    e.preventDefault();
    if (!newTicket.subject.trim() || !newTicket.description.trim()) return;
    setCreating(true);
    try {
      const res = await fetch('/api/v1/support-tickets', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(newTicket)
      });
      const data = await res.json();
      if (data.success) {
        setShowCreateModal(false);
        setNewTicket({ category: 'TECHNICAL', priority: 'MEDIUM', subject: '', description: '' });
        await fetchTickets();
      }
    } catch {}
    finally { setCreating(false); }
  };

  // Counts for vertical ribbon badges
  const counts = useMemo(() => {
    const open = allTickets.filter(t => t.status === 'OPEN').length;
    const inProg = allTickets.filter(t => t.status === 'IN_PROGRESS').length;
    const mine = allTickets.filter(t => t.assigned_to && user?.id && t.assigned_to === user.id).length;
    const escalated = allTickets.filter(t => t.status === 'ESCALATED' || t.escalated_to_admin).length;
    const resolved = allTickets.filter(t => ['RESOLVED', 'CLOSED'].includes(t.status)).length;
    return { total: allTickets.length, open, inProg, mine, escalated, resolved };
  }, [allTickets, user]);

  // Filtered tickets for active tab
  const visibleTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTickets.filter((t) => {
      if (tab === 'mine' && !(t.assigned_to && user?.id && t.assigned_to === user.id)) return false;
      if (tab === 'escalations' && !(t.status === 'ESCALATED' || t.escalated_to_admin)) return false;
      if (tab === 'inbox' && statusFilter && t.status !== statusFilter) return false;
      if (priorityFilter && t.priority !== priorityFilter) return false;
      if (q) {
        const hay = `${t.subject} ${t.description} ${t.category} ${t.requester_name || ''} ${t.requester_email || ''} ${t.organization_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allTickets, tab, user, statusFilter, priorityFilter, searchQuery]);

  const selectedTicket = useMemo(
    () => allTickets.find(t => t.id === selectedTicketId) || null,
    [allTickets, selectedTicketId]
  );

  useEffect(() => {
    if (selectedTicket) setNoteDraft(selectedTicket.resolution_notes || '');
  }, [selectedTicket]);

  const navItems = [
    { id: 'inbox', label: 'Ticket Inbox', icon: Inbox, badge: counts.total, badgeCls: 'bg-[#1E304D] text-[#E2E8F0]' },
    { id: 'mine', label: 'My Assigned Queue', icon: UserCheck, badge: counts.mine, badgeCls: 'bg-[#38BDF8]/20 text-[#38BDF8]' },
    { id: 'escalations', label: 'Escalations & SLA', icon: AlertTriangle, badge: counts.escalated, badgeCls: counts.escalated > 0 ? 'bg-[#F43F5E]/25 text-[#FB7185]' : 'bg-[#1E304D] text-[#94A3B8]' },
    { id: 'analytics', label: 'Support Analytics', icon: BarChart3 },
    { id: 'lookup', label: 'Users & Orgs', icon: Building2 },
    { id: 'kb', label: 'Knowledge Base', icon: BookOpen, badge: KB_ARTICLES.length, badgeCls: 'bg-[#10B981]/15 text-[#34D399]' },
    { id: 'sla', label: 'SLA & Policies', icon: ShieldCheck }
  ];

  const kbCategories = ['ALL', ...Array.from(new Set(KB_ARTICLES.map(a => a.category)))];

  return (
    <div className="w-full max-w-[1480px] mx-auto space-y-5 pb-24 md:pb-16">
      {/* Top Header */}
      <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#F1F5F9] flex items-center gap-2.5">
            <LifeBuoy size={22} className="text-[#34D399]" />
            Support Operations Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-0.5">
            Manage login, verification, live PIN, and technical tickets within strict read-only academic boundaries.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={fetchTickets}
            className="px-3 py-2 rounded-lg border border-[#1E304D] text-xs font-bold text-[#CBD5E1] hover:text-white hover:bg-[#101E34] flex items-center gap-1.5"
          >
            <RotateCcw size={13} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="px-3.5 py-2 rounded-lg bg-[#34D399] text-[#022C22] text-xs font-bold hover:bg-[#10B981] flex items-center gap-1.5"
          >
            <Plus size={14} /> New Ticket
          </button>
        </div>
      </div>

      {/* Full-width Horizontal Sub-Navigation Bar */}
      <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl px-2.5 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <span className="hidden sm:inline-block text-[10px] font-bold uppercase tracking-wider text-[#64748B] px-2 pr-3 border-r border-[#1E304D] whitespace-nowrap shrink-0">
          Support Console
        </span>
        <nav className="flex items-center gap-1.5 min-w-0">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-all border ${
                  active
                    ? 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/40'
                    : 'text-[#CBD5E1] border-transparent hover:bg-[#101E34] hover:text-white'
                }`}
              >
                <Icon size={14} className="shrink-0" />
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0 ${item.badgeCls}`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* FULL-WIDTH CONTENT WORKSPACE */}
      <main className="space-y-5 min-w-0 w-full">
          {/* Global KPI Strip — only on Ticket Inbox & Support Analytics */}
          {(tab === 'inbox' || tab === 'analytics') && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl p-4">
              <p className="text-[11px] font-bold text-[#94A3B8]">Total Open</p>
              <p className="font-mono text-2xl font-black text-[#FBBF24] mt-1">{counts.open}</p>
              <p className="text-[11px] text-[#64748B] mt-0.5">{counts.total} total tickets</p>
            </div>
            <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl p-4">
              <p className="text-[11px] font-bold text-[#94A3B8]">In Progress</p>
              <p className="font-mono text-2xl font-black text-[#38BDF8] mt-1">{counts.inProg}</p>
              <p className="text-[11px] text-[#64748B] mt-0.5">{counts.mine} assigned to you</p>
            </div>
            <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl p-4">
              <p className="text-[11px] font-bold text-[#94A3B8]">Escalated / Alerts</p>
              <p className="font-mono text-2xl font-black text-[#FB7185] mt-1">{counts.escalated}</p>
              <p className="text-[11px] text-[#64748B] mt-0.5">Priority attention</p>
            </div>
            <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl p-4">
              <p className="text-[11px] font-bold text-[#94A3B8]">Resolved</p>
              <p className="font-mono text-2xl font-black text-[#34D399] mt-1">{counts.resolved}</p>
              <p className="text-[11px] text-[#64748B] mt-0.5">
                {counts.total ? Math.round((counts.resolved / counts.total) * 100) : 0}% resolution rate
              </p>
            </div>
          </div>
          )}

          {/* Dedicated Context Header for My Assigned Queue */}
          {tab === 'mine' && (() => {
            const myTickets = allTickets.filter(t => t.assigned_to && user?.id && t.assigned_to === user.id);
            const myUrgent = myTickets.filter(t => t.priority === 'URGENT' && !['RESOLVED', 'CLOSED'].includes(t.status)).length;
            const myActive = myTickets.filter(t => ['OPEN', 'IN_PROGRESS'].includes(t.status)).length;
            return (
              <div className="bg-[#0B1628] border border-[#38BDF8]/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-[#38BDF8] flex items-center gap-2"><UserCheck size={16} /> My Assigned Queue</h2>
                  <p className="text-xs text-[#94A3B8] mt-0.5">Focused view of tickets assigned directly to {user?.name || 'you'}.</p>
                </div>
                <div className="flex items-center gap-3 text-xs font-mono">
                  <span className="px-2.5 py-1 rounded-lg bg-[#38BDF8]/15 text-[#38BDF8] font-bold">{myTickets.length} Total</span>
                  <span className="px-2.5 py-1 rounded-lg bg-[#10B981]/15 text-[#34D399] font-bold">{myActive} Active</span>
                  <span className="px-2.5 py-1 rounded-lg bg-[#F43F5E]/15 text-[#FB7185] font-bold">{myUrgent} Urgent</span>
                </div>
              </div>
            );
          })()}

          {/* Dedicated Alert Banner for Escalations & SLA */}
          {tab === 'escalations' && (() => {
            const escTickets = allTickets.filter(t => t.status === 'ESCALATED' || t.escalated_to_admin);
            const urgentEsc = escTickets.filter(t => t.priority === 'URGENT' || t.priority === 'HIGH').length;
            return (
              <div className="bg-[#7F1D1D]/20 border border-[#F43F5E]/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-[#FB7185] flex items-center gap-2"><AlertTriangle size={16} /> Escalations &amp; SLA Watchlist</h2>
                  <p className="text-xs text-[#FECACA]/80 mt-0.5">High-risk tickets requiring immediate intervention or Super Admin coordination.</p>
                </div>
                <div className="flex items-center gap-3 text-xs font-mono">
                  <span className="px-2.5 py-1 rounded-lg bg-[#F43F5E]/20 text-[#FB7185] font-bold">{escTickets.length} Escalated</span>
                  <span className="px-2.5 py-1 rounded-lg bg-[#F59E0B]/20 text-[#FBBF24] font-bold">{urgentEsc} High/Urgent</span>
                </div>
              </div>
            );
          })()}

          {/* TICKETS WORKSPACE (INBOX / MINE / ESCALATIONS) */}
          {['inbox', 'mine', 'escalations'].includes(tab) && (
            <div className="space-y-4">
              {/* Filter Toolbar */}
              <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl p-3.5 flex flex-col md:flex-row gap-3 items-stretch md:items-center">
                <div className="relative flex-1">
                  <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search tickets by subject, requester, email, or organization..."
                    className="input-field text-xs pl-9 py-2 w-full"
                  />
                </div>
                {tab === 'inbox' && (
                  <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input-field text-xs md:w-36 py-2">
                    <option value="">All Statuses</option>
                    <option value="OPEN">Open</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="ESCALATED">Escalated</option>
                    <option value="RESOLVED">Resolved</option>
                  </select>
                )}
                <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="input-field text-xs md:w-36 py-2">
                  <option value="">All Priorities</option>
                  <option value="URGENT">Urgent</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>
              </div>

              {loading ? (
                <div className="py-12 text-center text-xs text-[#94A3B8] font-mono">Loading support tickets...</div>
              ) : visibleTickets.length === 0 ? (
                <div className="bg-[#0B1628] border border-dashed border-[#1E304D] rounded-xl p-12 text-center space-y-2">
                  <LifeBuoy size={30} className="text-[#34D399] mx-auto opacity-70" />
                  <p className="text-sm font-bold text-white">No Tickets Match This View</p>
                  <p className="text-xs text-[#94A3B8]">Adjust your filters or switch to Ticket Inbox to see all requests.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                  {/* Ticket List */}
                  <div className={`${selectedTicket ? 'xl:col-span-7' : 'xl:col-span-12'} space-y-3`}>
                    {visibleTickets.map((t) => {
                      const sla = getSlaBadge(t);
                      const isSel = selectedTicketId === t.id;
                      return (
                        <div
                          key={t.id}
                          onClick={() => setSelectedTicketId(isSel ? null : t.id)}
                          className={`bg-[#0B1628] border rounded-xl p-4 space-y-2.5 cursor-pointer transition-all ${
                            isSel ? 'border-[#34D399] ring-1 ring-[#34D399]/30' : 'border-[#1E304D] hover:border-[#38BDF8]/50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                              <span className="px-2 py-0.5 rounded bg-[#14B8A6]/15 text-[#2DD4BF] border border-[#14B8A6]/30">{t.category}</span>
                              <span className={`px-2 py-0.5 rounded border font-mono ${PRIORITY_STYLE[t.priority] || PRIORITY_STYLE.MEDIUM}`}>{t.priority}</span>
                              <span className={`px-2 py-0.5 rounded border font-mono ${sla.cls}`}>{sla.label}</span>
                            </div>
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${STATUS_STYLE[t.status] || STATUS_STYLE.OPEN}`}>
                              {t.status}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-white">{t.subject}</h3>
                          <p className="text-xs text-[#CBD5E1] line-clamp-2">{t.description}</p>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A3B8] pt-1">
                            <span>{t.requester_name} ({t.requester_email}) · <strong className="text-[#CBD5E1]">{t.organization_name || 'Individual'}</strong></span>
                            <span className="font-mono text-[#64748B]">{t.assignee_name ? `Assigned: ${t.assignee_name}` : 'Unassigned'}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Ticket Detail Drawer */}
                  {selectedTicket && (
                    <div className="xl:col-span-5 bg-[#0B1628] border border-[#34D399]/40 rounded-xl p-5 space-y-4 xl:sticky xl:top-20">
                      <div className="flex items-start justify-between gap-3 border-b border-[#1E304D] pb-3">
                        <div>
                          <span className="text-[10px] font-bold uppercase text-[#34D399] font-mono">Ticket Detail &amp; Notes</span>
                          <h3 className="text-sm font-bold text-white mt-0.5">{selectedTicket.subject}</h3>
                        </div>
                        <button type="button" onClick={() => setSelectedTicketId(null)} className="text-[#94A3B8] hover:text-white"><X size={16} /></button>
                      </div>

                      <div className="space-y-2 text-xs text-[#CBD5E1]">
                        <p className="bg-[#101E34] p-3 rounded-lg border border-[#1E304D] leading-relaxed">{selectedTicket.description}</p>
                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <div className="bg-[#101E34] p-2.5 rounded-lg"><span className="text-[#64748B] block">Requester</span><strong className="text-white">{selectedTicket.requester_name}</strong></div>
                          <div className="bg-[#101E34] p-2.5 rounded-lg"><span className="text-[#64748B] block">Organization</span><strong className="text-white">{selectedTicket.organization_name || 'Individual'}</strong></div>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-[#94A3B8]">Resolution / Internal Notes</label>
                        <textarea
                          rows={3}
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          placeholder="Add troubleshooting notes or resolution details..."
                          className="input-field text-xs w-full py-2"
                        />
                        <button
                          type="button"
                          disabled={savingNote}
                          onClick={async () => {
                            setSavingNote(true);
                            await handleUpdateTicket(selectedTicket.id, { resolutionNotes: noteDraft });
                            setSavingNote(false);
                          }}
                          className="btn-secondary text-xs py-1.5 px-3 font-bold"
                        >
                          {savingNote ? 'Saving...' : 'Save Note'}
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-2 border-t border-[#1E304D]">
                        {!selectedTicket.assigned_to && (
                          <button type="button" onClick={() => handleUpdateTicket(selectedTicket.id, { assignToMe: true, status: 'IN_PROGRESS' })} className="btn-secondary text-xs py-1.5 px-3 font-bold">
                            Assign to Me
                          </button>
                        )}
                        {selectedTicket.status !== 'RESOLVED' ? (
                          <button type="button" onClick={() => handleUpdateTicket(selectedTicket.id, { status: 'RESOLVED', resolutionNotes: noteDraft || 'Resolved by Support' })} className="btn-emerald-primary text-xs py-1.5 px-3 font-bold">
                            Mark Resolved
                          </button>
                        ) : (
                          <button type="button" onClick={() => handleUpdateTicket(selectedTicket.id, { status: 'OPEN' })} className="btn-secondary text-xs py-1.5 px-3 font-bold text-[#FBBF24]">
                            Reopen Ticket
                          </button>
                        )}
                        {selectedTicket.status !== 'ESCALATED' && selectedTicket.status !== 'RESOLVED' && (
                          <button type="button" onClick={() => handleUpdateTicket(selectedTicket.id, { escalatedToAdmin: true, status: 'ESCALATED' })} className="btn-secondary text-xs py-1.5 px-3 font-bold text-[#FB7185] border-[#F43F5E]/30">
                            Escalate to Admin
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SUPPORT ANALYTICS */}
          {tab === 'analytics' && (
            <div className="space-y-4">
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl p-5 space-y-3 text-xs">
                  <h3 className="font-bold text-white text-sm">Ticket Status Distribution</h3>
                  {['OPEN', 'IN_PROGRESS', 'ESCALATED', 'RESOLVED'].map((st) => {
                    const count = allTickets.filter(t => t.status === st).length;
                    const pct = allTickets.length ? Math.round((count / allTickets.length) * 100) : 0;
                    const color = st === 'RESOLVED' ? '#34D399' : st === 'ESCALATED' ? '#F87171' : st === 'IN_PROGRESS' ? '#38BDF8' : '#FBBF24';
                    return (
                      <div key={st} className="space-y-1">
                        <div className="flex justify-between"><span className="text-[#CBD5E1] font-semibold">{st}</span><span className="font-mono font-bold text-white">{count} ({pct}%)</span></div>
                        <div className="h-2.5 rounded-full bg-[#07101D] overflow-hidden"><div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} /></div>
                      </div>
                    );
                  })}
                </div>

                <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl p-5 space-y-3 text-xs">
                  <h3 className="font-bold text-white text-sm">Priority Breakdown</h3>
                  {['URGENT', 'HIGH', 'MEDIUM', 'LOW'].map((p) => {
                    const count = allTickets.filter(t => t.priority === p).length;
                    const pct = allTickets.length ? Math.round((count / allTickets.length) * 100) : 0;
                    const color = p === 'URGENT' ? '#F43F5E' : p === 'HIGH' ? '#F59E0B' : p === 'MEDIUM' ? '#38BDF8' : '#64748B';
                    return (
                      <div key={p} className="space-y-1">
                        <div className="flex justify-between"><span className="text-[#CBD5E1] font-semibold">{p}</span><span className="font-mono font-bold text-white">{count} ({pct}%)</span></div>
                        <div className="h-2.5 rounded-full bg-[#07101D] overflow-hidden"><div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} /></div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl p-5 space-y-3 text-xs">
                <h3 className="font-bold text-white text-sm">Tickets by Category</h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {Array.from(new Set(allTickets.map(t => t.category))).map(cat => {
                    const c = allTickets.filter(t => t.category === cat).length;
                    return (
                      <div key={cat} className="p-3.5 rounded-lg bg-[#101E34] border border-[#1E304D] flex items-center justify-between">
                        <span className="font-semibold text-[#CBD5E1] truncate">{cat}</span>
                        <span className="font-mono font-black text-[#34D399] text-base">{c}</span>
                      </div>
                    );
                  })}
                  {allTickets.length === 0 && <p className="text-[#64748B]">No tickets recorded yet.</p>}
                </div>
              </div>
            </div>
          )}

          {/* USERS & ORGANIZATIONS (READ-ONLY LOOKUP) */}
          {tab === 'lookup' && (
            <div className="space-y-4">
              <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-white">Read-Only User &amp; Institution Lookup</h2>
                    <p className="text-xs text-[#94A3B8]">Inspect verification, role, and organization metadata. Passwords, marks, and exam keys are strictly hidden.</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30">
                    Read-Only Scope
                  </span>
                </div>

                <form onSubmit={handleLookupSubmit} className="flex gap-2 max-w-lg">
                  <div className="relative flex-1">
                    <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]" />
                    <input
                      type="text"
                      value={lookupQuery}
                      onChange={(e) => setLookupQuery(e.target.value)}
                      placeholder="Search by name or email..."
                      className="input-field text-xs pl-9 py-2 w-full"
                    />
                  </div>
                  <button type="submit" className="btn-emerald-primary text-xs py-2 px-4 font-bold">Search</button>
                </form>

                {lookupUsers.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No matching users found.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#101E34] text-[#94A3B8] text-[10px] uppercase font-mono">
                        <tr>
                          <th className="p-2.5">User</th>
                          <th className="p-2.5">Role</th>
                          <th className="p-2.5">Organization</th>
                          <th className="p-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E304D]">
                        {lookupUsers.map(u => (
                          <tr key={u.id} className="hover:bg-[#101E34]/50">
                            <td className="p-2.5"><p className="font-bold text-white">{u.name}</p><p className="text-[11px] text-[#64748B]">{u.email}</p></td>
                            <td className="p-2.5 font-mono text-[#38BDF8]">{u.role}</td>
                            <td className="p-2.5 text-[#CBD5E1]">{u.organization_name || 'Individual'}</td>
                            <td className="p-2.5">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${u.is_verified ? 'bg-[#10B981]/15 text-[#34D399]' : 'bg-[#F59E0B]/15 text-[#FBBF24]'}`}>
                                {u.is_verified ? 'Verified' : 'Unverified'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {colleges.length > 0 && (
                <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white">Registered Institutions ({colleges.length})</h3>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {colleges.map(c => (
                      <div key={c.id} className="p-3.5 rounded-lg bg-[#101E34] border border-[#1E304D] space-y-1 text-xs">
                        <p className="font-bold text-white truncate">{c.name}</p>
                        <p className="text-[11px] text-[#38BDF8] font-mono">{c.code}</p>
                        <p className="text-[11px] text-[#94A3B8]">{c.students_count || 0} Students</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* KNOWLEDGE BASE & TEMPLATES */}
          {tab === 'kb' && (
            <div className="space-y-5">
              <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-white">Searchable Troubleshooting Knowledge Base</h2>
                    <p className="text-xs text-[#94A3B8]">{KB_ARTICLES.length} internal runbook articles covering QUBEIX operations.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select value={kbCategory} onChange={(e) => setKbCategory(e.target.value)} className="input-field text-xs py-2">
                      {kbCategories.map(cat => <option key={cat} value={cat}>{cat === 'ALL' ? 'All Categories' : cat}</option>)}
                    </select>
                    <input
                      type="text"
                      value={kbQuery}
                      onChange={(e) => setKbQuery(e.target.value)}
                      placeholder="Search articles..."
                      className="input-field text-xs sm:w-56 py-2"
                    />
                  </div>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {KB_ARTICLES.filter(a => (kbCategory === 'ALL' || a.category === kbCategory) && (!kbQuery.trim() || `${a.category} ${a.title} ${a.body}`.toLowerCase().includes(kbQuery.toLowerCase()))).map(a => (
                    <div key={a.id} className="p-4 rounded-xl bg-[#101E34] border border-[#1E304D] space-y-1.5">
                      <span className="text-[10px] font-bold uppercase text-[#34D399]">{a.category}</span>
                      <h3 className="text-xs font-bold text-white">{a.title}</h3>
                      <p className="text-xs text-[#CBD5E1] leading-relaxed">{a.body}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">Quick-Response Templates ({QUICK_TEMPLATES.length})</h3>
                <div className="grid gap-3 md:grid-cols-2">
                  {QUICK_TEMPLATES.map(tpl => (
                    <div key={tpl.id} className="p-4 rounded-xl bg-[#101E34] border border-[#1E304D] flex flex-col justify-between gap-2.5">
                      <div>
                        <p className="text-xs font-bold text-[#38BDF8]">{tpl.label}</p>
                        <p className="text-xs text-[#CBD5E1] mt-1 leading-relaxed">{tpl.text}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (navigator.clipboard) navigator.clipboard.writeText(tpl.text);
                          setCopiedTplId(tpl.id);
                          setTimeout(() => setCopiedTplId(null), 1800);
                        }}
                        className="self-end inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#34D399]/15 text-[#34D399] border border-[#34D399]/30 text-[11px] font-bold hover:bg-[#34D399]/25"
                      >
                        {copiedTplId === tpl.id ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy Template</>}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* SLA RULES & SECURITY POLICIES */}
          {tab === 'sla' && (
            <div className="space-y-4">
              <div className="bg-[#0B1628] border border-[#1E304D] rounded-xl p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Clock size={18} className="text-[#38BDF8]" />
                  <h2 className="text-sm font-bold text-white">Service Level Agreement (SLA) Matrix</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#101E34] text-[#94A3B8] text-[10px] uppercase font-mono">
                      <tr>
                        <th className="p-3">Priority</th>
                        <th className="p-3">First Reply</th>
                        <th className="p-3">Resolution Target</th>
                        <th className="p-3">Auto-Escalate After</th>
                        <th className="p-3">Trigger Scope</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E304D]">
                      {SLA_RULES.map(r => (
                        <tr key={r.priority}>
                          <td className="p-3"><span className={`px-2 py-0.5 rounded border font-mono text-[10px] font-bold ${r.color}`}>{r.priority}</span></td>
                          <td className="p-3 font-mono text-white">{r.firstReply}</td>
                          <td className="p-3 font-mono text-[#34D399] font-bold">{r.resolution}</td>
                          <td className="p-3 font-mono text-[#FBBF24]">{r.escalateAfter}</td>
                          <td className="p-3 text-[#CBD5E1]">{r.trigger}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2 text-xs">
                <div className="bg-[#0B1628] border border-[#10B981]/30 rounded-xl p-5 space-y-2">
                  <h3 className="font-bold text-[#34D399] flex items-center gap-2"><CheckCircle2 size={15} /> Permitted Support Actions</h3>
                  <ul className="space-y-1.5 text-[#CBD5E1] list-disc pl-5">
                    <li>View user verification status, role, and organization metadata.</li>
                    <li>Investigate PIN join, login, email verification, and cold-start issues.</li>
                    <li>Assign, add internal notes, resolve, reopen, and escalate tickets.</li>
                    <li>Share verified troubleshooting steps from the Knowledge Base.</li>
                  </ul>
                </div>
                <div className="bg-[#0B1628] border border-[#F43F5E]/30 rounded-xl p-5 space-y-2">
                  <h3 className="font-bold text-[#FB7185] flex items-center gap-2"><ShieldCheck size={15} /> Strictly Restricted Actions</h3>
                  <ul className="space-y-1.5 text-[#CBD5E1] list-disc pl-5">
                    <li>Cannot modify student marks, scores, or pass/fail records.</li>
                    <li>Cannot edit quiz questions, answer keys, or exam configurations.</li>
                    <li>Cannot view confidential student answer sheets or question keys.</li>
                    <li>Cannot impersonate users without explicit platform consent logs.</li>
                  </ul>
                </div>
              </div>
            </div>
          )}
      </main>

      {/* Create Ticket Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleCreateTicket} className="bg-[#0B1628] border border-[#1E304D] rounded-xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E304D] pb-3">
              <h3 className="text-sm font-bold text-white">Create Support Ticket</h3>
              <button type="button" onClick={() => setShowCreateModal(false)} className="text-[#94A3B8] hover:text-white"><X size={16} /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-[#94A3B8] mb-1">Category</label>
                <select value={newTicket.category} onChange={e => setNewTicket(p => ({ ...p, category: e.target.value }))} className="input-field w-full py-2 text-xs">
                  {['TECHNICAL', 'LOGIN', 'PIN_JOIN', 'SUBMISSION', 'REGISTRATION', 'ACCOUNT_LINK', 'BUG'].map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#94A3B8] mb-1">Priority</label>
                <select value={newTicket.priority} onChange={e => setNewTicket(p => ({ ...p, priority: e.target.value }))} className="input-field w-full py-2 text-xs">
                  {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#94A3B8] mb-1">Subject *</label>
              <input required type="text" value={newTicket.subject} onChange={e => setNewTicket(p => ({ ...p, subject: e.target.value }))} placeholder="Concise summary of the issue" className="input-field w-full py-2 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#94A3B8] mb-1">Description *</label>
              <textarea required rows={3} value={newTicket.description} onChange={e => setNewTicket(p => ({ ...p, description: e.target.value }))} placeholder="Steps to reproduce, PIN, or error message..." className="input-field w-full py-2 text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreateModal(false)} className="btn-secondary text-xs py-2 px-4">Cancel</button>
              <button type="submit" disabled={creating} className="btn-emerald-primary text-xs py-2 px-4 font-bold">{creating ? 'Submitting...' : 'Submit Ticket'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
