import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { LifeBuoy, Search, AlertTriangle, CheckCircle2, Building2, UserCheck } from 'lucide-react';

export default function SupportDashboardView() {
  const { accessToken, user } = useAuth();
  const [tickets, setTickets] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [tab, setTab] = useState('inbox'); // 'inbox' | 'mine' | 'escalations' | 'lookup' | 'kb'
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupUsers, setLookupUsers] = useState([]);
  const [colleges, setColleges] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchTickets = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (tab === 'mine') params.set('assignedToMe', 'true');
      if (tab === 'escalations') params.set('status', 'ESCALATED');
      else if (statusFilter) params.set('status', statusFilter);

      const res = await fetch(`/api/v1/support-tickets?${params.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) setTickets(data.data.tickets || []);
    } catch {}
    finally { setLoading(false); }
  };

  useEffect(() => {
    if (accessToken && ['inbox', 'mine', 'escalations'].includes(tab)) fetchTickets();
  }, [accessToken, tab, statusFilter]);

  const handleUpdateTicket = async (id, patch) => {
    await fetch(`/api/v1/support-tickets/${id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    });
    fetchTickets();
  };

  const handleLookup = async (e) => {
    e.preventDefault();
    const [uRes, cRes] = await Promise.all([
      fetch(`/api/v1/support-tickets/lookup/users?q=${encodeURIComponent(lookupQuery)}`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      }),
      fetch('/api/v1/institutions/colleges')
    ]);
    const uData = await uRes.json();
    const cData = await cRes.json();
    if (uData.success) setLookupUsers(uData.data.users || []);
    if (cData.success) setColleges(cData.data.colleges || []);
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto space-y-5 pb-24 md:pb-16">
      {/* Header matching all.html Support Dashboard */}
      <div className="bg-[#0B1628] border border-[#1E304D] rounded-md px-6 pt-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-[#F1F5F9]">Support Operations Dashboard</h1>
            <p className="text-sm text-[#CBD5E1] mt-0.5">
              Handle login, verification, and technical assessment issues within scoped support permissions.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => { setTab('inbox'); setStatusFilter('OPEN'); }}
              className="px-3 py-1.5 rounded border border-[#1E304D] text-xs font-bold text-[#F1F5F9] hover:bg-[#101E34]"
            >
              View Open ({tickets.filter(t => t.status === 'OPEN').length})
            </button>
            <button
              type="button"
              onClick={() => setTab('mine')}
              className="px-3 py-1.5 rounded bg-[#34D399] text-[#022C22] text-xs font-bold hover:bg-[#10B981]"
            >
              Open My Queue ({tickets.length})
            </button>
          </div>
        </div>
        <div className="flex items-center gap-6 overflow-x-auto no-scrollbar">
          {[
            { id: 'inbox', label: 'Ticket Inbox' },
            { id: 'mine', label: 'My Assigned Tickets' },
            { id: 'escalations', label: 'Escalations' },
            { id: 'lookup', label: 'Users & Organizations' },
            { id: 'kb', label: 'Knowledge Base' }
          ].map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-2.5 text-sm whitespace-nowrap transition-colors border-b-2 font-bold ${
                tab === t.id ? 'border-[#34D399] text-[#34D399]' : 'border-transparent text-[#CBD5E1] hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4-Card Metric Grid matching all.html */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0B1628] border border-[#1E304D] rounded-md p-4">
          <p className="text-xs font-bold text-[#94A3B8]">Total Open</p>
          <p className="font-mono text-2xl font-bold text-[#F1F5F9] tabular-nums mt-1">{tickets.filter(t => t.status === 'OPEN').length}</p>
          <p className="font-mono text-xs text-[#94A3B8] mt-1">{tickets.length} Total in view</p>
        </div>
        <div className="bg-[#0B1628] border border-[#1E304D] rounded-md p-4">
          <p className="text-xs font-bold text-[#94A3B8]">Waiting Response</p>
          <p className="font-mono text-2xl font-bold text-[#F1F5F9] tabular-nums mt-1">{tickets.filter(t => t.status === 'IN_PROGRESS').length}</p>
        </div>
        <div className="bg-[#0B1628] border border-[#1E304D] rounded-md p-4">
          <p className="text-xs font-bold text-[#94A3B8]">Escalated / Overdue</p>
          <p className="font-mono text-2xl font-bold text-[#F87171] tabular-nums mt-1">{tickets.filter(t => t.status === 'ESCALATED').length}</p>
        </div>
        <div className="bg-[#0B1628] border border-[#1E304D] rounded-md p-4">
          <p className="text-xs font-bold text-[#94A3B8]">Resolved Today</p>
          <p className="font-mono text-2xl font-bold text-[#34D399] tabular-nums mt-1">{tickets.filter(t => t.status === 'RESOLVED').length}</p>
        </div>
      </div>

      {['inbox', 'mine', 'escalations'].includes(tab) && (
        <div className="space-y-4">
          {tab === 'inbox' && (
            <div className="flex gap-2">
              {['', 'OPEN', 'IN_PROGRESS', 'RESOLVED'].map(s => (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                    statusFilter === s ? 'bg-[#121D32] text-[#2DD4BF] border border-[#14B8A6]/40' : 'text-[#94A3B8]'
                  }`}
                >
                  {s || 'All'}
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-xs text-[#94A3B8] font-mono">Loading tickets...</div>
          ) : tickets.length === 0 ? (
            <div className="dashboard-card p-12 text-center space-y-2 border-dashed border-[#1F304E]">
              <LifeBuoy size={32} className="text-[#2DD4BF] mx-auto" />
              <p className="text-sm font-bold text-white">No Tickets Found</p>
            </div>
          ) : (
            <div className="space-y-3">
              {tickets.map((t) => (
                <div key={t.id} className="dashboard-card p-5 border border-[#1E2D4A] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="px-2 py-0.5 rounded bg-[#14B8A6]/15 text-[#2DD4BF] font-bold">{t.category}</span>
                      <span className="px-2 py-0.5 rounded bg-[#132238] text-[#CBD5E1] font-mono">{t.priority}</span>
                      <span className="text-white font-bold">{t.subject}</span>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      t.status === 'RESOLVED' ? 'bg-[#10B981]/15 text-[#34D399]' : t.status === 'ESCALATED' ? 'bg-[#F43F5E]/15 text-[#FB7185]' : 'bg-[#F59E0B]/15 text-[#FBBF24]'
                    }`}>
                      {t.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#CBD5E1]">{t.description}</p>
                  <p className="text-[11px] text-[#94A3B8]">
                    Requester: {t.requester_name} ({t.requester_email}) • {t.organization_name || 'Individual'}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {!t.assigned_to && (
                      <button onClick={() => handleUpdateTicket(t.id, { assignToMe: true, status: 'IN_PROGRESS' })} className="btn-secondary text-xs py-1 px-3">
                        Assign to Me
                      </button>
                    )}
                    {t.status !== 'RESOLVED' && (
                      <button onClick={() => handleUpdateTicket(t.id, { status: 'RESOLVED', resolutionNotes: 'Resolved by Support' })} className="btn-emerald-primary text-xs py-1 px-3 font-bold">
                        Mark Resolved
                      </button>
                    )}
                    {t.status !== 'ESCALATED' && t.status !== 'RESOLVED' && (
                      <button onClick={() => handleUpdateTicket(t.id, { escalatedToAdmin: true, status: 'ESCALATED' })} className="btn-secondary text-xs py-1 px-3 text-[#FB7185] border-[#F43F5E]/30">
                        Escalate to Admin
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'lookup' && (
        <div className="space-y-4">
          <form onSubmit={handleLookup} className="flex gap-2 max-w-lg">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                placeholder="Search users by name or email..."
                className="input-field pl-9 text-xs w-full py-2"
              />
            </div>
            <button type="submit" className="btn-emerald-primary text-xs py-2 px-4 font-bold">Lookup</button>
          </form>

          {lookupUsers.length > 0 && (
            <div className="dashboard-card p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase text-[#38BDF8] flex items-center gap-1.5"><UserCheck size={14} /> Users ({lookupUsers.length})</h3>
              {lookupUsers.map(u => (
                <div key={u.id} className="p-3 rounded-xl bg-[#0B111D] border border-[#1F304E] flex flex-wrap justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-white">{u.name}</span> <span className="text-[#94A3B8]">({u.email})</span>
                    <p className="text-[11px] text-[#64748B]">{u.account_type} • {u.role} • {u.organization_name || 'Personal'}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[#132238] text-[#34D399] font-mono h-fit">{u.approval_status}</span>
                </div>
              ))}
            </div>
          )}

          {colleges.length > 0 && (
            <div className="dashboard-card p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase text-[#2DD4BF] flex items-center gap-1.5"><Building2 size={14} /> Registered Colleges ({colleges.length})</h3>
              {colleges.map(c => (
                <div key={c.id} className="p-3 rounded-xl bg-[#0B111D] border border-[#1F304E] flex justify-between text-xs">
                  <span className="font-bold text-white">{c.name} ({c.code})</span>
                  <span className="text-[#94A3B8]">{c.students_count || 0} Students</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'kb' && (
        <div className="dashboard-card p-6 space-y-3 text-xs text-[#CBD5E1]">
          <h3 className="text-sm font-bold text-white flex items-center gap-2"><CheckCircle2 size={16} className="text-[#2DD4BF]" /> QUBEIX Support Runbook</h3>
          <p><strong>1. Individual vs Institutional Login:</strong> Users with both accounts must select the matching tab on /login or use the Workspace Switcher in the top-right profile menu.</p>
          <p><strong>2. Pending Institutional Approval:</strong> New institutional accounts require approval from their Organization Admin or Instructor before login succeeds.</p>
          <p><strong>3. PIN Joining Issues:</strong> Verify the student is logged into the Institutional account belonging to the same college as the live session.</p>
          <p><strong>4. Mark / Answer Key Policy:</strong> Support agents never alter grades or view quiz answer keys; escalate grading disputes to the course Instructor or HOD.</p>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav aria-label="Support mobile navigation" className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#0B1628]/95 backdrop-blur border-t border-[#1E304D] grid grid-cols-5">
        {[
          { id: 'inbox', label: 'Inbox', icon: LifeBuoy },
          { id: 'mine', label: 'Assigned', icon: UserCheck },
          { id: 'escalations', label: 'Escalated', icon: AlertTriangle },
          { id: 'lookup', label: 'Lookup', icon: Search },
          { id: 'kb', label: 'Runbook', icon: CheckCircle2 }
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-bold ${active ? 'text-[#34D399]' : 'text-[#94A3B8]'}`}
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
