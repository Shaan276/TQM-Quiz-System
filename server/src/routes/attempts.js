const express = require('express');
const crypto = require('crypto');
const { dbGet, dbRun, dbAll } = require('../database');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { evaluateQuestionAnswer, formatCorrectAnswer, formatUserAnswer } = require('../services/scoringEngine');

const router = express.Router();

function generateUUID() {
  return crypto.randomUUID();
}

/**
 * Sanitizes questions for taking so no answers or explanations leak to client.
 */
function maskQuestionsForAttempt(questions) {
  return questions.map(q => {
    const masked = {
      id: q.id,
      question_text: q.question_text,
      question_type: q.question_type,
      marks: q.marks,
      time_limit_sec: q.time_limit_sec,
      sort_order: q.sort_order,
      media_url: q.media_url || null,
      settings: q.settings || {}
    };

    // Include option choices WITHOUT is_correct
    if (['MCQ_SINGLE', 'MCQ_MULTI', 'TRUE_FALSE'].includes(q.question_type) && Array.isArray(q.options)) {
      masked.options = q.options.map(opt => ({
        id: opt.id,
        option_key: opt.option_key,
        option_text: opt.option_text,
        sort_order: opt.sort_order
      }));
    }

    // Do NOT include expected_answer or numeric_tolerance or explanation
    return masked;
  });
}

/**
 * Cryptographically uniform Fisher-Yates array shuffling using crypto.randomInt
 */
