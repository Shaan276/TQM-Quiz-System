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
    const { quizId, shuffleQuestions, shuffleOptions, timeLimitOverride } = req.body;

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

    const sessionState = await liveSessionManager.createSession(quizId, req.user, {
      shuffleQuestions,
      shuffleOptions,
      timeLimitOverride
    });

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

    const session = liveSessionManager.getSessionByPIN(joinCode);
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

    const guestId = `guest-${crypto.randomUUID()}`;
    await dbRun(
      `INSERT INTO users (id, email, password_hash, name, role, account_type, is_verified, approval_status)
       VALUES (?, ?, 'GUEST_NO_LOGIN', ?, 'STUDENT', 'INDIVIDUAL', 1, 'APPROVED')`,
      [guestId, `${guestId}@guest.qubeix.local`, displayName.slice(0, 60)]
    );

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
    const session = liveSessionManager.getSessionByPIN(joinCode);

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

module.exports = router;
