import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { 
  Clock, 
  Send, 
  Check, 
  X, 
  Award, 
  Sparkles, 
  Trophy, 
  Crown, 
  ArrowLeft, 
  AlertCircle,
  HelpCircle,
  CheckCircle2,
  Hourglass,
  Radio,
  Loader2
} from 'lucide-react';

export default function LiveSessionView({ initialPin = '', onBack }) {
  const { accessToken, user } = useAuth();
  const [pin, setPin] = useState(() => {
    try {
      const staged = sessionStorage.getItem('quiz_active_live_pin');
      if (staged) {
        sessionStorage.removeItem('quiz_active_live_pin');
        return staged;
      }
    } catch {}
    return initialPin || '';
  });
  const [guestName, setGuestName] = useState(() => sessionStorage.getItem('quiz_guest_name') || '');
  const [guestToken, setGuestToken] = useState('');
  const [joined, setJoined] = useState(false);
  const [sessionMeta, setSessionMeta] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState('DISCONNECTED'); // CONNECTING | CONNECTED | DISCONNECTED
  const [status, setStatus] = useState('JOIN'); // JOIN | LOBBY | STARTING | QUESTION_ACTIVE | QUESTION_ENDED | LEADERBOARD | COMPLETED
  const [countdownNum, setCountdownNum] = useState(3);
  
  // Question state
  const [question, setQuestion] = useState(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState('');
  const [multiSelected, setMultiSelected] = useState([]);
  const [isAnswerSubmitted, setIsAnswerSubmitted] = useState(false);
  const [answerResult, setAnswerResult] = useState(null);
  const [currentScore, setCurrentScore] = useState(0);
  const [myRank, setMyRank] = useState(0);
  const [leaderboard, setLeaderboard] = useState([]);
  const [podiumData, setPodiumData] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [sessionSettings, setSessionSettings] = useState({});
  const isSelfPaced = Boolean(
    sessionMeta?.isSelfPaced ||
    sessionMeta?.deliveryMode === 'TIMED_SELF_PACED' ||
    sessionMeta?.quizMode === 'SELF_PACED' ||
    sessionSettings?.deliveryMode === 'TIMED_SELF_PACED' ||
    sessionSettings?.selfPaced
  );
  const [allQuestions, setAllQuestions] = useState([]);
  const [selfPacedIdx, setSelfPacedIdx] = useState(0);
  const [myAnswersMap, setMyAnswersMap] = useState({});
  const [isSelfPacedSubmitted, setIsSelfPacedSubmitted] = useState(false);
  const [isSubmittingSelfPaced, setIsSubmittingSelfPaced] = useState(false);
  const [announcement, setAnnouncement] = useState(null);
  const selfPacedIdxRef = useRef(0);

  // Fullscreen & Anti-Cheat State
  const [warningCount, setWarningCount] = useState(0);
  const [fullscreenExitCount, setFullscreenExitCount] = useState(0);
  const fullscreenExitCountRef = useRef(0);
  const [fullscreenTerminated, setFullscreenTerminated] = useState(false);
  const [isFlagged, setIsFlagged] = useState(false);
  const [violationModal, setViolationModal] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement || document.webkitFullscreenElement));
  const violationCooldownRef = useRef(false);

  const wsRef = useRef(null);
  const timerRef = useRef(null);
  const isJoiningRef = useRef(false);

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

  // Helper to exit fullscreen safely
  const exitFullscreen = () => {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
    } catch (e) {}
  };

  // Report tab switch or fullscreen exit violation
  const triggerLiveViolation = (violationType) => {
    if (violationCooldownRef.current || isSelfPacedSubmitted || status === 'COMPLETED' || status === 'TERMINATED' || status === 'JOIN' || !joined || fullscreenTerminated) return;
    violationCooldownRef.current = true;
    setTimeout(() => {
      violationCooldownRef.current = false;
    }, 1500);

    if (wsRef.current && wsRef.current.readyState === 1 && sessionMeta?.sessionId) {
      wsRef.current.send(JSON.stringify({
        event: 'tab_violation',
        sessionId: sessionMeta.sessionId,
        payload: {
          type: violationType,
          details: violationType === 'FULLSCREEN_EXIT' ? 'Exited fullscreen mode' : 'Switched tabs or window focus lost'
        }
      }));
    }
  };

  // Fullscreen & Visibility Event Listeners
  useEffect(() => {
    if (isSelfPacedSubmitted || status === 'COMPLETED' || status === 'SESSION_ENDED' || status === 'TERMINATED') {
      exitFullscreen();
    } else if (joined && !fullscreenTerminated && ['LOBBY', 'STARTING', 'QUESTION_ACTIVE', 'QUESTION_ENDED', 'LEADERBOARD'].includes(status)) {
      enterFullscreen();
    }

    const handleFullscreenChange = () => {
      const inFullscreen = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      setIsFullscreen(inFullscreen);
      if (!inFullscreen && joined && !isSelfPacedSubmitted && !fullscreenTerminated && ['STARTING', 'QUESTION_ACTIVE', 'QUESTION_ENDED', 'LEADERBOARD'].includes(status)) {
        const nextCount = fullscreenExitCountRef.current + 1;
        fullscreenExitCountRef.current = nextCount;
        setFullscreenExitCount(nextCount);
        triggerLiveViolation('FULLSCREEN_EXIT');

        if (nextCount >= 3) {
          setFullscreenTerminated(true);
          setViolationModal(null);
          setStatus('TERMINATED');
          if (wsRef.current && wsRef.current.readyState === 1) {
            wsRef.current.close();
          }
        } else {
          setViolationModal({
            action: 'FULLSCREEN_WARNING',
            count: nextCount,
            isFlagged: false,
            message: `Fullscreen exit ${nextCount} of 3 detected. Exiting fullscreen 3 times will instantly quit the quiz.`
          });
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && !isSelfPacedSubmitted && !fullscreenTerminated && ['STARTING', 'QUESTION_ACTIVE', 'QUESTION_ENDED', 'LEADERBOARD'].includes(status)) {
        triggerLiveViolation('TAB_SWITCH');
      }
    };

    const handleWindowBlur = () => {
      if (!isSelfPacedSubmitted && !fullscreenTerminated && ['STARTING', 'QUESTION_ACTIVE', 'QUESTION_ENDED', 'LEADERBOARD'].includes(status)) {
        triggerLiveViolation('WINDOW_BLUR');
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
  }, [status, sessionMeta, joined, fullscreenTerminated, isSelfPacedSubmitted]);

  // Warn participant before refreshing or leaving during an active live quiz
  useEffect(() => {
    if (!joined || isSelfPacedSubmitted || ['COMPLETED', 'SESSION_ENDED', 'TERMINATED', 'JOIN'].includes(status)) return;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = 'Your live quiz session is in progress. Are you sure you want to leave?';
      return e.returnValue;
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [joined, status, isSelfPacedSubmitted]);

  // Initialize or handle joining
  const handleConnectAndJoin = async (pinToUse) => {
    if (isJoiningRef.current) return;
    const code = (pinToUse || pin).trim().toUpperCase();
    if (!code || code.length < 4) {
      setErrorMessage('Please enter a valid session PIN');
      return;
    }
    if (!accessToken && !guestToken && !guestName.trim()) {
      setErrorMessage('Please enter your display name to join without logging in');
      return;
    }

    isJoiningRef.current = true;
    setConnectionStatus('CONNECTING');
    setErrorMessage('');

    let activeToken = accessToken || guestToken;
    if (!activeToken) {
      try {
        const res = await fetch('/api/v1/live-sessions/guest-join', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ joinCode: code, displayName: guestName.trim() })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setErrorMessage(data.error?.message || 'Unable to join live session as guest');
          setConnectionStatus('DISCONNECTED');
          isJoiningRef.current = false;
          return;
        }
        activeToken = data.data.accessToken;
        setGuestToken(activeToken);
      } catch {
        setErrorMessage('Network error while joining live session');
        setConnectionStatus('DISCONNECTED');
        isJoiningRef.current = false;
        return;
      }
    }

    let httpPollInterval = null;
    const startHttpFallback = async () => {
      if (httpPollInterval) return;
      try {
        const codeRes = await fetch(`/api/v1/live-sessions/code/${encodeURIComponent(code)}`, {
          headers: { Authorization: `Bearer ${activeToken}` }
        });
        const codeData = await codeRes.json();
        if (!codeRes.ok || !codeData.success) {
          setConnectionStatus('DISCONNECTED');
          setErrorMessage(codeData.error?.message || 'Live session not found');
          isJoiningRef.current = false;
          return;
        }
        const sId = codeData.data.sessionId;
        await fetch(`/api/v1/live-sessions/${sId}/join-http`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${activeToken}` }
        });
        setJoined(true);
        setConnectionStatus('CONNECTED');
        setSessionMeta({
          sessionId: sId,
          joinCode: codeData.data.joinCode,
          quizTitle: codeData.data.quizTitle,
          hostName: codeData.data.hostName
        });
        isJoiningRef.current = false;

        const pollState = async () => {
          try {
            const pRes = await fetch(`/api/v1/live-sessions/${sId}/poll`, {
              headers: { Authorization: `Bearer ${activeToken}` }
            });
            const pData = await pRes.json();
            if (pData.success && pData.data) {
              const d = pData.data;
              setStatus(prev => (prev === 'TERMINATED' ? 'TERMINATED' : d.status));
              if (d.settings) setSessionSettings(d.settings);
              if (d.announcement) setAnnouncement(d.announcement);
              if (d.isSubmitted !== undefined) setIsSelfPacedSubmitted(Boolean(d.isSubmitted));

              if (d.settings?.selfPaced && Array.isArray(d.questions) && d.questions.length > 0) {
                setAllQuestions(d.questions);
                if (d.myAnswersMap) setMyAnswersMap(d.myAnswersMap);
                const idx = Math.min(selfPacedIdxRef.current, d.questions.length - 1);
                const activeQ = d.questions[idx];
                if (activeQ) {
                  setQuestion({ ...activeQ, questionIndex: idx, totalQuestions: d.questions.length });
                  const savedAns = d.myAnswersMap?.[activeQ.id] || '';
                  setIsAnswerSubmitted(Boolean(savedAns));
                  if (savedAns) setSelectedAnswer(savedAns);
                }
              } else {
                if (d.currentQuestion) {
                  setQuestion(prev => {
                    const nextIdx = d.currentQuestionIndex ?? 0;
                    if (prev && prev.id !== d.currentQuestion.id) {
                      setSelectedAnswer(d.userAnswer || '');
                      setMultiSelected([]);
                    }
                    return {
                      ...d.currentQuestion,
                      questionIndex: nextIdx,
                      totalQuestions: d.totalQuestions ?? 0
                    };
                  });
                }
                setIsAnswerSubmitted(Boolean(d.alreadyAnswered));
                if (d.userAnswer) {
                  setSelectedAnswer(d.userAnswer);
                }
              }
              setRemainingSeconds(d.remainingSeconds || 0);
              if (d.leaderboard) setLeaderboard(d.leaderboard);
              if (d.questionResult) setAnswerResult(d.questionResult);
              if (d.userScore !== undefined) setCurrentScore(d.userScore);
              if (d.userRank !== undefined) setMyRank(d.userRank);
              if (d.status === 'COMPLETED') {
                setPodiumData({ leaderboard: d.leaderboard || [] });
              }
            }
          } catch {}
        };
        pollState();
        httpPollInterval = setInterval(pollState, 1500);
      } catch {
        setConnectionStatus('DISCONNECTED');
        setErrorMessage('Failed to connect to the live session.');
        isJoiningRef.current = false;
      }
    };

    const canUseWs = Boolean(import.meta.env.VITE_WS_URL) || ['localhost', '127.0.0.1'].includes(window.location.hostname);
    if (!canUseWs) {
      await startHttpFallback();
      return;
    }

    const envWs = import.meta.env.VITE_WS_URL;
    let wsUrl;
    if (envWs) {
      const cleanWs = envWs.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:').replace(/\/$/, '');
      wsUrl = `${cleanWs}/ws/live?token=${encodeURIComponent(activeToken)}`;
    } else {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = window.location.port === '3000' ? `${window.location.hostname}:5000` : window.location.host;
      wsUrl = `${protocol}//${host}/ws/live?token=${encodeURIComponent(activeToken)}`;
    }

    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.close();
    }

    setConnectionStatus('CONNECTING');
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnectionStatus('CONNECTED');
      ws.send(JSON.stringify({
        event: 'join_session',
        payload: { joinCode: code, token: activeToken }
      }));
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        const { event: evt, payload, error } = msg;

        if (error) {
          setErrorMessage(error.message || 'An error occurred');
          return;
        }

        switch (evt) {
          case 'joined_session_success':
            setJoined(true);
            setSessionMeta(payload);
            setStatus(payload.status || 'LOBBY');
            break;

          case 'session_starting':
            setStatus('STARTING');
            setCountdownNum(payload.countdownSeconds || 3);
            break;

          case 'question_active':
            setStatus('QUESTION_ACTIVE');
            setQuestion(payload.question);
            setRemainingSeconds(payload.remainingSeconds);
            setIsAnswerSubmitted(payload.alreadyAnswered || false);
            setSelectedAnswer(payload.userAnswer || '');
            setMultiSelected([]);
            setAnswerResult(null);
            break;

          case 'answer_acknowledged':
            setIsAnswerSubmitted(true);
            break;

          case 'answer_rejected':
            setErrorMessage(payload.message || 'Answer could not be submitted');
            setIsAnswerSubmitted(false);
            break;

          case 'question_ended':
            setStatus('QUESTION_ENDED');
            setAnswerResult(payload);
            if (payload.currentTotalScore !== undefined) {
              setCurrentScore(payload.currentTotalScore);
            }
            break;

          case 'leaderboard_update':
            setStatus('LEADERBOARD');
            setLeaderboard(payload.leaderboard || []);
            setMyRank(payload.userRank || 0);
            if (payload.userScore !== undefined) {
              setCurrentScore(payload.userScore);
            }
            break;

          case 'podium_celebration':
            setStatus('COMPLETED');
            setPodiumData(payload);
            break;

          case 'violation_recorded':
            setWarningCount(payload.warningCount);
            setIsFlagged(payload.isFlagged);
            setViolationModal({
              action: payload.action,
              count: payload.warningCount,
              isFlagged: payload.isFlagged,
              message: payload.message
            });
            break;

          default:
            break;
        }
      } catch (err) {
        console.error('[LiveStudent] WS message error:', err);
      }
    };

    ws.onclose = () => {
      if (!httpPollInterval) startHttpFallback();
    };

    ws.onerror = () => {
      startHttpFallback();
    };
  };

  useEffect(() => {
    if (initialPin && accessToken) {
      handleConnectAndJoin(initialPin);
    }
    return () => {
      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.close();
      }
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [initialPin, accessToken]);

  // Local authoritative timer display countdown
  useEffect(() => {
    if (status === 'QUESTION_ACTIVE' && remainingSeconds > 0) {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        setRemainingSeconds(prev => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [status, remainingSeconds]);

  // Starting 3s visual countdown
  useEffect(() => {
    if (status === 'STARTING') {
      const interval = setInterval(() => {
        setCountdownNum(prev => (prev > 1 ? prev - 1 : 1));
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [status]);

  // Submit Answer handler (WebSocket with HTTP REST Fallback)
  const handleSubmitAnswer = async (answerValue) => {
    if (isAnswerSubmitted || !question) return;
    const finalAnswer = answerValue !== undefined ? answerValue : selectedAnswer;

    if (finalAnswer === undefined || finalAnswer === null || String(finalAnswer).trim() === '') {
      return;
    }

    const formattedAnswer = typeof finalAnswer === 'object' ? JSON.stringify(finalAnswer) : String(finalAnswer);

    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({
        event: 'submit_answer',
        sessionId: sessionMeta?.sessionId,
        payload: {
          sessionId: sessionMeta?.sessionId,
          questionId: question.id,
          answer: formattedAnswer,
          clientTimestamp: Date.now()
        }
      }));
      setIsAnswerSubmitted(true);
      return;
    }

    const activeToken = accessToken || guestToken || localStorage.getItem('quiz_access_token');
    try {
      const res = await fetch(`/api/v1/live-sessions/${sessionMeta?.sessionId}/answer`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionId: question.id,
          answer: formattedAnswer,
          clientTimestamp: Date.now()
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setIsAnswerSubmitted(true);
      } else {
        setIsAnswerSubmitted(false);
        setSelectedAnswer('');
        setErrorMessage(data.error?.message || 'Answer could not be submitted');
      }
    } catch {
      setIsAnswerSubmitted(false);
      setSelectedAnswer('');
      setErrorMessage('Network error submitting answer');
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6 pb-20">
      
      {/* Top Header Bar */}
      <div className="dashboard-card p-4 flex items-center justify-between border-b border-[#1B2A44]">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="w-9 h-9 rounded-xl bg-[#132238] border border-[#1F304E] flex items-center justify-center text-[#94A3B8] hover:text-white transition-colors"
          >
            <ArrowLeft size={16} />
          </button>
          <div>
            <h2 className="text-sm font-extrabold text-white">
              {sessionMeta?.quizTitle || 'Live Multiplayer Quiz'}
            </h2>
            <p className="text-[11px] text-[#94A3B8]">
              {sessionMeta?.hostName ? `Host: ${sessionMeta.hostName}` : 'Self-Paced or Live Assessment'}
            </p>
          </div>
        </div>

        {joined && (
          <div className="flex items-center gap-2">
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
                onClick={enterFullscreen}
                className="px-2.5 py-1 rounded-xl text-xs font-medium bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30 flex items-center gap-1.5 hover:bg-[#10B981]/25 transition-all"
                title="Fullscreen Active"
              >
                <span>🖥️</span> Fullscreen
              </button>
            )}

            <span className="text-xs font-bold text-[#34D399] font-mono bg-[#10B981]/15 px-3 py-1 rounded-xl border border-[#10B981]/30">
              {currentScore} pts
            </span>
          </div>
        )}
      </div>

      {/* Non-fullscreen banner alert */}
      {joined && !fullscreenTerminated && !isFullscreen && ['STARTING', 'QUESTION_ACTIVE', 'QUESTION_ENDED', 'LEADERBOARD'].includes(status) && (
        <div className="bg-[#F59E0B]/15 border border-[#F59E0B]/40 rounded-xl p-3 flex items-center justify-between gap-3 text-xs text-[#FBBF24] animate-fadeIn">
          <span className="flex items-center gap-2 font-medium">
            <span>⚠️</span> You are not in Fullscreen Mode! Fullscreen is required (Exits: {fullscreenExitCount}/3 — 3rd exit quits quiz).
          </span>
          <button
            onClick={enterFullscreen}
            className="px-3 py-1 bg-[#F59E0B] text-black font-bold rounded-lg text-xs hover:bg-[#D97706] transition-all shadow-md shrink-0"
          >
            Re-enter Fullscreen
          </button>
        </div>
      )}

      {/* Teacher Live Announcement Banner */}
      {joined && announcement?.message && (
        <div className="bg-[#38BDF8]/15 border border-[#38BDF8]/40 rounded-xl p-3 flex items-center justify-between gap-3 text-xs text-[#BAE6FD] animate-fadeIn">
          <span className="flex items-center gap-2 font-semibold">
            <span>📢</span> <strong className="text-white">Teacher Announcement:</strong> {announcement.message}
          </span>
          <button onClick={() => setAnnouncement(null)} className="text-[#94A3B8] hover:text-white font-bold">✕</button>
        </div>
      )}

      {/* Paused Overlay */}
      {joined && status === 'PAUSED' && !fullscreenTerminated && (
        <div className="dashboard-card p-8 text-center space-y-3 border-2 border-[#F59E0B]/40 bg-[#15120E] animate-fadeIn">
          <div className="text-3xl">⏸️</div>
          <h3 className="text-xl font-black text-[#FBBF24]">Examination Paused by Teacher</h3>
          <p className="text-xs text-[#94A3B8]">
            Please wait. Your progress is saved and the timer will resume when your teacher continues the session.
          </p>
        </div>
      )}

      {/* Terminated by 3x Fullscreen Exit */}
      {joined && (fullscreenTerminated || status === 'TERMINATED') && (
        <div className="dashboard-card p-8 md:p-12 text-center space-y-5 border-2 border-[#F43F5E]/50 bg-[#170E14] animate-fadeIn">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#F43F5E]/20 border border-[#F43F5E]/50 flex items-center justify-center text-3xl">
            🚫
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-black text-[#FB7185]">Quiz Terminated</h2>
            <p className="text-xs text-[#CBD5E1] max-w-md mx-auto">
              You exited fullscreen mode <strong>3 times</strong>. Per the live assessment proctoring rule, your quiz session has been immediately ended.
            </p>
            <p className="text-sm font-mono font-bold text-[#34D399] pt-1">
              Recorded Score: {currentScore} pts
            </p>
          </div>
          <button
            onClick={onBack}
            className="btn-emerald-primary px-6 py-2.5 text-xs font-bold"
          >
            Exit to Home
          </button>
        </div>
      )}

      {/* Error Message Toast */}
      {errorMessage && (
        <div className="dashboard-card p-3.5 border-l-4 border-l-[#F43F5E] text-xs text-[#FB7185] font-semibold flex items-center justify-between animate-fadeIn">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} />
            <span>{errorMessage}</span>
          </div>
          <button onClick={() => setErrorMessage('')} className="text-[#94A3B8] hover:text-white">
            <X size={14} />
          </button>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 1. ENTER PIN VIEW (If not yet joined) */}
      {/* ------------------------------------------------------------- */}
      {!joined && (
        <div className="dashboard-card p-8 md:p-12 text-center space-y-6 border-2 border-[#10B981]/30 bg-gradient-to-b from-[#10B981]/10 to-[#0E1626] animate-fadeIn">
          <div className="w-16 h-16 mx-auto rounded-3xl bg-[#10B981]/20 border border-[#10B981]/40 flex items-center justify-center text-[#34D399] shadow-xl shadow-[#10B981]/15">
            <Radio size={32} className="animate-pulse" />
          </div>

          <div className="space-y-1">
            <h2 className="text-2xl font-black text-white">Join Live Quiz</h2>
            <p className="text-xs text-[#94A3B8]">
              Enter the Game Code displayed on your teacher's screen:
            </p>
          </div>

          <form onSubmit={(e) => { e.preventDefault(); enterFullscreen(); handleConnectAndJoin(pin); }} className="max-w-md mx-auto space-y-4">
            {!accessToken && (
              <div className="text-left">
                <label className="block text-[11px] font-bold uppercase text-[#94A3B8] mb-1">
                  Your Display Name (Guest Mode — No Login Required)
                </label>
                <input
                  type="text"
                  maxLength={50}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="e.g. Alex Rivera"
                  className="w-full py-2.5 px-4 rounded-xl bg-[#0B111D] border border-[#2D436B] focus:border-[#38BDF8] text-white text-sm font-semibold outline-none placeholder:text-[#64748B]/60"
                  required
                />
              </div>
            )}
            <input
              type="text"
              maxLength={12}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/[^0-9a-zA-Z]/g, '').toUpperCase())}
              placeholder="e.g. AJM63B17"
              className="w-full text-center tracking-widest text-2xl font-black font-mono py-3.5 px-4 rounded-2xl bg-[#0B111D] border-2 border-[#2D436B] focus:border-[#34D399] text-white outline-none placeholder:text-[#64748B]/50 transition-all"
              autoFocus
            />

            <button
              type="submit"
              disabled={pin.length < 4 || connectionStatus === 'CONNECTING'}
              className="w-full btn-emerald-primary text-base font-extrabold py-3.5 rounded-2xl shadow-xl shadow-[#10B981]/25 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {connectionStatus === 'CONNECTING' ? 'Joining Quiz...' : 'Join Game'}
            </button>
          </form>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 2. LOBBY WAITING ROOM */}
      {/* ------------------------------------------------------------- */}
      {joined && status === 'LOBBY' && (
        <div className="dashboard-card p-10 text-center space-y-6 border border-[#10B981]/30 bg-[#0E1626] animate-fadeIn">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#10B981]/20 text-[#34D399] flex items-center justify-center border border-[#10B981]/40">
            <CheckCircle2 size={32} />
          </div>

          <div className="space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#34D399]">
              Connected to Game #{sessionMeta?.joinCode}
            </span>
            <h3 className="text-xl font-black text-white">You're in the Game!</h3>
            <p className="text-xs text-[#94A3B8] max-w-sm mx-auto">
              Please wait for your host <strong className="text-white">{sessionMeta?.hostName}</strong> to start the quiz.
            </p>
          </div>

          <div className="flex items-center justify-center gap-2 text-xs font-mono text-[#38BDF8] pt-2">
            <Hourglass size={14} className="animate-spin" />
            <span>Waiting for game launch...</span>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 3. STARTING COUNTDOWN OVERLAY */}
      {/* ------------------------------------------------------------- */}
      {joined && status === 'STARTING' && (
        <div className="dashboard-card p-14 text-center space-y-4 border border-[#34D399]/40 bg-[#080D14] animate-fadeIn">
          <span className="text-xs font-bold text-[#34D399] uppercase tracking-widest">
            First Question Starting In
          </span>
          <div className="text-7xl font-black text-white font-mono animate-bounce text-[#34D399]">
            {countdownNum}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 4. QUESTION ACTIVE RUNNER */}
      {/* ------------------------------------------------------------- */}
      {joined && status === 'QUESTION_ACTIVE' && question && !isSelfPacedSubmitted && (
        <div className="dashboard-card p-6 md:p-8 space-y-6 animate-fadeIn">

          {/* Student-Paced Question Palette & Navigation */}
          {sessionSettings?.selfPaced && allQuestions.length > 1 && (
            <div className="p-3 rounded-xl bg-[#0B111D] border border-[#1F304E] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {allQuestions.map((qItem, idx) => {
                  const isAnswered = Boolean(myAnswersMap[qItem.id]);
                  const isCurrent = idx === selfPacedIdx;
                  return (
                    <button
                      key={qItem.id}
                      type="button"
                      onClick={() => {
                        selfPacedIdxRef.current = idx;
                        setSelfPacedIdx(idx);
                        setQuestion({ ...qItem, questionIndex: idx, totalQuestions: allQuestions.length });
                        const saved = myAnswersMap[qItem.id] || '';
                        setSelectedAnswer(saved);
                        setMultiSelected([]);
                        setIsAnswerSubmitted(Boolean(saved));
                      }}
                      className={`w-8 h-8 rounded-lg text-xs font-bold border transition-all ${
                        isCurrent
                          ? 'bg-[#38BDF8] text-[#082F49] border-[#38BDF8] ring-2 ring-[#38BDF8]/40'
                          : isAnswered
                            ? 'bg-[#10B981]/25 text-[#34D399] border-[#10B981]/50'
                            : 'bg-[#121D32] text-[#94A3B8] border-[#1F304E] hover:text-white'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={selfPacedIdx === 0}
                  onClick={() => {
                    const nextIdx = Math.max(0, selfPacedIdx - 1);
                    const qItem = allQuestions[nextIdx];
                    selfPacedIdxRef.current = nextIdx;
                    setSelfPacedIdx(nextIdx);
                    setQuestion({ ...qItem, questionIndex: nextIdx, totalQuestions: allQuestions.length });
                    const saved = myAnswersMap[qItem.id] || '';
                    setSelectedAnswer(saved);
                    setIsAnswerSubmitted(Boolean(saved));
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[#132238] border border-[#1F304E] text-xs font-bold text-[#CBD5E1] disabled:opacity-40"
                >
                  ← Prev
                </button>
                <button
                  type="button"
                  disabled={selfPacedIdx >= allQuestions.length - 1}
                  onClick={() => {
                    const nextIdx = Math.min(allQuestions.length - 1, selfPacedIdx + 1);
                    const qItem = allQuestions[nextIdx];
                    selfPacedIdxRef.current = nextIdx;
                    setSelfPacedIdx(nextIdx);
                    setQuestion({ ...qItem, questionIndex: nextIdx, totalQuestions: allQuestions.length });
                    const saved = myAnswersMap[qItem.id] || '';
                    setSelectedAnswer(saved);
                    setIsAnswerSubmitted(Boolean(saved));
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[#132238] border border-[#1F304E] text-xs font-bold text-[#CBD5E1] disabled:opacity-40"
                >
                  Next →
                </button>
                <button
                  type="button"
                  disabled={isSubmittingSelfPaced}
                  onClick={async () => {
                    if (isSubmittingSelfPaced) return;
                    setIsSubmittingSelfPaced(true);
                    try {
                      const activeToken = accessToken || guestToken || localStorage.getItem('quiz_access_token');
                      await fetch(`/api/v1/live-sessions/${sessionMeta?.sessionId}/finish`, {
                        method: 'POST',
                        headers: { Authorization: `Bearer ${activeToken}` }
                      }).catch(() => {});
                      exitFullscreen();
                      setIsSelfPacedSubmitted(true);
                    } finally {
                      setIsSubmittingSelfPaced(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#10B981] text-[#022C22] text-xs font-extrabold hover:bg-[#34D399] disabled:opacity-60 flex items-center gap-1.5"
                >
                  {isSubmittingSelfPaced ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <span>Finish &amp; Submit Exam</span>
                  )}
                </button>
              </div>
            </div>
          )}
          
          {/* Header & Synchronized Countdown Timer */}
          <div className="flex items-center justify-between pb-4 border-b border-[#1B2A44]">
            <span className="text-xs font-bold text-[#34D399] bg-[#10B981]/15 px-3 py-1 rounded-xl border border-[#10B981]/30">
              Q{question.questionIndex + 1} of {question.totalQuestions}
            </span>

            <div className={`flex items-center gap-2 px-3 py-1 rounded-xl font-mono text-sm font-black border ${
              remainingSeconds <= 5
                ? 'bg-[#F43F5E]/20 text-[#FB7185] border-[#F43F5E]/40 animate-pulse'
                : 'bg-[#121D32] text-[#38BDF8] border-[#1F304E]'
            }`}>
              <Clock size={15} />
              <span>{remainingSeconds}s</span>
            </div>
          </div>

          {/* Question Text & Optional Image */}
          <h3 className="text-lg md:text-xl font-bold text-white leading-relaxed">
            {question.question_text}
          </h3>
          {question.media_url && (
            <div className="rounded-xl overflow-hidden border border-[#1E2D4A] bg-[#080D14] max-w-xl">
              <img src={question.media_url} alt="Question visual" className="max-h-72 w-full object-contain" />
            </div>
          )}

          {/* Interactive Answer Input based on Question Type */}
          {question.question_type === 'MCQ_SINGLE' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              {(question.options || []).map((opt, i) => {
                const colors = [
                  'hover:border-[#F43F5E] hover:bg-[#F43F5E]/10',
                  'hover:border-[#38BDF8] hover:bg-[#38BDF8]/10',
                  'hover:border-[#F59E0B] hover:bg-[#F59E0B]/10',
                  'hover:border-[#10B981] hover:bg-[#10B981]/10'
                ];
                const isSelected = selectedAnswer === opt.id || selectedAnswer === opt.option_key || selectedAnswer === opt.option_text;

                return (
                  <button
                    key={opt.id || i}
                    disabled={isAnswerSubmitted || (!isSelfPaced && remainingSeconds <= 0)}
                    onClick={() => {
                      setSelectedAnswer(opt.id);
                      handleSubmitAnswer(opt.id);
                    }}
                    className={`p-4 rounded-2xl border-2 text-left flex items-center justify-between transition-all ${
                      isSelected
                        ? 'bg-[#10B981]/25 border-[#10B981] text-white shadow-lg shadow-[#10B981]/20 ring-2 ring-[#34D399]/30'
                        : `bg-[#121D32] border-[#1F304E] text-[#CBD5E1] ${colors[i % 4]}`
                    } ${isAnswerSubmitted ? (isSelected ? 'cursor-default opacity-100' : 'cursor-not-allowed opacity-50') : ''}`}
                  >
                    <div className="flex items-center gap-3">
                      <span className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs ${
                        isSelected ? 'bg-[#10B981] text-[#022C22]' : 'bg-[#0B111D] text-white'
                      }`}>
                        {opt.option_key || String.fromCharCode(65 + i)}
                      </span>
                      <span className="text-sm font-semibold">{opt.option_text}</span>
                    </div>
                    {isSelected && (
                      <span className="flex items-center gap-1.5 text-[11px] font-bold text-[#34D399] shrink-0">
                        Selected <Check size={16} className="text-[#34D399]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {question.question_type === 'MCQ_MULTI' && (
            <div className="space-y-3 pt-2">
              {(question.options || []).map((opt, i) => {
                const isChecked = multiSelected.includes(opt.id);
                return (
                  <button
                    key={opt.id || i}
                    disabled={isAnswerSubmitted || (!isSelfPaced && remainingSeconds <= 0)}
                    onClick={() => {
                      const updated = isChecked
                        ? multiSelected.filter(id => id !== opt.id)
                        : [...multiSelected, opt.id];
                      setMultiSelected(updated);
                    }}
                    className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between transition-all ${
                      isChecked
                        ? 'bg-[#10B981]/20 border-[#10B981] text-white'
                        : 'bg-[#121D32] border-[#1F304E] text-[#CBD5E1] hover:border-[#38BDF8]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-6 h-6 rounded bg-[#0B111D] flex items-center justify-center text-xs font-bold">
                        {opt.option_key || String.fromCharCode(65 + i)}
                      </span>
                      <span className="text-xs font-semibold">{opt.option_text}</span>
                    </div>
                    {isChecked && <Check size={16} className="text-[#34D399]" />}
                  </button>
                );
              })}

              {!isAnswerSubmitted && (
                <button
                  onClick={() => handleSubmitAnswer(multiSelected)}
                  disabled={multiSelected.length === 0}
                  className="w-full btn-emerald-primary text-xs py-3 font-bold mt-2"
                >
                  Lock In Choices ({multiSelected.length} Selected)
                </button>
              )}
            </div>
          )}

          {question.question_type === 'TRUE_FALSE' && (
            <div className="grid grid-cols-2 gap-4 pt-2">
              {['True', 'False'].map(choice => {
                const isSelected = selectedAnswer.toLowerCase() === choice.toLowerCase();
                return (
                  <button
                    key={choice}
                    disabled={isAnswerSubmitted || (!isSelfPaced && remainingSeconds <= 0)}
                    onClick={() => {
                      setSelectedAnswer(choice);
                      handleSubmitAnswer(choice);
                    }}
                    className={`py-6 rounded-2xl border text-center font-black text-lg transition-all ${
                      isSelected
                        ? 'bg-[#10B981]/25 border-[#10B981] text-white'
                        : 'bg-[#121D32] border-[#1F304E] text-[#CBD5E1] hover:border-[#38BDF8]'
                    }`}
                  >
                    {choice}
                  </button>
                );
              })}
            </div>
          )}

          {['FILL_BLANK', 'SHORT_ANSWER', 'NUMERICAL'].includes(question.question_type) && (
            <div className="space-y-3 pt-2">
              <input
                type={question.question_type === 'NUMERICAL' ? 'number' : 'text'}
                step="any"
                disabled={isAnswerSubmitted || (!isSelfPaced && remainingSeconds <= 0)}
                value={selectedAnswer}
                onChange={(e) => setSelectedAnswer(e.target.value)}
                placeholder="Type your answer here..."
                className="input-field text-sm py-3 font-mono"
              />
              {!isAnswerSubmitted && (
                <button
                  onClick={() => handleSubmitAnswer(selectedAnswer)}
                  disabled={!selectedAnswer.trim()}
                  className="w-full btn-emerald-primary text-xs py-3 font-bold"
                >
                  Submit Answer
                </button>
              )}
            </div>
          )}

          {/* Submission Confirmation Indicator */}
          {isAnswerSubmitted && (
            <div className="p-4 rounded-xl bg-[#0A1E1E] border border-[#10B981]/40 text-center space-y-1 animate-fadeIn">
              <span className="text-xs font-bold text-[#34D399] flex items-center justify-center gap-1.5">
                <CheckCircle2 size={16} /> Answer Locked In!
              </span>
              <p className="text-[11px] text-[#94A3B8]">
                Waiting for the timer to expire or for all classmates to finish answering...
              </p>
            </div>
          )}

        </div>
      )}

      {/* Self-Paced Submitted Waiting View */}
      {joined && status === 'QUESTION_ACTIVE' && isSelfPacedSubmitted && (
        <div className="dashboard-card p-8 text-center space-y-4 border border-[#10B981]/40 bg-[#0E1626] animate-fadeIn">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#10B981]/20 text-[#34D399] flex items-center justify-center">
            <CheckCircle2 size={30} />
          </div>
          <h3 className="text-xl font-black text-white">Exam Submitted!</h3>
          <p className="text-xs text-[#94A3B8]">
            Your answers have been recorded. Current Score: <strong className="text-[#34D399]">{currentScore} pts</strong>
          </p>
        </div>
      )}

      {/* Live Student Leaderboard (Visible during exam when permitted by leaderboardMode) */}
      {joined && ['QUESTION_ACTIVE', 'QUESTION_ENDED', 'PAUSED'].includes(status) && sessionSettings?.leaderboardMode !== 'DISABLED' && leaderboard.length > 0 && (
        <div className="dashboard-card p-4 space-y-3 border border-[#1F304E] bg-[#0B111D]">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#FBBF24] flex items-center gap-2">
              <Trophy size={14} /> Live Standings {myRank > 0 ? `(Your Rank: #${myRank})` : ''}
            </h4>
            <span className="text-[10px] text-[#94A3B8]">{leaderboard.length} Participants</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {leaderboard.slice(0, 6).map((item, idx) => (
              <div
                key={item.userId || idx}
                className={`px-3 py-2 rounded-xl border flex items-center justify-between text-xs ${
                  item.rank === myRank ? 'bg-[#10B981]/15 border-[#10B981]/40 text-white' : 'bg-[#121D32] border-[#1F304E] text-[#CBD5E1]'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <span className="font-mono font-bold text-[#FBBF24]">#{item.rank}</span>
                  <span className="truncate font-semibold">{item.displayName}</span>
                </span>
                <span className="font-mono font-bold text-[#34D399] shrink-0">{item.score} pts</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 5. QUESTION ENDED (Solution & Points Feedback) */}
      {/* ------------------------------------------------------------- */}
      {joined && status === 'QUESTION_ENDED' && answerResult && (
        <div className="dashboard-card p-6 md:p-8 space-y-6 text-center animate-fadeIn">
          
          <div className="w-16 h-16 mx-auto rounded-3xl flex items-center justify-center text-white shadow-xl">
            {answerResult.isCorrect ? (
              <div className="w-16 h-16 rounded-3xl bg-[#10B981] text-white flex items-center justify-center shadow-lg shadow-[#10B981]/30">
                <Check size={36} />
              </div>
            ) : (
              <div className="w-16 h-16 rounded-3xl bg-[#F43F5E] text-white flex items-center justify-center shadow-lg shadow-[#F43F5E]/30">
                <X size={36} />
              </div>
            )}
          </div>

          <div>
            <h3 className="text-2xl font-black text-white">
              {answerResult.isCorrect ? 'Correct!' : 'Incorrect'}
            </h3>
            <p className="text-xs text-[#94A3B8] mt-1">
              +{answerResult.earnedScore} points earned this round
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#0E1626] border border-[#1B2A44] text-left text-xs space-y-2">
            <div>
              <span className="text-[#94A3B8] font-bold block">Correct Solution:</span>
              <span className="text-white font-mono font-bold text-sm">{answerResult.correctAnswer}</span>
            </div>
            {answerResult.explanation && (
              <p className="text-[#CBD5E1] pt-1 border-t border-[#1F304E]">
                {answerResult.explanation}
              </p>
            )}
          </div>

          <div className="text-xs text-[#64748B]">
            Waiting for teacher to reveal the round leaderboard...
          </div>

        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 6. LEADERBOARD VIEW */}
      {/* ------------------------------------------------------------- */}
      {joined && status === 'LEADERBOARD' && (
        <div className="dashboard-card p-6 md:p-8 space-y-6 animate-fadeIn">
          
          <div className="text-center space-y-1">
            <span className="text-[11px] font-bold text-[#F59E0B] uppercase tracking-wider flex items-center justify-center gap-1">
              <Trophy size={14} /> Leaderboard
            </span>
            <h3 className="text-xl font-black text-white">Round Standings</h3>
          </div>

          {/* Personal Rank Highlight Banner */}
          <div className="p-4 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/40 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#10B981] text-black font-black font-mono flex items-center justify-center text-base">
                #{myRank || '-'}
              </div>
              <div>
                <p className="text-xs font-bold text-white">Your Rank</p>
                <p className="text-[11px] text-[#34D399] font-medium">{user?.name}</p>
              </div>
            </div>
            <span className="text-base font-black text-white font-mono">
              {currentScore} pts
            </span>
          </div>

          {/* Top Leaderboard */}
          <div className="space-y-2 pt-2">
            {leaderboard.map((item, idx) => (
              <div
                key={item.id || idx}
                className={`p-3 rounded-xl border flex items-center justify-between text-xs font-semibold ${
                  item.userId === user?.id
                    ? 'bg-[#10B981]/10 border-[#10B981]/40 text-white'
                    : 'bg-[#121D32] border-[#1F304E] text-[#94A3B8]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono font-bold text-white w-5">#{item.rank}</span>
                  <span className="text-white truncate max-w-[150px]">{item.displayName}</span>
                </div>
                <span className="font-mono font-bold text-[#34D399]">{item.score} pts</span>
              </div>
            ))}
          </div>

          <div className="text-center text-xs text-[#64748B]">
            Waiting for next question...
          </div>

        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 7. FINAL PODIUM CELEBRATION */}
      {/* ------------------------------------------------------------- */}
      {joined && status === 'COMPLETED' && podiumData && (
        <div className="dashboard-card p-8 text-center space-y-6 border-2 border-[#10B981]/40 bg-gradient-to-b from-[#10B981]/15 to-[#080D14] animate-fadeIn">
          <Sparkles size={36} className="text-[#34D399] mx-auto animate-bounce" />
          <h2 className="text-2xl font-black text-white">Quiz Completed!</h2>

          <div className="p-4 rounded-2xl bg-[#0B111D] border border-[#1F304E] max-w-sm mx-auto space-y-1">
            <span className="text-xs text-[#94A3B8]">Your Final Score</span>
            <p className="text-3xl font-black text-[#34D399] font-mono">{currentScore} pts</p>
            {myRank > 0 && (
              <p className="text-xs font-bold text-[#FBBF24]">Final Rank: #{myRank}</p>
            )}
          </div>

          {/* Final Leaderboard with Points & Flags */}
          {sessionSettings?.leaderboardMode !== 'DISABLED' && (podiumData?.leaderboard?.length > 0 || leaderboard.length > 0) && (
            <div className="max-w-xl mx-auto text-left space-y-2.5 pt-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#FBBF24] flex items-center justify-center gap-2">
                <Trophy size={15} /> Final Leaderboard &amp; Integrity Status
              </h4>
              <div className="space-y-2">
                {(podiumData?.leaderboard?.length > 0 ? podiumData.leaderboard : leaderboard).map((item, idx) => (
                  <div
                    key={item.userId || idx}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                      item.rank === myRank
                        ? 'bg-[#10B981]/15 border-[#10B981]/50 text-white'
                        : 'bg-[#0B111D] border-[#1F304E] text-[#CBD5E1]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`w-6 h-6 rounded-lg flex items-center justify-center font-mono font-bold text-[11px] shrink-0 ${
                        item.rank === 1 ? 'bg-[#F59E0B] text-black' : item.rank === 2 ? 'bg-[#94A3B8] text-black' : item.rank === 3 ? 'bg-[#D97706] text-white' : 'bg-[#1F304E] text-[#94A3B8]'
                      }`}>
                        #{item.rank || idx + 1}
                      </span>
                      <span className="truncate font-bold">{item.displayName}</span>
                      {item.isGuest && (
                        <span className="text-[9px] font-extrabold uppercase bg-[#38BDF8]/20 text-[#38BDF8] px-1.5 py-0.5 rounded shrink-0">
                          GUEST
                        </span>
                      )}
                      {item.isFlagged ? (
                        <span className="text-[10px] font-extrabold text-[#FB7185] bg-[#F43F5E]/20 px-1.5 py-0.5 rounded border border-[#F43F5E]/40 shrink-0">
                          🚩 Flagged
                        </span>
                      ) : item.warningCount > 0 ? (
                        <span className="text-[10px] font-bold text-[#F59E0B] bg-[#F59E0B]/20 px-1.5 py-0.5 rounded border border-[#F59E0B]/40 shrink-0">
                          ⚠️ {item.warningCount} Warning
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-[#34D399] bg-[#10B981]/15 px-1.5 py-0.5 rounded shrink-0">
                          ✓ Clean
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0 font-mono">
                      <span className="text-[11px] text-[#94A3B8]">{item.correctCount || 0} ✓</span>
                      <span className="font-black text-[#34D399]">{item.score} pts</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <button
            onClick={onBack}
            className="btn-emerald-primary text-xs py-3 px-6 font-bold"
          >
            Back to Learner Dashboard
          </button>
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
                  {violationModal.action === 'FLAG' ? 'LIVE TEST FLAGGED!' : 'Warning: Fullscreen Mode Exited!'}
                </h3>
                <p className="text-xs text-[#94A3B8]">
                  {violationModal.action === 'FLAG'
                    ? 'Multiple tab switches or fullscreen exits detected'
                    : violationModal.action === 'FULLSCREEN_WARNING'
                      ? `Fullscreen Exit Warning ${violationModal.count} of 3 (3rd exit quits quiz)`
                      : 'Fullscreen exit / Tab change detected'}
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0B111D] border border-[#1F304E] text-xs text-[#CBD5E1] leading-relaxed space-y-2">
              {violationModal.action === 'FLAG' ? (
                <>
                  <p className="font-bold text-[#FB7185]">
                    Your live quiz participation has been permanently FLAGGED on the teacher's screen!
                  </p>
                  <p className="text-[11px] text-[#94A3B8]">
                    Your host has received a real-time cheating violation alert. You can continue answering, but your score and standing are under instructor review.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-white">
                    Leaving full screen or switching browser tabs is strictly prohibited during live assessments.
                  </p>
                  <p className="text-[11px] text-[#F59E0B]">
                    Exiting fullscreen 3 times will automatically quit your quiz. Stay in fullscreen mode until the session ends.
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
                Return to Fullscreen &amp; Continue &rarr;
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
