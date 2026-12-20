const express = require('express');
const crypto = require('crypto');
const { dbGet, dbAll, dbRun } = require('../database');
const { authenticateToken, requireRole, normalizeRole } = require('../middleware/auth');

const router = express.Router();

function generateUUID() {
  return crypto.randomUUID();
}

/**
 * Helper: Resolve organization ID for user.
 * ORG_ADMIN must be explicitly bound to an organization.
 */
async function getEffectiveOrgId(req) {
  if (req.user.organization_id) return req.user.organization_id;
  const user = await dbGet(`SELECT organization_id FROM users WHERE id = ?`, [req.user.id]);
  if (user?.organization_id) return user.organization_id;

  if (normalizeRole(req.user.role) === 'ORG_ADMIN') {
    const err = new Error('Organization Admin account is not bound to an organization.');
    err.status = 403;
    err.code = 'ERR_FORBIDDEN';
    throw err;
  }

  return 'demo-org-uuid';
}

/**
 * Shared helper: resolves eligible students for any supported academic scope.
 * Supports ORG, DEPARTMENT, CLASS, SEMESTER, SECTION, MULTI_SECTION, INDIVIDUAL, COMBINED.
 */
async function resolveAssignmentRecipients({ orgId, scopeType, targetSections = [], targetStudents = [], targetFilters = {} }) {
  const recipientMap = new Map();
  const filters = targetFilters && typeof targetFilters === 'object' ? targetFilters : {};

  // 1. Hierarchical / Group resolution
  if (scopeType === 'ORG') {
    const orgStudents = await dbAll(`
      SELECT DISTINCT u.id AS user_id, se.section_id, u.name, u.email, se.roll_number
      FROM users u
      LEFT JOIN student_enrollments se ON u.id = se.user_id AND se.status = 'ACTIVE'
      WHERE u.organization_id = ? AND u.role IN ('STUDENT', 'LEARNER') AND u.approval_status = 'APPROVED'
    `, [orgId]);
    for (const row of orgStudents) {
      recipientMap.set(row.user_id, {
        studentId: row.user_id,
        sectionId: row.section_id || null,
        source: 'SECTION',
        name: row.name,
        email: row.email,
        rollNumber: row.roll_number || null
      });
    }
  } else if (['DEPARTMENT', 'CLASS', 'SEMESTER'].includes(scopeType) || filters.departmentId || filters.classId || filters.semester || filters.academicYearId) {
    const where = [`se.organization_id = ?`, `se.status = 'ACTIVE'`];
    const params = [orgId];

    if (filters.departmentId) {
      where.push(`se.department_id = ?`);
      params.push(filters.departmentId);
    }
    if (filters.classId) {
      where.push(`se.class_id = ?`);
      params.push(filters.classId);
    }
    if (filters.academicYearId) {
      where.push(`se.academic_year_id = ?`);
      params.push(filters.academicYearId);
    }
    if (filters.semester !== undefined && filters.semester !== null && filters.semester !== '') {
      where.push(`(se.semester = ? OR s.semester = ?)`);
      params.push(parseInt(filters.semester), parseInt(filters.semester));
    }

    const scopedStudents = await dbAll(`
      SELECT DISTINCT se.user_id, se.section_id, u.name, u.email, se.roll_number
      FROM student_enrollments se
      JOIN users u ON se.user_id = u.id
      LEFT JOIN sections s ON se.section_id = s.id
      WHERE ${where.join(' AND ')}
    `, params);

    for (const row of scopedStudents) {
      recipientMap.set(row.user_id, {
        studentId: row.user_id,
        sectionId: row.section_id || null,
        source: 'SECTION',
        name: row.name,
        email: row.email,
        rollNumber: row.roll_number || null
      });
    }
  }

  // 2. Explicit sections
  if (Array.isArray(targetSections) && targetSections.length > 0) {
    const placeholders = targetSections.map(() => '?').join(',');
    const sectionStudents = await dbAll(`
      SELECT se.user_id, se.section_id, u.name, u.email, se.roll_number
      FROM student_enrollments se
      JOIN users u ON se.user_id = u.id
      WHERE se.section_id IN (${placeholders}) AND se.status = 'ACTIVE'
    `, targetSections);

    for (const row of sectionStudents) {
      recipientMap.set(row.user_id, {
        studentId: row.user_id,
        sectionId: row.section_id,
        source: 'SECTION',
        name: row.name,
        email: row.email,
        rollNumber: row.roll_number || null
      });
    }
  }

  // 3. Individual students (scoped to org if orgId is present)
  if (Array.isArray(targetStudents) && targetStudents.length > 0) {
    const placeholders = targetStudents.map(() => '?').join(',');
    const indStudents = await dbAll(`
      SELECT u.id AS user_id, se.section_id, u.name, u.email, se.roll_number, u.organization_id
      FROM users u
      LEFT JOIN student_enrollments se ON u.id = se.user_id AND se.status = 'ACTIVE'
      WHERE u.id IN (${placeholders})
    `, targetStudents);

    for (const row of indStudents) {
      if (orgId && row.organization_id && row.organization_id !== orgId) continue;
      if (!recipientMap.has(row.user_id)) {
        recipientMap.set(row.user_id, {
          studentId: row.user_id,
          sectionId: row.section_id || null,
          source: 'INDIVIDUAL',
          name: row.name,
          email: row.email,
          rollNumber: row.roll_number || null
        });
      }
    }
  }

  return recipientMap;
}

