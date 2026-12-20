const express = require('express');
const { dbGet, dbAll } = require('../database');
const { authenticateToken, requireRole, normalizeRole } = require('../middleware/auth');
const { formatCorrectAnswer } = require('../services/scoringEngine');

const router = express.Router();

/**
 * Helper: Resolve organization ID for ORG_ADMIN (throws 403 if unbound).
 * Returns null for SUPER_ADMIN (platform-wide scope).
 */
async function resolveAdminOrgId(req) {
  const role = normalizeRole(req.user.role);
  if (role === 'SUPER_ADMIN') return null;
  if (role === 'ORG_ADMIN') {
    const user = req.user.organization_id
      ? { organization_id: req.user.organization_id }
      : await dbGet(`SELECT organization_id FROM users WHERE id = ?`, [req.user.id]);
    if (!user?.organization_id) {
      const err = new Error('Organization Admin account is not bound to an organization.');
      err.status = 403;
      throw err;
    }
    return user.organization_id;
  }
  return null;
}

/**
 * Helper: Fetch quizzes accessible to TEACHER, ORG_ADMIN (org-scoped), or SUPER_ADMIN (all).
 */
async function getScopedQuizzesForActor(req, columns = 'q.id, q.title') {
  const role = normalizeRole(req.user.role);
  if (role === 'SUPER_ADMIN') {
    return dbAll(`SELECT ${columns} FROM quizzes q WHERE q.status != 'ARCHIVED' ORDER BY q.title ASC`);
  }
  if (role === 'ORG_ADMIN' || role === 'EVALUATOR') {
    const user = req.user.organizationId
      ? { organization_id: req.user.organizationId }
      : await dbGet(`SELECT organization_id FROM users WHERE id = ?`, [req.user.id]);
    if (!user?.organization_id) {
      const err = new Error('Account is not bound to an organization.');
      err.status = 403;
      throw err;
    }
    return dbAll(
      `SELECT ${columns} FROM quizzes q JOIN users u ON q.creator_id = u.id WHERE u.organization_id = ? AND q.status != 'ARCHIVED' ORDER BY q.title ASC`,
      [user.organization_id]
    );
  }
  return dbAll(
    `SELECT DISTINCT ${columns}
     FROM quizzes q
     LEFT JOIN assignments a ON q.id = a.quiz_id AND a.teacher_id = ?
     WHERE (q.creator_id = ? OR a.id IS NOT NULL) AND q.status != 'ARCHIVED'
     ORDER BY q.title ASC`,
    [req.user.id, req.user.id]
  );
}

