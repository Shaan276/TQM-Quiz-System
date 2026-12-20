const express = require('express');
const crypto = require('crypto');
const { dbGet, dbAll, dbRun } = require('../database');
const { authenticateToken, requireRole, requirePermission, signAccessToken } = require('../middleware/auth');
const { liveSessionManager } = require('../services/liveSessionManager');

const router = express.Router();

// -------------------------------------------------------------
// 1. POST /api/v1/live-sessions - Host creates a live session
// -------------------------------------------------------------
router.post('/', authenticateToken, requirePermission('live:host'), async (req, res, next) => {
  try {
    const { quizId, options: bodyOptions, ...restBody } = req.body || {};
    const mergedOptions = { ...(bodyOptions || {}), ...restBody };

    if (!quizId) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_INVALID_REQUEST', message: 'quizId is required to host a session' }
      });
    }

    if (!req.user.name) {
      const userRow = await dbGet(`SELECT name FROM users WHERE id = ?`, [req.user.id]);
      if (userRow?.name) {
        req.user.name = userRow.name;
      }
    }

    const sessionState = await liveSessionManager.createSession(quizId, req.user, mergedOptions);

    res.status(201).json({
      success: true,
      data: {
        sessionId: sessionState.id,
        joinCode: sessionState.joinCode,
        quizTitle: sessionState.quizTitle,
        quizCategory: sessionState.quizCategory,
        totalQuestions: sessionState.totalQuestions,
        status: sessionState.status,
        settings: sessionState.settings
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 2. GET /api/v1/live-sessions/my - Teacher's hosted sessions history
// -------------------------------------------------------------
router.get('/my', authenticateToken, requirePermission('live:host'), async (req, res, next) => {
  try {
    const sessions = await dbAll(
      `SELECT s.*, q.title as quiz_title, q.category as quiz_category,
        (SELECT COUNT(*) FROM session_participants WHERE session_id = s.id) as participant_count,
        (SELECT display_name FROM session_participants WHERE session_id = s.id ORDER BY score DESC, rank ASC LIMIT 1) as winner_name,
        (SELECT MAX(score) FROM session_participants WHERE session_id = s.id) as highest_score
       FROM quiz_sessions s
       JOIN quizzes q ON s.quiz_id = q.id
       WHERE s.host_id = ? AND s.status NOT IN ('LOBBY', 'CANCELLED')
       ORDER BY s.created_at DESC LIMIT 50`,
      [req.user.id]
    );

    res.json({
      success: true,
      data: { sessions }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 2b. GET /api/v1/live-sessions/history/my - Student's participated sessions history
// -------------------------------------------------------------
router.get('/history/my', authenticateToken, async (req, res, next) => {
  try {
    const participations = await dbAll(
      `SELECT sp.id as participation_id, sp.score, sp.correct_count, sp.rank, sp.joined_at,
              sp.warning_count, sp.is_flagged, sp.flag_reason,
              qs.id as session_id, qs.join_code, qs.status as session_status, qs.created_at as session_date,
              qs.total_questions,
              q.id as quiz_id, q.title as quiz_title, q.category as quiz_category,
              u.name as host_name
       FROM session_participants sp
       JOIN quiz_sessions qs ON sp.session_id = qs.id
       JOIN quizzes q ON qs.quiz_id = q.id
       JOIN users u ON qs.host_id = u.id
       WHERE sp.user_id = ? AND qs.status NOT IN ('LOBBY', 'CANCELLED')
       ORDER BY sp.joined_at DESC LIMIT 50`,
      [req.user.id]
    );

    res.json({
      success: true,
      data: { participations }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 2c. POST /api/v1/live-sessions/guest-join - Join live multiplayer without login
// -------------------------------------------------------------
router.post('/guest-join', async (req, res, next) => {
  try {
    const { joinCode: rawCode, displayName: rawName } = req.body || {};
    const joinCode = String(rawCode || '').trim().toUpperCase();
    const displayName = String(rawName || '').trim();

    if (!joinCode || !displayName) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_VALIDATION', message: 'Session PIN and Display Name are required.' }
      });
    }

    const session = await liveSessionManager.ensureSessionLoaded(joinCode);
    const dbSession = await dbGet(
      `SELECT s.*, q.title as quiz_title, q.category as quiz_category, u.name as host_name
       FROM quiz_sessions s
       JOIN quizzes q ON s.quiz_id = q.id
       JOIN users u ON s.host_id = u.id
       WHERE UPPER(s.join_code) = ?`,
      [joinCode]
    );

    if (!session && !dbSession) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_SESSION_NOT_FOUND', message: 'No live session found with this PIN.' }
      });
    }

    const effectiveStatus = session ? session.status : dbSession.status;
    if (['COMPLETED', 'CANCELLED'].includes(effectiveStatus)) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_SESSION_ENDED', message: `This session has already ${effectiveStatus.toLowerCase()}.` }
      });
    }

    let sessSettings = {};
    try {
      sessSettings = session?.settings || JSON.parse(dbSession?.settings || '{}');
    } catch {}
    if (sessSettings.allowGuests === false) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_GUEST_DISABLED', message: 'This live session requires an authenticated student account.' }
      });
    }
    if (effectiveStatus !== 'LOBBY' && !sessSettings.allowLateJoin) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_LATE_JOIN_DISABLED', message: 'Quiz has already started. Joining after start is disabled by the teacher.' }
      });
    }

    const targetSessionId = session ? session.id : dbSession.id;
    const cleanName = displayName.slice(0, 60);

    // Deduplicate rapid double-clicks / retries in LOBBY with same guest name
    let guestId = null;
    if (effectiveStatus === 'LOBBY') {
      const existingGuest = await dbGet(
        `SELECT user_id FROM session_participants
         WHERE session_id = ? AND user_id LIKE 'guest-%' AND LOWER(display_name) = LOWER(?)
         LIMIT 1`,
        [targetSessionId, cleanName]
      );
      if (existingGuest?.user_id) {
        guestId = existingGuest.user_id;
      }
    }

    if (!guestId) {
      guestId = `guest-${crypto.randomUUID()}`;
      await dbRun(
        `INSERT INTO users (id, email, password_hash, name, role, account_type, is_verified, approval_status)
         VALUES (?, ?, 'GUEST_NO_LOGIN', ?, 'STUDENT', 'INDIVIDUAL', 1, 'APPROVED')`,
        [guestId, `${guestId}@guest.qubeix.local`, cleanName]
      );
    }

    const guestToken = signAccessToken({
      id: guestId,
      email: `${guestId}@guest.qubeix.local`,
      name: displayName.slice(0, 60),
      role: 'STUDENT',
      workspaceType: 'INDIVIDUAL',
      isGuest: true
    });

    res.status(201).json({
      success: true,
      data: {
        accessToken: guestToken,
        user: { id: guestId, name: displayName.slice(0, 60), role: 'STUDENT', isGuest: true },
        session: {
          sessionId: session ? session.id : dbSession.id,
          joinCode,
          quizTitle: session ? session.quizTitle : dbSession.quiz_title,
          quizCategory: session ? session.quizCategory : dbSession.quiz_category,
          hostName: session ? session.hostName : dbSession.host_name,
          status: effectiveStatus,
          totalQuestions: session ? session.totalQuestions : dbSession.total_questions,
          participantsCount: session ? session.participants.size : 0
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 3. GET /api/v1/live-sessions/code/:joinCode - Validate PIN & Preview
// -------------------------------------------------------------
router.get('/code/:joinCode', authenticateToken, async (req, res, next) => {
  try {
    const joinCode = req.params.joinCode.trim().toUpperCase();
    const session = await liveSessionManager.ensureSessionLoaded(joinCode);

    const dbSession = await dbGet(
      `SELECT s.*, q.title as quiz_title, u.name as host_name, u.organization_id as host_org_id
       FROM quiz_sessions s 
       JOIN quizzes q ON s.quiz_id = q.id 
       JOIN users u ON s.host_id = u.id 
       WHERE UPPER(s.join_code) = ?`,
      [joinCode]
    );

    if (!session) {
      if (!dbSession) {
        return res.status(404).json({
          success: false,
          error: { code: 'ERR_SESSION_NOT_FOUND', message: 'No live session found with this code' }
        });
      }

      if (['COMPLETED', 'CANCELLED'].includes(dbSession.status)) {
        return res.status(400).json({
          success: false,
          error: { code: 'ERR_SESSION_ENDED', message: `This session has already ${dbSession.status.toLowerCase()}` }
        });
      }
    }

    // Enforce organization isolation for joining students (skip for guest multiplayer)
    const callerRole = (req.user.role || '').toUpperCase();
    if (!req.user.isGuest && (callerRole === 'STUDENT' || callerRole === 'LEARNER') && dbSession?.host_org_id) {
      const student = await dbGet(`SELECT organization_id FROM users WHERE id = ?`, [req.user.id]);
      if (student?.organization_id && student.organization_id !== dbSession.host_org_id) {
        return res.status(403).json({
          success: false,
          error: { code: 'ERR_FORBIDDEN', message: 'Access denied: this live session belongs to a different organization.' }
        });
      }
    }

    const participantsCount = session ? session.participants.size : 0;

    res.json({
      success: true,
      data: {
        sessionId: session ? session.id : null,
        joinCode,
        quizTitle: session ? session.quizTitle : 'Live Quiz',
        quizCategory: session ? session.quizCategory : 'General',
        hostName: session ? session.hostName : 'Host',
        status: session ? session.status : 'LOBBY',
        totalQuestions: session ? session.totalQuestions : 0,
        participantsCount
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 4. GET /api/v1/live-sessions/:id - Get session state
// -------------------------------------------------------------
router.get('/:id', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const session = liveSessionManager.getSession(id);

    if (session) {
      return res.json({
        success: true,
        data: {
          sessionId: session.id,
          joinCode: session.joinCode,
          quizTitle: session.quizTitle,
          quizCategory: session.quizCategory,
          hostId: session.hostId,
          hostName: session.hostName,
          status: session.status,
          currentQuestionIndex: session.currentQuestionIndex,
          totalQuestions: session.totalQuestions,
          participantsCount: session.participants.size
        }
      });
    }

    const dbSession = await dbGet(`SELECT * FROM quiz_sessions WHERE id = ?`, [id]);
    if (!dbSession) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Session not found' }
      });
    }

    res.json({
      success: true,
      data: {
        sessionId: dbSession.id,
        joinCode: dbSession.join_code,
        hostId: dbSession.host_id,
        status: dbSession.status,
        currentQuestionIndex: dbSession.current_question_index,
        totalQuestions: dbSession.total_questions
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 5. GET /api/v1/live-sessions/:id/leaderboard - Session Leaderboard
// -------------------------------------------------------------
router.get('/:id/leaderboard', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const session = liveSessionManager.getSession(id);

    if (session) {
      const list = Array.from(session.participants.values()).map(p => ({
        id: p.id,
        userId: p.userId,
        displayName: p.displayName,
        score: p.score,
        correctCount: p.correctCount,
        rank: p.rank,
        warningCount: p.warningCount || 0,
        isFlagged: p.isFlagged || false,
        flagReason: p.flagReason || ''
      }));
      list.sort((a, b) => b.score - a.score);

      return res.json({
        success: true,
        data: { leaderboard: list }
      });
    }

    const participants = await dbAll(
      `SELECT id, user_id, display_name, score, correct_count, rank, warning_count, is_flagged, flag_reason 
       FROM session_participants 
       WHERE session_id = ? 
       ORDER BY score DESC, rank ASC`,
      [id]
    );

    res.json({
      success: true,
      data: { leaderboard: participants }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 6. GET /api/v1/live-sessions/:id/results - Full results summary
// -------------------------------------------------------------
router.get('/:id/results', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const sessionRow = await dbGet(
      `SELECT s.*, q.title as quiz_title, u.name as host_name 
       FROM quiz_sessions s
       JOIN quizzes q ON s.quiz_id = q.id
       JOIN users u ON s.host_id = u.id
       WHERE s.id = ?`,
      [id]
    );

    if (!sessionRow) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Session not found' }
      });
    }

    const participants = await dbAll(
      `SELECT id, user_id, display_name, score, correct_count, rank, warning_count, is_flagged, flag_reason 
       FROM session_participants 
       WHERE session_id = ? 
       ORDER BY score DESC`,
      [id]
    );

    const answers = await dbAll(
      `SELECT a.*, p.display_name 
       FROM session_answers a 
       JOIN session_participants p ON a.participant_id = p.id 
       WHERE a.session_id = ?`,
      [id]
    );

    res.json({
      success: true,
      data: {
        session: sessionRow,
        participants,
        answers,
        podium: {
          first: participants[0] || null,
          second: participants[1] || null,
          third: participants[2] || null
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 7. DELETE /api/v1/live-sessions/:id - Delete session from history
// -------------------------------------------------------------
router.delete('/:id', authenticateToken, requireRole('TEACHER', 'SUPER_ADMIN'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const session = await dbGet(`SELECT * FROM quiz_sessions WHERE id = ?`, [id]);
    if (!session) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Session not found' }
      });
    }

    if (req.user.role !== 'SUPER_ADMIN' && session.host_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_FORBIDDEN', message: 'You can only delete your own hosted sessions' }
      });
    }

    // Clean up active in-memory state
    liveSessionManager.removeSession(id);

    // Delete child records first to ensure clean deletion
    await dbRun(`DELETE FROM session_answers WHERE session_id = ?`, [id]);
    await dbRun(`DELETE FROM session_participants WHERE session_id = ?`, [id]);
    await dbRun(`DELETE FROM quiz_sessions WHERE id = ?`, [id]);

    res.json({
      success: true,
      message: 'Live session deleted successfully'
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 8. HTTP Fallback Endpoints for Serverless / No-WebSocket Environments (e.g. Vercel)
// -------------------------------------------------------------
router.post('/:id/join-http', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const session = await liveSessionManager.ensureSessionLoaded(id);
    if (!session) {
      return res.status(404).json({ success: false, error: { message: 'Live session not found or expired' } });
    }
    const existing = session.participants.get(req.user.id);
    if (!existing) {
      if (session.status !== 'LOBBY' && !session.settings?.allowLateJoin) {
        return res.status(403).json({
          success: false,
          error: { code: 'ERR_LATE_JOIN_DISABLED', message: 'Quiz has already started. Joining after start is disabled by the teacher.' }
        });
      }
      const spId = `sp-${id}-${req.user.id}`;
      session.participants.set(req.user.id, {
        id: spId,
        userId: req.user.id,
        displayName: req.user.name || req.user.email || 'Participant',
        isGuest: !!req.user.isGuest,
        score: 0,
        streak: 0,
        correctCount: 0,
        incorrectCount: 0,
        warningCount: 0,
        isFlagged: false,
        connected: true,
        sockets: new Set(),
        ws: null
      });
      await dbRun(
        `INSERT OR IGNORE INTO session_participants (id, session_id, user_id, display_name, score, correct_count, rank, is_connected)
         VALUES (?, ?, ?, ?, 0, 0, 0, 1)`,
        [spId, id, req.user.id, req.user.name || 'Participant']
      );
    } else {
      existing.connected = true;
    }

    res.json({
      success: true,
      data: {
        sessionId: session.id,
        joinCode: session.joinCode,
        quizTitle: session.quizTitle,
        hostName: session.hostName,
        status: session.status,
        totalQuestions: session.totalQuestions
      }
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/poll', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const session = await liveSessionManager.ensureSessionLoaded(id);
    if (!session) {
      const dbSess = await dbGet(`SELECT * FROM quiz_sessions WHERE id = ?`, [id]);
      if (!dbSess) {
        return res.status(404).json({ success: false, error: { message: 'Session not found' } });
      }
      return res.json({
        success: true,
        data: {
          sessionId: dbSess.id,
          joinCode: dbSess.join_code,
          status: dbSess.status,
          currentQuestionIndex: dbSess.current_question_index,
          totalQuestions: dbSess.total_questions,
          participants: [],
          leaderboard: []
        }
      });
    }

    const isHost = session.hostId === req.user.id;
    const qIdx = session.currentQuestionIndex;
    const rawQ = qIdx >= 0 && qIdx < session.questions.length ? session.questions[qIdx] : null;
    const sanitizedQ = rawQ ? {
      id: rawQ.id,
      question_text: rawQ.question_text,
      question_type: rawQ.question_type,
      marks: rawQ.marks,
      time_limit_sec: rawQ.time_limit_sec,
      options: (rawQ.options || []).map(o => ({
        id: o.id,
        option_key: o.option_key,
        option_text: o.option_text
      }))
    } : null;

    const allSessionAnswers = await dbAll(
      `SELECT sp.user_id, sa.question_id, sa.user_answer, sa.is_correct, sa.earned_score, sa.time_taken_ms
       FROM session_answers sa
       JOIN session_participants sp ON sa.participant_id = sp.id
       WHERE sa.session_id = ?`,
      [session.id]
    );

    const perUserStats = new Map();
    const myAnswersMap = {};
    for (const a of allSessionAnswers) {
      const prev = perUserStats.get(a.user_id) || { answeredCount: 0, totalTimeMs: 0 };
      prev.answeredCount += 1;
      prev.totalTimeMs += (a.time_taken_ms || 0);
      perUserStats.set(a.user_id, prev);
      if (a.user_id === req.user.id) {
        myAnswersMap[a.question_id] = a.user_answer;
      }
    }

    const submittedSet = new Set(Array.isArray(session.settings?.submittedUsers) ? session.settings.submittedUsers : []);
    const totalQCount = session.totalQuestions || session.questions?.length || 1;
    const isSelfPaced = Boolean(session.settings?.selfPaced);

    const participants = Array.from(session.participants.values()).map(p => {
      const uStats = perUserStats.get(p.userId) || { answeredCount: 0, totalTimeMs: 0 };
      const isSubmitted = submittedSet.has(p.userId) || (uStats.answeredCount >= totalQCount && isSelfPaced);
      const isGuest = String(p.userId).startsWith('guest-');
      let liveStatus = 'ACTIVE';
      if (isSubmitted) liveStatus = 'SUBMITTED';
      else if (p.isFlagged) liveStatus = 'FLAGGED';
      else if (!p.connected) liveStatus = 'DISCONNECTED';
      else if (session.status === 'LOBBY' || uStats.answeredCount === 0) liveStatus = session.status === 'LOBBY' ? 'JOINED' : 'NOT_STARTED';

      return {
        userId: p.userId,
        displayName: p.displayName,
        isGuest,
        score: p.score,
        correctCount: p.correctCount || 0,
        answeredCount: uStats.answeredCount,
        progressPct: Math.min(100, Math.round((uStats.answeredCount / totalQCount) * 100)),
        totalTimeMs: uStats.totalTimeMs,
        streak: p.streak,
        warningCount: p.warningCount,
        isFlagged: p.isFlagged,
        connected: p.connected,
        isSubmitted,
        liveStatus,
        needsAttention: Boolean(p.isFlagged || p.warningCount > 0 || !p.connected)
      };
    });

    const tieBreaker = session.settings?.tieBreaker || 'FASTEST_TIME';
    const sortedParticipants = [...participants].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (tieBreaker === 'HIGHEST_ACCURACY') {
        if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
        return a.totalTimeMs - b.totalTimeMs;
      }
      if (a.totalTimeMs !== b.totalTimeMs) return a.totalTimeMs - b.totalTimeMs;
      return b.correctCount - a.correctCount;
    });

    const fullLeaderboard = sortedParticipants.map((p, idx) => ({ ...p, rank: idx + 1 }));
    const leaderboardMode = session.settings?.leaderboardMode || 'LIVE';
    const anonymousLeaderboard = Boolean(session.settings?.anonymousLeaderboard);
    const iAmSubmitted = submittedSet.has(req.user.id);

    let visibleLeaderboard = fullLeaderboard;
    if (!isHost) {
      if (leaderboardMode === 'DISABLED') {
        visibleLeaderboard = [];
      } else if (leaderboardMode === 'AFTER_SUBMISSION' && session.status !== 'COMPLETED' && !iAmSubmitted) {
        visibleLeaderboard = [];
      } else if (anonymousLeaderboard) {
        visibleLeaderboard = fullLeaderboard.map(item => ({
          ...item,
          displayName: item.userId === req.user.id ? `${item.displayName} (You)` : `Participant #${item.rank}`
        }));
      }
    }

    const me = session.participants.get(req.user.id);
    const myRankObj = fullLeaderboard.find(l => l.userId === req.user.id);
    let answeredCount = 0;
    let myAns = null;
    let questionResult = null;
    if (rawQ) {
      const dbAnswers = allSessionAnswers.filter(a => a.question_id === rawQ.id);
      answeredCount = dbAnswers.length;
      myAns = dbAnswers.find(a => a.user_id === req.user.id) || null;

      if (session.status === 'QUESTION_ENDED') {
        const distribution = {};
        for (const a of dbAnswers) {
          const key = a.user_answer || '(No Answer)';
          distribution[key] = (distribution[key] || 0) + 1;
        }
        let correctAnswerDisplay = rawQ.correct_answer || '';
        if (!correctAnswerDisplay && Array.isArray(rawQ.options)) {
          const correctOpts = rawQ.options.filter(o => o.is_correct === 1 || o.is_correct === true);
          if (correctOpts.length > 0) {
            correctAnswerDisplay = correctOpts.map(o => o.option_text).join(', ');
          }
        }
        questionResult = {
          questionIndex: qIdx,
          correctAnswer: correctAnswerDisplay,
          explanation: rawQ.explanation || '',
          distribution,
          totalAnswered: dbAnswers.length,
          isCorrect: myAns ? Boolean(myAns.is_correct) : false,
          earnedScore: myAns ? (myAns.earned_score || 0) : 0
        };
      }
    }

    const sanitizedQuestions = isSelfPaced && !isHost && session.status === 'QUESTION_ACTIVE'
      ? (session.questions || []).map(q => ({
          id: q.id,
          question_text: q.question_text,
          question_type: q.question_type,
          time_limit_sec: q.time_limit_sec,
          marks: q.marks,
          options: (q.options || []).map(o => ({
            id: o.id,
            option_key: o.option_key,
            option_text: o.option_text
          }))
        }))
      : null;

    let remainingSeconds = 0;
    if (session.status === 'PAUSED') {
      remainingSeconds = Math.max(0, Math.ceil((session.pausedRemainingMs || 0) / 1000));
    } else if (session.status === 'QUESTION_ACTIVE' && session.serverEndTime) {
      remainingSeconds = Math.max(0, Math.ceil((session.serverEndTime - Date.now()) / 1000));
    } else if (rawQ) {
      remainingSeconds = rawQ.time_limit_sec || 60;
    }

    res.json({
      success: true,
      data: {
        sessionId: session.id,
        joinCode: session.joinCode,
        quizTitle: session.quizTitle,
        quizCategory: session.quizCategory,
        hostName: session.hostName,
        status: session.status,
        currentQuestionIndex: qIdx,
        totalQuestions: session.totalQuestions,
        currentQuestion: isHost ? rawQ : sanitizedQ,
        questions: sanitizedQuestions,
        myAnswersMap: isSelfPaced ? myAnswersMap : undefined,
        isSubmitted: iAmSubmitted,
        settings: session.settings || {},
        announcement: session.settings?.announcement || null,
        participants,
        answeredCount,
        remainingSeconds,
        leaderboard: visibleLeaderboard,
        userScore: me?.score || 0,
        userRank: myRankObj?.rank || 0,
        alreadyAnswered: Boolean(myAns),
        userAnswer: myAns?.user_answer || '',
        questionResult
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/action', authenticateToken, requirePermission('live:host'), async (req, res, next) => {
  try {
    const { id } = req.params;
    await liveSessionManager.ensureSessionLoaded(id);
    const { action, seconds, targetUserId, message } = req.body || {};
    if (action === 'start_session') await liveSessionManager.startSession(id, req.user.id);
    else if (action === 'next_question') await liveSessionManager.nextQuestion(id, req.user.id);
    else if (action === 'show_leaderboard') await liveSessionManager.showLeaderboard(id, req.user.id);
    else if (action === 'end_session') await liveSessionManager.endSession(id, req.user.id);
    else if (action === 'end_question') await liveSessionManager.endQuestion(id);
    else if (action === 'pause_session') await liveSessionManager.pauseSession(id, req.user.id);
    else if (action === 'resume_session') await liveSessionManager.resumeSession(id, req.user.id);
    else if (action === 'extend_time') await liveSessionManager.extendTime(id, req.user.id, seconds || 60);
    else if (action === 'force_submit_student') await liveSessionManager.forceSubmitParticipant(id, req.user.id, targetUserId);
    else if (action === 'send_announcement') await liveSessionManager.sendAnnouncement(id, req.user.id, message);
    else return res.status(400).json({ success: false, error: { message: 'Unsupported live action' } });

    const session = liveSessionManager.getSession(id);
    res.json({ success: true, data: { status: session?.status || 'UPDATED' } });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/answer', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    await liveSessionManager.ensureSessionLoaded(id);
    const { questionId, answer, clientTimestamp } = req.body || {};
    await liveSessionManager.submitAnswer(id, req.user.id, questionId, answer, clientTimestamp || Date.now());
    res.json({ success: true, data: { acknowledged: true } });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/finish', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    await liveSessionManager.ensureSessionLoaded(id);
    await liveSessionManager.finishSelfPacedAttempt(id, req.user.id);
    res.json({ success: true, data: { submitted: true } });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
