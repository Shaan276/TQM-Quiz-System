const express = require('express');
const crypto = require('crypto');
const { dbRun, dbGet, dbAll } = require('../database');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { formatQuestionCode } = require('../utils/questionCode');

const router = express.Router();

// Helper to generate UUIDv4
function generateUUID() {
  return crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
}

/**
 * GET /api/v1/quizzes/metrics/summary
 * Aggregate metrics for the Creator Dashboard
 */
router.get('/metrics/summary', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;

    const totalRow = await dbGet(
      `SELECT COUNT(*) as count FROM quizzes WHERE creator_id = ? AND status != 'ARCHIVED'`,
      [userId]
    );
    const publishedRow = await dbGet(
      `SELECT COUNT(*) as count FROM quizzes WHERE creator_id = ? AND status = 'PUBLISHED'`,
      [userId]
    );
    const draftRow = await dbGet(
      `SELECT COUNT(*) as count FROM quizzes WHERE creator_id = ? AND status = 'DRAFT'`,
      [userId]
    );
    const bankRow = await dbGet(
      `SELECT COUNT(*) as count FROM question_bank WHERE creator_id = ?`,
      [userId]
    );
    const questionsRow = await dbGet(
      `SELECT COUNT(*) as count FROM questions q JOIN quizzes z ON q.quiz_id = z.id WHERE z.creator_id = ? AND z.status != 'ARCHIVED'`,
      [userId]
    );

    const recentQuizzes = await dbAll(
      `SELECT id, title, category, difficulty, status, version, updated_at 
       FROM quizzes 
       WHERE creator_id = ? AND status != 'ARCHIVED'
       ORDER BY updated_at DESC LIMIT 5`,
      [userId]
    );

    res.json({
      success: true,
      data: {
        totalQuizzes: totalRow?.count || 0,
        publishedQuizzes: publishedRow?.count || 0,
        draftQuizzes: draftRow?.count || 0,
        totalQuestions: questionsRow?.count || 0,
        bankQuestionsCount: bankRow?.count || 0,
        recentQuizzes: recentQuizzes || []
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/quizzes/subjects
 * Retrieve distinct subject names used by the creator and across published quizzes
 */
router.get('/subjects', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const rows = await dbAll(
      `SELECT DISTINCT category FROM quizzes WHERE creator_id = ? AND category IS NOT NULL AND category != ''
       UNION
       SELECT DISTINCT category FROM question_bank WHERE creator_id = ? AND category IS NOT NULL AND category != ''
       UNION
       SELECT DISTINCT category FROM quizzes WHERE status = 'PUBLISHED' AND category IS NOT NULL AND category != ''`,
      [userId, userId]
    );

    const defaultSubjects = ['TQM (Total Quality Management)', 'Computer Science', 'Science', 'Mathematics', 'Engineering & Tech', 'General Knowledge'];
    const dbSubjects = rows.map(r => r.category).filter(Boolean);
    const combined = Array.from(new Set([...defaultSubjects, ...dbSubjects]));

    res.json({
      success: true,
      data: { subjects: combined }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/quizzes/discover
 * Learner-facing quiz discovery endpoint for published, accessible quizzes.
 * Strips answers and explanations to prevent cheating.
 */
router.get('/discover', authenticateToken, async (req, res, next) => {
  try {
    const {
      search = '',
      category = '',
      difficulty = '',
      sort = 'newest',
      page = 1,
      limit = 12
    } = req.query;

    const offset = (Math.max(1, parseInt(page)) - 1) * parseInt(limit);
    const params = [];
    let whereClauses = [`q.status = 'PUBLISHED'`, `q.visibility != 'PRIVATE'`];

    // Institutional access restriction: students in an organization only see quizzes assigned to them
    const isStudent = req.user.role === 'STUDENT' || req.user.role === 'LEARNER';
    let userOrgId = req.user.organization_id;
    if (!userOrgId) {
      const u = await dbGet(`SELECT organization_id FROM users WHERE id = ?`, [req.user.id]);
      userOrgId = u?.organization_id;
    }
    const hasEnrollment = await dbGet(`SELECT id FROM student_enrollments WHERE user_id = ? AND status = 'ACTIVE'`, [req.user.id]);
    if (isStudent && (userOrgId || hasEnrollment)) {
      whereClauses.push(`q.id IN (
        SELECT a.quiz_id FROM assignments a 
        JOIN assignment_recipients ar ON a.id = ar.assignment_id 
        WHERE ar.student_id = ? AND a.status = 'PUBLISHED'
      )`);
      params.push(req.user.id);
    }

    if (search.trim()) {
      whereClauses.push(`(q.title LIKE ? OR q.description LIKE ? OR u.name LIKE ?)`);
      params.push(`%${search.trim()}%`, `%${search.trim()}%`, `%${search.trim()}%`);
    }

    if (category) {
      whereClauses.push(`q.category = ?`);
      params.push(category);
    }

    if (difficulty) {
      whereClauses.push(`q.difficulty = ?`);
      params.push(difficulty);
    }

    let orderBy = 'q.updated_at DESC';
    if (sort === 'oldest') orderBy = 'q.created_at ASC';
    if (sort === 'title_asc') orderBy = 'q.title COLLATE NOCASE ASC';
    if (sort === 'title_desc') orderBy = 'q.title COLLATE NOCASE DESC';
    if (sort === 'popular') orderBy = 'attempt_count DESC, q.updated_at DESC';

    const whereSQL = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const countRow = await dbGet(
      `SELECT COUNT(*) as total 
       FROM quizzes q 
       JOIN users u ON q.creator_id = u.id 
       ${whereSQL}`, 
      params
    );
    const total = countRow?.total || 0;

    const quizzes = await dbAll(
      `SELECT 
        q.id,
        q.title,
        q.description,
        q.cover_image_url as cover_image,
        q.category,
        q.difficulty,
        q.time_limit_sec,
        q.passing_percentage as pass_percentage,
        q.shuffle_questions,
        q.shuffle_options,
        q.show_explanations,
        q.version,
        q.created_at,
        q.updated_at,
        u.name as creator_name,
        COALESCE(qs.question_count, 0) as question_count,
        COALESCE(qs.total_marks, 0) as total_marks,
        COALESCE(qas.attempt_count, 0) as attempt_count,
        COALESCE(q.max_attempts, 1) as max_attempts,
        COALESCE(uas.user_attempt_count, 0) as user_attempt_count
       FROM quizzes q
       JOIN users u ON q.creator_id = u.id
       LEFT JOIN (
         SELECT quiz_id, COUNT(*) as question_count, COALESCE(SUM(marks), 0) as total_marks
         FROM questions
         GROUP BY quiz_id
       ) qs ON qs.quiz_id = q.id
       LEFT JOIN (
         SELECT quiz_id, COUNT(*) as attempt_count
         FROM quiz_attempts
         WHERE status = 'COMPLETED'
         GROUP BY quiz_id
       ) qas ON qas.quiz_id = q.id
       LEFT JOIN (
         SELECT quiz_id, COUNT(*) as user_attempt_count
         FROM quiz_attempts
         WHERE user_id = ? AND status = 'COMPLETED'
         GROUP BY quiz_id
       ) uas ON uas.quiz_id = q.id
       ${whereSQL}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [req.user.id, ...params, parseInt(limit), offset]
    );

    res.json({
      success: true,
      data: {
        quizzes,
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

/**
 * GET /api/v1/quizzes/practice/questions
 * Safe independent practice session generator.
 * Only draws from question_bank items explicitly marked is_practice_allowed = 1
 * OR from the student's own released mistake_notebook entries (mode = 'mistakes').
 */
router.get('/practice/questions', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { mode = 'topic', category = '', topic = '', difficulty = '', limit = 10 } = req.query;
    const maxQ = Math.min(30, Math.max(1, parseInt(limit, 10) || 10));

    if (mode === 'mistakes') {
      const mParams = [userId];
      let mWhere = `mn.user_id = ? AND (q.id IS NULL OR q.result_visibility = 'IMMEDIATE' OR (q.result_visibility = 'MANUAL' AND q.results_published_at IS NOT NULL))`;
      if (category) { mWhere += ` AND mn.subject = ?`; mParams.push(category); }
      const rows = await dbAll(`
        SELECT mn.id, mn.question_id, mn.question_text, mn.question_type, mn.subject as category,
               mn.options_json, mn.user_answer, mn.correct_answer, mn.explanation, mn.is_resolved
        FROM mistake_notebook mn
        LEFT JOIN quizzes q ON mn.quiz_id = q.id
        WHERE ${mWhere}
        ORDER BY mn.is_resolved ASC, mn.mistake_count DESC, RANDOM()
        LIMIT ?
      `, [...mParams, maxQ]);

      const questions = rows.map((r) => {
        let options = [];
        try { options = JSON.parse(r.options_json || '[]'); } catch {}
        return {
          id: `mistake:${r.id}`,
          sourceType: 'mistake',
          mistakeId: r.id,
          question_text: r.question_text,
          question_type: r.question_type || 'MCQ_SINGLE',
          category: r.category,
          difficulty: 'MEDIUM',
          options: Array.isArray(options) ? options.map((o, i) => ({
            id: o.id || String(i),
            option_key: o.option_key || String.fromCharCode(65 + i),
            option_text: o.option_text || String(o)
          })) : []
        };
      });

      return res.json({ success: true, data: { questions, mode } });
    }

    const params = [];
    let where = `is_practice_allowed = 1`;
    if (category) { where += ` AND category = ?`; params.push(category); }
    if (topic) { where += ` AND COALESCE(topic, '') LIKE ?`; params.push(`%${topic}%`); }
    if (difficulty && difficulty !== 'MIXED') { where += ` AND difficulty = ?`; params.push(difficulty); }

    const qbRows = await dbAll(`
      SELECT id, question_text, question_type, category, topic, difficulty, options_data, marks
      FROM question_bank
      WHERE ${where}
      ORDER BY RANDOM()
      LIMIT ?
    `, [...params, maxQ]);

    const questions = qbRows.map((r) => {
      let options = [];
      try { options = JSON.parse(r.options_data || '[]'); } catch {}
      return {
        id: `bank:${r.id}`,
        sourceType: 'bank',
        question_text: r.question_text,
        question_type: r.question_type,
        category: r.category,
        topic: r.topic || null,
        difficulty: r.difficulty,
        options: Array.isArray(options) ? options.map((o, i) => ({
          id: o.id || String(i),
          option_key: o.option_key || String.fromCharCode(65 + i),
          option_text: o.option_text || String(o)
        })) : []
      };
    });

    res.json({ success: true, data: { questions, mode } });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/quizzes/practice/check
 * Immediate practice answer verification (never touches formal quiz_attempts).
 */
router.post('/practice/check', authenticateToken, async (req, res, next) => {
  try {
    const { itemId, answer } = req.body || {};
    if (!itemId) {
      return res.status(400).json({ success: false, error: { message: 'itemId is required' } });
    }

    const [source, rawId] = String(itemId).split(':');
    const submitted = String(answer ?? '').trim().toLowerCase();

    if (source === 'mistake') {
      const m = await dbGet(`SELECT * FROM mistake_notebook WHERE id = ? AND user_id = ?`, [rawId, req.user.id]);
      if (!m) return res.status(404).json({ success: false, error: { message: 'Practice item not found' } });

      const expected = String(m.correct_answer || '').trim().toLowerCase();
      const isCorrect = !!expected && submitted === expected;
      if (isCorrect) {
        await dbRun(`UPDATE mistake_notebook SET is_resolved = 1 WHERE id = ?`, [m.id]);
      }
      return res.json({
        success: true,
        data: {
          isCorrect,
          correctAnswer: m.correct_answer,
          explanation: m.explanation || 'Keep practicing this concept.'
        }
      });
    }

    if (source === 'bank') {
      const q = await dbGet(`SELECT * FROM question_bank WHERE id = ? AND is_practice_allowed = 1`, [rawId]);
      if (!q) return res.status(404).json({ success: false, error: { message: 'Practice question not found or not enabled for practice' } });

      let correctText = '';
      try {
        const opts = JSON.parse(q.options_data || '[]');
        const correctOpt = opts.find(o => o.is_correct || o.isCorrect);
        if (correctOpt) correctText = correctOpt.option_text || correctOpt.accepted_answer || '';
      } catch {}

      const isCorrect = !!correctText && submitted === String(correctText).trim().toLowerCase();
      return res.json({
        success: true,
        data: {
          isCorrect,
          correctAnswer: correctText,
          explanation: q.explanation || ''
        }
      });
    }

    return res.status(400).json({ success: false, error: { message: 'Invalid practice itemId' } });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/quizzes
 * List quizzes with search, filtering, and pagination
 */
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const {
      search = '',
      category = '',
      difficulty = '',
      status = '',
      sort = 'updated_desc',
      page = 1,
      limit = 10
    } = req.query;

    const offset = (Math.max(1, parseInt(page)) - 1) * parseInt(limit);
    const params = [userId];
    let whereClauses = [`creator_id = ?`, `status != 'ARCHIVED'`];

    if (search.trim()) {
      whereClauses.push(`(title LIKE ? OR description LIKE ?)`);
      params.push(`%${search.trim()}%`, `%${search.trim()}%`);
    }

    if (category) {
      whereClauses.push(`category = ?`);
      params.push(category);
    }

    if (difficulty) {
      whereClauses.push(`difficulty = ?`);
      params.push(difficulty);
    }

    if (status) {
      whereClauses.push(`status = ?`);
      params.push(status);
    }

    let orderBy = 'updated_at DESC';
    if (sort === 'created_desc') orderBy = 'created_at DESC';
    if (sort === 'created_asc') orderBy = 'created_at ASC';
    if (sort === 'title_asc') orderBy = 'title COLLATE NOCASE ASC';
    if (sort === 'title_desc') orderBy = 'title COLLATE NOCASE DESC';
    if (sort === 'updated_asc') orderBy = 'updated_at ASC';

    const whereSQL = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    // Total count query
    const countRow = await dbGet(`SELECT COUNT(*) as total FROM quizzes ${whereSQL}`, params);
    const total = countRow?.total || 0;

    // Data query with question counts and total marks
    const quizzes = await dbAll(
      `SELECT q.*, 
        (SELECT COUNT(*) FROM questions WHERE quiz_id = q.id) as question_count,
        (SELECT COALESCE(SUM(marks), 0) FROM questions WHERE quiz_id = q.id) as total_marks
       FROM quizzes q
       ${whereSQL}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );

    res.json({
      success: true,
      data: {
        quizzes,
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

/**
 * GET /api/v1/quizzes/practice/questions
 * Safe independent practice session generator.
 * Only draws from question_bank items explicitly marked is_practice_allowed = 1
 * OR from the student's own released mistake_notebook entries (mode = 'mistakes').
 */
router.get('/practice/questions', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { mode = 'topic', category = '', topic = '', difficulty = '', limit = 10 } = req.query;
    const maxQ = Math.min(30, Math.max(1, parseInt(limit, 10) || 10));

    if (mode === 'mistakes') {
      const mParams = [userId];
      let mWhere = `mn.user_id = ? AND (q.id IS NULL OR q.result_visibility = 'IMMEDIATE' OR (q.result_visibility = 'MANUAL' AND q.results_published_at IS NOT NULL))`;
      if (category) { mWhere += ` AND mn.subject = ?`; mParams.push(category); }
      const rows = await dbAll(`
        SELECT mn.id, mn.question_id, mn.question_text, mn.question_type, mn.subject as category,
               mn.options_json, mn.user_answer, mn.correct_answer, mn.explanation, mn.is_resolved
        FROM mistake_notebook mn
        LEFT JOIN quizzes q ON mn.quiz_id = q.id
        WHERE ${mWhere}
        ORDER BY mn.is_resolved ASC, mn.mistake_count DESC, RANDOM()
        LIMIT ?
      `, [...mParams, maxQ]);

      const questions = rows.map((r) => {
        let options = [];
        try { options = JSON.parse(r.options_json || '[]'); } catch {}
        return {
          id: `mistake:${r.id}`,
          sourceType: 'mistake',
          mistakeId: r.id,
          question_text: r.question_text,
          question_type: r.question_type || 'MCQ_SINGLE',
          category: r.category,
          difficulty: 'MEDIUM',
          options: Array.isArray(options) ? options.map((o, i) => ({
            id: o.id || String(i),
            option_key: o.option_key || String.fromCharCode(65 + i),
            option_text: o.option_text || String(o)
          })) : []
        };
      });

      return res.json({ success: true, data: { questions, mode } });
    }

    const params = [];
    let where = `is_practice_allowed = 1`;
    if (category) { where += ` AND category = ?`; params.push(category); }
    if (topic) { where += ` AND COALESCE(topic, '') LIKE ?`; params.push(`%${topic}%`); }
    if (difficulty && difficulty !== 'MIXED') { where += ` AND difficulty = ?`; params.push(difficulty); }

    const qbRows = await dbAll(`
      SELECT id, question_text, question_type, category, topic, difficulty, options_data, marks
      FROM question_bank
      WHERE ${where}
      ORDER BY RANDOM()
      LIMIT ?
    `, [...params, maxQ]);

    const questions = qbRows.map((r) => {
      let options = [];
      try { options = JSON.parse(r.options_data || '[]'); } catch {}
      return {
        id: `bank:${r.id}`,
        sourceType: 'bank',
        question_text: r.question_text,
        question_type: r.question_type,
        category: r.category,
        topic: r.topic || null,
        difficulty: r.difficulty,
        options: Array.isArray(options) ? options.map((o, i) => ({
          id: o.id || String(i),
          option_key: o.option_key || String.fromCharCode(65 + i),
          option_text: o.option_text || String(o)
        })) : []
      };
    });

    res.json({ success: true, data: { questions, mode } });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/quizzes/practice/check
 * Immediate practice answer verification (never touches formal quiz_attempts).
 */
router.post('/practice/check', authenticateToken, async (req, res, next) => {
  try {
    const { itemId, answer } = req.body || {};
    if (!itemId) {
      return res.status(400).json({ success: false, error: { message: 'itemId is required' } });
    }

    const [source, rawId] = String(itemId).split(':');
    const submitted = String(answer ?? '').trim().toLowerCase();

    if (source === 'mistake') {
      const m = await dbGet(`SELECT * FROM mistake_notebook WHERE id = ? AND user_id = ?`, [rawId, req.user.id]);
      if (!m) return res.status(404).json({ success: false, error: { message: 'Practice item not found' } });

      const expected = String(m.correct_answer || '').trim().toLowerCase();
      const isCorrect = !!expected && submitted === expected;
      if (isCorrect) {
        await dbRun(`UPDATE mistake_notebook SET is_resolved = 1 WHERE id = ?`, [m.id]);
      }
      return res.json({
        success: true,
        data: {
          isCorrect,
          correctAnswer: m.correct_answer,
          explanation: m.explanation || 'Keep practicing this concept.'
        }
      });
    }

    if (source === 'bank') {
      const q = await dbGet(`SELECT * FROM question_bank WHERE id = ? AND is_practice_allowed = 1`, [rawId]);
      if (!q) return res.status(404).json({ success: false, error: { message: 'Practice question not found or not enabled for practice' } });

      let correctText = '';
      try {
        const opts = JSON.parse(q.options_data || '[]');
        const correctOpt = opts.find(o => o.is_correct || o.isCorrect);
        if (correctOpt) correctText = correctOpt.option_text || correctOpt.accepted_answer || '';
      } catch {}

      const isCorrect = !!correctText && submitted === String(correctText).trim().toLowerCase();
      return res.json({
        success: true,
        data: {
          isCorrect,
          correctAnswer: correctText,
          explanation: q.explanation || ''
        }
      });
    }

    return res.status(400).json({ success: false, error: { message: 'Invalid practice itemId' } });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/quizzes
 * Create a new quiz header (default DRAFT)
 */
router.post('/', authenticateToken, requireRole('CREATOR', 'ADMIN'), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const {
      title = 'Untitled Quiz',
      description = '',
      category = 'General',
      difficulty = 'MEDIUM',
      tags = [],
      visibility = 'PUBLIC',
      timeLimitSec = 0,
      time_limit_sec = 0,
      passingPercentage = 60,
      pass_percentage = 60,
      showExplanations = 'AFTER_SUBMIT',
      show_explanations = 'AFTER_SUBMIT',
      shuffleQuestions = false,
      shuffle_questions = false,
      shuffleOptions = false,
      shuffle_options = false,
      negativeMarking = false,
      negative_marking = false,
      negativeMarksRatio = 0.25,
      negative_marks_ratio = 0.25,
      allowFlagging = true,
      allow_flagging = true,
      allowBacktrack = true,
      allow_backtrack = true,
      showCorrectAnswers = true,
      show_correct_answers = true,
      maxAttempts = 1,
      max_attempts = 1,
      startAt = null,
      start_at = null,
      endAt = null,
      end_at = null,
      lateDueDate = null,
      late_due_date = null,
      attemptCooldownSec = 0,
      attempt_cooldown_sec = 0,
      scorePolicy = 'BEST',
      score_policy = 'BEST',
      resultVisibility = 'IMMEDIATE',
      result_visibility = 'IMMEDIATE',
      questionPoolRules = null,
      question_pool_rules = null,
      questions = null
    } = req.body;

    if (!title.trim()) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_VALIDATION', message: 'Quiz title cannot be empty.' }
      });
    }

    const quizId = generateUUID();
    const tagsJson = JSON.stringify(Array.isArray(tags) ? tags : []);
    const effectiveTimeLimit = Math.max(0, parseInt(timeLimitSec || time_limit_sec) || 0);
    const effectivePassing = Math.min(100, Math.max(0, parseInt(passingPercentage || pass_percentage) || 60));
    const effectiveExplanations = ['ALWAYS', 'AFTER_SUBMIT', 'NEVER'].includes(showExplanations || show_explanations)
      ? (showExplanations || show_explanations)
      : 'AFTER_SUBMIT';
    const effectiveMaxAttempts = max_attempts !== undefined ? parseInt(max_attempts) : (maxAttempts !== undefined ? parseInt(maxAttempts) : 1);
    const effectiveStartAt = startAt || start_at || null;
    const effectiveEndAt = endAt || end_at || null;
    const effectiveLateDue = lateDueDate || late_due_date || null;
    const effectiveCooldown = Math.max(0, parseInt(attemptCooldownSec ?? attempt_cooldown_sec) || 0);
    const rawScorePolicy = (scorePolicy || score_policy || 'BEST').toUpperCase();
    const effectiveScorePolicy = ['BEST', 'LATEST', 'AVERAGE'].includes(rawScorePolicy) ? rawScorePolicy : 'BEST';
    const rawResultVis = (resultVisibility || result_visibility || 'IMMEDIATE').toUpperCase();
    const effectiveResultVis = ['IMMEDIATE', 'AFTER_DEADLINE', 'MANUAL_PUBLISH'].includes(rawResultVis) ? rawResultVis : 'IMMEDIATE';
    const rawPool = questionPoolRules || question_pool_rules || null;
    const effectivePoolJson = rawPool ? (typeof rawPool === 'string' ? rawPool : JSON.stringify(rawPool)) : null;

    await dbRun(
      `INSERT INTO quizzes (
        id, creator_id, title, description, category, difficulty, tags,
        status, visibility, time_limit_sec, passing_percentage, show_explanations,
        shuffle_questions, shuffle_options, negative_marking, negative_marks_ratio,
        allow_flagging, allow_backtrack, show_correct_answers, max_attempts,
        start_at, end_at, late_due_date, attempt_cooldown_sec, score_policy, result_visibility, question_pool_rules
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        quizId,
        userId,
        title.trim(),
        description.trim(),
        category.trim() || 'General',
        ['EASY', 'MEDIUM', 'HARD'].includes(difficulty) ? difficulty : 'MEDIUM',
        tagsJson,
        visibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC',
        effectiveTimeLimit,
        effectivePassing,
        effectiveExplanations,
        (shuffleQuestions || shuffle_questions) ? 1 : 0,
        (shuffleOptions || shuffle_options) ? 1 : 0,
        (negativeMarking || negative_marking) ? 1 : 0,
        parseFloat(negativeMarksRatio || negative_marks_ratio) || 0.25,
        (allowFlagging !== undefined ? allowFlagging : allow_flagging) ? 1 : 0,
        (allowBacktrack !== undefined ? allowBacktrack : allow_backtrack) ? 1 : 0,
        (showCorrectAnswers !== undefined ? showCorrectAnswers : show_correct_answers) ? 1 : 0,
        isNaN(effectiveMaxAttempts) ? 1 : effectiveMaxAttempts,
        effectiveStartAt,
        effectiveEndAt,
        effectiveLateDue,
        effectiveCooldown,
        effectiveScorePolicy,
        effectiveResultVis,
        effectivePoolJson
      ]
    );

    // If questions were provided in POST payload, insert them
    if (Array.isArray(questions) && questions.length > 0) {
      for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        const qId = q.id || generateUUID();
        const qType = q.question_type || 'MCQ_SINGLE';
        const qMarks = Math.max(0.25, parseFloat(q.marks) || 1.0);
        const qTime = Math.max(5, parseInt(q.time_limit_sec) || 30);
        const qExplanation = q.explanation || '';
        const qSettings = JSON.stringify(q.settings || {});
        const qCode = q.question_code || formatQuestionCode(category, qType, difficulty, i + 1);

        await dbRun(
          `INSERT INTO questions (
            id, quiz_id, question_text, question_type, marks,
            time_limit_sec, explanation, sort_order, settings, question_code,
            allow_shuffle, shuffle_options_override, topic
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            qId, quizId, q.question_text || 'Untitled Question',
            qType, qMarks, qTime, qExplanation, i, qSettings, qCode,
            q.allow_shuffle !== undefined ? (q.allow_shuffle ? 1 : 0) : 1,
            q.shuffle_options_override !== undefined && q.shuffle_options_override !== null ? (q.shuffle_options_override ? 1 : 0) : null,
            q.topic || null
          ]
        );

        if (['MCQ_SINGLE', 'MCQ_MULTI', 'TRUE_FALSE'].includes(qType) && Array.isArray(q.options)) {
          for (let j = 0; j < q.options.length; j++) {
            const opt = q.options[j];
            const optId = opt.id || generateUUID();
            await dbRun(
              `INSERT INTO question_options (id, question_id, option_key, option_text, is_correct, sort_order)
               VALUES (?, ?, ?, ?, ?, ?)`,
              [
                optId, qId, opt.option_key || String.fromCharCode(65 + j),
                opt.option_text || '', opt.is_correct ? 1 : 0, j
              ]
            );
          }
        } else if (Array.isArray(q.answers)) {
          for (const ans of q.answers) {
            await dbRun(
              `INSERT INTO question_answers (id, question_id, expected_answer, is_case_sensitive, numeric_tolerance)
               VALUES (?, ?, ?, ?, ?)`,
              [
                generateUUID(), qId, ans.expected_answer || '',
                ans.is_case_sensitive ? 1 : 0, parseFloat(ans.numeric_tolerance) || 0.0
              ]
            );
          }
        }

        // Auto-sync question to question bank if requested
        if ((q.saveToBank === true || req.body.autoSaveQuestionsToBank === true) && q.question_text && q.question_text.trim()) {
          const bankQText = q.question_text.trim();
          const bankCat = (category || 'General').trim();
          const bankDiff = difficulty || 'MEDIUM';
          const payloadOptions = ['MCQ_SINGLE', 'MCQ_MULTI', 'TRUE_FALSE'].includes(qType)
            ? (Array.isArray(q.options) ? q.options : [])
            : (Array.isArray(q.answers) ? q.answers : []);

          const existingBankQ = await dbGet(
            `SELECT id FROM question_bank WHERE creator_id = ? AND question_text = ? AND category = ?`,
            [userId, bankQText, bankCat]
          );

          if (!existingBankQ) {
            const bankId = generateUUID();
            await dbRun(
              `INSERT INTO question_bank (
                id, creator_id, title, question_text, question_type, category,
                difficulty, tags, marks, explanation, options_data, settings, question_code
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                bankId,
                userId,
                (qCode ? `[${qCode}] ` : '') + (q.title || bankQText.slice(0, 45) + (bankQText.length > 45 ? '...' : '')),
                bankQText,
                qType,
                bankCat,
                bankDiff,
                JSON.stringify([]),
                qMarks,
                qExplanation,
                JSON.stringify(payloadOptions),
                qSettings,
                qCode
              ]
            );
          } else {
            await dbRun(
              `UPDATE question_bank SET
                question_type = ?, marks = ?, explanation = ?, options_data = ?, settings = ?, question_code = ?, updated_at = CURRENT_TIMESTAMP
               WHERE id = ?`,
              [
                qType,
                qMarks,
                qExplanation,
                JSON.stringify(payloadOptions),
                qSettings,
                qCode,
                existingBankQ.id
              ]
            );
          }
        }
      }
    }

    const created = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [quizId]);

    res.status(201).json({
      success: true,
      data: { quiz: created }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/quizzes/:id
 * Retrieve full quiz with questions, options, and answers
 */
router.get('/:id', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const quiz = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [id]);
    if (!quiz || quiz.status === 'ARCHIVED') {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Quiz not found.' }
      });
    }

    // Access check: only creator or admin can view drafts; public published can be viewed by all
    if (quiz.creator_id !== userId && req.user.role !== 'ADMIN' && quiz.status !== 'PUBLISHED') {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_FORBIDDEN', message: 'You do not have permission to view this quiz.' }
      });
    }

    // Fetch questions
    const questions = await dbAll(
      `SELECT * FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC, created_at ASC`,
      [id]
    );

    // Fetch options & answers for each question
    const populatedQuestions = await Promise.all(
      questions.map(async (q) => {
        const options = await dbAll(
          `SELECT id, option_key, option_text, is_correct, sort_order 
           FROM question_options 
           WHERE question_id = ? 
           ORDER BY sort_order ASC`,
          [q.id]
        );

        const answers = await dbAll(
          `SELECT id, expected_answer, is_case_sensitive, numeric_tolerance 
           FROM question_answers 
           WHERE question_id = ?`,
          [q.id]
        );

        let parsedSettings = {};
        try {
          parsedSettings = JSON.parse(q.settings || '{}');
        } catch (e) {}

        const qCode = q.question_code || formatQuestionCode(quiz.category, q.question_type, quiz.difficulty, (q.sort_order || 0) + 1);

        return {
          ...q,
          question_code: qCode,
          settings: parsedSettings,
          options: options || [],
          answers: answers || []
        };
      })
    );

    let parsedTags = [];
    try {
      parsedTags = JSON.parse(quiz.tags || '[]');
    } catch (e) {}

    res.json({
      success: true,
      data: {
        quiz: {
          ...quiz,
          tags: parsedTags,
          questions: populatedQuestions
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/v1/quizzes/:id
 * Autosave endpoint: updates metadata, settings, and questions atomically
 */
router.put('/:id', authenticateToken, requireRole('CREATOR', 'ADMIN'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const existing = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [id]);
    if (!existing || existing.status === 'ARCHIVED') {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Quiz not found.' }
      });
    }

    if (existing.creator_id !== userId && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_FORBIDDEN', message: 'Not authorized to edit this quiz.' }
      });
    }

    const {
      title,
      description,
      category,
      difficulty,
      tags,
      visibility,
      timeLimitSec,
      passingPercentage,
      shuffleQuestions,
      shuffleOptions,
      negativeMarking,
      negativeMarksRatio,
      showExplanations,
      maxAttempts,
      allowFlagging,
      allow_flagging,
      allowBacktrack,
      allow_backtrack,
      showCorrectAnswers,
      show_correct_answers,
      startAt,
      start_at,
      endAt,
      end_at,
      lateDueDate,
      late_due_date,
      attemptCooldownSec,
      attempt_cooldown_sec,
      scorePolicy,
      score_policy,
      resultVisibility,
      result_visibility,
      questionPoolRules,
      question_pool_rules,
      questions = []
    } = req.body;

    // Update Quiz Header
    const updatedTitle = title !== undefined ? title.trim() : existing.title;
    const updatedDesc = description !== undefined ? description : existing.description;
    const updatedCat = category !== undefined ? category : existing.category;
    const updatedDiff = difficulty !== undefined ? difficulty : existing.difficulty;
    const updatedTags = tags !== undefined ? JSON.stringify(tags) : existing.tags;
    const updatedVis = visibility !== undefined ? visibility : existing.visibility;
    const updatedTimeLimit = timeLimitSec !== undefined ? parseInt(timeLimitSec) : existing.time_limit_sec;
    const updatedPass = passingPercentage !== undefined ? parseInt(passingPercentage) : existing.passing_percentage;
    const updatedShufQ = (shuffleQuestions !== undefined || req.body.shuffle_questions !== undefined)
      ? (shuffleQuestions || req.body.shuffle_questions ? 1 : 0)
      : existing.shuffle_questions;
    const updatedShufO = (shuffleOptions !== undefined || req.body.shuffle_options !== undefined)
      ? (shuffleOptions || req.body.shuffle_options ? 1 : 0)
      : existing.shuffle_options;
    const updatedNeg = (negativeMarking !== undefined || req.body.negative_marking !== undefined)
      ? (negativeMarking || req.body.negative_marking ? 1 : 0)
      : existing.negative_marking;
    const updatedNegRatio = (negativeMarksRatio !== undefined || req.body.negative_marks_ratio !== undefined)
      ? parseFloat(negativeMarksRatio || req.body.negative_marks_ratio)
      : existing.negative_marks_ratio;
    const updatedExp = showExplanations !== undefined ? showExplanations : existing.show_explanations;
    const updatedAttempts = maxAttempts !== undefined ? parseInt(maxAttempts) : existing.max_attempts;
    const updatedFlag = (allowFlagging !== undefined || allow_flagging !== undefined)
      ? (allowFlagging || allow_flagging ? 1 : 0)
      : (existing.allow_flagging !== undefined ? existing.allow_flagging : 1);
    const updatedBacktrack = (allowBacktrack !== undefined || allow_backtrack !== undefined)
      ? (allowBacktrack || allow_backtrack ? 1 : 0)
      : (existing.allow_backtrack !== undefined ? existing.allow_backtrack : 1);
    const updatedShowAnswers = (showCorrectAnswers !== undefined || show_correct_answers !== undefined)
      ? (showCorrectAnswers || show_correct_answers ? 1 : 0)
      : (existing.show_correct_answers !== undefined ? existing.show_correct_answers : 1);
    const updatedStartAt = (startAt !== undefined || start_at !== undefined) ? (startAt ?? start_at ?? null) : existing.start_at;
    const updatedEndAt = (endAt !== undefined || end_at !== undefined) ? (endAt ?? end_at ?? null) : existing.end_at;
    const updatedLateDue = (lateDueDate !== undefined || late_due_date !== undefined) ? (lateDueDate ?? late_due_date ?? null) : existing.late_due_date;
    const updatedCooldown = (attemptCooldownSec !== undefined || attempt_cooldown_sec !== undefined)
      ? Math.max(0, parseInt(attemptCooldownSec ?? attempt_cooldown_sec) || 0)
      : (existing.attempt_cooldown_sec || 0);
    const rawScorePolicy = (scorePolicy ?? score_policy);
    const updatedScorePolicy = rawScorePolicy !== undefined && ['BEST', 'LATEST', 'AVERAGE'].includes(String(rawScorePolicy).toUpperCase())
      ? String(rawScorePolicy).toUpperCase()
      : (existing.score_policy || 'BEST');
    const rawResultVis = (resultVisibility ?? result_visibility);
    const updatedResultVis = rawResultVis !== undefined && ['IMMEDIATE', 'AFTER_DEADLINE', 'MANUAL_PUBLISH'].includes(String(rawResultVis).toUpperCase())
      ? String(rawResultVis).toUpperCase()
      : (existing.result_visibility || 'IMMEDIATE');
    const rawPool = questionPoolRules !== undefined ? questionPoolRules : question_pool_rules;
    const updatedPoolJson = rawPool !== undefined
      ? (rawPool ? (typeof rawPool === 'string' ? rawPool : JSON.stringify(rawPool)) : null)
      : existing.question_pool_rules;

    await dbRun(
      `UPDATE quizzes SET 
        title = ?, description = ?, category = ?, difficulty = ?, tags = ?,
        visibility = ?, time_limit_sec = ?, passing_percentage = ?,
        shuffle_questions = ?, shuffle_options = ?, negative_marking = ?,
        negative_marks_ratio = ?, show_explanations = ?, max_attempts = ?,
        allow_flagging = ?, allow_backtrack = ?, show_correct_answers = ?,
        start_at = ?, end_at = ?, late_due_date = ?, attempt_cooldown_sec = ?,
        score_policy = ?, result_visibility = ?, question_pool_rules = ?,
        updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        updatedTitle, updatedDesc, updatedCat, updatedDiff, updatedTags,
        updatedVis, updatedTimeLimit, updatedPass, updatedShufQ, updatedShufO,
        updatedNeg, updatedNegRatio, updatedExp, updatedAttempts,
        updatedFlag, updatedBacktrack, updatedShowAnswers,
        updatedStartAt, updatedEndAt, updatedLateDue, updatedCooldown,
        updatedScorePolicy, updatedResultVis, updatedPoolJson, id
      ]
    );

    // If questions are explicitly provided in payload, synchronize them atomically
    if (req.body.questions !== undefined && Array.isArray(req.body.questions)) {
      const questions = req.body.questions;
      // Delete existing questions & options (cascade deletes options and answers)
      await dbRun(`DELETE FROM questions WHERE quiz_id = ?`, [id]);

      for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        const qId = q.id || generateUUID();
        const qType = q.question_type || 'MCQ_SINGLE';
        const qMarks = Math.max(0.25, parseFloat(q.marks) || 1.0);
        const qTime = Math.max(5, parseInt(q.time_limit_sec) || 30);
        const qExplanation = q.explanation || '';
        const qSettings = JSON.stringify(q.settings || {});

        const qCode = q.question_code || formatQuestionCode(updatedCat, qType, updatedDiff, i + 1);

        await dbRun(
          `INSERT INTO questions (
            id, quiz_id, question_text, question_type, marks,
            time_limit_sec, explanation, sort_order, settings, question_code,
            allow_shuffle, shuffle_options_override, topic
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            qId, id, q.question_text || 'Untitled Question',
            qType, qMarks, qTime, qExplanation, i, qSettings, qCode,
            q.allow_shuffle !== undefined ? (q.allow_shuffle ? 1 : 0) : 1,
            q.shuffle_options_override !== undefined && q.shuffle_options_override !== null ? (q.shuffle_options_override ? 1 : 0) : null,
            q.topic || null
          ]
        );

        // Options for MCQ / True-False
        if (['MCQ_SINGLE', 'MCQ_MULTI', 'TRUE_FALSE'].includes(qType) && Array.isArray(q.options)) {
          for (let j = 0; j < q.options.length; j++) {
            const opt = q.options[j];
            const optId = opt.id || generateUUID();
            await dbRun(
              `INSERT INTO question_options (
                id, question_id, option_key, option_text, is_correct, sort_order
              ) VALUES (?, ?, ?, ?, ?, ?)`,
              [
                optId, qId, opt.option_key || String.fromCharCode(65 + j),
                opt.option_text || '', opt.is_correct ? 1 : 0, j
              ]
            );
          }
        }

        // Answers for Fill in Blank / Short Answer / Numerical
        if (['FILL_BLANK', 'SHORT_ANSWER', 'NUMERICAL'].includes(qType) && Array.isArray(q.answers)) {
          for (const ans of q.answers) {
            const ansId = ans.id || generateUUID();
            await dbRun(
              `INSERT INTO question_answers (
                id, question_id, expected_answer, is_case_sensitive, numeric_tolerance
              ) VALUES (?, ?, ?, ?, ?)`,
              [
                ansId, qId, String(ans.expected_answer || ''),
                ans.is_case_sensitive ? 1 : 0,
                parseFloat(ans.numeric_tolerance) || 0.0
              ]
            );
          }
        }

        // Auto-sync question to question bank if requested
        if ((q.saveToBank === true || req.body.autoSaveQuestionsToBank === true) && q.question_text && q.question_text.trim()) {
          const bankQText = q.question_text.trim();
          const bankCat = (updatedCat || existing.category || 'General').trim();
          const bankDiff = updatedDiff || existing.difficulty || 'MEDIUM';
          const payloadOptions = ['MCQ_SINGLE', 'MCQ_MULTI', 'TRUE_FALSE'].includes(qType)
            ? (Array.isArray(q.options) ? q.options : [])
            : (Array.isArray(q.answers) ? q.answers : []);

          const existingBankQ = await dbGet(
            `SELECT id FROM question_bank WHERE creator_id = ? AND question_text = ? AND category = ?`,
            [userId, bankQText, bankCat]
          );

          if (!existingBankQ) {
            const bankId = generateUUID();
            await dbRun(
              `INSERT INTO question_bank (
                id, creator_id, title, question_text, question_type, category,
                difficulty, tags, marks, explanation, options_data, settings, question_code
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                bankId,
                userId,
                (qCode ? `[${qCode}] ` : '') + (q.title || bankQText.slice(0, 45) + (bankQText.length > 45 ? '...' : '')),
                bankQText,
                qType,
                bankCat,
                bankDiff,
                JSON.stringify([]),
                qMarks,
                qExplanation,
                JSON.stringify(payloadOptions),
                qSettings,
                qCode
              ]
            );
          } else {
            await dbRun(
              `UPDATE question_bank SET
                question_type = ?, marks = ?, explanation = ?, options_data = ?, settings = ?, question_code = ?, updated_at = CURRENT_TIMESTAMP
               WHERE id = ?`,
              [
                qType,
                qMarks,
                qExplanation,
                JSON.stringify(payloadOptions),
                qSettings,
                qCode,
                existingBankQ.id
              ]
            );
          }
        }
      }
    }

    const updated = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [id]);

    res.json({
      success: true,
      data: {
        quiz: updated,
        savedAt: new Date().toISOString()
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/quizzes/:id/publish
 * Validate and publish quiz; creates version snapshot
 */
router.post('/:id/publish', authenticateToken, requireRole('CREATOR', 'ADMIN'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const quiz = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [id]);
    if (!quiz || quiz.status === 'ARCHIVED') {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Quiz not found.' }
      });
    }

    if (quiz.creator_id !== userId && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_FORBIDDEN', message: 'Not authorized to publish this quiz.' }
      });
    }

    // Poka-Yoke Quality Checks:
    const questions = await dbAll(
      `SELECT * FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC`,
      [id]
    );

    if (questions.length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'ERR_EMPTY_QUIZ',
          message: 'Cannot publish a quiz with 0 questions. Please add at least one question.'
        }
      });
    }

    // Verify each question has at least one valid correct answer
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.question_text || !q.question_text.trim()) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'ERR_INVALID_QUESTION_TEXT',
            message: `Question #${i + 1} has empty question text.`
          }
        });
      }

      if (['MCQ_SINGLE', 'MCQ_MULTI', 'TRUE_FALSE'].includes(q.question_type)) {
        const options = await dbAll(
          `SELECT * FROM question_options WHERE question_id = ?`,
          [q.id]
        );
        if (options.length < 2) {
          return res.status(400).json({
            success: false,
            error: {
              code: 'ERR_INSUFFICIENT_OPTIONS',
              message: `Question #${i + 1} (${q.question_type}) must contain at least 2 answer options.`
            }
          });
        }
        const correctCount = options.filter(o => o.is_correct === 1).length;
        if (correctCount === 0) {
          return res.status(400).json({
            success: false,
            error: {
              code: 'ERR_NO_CORRECT_OPTION',
              message: `Question #${i + 1} does not have any marked correct answer.`
            }
          });
        }
        if (q.question_type === 'MCQ_SINGLE' && correctCount > 1) {
          return res.status(400).json({
            success: false,
            error: {
              code: 'ERR_MULTIPLE_CORRECT_SINGLE',
              message: `Single-choice Question #${i + 1} must have exactly one correct answer.`
            }
          });
        }
      } else if (q.question_type !== 'SHORT_ANSWER') {
        const answers = await dbAll(
          `SELECT * FROM question_answers WHERE question_id = ?`,
          [q.id]
        );
        if (answers.length === 0 || !answers.some(a => a.expected_answer.trim().length > 0)) {
          return res.status(400).json({
            success: false,
            error: {
              code: 'ERR_MISSING_ANSWER',
              message: `Question #${i + 1} (${q.question_type}) requires at least one accepted answer.`
            }
          });
        }
      }
    }

    // Versioning snapshot:
    const newVersion = (quiz.version || 1) + 1;
    const fullQuizData = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [id]);
    const fullQuestions = await dbAll(`SELECT * FROM questions WHERE quiz_id = ?`, [id]);
    const populated = await Promise.all(
      fullQuestions.map(async (q) => {
        const opts = await dbAll(`SELECT * FROM question_options WHERE question_id = ?`, [q.id]);
        const ans = await dbAll(`SELECT * FROM question_answers WHERE question_id = ?`, [q.id]);
        return { ...q, options: opts, answers: ans };
      })
    );

    const snapshot = JSON.stringify({
      quiz: fullQuizData,
      questions: populated,
      snapshotTimestamp: new Date().toISOString()
    });

    const versionId = generateUUID();
    await dbRun(
      `INSERT INTO quiz_versions (
        id, quiz_id, version, title, snapshot_data, published_by
      ) VALUES (?, ?, ?, ?, ?, ?)`,
      [versionId, id, newVersion, quiz.title, snapshot, userId]
    );

    await dbRun(
      `UPDATE quizzes SET 
        status = 'PUBLISHED', 
        version = ?, 
        published_version = ?, 
        updated_at = CURRENT_TIMESTAMP 
       WHERE id = ?`,
      [newVersion, newVersion, id]
    );

    res.json({
      success: true,
      data: {
        message: 'Quiz successfully published!',
        version: newVersion,
        status: 'PUBLISHED'
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/quizzes/:id/unpublish
 * Revert quiz to DRAFT status
 */
router.post('/:id/unpublish', authenticateToken, requireRole('CREATOR', 'ADMIN'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const quiz = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [id]);
    if (!quiz) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Quiz not found.' }
      });
    }

    if (quiz.creator_id !== userId && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_FORBIDDEN', message: 'Not authorized.' }
      });
    }

    await dbRun(
      `UPDATE quizzes SET status = 'DRAFT', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [id]
    );

    res.json({
      success: true,
      data: {
        message: 'Quiz reverted to DRAFT status.',
        status: 'DRAFT'
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/quizzes/:id/publish-results
 * Manually publish results when result_visibility = 'MANUAL_PUBLISH'
 */
router.post('/:id/publish-results', authenticateToken, requireRole('CREATOR', 'TEACHER', 'ORG_ADMIN', 'SUPER_ADMIN'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const quiz = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [id]);
    if (!quiz) {
      return res.status(404).json({ success: false, error: { code: 'ERR_NOT_FOUND', message: 'Quiz not found.' } });
    }
    const role = (req.user.role || '').toUpperCase();
    if (quiz.creator_id !== req.user.id && !['SUPER_ADMIN', 'ADMIN', 'ORG_ADMIN'].includes(role)) {
      return res.status(403).json({ success: false, error: { code: 'ERR_FORBIDDEN', message: 'Not authorized to publish results for this quiz.' } });
    }

    const nowIso = new Date().toISOString();
    await dbRun(
      `UPDATE quizzes SET results_published_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [nowIso, id]
    );
    await dbRun(
      `INSERT INTO audit_logs (user_id, action, details) VALUES (?, 'RESULTS_PUBLISHED', ?)`,
      [req.user.id, `Published results for quiz "${quiz.title}" (${id})`]
    );

    return res.json({
      success: true,
      data: { resultsPublishedAt: nowIso, message: 'Quiz results are now published to students.' }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/quizzes/:id/duplicate
 * Deep copy quiz, questions, options, and answers
 */
router.post('/:id/duplicate', authenticateToken, requireRole('CREATOR', 'ADMIN'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const original = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [id]);
    if (!original || original.status === 'ARCHIVED') {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Original quiz not found.' }
      });
    }

    const newQuizId = generateUUID();
    const newTitle = `Copy of ${original.title}`;

    await dbRun(
      `INSERT INTO quizzes (
        id, creator_id, title, description, category, difficulty, tags,
        status, visibility, time_limit_sec, passing_percentage,
        shuffle_questions, shuffle_options, negative_marking,
        negative_marks_ratio, show_explanations, max_attempts
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newQuizId, userId, newTitle, original.description, original.category,
        original.difficulty, original.tags, original.visibility,
        original.time_limit_sec, original.passing_percentage,
        original.shuffle_questions, original.shuffle_options,
        original.negative_marking, original.negative_marks_ratio,
        original.show_explanations, original.max_attempts
      ]
    );

    // Deep copy questions
    const questions = await dbAll(`SELECT * FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC`, [id]);
    for (const q of questions) {
      const newQId = generateUUID();
      await dbRun(
        `INSERT INTO questions (
          id, quiz_id, question_text, question_type, marks,
          time_limit_sec, explanation, sort_order, settings
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [newQId, newQuizId, q.question_text, q.question_type, q.marks, q.time_limit_sec, q.explanation, q.sort_order, q.settings]
      );

      // Copy options
      const options = await dbAll(`SELECT * FROM question_options WHERE question_id = ?`, [q.id]);
      for (const opt of options) {
        await dbRun(
          `INSERT INTO question_options (
            id, question_id, option_key, option_text, is_correct, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?)`,
          [generateUUID(), newQId, opt.option_key, opt.option_text, opt.is_correct, opt.sort_order]
        );
      }

      // Copy answers
      const answers = await dbAll(`SELECT * FROM question_answers WHERE question_id = ?`, [q.id]);
      for (const ans of answers) {
        await dbRun(
          `INSERT INTO question_answers (
            id, question_id, expected_answer, is_case_sensitive, numeric_tolerance
          ) VALUES (?, ?, ?, ?, ?)`,
          [generateUUID(), newQId, ans.expected_answer, ans.is_case_sensitive, ans.numeric_tolerance]
        );
      }
    }

    const duplicated = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [newQuizId]);

    res.status(201).json({
      success: true,
      data: {
        message: 'Quiz duplicated successfully.',
        quiz: duplicated
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/v1/quizzes/:id
 * Delete quiz (or soft delete)
 */
router.delete('/:id', authenticateToken, requireRole('CREATOR', 'ADMIN'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const quiz = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [id]);
    if (!quiz) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Quiz not found.' }
      });
    }

    if (quiz.creator_id !== userId && req.user.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_FORBIDDEN', message: 'Not authorized to delete this quiz.' }
      });
    }

    await dbRun(`DELETE FROM quizzes WHERE id = ?`, [id]);

    res.json({
      success: true,
      data: { message: 'Quiz deleted successfully.' }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/quizzes/:id/preview
 * Preview mode: returns full questions for learner simulation without recording attempts
 */
router.get('/:id/preview', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const quiz = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [id]);
    if (!quiz || quiz.status === 'ARCHIVED') {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Quiz not found.' }
      });
    }

    const questions = await dbAll(
      `SELECT id, question_text, question_type, marks, time_limit_sec, explanation, sort_order, settings 
       FROM questions 
       WHERE quiz_id = ? 
       ORDER BY sort_order ASC`,
      [id]
    );

    const previewQuestions = await Promise.all(
      questions.map(async (q) => {
        const options = await dbAll(
          `SELECT id, option_key, option_text, is_correct, sort_order 
           FROM question_options 
           WHERE question_id = ? 
           ORDER BY sort_order ASC`,
          [q.id]
        );

        const answers = await dbAll(
          `SELECT id, expected_answer, is_case_sensitive, numeric_tolerance 
           FROM question_answers 
           WHERE question_id = ?`,
          [q.id]
        );

        let parsedSettings = {};
        try {
          parsedSettings = JSON.parse(q.settings || '{}');
        } catch (e) {}

        const qCode = q.question_code || formatQuestionCode(quiz.category, q.question_type, quiz.difficulty, (q.sort_order || 0) + 1);

        return {
          ...q,
          question_code: qCode,
          settings: parsedSettings,
          options: options || [],
          answers: answers || []
        };
      })
    );

    res.json({
      success: true,
      data: {
        quiz: {
          id: quiz.id,
          title: quiz.title,
          description: quiz.description,
          category: quiz.category,
          difficulty: quiz.difficulty,
          timeLimitSec: quiz.time_limit_sec,
          passingPercentage: quiz.passing_percentage,
          shuffleQuestions: quiz.shuffle_questions,
          shuffleOptions: quiz.shuffle_options,
          negativeMarking: quiz.negative_marking,
          negativeMarksRatio: quiz.negative_marks_ratio,
          showExplanations: quiz.show_explanations,
          version: quiz.version,
          totalQuestions: previewQuestions.length,
          totalMarks: previewQuestions.reduce((acc, q) => acc + (q.marks || 1), 0),
          questions: previewQuestions
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/quizzes/:id/import-from-quiz
 * Import whole quiz questions or selected questions into this quiz
 */
router.post('/:id/import-from-quiz', authenticateToken, requireRole('CREATOR', 'ADMIN'), async (req, res, next) => {
  try {
    const { id: targetQuizId } = req.params;
    const { sourceQuizId, questionIds } = req.body;
    const userId = req.user.id;

    // Validate target quiz ownership
    const target = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [targetQuizId]);
    if (!target || (target.creator_id !== userId && req.user.role !== 'ADMIN')) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_FORBIDDEN', message: 'Target quiz not accessible.' }
      });
    }

    // Validate source quiz
    const source = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [sourceQuizId]);
    if (!source) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Source quiz not found.' }
      });
    }

    // Query questions to copy
    let questionsToCopy = [];
    if (Array.isArray(questionIds) && questionIds.length > 0) {
      const placeholders = questionIds.map(() => '?').join(',');
      questionsToCopy = await dbAll(
        `SELECT * FROM questions WHERE quiz_id = ? AND id IN (${placeholders}) ORDER BY sort_order ASC`,
        [sourceQuizId, ...questionIds]
      );
    } else {
      // Whole quiz import!
      questionsToCopy = await dbAll(
        `SELECT * FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC`,
        [sourceQuizId]
      );
    }

    const sortRow = await dbGet(
      `SELECT COALESCE(MAX(sort_order), -1) as max_sort FROM questions WHERE quiz_id = ?`,
      [targetQuizId]
    );
    let nextSort = (sortRow?.max_sort || 0) + 1;

    for (const q of questionsToCopy) {
      const newQId = generateUUID();
      await dbRun(
        `INSERT INTO questions (
          id, quiz_id, question_text, question_type, marks,
          time_limit_sec, explanation, sort_order, settings
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [newQId, targetQuizId, q.question_text, q.question_type, q.marks, q.time_limit_sec, q.explanation, nextSort++, q.settings]
      );

      // Copy options
      const options = await dbAll(`SELECT * FROM question_options WHERE question_id = ?`, [q.id]);
      for (const opt of options) {
        await dbRun(
          `INSERT INTO question_options (
            id, question_id, option_key, option_text, is_correct, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?)`,
          [generateUUID(), newQId, opt.option_key, opt.option_text, opt.is_correct, opt.sort_order]
        );
      }

      // Copy answers
      const answers = await dbAll(`SELECT * FROM question_answers WHERE question_id = ?`, [q.id]);
      for (const ans of answers) {
        await dbRun(
          `INSERT INTO question_answers (
            id, question_id, expected_answer, is_case_sensitive, numeric_tolerance
          ) VALUES (?, ?, ?, ?, ?)`,
          [generateUUID(), newQId, ans.expected_answer, ans.is_case_sensitive, ans.numeric_tolerance]
        );
      }
    }

    res.status(201).json({
      success: true,
      data: {
        message: `Successfully imported ${questionsToCopy.length} question(s) from "${source.title}".`,
        importedCount: questionsToCopy.length
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// GET /api/v1/quizzes/:id/export-csv (Google Forms style CSV Export)
// -------------------------------------------------------------
router.get('/:id/export-csv', authenticateToken, async (req, res, next) => {
  try {
    const quizId = req.params.id;
    const quiz = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [quizId]);
    if (!quiz) {
      return res.status(404).json({ success: false, error: { message: 'Quiz not found' } });
    }

    const attempts = await dbAll(`
      SELECT qa.id, qa.score, qa.max_score AS total_marks, qa.score_percentage, qa.is_passed, 
             qa.status, qa.started_at, qa.submitted_at AS finished_at, qa.time_taken_sec,
             u.name AS student_name, u.email AS student_email
      FROM quiz_attempts qa
      JOIN users u ON qa.user_id = u.id
      WHERE qa.quiz_id = ? AND qa.status = 'COMPLETED'
      ORDER BY qa.submitted_at DESC
    `, [quizId]);

    // Build CSV
    const headers = ['Attempt ID', 'Student Name', 'Student Email', 'Score', 'Total Marks', 'Score %', 'Result', 'Status', 'Started At', 'Finished At', 'Time Taken (sec)'];
    const rows = attempts.map(a => [
      `"${a.id}"`,
      `"${(a.student_name || '').replace(/"/g, '""')}"`,
      `"${(a.student_email || '').replace(/"/g, '""')}"`,
      a.score ?? 0,
      a.total_marks ?? 0,
      `${a.score_percentage ?? 0}%`,
      a.is_passed ? 'PASSED' : 'FAILED',
      a.status,
      `"${a.started_at || ''}"`,
      `"${a.finished_at || ''}"`,
      a.time_taken_sec ?? 0
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const safeTitle = (quiz.title || 'Quiz').replace(/[^a-zA-Z0-9_-]/g, '_');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}_Responses.csv"`);
    res.status(200).send(csvContent);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
