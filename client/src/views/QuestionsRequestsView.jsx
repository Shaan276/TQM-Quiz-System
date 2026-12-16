import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { MessageSquare, CheckCircle2, AlertTriangle, Send } from 'lucide-react';

export default function QuestionsRequestsView() {
  const { accessToken, user } = useAuth();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [quizzes, setQuizzes] = useState([]);
  const [form, setForm] = useState({ quizId: '', questionId: 'general', requestType: 'CLARIFICATION', challengeReason: '', studentNote: '' });
  const [msg, setMsg] = useState('');

  const role = (user?.role || '').toUpperCase();
  const isTeacher = role === 'TEACHER' || role === 'CREATOR' || role === 'ORG_ADMIN' || role === 'SUPER_ADMIN';

  const fetchRequests = async () => {
    setLoading(true);
    try {
      const endpoint = isTeacher ? '/api/v1/challenges/teacher' : '/api/v1/challenges/my';
      const [rRes, qRes] = await Promise.all([
        fetch(endpoint, { headers: { Authorization: `Bearer ${accessToken}` } }),
        !isTeacher ? fetch('/api/v1/quizzes/discover', { headers: { Authorization: `Bearer ${accessToken}` } }) : Promise.resolve(null)
      ]);
      const rData = await rRes.json();
      if (rData.success) setRequests(rData.data.challenges || []);
      if (qRes) {
        const qData = await qRes.json().catch(() => null);
        if (qData?.success) {
          setQuizzes(qData.data.quizzes || []);
          if (qData.data.quizzes?.[0] && !form.quizId) {
            setForm(p => ({ ...p, quizId: qData.data.quizzes[0].id }));
          }
        }
      }
    } catch {}
    finally { setLoading(false); }
  };

  useEffect(() => {
    if (accessToken) fetchRequests();
  }, [accessToken, isTeacher]);

  const handleSubmitRequest = async (e) => {
    e.preventDefault();
    if (!form.quizId || !form.challengeReason.trim()) return;
    const res = await fetch('/api/v1/challenges', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    });
    const data = await res.json();
    if (data.success) {
      setMsg('Request submitted to instructor.');
      setForm(p => ({ ...p, challengeReason: '', studentNote: '' }));
      fetchRequests();
    } else {
      setMsg(data.error?.message || 'Unable to submit request.');
    }
  };

  return (
    <div className="w-full max-w-[1400px] mx-auto space-y-6 pb-16">
      <div className="pb-5 border-b border-[#1E2D4A]">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-3">
          <MessageSquare className="text-[#38BDF8]" size={26} />
          {isTeacher ? 'Student Question Reports & Clarification Requests' : 'Questions & Clarification Requests'}
        </h1>
        <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
          {isTeacher
            ? 'Review student-reported question issues, ambiguity flags, and clarification requests.'
            : 'Report ambiguous/incorrect questions or request topic clarification from your instructor.'}
        </p>
      </div>

      {!isTeacher && quizzes.length > 0 && (
        <form onSubmit={handleSubmitRequest} className="dashboard-card p-5 space-y-3 border border-[#1E2D4A]">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#34D399]">Submit Question Report / Clarification</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={form.quizId}
              onChange={(e) => setForm(p => ({ ...p, quizId: e.target.value }))}
              className="input-field text-xs py-2"
            >
              {quizzes.map(q => <option key={q.id} value={q.id}>{q.title}</option>)}
            </select>
            <select
              value={form.requestType}
              onChange={(e) => setForm(p => ({ ...p, requestType: e.target.value }))}
              className="input-field text-xs py-2"
            >
              <option value="CLARIFICATION">Request Clarification</option>
              <option value="INCORRECT_QUESTION">Report Incorrect / Ambiguous Question</option>
            </select>
          </div>
          <input
            type="text"
            placeholder="Summary (e.g. Question 4 wording is ambiguous)"
            value={form.challengeReason}
            onChange={(e) => setForm(p => ({ ...p, challengeReason: e.target.value }))}
            className="input-field text-xs w-full py-2"
            required
          />
          <textarea
            rows={2}
            placeholder="Additional context or details..."
            value={form.studentNote}
            onChange={(e) => setForm(p => ({ ...p, studentNote: e.target.value }))}
            className="input-field text-xs w-full py-2"
          />
          {msg && <p className="text-xs text-[#34D399] font-semibold">{msg}</p>}
          <div className="flex justify-end">
            <button type="submit" className="btn-emerald-primary text-xs py-2 px-4 font-bold flex items-center gap-1.5">
              <Send size={13} /> Submit Request
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="py-12 text-center text-xs text-[#94A3B8] font-mono">Loading requests...</div>
      ) : requests.length === 0 ? (
        <div className="dashboard-card p-12 text-center space-y-2 border-dashed border-[#1F304E]">
          <CheckCircle2 size={32} className="text-[#34D399] mx-auto" />
          <p className="text-sm font-bold text-white">No Open Requests</p>
          <p className="text-xs text-[#94A3B8]">Question reports and clarification requests will appear here.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((r) => (
            <div key={r.id} className="dashboard-card p-5 border border-[#1E2D4A] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2 py-0.5 rounded bg-[#38BDF8]/15 text-[#38BDF8] font-bold">{r.request_type || 'INCORRECT_QUESTION'}</span>
                  <span className="text-white font-bold">{r.quiz_title}</span>
                  {r.student_name && <span className="text-[#94A3B8]">by {r.student_name}</span>}
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                  r.status === 'APPROVED' || r.status === 'RESOLVED' ? 'bg-[#10B981]/15 text-[#34D399]' : 'bg-[#F59E0B]/15 text-[#FBBF24]'
                }`}>
                  {r.status}
                </span>
              </div>
              <p className="text-sm font-semibold text-white flex items-center gap-2">
                <AlertTriangle size={14} className="text-[#FBBF24]" />
                {r.challenge_reason}
              </p>
              {r.student_note && <p className="text-xs text-[#94A3B8]">{r.student_note}</p>}
              {(r.teacher_response || r.resolution_note) && (
                <div className="p-3 rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 text-xs text-[#34D399]">
                  Response: {r.teacher_response || r.resolution_note}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
