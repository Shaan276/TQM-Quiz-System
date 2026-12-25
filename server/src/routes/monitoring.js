const express = require('express');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticateToken, requireRole, normalizeRole } = require('../middleware/auth');

const router = express.Router();

const HOD_PRIVILEGE_DEFS = [
  { key: 'view_all_student_insights', label: 'View All Institutional Student Insights', description: 'Inspect performance, accuracy, history, and weak topics for every student in the college.' },
  { key: 'view_all_quizzes', label: 'View All Institutional Quizzes', description: 'Inspect quizzes authored by any teacher across the college (read-only).' },
  { key: 'view_quiz_analytics', label: 'View Quiz-Wise Analytics Across Teachers', description: 'Open detailed participation, score, and completion analytics for any teacher’s quiz.' },
  { key: 'view_question_analytics', label: 'View Question-Wise Performance Analytics', description: 'Inspect question accuracy, skip rate, and response time metrics.' },
  { key: 'view_student_history', label: 'View Student-Wise Historical Performance', description: 'Inspect attempt timelines and improvement/decline trends across quizzes.' },
  { key: 'view_subject_topic_insights', label: 'View Subject & Topic-Wise Insights', description: 'Identify strongest/weakest subjects and problematic topics across the college.' },
  { key: 'compare_sections', label: 'Compare Sections, Classes & Streams', description: 'Access cross-section and cross-class performance comparisons.' },
  { key: 'access_reports', label: 'Access Institutional Performance Reports', description: 'View and export college-level performance summaries.' },
  { key: 'view_trends', label: 'Inspect Academic Performance Trends', description: 'Monitor participation and score trendlines over time.' },
  { key: 'view_descriptive_evaluations', label: 'View Descriptive Answer Evaluations', description: 'Inspect pending and completed manual descriptive grading status.' }
];

function getDefaultHodPrivileges() {
  const out = {};
  for (const def of HOD_PRIVILEGE_DEFS) out[def.key] = true;
  return out;
}

function parseHodPrivileges(raw, isHod) {
  if (!isHod) {
    const off = {};
    for (const def of HOD_PRIVILEGE_DEFS) off[def.key] = false;
    return off;
  }
  const base = getDefaultHodPrivileges();
  if (!raw) return base;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (parsed && typeof parsed === 'object') {
      for (const def of HOD_PRIVILEGE_DEFS) {
        if (parsed[def.key] !== undefined) base[def.key] = Boolean(parsed[def.key]);
      }
    }
  } catch {}
  return base;
}

