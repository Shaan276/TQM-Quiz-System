const express = require('express');
const { dbAll, dbGet } = require('../database');
const { authenticateToken, requireRole, normalizeRole } = require('../middleware/auth');

const router = express.Router();

// GET /api/v1/monitoring/hod-overview - HOD Department Monitoring & Oversight (Read-only analytics)
router.get('/hod-overview', authenticateToken, requireRole(['HOD', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const caller = await dbGet(`SELECT organization_id, department_id FROM users WHERE id = ?`, [req.user.id]);
    const orgId = req.user.organizationId || caller?.organization_id;
    const deptId = caller?.department_id || null;

    if (!orgId && normalizeRole(req.user.role) !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: { message: 'No organization bound to this HOD account' } });
    }

    const [teachers, sections, assessments, sectionPerf, pendingEvaluations] = await Promise.all([
      dbAll(
        `SELECT u.id, u.name, u.email, u.designation,
                COUNT(DISTINCT q.id) as quiz_count,
                COUNT(DISTINCT a.id) as assignment_count
         FROM users u
         LEFT JOIN quizzes q ON q.creator_id = u.id AND q.workspace_scope = 'INSTITUTIONAL'
         LEFT JOIN assignments a ON a.teacher_id = u.id
         WHERE u.role IN ('TEACHER', 'CREATOR') AND (? IS NULL OR u.organization_id = ?) AND (? IS NULL OR u.department_id = ? OR u.department_id IS NULL)
         GROUP BY u.id
         ORDER BY quiz_count DESC`,
        [orgId, orgId, deptId, deptId]
      ),
      dbAll(
        `SELECT s.id, s.name as section_name, s.semester, c.name as class_name, d.name as department_name,
                COUNT(DISTINCT se.user_id) as student_count
         FROM sections s
         JOIN classes c ON s.class_id = c.id
         JOIN departments d ON c.department_id = d.id
         LEFT JOIN student_enrollments se ON se.section_id = s.id AND se.status = 'ACTIVE'
         WHERE (? IS NULL OR c.organization_id = ?) AND s.is_archived = 0
         GROUP BY s.id
         ORDER BY d.name, c.name, s.name`,
        [orgId, orgId]
      ),
      dbAll(
        `SELECT a.id, a.title, a.due_date, a.status, q.title as quiz_title, q.category as subject,
                u.name as teacher_name,
                COUNT(ar.id) as total_recipients,
                SUM(CASE WHEN ar.status IN ('SUBMITTED', 'LATE') THEN 1 ELSE 0 END) as submitted_count
         FROM assignments a
         JOIN quizzes q ON a.quiz_id = q.id
         JOIN users u ON a.teacher_id = u.id
         LEFT JOIN assignment_recipients ar ON ar.assignment_id = a.id
         WHERE (? IS NULL OR a.organization_id = ?)
         GROUP BY a.id, q.title, u.name
         ORDER BY a.created_at DESC
         LIMIT 25`,
        [orgId, orgId]
      ),
      dbAll(
        `SELECT s.name as section_name, c.name as class_name,
                COUNT(qa.id) as attempts,
                ROUND(CAST(AVG(qa.score_percentage) AS numeric), 1) as avg_percentage
         FROM student_enrollments se
         JOIN sections s ON se.section_id = s.id
         JOIN classes c ON se.class_id = c.id
         LEFT JOIN quiz_attempts qa ON qa.user_id = se.user_id AND qa.status = 'COMPLETED' AND COALESCE(qa.workspace_scope, 'INSTITUTIONAL') = 'INSTITUTIONAL'
         WHERE (? IS NULL OR se.organization_id = ?) AND se.status = 'ACTIVE'
         GROUP BY s.id, s.name, c.name`,
        [orgId, orgId]
      ),
      dbGet(
        `SELECT COUNT(*) as pending_count
         FROM attempt_answers aa
         JOIN quiz_attempts qa ON aa.attempt_id = qa.id
         JOIN quizzes q ON qa.quiz_id = q.id
         WHERE aa.evaluation_status = 'PENDING_REVIEW' AND (? IS NULL OR q.organization_id = ?)`,
        [orgId, orgId]
      )
    ]);

    res.json({
      success: true,
      data: {
        teachers,
        sections,
        assessments,
        sectionPerformance: sectionPerf,
        pendingEvaluations: pendingEvaluations?.pending_count || 0
      }
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/monitoring/platform-health - Super Admin Platform & DB Health
router.get('/platform-health', authenticateToken, requireRole(['SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const t0 = performance.now();
    const [usersCount, orgsCount, quizzesCount, attemptsCount, openTickets, pendingColleges, recentAudits] = await Promise.all([
      dbGet(`SELECT COUNT(*) as c, SUM(CASE WHEN account_type = 'INDIVIDUAL' THEN 1 ELSE 0 END) as individual_c FROM users`),
      dbGet(`SELECT COUNT(*) as c FROM organizations WHERE is_archived = 0`),
      dbGet(`SELECT COUNT(*) as c FROM quizzes WHERE status != 'ARCHIVED'`),
      dbGet(`SELECT COUNT(*) as c FROM quiz_attempts WHERE status = 'COMPLETED'`),
      dbGet(`SELECT COUNT(*) as c FROM support_tickets WHERE status IN ('OPEN', 'ESCALATED')`),
      dbGet(`SELECT COUNT(*) as c FROM college_registration_requests WHERE status = 'PENDING'`),
      dbAll(`SELECT a.*, u.name as user_name, u.email as user_email FROM audit_logs a LEFT JOIN users u ON a.user_id = u.id ORDER BY a.created_at DESC LIMIT 20`)
    ]);
    const dbLatencyMs = Math.round((performance.now() - t0) * 100) / 100;

    res.json({
      success: true,
      data: {
        dbLatencyMs,
        uptimeSec: Math.round(process.uptime()),
        memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
        counts: {
          totalUsers: usersCount?.c || 0,
          individualAccounts: usersCount?.individual_c || 0,
          organizations: orgsCount?.c || 0,
          quizzes: quizzesCount?.c || 0,
          completedAttempts: attemptsCount?.c || 0,
          openSupportTickets: openTickets?.c || 0,
          pendingCollegeRequests: pendingColleges?.c || 0
        },
        recentAudits
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
