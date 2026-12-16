import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Target,
  Play,
  CheckCircle2,
  XCircle,
  RotateCcw,
  BookOpen,
  ArrowRight,
  AlertCircle,
  Sparkles
} from 'lucide-react';

export default function PracticeArenaView({ setActiveRoute }) {
  const { accessToken } = useAuth();
  const [subjects, setSubjects] = useState([]);
  const [mode, setMode] = useState('topic'); // 'topic' | 'random' | 'mistakes'
  const [selectedSubject, setSelectedSubject] = useState('');
  const [topicFilter, setTopicFilter] = useState('');
  const [difficulty, setDifficulty] = useState('MIXED');
  const [questionLimit, setQuestionLimit] = useState(10);

  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [started, setStarted] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [checking, setChecking] = useState(false);
  const [sessionStats, setSessionStats] = useState({ attempted: 0, correct: 0 });
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    async function loadSubjects() {
      try {
        const res = await fetch('/api/v1/quizzes/subjects', {
          headers: { Authorization: `Bearer ${accessToken}` }
        });
        const data = await res.json();
        if (data.success && data.data?.subjects) {
          setSubjects(data.data.subjects);
        }
      } catch (err) {
        console.error(err);
      }
    }
    if (accessToken) loadSubjects();
  }, [accessToken]);

  const startPractice = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams({
        mode,
        limit: String(questionLimit)
      });
      if (selectedSubject) params.set('category', selectedSubject);
      if (topicFilter.trim()) params.set('topic', topicFilter.trim());
      if (difficulty && difficulty !== 'MIXED') params.set('difficulty', difficulty);

      const res = await fetch(`/api/v1/quizzes/practice/questions?${params.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const data = await res.json();
      if (!data.success) {
        setErrorMsg(data.error?.message || 'Unable to load practice questions');
        return;
      }
      const list = data.data?.questions || [];
      setQuestions(list);
      setCurrentIndex(0);
      setSelectedAnswer('');
      setFeedback(null);
      setSessionStats({ attempted: 0, correct: 0 });
      setStarted(true);
    } catch (err) {
      setErrorMsg('Network error starting practice session');
    } finally {
      setLoading(false);
    }
  };

  const handleCheckAnswer = async () => {
    const q = questions[currentIndex];
    if (!q || !selectedAnswer.trim()) return;
    setChecking(true);
    try {
      const res = await fetch('/api/v1/quizzes/practice/check', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ itemId: q.id, answer: selectedAnswer })
      });
      const data = await res.json();
      if (data.success) {
        setFeedback(data.data);
        setSessionStats((prev) => ({
          attempted: prev.attempted + 1,
          correct: prev.correct + (data.data.isCorrect ? 1 : 0)
        }));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setChecking(false);
    }
  };

  const handleNext = () => {
    setSelectedAnswer('');
    setFeedback(null);
    setCurrentIndex((prev) => prev + 1);
  };

  const currentQuestion = questions[currentIndex];
  const isFinished = started && questions.length > 0 && currentIndex >= questions.length;

  return (
    <div className="w-full max-w-[1400px] mx-auto space-y-6 pb-16">
      <div className="pb-5 border-b border-[#1E2D4A] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight flex items-center gap-3">
            <Target className="text-[#34D399]" size={26} />
            Practice Arena
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
            Independent self-practice from authorized practice banks and released mistakes. Does not affect formal assessment grades.
          </p>
        </div>
        <button
          onClick={() => setActiveRoute('learner-dashboard')}
          className="btn-secondary text-xs py-2 px-4 font-semibold shrink-0"
        >
          Back to Assessment Hub
        </button>
      </div>

      {!started ? (
        <div className="dashboard-card p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { id: 'topic', title: 'Topic & Subject Practice', desc: 'Focus on specific subjects, topics, or difficulty levels.' },
              { id: 'random', title: 'Mixed Practice', desc: 'Randomized set across authorized practice questions.' },
              { id: 'mistakes', title: 'Retry Mistakes', desc: 'Practice questions from your released Mistake Notebook.' }
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`text-left p-4 rounded-xl border transition-all ${
                  mode === m.id
                    ? 'bg-[#10B981]/15 border-[#34D399] text-white'
                    : 'bg-[#0B111D] border-[#1F304E] text-[#94A3B8] hover:border-[#38BDF8]/40'
                }`}
              >
                <p className="text-sm font-bold text-white">{m.title}</p>
                <p className="text-xs text-[#94A3B8] mt-1">{m.desc}</p>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] mb-1.5">Subject</label>
              <select
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#0B111D] border border-[#1F304E] text-xs text-white outline-none focus:border-[#34D399]"
              >
                <option value="">All Subjects</option>
                {subjects.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] mb-1.5">Topic (Optional)</label>
              <input
                type="text"
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
                disabled={mode === 'mistakes'}
                placeholder="e.g. PDCA, Six Sigma"
                className="w-full px-3 py-2.5 rounded-xl bg-[#0B111D] border border-[#1F304E] text-xs text-white outline-none focus:border-[#34D399] disabled:opacity-50"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] mb-1.5">Difficulty</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                disabled={mode === 'mistakes'}
                className="w-full px-3 py-2.5 rounded-xl bg-[#0B111D] border border-[#1F304E] text-xs text-white outline-none focus:border-[#34D399] disabled:opacity-50"
              >
                <option value="MIXED">Mixed Difficulty</option>
                <option value="EASY">Easy</option>
                <option value="MEDIUM">Moderate</option>
                <option value="HARD">Difficult</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] mb-1.5">Questions</label>
              <select
                value={questionLimit}
                onChange={(e) => setQuestionLimit(Number(e.target.value))}
                className="w-full px-3 py-2.5 rounded-xl bg-[#0B111D] border border-[#1F304E] text-xs text-white outline-none focus:border-[#34D399]"
              >
                {[5, 10, 15, 20].map((n) => (
                  <option key={n} value={n}>{n} Questions</option>
                ))}
              </select>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#F43F5E]/15 border border-[#F43F5E]/40 text-xs text-[#FB7185] flex items-center gap-2">
              <AlertCircle size={15} />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={startPractice}
              disabled={loading}
              className="btn-emerald-primary text-xs py-2.5 px-6 font-bold flex items-center gap-2"
            >
              <Play size={14} />
              {loading ? 'Preparing Practice Set...' : 'Start Practice Session'}
            </button>
          </div>
        </div>
      ) : questions.length === 0 ? (
        <div className="dashboard-card p-12 text-center space-y-4">
          <BookOpen size={36} className="text-[#64748B] mx-auto" />
          <h3 className="text-base font-bold text-white">No Practice Questions Available</h3>
          <p className="text-xs text-[#94A3B8] max-w-md mx-auto">
            {mode === 'mistakes'
              ? 'You have no released mistakes matching these filters yet.'
              : 'No practice-enabled questions match your selected subject, topic, or difficulty.'}
          </p>
          <button onClick={() => setStarted(false)} className="btn-secondary text-xs py-2 px-4">
            Adjust Filters
          </button>
        </div>
      ) : isFinished ? (
        <div className="dashboard-card p-10 text-center space-y-5">
          <Sparkles size={36} className="text-[#34D399] mx-auto" />
          <h2 className="text-2xl font-extrabold text-white">Practice Session Complete</h2>
          <p className="text-sm text-[#94A3B8]">
            You answered <strong className="text-[#34D399]">{sessionStats.correct}</strong> out of{' '}
            <strong className="text-white">{sessionStats.attempted}</strong> questions correctly (
            {sessionStats.attempted > 0 ? Math.round((sessionStats.correct / sessionStats.attempted) * 100) : 0}% accuracy).
          </p>
          <div className="flex items-center justify-center gap-3">
            <button onClick={() => setStarted(false)} className="btn-secondary text-xs py-2.5 px-5 font-semibold flex items-center gap-2">
              <RotateCcw size={14} />
              New Practice Set
            </button>
            <button onClick={() => setActiveRoute('mistake-notebook')} className="btn-emerald-primary text-xs py-2.5 px-5 font-bold">
              Open Mistake Notebook
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-[#0B111D] border border-[#1E2D4A] rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#1E2D4A]">
            <div className="flex items-center gap-2.5 text-xs">
              <span className="px-2.5 py-1 rounded-md bg-[#10B981]/15 text-[#34D399] font-bold">
                Question {currentIndex + 1} of {questions.length}
              </span>
              {currentQuestion.category && (
                <span className="px-2.5 py-1 rounded-md bg-[#132238] text-[#38BDF8] font-semibold">
                  {currentQuestion.category}
                </span>
              )}
              {currentQuestion.topic && (
                <span className="px-2.5 py-1 rounded-md bg-[#132238] text-[#94A3B8]">
                  {currentQuestion.topic}
                </span>
              )}
            </div>
            <div className="text-xs text-[#94A3B8] font-mono">
              Accuracy: {sessionStats.correct}/{sessionStats.attempted}
            </div>
          </div>

          <div className="text-base sm:text-lg font-semibold text-white leading-relaxed">
            {currentQuestion.question_text}
          </div>

          {currentQuestion.options && currentQuestion.options.length > 0 ? (
            <div className="space-y-2.5">
              {currentQuestion.options.map((opt, idx) => {
                const value = opt.option_text;
                const isSelected = selectedAnswer === value;
                return (
                  <button
                    key={opt.id || idx}
                    type="button"
                    disabled={!!feedback}
                    onClick={() => setSelectedAnswer(value)}
                    className={`w-full text-left px-4 py-3.5 rounded-xl border text-sm flex items-center gap-3 transition-all ${
                      isSelected
                        ? 'bg-[#10B981]/15 border-[#34D399] text-white'
                        : 'bg-[#0E1626] border-[#1F304E] text-[#CBD5E1] hover:border-[#38BDF8]/40'
                    }`}
                  >
                    <span className="w-7 h-7 rounded-lg bg-[#132238] border border-[#1F304E] flex items-center justify-center text-xs font-bold text-[#94A3B8] shrink-0">
                      {opt.option_key || String.fromCharCode(65 + idx)}
                    </span>
                    <span>{opt.option_text}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <input
              type="text"
              value={selectedAnswer}
              onChange={(e) => setSelectedAnswer(e.target.value)}
              disabled={!!feedback}
              placeholder="Type your practice answer..."
              className="w-full px-4 py-3 rounded-xl bg-[#0E1626] border border-[#1F304E] text-sm text-white outline-none focus:border-[#34D399]"
            />
          )}

          {feedback && (
            <div className={`p-4 rounded-xl border text-xs space-y-1.5 ${
              feedback.isCorrect
                ? 'bg-[#10B981]/10 border-[#10B981]/40 text-[#34D399]'
                : 'bg-[#F43F5E]/10 border-[#F43F5E]/40 text-[#FB7185]'
            }`}>
              <div className="flex items-center gap-2 font-bold text-sm">
                {feedback.isCorrect ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                <span>{feedback.isCorrect ? 'Correct!' : `Incorrect — Correct answer: ${feedback.correctAnswer}`}</span>
              </div>
              {feedback.explanation && (
                <p className="text-[#CBD5E1] leading-relaxed">{feedback.explanation}</p>
              )}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStarted(false)}
              className="text-xs text-[#94A3B8] hover:text-white font-semibold"
            >
              End Practice
            </button>

            {!feedback ? (
              <button
                type="button"
                onClick={handleCheckAnswer}
                disabled={!selectedAnswer.trim() || checking}
                className="btn-emerald-primary text-xs py-2.5 px-6 font-bold"
              >
                {checking ? 'Checking...' : 'Check Answer'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleNext}
                className="btn-emerald-primary text-xs py-2.5 px-6 font-bold flex items-center gap-2"
              >
                <span>{currentIndex + 1 >= questions.length ? 'Finish Session' : 'Next Question'}</span>
                <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
