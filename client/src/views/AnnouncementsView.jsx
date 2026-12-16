import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Megaphone, Plus, Trash2 } from 'lucide-react';

export default function AnnouncementsView() {
  const { accessToken, user } = useAuth();
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: '', body: '', audienceRole: 'ALL', isGlobal: false });

  const role = (user?.role || '').toUpperCase();
  const canPublish = ['ORG_ADMIN', 'HOD', 'SUPER_ADMIN', 'ADMIN'].includes(role);

  const fetchAnnouncements = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/announcements', {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) setAnnouncements(data.data.announcements || []);
    } catch {}
    finally { setLoading(false); }
  };

  useEffect(() => {
    if (accessToken) fetchAnnouncements();
  }, [accessToken]);

  const handlePublish = async (e) => {
    e.preventDefault();
    const res = await fetch('/api/v1/announcements', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    });
    const data = await res.json();
    if (data.success) {
      setShowForm(false);
      setForm({ title: '', body: '', audienceRole: 'ALL', isGlobal: false });
      fetchAnnouncements();
    }
  };

  const handleDelete = async (id) => {
    await fetch(`/api/v1/announcements/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    setAnnouncements(prev => prev.filter(a => a.id !== id));
  };

  return (
    <div className="w-full max-w-[1400px] mx-auto space-y-6 pb-16">
      <div className="pb-5 border-b border-[#1E2D4A] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-3">
            <Megaphone className="text-[#FBBF24]" size={26} />
            Announcements
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
            Official institutional notices and system-wide assessment announcements.
          </p>
        </div>
        {canPublish && (
          <button
            type="button"
            onClick={() => setShowForm(v => !v)}
            className="btn-emerald-primary text-xs py-2 px-4 font-bold flex items-center gap-1.5 shrink-0"
          >
            <Plus size={14} /> New Announcement
          </button>
        )}
      </div>

      {canPublish && showForm && (
        <form onSubmit={handlePublish} className="dashboard-card p-5 space-y-3 border border-[#F59E0B]/30">
          <input
            type="text"
            placeholder="Announcement Title"
            value={form.title}
            onChange={(e) => setForm(p => ({ ...p, title: e.target.value }))}
            className="input-field text-xs w-full py-2"
            required
          />
          <textarea
            rows={3}
            placeholder="Announcement details..."
            value={form.body}
            onChange={(e) => setForm(p => ({ ...p, body: e.target.value }))}
            className="input-field text-xs w-full py-2"
            required
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <select
                value={form.audienceRole}
                onChange={(e) => setForm(p => ({ ...p, audienceRole: e.target.value }))}
                className="input-field text-xs py-1.5"
              >
                <option value="ALL">All Members</option>
                <option value="STUDENT">Students Only</option>
                <option value="TEACHER">Teachers Only</option>
              </select>
              {role === 'SUPER_ADMIN' && (
                <label className="flex items-center gap-1.5 text-xs text-[#CBD5E1]">
                  <input
                    type="checkbox"
                    checked={form.isGlobal}
                    onChange={(e) => setForm(p => ({ ...p, isGlobal: e.target.checked }))}
                  />
                  Global Platform Announcement
                </label>
              )}
            </div>
            <button type="submit" className="btn-emerald-primary text-xs py-2 px-5 font-bold">Publish</button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="py-12 text-center text-xs text-[#94A3B8] font-mono">Loading announcements...</div>
      ) : announcements.length === 0 ? (
        <div className="dashboard-card p-12 text-center space-y-2 border-dashed border-[#1F304E]">
          <Megaphone size={32} className="text-[#64748B] mx-auto" />
          <p className="text-sm font-bold text-white">No Announcements Yet</p>
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => (
            <div key={a.id} className="dashboard-card p-5 border border-[#1E2D4A] flex items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-[#F59E0B]/15 text-[#FBBF24] font-bold">
                    {a.is_global ? 'SYSTEM' : (a.organization_name || 'INSTITUTION')}
                  </span>
                  <span className="text-[#64748B]">{new Date(a.created_at).toLocaleDateString()}</span>
                </div>
                <h3 className="text-base font-bold text-white">{a.title}</h3>
                <p className="text-xs text-[#CBD5E1] leading-relaxed">{a.body}</p>
                <p className="text-[11px] text-[#64748B]">Posted by {a.author_name}</p>
              </div>
              {['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(role) && (
                <button onClick={() => handleDelete(a.id)} className="p-2 text-[#94A3B8] hover:text-[#FB7185]">
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