function shuffleArray(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Shuffles questions while keeping pinned questions (allow_shuffle === 0) at their fixed indices.
 */
function shuffleQuestionsRespectingPins(questions) {
  const result = new Array(questions.length);
  const movable = [];
  const movableIndices = [];

  questions.forEach((q, idx) => {
    if (q.allow_shuffle === 0) {
      result[idx] = q;
    } else {
      movable.push(q);
      movableIndices.push(idx);
    }
  });

  const shuffledMovable = shuffleArray(movable);
  movableIndices.forEach((targetIdx, i) => {
    result[targetIdx] = shuffledMovable[i];
  });
  return result;
}

/**
 * Determines whether options for a question are safe to shuffle.
 */
function shouldShuffleOptions(quiz, question) {
  if (!quiz.shuffle_options) return false;
  if (question.shuffle_options_override === 0) return false;
  if (question.question_type === 'TRUE_FALSE') return false;

  const opts = question.options || [];
  const anchorRegex = /\b(both\s+a\s+and\s+b|all\s+of\s+the\s+above|none\s+of\s+the\s+above|both\s+of\s+the\s+above)\b/i;
  if (opts.some(o => anchorRegex.test(String(o.option_text || '')))) {
    return false;
  }
  return true;
}

/**
 * Checks if results are visible to a student based on quiz result_visibility policy.
 */
function areResultsReleased(quiz, requesterRole) {
  const role = (requesterRole || '').toUpperCase();
  if (['TEACHER', 'CREATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(role)) {
    return true;
  }
  const vis = (quiz?.result_visibility || 'IMMEDIATE').toUpperCase();
  if (vis === 'IMMEDIATE') return true;
  if (vis === 'AFTER_DEADLINE') {
    return !quiz.end_at || new Date() >= new Date(quiz.end_at);
  }
  if (vis === 'MANUAL_PUBLISH') {
    return !!quiz.results_published_at;
  }
  return true;
}

/**
 * Resolves optional balanced Question Bank pool rules into attempt questions.
 */
async function resolveQuestionPoolForQuiz(quiz, fallbackQuestions) {
  if (!quiz.question_pool_rules) return { questions: fallbackQuestions, poolSnapshot: null, error: null };
  let rules;
  try {
    rules = typeof quiz.question_pool_rules === 'string'
      ? JSON.parse(quiz.question_pool_rules)
      : quiz.question_pool_rules;
  } catch {
    return { questions: fallbackQuestions, poolSnapshot: null, error: null };
  }
  if (!rules || typeof rules !== 'object') {
    return { questions: fallbackQuestions, poolSnapshot: null, error: null };
  }

  // Case A: Subset random allocation directly from this quiz's own question pool
  const requestedRandomCount = parseInt(
    rules.randomCount ?? rules.questionsToServe ?? rules.selectCount ?? rules.random_question_count ?? 0,
    10
  );
  if (Number.isFinite(requestedRandomCount) && requestedRandomCount > 0) {
    // Deduplicate fallbackQuestions by ID defensively
    const seen = new Set();
    const uniquePool = fallbackQuestions.filter(q => {
      if (!q?.id || seen.has(q.id)) return false;
      seen.add(q.id);
      return true;
    });
    if (uniquePool.length < requestedRandomCount) {
      return {
        questions: [],
        poolSnapshot: null,
        error: `Configured random question count (${requestedRandomCount}) exceeds available question pool size (${uniquePool.length}).`
      };
    }
    const picked = shuffleArray(uniquePool).slice(0, requestedRandomCount);
    return { questions: picked, poolSnapshot: picked, error: null };
  }

  if (!rules.easy && !rules.medium && !rules.hard) {
    return { questions: fallbackQuestions, poolSnapshot: null, error: null };
  }

  // Case B: Balanced difficulty draw from creator's Question Bank
  const category = rules.category || quiz.category;
  const targets = [
    { difficulty: 'EASY', count: Math.max(0, parseInt(rules.easy) || 0) },
    { difficulty: 'MEDIUM', count: Math.max(0, parseInt(rules.medium) || 0) },
    { difficulty: 'HARD', count: Math.max(0, parseInt(rules.hard) || 0) }
  ];

  const selected = [];
  const pickedIds = new Set();
  for (const t of targets) {
    if (t.count <= 0) continue;
    const bankRows = await dbAll(
      `SELECT * FROM question_bank WHERE category = ? AND difficulty = ? AND creator_id = ?`,
      [category, t.difficulty, quiz.creator_id]
    );
    const available = bankRows.filter(r => !pickedIds.has(r.id));
    if (available.length < t.count) {
      return {
        questions: [],
        poolSnapshot: null,
        error: `Insufficient ${t.difficulty} questions in Question Bank (${available.length} available, ${t.count} requested).`
      };
    }
    const picked = shuffleArray(available).slice(0, t.count);
    for (const row of picked) {
      pickedIds.add(row.id);
      let opts = [];
      try { opts = JSON.parse(row.options_data || '[]'); } catch {}
      const normalizedOpts = opts.map((o, idx) => ({
        id: o.id || `${row.id}-opt-${idx}`,
        option_key: o.option_key || String.fromCharCode(65 + idx),
        option_text: o.option_text || '',
        is_correct: o.is_correct ? 1 : 0,
        sort_order: idx
      }));
      let ansList = [];
      if (['FILL_BLANK', 'SHORT_ANSWER', 'NUMERICAL'].includes(row.question_type)) {
        try {
          const settings = JSON.parse(row.settings || '{}');
          if (settings.expected_answer !== undefined) {
            ansList = [{ accepted_text: String(settings.expected_answer), tolerance: settings.tolerance || 0, case_sensitive: settings.case_sensitive ? 1 : 0 }];
          }
        } catch {}
      }
      selected.push({
        id: row.id,
        quiz_id: quiz.id,
        question_text: row.question_text || row.title,
        question_type: row.question_type,
        marks: Number(row.marks) || 100,
        time_limit_sec: 60,
        explanation: row.explanation || '',
        sort_order: selected.length,
        settings: row.settings || '{}',
        topic: row.category,
        allow_shuffle: 1,
        options: normalizedOpts,
        answers: ansList
      });
    }
  }

  if (selected.length === 0) {
    return { questions: fallbackQuestions, poolSnapshot: null, error: null };
  }
  return { questions: selected, poolSnapshot: selected, error: null };
}

/**
 * Reconstructs exact presented order of questions and options using persisted IDs
 */
function applyOrderToQuestions(questions, displayedQuestionOrder, displayedOptionOrder) {
  let ordered = [...questions];
  if (displayedQuestionOrder) {
    try {
      const qIds = typeof displayedQuestionOrder === 'string' ? JSON.parse(displayedQuestionOrder) : displayedQuestionOrder;
      if (Array.isArray(qIds) && qIds.length > 0) {
        const qMap = new Map(questions.map(q => [q.id, q]));
        const sorted = [];
        for (const id of qIds) {
          if (qMap.has(id)) {
            sorted.push(qMap.get(id));
            qMap.delete(id);
          }
        }
        // Strictly preserve ONLY the attempt's immutable allocated questions (do NOT append unallocated pool questions)
        ordered = sorted;
      }
    } catch (e) {}
  }

  if (displayedOptionOrder) {
    try {
      const optOrderMap = typeof displayedOptionOrder === 'string' ? JSON.parse(displayedOptionOrder) : displayedOptionOrder;
      if (optOrderMap && typeof optOrderMap === 'object') {
        ordered = ordered.map(q => {
          if (optOrderMap[q.id] && Array.isArray(q.options) && q.options.length > 0) {
            const optMap = new Map(q.options.map(o => [o.id, o]));
            const sortedOpts = [];
            for (const optId of optOrderMap[q.id]) {
              if (optMap.has(optId)) {
                sortedOpts.push(optMap.get(optId));
                optMap.delete(optId);
              }
            }
            for (const remaining of optMap.values()) {
              sortedOpts.push(remaining);
            }
            return { ...q, options: sortedOpts };
          }
          return q;
        });
      }
    } catch (e) {}
  }

  return ordered;
}

/**
 * Helper to retrieve snapshot or active questions for a quiz
 */
async function getQuizVersionQuestions(quizId, version) {
  // Try to find snapshot in quiz_versions
  const versionRow = await dbGet(
    `SELECT snapshot_data FROM quiz_versions WHERE quiz_id = ? AND version = ?`,
    [quizId, version]
  );

  if (versionRow && versionRow.snapshot_data) {
    try {
      const parsed = JSON.parse(versionRow.snapshot_data);
      if (parsed && Array.isArray(parsed.questions)) {
        return { quiz: parsed.quiz, questions: parsed.questions };
      }
    } catch (e) {
      console.error('[Attempts] Failed to parse snapshot_data:', e);
    }
  }

  // Fallback to active questions from database
  const quiz = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [quizId]);
  const questions = await dbAll(
    `SELECT * FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC, created_at ASC`,
    [quizId]
  );

  const populated = [];
  for (const q of questions) {
    let options = [];
    let answers = [];

    if (['MCQ_SINGLE', 'MCQ_MULTI', 'TRUE_FALSE'].includes(q.question_type)) {
      options = await dbAll(
        `SELECT id, option_key, option_text, is_correct, sort_order FROM question_options WHERE question_id = ? ORDER BY sort_order ASC`,
        [q.id]
      );
    } else {
      answers = await dbAll(
        `SELECT expected_answer, is_case_sensitive, numeric_tolerance FROM question_answers WHERE question_id = ?`,
        [q.id]
      );
    }

    populated.push({
      ...q,
      options,
      answers,
      settings: typeof q.settings === 'string' ? JSON.parse(q.settings || '{}') : q.settings
    });
  }

  return { quiz, questions: populated };
}

// -------------------------------------------------------------
// 1. POST /api/v1/attempts/start - Start a new quiz attempt
// -------------------------------------------------------------
router.post('/start', authenticateToken, async (req, res, next) => {
  try {
    const quizId = req.body.quizId || req.body.quiz_id;
    const assignmentId = req.body.assignmentId || req.body.assignment_id || null;
    const userId = req.user.id;

    if (!quizId) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_VALIDATION', message: 'quizId is required to start an attempt' }
      });
    }

    // 1. Fetch published quiz
    const quiz = await dbGet(
      `SELECT q.*, u.name as creator_name 
       FROM quizzes q 
       JOIN users u ON q.creator_id = u.id 
       WHERE q.id = ?`,
      [quizId]
    );

    if (!quiz) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_QUIZ_NOT_FOUND', message: 'Quiz does not exist' }
      });
    }

    if (quiz.status !== 'PUBLISHED') {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_QUIZ_NOT_PUBLISHED', message: 'This quiz is not currently published for taking' }
      });
    }

    // 1a. Enforce strict workspace & organization isolation
    const userWs = (req.user.workspaceType || 'INSTITUTIONAL').toUpperCase();
    const quizWs = (quiz.workspace_scope || 'INSTITUTIONAL').toUpperCase();
    if (userWs !== quizWs) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ERR_WORKSPACE_ISOLATION',
          message: userWs === 'INDIVIDUAL'
            ? 'Institutional quizzes cannot be accessed from an Individual QUBEIX account.'
            : 'Personal individual quizzes cannot be accessed from an Institutional account.'
        }
      });
    }
    if (userWs === 'INSTITUTIONAL' && quiz.organization_id && req.user.organizationId && quiz.organization_id !== req.user.organizationId) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_ORG_ISOLATION', message: 'This quiz belongs to another institution.' }
      });
    }
    if (quiz.organization_id) {
      const orgRow = await dbGet(`SELECT status, suspension_reason FROM organizations WHERE id = ?`, [quiz.organization_id]);
      if (orgRow?.status === 'SUSPENDED') {
        return res.status(403).json({
          success: false,
          error: { code: 'ERR_ORG_SUSPENDED', message: `This institution is currently suspended: ${orgRow.suspension_reason || 'New attempts are disabled.'}` }
        });
      }
    }

    // 1b. Enforce quiz availability window (start_at / end_at / late_due_date)
    const now = new Date();
    if (quiz.start_at && now < new Date(quiz.start_at)) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_QUIZ_NOT_STARTED', message: `This quiz opens at ${new Date(quiz.start_at).toISOString()}.` }
      });
    }
    const effectiveHardDeadline = quiz.late_due_date || quiz.end_at;
    if (effectiveHardDeadline && now > new Date(effectiveHardDeadline)) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_QUIZ_EXPIRED', message: 'The availability window for this quiz has closed.' }
      });
    }

    // 2. Check for an existing in-progress attempt to resume
    const existingAttempt = await dbGet(
      `SELECT * FROM quiz_attempts WHERE quiz_id = ? AND user_id = ? AND status = 'IN_PROGRESS' ORDER BY started_at DESC LIMIT 1`,
      [quizId, userId]
    );

    if (existingAttempt) {
      // Check if it expired
      if (existingAttempt.expires_at && new Date() > new Date(existingAttempt.expires_at)) {
        await dbRun(`UPDATE quiz_attempts SET status = 'EXPIRED' WHERE id = ?`, [existingAttempt.id]);
      } else {
        // Return existing in-progress attempt
        let questions;
        if (existingAttempt.pool_snapshot) {
          try {
            questions = JSON.parse(existingAttempt.pool_snapshot);
          } catch {
            ({ questions } = await getQuizVersionQuestions(quizId, existingAttempt.quiz_version));
          }
        } else {
          ({ questions } = await getQuizVersionQuestions(quizId, existingAttempt.quiz_version));
        }
        const orderedResumedQuestions = applyOrderToQuestions(
          questions,
          existingAttempt.displayed_question_order,
          existingAttempt.displayed_option_order
        );
        let flaggedIds = [];
        try {
          flaggedIds = JSON.parse(existingAttempt.flagged_question_ids || '[]');
        } catch (e) {}

        const savedAnswers = await dbAll(
          `SELECT question_id, user_answer FROM attempt_answers WHERE attempt_id = ?`,
          [existingAttempt.id]
        );

        const answersMap = {};
        savedAnswers.forEach(a => {
          answersMap[a.question_id] = a.user_answer;
        });

        const remainingSeconds = existingAttempt.expires_at
          ? Math.max(0, Math.round((new Date(existingAttempt.expires_at) - new Date()) / 1000))
          : null;

        return res.json({
          success: true,
          data: {
            isResumed: true,
            attemptId: existingAttempt.id,
            attempt: { id: existingAttempt.id },
            quiz: {
              id: quiz.id,
              title: quiz.title,
              description: quiz.description,
              category: quiz.category,
              difficulty: quiz.difficulty,
              time_limit_sec: quiz.time_limit_sec,
              pass_percentage: quiz.passing_percentage ?? quiz.pass_percentage ?? 60,
              total_questions: existingAttempt.total_questions,
              max_score: existingAttempt.max_score,
              allow_flagging: quiz.allow_flagging !== undefined ? quiz.allow_flagging : 1,
              allow_backtrack: quiz.allow_backtrack !== undefined ? quiz.allow_backtrack : 1,
              show_correct_answers: quiz.show_correct_answers !== undefined ? quiz.show_correct_answers : 1
            },
            questions: maskQuestionsForAttempt(orderedResumedQuestions),
            savedAnswers: answersMap,
            flaggedQuestionIds: flaggedIds,
            startedAt: existingAttempt.started_at,
            expiresAt: existingAttempt.expires_at,
            remainingSeconds
          }
        });
      }
    }

    // 3. Check max attempts & cooldown: count attempts where student interacted (or completed/expired/submitted)
    const effectiveQuizMax = (quiz.max_attempts !== null && quiz.max_attempts !== undefined) ? quiz.max_attempts : 1;
    if (effectiveQuizMax > 0) {
      const attemptsCountRow = await dbGet(
        `SELECT COUNT(*) as count FROM quiz_attempts qa
         WHERE qa.quiz_id = ? AND qa.user_id = ?
           AND (
             qa.status != 'IN_PROGRESS'
             OR EXISTS (SELECT 1 FROM attempt_answers aa WHERE aa.attempt_id = qa.id)
             OR (qa.flagged_question_ids IS NOT NULL AND qa.flagged_question_ids NOT IN ('', '[]'))
           )`,
        [quizId, userId]
      );
      if (attemptsCountRow && attemptsCountRow.count >= effectiveQuizMax) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'ERR_MAX_ATTEMPTS_EXCEEDED',
            message: `You have reached the maximum allowed attempts (${effectiveQuizMax}) for this quiz.`
          }
        });
      }
    }

    if (quiz.attempt_cooldown_sec && quiz.attempt_cooldown_sec > 0) {
      const lastAttempt = await dbGet(
        `SELECT submitted_at FROM quiz_attempts WHERE quiz_id = ? AND user_id = ? AND status = 'COMPLETED' ORDER BY submitted_at DESC LIMIT 1`,
        [quizId, userId]
      );
      if (lastAttempt?.submitted_at) {
        const elapsedSec = (Date.now() - new Date(lastAttempt.submitted_at).getTime()) / 1000;
        if (elapsedSec < quiz.attempt_cooldown_sec) {
          const waitSec = Math.ceil(quiz.attempt_cooldown_sec - elapsedSec);
          return res.status(403).json({
            success: false,
            error: {
              code: 'ERR_ATTEMPT_COOLDOWN',
              message: `Please wait ${waitSec}s before starting another attempt.`
            }
          });
        }
      }
    }

    // 4. Load quiz questions snapshot
    // Phase P6: Institutional Scoped Access Enforcement
    let assignmentRecip = null;
    const isStudent = req.user.role === 'STUDENT' || req.user.role === 'LEARNER';
    let userOrgId = req.user.organization_id;
    if (!userOrgId) {
      const u = await dbGet(`SELECT organization_id FROM users WHERE id = ?`, [userId]);
      userOrgId = u?.organization_id;
    }
    const hasEnrollment = await dbGet(`SELECT id FROM student_enrollments WHERE user_id = ? AND status = 'ACTIVE'`, [userId]);
    if (isStudent && (userOrgId || hasEnrollment)) {
      assignmentRecip = await dbGet(`
        SELECT ar.*, a.id as assignment_id, a.due_date, a.allow_late, a.time_limit_sec as assign_time_limit, a.max_attempts as assign_max_attempts
        FROM assignment_recipients ar
        JOIN assignments a ON ar.assignment_id = a.id
        WHERE ar.student_id = ? AND a.quiz_id = ? AND a.status = 'PUBLISHED'
        ORDER BY a.created_at DESC LIMIT 1
      `, [userId, quizId]);

      if (!assignmentRecip) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'ERR_QUIZ_NOT_ASSIGNED',
            message: 'Access Denied: You cannot attempt this quiz until an instructor assigns it to you or your section.'
          }
        });
      }

      if (assignmentRecip.due_date && new Date(assignmentRecip.due_date) < new Date() && !assignmentRecip.allow_late) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'ERR_ASSIGNMENT_OVERDUE',
            message: 'This assignment deadline has passed and late submissions are not allowed.'
          }
        });
      }

      if (assignmentRecip.assign_max_attempts > 0) {
        const attemptsCountRow = await dbGet(
          `SELECT COUNT(*) as count FROM quiz_attempts WHERE assignment_id = ? AND user_id = ? AND status = 'COMPLETED'`,
          [assignmentRecip.assignment_id, userId]
        );
        if (attemptsCountRow && attemptsCountRow.count >= assignmentRecip.assign_max_attempts) {
          return res.status(403).json({
            success: false,
            error: {
              code: 'ERR_MAX_ATTEMPTS_EXCEEDED',
              message: `You have reached the maximum allowed attempts (${assignmentRecip.assign_max_attempts}) for this assignment.`
            }
          });
        }
      }
    }
    const currentVersion = quiz.published_version || quiz.version || 1;
    const { questions } = await getQuizVersionQuestions(quizId, currentVersion);

    if (!questions || questions.length === 0) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_EMPTY_QUIZ', message: 'This quiz has no questions available for taking' }
      });
    }

    // Compute total marks and time limit
    const totalQuestions = questions.length;
    const maxScore = questions.reduce((sum, q) => sum + (Number(q.marks) || 1), 0);
    const quizTimeLimit = Number(quiz.time_limit_sec) || 0;

    const startedAt = new Date();
    let expiresAt = null;
    let remainingSeconds = null;

    if (quizTimeLimit > 0) {
      expiresAt = new Date(startedAt.getTime() + quizTimeLimit * 1000);
      remainingSeconds = quizTimeLimit;
    }

    const attemptId = generateUUID();

    // 0. Resolve optional Question Pool / Random Subset rules (if configured)
    const { questions: resolvedQuestions, poolSnapshot, error: poolError } = await resolveQuestionPoolForQuiz(quiz, questions);
    if (poolError) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_POOL_TOO_SMALL', message: poolError }
      });
    }
    const effectiveTotalQuestions = resolvedQuestions.length;
    const effectiveMaxScore = poolSnapshot
      ? resolvedQuestions.reduce((sum, q) => sum + (Number(q.marks) || 1), 0)
      : maxScore;

    // 1. Shuffle questions safely (respecting allow_shuffle === 0 pins)
    let orderedQuestions = [...resolvedQuestions];
    if (quiz.shuffle_questions) {
      orderedQuestions = shuffleQuestionsRespectingPins(orderedQuestions);
    }
    const displayedQuestionOrder = orderedQuestions.map(q => q.id);

    // 2. Shuffle options safely per question
    const displayedOptionOrder = {};
    orderedQuestions = orderedQuestions.map(q => {
      if (Array.isArray(q.options) && q.options.length > 0) {
        let opts = [...q.options];
        if (shouldShuffleOptions(quiz, q)) {
          opts = shuffleArray(opts);
        }
        displayedOptionOrder[q.id] = opts.map(o => o.id);
        return { ...q, options: opts };
      }
      return q;
    });

    await dbRun(
      `INSERT INTO quiz_attempts (
        id, quiz_id, quiz_version, user_id, status, score, max_score, 
        total_questions, time_limit_sec, started_at, expires_at,
        assignment_id, recipient_id, displayed_question_order, displayed_option_order, flagged_question_ids, pool_snapshot
      ) VALUES (?, ?, ?, ?, 'IN_PROGRESS', 0.0, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?)`,
      [
        attemptId,
        quizId,
        currentVersion,
        userId,
        effectiveMaxScore,
        effectiveTotalQuestions,
        quizTimeLimit,
        startedAt.toISOString(),
        expiresAt ? expiresAt.toISOString() : null,
        assignmentRecip?.assignment_id || null,
        assignmentRecip?.id || null,
        JSON.stringify(displayedQuestionOrder),
        JSON.stringify(displayedOptionOrder),
        poolSnapshot ? JSON.stringify(poolSnapshot) : null
      ]
    );

    if (assignmentRecip) {
      await dbRun(
        `UPDATE assignment_recipients SET status = 'STARTED', attempt_id = ? WHERE id = ? AND status = 'ASSIGNED'`,
        [attemptId, assignmentRecip.id]
      );
    }

    res.status(201).json({
      success: true,
      data: {
        isResumed: false,
        attemptId,
        attempt: { id: attemptId },
        quiz: {
          id: quiz.id,
          title: quiz.title,
          description: quiz.description,
          category: quiz.category,
          difficulty: quiz.difficulty,
          time_limit_sec: quizTimeLimit,
          pass_percentage: quiz.passing_percentage ?? quiz.pass_percentage ?? 60,
          total_questions: totalQuestions,
          max_score: maxScore,
          allow_flagging: quiz.allow_flagging !== undefined ? quiz.allow_flagging : 1,
          allow_backtrack: quiz.allow_backtrack !== undefined ? quiz.allow_backtrack : 1,
          show_correct_answers: quiz.show_correct_answers !== undefined ? quiz.show_correct_answers : 1
        },
        questions: maskQuestionsForAttempt(orderedQuestions),
        savedAnswers: {},
        flaggedQuestionIds: [],
        startedAt: startedAt.toISOString(),
        expiresAt: expiresAt ? expiresAt.toISOString() : null,
        remainingSeconds
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 2. GET /api/v1/attempts/history/my - Learner's historical attempts (STATIC ROUTE MUST PRECEDE /:id)
// -------------------------------------------------------------
router.get('/history/my', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { page = 1, limit = 10, status = '' } = req.query;
    const offset = (Math.max(1, parseInt(page)) - 1) * parseInt(limit);

    let whereClauses = [`a.user_id = ?`];
    const params = [userId];

    if (status) {
      whereClauses.push(`a.status = ?`);
      params.push(status);
    }

    const whereSQL = `WHERE ${whereClauses.join(' AND ')}`;

    const countRow = await dbGet(`SELECT COUNT(*) as total FROM quiz_attempts a ${whereSQL}`, params);
    const total = countRow?.total || 0;

    const attempts = await dbAll(
      `SELECT 
        a.id,
        a.quiz_id,
        a.quiz_version,
        a.status,
        a.score,
        a.max_score,
        a.score_percentage,
        a.is_passed,
        a.total_questions,
        a.correct_answers,
        a.incorrect_answers,
        a.time_taken_sec,
        a.started_at,
        a.submitted_at,
        a.warning_count,
        a.is_flagged,
        a.flag_reason,
        q.title as quiz_title,
        q.category as quiz_category,
        q.difficulty as quiz_difficulty,
        q.cover_image_url as quiz_cover_image
       FROM quiz_attempts a
       JOIN quizzes q ON a.quiz_id = q.id
       ${whereSQL}
       ORDER BY a.started_at DESC
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );

    res.json({
      success: true,
      data: {
        attempts,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          totalPages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 2b. GET /api/v1/attempts/quiz/:quizId - Teacher attempt breakdown (STATIC ROUTE MUST PRECEDE /:id)
// -------------------------------------------------------------
router.get('/quiz/:quizId', authenticateToken, requireRole('TEACHER', 'CREATOR', 'EVALUATOR', 'SUPER_ADMIN'), async (req, res, next) => {
  try {
    const { quizId } = req.params;
    const { page = 1, limit = 20 } = req.query;
    const offset = (Math.max(1, parseInt(page)) - 1) * parseInt(limit);

    const quiz = await dbGet(`SELECT id, title, creator_id FROM quizzes WHERE id = ?`, [quizId]);
    if (!quiz) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Quiz not found' }
      });
    }

    // Verify creator ownership (or super admin)
    if (quiz.creator_id !== req.user.id && req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_FORBIDDEN', message: 'You can only view attempts for quizzes you authored' }
      });
    }

    const countRow = await dbGet(
      `SELECT COUNT(*) as total FROM quiz_attempts WHERE quiz_id = ? AND status = 'COMPLETED'`,
      [quizId]
    );
    const totalSelf = Number(countRow?.total) || 0;

    const attempts = await dbAll(
      `SELECT 
        a.id,
        a.user_id,
        u.name as student_name,
        u.email as student_email,
        a.score,
        a.max_score,
        a.score_percentage,
        a.is_passed,
        a.total_questions,
        a.correct_answers,
        a.incorrect_answers,
        a.time_taken_sec,
        a.started_at,
        a.submitted_at,
        a.warning_count,
        a.is_flagged,
        a.flag_reason
       FROM quiz_attempts a
       JOIN users u ON a.user_id = u.id
       WHERE a.quiz_id = ? AND a.status = 'COMPLETED'
       ORDER BY a.submitted_at DESC
       LIMIT ? OFFSET ?`,
      [quizId, parseInt(limit), offset]
    );

    let liveAttempts = [];
    try {
      const liveRows = await dbAll(
        `SELECT 
          sp.id,
          sp.user_id,
          sp.display_name as student_name,
          sp.score,
          sp.correct_count,
          qs.total_questions,
          qs.join_code,
          qs.created_at as submitted_at,
          sp.warning_count,
          sp.is_flagged,
          sp.flag_reason
         FROM session_participants sp
         JOIN quiz_sessions qs ON sp.session_id = qs.id
         WHERE qs.quiz_id = ?
         ORDER BY qs.created_at DESC, sp.score DESC
         LIMIT 50`,
        [quizId]
      );
      liveAttempts = liveRows.map(r => {
        const totalQ = Number(r.total_questions) || 1;
        const correct = Number(r.correct_count) || 0;
        const pct = Math.min(100, Math.round((correct / totalQ) * 100));
        const isGuest = String(r.user_id || '').startsWith('guest-');
        return {
          id: r.id,
          user_id: r.user_id,
          student_name: isGuest ? `${r.student_name} [GUEST]` : r.student_name,
          student_email: isGuest ? `Guest • Live #${r.join_code}` : `Live #${r.join_code}`,
          score: Number(r.score) || 0,
          max_score: totalQ * 100,
          score_percentage: pct,
          is_passed: pct >= 50 ? 1 : 0,
          total_questions: totalQ,
          correct_answers: correct,
          incorrect_answers: Math.max(0, totalQ - correct),
          time_taken_sec: 0,
          started_at: r.submitted_at,
          submitted_at: r.submitted_at,
          warning_count: r.warning_count || 0,
          is_flagged: r.is_flagged || 0,
          flag_reason: r.flag_reason || ''
        };
      });
    } catch {}

    const combined = [...attempts, ...liveAttempts];
    const total = totalSelf + liveAttempts.length;

    res.json({
      success: true,
      data: {
        quiz: { id: quiz.id, title: quiz.title },
        attempts: combined,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          totalPages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 2c. GET /api/v1/attempts/pending-evaluations - Examiner Queue
// -------------------------------------------------------------
router.get('/pending-evaluations', authenticateToken, requireRole('TEACHER', 'CREATOR', 'EVALUATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'), async (req, res, next) => {
  try {
    const role = (req.user.role || '').toUpperCase();
    const isSuperAdmin = role === 'SUPER_ADMIN' || role === 'ADMIN';
    const isOrgAdmin = role === 'ORG_ADMIN';

    let whereClause = `aa.evaluation_status = 'PENDING_REVIEW' AND qa.status = 'COMPLETED'`;
    const params = [];

    if (isOrgAdmin) {
      const caller = await dbGet(`SELECT organization_id FROM users WHERE id = ?`, [req.user.id]);
      if (!caller?.organization_id) {
        return res.status(403).json({ success: false, error: { code: 'ERR_FORBIDDEN', message: 'Organization Admin account is not bound to an organization.' } });
      }
      whereClause += ` AND cu.organization_id = ?`;
      params.push(caller.organization_id);
    } else if (role === 'EVALUATOR') {
      const caller = await dbGet(`SELECT organization_id FROM users WHERE id = ?`, [req.user.id]);
      if (!caller?.organization_id) {
        return res.status(403).json({ success: false, error: { code: 'ERR_FORBIDDEN', message: 'Evaluator account is not bound to an organization.' } });
      }
      whereClause += ` AND cu.organization_id = ? AND COALESCE(q.require_evaluator_review, 0) = 1`;
      params.push(caller.organization_id);
    } else if (!isSuperAdmin) {
      whereClause += ` AND q.creator_id = ?`;
      params.push(req.user.id);
    }

    const rows = await dbAll(`
      SELECT
        aa.id AS answer_id, aa.attempt_id, aa.question_id, aa.user_answer, aa.max_marks,
        aa.earned_score, aa.manual_score, aa.evaluator_feedback, aa.evaluation_status,
        qa.quiz_id, qa.submitted_at,
        q.title AS quiz_title,
        qu.question_text, qu.question_type,
        su.name AS student_name, su.email AS student_email
      FROM attempt_answers aa
      JOIN quiz_attempts qa ON aa.attempt_id = qa.id
      JOIN quizzes q ON qa.quiz_id = q.id
      JOIN users cu ON q.creator_id = cu.id
      JOIN users su ON qa.user_id = su.id
      LEFT JOIN questions qu ON aa.question_id = qu.id
      WHERE ${whereClause}
      ORDER BY qa.submitted_at ASC
      LIMIT 100
    `, params);

    res.json({ success: true, data: { pendingEvaluations: rows } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 3. GET /api/v1/attempts/:id - Get in-progress attempt state
// -------------------------------------------------------------
router.get('/:id', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const attempt = await dbGet(`SELECT * FROM quiz_attempts WHERE id = ?`, [id]);
    if (!attempt) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Attempt not found' }
      });
    }

    // Verify ownership
    if (attempt.user_id !== userId && req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_FORBIDDEN', message: 'Unauthorized to access this quiz attempt' }
      });
    }

    // Check expiration if IN_PROGRESS
    if (attempt.status === 'IN_PROGRESS' && attempt.expires_at) {
      if (new Date() > new Date(attempt.expires_at)) {
        await dbRun(`UPDATE quiz_attempts SET status = 'EXPIRED' WHERE id = ?`, [id]);
        attempt.status = 'EXPIRED';
      }
    }

    const quiz = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [attempt.quiz_id]);
    const { questions } = await getQuizVersionQuestions(attempt.quiz_id, attempt.quiz_version);
    const orderedQuestions = applyOrderToQuestions(
      questions,
      attempt.displayed_question_order,
      attempt.displayed_option_order
    );

    let flaggedIds = [];
    try {
      flaggedIds = JSON.parse(attempt.flagged_question_ids || '[]');
    } catch (e) {}

    const savedAnswers = await dbAll(
      `SELECT question_id, user_answer FROM attempt_answers WHERE attempt_id = ?`,
      [id]
    );

    const answersMap = {};
    savedAnswers.forEach(a => {
      answersMap[a.question_id] = a.user_answer;
    });

    const remainingSeconds = attempt.expires_at && attempt.status === 'IN_PROGRESS'
      ? Math.max(0, Math.round((new Date(attempt.expires_at) - new Date()) / 1000))
      : 0;

    res.json({
      success: true,
      data: {
        attempt: {
          id: attempt.id,
          quizId: attempt.quiz_id,
          status: attempt.status,
          startedAt: attempt.started_at,
          expiresAt: attempt.expires_at,
          submittedAt: attempt.submitted_at,
          score: attempt.score,
          maxScore: attempt.max_score,
          scorePercentage: attempt.score_percentage,
          isPassed: attempt.is_passed === 1,
          totalQuestions: attempt.total_questions,
          correctAnswers: attempt.correct_answers,
          incorrectAnswers: attempt.incorrect_answers,
          remainingSeconds,
          warningCount: attempt.warning_count || 0,
          isFlagged: attempt.is_flagged === 1,
          flagReason: attempt.flag_reason || '',
          flaggedQuestionIds: flaggedIds
        },
        quiz: {
          id: quiz?.id,
          title: quiz?.title,
          description: quiz?.description,
          category: quiz?.category,
          difficulty: quiz?.difficulty,
          time_limit_sec: attempt.time_limit_sec,
          pass_percentage: quiz?.passing_percentage ?? quiz?.pass_percentage ?? 60,
          allow_flagging: quiz?.allow_flagging !== undefined ? quiz?.allow_flagging : 1,
          allow_backtrack: quiz?.allow_backtrack !== undefined ? quiz?.allow_backtrack : 1,
          show_correct_answers: quiz?.show_correct_answers !== undefined ? quiz?.show_correct_answers : 1
        },
        questions: maskQuestionsForAttempt(orderedQuestions),
        savedAnswers: answersMap,
        flaggedQuestionIds: flaggedIds
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/attempts/:id/violation - Record fullscreen exit or tab switch violation
// -------------------------------------------------------------
router.post('/:id/violation', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const { type = 'TAB_SWITCH', details = '' } = req.body;

    const attempt = await dbGet(`SELECT * FROM quiz_attempts WHERE id = ?`, [id]);
    if (!attempt) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Attempt not found' }
      });
    }

    if (attempt.user_id !== userId) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_FORBIDDEN', message: 'Unauthorized' }
      });
    }

    // Only process violations while in progress
    if (attempt.status !== 'IN_PROGRESS') {
      return res.json({
        success: true,
        data: {
          warningCount: attempt.warning_count || 0,
          isFlagged: attempt.is_flagged === 1,
          status: 'IGNORED_NOT_ACTIVE'
        }
      });
    }

    const currentWarnings = attempt.warning_count || 0;
    const newWarnings = currentWarnings + 1;
    let isFlagged = attempt.is_flagged === 1;
    let flagReason = attempt.flag_reason || '';

    // First violation = WARNING (warningCount = 1, isFlagged = false)
    // Second or subsequent violation = FLAGGED (warningCount >= 2, isFlagged = true)
    if (newWarnings >= 2) {
      isFlagged = true;
      flagReason = `Multiple test window violations (${type}: tab switch / fullscreen exit)`;
    }

    let violations = [];
    try {
      violations = JSON.parse(attempt.violations_log || '[]');
    } catch (e) {
      violations = [];
    }
    violations.push({
      type,
      details,
      timestamp: new Date().toISOString(),
      action: newWarnings >= 2 ? 'FLAG' : 'WARNING'
    });

    await dbRun(
      `UPDATE quiz_attempts 
       SET warning_count = ?, is_flagged = ?, flag_reason = ?, violations_log = ?
       WHERE id = ?`,
      [newWarnings, isFlagged ? 1 : 0, flagReason, JSON.stringify(violations), id]
    );

    res.json({
      success: true,
      action: newWarnings >= 2 ? 'FLAG' : 'WARNING',
      warningCount: newWarnings,
      isFlagged,
      flagReason,
      data: {
        warningCount: newWarnings,
        isFlagged,
        flagReason,
        action: newWarnings >= 2 ? 'FLAG' : 'WARNING',
        message: newWarnings === 1
          ? 'Warning: Fullscreen exit or tab switch detected. Next infraction will be flagged.'
          : 'Flagged: Multiple violations recorded. Your teacher has been notified.'
      }
    });
  } catch (err) {
    next(err);
  }
});

