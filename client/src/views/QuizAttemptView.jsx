import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { 
  Clock, 
  CheckCircle2, 
  ChevronLeft, 
  ChevronRight, 
  Send, 
  AlertTriangle, 
  X, 
  RotateCcw,
  BookOpen,
  Award,
  HelpCircle,
  Hash,
  FileText,
  Flag,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  LayoutGrid
} from 'lucide-react';

export default function QuizAttemptView({ attemptId: initialAttemptId, quizId, onComplete, onExit }) {
  const { accessToken, refreshSession } = useAuth();

  const authFetch = async (url, options = {}) => {
    const tokenToUse = accessToken || localStorage.getItem('quiz_access_token');
    const makeOpts = (tok) => ({
      ...options,
      headers: { ...(options.headers || {}), Authorization: `Bearer ${tok}` }
    });
    let res = await fetch(url, makeOpts(tokenToUse));
    if (res.status === 401 && typeof refreshSession === 'function') {
      const freshToken = await refreshSession();
      if (freshToken) {
        res = await fetch(url, makeOpts(freshToken));
      }
    }
    return res;
  };
  const [attemptId, setAttemptId] = useState(initialAttemptId);
  const [attempt, setAttempt] = useState(null);
  const [quiz, setQuiz] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [remainingSec, setRemainingSec] = useState(null);
  const [saveStatus, setSaveStatus] = useState('saved'); // 'saving' | 'saved' | 'error'
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [flaggedQuestions, setFlaggedQuestions] = useState(new Set());
  const saveTimeoutRef = useRef(null);

  // Fullscreen & Anti-Cheat State
  const [warningCount, setWarningCount] = useState(0);
  const [isFlagged, setIsFlagged] = useState(false);
  const [violationModal, setViolationModal] = useState(null); // { action, count, isFlagged, message }
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement || document.webkitFullscreenElement));
  const violationCooldownRef = useRef(false);

  // Kahoot/Quizizz Focus Mode, Slider Timer & Sound State
  const [focusMode, setFocusMode] = useState(true); // One-question-at-a-time default
  const [showPaletteDrawer, setShowPaletteDrawer] = useState(true); // Always visible by default
  const [soundEnabled, setSoundEnabled] = useState(false); // Muted by default (opt-in)
  const [isReadingAloud, setIsReadingAloud] = useState(false);
  const [confidenceMap, setConfidenceMap] = useState({}); // { [questionId]: 'HIGH' | 'LOW' }
  const [qRemainingSec, setQRemainingSec] = useState(null);
  const audioCtxRef = useRef(null);

  const toggleReadAloud = () => {
    try {
      if (!('speechSynthesis' in window)) return;
      if (isReadingAloud) {
        window.speechSynthesis.cancel();
        setIsReadingAloud(false);
        return;
      }
      const q = questions[currentIndex];
      if (!q?.question_text) return;
      const optText = Array.isArray(q.options)
        ? q.options.map((o, i) => `Option ${o.option_key || String.fromCharCode(65 + i)}: ${o.option_text}`).join('. ')
        : '';
      const utter = new SpeechSynthesisUtterance(`${q.question_text}. ${optText}`);
      utter.rate = 0.98;
      utter.onend = () => setIsReadingAloud(false);
      utter.onerror = () => setIsReadingAloud(false);
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utter);
      setIsReadingAloud(true);
    } catch {}
  };

  const playChime = (freq = 520, duration = 0.08) => {
    if (!soundEnabled) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {}
  };

  // Helper to toggle fullscreen explicitly
  const toggleFullscreen = () => {
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } else {
        enterFullscreen();
      }
    } catch (e) {}
  };

  // Helper to enter fullscreen
  const enterFullscreen = () => {
    try {
      const el = document.documentElement;
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(() => {});
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
      }
    } catch (e) {}
  };

  // Fullscreen & Tab Switch Violation Logger
  const triggerViolation = async (violationType) => {
    if (!attemptId || violationCooldownRef.current || submitting) return;
    violationCooldownRef.current = true;
    setTimeout(() => {
      violationCooldownRef.current = false;
    }, 2000);

    try {
      const res = await fetch(`/api/v1/attempts/${attemptId}/violation`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          type: violationType,
          details: violationType === 'FULLSCREEN_EXIT' ? 'Exited fullscreen mode' : 'Switched tabs or window focus lost'
        })
      });
      const data = await res.json();
      if (data.success && data.data) {
        setWarningCount(data.data.warningCount);
        setIsFlagged(data.data.isFlagged);
        setViolationModal({
          action: data.data.action,
          count: data.data.warningCount,
          isFlagged: data.data.isFlagged,
          message: data.data.message
        });
      }
    } catch (err) {
      console.error('Failed to report violation', err);
    }
  };

  // Fullscreen & Visibility Event Listeners
  useEffect(() => {
    enterFullscreen();

    const handleFullscreenChange = () => {
      const inFullscreen = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      setIsFullscreen(inFullscreen);
      if (!inFullscreen && !submitting && !showSubmitModal) {
        // Immediately attempt to return to fullscreen (and retry on next user gesture if browser blocks ungestured call)
        enterFullscreen();
        const reenterOnGesture = () => {
          enterFullscreen();
          window.removeEventListener('pointerdown', reenterOnGesture, true);
          window.removeEventListener('keydown', reenterOnGesture, true);
        };
        window.addEventListener('pointerdown', reenterOnGesture, { capture: true, once: true });
        window.addEventListener('keydown', reenterOnGesture, { capture: true, once: true });
        triggerViolation('FULLSCREEN_EXIT');
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && !submitting && !showSubmitModal) {
        triggerViolation('TAB_SWITCH');
      }
    };

    const handleWindowBlur = () => {
      if (!submitting && !showSubmitModal) {
        triggerViolation('WINDOW_BLUR');
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [attemptId, submitting, showSubmitModal]);

  // Warn student before refreshing or closing tab during an active attempt
  useEffect(() => {
    if (!attemptId || submitting || loading || error) return;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = 'Your quiz attempt is in progress. Are you sure you want to leave?';
      return e.returnValue;
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [attemptId, submitting, loading, error]);

  // Initialize or resume attempt
  useEffect(() => {
    async function initAttempt() {
      setLoading(true);
      setError(null);
      try {
        let endpoint = '';
        let options = {
          headers: { 'Authorization': `Bearer ${accessToken}` }
        };

        if (attemptId) {
          endpoint = `/api/v1/attempts/${attemptId}`;
          const res = await authFetch(endpoint, options);
          const data = await res.json();
          if (!data.success) throw new Error(data.error?.message || 'Failed to load attempt');
          
          setAttempt(data.data.attempt);
          setQuiz(data.data.quiz);
          setQuestions(data.data.questions || []);
          setAnswers(data.data.savedAnswers || {});
          if (data.data.flaggedQuestionIds) {
            setFlaggedQuestions(new Set(data.data.flaggedQuestionIds));
          } else if (data.data.attempt?.flaggedQuestionIds) {
            setFlaggedQuestions(new Set(data.data.attempt.flaggedQuestionIds));
          }
          if (data.data.attempt.remainingSeconds !== null) {
            setRemainingSec(data.data.attempt.remainingSeconds);
          }
          if (data.data.attempt?.warningCount !== undefined) {
            setWarningCount(data.data.attempt.warningCount);
          }
          if (data.data.attempt?.isFlagged !== undefined) {
            setIsFlagged(data.data.attempt.isFlagged);
          }
        } else if (quizId) {
          endpoint = `/api/v1/attempts/start`;
          options.method = 'POST';
          options.headers['Content-Type'] = 'application/json';
          options.body = JSON.stringify({ quizId });

          const res = await authFetch(endpoint, options);
          const data = await res.json();
          if (!data.success) throw new Error(data.error?.message || 'Failed to start quiz attempt');

          setAttemptId(data.data.attemptId);
          setQuiz(data.data.quiz);
          setQuestions(data.data.questions || []);
          setAnswers(data.data.savedAnswers || {});
          if (data.data.flaggedQuestionIds) {
            setFlaggedQuestions(new Set(data.data.flaggedQuestionIds));
          }
          if (data.data.remainingSeconds !== null) {
            setRemainingSec(data.data.remainingSeconds);
          }
        }
      } catch (err) {
        try {
          sessionStorage.removeItem('quiz_active_attempt_id');
          sessionStorage.removeItem('quiz_active_attempt_quiz_id');
        } catch (e) {}
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    if (accessToken) {
      initAttempt();
    }
  }, [attemptId, quizId, accessToken]);

  // Authoritative countdown timer
  useEffect(() => {
    if (remainingSec === null || remainingSec <= 0) return;

    const timer = setInterval(() => {
      setRemainingSec(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          // Auto-submit on time expiration
          handleAutoSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [remainingSec]);

  // Per-question slider timer reset & tick (must stay above early returns)
  useEffect(() => {
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch {}
    setIsReadingAloud(false);
    const activeQ = questions[currentIndex];
    const qLimit = Number(activeQ?.time_limit_sec) || 0;
    if (qLimit > 0) {
      setQRemainingSec(qLimit);
    } else {
      setQRemainingSec(null);
    }
  }, [currentIndex, questions]);

  useEffect(() => {
    if (qRemainingSec === null || qRemainingSec <= 0 || submitting || showSubmitModal) return;
    const t = setInterval(() => {
      setQRemainingSec(prev => {
        if (prev === null || prev <= 1) return 0;
        if (prev <= 6) playChime(660, 0.05);
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [qRemainingSec !== null && qRemainingSec > 0, submitting, showSubmitModal, soundEnabled]);

  // Auto-advance (or auto-submit on last question) when a timed question's timer hits 0
  useEffect(() => {
    if (loading || submitting || showSubmitModal) return;
    const activeQ = questions[currentIndex];
    const qLimit = Number(activeQ?.time_limit_sec) || 0;
    if (qLimit > 0 && qRemainingSec === 0) {
      if (currentIndex < questions.length - 1) {
        setCurrentIndex(prev => prev + 1);
      } else if (questions.length > 0) {
        performSubmit();
      }
    }
  }, [qRemainingSec, currentIndex, questions, loading, submitting, showSubmitModal]);

  // Keyboard shortcuts: 1-4 / A-D toggle/select options (Single, True/False, Multi), Enter next, F toggle flag
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || showSubmitModal || violationModal) return;
      const activeQ = questions[currentIndex];
      if (!activeQ?.id) return;

      const key = e.key.toLowerCase();
      const qType = (activeQ.question_type || '').toLowerCase();
      if (['mcq_single', 'true_false', 'mcq_multi'].includes(qType) && Array.isArray(activeQ.options)) {
        const idxMap = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 };
        const optIdx = idxMap[key];
        if (optIdx !== undefined && activeQ.options[optIdx]) {
          e.preventDefault();
          const optId = activeQ.options[optIdx].id;
          if (qType === 'mcq_multi') {
            const currentArr = Array.isArray(answers[activeQ.id]) ? answers[activeQ.id] : [];
            const exists = currentArr.includes(optId);
            const nextArr = exists ? currentArr.filter(x => x !== optId) : [...currentArr, optId];
            handleAnswerChange(activeQ.id, nextArr);
          } else {
            const currentVal = answers[activeQ.id];
            if (currentVal === optId) {
              handleClearAnswer(activeQ.id);
            } else {
              handleAnswerChange(activeQ.id, optId);
            }
          }
          playChime(580, 0.06);
          return;
        }
      }
      if (key === 'enter' && currentIndex < questions.length - 1) {
        e.preventDefault();
        if (activeQ?.id) persistAnswerToServer(activeQ.id, answers[activeQ.id] ?? '');
        setCurrentIndex(prev => prev + 1);
        playChime(480, 0.06);
      } else if (key === 'f' && quiz?.allow_flagging !== 0) {
        e.preventDefault();
        handleToggleFlag(activeQ.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [questions, currentIndex, answers, flaggedQuestions, showSubmitModal, violationModal, quiz, soundEnabled]);

  // Debounced autosave (passes quizId for stateless serverless recovery)
  const persistAnswerToServer = async (qId, ansVal) => {
    if (!attemptId) return;
    setSaveStatus('saving');
    try {
      const res = await authFetch(`/api/v1/attempts/${attemptId}/answers`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          quizId: quiz?.id || quizId,
          answers: [{ questionId: qId, answer: ansVal }]
        })
      });
      const data = await res.json();
      if (data.success) {
        setSaveStatus('saved');
      } else {
        setSaveStatus('error');
      }
    } catch (err) {
      setSaveStatus('error');
    }
  };

  const handleAnswerChange = (questionId, value) => {
    setAnswers(prev => ({
      ...prev,
      [questionId]: value
    }));

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(() => {
      persistAnswerToServer(questionId, value);
    }, 400);
  };

  const handleClearAnswer = (questionId) => {
    setAnswers(prev => {
      const copy = { ...prev };
      delete copy[questionId];
      return copy;
    });
    persistAnswerToServer(questionId, '');
  };

  const handleToggleFlag = async (qId) => {
    if (!qId) return;
    const isCurrentlyFlagged = flaggedQuestions.has(qId);
    const nextSet = new Set(flaggedQuestions);
    if (isCurrentlyFlagged) {
      nextSet.delete(qId);
    } else {
      nextSet.add(qId);
    }
    setFlaggedQuestions(nextSet);

    if (attemptId) {
      try {
        await authFetch(`/api/v1/attempts/${attemptId}/flag`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ questionId: qId, flagged: !isCurrentlyFlagged })
        });
      } catch (err) {
        console.error('Failed to toggle flag', err);
      }
    }
  };

  const handleAutoSubmit = async () => {
    await performSubmit();
  };

  const performSubmit = async () => {
    if (submitting || !attemptId) return;
    setSubmitting(true);
    try {
      // Format answers as array
      const answerPayload = Object.entries(answers).map(([qId, ans]) => ({
        questionId: qId,
        answer: ans
      }));

      const res = await authFetch(`/api/v1/attempts/${attemptId}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          quizId: quiz?.id || quizId,
          answers: answerPayload
        })
      });

      const data = await res.json();
      if (data.success) {
        onComplete(attemptId);
      } else {
        alert(data.error?.message || 'Submission error');
      }
    } catch (err) {
      alert('Network error submitting quiz. Please try again.');
    } finally {
      setSubmitting(false);
      setShowSubmitModal(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[500px] flex items-center justify-center text-white text-xs font-mono">
        <div className="flex items-center gap-3">
          <span className="w-3 h-3 rounded-full bg-[#10B981] animate-ping" />
          Preparing quiz environment...
        </div>
      </div>
    );
  }

  if (error) {
    const isMaxAttempts = /maximum allowed attempts|max.*attempt/i.test(String(error));
    if (isMaxAttempts && typeof onExit === 'function') {
      sessionStorage.setItem('qubeix_dashboard_toast', String(error));
      setTimeout(() => onExit(), 0);
      return null;
    }
    return (
      <div className="max-w-xl mx-auto dashboard-card p-8 text-center space-y-4">
        <AlertTriangle size={36} className="text-[#F43F5E] mx-auto" />
        <h2 className="text-lg font-bold text-white">Cannot Start Quiz Attempt</h2>
        <p className="text-xs text-[#94A3B8]">{error}</p>
        <button onClick={onExit} className="btn-secondary text-xs py-2 px-4">
          Return to Dashboard
        </button>
      </div>
    );
  }

  const currentQ = questions[currentIndex] || {};
  const currentAnswer = answers[currentQ.id];
  const totalQuestions = questions.length;
  const answeredCount = Object.keys(answers).filter(k => {
    const val = answers[k];
    if (Array.isArray(val)) return val.length > 0;
    return val !== undefined && val !== null && String(val).trim() !== '';
  }).length;
  const progressPercent = totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  // Format countdown string mm:ss
  const formatTime = (secs) => {
    if (secs === null) return '--:--';
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const isLowTime = remainingSec !== null && remainingSec < 60;

  const sliderTotal = Number(currentQ?.time_limit_sec) > 0
    ? Number(currentQ.time_limit_sec)
    : (Number(quiz?.time_limit_sec) > 0 ? Number(quiz.time_limit_sec) : 0);
  const sliderCurrent = qRemainingSec !== null ? qRemainingSec : (remainingSec ?? 0);
  const sliderPercent = sliderTotal > 0 ? Math.max(0, Math.min(100, (sliderCurrent / sliderTotal) * 100)) : progressPercent;
  const sliderColor = sliderTotal > 0
    ? (sliderPercent > 50 ? 'from-[#10B981] to-[#34D399]' : sliderPercent > 20 ? 'from-[#F59E0B] to-[#FBBF24]' : 'from-[#F43F5E] to-[#FB7185]')
    : 'from-[#10B981] to-[#34D399]';

  return (
    <div className="max-w-6xl mx-auto space-y-4 pb-12">
      
      {/* Top Banner & Timing Header */}
      <div className="dashboard-card p-4 flex flex-col md:flex-row items-center justify-between gap-4 sticky top-2 z-20 backdrop-blur-md bg-[#0D1524]/95 border border-[#1B2A44]">
        
        {/* Left: Quiz Info & Breadcrumb */}
        <div className="flex items-center gap-3">
          <button 
            onClick={() => {
              if (window.confirm('Are you sure you want to exit? Your answers are saved on the server.')) {
                onExit();
              }
            }}
            className="p-1.5 rounded-lg bg-[#121D32] hover:bg-[#1A2942] text-[#94A3B8] hover:text-white"
            title="Exit taking (answers saved)"
          >
            <ChevronLeft size={18} />
          </button>
          <div>
            <span className="text-[10px] text-[#34D399] font-bold tracking-widest uppercase">
              {quiz?.category || 'General'}
            </span>
            <h1 className="text-base font-bold text-white truncate max-w-md">{quiz?.title}</h1>
          </div>
        </div>

        {/* Center: Save status & Progress */}
        <div className="flex items-center gap-4 text-xs font-mono">
          <div className="flex items-center gap-1.5 text-[11px] text-[#64748B]">
            {saveStatus === 'saving' && <span className="w-2 h-2 rounded-full bg-[#F59E0B] animate-ping" />}
            {saveStatus === 'saved' && <span className="w-2 h-2 rounded-full bg-[#10B981]" />}
            {saveStatus === 'error' && <span className="w-2 h-2 rounded-full bg-[#F43F5E]" />}
            <span className="capitalize">{saveStatus === 'saved' ? 'Synced' : saveStatus}</span>
          </div>

          <div className="hidden sm:block text-xs text-[#94A3B8]">
            Answered: <strong className="text-white">{answeredCount}</strong> / {totalQuestions}
          </div>
        </div>

        {/* Right: Controls, Timer & Submit Action */}
        <div className="flex items-center gap-2 flex-wrap justify-end">
          <button
            type="button"
            onClick={() => setSoundEnabled(prev => !prev)}
            className="p-2 rounded-xl bg-[#121D32] hover:bg-[#1A2942] border border-[#1F304E] text-[#94A3B8] hover:text-white transition-colors"
            title={soundEnabled ? 'Mute sound chimes' : 'Enable sound chimes'}
          >
            {soundEnabled ? <Volume2 size={15} className="text-[#34D399]" /> : <VolumeX size={15} />}
          </button>

          <button
            type="button"
            onClick={() => setShowPaletteDrawer(prev => !prev)}
            className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-all ${
              showPaletteDrawer || !focusMode
                ? 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/40'
                : 'bg-[#121D32] text-[#94A3B8] border-[#1F304E] hover:text-white'
            }`}
            title="Toggle Question Palette"
          >
            <LayoutGrid size={14} />
            <span className="hidden sm:inline">Palette</span>
          </button>

          {/* Fullscreen & Anti-Cheat Indicator */}
          {isFlagged ? (
            <span className="px-2.5 py-1 rounded-xl text-xs font-black bg-[#F43F5E]/20 text-[#FB7185] border border-[#F43F5E]/40 flex items-center gap-1.5 animate-pulse" title="Flagged: Multiple window exits or tab changes detected">
              <span>🚩</span> FLAGGED
            </span>
          ) : warningCount > 0 ? (
            <span className="px-2.5 py-1 rounded-xl text-xs font-bold bg-[#F59E0B]/20 text-[#F59E0B] border border-[#F59E0B]/40 flex items-center gap-1.5" title="1 Tab switch or fullscreen exit recorded">
              <span>⚠️</span> 1 Warning
            </span>
          ) : (
            <button
              onClick={toggleFullscreen}
              className="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30 flex items-center gap-1.5 hover:bg-[#10B981]/25 transition-all"
              title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            >
              {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              <span className="hidden sm:inline">{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
            </button>
          )}

          {remainingSec !== null && (
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-xl font-mono text-sm font-bold border transition-colors ${
              isLowTime
                ? 'bg-[#F43F5E]/20 text-[#F43F5E] border-[#F43F5E]/40 animate-pulse'
                : 'bg-[#121D32] text-[#38BDF8] border-[#1F304E]'
            }`}>
              <Clock size={16} />
              <span>{formatTime(remainingSec)}</span>
            </div>
          )}

          <button
            onClick={() => setShowSubmitModal(true)}
            className="btn-emerald-primary text-xs py-2 px-4 gap-2 font-bold shadow-lg shadow-[#10B981]/20"
          >
            <Send size={14} />
            Submit Quiz
          </button>
        </div>

      </div>

      {/* Non-fullscreen banner alert */}
      {!isFullscreen && (
        <div className="bg-[#F59E0B]/15 border border-[#F59E0B]/40 rounded-xl p-3 flex items-center justify-between gap-3 text-xs text-[#FBBF24] animate-fadeIn">
          <span className="flex items-center gap-2 font-medium">
            <span>⚠️</span> You are not in Fullscreen Mode! Fullscreen is required for this assessment.
          </span>
          <button
            onClick={enterFullscreen}
            className="px-3 py-1 bg-[#F59E0B] text-black font-bold rounded-lg text-xs hover:bg-[#D97706] transition-all shadow-md shrink-0"
          >
            Re-enter Fullscreen
          </button>
        </div>
      )}

      {/* Animated Slider Timer / Progress Bar */}
      <div className="space-y-1">
        <div className="w-full bg-[#121D32] h-2.5 rounded-full overflow-hidden border border-[#1F304E]">
          <div
            className={`bg-gradient-to-r ${sliderColor} h-full transition-all duration-700 ease-linear`}
            style={{ width: `${sliderPercent}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] text-[#64748B] font-mono px-0.5">
          <span>{sliderTotal > 0 ? `Question Timer: ${sliderCurrent}s / ${sliderTotal}s` : `Progress: ${progressPercent}%`}</span>
          <span>Shortcuts: 1–4 / A–D select &bull; Enter next &bull; F flag</span>
        </div>
      </div>

      {/* Main Runner Grid (Focus Mode single centered card OR Question Area + Palette) */}
      <div className={`grid grid-cols-1 gap-6 ${(!focusMode || showPaletteDrawer) ? 'lg:grid-cols-4' : 'max-w-3xl mx-auto'}`}>

        {/* Question Runner Viewport */}
        <div className={`${(!focusMode || showPaletteDrawer) ? 'lg:col-span-3' : 'w-full'} space-y-4`}>
          
          <div className="dashboard-card p-6 md:p-8 space-y-6">
            
            {/* Question Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#1B2A44]">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-1 rounded-lg bg-[#121D32] border border-[#1F304E] text-xs font-bold text-[#34D399]">
                  Question {currentIndex + 1} of {totalQuestions}
                </span>
                <span className="text-xs text-[#64748B] font-mono">
                  Type: {currentQ.question_type?.replace('_', ' ')}
                </span>
                {currentQ.time_limit_sec && (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#132238] border border-[#1F304E] text-xs font-bold text-[#38BDF8]">
                    <Clock size={12} className="text-[#38BDF8]" />
                    <span>Time: {currentQ.time_limit_sec}s</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {quiz?.allow_flagging !== 0 && (
                  <button
                    type="button"
                    onClick={() => handleToggleFlag(currentQ.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-all ${
                      flaggedQuestions.has(currentQ.id)
                        ? 'bg-[#F59E0B]/20 text-[#F59E0B] border-[#F59E0B]/40 shadow-sm'
                        : 'bg-[#121D32] text-[#94A3B8] border-[#1F304E] hover:text-white'
                    }`}
                    title="Flag this question to review later"
                  >
                    <Flag size={13} className={flaggedQuestions.has(currentQ.id) ? 'fill-current' : ''} />
                    <span>{flaggedQuestions.has(currentQ.id) ? 'Flagged' : 'Flag for Review'}</span>
                  </button>
                )}

                <div className="text-xs font-bold text-[#38BDF8] bg-[#0E2A47] px-2.5 py-1 rounded-lg border border-[#1E3A5F]">
                  {currentQ.marks || 1} {Number(currentQ.marks) === 1 ? 'Mark' : 'Marks'}
                </div>
              </div>
            </div>

            {/* Question Text + Optional Image + Read Aloud & Confidence */}
            <div className="space-y-3">
              <div className="text-base md:text-lg font-medium text-white leading-relaxed">
                {currentQ.question_text}
              </div>
              {currentQ.media_url && (
                <div className="rounded-xl overflow-hidden border border-[#1E2D4A] bg-[#080D14] max-w-xl">
                  <img src={currentQ.media_url} alt="Question visual" className="max-h-72 w-full object-contain" />
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={toggleReadAloud}
                  className={`px-2.5 py-1 rounded-lg border flex items-center gap-1.5 font-semibold transition-all ${
                    isReadingAloud
                      ? 'bg-[#38BDF8]/20 text-[#38BDF8] border-[#38BDF8]/40'
                      : 'bg-[#121D32] text-[#94A3B8] border-[#1F304E] hover:text-white'
                  }`}
                  title="Read question aloud (Text-to-Speech)"
                >
                  <Volume2 size={13} />
                  <span>{isReadingAloud ? 'Stop Reading' : 'Read Aloud'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setConfidenceMap(prev => ({ ...prev, [currentQ.id]: prev[currentQ.id] === 'HIGH' ? null : 'HIGH' }))}
                  className={`px-2.5 py-1 rounded-lg border font-semibold transition-all ${
                    confidenceMap[currentQ.id] === 'HIGH'
                      ? 'bg-[#10B981]/20 text-[#34D399] border-[#10B981]/40'
                      : 'bg-[#121D32] text-[#94A3B8] border-[#1F304E] hover:text-white'
                  }`}
                >
                  {confidenceMap[currentQ.id] === 'HIGH' ? '✓ Confident' : 'Mark Confident'}
                </button>

                {answeredCount >= 2 && (
                  <span className="px-2.5 py-1 rounded-lg bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30 font-bold">
                    🔥 {answeredCount}/{totalQuestions} Answered Momentum
                  </span>
                )}

                {((Array.isArray(currentAnswer) && currentAnswer.length > 0) ||
                  (!Array.isArray(currentAnswer) && currentAnswer !== undefined && currentAnswer !== null && String(currentAnswer).trim() !== '')) && (
                  <button
                    type="button"
                    onClick={() => handleAnswerChange(currentQ.id, currentQ.question_type === 'MCQ_MULTI' ? [] : '')}
                    className="px-2.5 py-1 rounded-lg border border-[#F43F5E]/30 bg-[#F43F5E]/10 text-[#FB7185] hover:bg-[#F43F5E]/20 font-semibold transition-all flex items-center gap-1"
                    title="Clear your selected answer for this question"
                  >
                    <RotateCcw size={12} />
                    <span>Clear Answer</span>
                  </button>
                )}

                <span className="ml-auto text-[11px] font-mono text-[#94A3B8]">
                  {Math.max(0, totalQuestions - answeredCount)} Remaining
                </span>
              </div>
            </div>

            {/* Question Media if exists */}
            {currentQ.media_url && (
              <div className="rounded-xl overflow-hidden max-h-80 border border-[#1B2A44] bg-[#080D14]">
                <img 
                  src={currentQ.media_url} 
                  alt="Question attachment" 
                  className="w-full h-full object-contain"
                />
              </div>
            )}

            {/* Interactive Inputs for 6 Question Types */}
            <div className="pt-2">

              {/* 1. Single Choice MCQ */}
              {currentQ.question_type === 'MCQ_SINGLE' && (
                <div className="space-y-3">
                  {(currentQ.options || []).map((opt, i) => {
                    const isSelected = currentAnswer === opt.id || currentAnswer === opt.option_key;
                    const letter = opt.option_key || String.fromCharCode(65 + i);

                    return (
                      <div
                        key={opt.id || i}
                        onClick={() => handleAnswerChange(currentQ.id, opt.id || opt.option_key)}
                        className={`flex items-center gap-4 p-4 rounded-xl border cursor-pointer transition-all ${
                          isSelected
                            ? 'bg-[#10B981]/15 border-[#10B981] text-white shadow-md shadow-[#10B981]/10'
                            : 'bg-[#0E1626] border-[#1B2A44] text-[#CBD5E1] hover:bg-[#142036] hover:border-[#2C3F63]'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-[#10B981] text-[#042F2E]'
                            : 'bg-[#1B2A44] text-[#94A3B8]'
                        }`}>
                          {letter}
                        </div>
                        <span className="text-sm font-medium leading-normal">{opt.option_text}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* 2. Multiple Choice MCQ (Checkboxes) */}
              {currentQ.question_type === 'MCQ_MULTI' && (
                <div className="space-y-3">
                  <p className="text-xs text-[#94A3B8] italic">
                    Select all options that apply (multiple answers allowed):
                  </p>
                  {(currentQ.options || []).map((opt, i) => {
                    let selectedArr = [];
                    try {
                      selectedArr = Array.isArray(currentAnswer) 
                        ? currentAnswer 
                        : JSON.parse(currentAnswer || '[]');
                    } catch (e) {
                      selectedArr = currentAnswer ? [currentAnswer] : [];
                    }

                    const isChecked = selectedArr.includes(opt.id) || selectedArr.includes(opt.option_key);
                    const letter = opt.option_key || String.fromCharCode(65 + i);

                    const toggleMultiOption = () => {
                      const newArr = isChecked
                        ? selectedArr.filter(x => x !== opt.id && x !== opt.option_key)
                        : [...selectedArr, opt.id || opt.option_key];
                      handleAnswerChange(currentQ.id, newArr);
                    };

                    return (
                      <div
                        key={opt.id || i}
                        onClick={toggleMultiOption}
                        className={`flex items-center gap-4 p-4 rounded-xl border cursor-pointer transition-all ${
                          isChecked
                            ? 'bg-[#10B981]/15 border-[#10B981] text-white shadow-md shadow-[#10B981]/10'
                            : 'bg-[#0E1626] border-[#1B2A44] text-[#CBD5E1] hover:bg-[#142036] hover:border-[#2C3F63]'
                        }`}
                      >
                        <div className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold shrink-0 border transition-colors ${
                          isChecked
                            ? 'bg-[#10B981] text-[#042F2E] border-[#10B981]'
                            : 'bg-[#121D32] border-[#2C3F63] text-transparent'
                        }`}>
                          <CheckCircle2 size={16} />
                        </div>
                        <span className="text-sm font-medium leading-normal">{opt.option_text}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* 3. True / False */}
              {currentQ.question_type === 'TRUE_FALSE' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {['True', 'False'].map(choice => {
                    const isSelected = String(currentAnswer).toLowerCase() === choice.toLowerCase();
                    return (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => handleAnswerChange(currentQ.id, choice)}
                        className={`p-6 rounded-2xl border text-center font-bold text-lg transition-all ${
                          isSelected
                            ? choice === 'True'
                              ? 'bg-[#10B981]/20 border-[#10B981] text-[#34D399] shadow-lg shadow-[#10B981]/15'
                              : 'bg-[#F43F5E]/20 border-[#F43F5E] text-[#FB7185] shadow-lg shadow-[#F43F5E]/15'
                            : 'bg-[#0E1626] border-[#1B2A44] text-[#94A3B8] hover:bg-[#142036] hover:text-white'
                        }`}
                      >
                        {choice}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* 4. Fill in the Blank */}
              {currentQ.question_type === 'FILL_BLANK' && (
                <div className="space-y-2">
                  <label className="text-xs text-[#94A3B8]">Type your answer for the blank space:</label>
                  <input
                    type="text"
                    value={currentAnswer || ''}
                    onChange={(e) => handleAnswerChange(currentQ.id, e.target.value)}
                    placeholder="Enter answer here..."
                    className="input-field text-sm font-medium py-3"
                    autoFocus
                  />
                </div>
              )}

              {/* 5. Short Answer */}
              {currentQ.question_type === 'SHORT_ANSWER' && (
                <div className="space-y-2">
                  <label className="text-xs text-[#94A3B8]">Provide your concise explanation or answer:</label>
                  <textarea
                    rows={4}
                    value={currentAnswer || ''}
                    onChange={(e) => handleAnswerChange(currentQ.id, e.target.value)}
                    placeholder="Type your response here..."
                    className="input-field text-sm font-medium py-3 resize-none"
                    autoFocus
                  />
                </div>
              )}

              {/* 6. Numerical with Tolerance */}
              {currentQ.question_type === 'NUMERICAL' && (
                <div className="space-y-2 max-w-sm">
                  <label className="text-xs text-[#94A3B8]">Enter calculated numerical value:</label>
                  <div className="relative">
                    <Hash size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B] pointer-events-none" />
                    <input
                      type="number"
                      step="any"
                      value={currentAnswer || ''}
                      onChange={(e) => handleAnswerChange(currentQ.id, e.target.value)}
                      placeholder="e.g. 11.5"
                      className="input-field !pl-11 text-sm font-mono font-medium py-3"
                      autoFocus
                    />
                  </div>
                </div>
              )}

            </div>

            {/* Clear Answer Option */}
            {currentAnswer !== undefined && currentAnswer !== '' && (
              <div className="flex justify-end pt-2">
                <button
                  onClick={() => handleClearAnswer(currentQ.id)}
                  className="text-xs text-[#64748B] hover:text-[#F43F5E] flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw size={12} />
                  Clear my response
                </button>
              </div>
            )}

            {/* Bottom Question Runner Navigation */}
            <div className="flex items-center justify-between pt-6 border-t border-[#1B2A44]">
              <button
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex(prev => Math.max(0, prev - 1))}
                className="btn-secondary text-xs py-2.5 px-4 gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft size={16} />
                Previous Question
              </button>

              {currentIndex < totalQuestions - 1 ? (
                <button
                  onClick={() => {
                  if (currentQ?.id) persistAnswerToServer(currentQ.id, answers[currentQ.id] ?? '');
                  setCurrentIndex(prev => Math.min(totalQuestions - 1, prev + 1));
                }}
                  className="btn-emerald-primary text-xs py-2.5 px-5 gap-2 font-bold"
                >
                  Next Question
                  <ChevronRight size={16} />
                </button>
              ) : (
                <button
                  onClick={() => setShowSubmitModal(true)}
                  className="btn-emerald-primary text-xs py-2.5 px-5 gap-2 font-bold bg-[#10B981] hover:bg-[#059669]"
                >
                  <Send size={15} />
                  Review & Submit
                </button>
              )}
            </div>

          </div>

        </div>

        {/* Question Palette Sidebar (Shown when toggled or outside Focus Mode) */}
        {(!focusMode || showPaletteDrawer) && (
        <div className="lg:col-span-1 space-y-4">
          
          <div className="dashboard-card p-5 space-y-4">
            <h3 className="text-xs font-bold text-[#94A3B8] uppercase tracking-wider flex items-center gap-2">
              <BookOpen size={14} className="text-[#34D399]" />
              Question Palette
            </h3>

            {/* Visual Indicator Grid */}
            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const ans = answers[q.id];
                const isAnswered = ans !== undefined && ans !== null && String(ans).trim() !== '' && (!Array.isArray(ans) || ans.length > 0);
                const isCurrent = idx === currentIndex;
                const isFlaggedForReview = flaggedQuestions.has(q.id);

                return (
                  <button
                    key={q.id || idx}
                    onClick={() => {
                      if (quiz?.allow_backtrack === 0 && idx < currentIndex) {
                        return; // Backtracking not permitted by quiz policy
                      }
                      setCurrentIndex(idx);
                    }}
                    className={`h-9 rounded-lg font-mono text-xs font-bold transition-all relative ${
                      isCurrent
                        ? 'ring-2 ring-[#38BDF8] ring-offset-2 ring-offset-[#0B111D] text-white z-10'
                        : ''
                    } ${
                      isAnswered
                        ? 'bg-[#10B981] text-[#042F2E]'
                        : 'bg-[#121D32] text-[#94A3B8] hover:bg-[#1A2942] hover:text-white'
                    }`}
                  >
                    {idx + 1}
                    {isFlaggedForReview && (
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-[#F59E0B] rounded-full ring-2 ring-[#0B111D]" title="Flagged for review" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Legend */}
            <div className="space-y-2 pt-4 border-t border-[#1B2A44] text-[11px] text-[#94A3B8]">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded bg-[#10B981]" />
                <span>Answered ({answeredCount})</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded bg-[#121D32] border border-[#1F304E]" />
                <span>Unanswered ({totalQuestions - answeredCount})</span>
              </div>
              {flaggedQuestions.size > 0 && (
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-[#F59E0B]" />
                  <span className="text-[#F59E0B] font-semibold">Flagged for Review ({flaggedQuestions.size})</span>
                </div>
              )}
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded ring-2 ring-[#38BDF8] bg-[#121D32]" />
                <span>Current Question</span>
              </div>
            </div>

            {/* Quick Submit button */}
            <div className="pt-2">
              <button
                onClick={() => setShowSubmitModal(true)}
                className="w-full btn-secondary text-xs py-2 font-semibold text-[#34D399] border-[#34D399]/30 hover:bg-[#34D399]/10"
              >
                Submit Exam Now
              </button>
            </div>

          </div>

        </div>
        )}

      </div>

      {/* Submission Confirmation Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="dashboard-card max-w-md w-full p-6 space-y-5 border border-[#1B2A44] shadow-2xl">
            
            <div className="flex items-center justify-between pb-3 border-b border-[#1B2A44]">
              <div className="flex items-center gap-2.5">
                <AlertTriangle size={20} className="text-[#F59E0B]" />
                <h3 className="text-base font-bold text-white">Confirm Submission</h3>
              </div>
              <button onClick={() => setShowSubmitModal(false)} className="text-[#64748B] hover:text-white">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs text-[#CBD5E1]">
              <p>
                Are you ready to submit your assessment? Once submitted, scoring will be finalized immediately on the server.
              </p>

              <div className="p-3 rounded-xl bg-[#121D32] border border-[#1F304E] space-y-1.5 font-mono">
                <div className="flex justify-between">
                  <span className="text-[#94A3B8]">Total Questions:</span>
                  <span className="font-bold text-white">{totalQuestions}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#94A3B8]">Questions Answered:</span>
                  <span className="font-bold text-[#10B981]">{answeredCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#94A3B8]">Unanswered Questions:</span>
                  <span className={`font-bold ${totalQuestions - answeredCount > 0 ? 'text-[#F43F5E]' : 'text-white'}`}>
                    {totalQuestions - answeredCount}
                  </span>
                </div>
                {flaggedQuestions.size > 0 && (
                  <div className="flex justify-between text-[#F59E0B]">
                    <span>Flagged for Review:</span>
                    <span className="font-bold">{flaggedQuestions.size}</span>
                  </div>
                )}
              </div>

              {flaggedQuestions.size > 0 && (
                <div className="p-2.5 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-[#F59E0B] text-[11px] flex items-center gap-2">
                  <Flag size={14} className="shrink-0 fill-current" />
                  <span>Notice: You have {flaggedQuestions.size} question(s) marked for review.</span>
                </div>
              )}

              {totalQuestions - answeredCount > 0 && (
                <div className="p-2.5 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/20 text-[#F59E0B] text-[11px] flex items-center gap-2">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>Warning: You have {totalQuestions - answeredCount} unanswered questions remaining.</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="btn-secondary text-xs py-2 px-4"
              >
                Back to Questions
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={performSubmit}
                className="btn-emerald-primary text-xs py-2 px-5 font-bold gap-2"
              >
                {submitting ? 'Scoring Answers...' : 'Confirm & Submit'}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Violation Alert Modal (Warning or Flag) */}
      {violationModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
          <div className={`dashboard-card max-w-md w-full p-6 space-y-4 border-2 shadow-2xl ${
            violationModal.action === 'FLAG'
              ? 'border-[#F43F5E] bg-[#170E14]'
              : 'border-[#F59E0B] bg-[#15120E]'
          }`}>
            <div className="flex items-center gap-3">
              <span className="text-3xl">{violationModal.action === 'FLAG' ? '🚩' : '⚠️'}</span>
              <div>
                <h3 className={`text-base font-black ${violationModal.action === 'FLAG' ? 'text-[#FB7185]' : 'text-[#F59E0B]'}`}>
                  {violationModal.action === 'FLAG' ? 'TEST FLAGGED!' : 'Warning: Test Window Exited!'}
                </h3>
                <p className="text-xs text-[#94A3B8]">
                  {violationModal.action === 'FLAG'
                    ? 'Multiple tab switches or fullscreen exits detected'
                    : 'Fullscreen exit / Tab change detected (Warning 1 of 1)'}
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0B111D] border border-[#1F304E] text-xs text-[#CBD5E1] leading-relaxed space-y-2">
              {violationModal.action === 'FLAG' ? (
                <>
                  <p className="font-bold text-[#FB7185]">
                    Your test attempt has now been permanently FLAGGED for your teacher.
                  </p>
                  <p className="text-[11px] text-[#94A3B8]">
                    This violation has been logged on the server. Your teacher can view all flagged attempts in their assessment gradebook.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-white">
                    Leaving full screen or changing browser tabs is strictly monitored.
                  </p>
                  <p className="text-[11px] text-[#F59E0B]">
                    This is your ONLY warning. If you exit full screen or switch tabs again, your test will be permanently FLAGGED for your teacher.
                  </p>
                </>
              )}
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  setViolationModal(null);
                  enterFullscreen();
                }}
                className={`w-full py-2.5 rounded-xl text-xs font-bold text-center transition-all ${
                  violationModal.action === 'FLAG'
                    ? 'bg-[#F43F5E] hover:bg-[#E11D48] text-white shadow-lg shadow-[#F43F5E]/25'
                    : 'bg-[#F59E0B] hover:bg-[#D97706] text-black shadow-lg shadow-[#F59E0B]/25'
                }`}
              >
                Return to Fullscreen &amp; Continue Test &rarr;
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}