// -------------------------------------------------------------
// POST /api/v1/assignments/preview-recipients - Live count & roster preview
// -------------------------------------------------------------
router.post('/preview-recipients', authenticateToken, requireRole(['TEACHER', 'CREATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const orgId = await getEffectiveOrgId(req);
    const scopeType = (req.body.scopeType || req.body.scope_type || 'SECTION').toUpperCase();
    const targetSections = req.body.targetSections || req.body.section_ids || req.body.target_sections || [];
    const targetStudents = req.body.targetStudents || req.body.student_ids || req.body.target_students || [];
    const targetFilters = req.body.targetFilters || req.body.target_filters || {};

    const recipientMap = await resolveAssignmentRecipients({
      orgId,
      scopeType,
      targetSections,
      targetStudents,
      targetFilters
    });

    const students = Array.from(recipientMap.values());
    res.json({
      success: true,
      data: {
        totalEligible: students.length,
        students: students.slice(0, 100)
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/assignments - Create and publish scoped assignment
// -------------------------------------------------------------
router.post('/', authenticateToken, requireRole(['TEACHER', 'CREATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const teacherId = req.user.id;
    const isOrgAdmin = ['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(req.user.role);
    const orgId = await getEffectiveOrgId(req);

    const quizId = req.body.quizId || req.body.quiz_id;
    const title = req.body.title;
    const instructions = req.body.instructions || '';
    const scopeType = (req.body.scopeType || req.body.scope_type || 'SECTION').toUpperCase();
    const targetSections = req.body.targetSections || req.body.section_ids || req.body.target_sections || [];
    const targetStudents = req.body.targetStudents || req.body.student_ids || req.body.target_students || [];
    const targetFilters = req.body.targetFilters || req.body.target_filters || {};
    const startDate = req.body.startDate || req.body.start_date || new Date().toISOString();
    const dueDate = req.body.dueDate || req.body.due_date || null;
    const allowLate = req.body.allowLate ?? req.body.allow_late ?? false;
    const timeLimitSec = req.body.timeLimitSec ?? req.body.time_limit_sec ?? 0;
    const maxAttempts = req.body.maxAttempts ?? req.body.max_attempts ?? 1;

    // Security check: Teacher must be approved by Organization Admin
    if (!isOrgAdmin) {
      const teacherUser = await dbGet(`SELECT approval_status FROM users WHERE id = ?`, [teacherId]);
      if (teacherUser && teacherUser.approval_status === 'PENDING') {
        return res.status(403).json({
          success: false,
          error: {
            code: 'ERR_TEACHER_PENDING_APPROVAL',
            message: 'Your teacher account is pending organization admin approval before you can create assignments.'
          }
        });
      }
    }

    if (!quizId || !title) {
      return res.status(400).json({
        success: false,
        error: { message: 'quizId and title are required' }
      });
    }

    // 1. Verify quiz exists and is published
    const quiz = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [quizId]);
    if (!quiz) {
      return res.status(404).json({ success: false, error: { message: 'Quiz not found' } });
    }
    if (quiz.status !== 'PUBLISHED') {
      return res.status(400).json({ success: false, error: { message: 'Quiz must be published before creating an assignment' } });
    }

    // 2. Subject-only authorization: any teacher can assign to any student/programme/section
    // within their college, for quizzes they authored or matching their assigned subject(s)
    if (!isOrgAdmin && quiz.creator_id !== teacherId) {
      const teacherSubjects = await dbAll(`
        SELECT DISTINCT LOWER(TRIM(sub.name)) AS subject_name
        FROM teacher_assignments ta
        JOIN subjects sub ON ta.subject_id = sub.id
        WHERE ta.teacher_id = ? AND ta.is_active = 1 AND sub.name IS NOT NULL AND TRIM(sub.name) != ''
      `, [teacherId]);

      if (teacherSubjects.length > 0) {
        const quizSubj = String(quiz.category || '').trim().toLowerCase();
        const allowed = teacherSubjects.some(ts =>
          quizSubj === ts.subject_name ||
          quizSubj.includes(ts.subject_name) ||
          ts.subject_name.includes(quizSubj)
        );
        if (!allowed) {
          return res.status(403).json({
            success: false,
            error: {
              code: 'ERR_FORBIDDEN_SUBJECT',
              message: `You can only assign quizzes of your assigned subject(s). Quiz subject "${quiz.category || 'General'}" is outside your teaching subject scope.`
            }
          });
        }
      }
    }

    // 3. Resolve eligible students & de-duplicate recipients
    const recipientMap = await resolveAssignmentRecipients({
      orgId,
      scopeType,
      targetSections,
      targetStudents,
      targetFilters
    });

    if (recipientMap.size === 0) {
      return res.status(400).json({
        success: false,
        error: { message: 'No eligible recipients found for the selected scope.' }
      });
    }

    // 4. Create Assignment record with unique invite code
    const assignmentId = generateUUID();
    const inviteCode = crypto.randomBytes(5).toString('hex').toUpperCase();
    await dbRun(`
      INSERT INTO assignments (
        id, organization_id, quiz_id, quiz_version, teacher_id, title, instructions,
        scope_type, target_sections, target_students, target_filters, invite_code,
        start_date, due_date, allow_late, time_limit_sec, max_attempts, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PUBLISHED')
    `, [
      assignmentId,
      orgId,
      quizId,
      quiz.published_version || quiz.version || 1,
      teacherId,
      title.trim(),
      instructions.trim(),
      scopeType,
      JSON.stringify(targetSections),
      JSON.stringify(targetStudents),
      JSON.stringify(targetFilters),
      inviteCode,
      startDate,
      dueDate || null,
      allowLate ? 1 : 0,
      timeLimitSec || quiz.time_limit_sec || 0,
      maxAttempts || 1
    ]);

    // 5. Create explicit de-duplicated recipient snapshot
    for (const recip of recipientMap.values()) {
      const recipId = generateUUID();
      await dbRun(`
        INSERT INTO assignment_recipients (
          id, assignment_id, student_id, section_id, source, status
        ) VALUES (?, ?, ?, ?, ?, 'ASSIGNED')
      `, [recipId, assignmentId, recip.studentId, recip.sectionId, recip.source]);
    }

    // 6. Notify all assigned students
    try {
      const { notifyUsers } = require('../services/notificationService');
      const studentIds = Array.from(recipientMap.keys());
      if (studentIds.length > 0) {
        await notifyUsers(studentIds, {
          title: 'New Assessment Assigned',
          message: `You have been assigned: "${title.trim()}". Check your dashboard to take it.`,
          type: 'ACTION_REQUIRED',
          linkUrl: '/student/quizzes'
        });
      }
    } catch (notifErr) {
      console.error('[Assignments] Failed to notify students:', notifErr);
    }

    const createdAssignment = await dbGet(`SELECT * FROM assignments WHERE id = ?`, [assignmentId]);

    res.status(201).json({
      success: true,
      data: {
        ...createdAssignment,
        id: assignmentId,
        assignment: createdAssignment,
        totalRecipients: recipientMap.size,
        recipient_count: recipientMap.size,
        message: `Assignment published successfully to ${recipientMap.size} student(s).`
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// GET /api/v1/assignments/my-assigned (Student view of assigned tests)
// -------------------------------------------------------------
router.get('/my-assigned', authenticateToken, async (req, res, next) => {
  try {
    const studentId = req.user.id;

    const assigned = await dbAll(`
      SELECT 
        ar.id AS recipient_id,
        ar.assignment_id,
        ar.status AS recipient_status,
        ar.score,
        ar.is_passed,
        ar.submitted_at,
        ar.attempt_id,
        a.title AS assignment_title,
        a.instructions,
        a.due_date,
        a.allow_late,
        a.time_limit_sec,
        a.max_attempts,
        a.created_at AS assigned_at,
        q.id AS quiz_id,
        q.title AS quiz_title,
        q.description AS quiz_description,
        q.category AS quiz_category,
        q.difficulty AS quiz_difficulty,
        q.start_at AS quiz_start_at,
        q.end_at AS quiz_end_at,
        q.result_visibility,
        q.results_published_at,
        (SELECT COUNT(*) FROM questions qu WHERE qu.quiz_id = q.id) AS question_count,
        (SELECT COALESCE(SUM(qu.marks), 0) FROM questions qu WHERE qu.quiz_id = q.id) AS total_marks,
        (SELECT COUNT(*) FROM quiz_attempts qa2 WHERE qa2.quiz_id = q.id AND qa2.user_id = ar.student_id AND qa2.status = 'COMPLETED') AS attempts_used,
        (SELECT qa3.id FROM quiz_attempts qa3 WHERE qa3.quiz_id = q.id AND qa3.user_id = ar.student_id AND qa3.status = 'IN_PROGRESS' ORDER BY qa3.started_at DESC LIMIT 1) AS in_progress_attempt_id,
        u.name AS teacher_name,
        qa.status AS attempt_status,
        qa.score_percentage,
        qa.warning_count,
        qa.is_flagged
      FROM assignment_recipients ar
      JOIN assignments a ON ar.assignment_id = a.id
      JOIN quizzes q ON a.quiz_id = q.id
      JOIN users u ON a.teacher_id = u.id
      LEFT JOIN quiz_attempts qa ON ar.attempt_id = qa.id
      WHERE ar.student_id = ? AND a.status = 'PUBLISHED'
        AND COALESCE(q.delivery_mode, 'ASSESSMENT') = 'ASSESSMENT'
      ORDER BY a.created_at DESC
    `, [studentId]);

    // Mark overdue if due date has passed and status is still ASSIGNED or STARTED
    const now = new Date();
    const enriched = assigned.map(item => {
      let currentStatus = item.recipient_status;
      if (item.due_date && new Date(item.due_date) < now && (currentStatus === 'ASSIGNED' || currentStatus === 'STARTED')) {
        currentStatus = 'OVERDUE';
      }
      const maxAtt = item.max_attempts || 1;
      const usedAtt = item.attempts_used || 0;
      const remainingAttempts = Math.max(0, maxAtt - usedAtt);
      const startTime = item.quiz_start_at || null;
      const isUpcoming = startTime ? new Date(startTime) > now : false;
      const resultsReleased = item.result_visibility === 'IMMEDIATE' ||
        (item.result_visibility === 'AFTER_DUE_DATE' && item.due_date && new Date(item.due_date) <= now) ||
        (item.result_visibility === 'MANUAL' && !!item.results_published_at) ||
        !item.result_visibility;

      return {
        ...item,
        id: item.assignment_id,
        status: currentStatus,
        isOverdue: item.due_date ? new Date(item.due_date) < now : false,
        isUpcoming,
        remainingAttempts,
        resultsReleased
      };
    });

    res.json({
      success: true,
      data: { assignments: enriched }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// GET /api/v1/assignments/teacher (Teacher view of their assignments)
// -------------------------------------------------------------
router.get('/teacher', authenticateToken, requireRole(['TEACHER', 'CREATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const teacherId = req.user.id;
    const isOrgAdmin = ['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(req.user.role);
    const orgId = await getEffectiveOrgId(req);

    let query = `
      SELECT a.*, q.title AS quiz_title, q.category AS quiz_category,
        u.name AS teacher_name,
        COUNT(ar.id) AS total_recipients,
        SUM(CASE WHEN ar.status = 'SUBMITTED' OR ar.status = 'LATE' THEN 1 ELSE 0 END) AS submitted_count,
        SUM(CASE WHEN ar.status = 'STARTED' THEN 1 ELSE 0 END) AS in_progress_count,
        SUM(CASE WHEN ar.status = 'ASSIGNED' THEN 1 ELSE 0 END) AS pending_count,
        AVG(CASE WHEN ar.score IS NOT NULL THEN ar.score ELSE NULL END) AS average_score
      FROM assignments a
      JOIN quizzes q ON a.quiz_id = q.id
      JOIN users u ON a.teacher_id = u.id
      LEFT JOIN assignment_recipients ar ON a.id = ar.assignment_id
    `;
    const params = [];

    if (isOrgAdmin) {
      query += ` WHERE a.organization_id = ?`;
      params.push(orgId);
    } else {
      query += ` WHERE a.teacher_id = ?`;
      params.push(teacherId);
    }

    query += ` GROUP BY a.id ORDER BY a.created_at DESC`;

    const assignments = await dbAll(query, params);

    res.json({
      success: true,
      data: { assignments }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// GET /api/v1/assignments/:id/recipients (Student-by-student drilldown)
// -------------------------------------------------------------
router.get('/:id/recipients', authenticateToken, requireRole(['TEACHER', 'CREATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { id } = req.params;
    const teacherId = req.user.id;
    const isOrgAdmin = ['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(req.user.role);

    const assignment = await dbGet(`SELECT * FROM assignments WHERE id = ?`, [id]);
    if (!assignment) {
      return res.status(404).json({ success: false, error: { message: 'Assignment not found' } });
    }

    if (!isOrgAdmin && assignment.teacher_id !== teacherId) {
      return res.status(403).json({ success: false, error: { message: 'Unauthorized' } });
    }

    const recipients = await dbAll(`
      SELECT 
        ar.*,
        ar.student_id AS user_id,
        u.name AS student_name,
        u.email AS student_email,
        se.roll_number,
        s.name AS section_name,
        qa.score_percentage,
        qa.time_taken_sec,
        qa.warning_count,
        qa.is_flagged,
        qa.flag_reason
      FROM assignment_recipients ar
      JOIN users u ON ar.student_id = u.id
      LEFT JOIN student_enrollments se ON ar.student_id = se.user_id AND se.status = 'ACTIVE'
      LEFT JOIN sections s ON ar.section_id = s.id
      LEFT JOIN quiz_attempts qa ON ar.attempt_id = qa.id
      WHERE ar.assignment_id = ?
      ORDER BY s.name ASC, se.roll_number ASC, u.name ASC
    `, [id]);

    res.json({
      success: true,
      data: {
        assignment,
        recipients,
        totalRecipients: recipients.length
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// GET /api/v1/assignments/invite/:code - Validate unique invite link
// -------------------------------------------------------------
router.get('/invite/:code', authenticateToken, async (req, res, next) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!code) {
      return res.status(400).json({ success: false, error: { code: 'ERR_VALIDATION', message: 'Invite code is required' } });
    }

    const assignment = await dbGet(`
      SELECT a.*, q.title AS quiz_title, q.category AS quiz_category, q.time_limit_sec AS quiz_time_limit,
             u.name AS teacher_name
      FROM assignments a
      JOIN quizzes q ON a.quiz_id = q.id
      JOIN users u ON a.teacher_id = u.id
      WHERE UPPER(a.invite_code) = ? AND a.status = 'PUBLISHED'
    `, [code]);

    if (!assignment) {
      return res.status(404).json({ success: false, error: { code: 'ERR_NOT_FOUND', message: 'Invalid or expired assignment invitation link.' } });
    }

    const callerRole = normalizeRole(req.user.role);
    if (callerRole === 'STUDENT') {
      const student = await dbGet(`SELECT organization_id FROM users WHERE id = ?`, [req.user.id]);
      if (assignment.organization_id && student?.organization_id && student.organization_id !== assignment.organization_id) {
        return res.status(403).json({ success: false, error: { code: 'ERR_FORBIDDEN', message: 'Access denied: this invitation belongs to a different organization.' } });
      }
      const recipient = await dbGet(
        `SELECT id, status FROM assignment_recipients WHERE assignment_id = ? AND student_id = ?`,
        [assignment.id, req.user.id]
      );
      if (!recipient) {
        return res.status(403).json({ success: false, error: { code: 'ERR_FORBIDDEN', message: 'Access denied: you are not an eligible participant for this assignment.' } });
      }
    }

    return res.json({
      success: true,
      data: {
        assignment: {
          id: assignment.id,
          quizId: assignment.quiz_id,
          title: assignment.title,
          quizTitle: assignment.quiz_title,
          quizCategory: assignment.quiz_category,
          teacherName: assignment.teacher_name,
          startDate: assignment.start_date,
          dueDate: assignment.due_date,
          timeLimitSec: assignment.time_limit_sec || assignment.quiz_time_limit || 0,
          maxAttempts: assignment.max_attempts,
          inviteCode: assignment.invite_code
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