// Helper: Recover attempt on stateless serverless instance if attemptId was created on another instance
async function recoverAttemptIfMissing(attemptId, userId, quizId) {
  if (!quizId) return null;
  const quiz = await dbGet(`SELECT * FROM quizzes WHERE id = ? AND status = 'PUBLISHED'`, [quizId]);
  if (!quiz) return null;

  const { questions, maxScore, totalQuestions, currentVersion } = await getQuizVersionQuestions(
    quizId,
    quiz.published_version || quiz.version || 1
  );
  const startedAt = new Date().toISOString();
  await dbRun(
    `INSERT OR IGNORE INTO quiz_attempts (
      id, quiz_id, quiz_version, user_id, status, score, max_score,
      total_questions, time_limit_sec, started_at, displayed_question_order, displayed_option_order, flagged_question_ids
    ) VALUES (?, ?, ?, ?, 'IN_PROGRESS', 0.0, ?, ?, ?, ?, ?, '{}', '[]')`,
    [
      attemptId,
      quizId,
      currentVersion || 1,
      userId,
      maxScore || 0,
      totalQuestions || 0,
      quiz.time_limit_sec || 0,
      startedAt,
      JSON.stringify((questions || []).map(q => q.id))
    ]
  );
  return dbGet(`SELECT * FROM quiz_attempts WHERE id = ?`, [attemptId]);
}