// GET /api/v1/monitoring/hod-privileges - List HOD privilege defs and org faculty privilege maps
router.get('/hod-privileges', authenticateToken, async (req, res, next) => {
  try {
    const role = normalizeRole(req.user.role);
    const caller = await dbGet(`SELECT organization_id, is_hod, hod_privileges FROM users WHERE id = ?`, [req.user.id]);
    const isAuthorized = ['HOD', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(role) || Boolean(req.user.isHOD || caller?.is_hod);
    if (!isAuthorized) {
      return res.status(403).json({ success: false, error: { message: 'HOD or Administrator privileges required.' } });
    }

    const orgId = req.user.organizationId || caller?.organization_id || null;
    if (!orgId && role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: { message: 'No organization bound to this account.' } });
    }

    const where = ["u.role IN ('TEACHER', 'CREATOR', 'HOD')"];
    const params = [];
    if (orgId) {
      where.push('u.organization_id = ?');
      params.push(orgId);
    }

    const facultyRows = await dbAll(
      `SELECT u.id, u.name, u.email, u.role, u.department_id, u.is_hod, u.hod_department_id, u.hod_privileges
       FROM users u
       WHERE ${where.join(' AND ')}
       ORDER BY u.is_hod DESC, u.name ASC`,
      params
    );

    const faculty = facultyRows.map((f) => ({
      id: f.id,
      name: f.name,
      email: f.email,
      role: f.role,
      departmentId: f.hod_department_id || f.department_id || null,
      isHod: Boolean(f.is_hod === 1 || normalizeRole(f.role) === 'HOD'),
      privileges: parseHodPrivileges(f.hod_privileges, f.is_hod === 1 || normalizeRole(f.role) === 'HOD')
    }));

    res.json({
      success: true,
      data: {
        definitions: HOD_PRIVILEGE_DEFS,
        faculty,
        selfPrivileges: parseHodPrivileges(caller?.hod_privileges, Boolean(caller?.is_hod || ['HOD', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(role)))
      }
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/v1/monitoring/hod-privileges/:userId - Persist individual HOD extra privileges
router.put('/hod-privileges/:userId', authenticateToken, async (req, res, next) => {
  try {
    const role = normalizeRole(req.user.role);
    const caller = await dbGet(`SELECT organization_id, is_hod FROM users WHERE id = ?`, [req.user.id]);
    const canManage = ['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN', 'HOD'].includes(role) || Boolean(req.user.isHOD || caller?.is_hod);
    if (!canManage) {
      return res.status(403).json({ success: false, error: { message: 'Not authorized to manage HOD privileges.' } });
    }

    const target = await dbGet(`SELECT id, name, email, role, organization_id, department_id, is_hod, hod_privileges FROM users WHERE id = ?`, [req.params.userId]);
    if (!target) {
      return res.status(404).json({ success: false, error: { message: 'Faculty user not found.' } });
    }

    const callerOrgId = req.user.organizationId || caller?.organization_id || null;
    if (role !== 'SUPER_ADMIN' && (!callerOrgId || target.organization_id !== callerOrgId)) {
      return res.status(403).json({ success: false, error: { message: 'Cross-institution privilege modification denied.' } });
    }

    const currentPrivs = parseHodPrivileges(target.hod_privileges, true);
    const body = req.body || {};
    const nextIsHod = body.isHod !== undefined ? (body.isHod ? 1 : 0) : (target.is_hod ? 1 : 0);

    let nextPrivs = { ...currentPrivs };
    if (body.privileges && typeof body.privileges === 'object') {
      for (const def of HOD_PRIVILEGE_DEFS) {
        if (body.privileges[def.key] !== undefined) {
          nextPrivs[def.key] = Boolean(body.privileges[def.key]);
        }
      }
    } else if (body.key && typeof body.key === 'string' && HOD_PRIVILEGE_DEFS.some(d => d.key === body.key)) {
      nextPrivs[body.key] = Boolean(body.enabled);
    }

    await dbRun(
      `UPDATE users SET is_hod = ?, hod_privileges = ? WHERE id = ?`,
      [nextIsHod, JSON.stringify(nextPrivs), target.id]
    );

    res.json({
      success: true,
      data: {
        userId: target.id,
        isHod: Boolean(nextIsHod),
        privileges: nextPrivs,
        message: `Updated HOD privileges for ${target.name}.`
      }
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/monitoring/hod-overview - HOD Department Monitoring & Oversight (Read-only analytics)
router.get('/hod-overview', authenticateToken, async (req, res, next) => {
  try {
    const role = normalizeRole(req.user.role);
    const caller = await dbGet(`SELECT organization_id, department_id, is_hod, hod_department_id, hod_privileges FROM users WHERE id = ?`, [req.user.id]);
    const isAdminBypass = ['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(role);
    const isAuthorized = isAdminBypass || role === 'HOD' || Boolean(req.user.isHOD || caller?.is_hod);

    if (!isAuthorized) {
      return res.status(403).json({ success: false, error: { message: 'HOD or Administrator privileges required.' } });
    }

    const effectivePrivileges = isAdminBypass
      ? getDefaultHodPrivileges()
      : parseHodPrivileges(caller?.hod_privileges, true);

    const orgId = req.user.organizationId || caller?.organization_id || null;
    if (!orgId && role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: { message: 'No organization bound to this HOD account' } });
    }

    // Build clean conditional WHERE clauses (institution-wide for HOD across all teachers!)
    const tWhere = ["u.role IN ('TEACHER', 'CREATOR')"];
    const tParams = [];
    if (orgId) { tWhere.push('u.organization_id = ?'); tParams.push(orgId); }

    const sWhere = ['s.is_archived = 0'];
    const sParams = [];
    if (orgId) { sWhere.push('c.organization_id = ?'); sParams.push(orgId); }

    const aWhere = [];
    const aParams = [];
    if (orgId) { aWhere.push('a.organization_id = ?'); aParams.push(orgId); }
    const aWhereSQL = aWhere.length ? `WHERE ${aWhere.join(' AND ')}` : '';

    const pWhere = ["se.status = 'ACTIVE'"];
    const pParams = [];
    if (orgId) { pWhere.push('se.organization_id = ?'); pParams.push(orgId); }

    const evWhere = ["aa.evaluation_status = 'PENDING_REVIEW'"];
    const evParams = [];
    if (orgId) { evWhere.push('q.organization_id = ?'); evParams.push(orgId); }

    const qWhere = ["q.status != 'ARCHIVED'"];
    const qParams = [];
    if (orgId) { qWhere.push('q.organization_id = ?'); qParams.push(orgId); }

    const stuWhere = ["u.role = 'STUDENT'"];
    const stuParams = [];
    if (orgId) { stuWhere.push('u.organization_id = ?'); stuParams.push(orgId); }

    const [teachers, sections, assessments, sectionPerf, pendingEvaluations, orgQuizzes, orgStudents] = await Promise.all([
      dbAll(
        `SELECT u.id, u.name, u.email, u.designation,
                COUNT(DISTINCT q.id) as quiz_count,
                COUNT(DISTINCT a.id) as assignment_count
         FROM users u
         LEFT JOIN quizzes q ON q.creator_id = u.id AND COALESCE(q.workspace_scope, 'INSTITUTIONAL') = 'INSTITUTIONAL'
         LEFT JOIN assignments a ON a.teacher_id = u.id
         WHERE ${tWhere.join(' AND ')}
         GROUP BY u.id, u.name, u.email, u.designation
         ORDER BY quiz_count DESC`,
        tParams
      ),
      dbAll(
        `SELECT s.id, s.name as section_name, s.semester, c.name as class_name, d.name as department_name,
                COUNT(DISTINCT se.user_id) as student_count
         FROM sections s
         JOIN classes c ON s.class_id = c.id
         JOIN departments d ON c.department_id = d.id
         LEFT JOIN student_enrollments se ON se.section_id = s.id AND se.status = 'ACTIVE'
         WHERE ${sWhere.join(' AND ')}
         GROUP BY s.id, s.name, s.semester, c.name, d.name
         ORDER BY d.name, c.name, s.name`,
        sParams
      ),
      dbAll(
        `SELECT a.id, a.title, a.due_date, a.status, a.created_at, q.id as quiz_id, q.title as quiz_title, q.category as subject,
                u.name as teacher_name,
                COUNT(ar.id) as total_recipients,
                SUM(CASE WHEN ar.status IN ('SUBMITTED', 'LATE') THEN 1 ELSE 0 END) as submitted_count
         FROM assignments a
         JOIN quizzes q ON a.quiz_id = q.id
         JOIN users u ON a.teacher_id = u.id
         LEFT JOIN assignment_recipients ar ON ar.assignment_id = a.id
         ${aWhereSQL}
         GROUP BY a.id, a.title, a.due_date, a.status, a.created_at, q.id, q.title, q.category, u.name
         ORDER BY a.created_at DESC
         LIMIT 50`,
        aParams
      ),
      effectivePrivileges.compare_sections ? dbAll(
        `SELECT s.id as section_id, s.name as section_name, c.name as class_name,
                COUNT(qa.id) as attempts,
                ROUND(CAST(AVG(qa.score_percentage) AS numeric), 1) as avg_percentage
         FROM student_enrollments se
         JOIN sections s ON se.section_id = s.id
         JOIN classes c ON se.class_id = c.id
         LEFT JOIN quiz_attempts qa ON qa.user_id = se.user_id AND qa.status = 'COMPLETED' AND COALESCE(qa.workspace_scope, 'INSTITUTIONAL') = 'INSTITUTIONAL'
         WHERE ${pWhere.join(' AND ')}
         GROUP BY s.id, s.name, c.name`,
        pParams
      ) : Promise.resolve([]),
      effectivePrivileges.view_descriptive_evaluations ? dbGet(
        `SELECT COUNT(*) as pending_count
         FROM attempt_answers aa
         JOIN quiz_attempts qa ON aa.attempt_id = qa.id
         JOIN quizzes q ON qa.quiz_id = q.id
         WHERE ${evWhere.join(' AND ')}`,
        evParams
      ) : Promise.resolve({ pending_count: 0 }),
      effectivePrivileges.view_all_quizzes ? dbAll(
        `SELECT q.id, q.title, q.category as subject, q.status, q.delivery_mode, q.difficulty, q.created_at,
                u.name as creator_name,
                (SELECT COUNT(*) FROM questions qq WHERE qq.quiz_id = q.id) as question_count,
                (SELECT COUNT(*) FROM quiz_attempts qa WHERE qa.quiz_id = q.id AND qa.status = 'COMPLETED') as completed_attempts,
                (SELECT ROUND(CAST(AVG(qa.score_percentage) AS numeric), 1) FROM quiz_attempts qa WHERE qa.quiz_id = q.id AND qa.status = 'COMPLETED') as avg_score
         FROM quizzes q
         JOIN users u ON q.creator_id = u.id
         WHERE ${qWhere.join(' AND ')}
         ORDER BY q.created_at DESC
         LIMIT 100`,
        qParams
      ) : Promise.resolve([]),
      effectivePrivileges.view_all_student_insights ? dbAll(
        `SELECT u.id, u.name, u.email,
                se.roll_number, s.name as section_name, c.name as class_name,
                COUNT(DISTINCT qa.id) as completed_attempts,
                ROUND(CAST(AVG(CASE WHEN qa.status = 'COMPLETED' THEN qa.score_percentage ELSE NULL END) AS numeric), 1) as avg_score,
                SUM(CASE WHEN qa.status = 'COMPLETED' AND qa.is_passed = 1 THEN 1 ELSE 0 END) as passed_count
         FROM users u
         LEFT JOIN student_enrollments se ON se.user_id = u.id AND se.status = 'ACTIVE'
         LEFT JOIN sections s ON se.section_id = s.id
         LEFT JOIN classes c ON se.class_id = c.id
         LEFT JOIN quiz_attempts qa ON qa.user_id = u.id AND qa.status = 'COMPLETED'
         WHERE ${stuWhere.join(' AND ')}
         GROUP BY u.id, u.name, u.email, se.roll_number, s.name, c.name
         ORDER BY avg_score DESC, u.name ASC
         LIMIT 150`,
        stuParams
      ) : Promise.resolve([])
    ]);

    res.json({
      success: true,
      data: {
        teachers,
        sections,
        assessments,
        sectionPerformance: sectionPerf,
        pendingEvaluations: pendingEvaluations?.pending_count || 0,
        allQuizzes: orgQuizzes,
        studentInsights: orgStudents,
        effectivePrivileges
      }
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/monitoring/hod-faculty/:facultyId/quizzes - Drilldown: all quizzes by a faculty member
router.get('/hod-faculty/:facultyId/quizzes', authenticateToken, async (req, res, next) => {
  try {
    const role = normalizeRole(req.user.role);
    const caller = await dbGet(`SELECT organization_id, is_hod FROM users WHERE id = ?`, [req.user.id]);
    const isAuthorized = ['HOD', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(role) || Boolean(req.user.isHOD || caller?.is_hod);
    if (!isAuthorized) return res.status(403).json({ success: false, error: { message: 'HOD or Administrator privileges required.' } });

    const faculty = await dbGet(`SELECT id, name, email, role, designation, organization_id FROM users WHERE id = ?`, [req.params.facultyId]);
    if (!faculty) return res.status(404).json({ success: false, error: { message: 'Faculty not found.' } });

    const orgId = req.user.organizationId || caller?.organization_id || null;
    if (role !== 'SUPER_ADMIN' && orgId && faculty.organization_id !== orgId) {
      return res.status(403).json({ success: false, error: { message: 'Cross-institution access denied.' } });
    }

    const quizzes = await dbAll(
      `SELECT q.id, q.title, q.category as subject, q.status, q.delivery_mode, q.difficulty, q.created_at,
              (SELECT COUNT(*) FROM questions qq WHERE qq.quiz_id = q.id) as question_count,
              (SELECT COUNT(*) FROM quiz_attempts qa WHERE qa.quiz_id = q.id AND qa.status = 'COMPLETED') as completed_attempts,
              (SELECT ROUND(CAST(AVG(qa.score_percentage) AS numeric), 1) FROM quiz_attempts qa WHERE qa.quiz_id = q.id AND qa.status = 'COMPLETED') as avg_score
       FROM quizzes q
       WHERE q.creator_id = ? AND q.status != 'ARCHIVED'
       ORDER BY q.created_at DESC`,
      [faculty.id]
    );
    res.json({ success: true, data: { faculty, quizzes } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/monitoring/hod-quiz/:quizId/students - Drilldown: student performance for a quiz
router.get('/hod-quiz/:quizId/students', authenticateToken, async (req, res, next) => {
  try {
    const role = normalizeRole(req.user.role);
    const caller = await dbGet(`SELECT organization_id, is_hod FROM users WHERE id = ?`, [req.user.id]);
    const isAuthorized = ['HOD', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(role) || Boolean(req.user.isHOD || caller?.is_hod);
    if (!isAuthorized) return res.status(403).json({ success: false, error: { message: 'HOD or Administrator privileges required.' } });

    const quiz = await dbGet(
      `SELECT q.id, q.title, q.category as subject, q.organization_id, q.status, q.delivery_mode, u.name as creator_name
       FROM quizzes q JOIN users u ON q.creator_id = u.id WHERE q.id = ?`,
      [req.params.quizId]
    );
    if (!quiz) return res.status(404).json({ success: false, error: { message: 'Quiz not found.' } });

    const orgId = req.user.organizationId || caller?.organization_id || null;
    if (role !== 'SUPER_ADMIN' && orgId && quiz.organization_id && quiz.organization_id !== orgId) {
      return res.status(403).json({ success: false, error: { message: 'Cross-institution access denied.' } });
    }

    const attempts = await dbAll(
      `SELECT qa.id as attempt_id, qa.user_id as student_id, u.name as student_name, u.email as student_email,
              se.roll_number, s.name as section_name,
              qa.score, qa.max_score, qa.score_percentage, qa.is_passed,
              qa.correct_answers, qa.incorrect_answers, qa.unanswered_count,
              qa.time_taken_sec, qa.submitted_at
       FROM quiz_attempts qa
       JOIN users u ON qa.user_id = u.id
       LEFT JOIN student_enrollments se ON se.user_id = u.id AND se.status = 'ACTIVE'
       LEFT JOIN sections s ON se.section_id = s.id
       WHERE qa.quiz_id = ? AND qa.status = 'COMPLETED'
       ORDER BY qa.score_percentage DESC, qa.submitted_at DESC`,
      [quiz.id]
    );
    res.json({ success: true, data: { quiz, attempts } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/monitoring/hod-student/:studentId/attempts - Drilldown: quiz history for a student
router.get('/hod-student/:studentId/attempts', authenticateToken, async (req, res, next) => {
  try {
    const role = normalizeRole(req.user.role);
    const caller = await dbGet(`SELECT organization_id, is_hod FROM users WHERE id = ?`, [req.user.id]);
    const isAuthorized = ['HOD', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(role) || Boolean(req.user.isHOD || caller?.is_hod);
    if (!isAuthorized) return res.status(403).json({ success: false, error: { message: 'HOD or Administrator privileges required.' } });

    const student = await dbGet(
      `SELECT u.id, u.name, u.email, u.organization_id, se.roll_number, s.name as section_name, c.name as class_name
       FROM users u
       LEFT JOIN student_enrollments se ON se.user_id = u.id AND se.status = 'ACTIVE'
       LEFT JOIN sections s ON se.section_id = s.id
       LEFT JOIN classes c ON se.class_id = c.id
       WHERE u.id = ?`,
      [req.params.studentId]
    );
    if (!student) return res.status(404).json({ success: false, error: { message: 'Student not found.' } });

    const orgId = req.user.organizationId || caller?.organization_id || null;
    if (role !== 'SUPER_ADMIN' && orgId && student.organization_id !== orgId) {
      return res.status(403).json({ success: false, error: { message: 'Cross-institution access denied.' } });
    }

    const attempts = await dbAll(
      `SELECT qa.id as attempt_id, q.id as quiz_id, q.title as quiz_title, q.category as subject,
              u.name as teacher_name, qa.score, qa.max_score, qa.score_percentage, qa.is_passed,
              qa.time_taken_sec, qa.submitted_at
       FROM quiz_attempts qa
       JOIN quizzes q ON qa.quiz_id = q.id
       JOIN users u ON q.creator_id = u.id
       WHERE qa.user_id = ? AND qa.status = 'COMPLETED'
       ORDER BY qa.submitted_at DESC`,
      [student.id]
    );
    res.json({ success: true, data: { student, attempts } });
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
