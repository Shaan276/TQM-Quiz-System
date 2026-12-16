import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Bookmark, Trash2, Search, Plus } from 'lucide-react';

export default function SavedQuestionsView() {
  const { accessToken, user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [newForm, setNewForm] = useState({ subject: 'General', topic: '', questionText: '', notes: '' });

  const wsLabel = (user?.workspaceType || user?.accountType || 'INSTITUTIONAL').toUpperCase() === 'INDIVIDUAL'
    ? 'Personal Workspace Bookmarks'
    : 'Institutional Workspace Bookmarks';

  const fetchSaved = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/saved-questions?search=${encodeURIComponent(search)}`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (data.success) setItems(data.data.savedQuestions || []);
    } catch {}
    finally { setLoading(false); }
  };

  useEffect(() => {
    if (accessToken) fetchSaved();
  }, [accessToken, search]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newForm.questionText.trim()) return;
    const res = await fetch('/api/v1/saved-questions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(newForm)
    });
    const data = await res.json();
    if (data.success) {
      setShowAdd(false);
      setNewForm({ subject: 'General', topic: '', questionText: '', notes: '' });
      fetchSaved();
    }
  };

  const handleRemove = async (id) => {
    await fetch(`/api/v1/saved-questions/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    setItems(prev => prev.filter(i => i.id !== id));
  };

  return (
    <div className="w-full max-w-[1400px] mx-auto space-y-6 pb-16">
      <div className="pb-5 border-b border-[#1E2D4A] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-3">
            <Bookmark className="text-[#38BDF8]" size={26} />
            Saved Questions
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
            {wsLabel} — strictly isolated to your active workspace.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(v => !v)}
          className="btn-emerald-primary text-xs py-2 px-4 font-bold flex items-center gap-1.5 shrink-0"
        >
          <Plus size={14} />
          Bookmark Question
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="dashboard-card p-5 space-y-3 border border-[#38BDF8]/30">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Subject (e.g. TQM)"
              value={newForm.subject}
              onChange={(e) => setNewForm(p => ({ ...p, subject: e.target.value }))}
              className="input-field text-xs py-2"
            />
            <input
              type="text"
              placeholder="Topic (optional)"
              value={newForm.topic}
              onChange={(e) => setNewForm(p => ({ ...p, topic: e.target.value }))}
              className="input-field text-xs py-2"
            />
          </div>
          <textarea
            rows={2}
            placeholder="Question text to bookmark..."
            value={newForm.questionText}
            onChange={(e) => setNewForm(p => ({ ...p, questionText: e.target.value }))}
            className="input-field text-xs w-full py-2"
            required
          />
          <input
            type="text"
            placeholder="Personal notes (optional)"
            value={newForm.notes}
            onChange={(e) => setNewForm(p => ({ ...p, notes: e.target.value }))}
            className="input-field text-xs w-full py-2"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="btn-secondary text-xs py-1.5 px-3">Cancel</button>
            <button type="submit" className="btn-emerald-primary text-xs py-1.5 px-4 font-bold">Save Bookmark</button>
          </div>
        </form>
      )}

      <div className="relative max-w-md">
        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search saved questions or notes..."
          className="input-field pl-9 text-xs w-full py-2"
        />
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-[#94A3B8] font-mono">Loading saved questions...</div>
      ) : items.length === 0 ? (
        <div className="dashboard-card p-12 text-center space-y-2 border-dashed border-[#1F304E]">
          <Bookmark size={32} className="text-[#64748B] mx-auto" />
          <p className="text-sm font-bold text-white">No Saved Questions</p>
          <p className="text-xs text-[#94A3B8]">Bookmark important questions from assessments to review them here.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div key={item.id} className="dashboard-card p-5 border border-[#1E2D4A] flex items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-[#38BDF8]/15 text-[#38BDF8] font-bold">{item.subject}</span>
                  {item.topic && <span className="px-2 py-0.5 rounded bg-[#132238] text-[#94A3B8]">{item.topic}</span>}
                </div>
                <p className="text-sm font-semibold text-white">{item.question_text}</p>
                {item.notes && <p className="text-xs text-[#94A3B8]">Note: {item.notes}</p>}
              </div>
              <button
                type="button"
                onClick={() => handleRemove(item.id)}
                className="p-2 rounded-lg text-[#94A3B8] hover:text-[#FB7185] hover:bg-[#F43F5E]/10"
                title="Remove bookmark"
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