// -------------------------------------------------------------
// 3. PUT /api/v1/attempts/:id/answers - Autosave user answers
// -------------------------------------------------------------
router.put('/:id/answers', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const { answers, quizId } = req.body; // Can be array [{ questionId, answer }] or { questionId, answer }

    let attempt = await dbGet(`SELECT * FROM quiz_attempts WHERE id = ?`, [id]);
    if (!attempt && quizId) {
      attempt = await recoverAttemptIfMissing(id, userId, quizId);
    }
    if (!attempt) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Attempt not found' }
      });
    }

    if (attempt.user_id !== userId) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_FORBIDDEN', message: 'Unauthorized to modify this attempt' }
      });
    }

    if (attempt.status !== 'IN_PROGRESS') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'ERR_ATTEMPT_NOT_ACTIVE',
          message: `Cannot save answers. Attempt status is already ${attempt.status}`
        }
      });
    }

    // Check expiration
    if (attempt.expires_at && new Date() > new Date(attempt.expires_at)) {
      await dbRun(`UPDATE quiz_attempts SET status = 'EXPIRED' WHERE id = ?`, [id]);
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_ATTEMPT_EXPIRED', message: 'Time limit for this quiz has expired.' }
      });
    }

    const answersList = Array.isArray(answers) ? answers : [answers];

    for (const item of answersList) {
      if (!item || !item.questionId) continue;
      const questionId = item.questionId;
      const serializedAnswer = typeof item.answer === 'object'
        ? JSON.stringify(item.answer)
        : String(item.answer ?? '');
      const timeSpentSec = Math.max(0, parseInt(item.timeSpentSec ?? item.time_spent_sec) || 0);

      // Upsert answer
      const existing = await dbGet(
        `SELECT id, time_spent_sec FROM attempt_answers WHERE attempt_id = ? AND question_id = ?`,
        [id, questionId]
      );

      if (existing) {
        await dbRun(
          `UPDATE attempt_answers SET user_answer = ?, time_spent_sec = CASE WHEN ? > 0 THEN ? ELSE time_spent_sec END, saved_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [serializedAnswer, timeSpentSec, timeSpentSec, existing.id]
        );
      } else {
        await dbRun(
          `INSERT INTO attempt_answers (id, attempt_id, question_id, question_type, user_answer, time_spent_sec)
           VALUES (?, ?, ?, 'UNKNOWN', ?, ?)`,
          [generateUUID(), id, questionId, serializedAnswer, timeSpentSec]
        );
      }
    }

    res.json({
      success: true,
      data: { message: 'Answers saved successfully', savedAt: new Date().toISOString() }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 4. POST /api/v1/attempts/:id/submit - Authoritative Backend Scoring
// -------------------------------------------------------------
router.post('/:id/submit', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const { answers, idempotencyKey, quizId } = req.body;

    let attempt = await dbGet(`SELECT * FROM quiz_attempts WHERE id = ?`, [id]);
    if (!attempt && quizId) {
      attempt = await recoverAttemptIfMissing(id, userId, quizId);
    }
    if (!attempt) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Attempt not found' }
      });
    }

    if (attempt.user_id !== userId) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_FORBIDDEN', message: 'Unauthorized' }
      });
    }

    // Idempotency check: If already completed and matching idempotencyKey or already submitted
    if (attempt.status === 'COMPLETED') {
      return res.json({
        success: true,
        data: {
          message: 'Quiz attempt already completed',
          alreadyCompleted: true,
          score: attempt.score,
          maxScore: attempt.max_score,
          scorePercentage: attempt.score_percentage,
          isPassed: attempt.is_passed === 1
        }
      });
    }

    // If answers provided in submission payload, persist them first
    if (Array.isArray(answers)) {
      for (const item of answers) {
        if (!item || !item.questionId) continue;
        const serialized = typeof item.answer === 'object'
          ? JSON.stringify(item.answer)
          : String(item.answer ?? '');

        const existing = await dbGet(
          `SELECT id FROM attempt_answers WHERE attempt_id = ? AND question_id = ?`,
          [id, item.questionId]
        );
        if (existing) {
          await dbRun(`UPDATE attempt_answers SET user_answer = ? WHERE id = ?`, [serialized, existing.id]);
        } else {
          await dbRun(
            `INSERT INTO attempt_answers (id, attempt_id, question_id, question_type, user_answer) VALUES (?, ?, ?, 'UNKNOWN', ?)`,
            [generateUUID(), id, item.questionId, serialized]
          );
        }
      }
    }

    // Fetch snapshot questions and quiz details
    const quiz = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [attempt.quiz_id]);
    let questions;
    if (attempt.pool_snapshot) {
      try {
        questions = JSON.parse(attempt.pool_snapshot);
      } catch {
        ({ questions } = await getQuizVersionQuestions(attempt.quiz_id, attempt.quiz_version));
      }
    } else {
      ({ questions } = await getQuizVersionQuestions(attempt.quiz_id, attempt.quiz_version));
    }

    // Fetch all saved user answers
    const userAnswers = await dbAll(`SELECT * FROM attempt_answers WHERE attempt_id = ?`, [id]);
    const answerMap = {};
    userAnswers.forEach(a => {
      answerMap[a.question_id] = a;
    });

    let totalEarnedScore = 0;
    let totalMaxScore = 0;
    let autoGradedMaxScore = 0;
    let pendingReviewCount = 0;
    let correctCount = 0;
    let incorrectCount = 0;
    let unansweredCount = 0;

    const evaluatedDetails = [];
    const mistakesToRecord = [];

    // Evaluate each question authoritatively using shared scoring engine
    for (const q of questions) {
      const qMarks = Number(q.marks) || 1;
      totalMaxScore += qMarks;

      const userAnsObj = answerMap[q.id];
      const rawUserAns = userAnsObj ? userAnsObj.user_answer : '';
      const hasAnswer = rawUserAns !== undefined && rawUserAns !== null && String(rawUserAns).trim() !== '';

      const evalResult = evaluateQuestionAnswer(q, rawUserAns);
      let qSettingsObj = {};
      try {
        qSettingsObj = typeof q.settings === 'string' ? JSON.parse(q.settings || '{}') : (q.settings || {});
      } catch {}
      const saMode = (qSettingsObj.short_answer_mode || qSettingsObj.evaluationMode || '').toUpperCase();
      const isOpenDescriptive = q.question_type === 'SHORT_ANSWER' && (saMode === 'MANUAL' || (!['VARIANTS', 'KEYWORDS', 'EXACT'].includes(saMode) && (!q.answers || q.answers.length === 0)));
      const isPendingReview = isOpenDescriptive && hasAnswer;

      if (isPendingReview) {
        pendingReviewCount++;
      } else {
        autoGradedMaxScore += qMarks;
      }

      const isCorrect = isPendingReview ? 0 : evalResult.isCorrect;
      const earnedScore = isPendingReview ? 0 : evalResult.earnedScore;
      const notes = isPendingReview ? 'Will be evaluated soon (pending manual review)' : evalResult.notes;
      const evalStatus = isPendingReview ? 'PENDING_REVIEW' : 'AUTO_GRADED';
      const correctAnswerDisplay = evalResult.correctAnswerDisplay;
      const displayUserAnswer = evalResult.userAnswerDisplay;

      if (!hasAnswer) {
        unansweredCount++;
      } else if (!isPendingReview) {
        if (isCorrect === 1) {
          correctCount++;
        } else {
          incorrectCount++;
        }
      }

      totalEarnedScore += earnedScore;

      // Update attempt_answers record
      if (userAnsObj) {
        await dbRun(
          `UPDATE attempt_answers SET 
            question_type = ?, 
            is_correct = ?, 
            earned_score = ?, 
            max_marks = ?, 
            is_evaluated = ?, 
            evaluation_status = ?,
            evaluation_notes = ?
           WHERE id = ?`,
          [q.question_type, isCorrect, earnedScore, qMarks, isPendingReview ? 0 : 1, evalStatus, notes, userAnsObj.id]
        );
      } else {
        await dbRun(
          `INSERT INTO attempt_answers (
            id, attempt_id, question_id, question_type, user_answer, is_correct, earned_score, max_marks, is_evaluated, evaluation_status, evaluation_notes
          ) VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?)`,
          [generateUUID(), id, q.id, q.question_type, isCorrect, earnedScore, qMarks, isPendingReview ? 0 : 1, evalStatus, notes]
        );
      }

      // If answered incorrectly (and not pending manual review), record in Mistake Notebook
      if (!isPendingReview && isCorrect === 0 && hasAnswer) {
        mistakesToRecord.push({
          userId,
          attemptId: id,
          quizId: attempt.quiz_id,
          questionId: q.id,
          quizTitle: quiz?.title || 'Quiz',
          questionText: q.question_text,
          questionType: q.question_type,
          subject: quiz?.category || 'General',
          userAnswer: displayUserAnswer,
          correctAnswer: correctAnswerDisplay,
          explanation: q.explanation || ''
        });
      }

      evaluatedDetails.push({
        questionId: q.id,
        isCorrect,
        earnedScore,
        maxMarks: qMarks
      });
    }

    // Calculate percentage and pass status (provisional denominator excludes pending manual short-answer items)
    const effectiveMaxScore = pendingReviewCount > 0 ? autoGradedMaxScore : totalMaxScore;
    const scorePercentage = effectiveMaxScore > 0
      ? Math.round((totalEarnedScore / effectiveMaxScore) * 10000) / 100
      : 0;
    const passThreshold = quiz?.passing_percentage ?? quiz?.pass_percentage ?? 50;
    const isPassed = scorePercentage >= passThreshold ? 1 : 0;

    const submittedAt = new Date();
    const startedAt = new Date(attempt.started_at);
    const timeTakenSec = Math.max(0, Math.round((submittedAt - startedAt) / 1000));

    // Update quiz_attempts to COMPLETED
    await dbRun(
      `UPDATE quiz_attempts SET 
        status = 'COMPLETED',
        score = ?,
        max_score = ?,
        score_percentage = ?,
        is_passed = ?,
        correct_answers = ?,
        incorrect_answers = ?,
        unanswered_count = ?,
        submitted_at = ?,
        time_taken_sec = ?,
        idempotency_key = ?
       WHERE id = ?`,
      [
        totalEarnedScore,
        totalMaxScore,
        scorePercentage,
        isPassed,
        correctCount,
        incorrectCount,
        unansweredCount,
        submittedAt.toISOString(),
        timeTakenSec,
        idempotencyKey || generateUUID(),
        id
      ]
    );

    // Save mistakes to Mistake Notebook
    for (const m of mistakesToRecord) {
      const existingMistake = await dbGet(
        `SELECT id, mistake_count FROM mistake_notebook WHERE user_id = ? AND question_id = ?`,
        [m.userId, m.questionId]
      );

      if (existingMistake) {
        await dbRun(
          `UPDATE mistake_notebook SET 
            attempt_id = ?, 
            user_answer = ?, 
            correct_answer = ?, 
            explanation = ?, 
            is_resolved = 0, 
            mistake_count = mistake_count + 1,
            reviewed_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [m.attemptId, m.userAnswer, m.correctAnswer, m.explanation, existingMistake.id]
        );
      } else {
        await dbRun(
          `INSERT INTO mistake_notebook (
            id, user_id, attempt_id, quiz_id, question_id, quiz_title, 
            question_text, question_type, subject, user_answer, correct_answer, explanation
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            generateUUID(),
            m.userId,
            m.attemptId,
            m.quizId,
            m.questionId,
            m.quizTitle,
            m.questionText,
            m.questionType,
            m.subject,
            m.userAnswer,
            m.correctAnswer,
            m.explanation
          ]
        );
      }
    }

    // Update Assignment Recipient status if this attempt was part of an assignment
    if (attempt.recipient_id || attempt.assignment_id) {
      const recipId = attempt.recipient_id;
      let assignment = null;
      if (attempt.assignment_id) {
        assignment = await dbGet(`SELECT due_date, allow_late FROM assignments WHERE id = ?`, [attempt.assignment_id]);
      }
      const isLate = assignment?.due_date && new Date(assignment.due_date) < submittedAt;

      if (recipId) {
        await dbRun(`
          UPDATE assignment_recipients
          SET status = ?, score = ?, is_passed = ?, submitted_at = ?, attempt_id = ?
          WHERE id = ?
        `, [isLate ? 'LATE' : 'SUBMITTED', totalEarnedScore, isPassed, submittedAt.toISOString(), id, recipId]);
      } else if (attempt.assignment_id) {
        await dbRun(`
          UPDATE assignment_recipients
          SET status = ?, score = ?, is_passed = ?, submitted_at = ?, attempt_id = ?
          WHERE assignment_id = ? AND student_id = ?
        `, [isLate ? 'LATE' : 'SUBMITTED', totalEarnedScore, isPassed, submittedAt.toISOString(), id, attempt.assignment_id, userId]);
      }
    }

    res.json({
      success: true,
      data: {
        attemptId: id,
        quizId: attempt.quiz_id,
        status: 'COMPLETED',
        score: totalEarnedScore,
        maxScore: totalMaxScore,
        scorePercentage,
        isPassed: isPassed === 1,
        totalQuestions: questions.length,
        correctAnswers: correctCount,
        incorrectAnswers: incorrectCount,
        unansweredCount,
        timeTakenSec,
        submittedAt: submittedAt.toISOString(),
        showExplanations: quiz?.show_explanations || 'AFTER_SUBMIT',
        warningCount: attempt.warning_count || 0,
        isFlagged: attempt.is_flagged === 1,
        flagReason: attempt.flag_reason || ''
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 5. GET /api/v1/attempts/:id/summary - Result breakdown & review
// -------------------------------------------------------------
router.get('/:id/summary', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const attempt = await dbGet(`SELECT * FROM quiz_attempts WHERE id = ?`, [id]);
    if (!attempt) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Attempt not found' }
      });
    }

    // Verify access
    if (attempt.user_id !== userId && req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ADMIN' && req.user.role !== 'TEACHER') {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_FORBIDDEN', message: 'Unauthorized access to this result summary' }
      });
    }

    const quiz = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [attempt.quiz_id]);
    let questions;
    if (attempt.pool_snapshot) {
      try {
        questions = JSON.parse(attempt.pool_snapshot);
      } catch {
        ({ questions } = await getQuizVersionQuestions(attempt.quiz_id, attempt.quiz_version));
      }
    } else {
      ({ questions } = await getQuizVersionQuestions(attempt.quiz_id, attempt.quiz_version));
    }
    const orderedQuestions = applyOrderToQuestions(
      questions,
      attempt.displayed_question_order,
      attempt.displayed_option_order
    );

    const answers = await dbAll(`SELECT * FROM attempt_answers WHERE attempt_id = ?`, [id]);
    const answerMap = {};
    answers.forEach(a => {
      answerMap[a.question_id] = a;
    });

    const resultsPublished = areResultsReleased(quiz, req.user.role);
    const showExplanations = quiz?.show_explanations || 'AFTER_SUBMIT';
    const canSeeExplanations = resultsPublished && (quiz?.show_correct_answers !== 0) && (showExplanations === 'ALWAYS' || showExplanations === 'AFTER_SUBMIT');

    const reviewQuestions = orderedQuestions.map(q => {
      const userAns = answerMap[q.id];
      const isCorrect = userAns ? userAns.is_correct === 1 : false;
      const earnedScore = userAns ? userAns.earned_score : 0;
      const rawUserAns = userAns ? userAns.user_answer : '';

      const reviewItem = {
        id: q.id,
        question_text: q.question_text,
        question_type: q.question_type,
        marks: q.marks,
        earned_score: resultsPublished ? earnedScore : null,
        is_correct: resultsPublished ? isCorrect : null,
        evaluation_status: userAns?.evaluation_status || 'AUTO_GRADED',
        evaluator_feedback: resultsPublished ? (userAns?.evaluator_feedback || '') : '',
        user_answer: rawUserAns,
        unanswered: !rawUserAns
      };

      if (['MCQ_SINGLE', 'MCQ_MULTI', 'TRUE_FALSE'].includes(q.question_type)) {
        reviewItem.options = (q.options || []).map(opt => ({
          id: opt.id,
          option_key: opt.option_key,
          option_text: opt.option_text,
          is_correct: canSeeExplanations ? opt.is_correct : undefined
        }));
      }

      if (canSeeExplanations) {
        reviewItem.explanation = q.explanation || '';
        reviewItem.correct_answer = formatCorrectAnswer(q);
      }

      return reviewItem;
    });

    res.json({
      success: true,
      data: {
        resultsPublished,
        resultVisibility: quiz?.result_visibility || 'IMMEDIATE',
        attempt: {
          id: attempt.id,
          quizId: attempt.quiz_id,
          status: attempt.status,
          score: resultsPublished ? attempt.score : null,
          maxScore: attempt.max_score,
          scorePercentage: resultsPublished ? attempt.score_percentage : null,
          isPassed: resultsPublished ? attempt.is_passed === 1 : null,
          totalQuestions: attempt.total_questions,
          correctAnswers: resultsPublished ? attempt.correct_answers : null,
          incorrectAnswers: attempt.incorrect_answers,
          unansweredCount: attempt.unanswered_count,
          timeTakenSec: attempt.time_taken_sec,
          startedAt: attempt.started_at,
          submittedAt: attempt.submitted_at,
          warningCount: attempt.warning_count || 0,
          isFlagged: attempt.is_flagged === 1,
          flagReason: attempt.flag_reason || '',
          flaggedQuestionIds: (() => {
            try { return JSON.parse(attempt.flagged_question_ids || '[]'); } catch (e) { return []; }
          })()
        },
        quiz: {
          id: quiz?.id,
          title: quiz?.title,
          description: quiz?.description,
          category: quiz?.category,
          difficulty: quiz?.difficulty,
          pass_percentage: quiz?.passing_percentage ?? quiz?.pass_percentage ?? 60,
          show_explanations: showExplanations,
          show_correct_answers: quiz?.show_correct_answers !== undefined ? quiz.show_correct_answers : 1,
          max_attempts: quiz?.max_attempts !== null && quiz?.max_attempts !== undefined ? quiz.max_attempts : 1
        },
        reviewQuestions
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 6. PUT /api/v1/attempts/:id/flag - Student toggles flag for question review
// -------------------------------------------------------------
router.put('/:id/flag', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const { questionId, flagged, flaggedQuestionIds } = req.body;

    const attempt = await dbGet(`SELECT * FROM quiz_attempts WHERE id = ?`, [id]);
    if (!attempt) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Attempt not found' }
      });
    }

    if (attempt.user_id !== userId && req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_FORBIDDEN', message: 'Unauthorized' }
      });
    }

    let currentFlags = [];
    try {
      currentFlags = JSON.parse(attempt.flagged_question_ids || '[]');
    } catch (e) {}

    let updatedFlags = [];
    if (Array.isArray(flaggedQuestionIds)) {
      updatedFlags = Array.from(new Set(flaggedQuestionIds));
    } else if (questionId) {
      const set = new Set(currentFlags);
      if (flagged === false) {
        set.delete(questionId);
      } else {
        set.add(questionId);
      }
      updatedFlags = Array.from(set);
    } else {
      updatedFlags = currentFlags;
    }

    await dbRun(`UPDATE quiz_attempts SET flagged_question_ids = ? WHERE id = ?`, [JSON.stringify(updatedFlags), id]);

    res.json({
      success: true,
      data: {
        flaggedQuestionIds: updatedFlags
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/flag', authenticateToken, async (req, res, next) => {
  req.method = 'PUT';
  router.handle(req, res, next);
});

// -------------------------------------------------------------
// 8. PATCH /api/v1/attempts/:attemptId/answers/:answerId/evaluate - Manual Descriptive Evaluation
// -------------------------------------------------------------
router.patch('/:attemptId/answers/:answerId/evaluate', authenticateToken, requireRole('TEACHER', 'CREATOR', 'EVALUATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'), async (req, res, next) => {
  try {
    const { attemptId, answerId } = req.params;
    const { manualScore, feedback = '' } = req.body;

    const attempt = await dbGet(`SELECT * FROM quiz_attempts WHERE id = ?`, [attemptId]);
    if (!attempt) {
      return res.status(404).json({ success: false, error: { code: 'ERR_NOT_FOUND', message: 'Attempt not found' } });
    }

    const quiz = await dbGet(`SELECT q.*, u.organization_id as creator_org_id FROM quizzes q LEFT JOIN users u ON q.creator_id = u.id WHERE q.id = ?`, [attempt.quiz_id]);
    const role = (req.user.role || '').toUpperCase();
    let authorized = ['SUPER_ADMIN', 'ADMIN'].includes(role) || (quiz && quiz.creator_id === req.user.id);
    if (!authorized && (role === 'ORG_ADMIN' || role === 'EVALUATOR') && quiz) {
      const caller = await dbGet(`SELECT organization_id FROM users WHERE id = ?`, [req.user.id]);
      if (caller?.organization_id && caller.organization_id === quiz.creator_org_id) {
        authorized = role === 'ORG_ADMIN' || Boolean(quiz.require_evaluator_review);
      }
    }
    if (!authorized) {
      return res.status(403).json({ success: false, error: { code: 'ERR_FORBIDDEN', message: 'Not authorized to evaluate this attempt' } });
    }

    const ans = await dbGet(`SELECT * FROM attempt_answers WHERE id = ? AND attempt_id = ?`, [answerId, attemptId]);
    if (!ans) {
      return res.status(404).json({ success: false, error: { code: 'ERR_NOT_FOUND', message: 'Answer record not found' } });
    }

    const maxMarks = Number(ans.max_marks) || 1;
    const numericScore = Number(manualScore);
    if (Number.isNaN(numericScore) || numericScore < 0 || numericScore > maxMarks) {
      return res.status(400).json({ success: false, error: { code: 'ERR_VALIDATION', message: `manualScore must be between 0 and ${maxMarks}` } });
    }

    const prevScore = Number(ans.earned_score) || 0;
    const isCorrect = numericScore >= maxMarks * 0.5 ? 1 : 0;

    await dbRun(
      `UPDATE attempt_answers SET
        manual_score = ?,
        earned_score = ?,
        is_correct = ?,
        is_evaluated = 1,
        evaluation_status = 'EVALUATED',
        evaluator_feedback = ?,
        evaluated_by = ?,
        evaluated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [numericScore, numericScore, isCorrect, feedback, req.user.id, answerId]
    );

    const allAns = await dbAll(`SELECT earned_score, is_correct FROM attempt_answers WHERE attempt_id = ?`, [attemptId]);
    const newTotalScore = allAns.reduce((sum, r) => sum + (Number(r.earned_score) || 0), 0);
    const newCorrectCount = allAns.filter(r => r.is_correct === 1).length;
    const maxScore = Number(attempt.max_score) || 1;
    const newPercentage = Math.round((newTotalScore / maxScore) * 1000) / 10;
    const passThreshold = Number(quiz?.passing_percentage) || 60;
    const newIsPassed = newPercentage >= passThreshold ? 1 : 0;

    await dbRun(
      `UPDATE quiz_attempts SET score = ?, score_percentage = ?, correct_answers = ?, is_passed = ? WHERE id = ?`,
      [newTotalScore, newPercentage, newCorrectCount, newIsPassed, attemptId]
    );

    if (attempt.recipient_id) {
      await dbRun(
        `UPDATE assignment_recipients SET score = ?, is_passed = ? WHERE id = ?`,
        [newPercentage, newIsPassed, attempt.recipient_id]
      );
    }

    await dbRun(
      `INSERT INTO audit_logs (user_id, action, details) VALUES (?, 'ANSWER_EVALUATED', ?)`,
      [req.user.id, `Evaluated answer ${answerId} on attempt ${attemptId}: score ${prevScore} -> ${numericScore}/${maxMarks}`]
    );

    res.json({
      success: true,
      data: {
        answerId,
        manualScore: numericScore,
        attemptScore: newTotalScore,
        scorePercentage: newPercentage,
        isPassed: newIsPassed === 1
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;