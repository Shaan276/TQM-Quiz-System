import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { PlusCircle, FolderKanban, ArrowRight, Clock, Layers } from 'lucide-react';

export default function QuizStudioLauncherView({ onOpenStudio, onBack }) {
  const { accessToken } = useAuth();
  const [quizzes, setQuizzes] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    title: '',
    description: '',
    category: 'TQM (Total Quality Management)',
    difficulty: 'MEDIUM',
    timeLimitMin: 15,
    shuffleQuestions: false,
    shuffleOptions: false
  });

  useEffect(() => {
    if (!accessToken) return;
    setLoading(true);
    fetch('/api/v1/quizzes/subjects', {
      headers: { Authorization: `Bearer ${accessToken}` }
    })
      .then(r => r.json())
      .then(d => {
        if (d.success && Array.isArray(d.data?.subjects)) {
          setSubjects(d.data.subjects);
        }
      })
      .catch(() => {});

    fetch('/api/v1/quizzes?limit=20', {
      headers: { Authorization: `Bearer ${accessToken}` }
    })
      .then(r => r.json())
      .then(d => {
        if (d.success) setQuizzes(d.data?.quizzes || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [accessToken]);

  const handleCreateAndOpen = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setError('Please enter a quiz title.');
      return;
    }
    if (!form.description.trim()) {
      setError('Please enter a short quiz description.');
      return;
    }
    setCreating(true);
    setError('');
    try {
      const res = await fetch('/api/v1/quizzes', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          title: form.title.trim(),
          description: form.description.trim(),
          category: form.category.trim() || 'General',
          difficulty: form.difficulty,
          timeLimitSec: (Number(form.timeLimitMin) || 0) * 60,
          shuffleQuestions: form.shuffleQuestions,
          shuffleOptions: form.shuffleOptions
        })
      });
      const data = await res.json();
      if (data.success && data.data?.quiz?.id) {
        onOpenStudio(data.data.quiz.id);
      } else {
        setError(data.error?.message || 'Unable to create quiz');
      }
    } catch {
      setError('Network error creating quiz');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="w-full max-w-[1400px] mx-auto space-y-6 pb-16">
      <div className="pb-5 border-b border-[#1E2D4A] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#A78BFA]">Authoring Environment</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-3 mt-0.5">
            <PlusCircle className="text-[#A78BFA]" size={26} />
            Quiz Studio
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
            Create a new assessment from scratch or select an existing draft to edit questions, randomization, and publishing settings.
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="btn-secondary text-xs py-2 px-4 font-semibold shrink-0"
        >
          Back to Dashboard
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Create New Quiz Form */}
        <form onSubmit={handleCreateAndOpen} className="lg:col-span-5 dashboard-card p-6 border border-[#8B5CF6]/30 space-y-4 h-fit">
          <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <PlusCircle size={16} className="text-[#A78BFA]" />
            New Assessment
          </h2>

          {error && (
            <div className="p-3 rounded-xl bg-[#F43F5E]/10 border border-[#F43F5E]/40 text-xs text-[#FB7185]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold uppercase text-[#94A3B8] mb-1">Quiz Title</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm(p => ({ ...p, title: e.target.value }))}
              placeholder="e.g. TQM Unit 2 Statistical Process Control"
              className="input-field text-xs w-full py-2.5"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-[#94A3B8] mb-1">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm(p => ({ ...p, description: e.target.value }))}
              placeholder="Briefly describe the topics and instructions for this assessment..."
              className="input-field text-xs w-full py-2"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase text-[#94A3B8] mb-1">Subject / Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm(p => ({ ...p, category: e.target.value }))}
                className="input-field text-xs w-full py-2"
                required
              >
                {Array.from(new Set([
                  'TQM (Total Quality Management)',
                  'Computer Science',
                  'Database Management Systems',
                  'Data Structures & Algorithms',
                  'Operating Systems & Networks',
                  'Software Engineering',
                  'Web Technologies & React',
                  'Artificial Intelligence & ML',
                  'Cloud Computing & DevOps',
                  'Cyber Security',
                  'Discrete Mathematics',
                  'General Knowledge',
                  ...subjects
                ])).sort((a, b) => a.localeCompare(b)).map((subj) => (
                  <option key={subj} value={subj}>{subj}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-[#94A3B8] mb-1">Difficulty</label>
              <select
                value={form.difficulty}
                onChange={(e) => setForm(p => ({ ...p, difficulty: e.target.value }))}
                className="input-field text-xs w-full py-2"
              >
                <option value="EASY">Easy</option>
                <option value="MEDIUM">Medium</option>
                <option value="HARD">Hard</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-[#94A3B8] mb-1">Time Limit (minutes, 0 = untimed)</label>
            <input
              type="number"
              min={0}
              max={240}
              value={form.timeLimitMin}
              onChange={(e) => setForm(p => ({ ...p, timeLimitMin: e.target.value }))}
              className="input-field text-xs w-full py-2"
            />
          </div>

          <div className="space-y-2 pt-1 text-xs text-[#CBD5E1]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.shuffleQuestions}
                onChange={(e) => setForm(p => ({ ...p, shuffleQuestions: e.target.checked }))}
              />
              <span>Shuffle question order per student</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.shuffleOptions}
                onChange={(e) => setForm(p => ({ ...p, shuffleOptions: e.target.checked }))}
              />
              <span>Shuffle answer options</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full btn-emerald-primary text-xs py-2.5 font-bold flex items-center justify-center gap-2"
          >
            <span>{creating ? 'Opening Studio...' : 'Create & Open in Quiz Studio'}</span>
            <ArrowRight size={14} />
          </button>
        </form>

        {/* Right: Existing Quizzes to Open in Studio */}
        <div className="lg:col-span-7 dashboard-card p-6 border border-[#1E2D4A] space-y-4">
          <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <FolderKanban size={16} className="text-[#38BDF8]" />
            Open Existing Quiz in Studio ({quizzes.length})
          </h2>

          {loading ? (
            <div className="py-12 text-center text-xs text-[#94A3B8] font-mono">Loading your quizzes...</div>
          ) : quizzes.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#94A3B8]">
              No quizzes created yet. Use the form on the left to create your first assessment.
            </div>
          ) : (
            <div className="space-y-2.5">
              {quizzes.map((q) => (
                <div
                  key={q.id}
                  className="p-4 rounded-xl bg-[#0B111D] border border-[#1F304E] hover:border-[#A78BFA]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className={`px-2 py-0.5 rounded font-bold uppercase ${
                        q.status === 'PUBLISHED' ? 'bg-[#10B981]/15 text-[#34D399]' : 'bg-[#F59E0B]/15 text-[#FBBF24]'
                      }`}>
                        {q.status}
                      </span>
                      <span className="text-[#38BDF8] font-semibold truncate">{q.category}</span>
                    </div>
                    <p className="text-sm font-bold text-white truncate">{q.title}</p>
                    <div className="flex items-center gap-3 text-[11px] text-[#94A3B8]">
                      <span className="flex items-center gap-1"><Layers size={11} /> {q.question_count || 0} Questions</span>
                      <span className="flex items-center gap-1"><Clock size={11} /> {q.time_limit_sec > 0 ? `${Math.round(q.time_limit_sec / 60)}m` : 'Untimed'}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenStudio(q.id)}
                    className="btn-secondary text-xs py-2 px-4 font-bold text-[#A78BFA] border-[#8B5CF6]/40 hover:border-[#A78BFA] shrink-0"
                  >
                    Open Editor →
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
