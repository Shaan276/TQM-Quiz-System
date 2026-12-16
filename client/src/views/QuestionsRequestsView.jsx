import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { MessageSquare, CheckCircle2, AlertTriangle, Send } from 'lucide-react';

export default function QuestionsRequestsView() {
  const { accessToken, user } = useAuth();
  const [requests, setRequests] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [quizzes, setQuizzes] = useState([]);
  const [quizQuestions, setQuizQuestions] = useState([]);
  const [form, setForm] = useState({
    quizId: '',
    questionId: 'general',
    requestType: 'CLARIFICATION',
    challengeReason: '',
    studentNote: ''
  });
  const [replyTextMap, setReplyTextMap] = useState({});
  const [msg, setMsg] = useState('');

  const role = (user?.role || '').toUpperCase();
  const isTeacher = role === 'TEACHER' || role === 'CREATOR' || role === 'ORG_ADMIN' || role === 'SUPER_ADMIN';

  const fetchRequests = async () => {
    setLoading(true);
    try {
      const endpoint = isTeacher ? '/api/v1/challenges/teacher' : '/api/v1/challenges/my';
      const [rRes, qRes, tRes] = await Promise.all([
        fetch(endpoint, { headers: { Authorization: `Bearer ${accessToken}` } }),
        !isTeacher ? fetch('/api/v1/quizzes/discover', { headers: { Authorization: `Bearer ${accessToken}` } }) : Promise.resolve(null),
        !isTeacher ? fetch('/api/v1/support-tickets', { headers: { Authorization: `Bearer ${accessToken}` } }) : Promise.resolve(null)
      ]);
      const rData = await rRes.json();
      if (rData.success) setRequests(rData.data.challenges || []);
      if (tRes) {
        const tData = await tRes.json().catch(() => null);
        if (tData?.success) setTickets(tData.data.tickets || []);
      }
      if (qRes) {
        const qData = await qRes.json().catch(() => null);
        if (qData?.success) {
          const list = qData.data.quizzes || [];
          setQuizzes(list);
          if (list[0] && !form.quizId) {
            setForm(p => ({ ...p, quizId: list[0].id }));
          }
        }
      }
    } catch {}
    finally { setLoading(false); }
  };

  useEffect(() => {
    if (accessToken) fetchRequests();
  }, [accessToken, isTeacher]);

  useEffect(() => {
    if (!accessToken || isTeacher || !form.quizId || form.quizId === 'CUSTOM') {
      setQuizQuestions([]);
      return;
    }
    fetch(`/api/v1/challenges/quiz-questions/${form.quizId}`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    })
      .then(r => r.json())
      .then(d => {
        if (d.success) setQuizQuestions(d.data.questions || []);
      })
      .catch(() => setQuizQuestions([]));
  }, [accessToken, isTeacher, form.quizId]);

  const handleSubmitRequest = async (e) => {
    e.preventDefault();
    if (!form.challengeReason.trim()) return;
    setMsg('');

    // Custom / General request (no quiz selected or CUSTOM selected) -> submit as support/custom inquiry
    if (!form.quizId || form.quizId === 'CUSTOM') {
      const res = await fetch('/api/v1/support-tickets', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'TECHNICAL',
          priority: 'MEDIUM',
          subject: form.challengeReason.trim(),
          description: form.studentNote.trim() || form.challengeReason.trim()
        })
      });
      const data = await res.json();
      if (data.success) {
        setMsg('Custom request submitted successfully.');
        setForm(p => ({ ...p, challengeReason: '', studentNote: '' }));
        fetchRequests();
      } else {
        setMsg(data.error?.message || 'Unable to submit custom request.');
      }
      return;
    }

    const res = await fetch('/api/v1/challenges', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    });
    const data = await res.json();
    if (data.success) {
      setMsg('Question request submitted to instructor.');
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
          {isTeacher ? 'Student Question Reports & Clarification Requests' : 'Questions & Custom Requests'}
        </h1>
        <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
          {isTeacher
            ? 'Review student-reported question issues, ambiguity flags, and clarification requests.'
            : 'Ask a question or request clarification regarding any assessment question, or submit a custom request.'}
        </p>
      </div>

      {!isTeacher && (
        <form onSubmit={handleSubmitRequest} className="dashboard-card p-5 space-y-3 border border-[#1E2D4A]">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#34D399]">Ask a Question or Submit Custom Request</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={form.quizId}
              onChange={(e) => setForm(p => ({ ...p, quizId: e.target.value, questionId: 'general' }))}
              className="input-field text-xs py-2"
            >
              {quizzes.map(q => <option key={q.id} value={q.id}>{q.title}</option>)}
              <option value="CUSTOM">Custom / General Request (Support &amp; Admin)</option>
            </select>

            {form.quizId && form.quizId !== 'CUSTOM' && (
              <select
                value={form.questionId}
                onChange={(e) => setForm(p => ({ ...p, questionId: e.target.value }))}
                className="input-field text-xs py-2"
              >
                <option value="general">Entire Assessment / General Question</option>
                {quizQuestions.map((qq, idx) => (
                  <option key={qq.id} value={qq.id}>
                    Q{idx + 1}: {(qq.question_text || '').slice(0, 55)}{(qq.question_text || '').length > 55 ? '...' : ''}
                  </option>
                ))}
              </select>
            )}

            <select
              value={form.requestType}
              onChange={(e) => setForm(p => ({ ...p, requestType: e.target.value }))}
              className="input-field text-xs py-2"
            >
              <option value="CLARIFICATION">Ask Question / Clarification</option>
              <option value="INCORRECT_QUESTION">Report Incorrect / Ambiguous Question</option>
            </select>
          </div>
          <input
            type="text"
            placeholder="Your question or request summary (e.g. Please clarify Q2 options)"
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
      ) : requests.length === 0 && tickets.length === 0 ? (
        <div className="dashboard-card p-12 text-center space-y-2 border-dashed border-[#1F304E]">
          <CheckCircle2 size={32} className="text-[#34D399] mx-auto" />
          <p className="text-sm font-bold text-white">No Open Requests</p>
          <p className="text-xs text-[#94A3B8]">Question reports, clarification inquiries, and custom requests will appear here.</p>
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
              {r.question_text && (
                <p className="text-xs text-[#94A3B8] italic">Question: {r.question_text}</p>
              )}
              <p className="text-sm font-semibold text-white flex items-center gap-2">
                <AlertTriangle size={14} className="text-[#FBBF24]" />
                {r.challenge_reason}
              </p>
              {r.student_note && <p className="text-xs text-[#94A3B8]">{r.student_note}</p>}
              {(r.teacher_response || r.teacher_feedback || r.resolution_note) && (
                <div className="p-3 rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 text-xs text-[#34D399]">
                  Response: {r.teacher_response || r.teacher_feedback || r.resolution_note}
                </div>
              )}
              {isTeacher && r.status === 'PENDING' && (
                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <input
                    type="text"
                    placeholder="Write clarification response to student..."
                    value={replyTextMap[r.id] || ''}
                    onChange={(e) => setReplyTextMap(p => ({ ...p, [r.id]: e.target.value }))}
                    className="input-field text-xs flex-1 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const text = (replyTextMap[r.id] || '').trim();
                      if (!text) return;
                      const res = await fetch(`/api/v1/challenges/${r.id}/respond`, {
                        method: 'POST',
                        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                        body: JSON.stringify({ teacherResponse: text })
                      });
                      const data = await res.json();
                      if (data.success) {
                        setReplyTextMap(p => ({ ...p, [r.id]: '' }));
                        fetchRequests();
                      }
                    }}
                    className="btn-emerald-primary text-xs py-1.5 px-3 font-bold shrink-0"
                  >
                    Send Response
                  </button>
                </div>
              )}
            </div>
          ))}

          {tickets.map((t) => (
            <div key={t.id} className="dashboard-card p-5 border border-[#1E2D4A] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2 py-0.5 rounded bg-[#14B8A6]/15 text-[#2DD4BF] font-bold">CUSTOM REQUEST</span>
                  <span className="text-white font-bold">{t.subject}</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#F59E0B]/15 text-[#FBBF24]">
                  {t.status}
                </span>
              </div>
              <p className="text-xs text-[#94A3B8]">{t.description}</p>
              {t.resolution_notes && (
                <div className="p-3 rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 text-xs text-[#34D399]">
                  Response: {t.resolution_notes}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