// -------------------------------------------------------------
// 1. GET /api/v1/analytics/student - Student learning analytics
// -------------------------------------------------------------
router.get('/student', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const wsScope = (req.user.workspaceType || 'INSTITUTIONAL').toUpperCase() === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'INSTITUTIONAL';

    // Overall attempt statistics (strictly workspace-scoped)
    const attemptsSummary = await dbGet(
      `SELECT 
        COUNT(*) as total_attempts,
        SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) as completed_attempts,
        SUM(CASE WHEN is_passed = 1 THEN 1 ELSE 0 END) as passed_attempts,
        AVG(CASE WHEN status = 'COMPLETED' THEN score_percentage ELSE NULL END) as avg_score,
        SUM(time_taken_sec) as total_time_sec,
        SUM(correct_answers) as total_correct,
        SUM(incorrect_answers) as total_incorrect
       FROM quiz_attempts 
       WHERE user_id = ? AND COALESCE(workspace_scope, 'INSTITUTIONAL') = ?`,
      [userId, wsScope]
    );

    // Mistakes stats
    const mistakesSummary = await dbGet(
      `SELECT 
        COUNT(*) as total_mistakes,
        SUM(CASE WHEN is_resolved = 0 THEN 1 ELSE 0 END) as unresolved_mistakes,
        SUM(CASE WHEN is_resolved = 1 THEN 1 ELSE 0 END) as resolved_mistakes
       FROM mistake_notebook 
       WHERE user_id = ? AND COALESCE(workspace_scope, 'INSTITUTIONAL') = ?`,
      [userId, wsScope]
    );

    // Recent attempts (last 5)
    const recentAttempts = await dbAll(
      `SELECT 
        a.id, a.quiz_id, a.score, a.max_score, a.score_percentage, 
        a.is_passed, a.time_taken_sec, a.submitted_at,
        q.title as quiz_title, q.category as subject
       FROM quiz_attempts a
       JOIN quizzes q ON a.quiz_id = q.id
       WHERE a.user_id = ? AND a.status = 'COMPLETED' AND COALESCE(a.workspace_scope, 'INSTITUTIONAL') = ?
       ORDER BY a.submitted_at DESC
       LIMIT 5`,
      [userId, wsScope]
    );

    // Highest score & pending descriptive evaluation count (run in parallel)
    const [bestScoreRow, pendingEvalRow, subjectPerf, topicPerf, scoreTrend] = await Promise.all([
      dbGet(
        `SELECT MAX(score_percentage) as highest_score FROM quiz_attempts WHERE user_id = ? AND status = 'COMPLETED'`,
        [userId]
      ),
      dbGet(
        `SELECT COUNT(DISTINCT qa.id) as pending_count
         FROM quiz_attempts qa
         JOIN attempt_answers aa ON aa.attempt_id = qa.id
         WHERE qa.user_id = ? AND qa.status = 'COMPLETED' AND aa.evaluation_status = 'PENDING_REVIEW'`,
        [userId]
      ),
      dbAll(
        `SELECT q.category as subject,
                COUNT(a.id) as attempts,
                ROUND(CAST(AVG(a.score_percentage) AS NUMERIC), 1) as avg_percentage,
                MAX(a.score_percentage) as best_percentage
         FROM quiz_attempts a
         JOIN quizzes q ON a.quiz_id = q.id
         WHERE a.user_id = ? AND a.status = 'COMPLETED' AND q.category IS NOT NULL
         GROUP BY q.category
         ORDER BY avg_percentage DESC`,
        [userId]
      ),
      dbAll(
        `SELECT COALESCE(NULLIF(TRIM(qu.topic), ''), q.category) as topic,
                COUNT(aa.id) as answered_count,
                SUM(CASE WHEN aa.is_correct = 1 THEN 1 ELSE 0 END) as correct_count
         FROM attempt_answers aa
         JOIN quiz_attempts a ON aa.attempt_id = a.id
         JOIN questions qu ON aa.question_id = qu.id
         JOIN quizzes q ON a.quiz_id = q.id
         WHERE a.user_id = ? AND a.status = 'COMPLETED' AND aa.evaluation_status != 'PENDING_REVIEW'
         GROUP BY COALESCE(NULLIF(TRIM(qu.topic), ''), q.category)
         ORDER BY answered_count DESC
         LIMIT 12`,
        [userId]
      ),
      dbAll(
        `SELECT a.id, a.score_percentage, a.submitted_at, q.title as quiz_title, q.category as subject
         FROM quiz_attempts a
         JOIN quizzes q ON a.quiz_id = q.id
         WHERE a.user_id = ? AND a.status = 'COMPLETED'
         ORDER BY a.submitted_at ASC
         LIMIT 12`,
        [userId]
      )
    ]);

    const totalCompleted = attemptsSummary?.completed_attempts || 0;
    const passedCount = attemptsSummary?.passed_attempts || 0;
    const passRate = totalCompleted > 0 ? Math.round((passedCount / totalCompleted) * 100) : 0;
    const avgScore = attemptsSummary?.avg_score ? Math.round(attemptsSummary.avg_score * 10) / 10 : 0;
    const highestScore = bestScoreRow?.highest_score ? Math.round(bestScoreRow.highest_score * 10) / 10 : 0;

    res.json({
      success: true,
      data: {
        totalAttempts: attemptsSummary?.total_attempts || 0,
        completedAttempts: totalCompleted,
        passedAttempts: passedCount,
        passRate,
        averageScore: avgScore,
        highestScore,
        pendingEvaluationCount: pendingEvalRow?.pending_count || 0,
        totalTimeTakenSec: attemptsSummary?.total_time_sec || 0,
        totalCorrectAnswers: attemptsSummary?.total_correct || 0,
        totalIncorrectAnswers: attemptsSummary?.total_incorrect || 0,
        mistakes: {
          total: mistakesSummary?.total_mistakes || 0,
          unresolved: mistakesSummary?.unresolved_mistakes || 0,
          resolved: mistakesSummary?.resolved_mistakes || 0
        },
        recentAttempts,
        subjectPerformance: subjectPerf,
        topicPerformance: topicPerf.map(t => ({
          ...t,
          accuracy: t.answered_count > 0 ? Math.round((t.correct_count / t.answered_count) * 100) : 0
        })),
        scoreTrend
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 2. GET /api/v1/analytics/teacher - Teacher assessment analytics
// -------------------------------------------------------------
router.get('/teacher', authenticateToken, requireRole('TEACHER', 'CREATOR', 'EVALUATOR', 'SUPER_ADMIN'), async (req, res, next) => {
  try {
    const userId = req.user.id;

    // Quizzes authored
    const quizCountRow = await dbGet(
      `SELECT 
        COUNT(*) as total_quizzes,
        SUM(CASE WHEN status = 'PUBLISHED' THEN 1 ELSE 0 END) as published_quizzes
       FROM quizzes 
       WHERE creator_id = ?`,
      [userId]
    );

    // Total attempts across authored quizzes
    const attemptsRow = await dbGet(
      `SELECT 
        COUNT(a.id) as total_attempts,
        SUM(CASE WHEN a.is_passed = 1 THEN 1 ELSE 0 END) as passed_attempts,
        AVG(a.score_percentage) as avg_score,
        COUNT(DISTINCT a.user_id) as unique_students
       FROM quiz_attempts a
       JOIN quizzes q ON a.quiz_id = q.id
       WHERE q.creator_id = ? AND a.status = 'COMPLETED'`,
      [userId]
    );

    // Performance by quiz
    const quizPerformance = await dbAll(
      `SELECT 
        q.id, q.title, q.category, q.passing_percentage as pass_percentage,
        COUNT(a.id) as attempts_count,
        AVG(a.score_percentage) as avg_score,
        SUM(CASE WHEN a.is_passed = 1 THEN 1 ELSE 0 END) as pass_count
       FROM quizzes q
       LEFT JOIN quiz_attempts a ON q.id = a.quiz_id AND a.status = 'COMPLETED'
       WHERE q.creator_id = ?
       GROUP BY q.id, q.title, q.category, q.passing_percentage
       ORDER BY attempts_count DESC
       LIMIT 10`,
      [userId]
    );

    // Most failed questions in teacher's quizzes
    const hardestQuestions = await dbAll(
      `SELECT 
        m.question_id, m.question_text, m.quiz_title,
        COUNT(m.id) as failure_count
       FROM mistake_notebook m
       JOIN quizzes q ON m.quiz_id = q.id
       WHERE q.creator_id = ?
       GROUP BY m.question_id, m.question_text, m.quiz_title
       ORDER BY failure_count DESC
       LIMIT 5`,
      [userId]
    );

    const totalAttempts = attemptsRow?.total_attempts || 0;
    const passedAttempts = attemptsRow?.passed_attempts || 0;
    const passRate = totalAttempts > 0 ? Math.round((passedAttempts / totalAttempts) * 100) : 0;
    const avgScore = attemptsRow?.avg_score ? Math.round(attemptsRow.avg_score * 10) / 10 : 0;

    res.json({
      success: true,
      data: {
        totalQuizzes: quizCountRow?.total_quizzes || 0,
        publishedQuizzes: quizCountRow?.published_quizzes || 0,
        totalAttempts,
        uniqueStudents: attemptsRow?.unique_students || 0,
        passRate,
        averageScore: avgScore,
        quizPerformance,
        hardestQuestions
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 2b. GET /api/v1/analytics/teacher/all-tests - Unified Live, Self-Paced & Assignment Assessment Data
// -------------------------------------------------------------
router.get('/teacher/all-tests', authenticateToken, requireRole('TEACHER', 'CREATOR', 'EVALUATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const role = normalizeRole(req.user.role);
    const isSuperAdmin = role === 'SUPER_ADMIN';
    const isOrgAdmin = role === 'ORG_ADMIN';
    const orgId = isOrgAdmin ? await resolveAdminOrgId(req) : null;

    // 1. Live Battles hosted by teacher (or org / platform)
    const liveWhere = isSuperAdmin
      ? ''
      : isOrgAdmin
        ? 'JOIN users hu ON qs.host_id = hu.id WHERE hu.organization_id = ?'
        : 'WHERE qs.host_id = ?';
    const liveParams = isSuperAdmin ? [] : [isOrgAdmin ? orgId : userId];

    const liveSessionsRaw = await dbAll(`
      SELECT 
        qs.id, qs.quiz_id, qs.join_code, qs.status, qs.total_questions, qs.created_at, qs.ended_at,
        q.title AS quiz_title, q.category AS quiz_category,
        COUNT(sp.id) AS participant_count,
        AVG(sp.score) AS average_score,
        SUM(CASE WHEN sp.is_flagged = 1 THEN 1 ELSE 0 END) AS flagged_count
      FROM quiz_sessions qs
      JOIN quizzes q ON qs.quiz_id = q.id
      LEFT JOIN session_participants sp ON qs.id = sp.session_id
      ${liveWhere}
      GROUP BY qs.id, q.title, q.category
      ORDER BY qs.created_at DESC
      LIMIT 50
    `, liveParams);

    // Attach participants drilldown for each live session
    const liveBattles = await Promise.all(liveSessionsRaw.map(async (sess) => {
      const participants = (await dbAll(`
        SELECT sp.id, sp.user_id, sp.display_name, sp.score, sp.correct_count, sp.rank,
               sp.warning_count, sp.is_flagged, sp.flag_reason, u.email,
               CASE WHEN sp.user_id LIKE 'guest-%' THEN 1 ELSE 0 END AS is_guest
        FROM session_participants sp
        LEFT JOIN users u ON sp.user_id = u.id
        WHERE sp.session_id = ?
        ORDER BY sp.score DESC, sp.correct_count DESC
      `, [sess.id])).map(p => ({ ...p, isGuest: Boolean(p.is_guest || String(p.user_id || '').startsWith('guest-')) }));

      const winner = participants.length > 0 ? participants[0].display_name : null;
      return {
        ...sess,
        winnerName: winner,
        participants
      };
    }));

    // 2. Self-Paced Attempts on teacher's (or org's) quizzes
    const attemptWhere = isSuperAdmin
      ? "WHERE qa.status = 'COMPLETED'"
      : isOrgAdmin
        ? "JOIN users cu ON q.creator_id = cu.id WHERE cu.organization_id = ? AND qa.status = 'COMPLETED'"
        : "WHERE q.creator_id = ? AND qa.status = 'COMPLETED'";
    const attemptParams = isSuperAdmin ? [] : [isOrgAdmin ? orgId : userId];

    const selfPacedAttempts = await dbAll(`
      SELECT 
        qa.id, qa.quiz_id, qa.quiz_version, qa.status, qa.score, qa.max_score,
        qa.score_percentage, qa.is_passed, qa.total_questions, qa.correct_answers,
        qa.warning_count, qa.is_flagged, qa.flag_reason, qa.started_at, qa.submitted_at,
        qa.time_taken_sec,
        q.title AS quiz_title, q.category AS quiz_category,
        u.name AS student_name, u.email AS student_email,
        se.roll_number, s.name AS section_name
      FROM quiz_attempts qa
      JOIN quizzes q ON qa.quiz_id = q.id
      JOIN users u ON qa.user_id = u.id
      LEFT JOIN student_enrollments se ON qa.user_id = se.user_id AND se.status = 'ACTIVE'
      LEFT JOIN sections s ON se.section_id = s.id
      ${attemptWhere}
      ORDER BY qa.submitted_at DESC
      LIMIT 100
    `, attemptParams);

    // 3. Scheduled Assignments authored by teacher (or org)
    const assignWhere = isSuperAdmin
      ? ''
      : isOrgAdmin
        ? 'WHERE a.organization_id = ?'
        : 'WHERE a.teacher_id = ?';
    const assignParams = isSuperAdmin ? [] : [isOrgAdmin ? orgId : userId];

    const assignmentsRaw = await dbAll(`
      SELECT 
        a.id, a.quiz_id, a.title, a.instructions, a.scope_type, a.due_date, a.time_limit_sec,
        a.max_attempts, a.created_at, a.status,
        q.title AS quiz_title, q.category AS quiz_category,
        COUNT(ar.id) AS total_recipients,
        SUM(CASE WHEN ar.status = 'SUBMITTED' OR ar.status = 'LATE' THEN 1 ELSE 0 END) AS submitted_count,
        SUM(CASE WHEN ar.status = 'STARTED' THEN 1 ELSE 0 END) AS in_progress_count,
        SUM(CASE WHEN ar.status = 'ASSIGNED' THEN 1 ELSE 0 END) AS pending_count,
        AVG(CASE WHEN ar.score IS NOT NULL THEN ar.score ELSE NULL END) AS average_score
      FROM assignments a
      JOIN quizzes q ON a.quiz_id = q.id
      LEFT JOIN assignment_recipients ar ON a.id = ar.assignment_id
      ${assignWhere}
      GROUP BY a.id, q.title, q.category
      ORDER BY a.created_at DESC
      LIMIT 50
    `, assignParams);

    // Attach student recipient breakdown for each assignment
    const scheduledAssignments = await Promise.all(assignmentsRaw.map(async (assign) => {
      const recipients = await dbAll(`
        SELECT 
          ar.id, ar.student_id, ar.status, ar.score, ar.is_passed, ar.submitted_at, ar.source,
          u.name AS student_name, u.email AS student_email,
          se.roll_number, s.name AS section_name,
          qa.warning_count, qa.is_flagged, qa.flag_reason
        FROM assignment_recipients ar
        JOIN users u ON ar.student_id = u.id
        LEFT JOIN student_enrollments se ON ar.student_id = se.user_id AND se.status = 'ACTIVE'
        LEFT JOIN sections s ON ar.section_id = s.id
        LEFT JOIN quiz_attempts qa ON ar.attempt_id = qa.id
        WHERE ar.assignment_id = ?
        ORDER BY s.name ASC, se.roll_number ASC, u.name ASC
      `, [assign.id]);

      return {
        ...assign,
        recipients
      };
    }));

    res.json({
      success: true,
      data: {
        liveBattles,
        selfPacedAttempts,
        scheduledAssignments,
        assignments: scheduledAssignments,
        summary: {
          totalLiveBattles: liveBattles.length,
          totalSelfPacedAttempts: selfPacedAttempts.length,
          totalAssignments: scheduledAssignments.length
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 3. GET /api/v1/analytics/admin - Super admin platform analytics
// -------------------------------------------------------------
router.get('/admin', authenticateToken, requireRole('SUPER_ADMIN', 'ADMIN'), async (req, res, next) => {
  try {
    const usersCount = await dbGet(
      `SELECT 
        COUNT(*) as total_users,
        SUM(CASE WHEN role IN ('STUDENT', 'LEARNER') THEN 1 ELSE 0 END) as students,
        SUM(CASE WHEN role IN ('TEACHER', 'CREATOR') THEN 1 ELSE 0 END) as teachers,
        SUM(CASE WHEN role IN ('SUPER_ADMIN', 'ADMIN', 'ORG_ADMIN') THEN 1 ELSE 0 END) as admins
       FROM users`
    );

    const quizzesCount = await dbGet(
      `SELECT 
        COUNT(*) as total_quizzes,
        SUM(CASE WHEN status = 'PUBLISHED' THEN 1 ELSE 0 END) as published,
        SUM(CASE WHEN status = 'DRAFT' THEN 1 ELSE 0 END) as drafts
       FROM quizzes`
    );

    const attemptsCount = await dbGet(
      `SELECT 
        COUNT(*) as total_attempts,
        SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) as completed,
        AVG(CASE WHEN status = 'COMPLETED' THEN score_percentage ELSE NULL END) as avg_score
       FROM quiz_attempts`
    );

    res.json({
      success: true,
      data: {
        users: {
          total: usersCount?.total_users || 0,
          students: usersCount?.students || 0,
          teachers: usersCount?.teachers || 0,
          admins: usersCount?.admins || 0
        },
        quizzes: {
          total: quizzesCount?.total_quizzes || 0,
          published: quizzesCount?.published || 0,
          drafts: quizzesCount?.drafts || 0
        },
        attempts: {
          total: attemptsCount?.total_attempts || 0,
          completed: attemptsCount?.completed || 0,
          averageScore: attemptsCount?.avg_score ? Math.round(attemptsCount.avg_score * 10) / 10 : 0
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 4. GET /api/v1/analytics/teacher/insights/overview - Multi-level Teacher Overview
// -------------------------------------------------------------
router.get('/teacher/insights/overview', authenticateToken, requireRole('TEACHER', 'CREATOR', 'EVALUATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const isSuperOrOrgAdmin = ['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(req.user.role);
    const { quizId, sectionId, startDate, endDate, studentId } = req.query;

    // 1. Determine scoped quizzes
    const teacherQuizzes = await getScopedQuizzesForActor(req, 'q.id, q.title, q.category, q.passing_percentage');

    const quizIds = teacherQuizzes.map(q => q.id);
    if (quizIds.length === 0) {
      return res.json({
        success: true,
        data: {
          totalAssessments: 0,
          totalAttempts: 0,
          uniqueStudents: 0,
          averageScore: 0,
          medianScore: 0,
          highestScore: 0,
          lowestScore: 0,
          passRate: 0,
          completionRate: 0,
          averageTimeSec: 0,
          totalQuestionsAnswered: 0,
          overallAccuracy: 0,
          studentsNeedingPractice: [],
          scoreDistribution: { '0-40%': 0, '41-60%': 0, '61-80%': 0, '81-100%': 0 },
          filterOptions: { quizzes: [], sections: [], departments: [] }
        }
      });
    }

    // 2. Build attempt query filters
    const whereClauses = [];
    const params = [];

    if (quizId) {
      whereClauses.push('qa.quiz_id = ?');
      params.push(quizId);
    } else {
      const placeholders = quizIds.map(() => '?').join(',');
      whereClauses.push(`qa.quiz_id IN (${placeholders})`);
      params.push(...quizIds);
    }

    if (studentId) {
      whereClauses.push('qa.user_id = ?');
      params.push(studentId);
    }

    if (startDate) {
      whereClauses.push('qa.started_at >= ?');
      params.push(startDate);
    }

    if (endDate) {
      whereClauses.push('qa.started_at <= ?');
      params.push(endDate);
    }

    // Optional section filter
    let sectionJoin = '';
    if (sectionId) {
      sectionJoin = `JOIN student_enrollments se ON qa.user_id = se.user_id AND se.section_id = ? AND se.status = 'ACTIVE'`;
      params.unshift(sectionId);
    }

    const whereSQL = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    // Fetch attempts
    const attempts = await dbAll(`
      SELECT 
        qa.id, qa.user_id, qa.status, qa.score, qa.max_score, qa.score_percentage, 
        qa.is_passed, qa.total_questions, qa.correct_answers, qa.incorrect_answers,
        qa.time_taken_sec, qa.started_at, qa.submitted_at,
        u.name as student_name, u.email as student_email
      FROM quiz_attempts qa
      JOIN users u ON qa.user_id = u.id
      ${sectionJoin}
      ${whereSQL}
    `, params);

    // Also include Live Session participants (including Guest accounts) when no sectionId filter is active
    let liveAttempts = [];
    if (!sectionId) {
      try {
        const liveTargetIds = quizId ? [quizId] : quizIds;
        const livePlaceholders = liveTargetIds.map(() => '?').join(',');
        const liveWhere = [`qs.quiz_id IN (${livePlaceholders})`];
        const liveParams = [...liveTargetIds];
        if (studentId) {
          liveWhere.push('sp.user_id = ?');
          liveParams.push(studentId);
        }
        if (startDate) {
          liveWhere.push('qs.created_at >= ?');
          liveParams.push(startDate);
        }
        if (endDate) {
          liveWhere.push('qs.created_at <= ?');
          liveParams.push(endDate);
        }
        const liveRows = await dbAll(`
          SELECT 
            sp.id, sp.user_id, sp.display_name, sp.score, sp.correct_count,
            qs.total_questions, qs.created_at
          FROM session_participants sp
          JOIN quiz_sessions qs ON sp.session_id = qs.id
          WHERE ${liveWhere.join(' AND ')}
        `, liveParams);
        liveAttempts = liveRows.map(r => {
          const totalQ = Number(r.total_questions) || 0;
          const correct = Number(r.correct_count) || 0;
          const pct = totalQ > 0 ? Math.min(100, Math.round((correct / totalQ) * 100)) : 0;
          const isGuest = String(r.user_id || '').startsWith('guest-');
          return {
            id: r.id,
            user_id: isGuest ? `guest:${(r.display_name || 'guest').trim().toLowerCase()}` : r.user_id,
            status: 'COMPLETED',
            score: Number(r.score) || 0,
            max_score: totalQ * 100,
            score_percentage: pct,
            is_passed: pct >= 50 ? 1 : 0,
            total_questions: totalQ,
            correct_answers: correct,
            incorrect_answers: Math.max(0, totalQ - correct),
            time_taken_sec: 0,
            started_at: r.created_at,
            submitted_at: r.created_at,
            student_name: isGuest ? `${r.display_name || 'Guest'} (Guest)` : (r.display_name || 'Participant'),
            student_email: isGuest ? 'Guest Mode' : 'Live Session'
          };
        });
      } catch (e) {
        console.warn('[Analytics] Overview live merge warning:', e.message);
      }
    }

    const combinedAttempts = [...attempts, ...liveAttempts];
    const completedAttempts = combinedAttempts.filter(a => a.status === 'COMPLETED');
    const totalAttempts = completedAttempts.length;
    const startedAttempts = combinedAttempts.length;
    const uniqueStudentsSet = new Set(completedAttempts.map(a => a.user_id));

    // Calculate score metrics
    const scores = completedAttempts.map(a => Number(a.score_percentage) || 0).sort((a, b) => a - b);
    const sumScore = scores.reduce((sum, s) => sum + s, 0);
    const avgScore = totalAttempts > 0 ? Math.round((sumScore / totalAttempts) * 10) / 10 : 0;
    
    let medianScore = 0;
    if (totalAttempts > 0) {
      const mid = Math.floor(scores.length / 2);
      medianScore = scores.length % 2 !== 0 ? scores[mid] : Math.round(((scores[mid - 1] + scores[mid]) / 2) * 10) / 10;
    }

    const highestScore = totalAttempts > 0 ? scores[scores.length - 1] : 0;
    const lowestScore = totalAttempts > 0 ? scores[0] : 0;

    const passedCount = completedAttempts.filter(a => a.is_passed === 1).length;
    const passRate = totalAttempts > 0 ? Math.round((passedCount / totalAttempts) * 100) : 0;
    const completionRate = startedAttempts > 0 ? Math.round((totalAttempts / startedAttempts) * 100) : 0;

    const totalTimeSec = completedAttempts.reduce((sum, a) => sum + (Number(a.time_taken_sec) || 0), 0);
    const averageTimeSec = totalAttempts > 0 ? Math.round(totalTimeSec / totalAttempts) : 0;

    const totalCorrect = completedAttempts.reduce((sum, a) => sum + (Number(a.correct_answers) || 0), 0);
    const totalIncorrect = completedAttempts.reduce((sum, a) => sum + (Number(a.incorrect_answers) || 0), 0);
    const totalQuestionsAnswered = totalCorrect + totalIncorrect;
    const overallAccuracy = totalQuestionsAnswered > 0 ? Math.round((totalCorrect / totalQuestionsAnswered) * 100) : 0;

    // Score distribution buckets
    const scoreDistribution = { '0-40%': 0, '41-60%': 0, '61-80%': 0, '81-100%': 0 };
    scores.forEach(s => {
      if (s <= 40) scoreDistribution['0-40%']++;
      else if (s <= 60) scoreDistribution['41-60%']++;
      else if (s <= 80) scoreDistribution['61-80%']++;
      else scoreDistribution['81-100%']++;
    });

    // Students needing additional practice (avg score < 60% or pass rate < 50%)
    const studentMap = {};
    completedAttempts.forEach(a => {
      if (!studentMap[a.user_id]) {
        studentMap[a.user_id] = {
          studentId: a.user_id,
          name: a.student_name,
          email: a.student_email,
          attempts: 0,
          totalScore: 0,
          passed: 0
        };
      }
      studentMap[a.user_id].attempts++;
      studentMap[a.user_id].totalScore += a.score_percentage;
      if (a.is_passed === 1) studentMap[a.user_id].passed++;
    });

    const studentsNeedingPractice = Object.values(studentMap)
      .map(s => ({
        ...s,
        avgScore: Math.round((s.totalScore / s.attempts) * 10) / 10,
        passRate: Math.round((s.passed / s.attempts) * 100)
      }))
      .filter(s => s.avgScore < 60 || s.passRate < 50)
      .sort((a, b) => a.avgScore - b.avgScore)
      .slice(0, 10);

    // Fetch filter options (sections & departments)
    let sections = [];
    let departments = [];
    if (isSuperOrOrgAdmin) {
      const adminOrgId = await resolveAdminOrgId(req);
      if (adminOrgId) {
        sections = await dbAll(
          `SELECT s.id, s.name, s.class_id FROM sections s JOIN classes c ON s.class_id = c.id WHERE c.organization_id = ? AND s.is_archived = 0 ORDER BY s.name ASC`,
          [adminOrgId]
        );
        departments = await dbAll(
          `SELECT id, name FROM departments WHERE organization_id = ? AND is_archived = 0 ORDER BY name ASC`,
          [adminOrgId]
        );
      } else {
        sections = await dbAll(`SELECT id, name, class_id FROM sections WHERE is_archived = 0 ORDER BY name ASC`);
        departments = await dbAll(`SELECT id, name FROM departments WHERE is_archived = 0 ORDER BY name ASC`);
      }
    } else {
      sections = await dbAll(`
        SELECT s.id, s.name, s.class_id
        FROM teacher_assignments ta
        JOIN sections s ON ta.section_id = s.id
        WHERE ta.teacher_id = ? AND ta.is_active = 1
        ORDER BY s.name ASC
      `, [userId]);
      departments = await dbAll(`
        SELECT DISTINCT d.id, d.name
        FROM teacher_assignments ta
        JOIN sections s ON ta.section_id = s.id
        JOIN classes c ON s.class_id = c.id
        JOIN departments d ON c.department_id = d.id
        WHERE ta.teacher_id = ? AND ta.is_active = 1
        ORDER BY d.name ASC
      `, [userId]);
    }

    res.json({
      success: true,
      data: {
        totalAssessments: teacherQuizzes.length,
        totalAttempts,
        uniqueStudents: uniqueStudentsSet.size,
        averageScore: avgScore,
        medianScore,
        highestScore,
        lowestScore,
        passRate,
        completionRate,
        averageTimeSec,
        totalQuestionsAnswered,
        overallAccuracy,
        studentsNeedingPractice,
        scoreDistribution,
        filterOptions: {
          quizzes: teacherQuizzes,
          sections,
          departments
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 5. GET /api/v1/analytics/teacher/insights/questions - Question-Level Deep Dive
// -------------------------------------------------------------
router.get('/teacher/insights/questions', authenticateToken, requireRole('TEACHER', 'CREATOR', 'EVALUATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const isSuperOrOrgAdmin = ['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(req.user.role);
    const { quizId, sortBy = 'lowest_accuracy', difficulty, type } = req.query;

    // 1. Get authorized quiz IDs
    const teacherQuizzes = await getScopedQuizzesForActor(req, 'q.id, q.title');

    const quizIds = teacherQuizzes.map(q => q.id);
    if (quizIds.length === 0) {
      return res.json({ success: true, data: { questions: [], totalQuestions: 0 } });
    }

    let targetQuizIds = quizIds;
    if (quizId) {
      if (!quizIds.includes(quizId) && !isSuperOrOrgAdmin) {
        return res.status(403).json({ success: false, error: { code: 'ERR_FORBIDDEN', message: 'Unauthorized access to this quiz' } });
      }
      targetQuizIds = [quizId];
    }

    // 2. Fetch questions
    const qPlaceholders = targetQuizIds.map(() => '?').join(',');
    const qParams = [...targetQuizIds];
    let typeClause = '';
    if (type) {
      typeClause = 'AND q.question_type = ?';
      qParams.push(type);
    }

    const rawQuestions = await dbAll(`
      SELECT 
        q.id, q.quiz_id, q.question_text, q.question_type, q.marks,
        q.time_limit_sec, q.explanation, q.sort_order, q.created_at,
        qz.title as quiz_title, qz.category as quiz_category
      FROM questions q
      JOIN quizzes qz ON q.quiz_id = qz.id
      WHERE q.quiz_id IN (${qPlaceholders}) ${typeClause}
      ORDER BY q.quiz_id ASC, q.sort_order ASC
    `, qParams);

    // 3. For each question, calculate attempt counts, option distributions, accuracy
    const questionsAnalysis = await Promise.all(rawQuestions.map(async (q) => {
      const options = await dbAll(`
        SELECT id, option_key, option_text, is_correct, sort_order 
        FROM question_options 
        WHERE question_id = ? 
        ORDER BY sort_order ASC
      `, [q.id]);

      const answers = await dbAll(`
        SELECT expected_answer, is_case_sensitive, numeric_tolerance 
        FROM question_answers 
        WHERE question_id = ?
      `, [q.id]);

      const attemptAnswers = await dbAll(`
        SELECT aa.user_answer, aa.is_correct, aa.earned_score, aa.evaluation_status, aa.time_spent_sec, qa.score_percentage,
               qa.user_id as student_id, u.name as student_name
        FROM attempt_answers aa
        JOIN quiz_attempts qa ON aa.attempt_id = qa.id
        JOIN users u ON qa.user_id = u.id
        WHERE aa.question_id = ? AND qa.status = 'COMPLETED'
      `, [q.id]);

      let liveSessionAnswers = [];
      try {
        liveSessionAnswers = await dbAll(`
          SELECT sa.user_answer, sa.is_correct, sa.earned_score,
                 ROUND(CAST(sa.time_taken_ms / 1000.0 AS numeric), 0) as time_spent_sec,
                 CASE WHEN qs.total_questions > 0 THEN (sp.correct_count * 100.0 / qs.total_questions) ELSE 0 END as score_percentage,
                 sp.user_id as student_id, sp.display_name as student_name
          FROM session_answers sa
          JOIN quiz_sessions qs ON sa.session_id = qs.id
          JOIN session_participants sp ON sa.participant_id = sp.id
          WHERE sa.question_id = ?
        `, [q.id]);
      } catch {}

      const allQuestionAnswers = [
        ...attemptAnswers.map(aa => ({ ...aa, source: 'SELF_PACED' })),
        ...liveSessionAnswers.map(la => ({
          ...la,
          evaluation_status: 'AUTO_GRADED',
          source: 'LIVE'
        }))
      ];

      const quizAttemptsCount = await dbGet(`
        SELECT COUNT(*) as total FROM quiz_attempts WHERE quiz_id = ? AND status = 'COMPLETED'
      `, [q.quiz_id]);
      let liveParticipantTotal = 0;
      try {
        const liveCountRow = await dbGet(`
          SELECT COUNT(sp.id) as total
          FROM session_participants sp
          JOIN quiz_sessions qs ON sp.session_id = qs.id
          WHERE qs.quiz_id = ?
        `, [q.quiz_id]);
        liveParticipantTotal = Number(liveCountRow?.total) || 0;
      } catch {}
      const totalQuizAttempts = (Number(quizAttemptsCount?.total) || 0) + liveParticipantTotal;

      let correctCount = 0;
      let incorrectCount = 0;
      let skippedCount = 0;
      let pendingReviewCount = 0;
      let attemptedCount = 0;
      let totalTimeSec = 0;
      let timedCount = 0;

      const optionCounts = {};
      const optionSelectors = {};
      options.forEach(o => {
        optionCounts[o.id] = 0;
        optionSelectors[o.id] = [];
      });

      const gradedSamples = [];

      allQuestionAnswers.forEach(ans => {
        const rawAns = ans.user_answer !== undefined && ans.user_answer !== null ? String(ans.user_answer).trim() : '';
        if (!rawAns) {
          skippedCount++;
        } else if (ans.evaluation_status === 'PENDING_REVIEW') {
          pendingReviewCount++;
        } else {
          attemptedCount++;
          if (Number(ans.is_correct) === 1) {
            correctCount++;
          } else {
            incorrectCount++;
          }
          if (Number(ans.time_spent_sec) > 0) {
            totalTimeSec += Number(ans.time_spent_sec);
            timedCount++;
          }
          gradedSamples.push({
            isCorrect: Number(ans.is_correct) === 1 ? 1 : 0,
            totalScore: Number(ans.score_percentage) || 0
          });

          let selectedIds = [];
          if (rawAns.startsWith('[') && rawAns.endsWith(']')) {
            try { selectedIds = JSON.parse(rawAns); } catch (e) { selectedIds = [rawAns]; }
          } else {
            selectedIds = [rawAns];
          }

          const selectorObj = {
            studentId: ans.student_id,
            studentName: ans.student_name || 'Student',
            isGuest: String(ans.student_id || '').startsWith('guest-'),
            source: ans.source || 'SELF_PACED'
          };

          selectedIds.forEach(val => {
            const valStr = String(val).trim();
            if (optionCounts[valStr] !== undefined) {
              optionCounts[valStr]++;
              optionSelectors[valStr].push(selectorObj);
            } else {
              const matchedOpt = options.find(o =>
                String(o.option_key || '').toLowerCase() === valStr.toLowerCase() ||
                String(o.option_text || '').trim().toLowerCase() === valStr.toLowerCase()
              );
              if (matchedOpt) {
                optionCounts[matchedOpt.id]++;
                optionSelectors[matchedOpt.id].push(selectorObj);
              }
            }
          });
        }
      });

      const missingFromAnswers = Math.max(0, totalQuizAttempts - allQuestionAnswers.length);
      skippedCount += missingFromAnswers;

      const accuracy = attemptedCount > 0 ? Math.round((correctCount / attemptedCount) * 100) : 0;
      const avgResponseTimeSec = timedCount > 0 ? Math.round(totalTimeSec / timedCount) : 0;

      // 5-tier Difficulty Index
      let realizedDifficulty = 'Moderate';
      let difficultyBand = 'Moderate (40-64%)';
      if (attemptedCount > 0) {
        if (accuracy >= 80) { realizedDifficulty = 'Very Easy'; difficultyBand = 'Very Easy (80-100%)'; }
        else if (accuracy >= 65) { realizedDifficulty = 'Easy'; difficultyBand = 'Easy (65-79%)'; }
        else if (accuracy >= 40) { realizedDifficulty = 'Moderate'; difficultyBand = 'Moderate (40-64%)'; }
        else if (accuracy >= 20) { realizedDifficulty = 'Difficult'; difficultyBand = 'Difficult (20-39%)'; }
        else { realizedDifficulty = 'Very Difficult'; difficultyBand = 'Very Difficult (0-19%)'; }
      }

      // Upper 27% vs Lower 27% Discrimination Index (requires n >= 10)
      let discriminationIndex = null;
      let discriminationInsight = 'Insufficient sample size (need at least 10 graded responses).';
      if (gradedSamples.length >= 10) {
        const sorted = [...gradedSamples].sort((a, b) => b.totalScore - a.totalScore);
        const groupSize = Math.max(2, Math.round(sorted.length * 0.27));
        const upper = sorted.slice(0, groupSize);
        const lower = sorted.slice(-groupSize);
        const pUpper = upper.reduce((s, x) => s + x.isCorrect, 0) / upper.length;
        const pLower = lower.reduce((s, x) => s + x.isCorrect, 0) / lower.length;
        discriminationIndex = Math.round((pUpper - pLower) * 100) / 100;
        if (discriminationIndex >= 0.3) discriminationInsight = 'Strong positive discrimination: high-scoring students answered correctly much more often.';
        else if (discriminationIndex >= 0.1) discriminationInsight = 'Moderate discrimination between higher- and lower-scoring students.';
        else if (discriminationIndex >= 0) discriminationInsight = 'Low discrimination: nearly everyone performed similarly on this question.';
        else discriminationInsight = 'Negative discrimination: lower-scoring students outperformed top scorers — review wording or answer key.';
      }

      const needsReview = attemptedCount >= 3 && (accuracy < 20 || (discriminationIndex !== null && discriminationIndex < 0));

      const optionDistribution = options.map(o => ({
        id: o.id,
        option_key: o.option_key,
        option_text: o.option_text,
        is_correct: o.is_correct === 1,
        count: optionCounts[o.id] || 0,
        percentage: attemptedCount > 0 ? Math.round(((optionCounts[o.id] || 0) / attemptedCount) * 100) : 0,
        students: optionSelectors[o.id] || []
      }));

      let mostCommonDistractor = null;
      const incorrectDistractors = optionDistribution.filter(o => !o.is_correct && o.count > 0);
      if (incorrectDistractors.length > 0) {
        incorrectDistractors.sort((a, b) => b.count - a.count);
        mostCommonDistractor = incorrectDistractors[0];
      }

      const qObj = { ...q, options, answers };
      const correctAnswerText = formatCorrectAnswer(qObj);

      return {
        id: q.id,
        quizId: q.quiz_id,
        quizTitle: q.quiz_title,
        quizCategory: q.quiz_category,
        topic: q.topic || q.quiz_category || 'General',
        questionText: q.question_text,
        questionType: q.question_type,
        marks: q.marks,
        explanation: q.explanation || '',
        totalAttempts: attemptedCount,
        attemptedCount,
        correctCount,
        incorrectCount,
        skippedCount,
        pendingReviewCount,
        accuracy,
        difficultyIndex: accuracy,
        realizedDifficulty,
        difficultyBand,
        avgResponseTimeSec,
        discriminationIndex,
        discriminationInsight,
        sampleSize: gradedSamples.length,
        needsReview,
        optionDistribution,
        mostCommonDistractor,
        correctAnswerText
      };
    }));

    let filteredQuestions = questionsAnalysis;
    if (difficulty) {
      filteredQuestions = filteredQuestions.filter(q => q.realizedDifficulty.toLowerCase() === difficulty.toLowerCase());
    }

    if (sortBy === 'lowest_accuracy') {
      filteredQuestions.sort((a, b) => a.accuracy - b.accuracy);
    } else if (sortBy === 'highest_accuracy') {
      filteredQuestions.sort((a, b) => b.accuracy - a.accuracy);
    } else if (sortBy === 'most_incorrect') {
      filteredQuestions.sort((a, b) => b.incorrectCount - a.incorrectCount);
    } else if (sortBy === 'most_skipped') {
      filteredQuestions.sort((a, b) => b.skippedCount - a.skippedCount);
    }

    // Topic-wise aggregation
    const topicMap = {};
    questionsAnalysis.forEach(q => {
      const t = q.topic || 'General';
      if (!topicMap[t]) {
        topicMap[t] = { topic: t, questionCount: 0, correct: 0, incorrect: 0, skipped: 0, attempted: 0 };
      }
      topicMap[t].questionCount++;
      topicMap[t].correct += q.correctCount;
      topicMap[t].incorrect += q.incorrectCount;
      topicMap[t].skipped += q.skippedCount;
      topicMap[t].attempted += q.attemptedCount;
    });
    const topicBreakdown = Object.values(topicMap).map(t => ({
      ...t,
      accuracy: t.attempted > 0 ? Math.round((t.correct / t.attempted) * 100) : 0
    })).sort((a, b) => a.accuracy - b.accuracy);

    res.json({
      success: true,
      data: {
        questions: filteredQuestions,
        topicBreakdown,
        totalQuestions: filteredQuestions.length
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 6. GET /api/v1/analytics/teacher/insights/students - Student Roster Performance
// -------------------------------------------------------------
router.get('/teacher/insights/students', authenticateToken, requireRole('TEACHER', 'CREATOR', 'EVALUATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const isSuperOrOrgAdmin = ['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(req.user.role);
    const { quizId, sectionId, search } = req.query;

    const teacherQuizzes = await getScopedQuizzesForActor(req, 'q.id, q.title');

    const quizIds = teacherQuizzes.map(q => q.id);
    if (quizIds.length === 0) {
      return res.json({ success: true, data: { students: [], total: 0 } });
    }

    let targetQuizIds = quizIds;
    if (quizId && quizIds.includes(quizId)) {
      targetQuizIds = [quizId];
    }

    const qPlaceholders = targetQuizIds.map(() => '?').join(',');
    const params = [...targetQuizIds];

    let sectionClause = '';
    if (sectionId) {
      sectionClause = 'AND se.section_id = ?';
      params.push(sectionId);
    }

    let searchClause = '';
    if (search && search.trim()) {
      searchClause = 'AND (u.name LIKE ? OR u.email LIKE ? OR se.roll_number LIKE ?)';
      params.push(`%${search.trim()}%`, `%${search.trim()}%`, `%${search.trim()}%`);
    }

    let students = [];
    try {
      students = await dbAll(`
        SELECT 
          u.id as student_id, u.name as student_name, u.email as student_email,
          MAX(se.roll_number) as roll_number, MAX(s.name) as section_name,
          COUNT(qa.id) as total_attempts,
          SUM(CASE WHEN qa.status = 'COMPLETED' THEN 1 ELSE 0 END) as completed_attempts,
          AVG(CASE WHEN qa.status = 'COMPLETED' THEN qa.score_percentage ELSE NULL END) as avg_score,
          MAX(CASE WHEN qa.status = 'COMPLETED' THEN qa.score_percentage ELSE NULL END) as high_score,
          SUM(CASE WHEN qa.status = 'COMPLETED' AND qa.is_passed = 1 THEN 1 ELSE 0 END) as passed_attempts,
          SUM(qa.correct_answers) as total_correct,
          SUM(qa.total_questions) as total_questions,
          MAX(qa.submitted_at) as last_attempt_date
        FROM users u
        JOIN quiz_attempts qa ON u.id = qa.user_id
        LEFT JOIN student_enrollments se ON u.id = se.user_id AND se.status = 'ACTIVE'
        LEFT JOIN sections s ON se.section_id = s.id
        WHERE qa.quiz_id IN (${qPlaceholders}) ${sectionClause} ${searchClause}
        GROUP BY u.id, u.name, u.email
        ORDER BY AVG(CASE WHEN qa.status = 'COMPLETED' THEN qa.score_percentage ELSE NULL END) ASC, COUNT(qa.id) DESC
      `, params);
    } catch (studentsErr) {
      console.warn('[Analytics] Registered students query warning:', studentsErr.message);
    }

    const enriched = await Promise.all(students.map(async (st) => {
      let unresolvedMistakes = 0;
      try {
        const mistakeRow = await dbGet(`
          SELECT COUNT(*) as unresolved_count 
          FROM mistake_notebook 
          WHERE user_id = ? AND is_resolved = 0
        `, [st.student_id]);
        unresolvedMistakes = Number(mistakeRow?.unresolved_count) || 0;
      } catch {}

      const totalCorrect = Number(st.total_correct) || 0;
      const totalQ = Number(st.total_questions) || 0;
      const accuracy = totalQ > 0 ? Math.round((totalCorrect / totalQ) * 100) : 0;
      const completed = Number(st.completed_attempts) || 0;
      const total = Number(st.total_attempts) || 0;
      const completionRate = total > 0 ? Math.round((completed / total) * 100) : 100;
      const passRate = completed > 0 ? Math.round(((Number(st.passed_attempts) || 0) / completed) * 100) : 0;

      return {
        id: st.student_id,
        name: st.student_name,
        email: st.student_email,
        isGuest: String(st.student_id || '').startsWith('guest-'),
        rollNumber: st.roll_number || 'N/A',
        sectionName: st.section_name || 'Unassigned',
        className: st.class_name || 'N/A',
        totalAttempts: total,
        completedAttempts: completed,
        averageScore: st.avg_score ? Math.round(st.avg_score * 10) / 10 : 0,
        highScore: st.high_score ? Math.round(st.high_score * 10) / 10 : 0,
        accuracy,
        passRate,
        completionRate,
        unresolvedMistakes,
        lastAttemptDate: st.last_attempt_date
      };
    }));

    // Also include Live Session participants (including Guest accounts) tagged with isGuest
    if (!sectionId) {
      try {
        const guestSearchClause = (search && search.trim())
          ? 'AND sp.display_name LIKE ?'
          : '';
        const liveParams = [...targetQuizIds];
        if (guestSearchClause) liveParams.push(`%${search.trim()}%`);

        const liveRows = await dbAll(`
          SELECT 
            CASE WHEN sp.user_id LIKE 'guest-%' THEN ('guest-name:' || LOWER(sp.display_name)) ELSE sp.user_id END as student_id,
            MAX(sp.display_name) as student_name,
            COUNT(sp.id) as total_attempts,
            MAX(CASE WHEN qs.total_questions > 0 THEN ROUND((sp.correct_count * 100.0) / qs.total_questions) ELSE 0 END) as high_score_pct,
            AVG(CASE WHEN qs.total_questions > 0 THEN ROUND((sp.correct_count * 100.0) / qs.total_questions) ELSE 0 END) as avg_score_pct,
            MAX(sp.score) as high_points,
            SUM(sp.correct_count) as total_correct,
            SUM(qs.total_questions) as total_questions,
            MAX(qs.created_at) as last_attempt_date
          FROM session_participants sp
          JOIN quiz_sessions qs ON sp.session_id = qs.id
          WHERE qs.quiz_id IN (${qPlaceholders}) ${guestSearchClause}
          GROUP BY CASE WHEN sp.user_id LIKE 'guest-%' THEN ('guest-name:' || LOWER(sp.display_name)) ELSE sp.user_id END
          ORDER BY MAX(qs.created_at) DESC
          LIMIT 100
        `, liveParams);

        const existingIds = new Set(enriched.map(s => s.id));
        for (const lr of liveRows) {
          if (existingIds.has(lr.student_id)) continue;
          const isGuest = String(lr.student_id || '').startsWith('guest');
          const totalCorrect = Number(lr.total_correct) || 0;
          const totalQ = Number(lr.total_questions) || 0;
          const accuracy = totalQ > 0 ? Math.min(100, Math.round((totalCorrect / totalQ) * 100)) : 0;
          const avgPct = lr.avg_score_pct ? Math.min(100, Math.round(Number(lr.avg_score_pct) * 10) / 10) : accuracy;
          const highPct = lr.high_score_pct ? Math.min(100, Math.round(Number(lr.high_score_pct) * 10) / 10) : accuracy;
          enriched.push({
            id: lr.student_id,
            name: lr.student_name || 'Guest Participant',
            email: isGuest ? 'Guest Session' : 'Live Participant',
            isGuest,
            rollNumber: isGuest ? 'GUEST' : 'LIVE',
            sectionName: isGuest ? 'Guest Mode' : 'Live Session',
            className: 'Live Quiz',
            totalAttempts: Number(lr.total_attempts) || 1,
            completedAttempts: Number(lr.total_attempts) || 1,
            averageScore: avgPct,
            highScore: highPct,
            livePoints: Math.round(Number(lr.high_points) || 0),
            accuracy,
            passRate: accuracy >= 50 ? 100 : 0,
            completionRate: 100,
            unresolvedMistakes: 0,
            lastAttemptDate: lr.last_attempt_date
          });
        }
      } catch (liveErr) {
        console.warn('[Analytics] Live participants student roster merge warning:', liveErr.message);
      }
    }

    res.json({
      success: true,
      data: {
        students: enriched,
        total: enriched.length
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 6b. GET /api/v1/analytics/teacher/insights/students/:studentId/attempts
// Returns quizzes a student appeared for + per-question marked answers
// -------------------------------------------------------------
router.get('/teacher/insights/students/:studentId/attempts', authenticateToken, requireRole('TEACHER', 'CREATOR', 'EVALUATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'), async (req, res, next) => {
  try {
    const rawStudentId = decodeURIComponent(req.params.studentId || '');
    const teacherQuizzes = await getScopedQuizzesForActor(req, 'q.id, q.title');
    const quizIds = teacherQuizzes.map(q => q.id);
    if (quizIds.length === 0) {
      return res.json({ success: true, data: { attempts: [] } });
    }
    const qPlaceholders = quizIds.map(() => '?').join(',');
    const results = [];

    // 1. Self-paced / assignment attempts
    if (!rawStudentId.startsWith('guest-name:')) {
      const selfAttempts = await dbAll(`
        SELECT qa.id, qa.quiz_id, qa.score_percentage, qa.correct_answers, qa.total_questions,
               qa.submitted_at, qa.status, q.title as quiz_title
        FROM quiz_attempts qa
        JOIN quizzes q ON qa.quiz_id = q.id
        WHERE qa.user_id = ? AND qa.quiz_id IN (${qPlaceholders}) AND qa.status = 'COMPLETED'
        ORDER BY qa.submitted_at DESC
      `, [rawStudentId, ...quizIds]);

      for (const att of selfAttempts) {
        const qs = await dbAll(
          `SELECT id, question_text, question_type, marks, sort_order FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC`,
          [att.quiz_id]
        );
        const ansRows = await dbAll(
          `SELECT question_id, user_answer, is_correct, earned_score, evaluation_status FROM attempt_answers WHERE attempt_id = ?`,
          [att.id]
        );
        const ansMap = new Map(ansRows.map(a => [a.question_id, a]));
        const detailedAnswers = await Promise.all(qs.map(async (q) => {
          const a = ansMap.get(q.id);
          const opts = await dbAll(`SELECT id, option_key, option_text, is_correct FROM question_options WHERE question_id = ? ORDER BY sort_order ASC`, [q.id]);
          const qObj = { ...q, options: opts };
          let displayUserAns = a?.user_answer || '';
          if (displayUserAns && opts.length > 0) {
            const m = opts.find(o => o.id === displayUserAns || o.option_key === displayUserAns);
            if (m) displayUserAns = `${m.option_key ? m.option_key + '. ' : ''}${m.option_text}`;
          }
          return {
            questionId: q.id,
            questionText: q.question_text,
            questionType: q.question_type,
            userAnswer: ansRows.length === 0 ? '(Summary record — no per-question log)' : (displayUserAns || '(Skipped)'),
            correctAnswer: formatCorrectAnswer(qObj),
            isCorrect: a ? Number(a.is_correct) === 1 : null,
            earnedScore: a?.earned_score ?? 0,
            maxMarks: q.marks
          };
        }));

        results.push({
          attemptId: att.id,
          quizId: att.quiz_id,
          quizTitle: att.quiz_title,
          source: 'SELF_PACED',
          scorePercentage: Math.round(Number(att.score_percentage) || 0),
          correctCount: Number(att.correct_answers) || 0,
          totalQuestions: Number(att.total_questions) || qs.length,
          submittedAt: att.submitted_at,
          answers: detailedAnswers
        });
      }
    }

    // 2. Live session participations (supports both user_id and grouped guest-name:<lower>)
    try {
      const isGroupedGuest = rawStudentId.startsWith('guest-name:');
      const guestLower = isGroupedGuest ? rawStudentId.replace('guest-name:', '') : '';
      const partClause = isGroupedGuest
        ? `sp.user_id LIKE 'guest-%' AND LOWER(sp.display_name) = ?`
        : `sp.user_id = ?`;
      const partParam = isGroupedGuest ? guestLower : rawStudentId;

      const liveParts = await dbAll(`
        SELECT sp.id as participant_id, sp.session_id, sp.score, sp.correct_count,
               qs.quiz_id, qs.join_code, qs.total_questions, qs.created_at, q.title as quiz_title
        FROM session_participants sp
        JOIN quiz_sessions qs ON sp.session_id = qs.id
        JOIN quizzes q ON qs.quiz_id = q.id
        WHERE ${partClause} AND qs.quiz_id IN (${qPlaceholders})
        ORDER BY qs.created_at DESC
      `, [partParam, ...quizIds]);

      for (const lp of liveParts) {
        const qs = await dbAll(
          `SELECT id, question_text, question_type, marks, sort_order FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC`,
          [lp.quiz_id]
        );
        const sAns = await dbAll(
          `SELECT question_id, user_answer, is_correct, earned_score FROM session_answers WHERE participant_id = ?`,
          [lp.participant_id]
        );
        const ansMap = new Map(sAns.map(a => [a.question_id, a]));
        const detailedAnswers = await Promise.all(qs.map(async (q) => {
          const a = ansMap.get(q.id);
          const opts = await dbAll(`SELECT id, option_key, option_text, is_correct FROM question_options WHERE question_id = ? ORDER BY sort_order ASC`, [q.id]);
          const qObj = { ...q, options: opts };
          return {
            questionId: q.id,
            questionText: q.question_text,
            questionType: q.question_type,
            userAnswer: a?.user_answer || '(Skipped)',
            correctAnswer: formatCorrectAnswer(qObj),
            isCorrect: a ? Number(a.is_correct) === 1 : null,
            earnedScore: a?.earned_score ?? 0,
            maxMarks: q.marks
          };
        }));
        const totalQ = Number(lp.total_questions) || qs.length || 1;
        const pct = Math.min(100, Math.round(((Number(lp.correct_count) || 0) / totalQ) * 100));
        results.push({
          attemptId: lp.participant_id,
          quizId: lp.quiz_id,
          quizTitle: lp.quiz_title,
          source: 'LIVE',
          joinCode: lp.join_code,
          scorePercentage: pct,
          livePoints: Math.round(Number(lp.score) || 0),
          correctCount: Number(lp.correct_count) || 0,
          totalQuestions: totalQ,
          submittedAt: lp.created_at,
          answers: detailedAnswers
        });
      }
    } catch (e) {
      console.warn('[Analytics] Student attempts live lookup warning:', e.message);
    }

    res.json({ success: true, data: { attempts: results } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 7. GET /api/v1/analytics/teacher/insights/matrix - Student x Question Matrix
// -------------------------------------------------------------
router.get('/teacher/insights/matrix', authenticateToken, requireRole('TEACHER', 'CREATOR', 'EVALUATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'), async (req, res, next) => {
  try {
    const { quizId } = req.query;
    if (!quizId) {
      return res.status(400).json({ success: false, error: { code: 'ERR_VALIDATION', message: 'quizId is required' } });
    }

    const teacherQuizzes = await getScopedQuizzesForActor(req, 'q.id, q.title');
    if (!teacherQuizzes.some(q => q.id === quizId)) {
      return res.status(403).json({ success: false, error: { code: 'ERR_FORBIDDEN', message: 'Unauthorized access to this quiz' } });
    }

    const questions = await dbAll(
      `SELECT id, question_text, question_type, marks, sort_order FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC`,
      [quizId]
    );

    const attempts = await dbAll(`
      SELECT qa.id as attempt_id, qa.user_id, qa.score, qa.max_score, qa.score_percentage, qa.submitted_at,
             u.name as student_name, u.email as student_email
      FROM quiz_attempts qa
      JOIN users u ON qa.user_id = u.id
      WHERE qa.quiz_id = ? AND qa.status = 'COMPLETED'
      ORDER BY qa.score_percentage DESC, u.name ASC
      LIMIT 100
    `, [quizId]);

    const matrix = await Promise.all(attempts.map(async (att) => {
      const answers = await dbAll(
        `SELECT id, question_id, user_answer, is_correct, earned_score, max_marks, evaluation_status FROM attempt_answers WHERE attempt_id = ?`,
        [att.attempt_id]
      );
      const ansMap = new Map(answers.map(a => [a.question_id, a]));

      const cells = questions.map(q => {
        if (answers.length === 0) {
          return {
            questionId: q.id,
            answerId: null,
            status: 'NO_LOG',
            earnedScore: 0,
            maxMarks: q.marks,
            userAnswer: 'Seeded summary (no per-question log)'
          };
        }
        const a = ansMap.get(q.id);
        const raw = a?.user_answer !== undefined && a?.user_answer !== null ? String(a.user_answer).trim() : '';
        let status = 'SKIPPED';
        if (raw) {
          if (a.evaluation_status === 'PENDING_REVIEW') status = 'PENDING_REVIEW';
          else status = a.is_correct === 1 ? 'CORRECT' : 'INCORRECT';
        }
        return {
          questionId: q.id,
          answerId: a?.id || null,
          status,
          earnedScore: a?.earned_score ?? 0,
          maxMarks: q.marks,
          userAnswer: raw
        };
      });

      return {
        attemptId: att.attempt_id,
        studentId: att.user_id,
        studentName: att.student_name,
        studentEmail: att.student_email,
        isGuest: false,
        scorePercentage: att.score_percentage,
        submittedAt: att.submitted_at,
        cells
      };
    }));

    // Also include Live Session participants in the Question Matrix
    let liveMatrixRows = [];
    try {
      const liveParticipants = await dbAll(`
        SELECT sp.id as participant_id, sp.session_id, sp.user_id, sp.display_name, sp.correct_count,
               qs.total_questions, qs.created_at
        FROM session_participants sp
        JOIN quiz_sessions qs ON sp.session_id = qs.id
        WHERE qs.quiz_id = ?
        ORDER BY qs.created_at DESC, sp.score DESC
        LIMIT 50
      `, [quizId]);

      liveMatrixRows = await Promise.all(liveParticipants.map(async (lp) => {
        const sAnswers = await dbAll(
          `SELECT id, question_id, user_answer, is_correct, earned_score FROM session_answers WHERE participant_id = ?`,
          [lp.participant_id]
        );
        const ansMap = new Map(sAnswers.map(a => [a.question_id, a]));
        const cells = questions.map(q => {
          const a = ansMap.get(q.id);
          const raw = a?.user_answer !== undefined && a?.user_answer !== null ? String(a.user_answer).trim() : '';
          let status = 'SKIPPED';
          if (raw) {
            status = Number(a.is_correct) === 1 ? 'CORRECT' : 'INCORRECT';
          }
          return {
            questionId: q.id,
            answerId: a?.id || null,
            status,
            earnedScore: a?.earned_score ?? 0,
            maxMarks: q.marks,
            userAnswer: raw
          };
        });
        const totalQ = Number(lp.total_questions) || questions.length || 1;
        const pct = Math.min(100, Math.round(((Number(lp.correct_count) || 0) / totalQ) * 100));
        const isGuest = String(lp.user_id || '').startsWith('guest-');
        return {
          attemptId: lp.participant_id,
          studentId: lp.user_id,
          studentName: isGuest ? `${lp.display_name} [GUEST]` : lp.display_name,
          studentEmail: isGuest ? 'Guest Mode' : 'Live Session',
          isGuest,
          scorePercentage: pct,
          submittedAt: lp.created_at,
          cells
        };
      }));
    } catch {}

    res.json({ success: true, data: { questions, matrix: [...matrix, ...liveMatrixRows] } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 8. GET /api/v1/analytics/teacher/insights/sections - Section / Class / Dept Comparison
// -------------------------------------------------------------
router.get('/teacher/insights/sections', authenticateToken, requireRole('TEACHER', 'CREATOR', 'EVALUATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const role = normalizeRole(req.user.role);
    const isSuperAdmin = role === 'SUPER_ADMIN';
    const isOrgAdmin = role === 'ORG_ADMIN';
    const groupBy = ['section', 'class', 'department', 'semester'].includes(req.query.groupBy) ? req.query.groupBy : 'section';

    let sections = [];
    if (isSuperAdmin) {
      sections = await dbAll(`
        SELECT s.id, s.name as section_name, s.semester, c.id as class_id, c.name as class_name, d.id as department_id, d.name as department_name
        FROM sections s
        JOIN classes c ON s.class_id = c.id
        JOIN departments d ON c.department_id = d.id
        WHERE s.is_archived = 0
        ORDER BY d.name ASC, c.name ASC, s.name ASC
      `);
    } else if (isOrgAdmin) {
      const orgId = await resolveAdminOrgId(req);
      sections = await dbAll(`
        SELECT s.id, s.name as section_name, s.semester, c.id as class_id, c.name as class_name, d.id as department_id, d.name as department_name
        FROM sections s
        JOIN classes c ON s.class_id = c.id
        JOIN departments d ON c.department_id = d.id
        WHERE c.organization_id = ? AND s.is_archived = 0
        ORDER BY d.name ASC, c.name ASC, s.name ASC
      `, [orgId]);
    } else {
      sections = await dbAll(`
        SELECT DISTINCT s.id, s.name as section_name, s.semester, c.id as class_id, c.name as class_name, d.id as department_id, d.name as department_name
        FROM teacher_assignments ta
        JOIN sections s ON ta.section_id = s.id
        JOIN classes c ON s.class_id = c.id
        JOIN departments d ON c.department_id = d.id
        WHERE ta.teacher_id = ? AND ta.is_active = 1
        ORDER BY d.name ASC, c.name ASC, s.name ASC
      `, [userId]);
    }

    const sectionMetrics = await Promise.all(sections.map(async (sec) => {
      const enrollRow = await dbGet(`
        SELECT COUNT(*) as student_count 
        FROM student_enrollments 
        WHERE section_id = ? AND status = 'ACTIVE'
      `, [sec.id]);

      const assignRow = await dbGet(`
        SELECT 
          COUNT(ar.id) as assigned_count,
          SUM(CASE WHEN ar.status = 'STARTED' THEN 1 ELSE 0 END) as started_count,
          SUM(CASE WHEN ar.status = 'SUBMITTED' THEN 1 ELSE 0 END) as submitted_count,
          SUM(CASE WHEN ar.status = 'LATE' THEN 1 ELSE 0 END) as late_count,
          SUM(CASE WHEN ar.status = 'OVERDUE' THEN 1 ELSE 0 END) as overdue_count,
          AVG(ar.score) as avg_score,
          SUM(CASE WHEN ar.is_passed = 1 THEN 1 ELSE 0 END) as passed_count
        FROM assignment_recipients ar
        WHERE ar.section_id = ?
      `, [sec.id]);

      const assignedCount = assignRow?.assigned_count || 0;
      const submittedCount = (assignRow?.submitted_count || 0) + (assignRow?.late_count || 0);
      const passedCount = assignRow?.passed_count || 0;
      const passRate = submittedCount > 0 ? Math.round((passedCount / submittedCount) * 100) : 0;
      const avgScore = assignRow?.avg_score ? Math.round(assignRow.avg_score * 10) / 10 : 0;

      return {
        sectionId: sec.id,
        sectionName: sec.section_name,
        semester: sec.semester || 1,
        classId: sec.class_id,
        className: sec.class_name,
        departmentId: sec.department_id,
        departmentName: sec.department_name,
        enrolledStudents: enrollRow?.student_count || 0,
        totalAssigned: assignedCount,
        startedCount: assignRow?.started_count || 0,
        submittedCount,
        lateCount: assignRow?.late_count || 0,
        overdueCount: assignRow?.overdue_count || 0,
        averageScore: avgScore,
        passRate
      };
    }));

    // Optional cohort aggregation (class / department / semester)
    let grouped = sectionMetrics;
    if (groupBy !== 'section') {
      const map = new Map();
      for (const m of sectionMetrics) {
        const key = groupBy === 'class' ? m.classId : groupBy === 'department' ? m.departmentId : `sem-${m.semester}`;
        const label = groupBy === 'class' ? `${m.departmentName} — ${m.className}` : groupBy === 'department' ? m.departmentName : `Semester ${m.semester}`;
        if (!map.has(key)) {
          map.set(key, {
            groupKey: key,
            groupLabel: label,
            enrolledStudents: 0,
            totalAssigned: 0,
            submittedCount: 0,
            scoreWeightedSum: 0,
            passedWeightedSum: 0
          });
        }
        const g = map.get(key);
        g.enrolledStudents += m.enrolledStudents;
        g.totalAssigned += m.totalAssigned;
        g.submittedCount += m.submittedCount;
        g.scoreWeightedSum += m.averageScore * m.submittedCount;
        g.passedWeightedSum += (m.passRate / 100) * m.submittedCount;
      }
      grouped = Array.from(map.values()).map(g => ({
        ...g,
        averageScore: g.submittedCount > 0 ? Math.round((g.scoreWeightedSum / g.submittedCount) * 10) / 10 : 0,
        passRate: g.submittedCount > 0 ? Math.round((g.passedWeightedSum / g.submittedCount) * 100) : 0
      }));
    }

    res.json({
      success: true,
      data: {
        groupBy,
        sections: sectionMetrics,
        comparisons: grouped,
        total: grouped.length
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;