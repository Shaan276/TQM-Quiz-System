const express = require('express');
const crypto = require('crypto');
const { dbGet, dbAll, dbRun } = require('../database');
const { authenticateToken, normalizeRole } = require('../middleware/auth');
const { createNotification } = require('../services/notificationService');

const router = express.Router();

const VALID_TYPES = ['QUESTION_CLARIFICATION', 'REPORT_QUESTION', 'TOPIC_EXPLANATION', 'OTHER_ACADEMIC'];
const VALID_STATUSES = ['PENDING', 'UNDER_REVIEW', 'AWAITING_STUDENT', 'RESPONDED', 'RESOLVED', 'REJECTED'];
const VALID_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

function generateUUID() {
  return crypto.randomUUID();
}

function makeRequestCode() {
  return `REQ-${Math.floor(100000 + Math.random() * 900000)}`;
}

async function resolveStudentContext(userId, orgId) {
  const enrollment = await dbGet(
    `SELECT se.organization_id, se.department_id, se.class_id, se.section_id
     FROM student_enrollments se
     WHERE se.user_id = ? AND se.status = 'ACTIVE'
     ORDER BY se.updated_at DESC LIMIT 1`,
    [userId]
  );
  if (enrollment) return enrollment;
  const u = await dbGet(`SELECT organization_id, department_id FROM users WHERE id = ?`, [userId]);
  return {
    organization_id: orgId || u?.organization_id || null,
    department_id: u?.department_id || null,
    class_id: null,
    section_id: null
  };
}

async function canTeacherAccessRequest(reqUser, requestRow, includeHodDept = true) {
  const role = normalizeRole(reqUser.role);
  if (role === 'SUPER_ADMIN' || role === 'ADMIN') return true;
  if (role === 'ORG_ADMIN') {
    return !reqUser.organizationId || !requestRow.organization_id || reqUser.organizationId === requestRow.organization_id;
  }
  if (role === 'TEACHER' || role === 'CREATOR' || role === 'HOD' || role === 'EVALUATOR') {
    if (reqUser.organizationId && requestRow.organization_id && reqUser.organizationId !== requestRow.organization_id) {
      return false;
    }
    if (requestRow.assigned_teacher_id === reqUser.id) return true;
    if (requestRow.quiz_id) {
      const q = await dbGet(`SELECT creator_id FROM quizzes WHERE id = ?`, [requestRow.quiz_id]);
      if (q && q.creator_id === reqUser.id) return true;
    }
    if (includeHodDept && reqUser.isHOD && reqUser.hodDepartmentId && requestRow.department_id === reqUser.hodDepartmentId) {
      return true;
    }
  }
  return false;
}

// -------------------------------------------------------------
// 1. GET /api/v1/requests/meta - Eligible assessments, subjects, topics, and safe questions
// -------------------------------------------------------------
router.get('/meta', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const wsScope = (req.user.workspaceType || 'INSTITUTIONAL').toUpperCase();
    let orgId = req.user.organizationId || null;
    if (!orgId && wsScope !== 'INDIVIDUAL') {
      const enr = await dbGet(
        `SELECT organization_id FROM student_enrollments WHERE user_id = ? AND status = 'ACTIVE' ORDER BY created_at DESC LIMIT 1`,
        [userId]
      );
      if (enr?.organization_id) orgId = enr.organization_id;
    }
    const { quizId } = req.query;

    // Eligible published assessments for this workspace/org
    let assessments = [];
    if (wsScope === 'INDIVIDUAL') {
      assessments = await dbAll(
        `SELECT q.id, q.title, q.category as subject, q.creator_id, u.name as teacher_name, q.updated_at
         FROM quizzes q
         JOIN users u ON q.creator_id = u.id
         WHERE q.status = 'PUBLISHED' AND UPPER(COALESCE(q.workspace_scope, 'INSTITUTIONAL')) = 'INDIVIDUAL'
         ORDER BY q.updated_at DESC LIMIT 50`
      );
    } else if (orgId) {
      assessments = await dbAll(
        `SELECT DISTINCT q.id, q.title, q.category as subject, q.creator_id, u.name as teacher_name, q.updated_at
         FROM quizzes q
         JOIN users u ON q.creator_id = u.id
         LEFT JOIN assignments a ON a.quiz_id = q.id AND a.status = 'PUBLISHED'
         LEFT JOIN assignment_recipients ar ON ar.assignment_id = a.id AND ar.student_id = ?
         WHERE q.status = 'PUBLISHED'
           AND (
             ar.id IS NOT NULL
             OR (
               UPPER(COALESCE(q.workspace_scope, 'INSTITUTIONAL')) = 'INSTITUTIONAL'
               AND q.organization_id = ?
             )
             OR q.creator_id = ?
           )
         ORDER BY q.updated_at DESC LIMIT 100`,
        [userId, orgId, userId]
      );
    } else {
      assessments = await dbAll(
        `SELECT DISTINCT q.id, q.title, q.category as subject, q.creator_id, u.name as teacher_name, q.updated_at
         FROM quizzes q
         JOIN users u ON q.creator_id = u.id
         LEFT JOIN assignments a ON a.quiz_id = q.id AND a.status = 'PUBLISHED'
         LEFT JOIN assignment_recipients ar ON ar.assignment_id = a.id AND ar.student_id = ?
         WHERE q.status = 'PUBLISHED'
           AND (ar.id IS NOT NULL OR q.creator_id = ?)
         ORDER BY q.updated_at DESC LIMIT 100`,
        [userId, userId]
      );
    }

    // Subjects & Topics from institution subjects + quizzes + question_bank
    const subjectRows = orgId
      ? await dbAll(`SELECT DISTINCT name FROM subjects WHERE organization_id = ? ORDER BY name ASC`, [orgId])
      : [];
    const quizSubjects = await dbAll(
      `SELECT DISTINCT category as name FROM quizzes WHERE category IS NOT NULL AND TRIM(category) != '' AND (organization_id = ? OR organization_id IS NULL)`,
      [orgId || '']
    );
    const bankTopics = await dbAll(
      `SELECT DISTINCT category as subject, topic FROM question_bank WHERE topic IS NOT NULL AND TRIM(topic) != ''`
    );

    const subjectSet = new Set([
      ...subjectRows.map(s => s.name),
      ...quizSubjects.map(s => s.name),
      ...bankTopics.map(b => b.subject).filter(Boolean)
    ]);

    let questions = [];
    if (quizId) {
      const qCheck = await dbGet(
        `SELECT id, organization_id, workspace_scope FROM quizzes WHERE id = ?`,
        [quizId]
      );
      if (qCheck && (!orgId || !qCheck.organization_id || qCheck.organization_id === orgId)) {
        const rawQs = await dbAll(
          `SELECT id, sort_order, question_text, question_type, marks
           FROM questions
           WHERE quiz_id = ?
           ORDER BY sort_order ASC`,
          [quizId]
        );
        for (const item of rawQs) {
          const opts = await dbAll(
            `SELECT id, option_key, option_text, sort_order
             FROM question_options
             WHERE question_id = ?
             ORDER BY sort_order ASC`,
            [item.id]
          );
          questions.push({ ...item, options: opts });
        }
      }
    }

    res.json({
      success: true,
      data: {
        assessments,
        subjects: Array.from(subjectSet).sort(),
        topics: bankTopics,
        questions
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 2. POST /api/v1/requests - Submit a new academic request (4 types)
// -------------------------------------------------------------
router.post('/', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const wsScope = (req.user.workspaceType || 'INSTITUTIONAL').toUpperCase();
    const {
      requestType = 'QUESTION_CLARIFICATION',
      quizId = null,
      questionId = null,
      subject = '',
      topic = '',
      issueCategory = '',
      title = '',
      description = '',
      priority = 'MEDIUM',
      attachment = null
    } = req.body || {};

    const cleanType = String(requestType).toUpperCase();
    if (!VALID_TYPES.includes(cleanType)) {
      return res.status(400).json({ success: false, error: { message: 'Invalid request type.' } });
    }
    if (!description || !String(description).trim()) {
      return res.status(400).json({ success: false, error: { message: 'Description is required.' } });
    }
    if ((cleanType === 'QUESTION_CLARIFICATION' || cleanType === 'REPORT_QUESTION') && (!quizId || !questionId)) {
      return res.status(400).json({ success: false, error: { message: 'Assessment and question are required.' } });
    }
    if (cleanType === 'REPORT_QUESTION' && !String(issueCategory).trim()) {
      return res.status(400).json({ success: false, error: { message: 'Issue category is required when reporting a question.' } });
    }
    if (cleanType === 'TOPIC_EXPLANATION' && (!String(subject).trim() || !String(topic).trim())) {
      return res.status(400).json({ success: false, error: { message: 'Subject and topic are required for topic explanation requests.' } });
    }
    if (cleanType === 'OTHER_ACADEMIC' && !String(title).trim()) {
      return res.status(400).json({ success: false, error: { message: 'Request title is required.' } });
    }

    const cleanPriority = VALID_PRIORITIES.includes(String(priority).toUpperCase())
      ? String(priority).toUpperCase()
      : (cleanType === 'REPORT_QUESTION' ? 'HIGH' : 'MEDIUM');

    const ctx = await resolveStudentContext(userId, req.user.organizationId);
    let assignedTeacherId = null;
    let resolvedSubject = String(subject || '').trim();
    let quizTitle = '';

    if (quizId) {
      const quiz = await dbGet(`SELECT id, title, category, creator_id, organization_id FROM quizzes WHERE id = ?`, [quizId]);
      if (!quiz) {
        return res.status(404).json({ success: false, error: { message: 'Selected assessment not found.' } });
      }
      if (wsScope === 'INSTITUTIONAL' && ctx.organization_id && quiz.organization_id && ctx.organization_id !== quiz.organization_id) {
        return res.status(403).json({ success: false, error: { message: 'Cannot submit a request for an assessment from another institution.' } });
      }
      assignedTeacherId = quiz.creator_id;
      quizTitle = quiz.title;
      if (!resolvedSubject) resolvedSubject = quiz.category || 'General';
    }

    if (!assignedTeacherId && ctx.department_id) {
      const ta = await dbGet(
        `SELECT teacher_id FROM teacher_assignments WHERE department_id = ? AND is_active = 1 LIMIT 1`,
        [ctx.department_id]
      );
      assignedTeacherId = ta?.teacher_id || null;
    }

    // Group duplicate reports on the same question + issue category
    let issueGroupId = null;
    if (cleanType === 'REPORT_QUESTION' && quizId && questionId) {
      const cat = String(issueCategory).trim();
      const existingGroup = await dbGet(
        `SELECT id, report_count FROM question_issue_groups WHERE quiz_id = ? AND question_id = ? AND issue_category = ?`,
        [quizId, questionId, cat]
      );
      if (existingGroup) {
        issueGroupId = existingGroup.id;
        await dbRun(
          `UPDATE question_issue_groups SET report_count = report_count + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [issueGroupId]
        );
      } else {
        issueGroupId = generateUUID();
        await dbRun(
          `INSERT INTO question_issue_groups (id, quiz_id, question_id, issue_category, report_count)
           VALUES (?, ?, ?, ?, 1)`,
          [issueGroupId, quizId, questionId, cat]
        );
      }
    }

    const reqId = generateUUID();
    const requestCode = makeRequestCode();
    const cleanTitle = String(title || '').trim() || (
      cleanType === 'QUESTION_CLARIFICATION' ? `Clarification: ${quizTitle || 'Question'}` :
      cleanType === 'REPORT_QUESTION' ? `Report: ${issueCategory}` :
      cleanType === 'TOPIC_EXPLANATION' ? `Topic: ${topic}` :
      'Academic Request'
    );

    await dbRun(
      `INSERT INTO academic_requests (
        id, request_code, request_type, workspace_scope, organization_id, department_id, class_id, section_id,
        student_id, assigned_teacher_id, quiz_id, question_id, subject, topic, issue_category,
        title, description, priority, status, question_issue_group_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
      [
        reqId,
        requestCode,
        cleanType,
        wsScope,
        ctx.organization_id || null,
        ctx.department_id || null,
        ctx.class_id || null,
        ctx.section_id || null,
        userId,
        assignedTeacherId,
        quizId || null,
        questionId || null,
        resolvedSubject || null,
        String(topic || '').trim() || null,
        String(issueCategory || '').trim() || null,
        cleanTitle,
        String(description).trim(),
        cleanPriority,
        issueGroupId
      ]
    );

    await dbRun(
      `INSERT INTO request_status_history (id, request_id, from_status, to_status, actor_id, note)
       VALUES (?, ?, NULL, 'PENDING', ?, 'Request submitted by student')`,
      [generateUUID(), reqId, userId]
    );

    if (attachment && attachment.dataUrl && attachment.fileName) {
      await dbRun(
        `INSERT INTO request_attachments (id, request_id, file_name, mime_type, data_url, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [generateUUID(), reqId, String(attachment.fileName).slice(0, 120), String(attachment.mimeType || 'application/octet-stream'), String(attachment.dataUrl), userId]
      );
    }

    // Notifications
    await createNotification({
      userId,
      title: `Request Submitted (${requestCode})`,
      message: `Your ${cleanType.replace(/_/g, ' ').toLowerCase()} "${cleanTitle}" has been submitted.`,
      type: 'SUCCESS',
      linkUrl: '/#questions-requests'
    });

    if (assignedTeacherId) {
      await createNotification({
        userId: assignedTeacherId,
        title: `New Student Request (${requestCode})`,
        message: `${req.user.name} submitted: ${cleanTitle}`,
        type: 'ACTION_REQUIRED',
        linkUrl: '/#questions-requests'
      });
    }

    res.status(201).json({
      success: true,
      data: {
        id: reqId,
        requestCode,
        status: 'PENDING',
        message: 'Request submitted successfully.'
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 3. GET /api/v1/requests/my - Student's own requests
// -------------------------------------------------------------
router.get('/my', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const wsScope = (req.user.workspaceType || 'INSTITUTIONAL').toUpperCase();
    const { status = 'ALL', requestType = 'ALL', search = '' } = req.query;

    const rows = await dbAll(
      `SELECT ar.*,
              q.title as quiz_title,
              qu.question_text,
              qu.question_type,
              t.name as teacher_name
       FROM academic_requests ar
       LEFT JOIN quizzes q ON ar.quiz_id = q.id
       LEFT JOIN questions qu ON ar.question_id = qu.id
       LEFT JOIN users t ON ar.assigned_teacher_id = t.id
       WHERE ar.student_id = ? AND ar.workspace_scope = ?
       ORDER BY ar.updated_at DESC, ar.created_at DESC`,
      [userId, wsScope]
    );

    const summary = {
      total: rows.length,
      pending: rows.filter(r => ['PENDING', 'UNDER_REVIEW', 'AWAITING_STUDENT'].includes(r.status)).length,
      resolved: rows.filter(r => r.status === 'RESOLVED').length
    };

    const qLower = String(search || '').trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (status !== 'ALL' && r.status !== status) return false;
      if (requestType !== 'ALL' && r.request_type !== requestType) return false;
      if (qLower) {
        const hay = `${r.request_code} ${r.title} ${r.subject || ''} ${r.topic || ''} ${r.quiz_title || ''} ${r.description}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });

    res.json({ success: true, data: { summary, requests: filtered } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 4. GET /api/v1/requests/teacher - Teacher (+ HOD department scope) request dashboard
// -------------------------------------------------------------
router.get('/teacher', authenticateToken, async (req, res, next) => {
  try {
    const role = normalizeRole(req.user.role);
    const isAllowed = ['TEACHER', 'CREATOR', 'HOD', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(role) || Boolean(req.user.isHOD);
    if (!isAllowed) {
      return res.status(403).json({ success: false, error: { message: 'Teacher or HOD authorization required.' } });
    }

    const wsScope = (req.user.workspaceType || 'INSTITUTIONAL').toUpperCase();
    const orgId = req.user.organizationId || null;
    const {
      requestType = 'ALL',
      status = 'ALL',
      subject = 'ALL',
      quizId = 'ALL',
      priority = 'ALL',
      search = '',
      departmentScope = 'false'
    } = req.query;

    const wantDeptScope = departmentScope === 'true' && Boolean(req.user.isHOD && req.user.hodDepartmentId);

    let whereClause = `WHERE ar.workspace_scope = ?`;
    const params = [wsScope];

    if (role === 'SUPER_ADMIN' || role === 'ADMIN') {
      // Global access
    } else if (role === 'ORG_ADMIN') {
      if (orgId) {
        whereClause += ` AND ar.organization_id = ?`;
        params.push(orgId);
      }
    } else {
      if (orgId) {
        whereClause += ` AND (ar.organization_id IS NULL OR ar.organization_id = ?)`;
        params.push(orgId);
      }
      if (wantDeptScope) {
        whereClause += ` AND (ar.department_id = ? OR ar.assigned_teacher_id = ? OR q.creator_id = ?)`;
        params.push(req.user.hodDepartmentId, req.user.id, req.user.id);
      } else {
        whereClause += ` AND (ar.assigned_teacher_id = ? OR q.creator_id = ?)`;
        params.push(req.user.id, req.user.id);
      }
    }

    const rows = await dbAll(
      `SELECT ar.*,
              s.name as student_name,
              COALESCE(s.student_id, se.roll_number) as student_identifier,
              d.name as department_name,
              c.name as class_name,
              sec.name as section_name,
              q.title as quiz_title,
              qu.question_text,
              qu.question_type,
              qig.report_count as group_report_count,
              qig.teacher_resolution_status as group_resolution_status,
              qig.flagged_for_reevaluation as group_flagged
       FROM academic_requests ar
       JOIN users s ON ar.student_id = s.id
       LEFT JOIN student_enrollments se ON se.user_id = s.id AND se.status = 'ACTIVE'
       LEFT JOIN departments d ON COALESCE(ar.department_id, se.department_id) = d.id
       LEFT JOIN classes c ON COALESCE(ar.class_id, se.class_id) = c.id
       LEFT JOIN sections sec ON COALESCE(ar.section_id, se.section_id) = sec.id
       LEFT JOIN quizzes q ON ar.quiz_id = q.id
       LEFT JOIN questions qu ON ar.question_id = qu.id
       LEFT JOIN question_issue_groups qig ON ar.question_issue_group_id = qig.id
       ${whereClause}
       ORDER BY ar.created_at DESC`,
      params
    );

    const summary = {
      total: rows.length,
      pending: rows.filter(r => r.status === 'PENDING').length,
      underReview: rows.filter(r => r.status === 'UNDER_REVIEW').length,
      awaitingStudent: rows.filter(r => r.status === 'AWAITING_STUDENT').length,
      responded: rows.filter(r => r.status === 'RESPONDED').length,
      resolved: rows.filter(r => r.status === 'RESOLVED').length,
      rejected: rows.filter(r => r.status === 'REJECTED').length
    };

    const qLower = String(search || '').trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (requestType !== 'ALL' && r.request_type !== requestType) return false;
      if (status !== 'ALL' && r.status !== status) return false;
      if (subject !== 'ALL' && (r.subject || '') !== subject) return false;
      if (quizId !== 'ALL' && (r.quiz_id || '') !== quizId) return false;
      if (priority !== 'ALL' && r.priority !== priority) return false;
      if (qLower) {
        const hay = `${r.request_code} ${r.student_name} ${r.student_identifier || ''} ${r.title} ${r.topic || ''} ${r.question_text || ''} ${r.quiz_title || ''}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });

    // Grouped Topic Explanation Requests
    const topicMap = new Map();
    for (const r of rows.filter(x => x.request_type === 'TOPIC_EXPLANATION')) {
      const subj = r.subject || 'General';
      const top = r.topic || 'General Topic';
      const key = `${subj}::${top}`;
      if (!topicMap.has(key)) {
        topicMap.set(key, {
          key,
          subject: subj,
          topic: top,
          requestCount: 0,
          openCount: 0,
          sections: {},
          assessments: new Set(),
          requests: []
        });
      }
      const g = topicMap.get(key);
      g.requestCount++;
      if (!['RESOLVED', 'REJECTED'].includes(r.status)) g.openCount++;
      const secName = r.section_name || 'Unassigned';
      g.sections[secName] = (g.sections[secName] || 0) + 1;
      if (r.quiz_title) g.assessments.add(r.quiz_title);
      g.requests.push({
        id: r.id,
        request_code: r.request_code,
        student_name: r.student_name,
        section_name: secName,
        description: r.description,
        status: r.status,
        created_at: r.created_at
      });
    }
    const topicGroups = Array.from(topicMap.values())
      .map(g => ({ ...g, assessments: Array.from(g.assessments) }))
      .sort((a, b) => b.requestCount - a.requestCount);

    // Grouped Reported Questions
    const reportMap = new Map();
    for (const r of rows.filter(x => x.request_type === 'REPORT_QUESTION')) {
      const key = r.question_issue_group_id || `${r.quiz_id}::${r.question_id}::${r.issue_category}`;
      if (!reportMap.has(key)) {
        reportMap.set(key, {
          groupId: r.question_issue_group_id,
          quiz_id: r.quiz_id,
          quiz_title: r.quiz_title,
          question_id: r.question_id,
          question_text: r.question_text,
          issue_category: r.issue_category,
          reportCount: r.group_report_count || 0,
          resolutionStatus: r.group_resolution_status || 'OPEN',
          flaggedForReevaluation: Boolean(r.group_flagged),
          reports: []
        });
      }
      const rg = reportMap.get(key);
      rg.reports.push(r);
      if (rg.reportCount < rg.reports.length) rg.reportCount = rg.reports.length;
    }

    res.json({
      success: true,
      data: {
        summary,
        requests: filtered,
        topicGroups,
        reportedQuestionGroups: Array.from(reportMap.values()),
        isHOD: Boolean(req.user.isHOD),
        hodDepartmentId: req.user.hodDepartmentId || null
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 5. GET /api/v1/requests/:id - Request detail + conversation + timeline
// -------------------------------------------------------------
router.get('/:id', authenticateToken, async (req, res, next) => {
  try {
    const requestRow = await dbGet(
      `SELECT ar.*,
              s.name as student_name,
              COALESCE(s.student_id, se.roll_number) as student_identifier,
              d.name as department_name,
              c.name as class_name,
              sec.name as section_name,
              t.name as teacher_name,
              q.title as quiz_title,
              q.result_visibility,
              qu.question_text,
              qu.question_type,
              qu.marks as question_marks
       FROM academic_requests ar
       JOIN users s ON ar.student_id = s.id
       LEFT JOIN student_enrollments se ON se.user_id = s.id AND se.status = 'ACTIVE'
       LEFT JOIN departments d ON COALESCE(ar.department_id, se.department_id) = d.id
       LEFT JOIN classes c ON COALESCE(ar.class_id, se.class_id) = c.id
       LEFT JOIN sections sec ON COALESCE(ar.section_id, se.section_id) = sec.id
       LEFT JOIN users t ON ar.assigned_teacher_id = t.id
       LEFT JOIN quizzes q ON ar.quiz_id = q.id
       LEFT JOIN questions qu ON ar.question_id = qu.id
       WHERE ar.id = ?`,
      [req.params.id]
    );

    if (!requestRow) {
      return res.status(404).json({ success: false, error: { message: 'Request not found.' } });
    }

    const isOwner = requestRow.student_id === req.user.id;
    const isTeacherAuth = await canTeacherAccessRequest(req.user, requestRow, true);
    if (!isOwner && !isTeacherAuth) {
      return res.status(403).json({ success: false, error: { message: 'Unauthorized to view this request.' } });
    }

    const messages = await dbAll(
      `SELECT rm.*, u.name as sender_name
       FROM request_messages rm
       JOIN users u ON rm.sender_id = u.id
       WHERE rm.request_id = ?
       ORDER BY rm.created_at ASC`,
      [requestRow.id]
    );

    const attachments = await dbAll(
      `SELECT id, message_id, file_name, mime_type, data_url, created_at
       FROM request_attachments
       WHERE request_id = ?
       ORDER BY created_at ASC`,
      [requestRow.id]
    );

    const statusHistory = await dbAll(
      `SELECT rsh.*, u.name as actor_name
       FROM request_status_history rsh
       JOIN users u ON rsh.actor_id = u.id
       WHERE rsh.request_id = ?
       ORDER BY rsh.created_at ASC`,
      [requestRow.id]
    );

    let questionOptions = [];
    if (requestRow.question_id) {
      const cols = isTeacherAuth ? `id, option_key, option_text, is_correct, sort_order` : `id, option_key, option_text, sort_order`;
      questionOptions = await dbAll(
        `SELECT ${cols} FROM question_options WHERE question_id = ? ORDER BY sort_order ASC`,
        [requestRow.question_id]
      );
    }

    let issueGroup = null;
    if (requestRow.question_issue_group_id) {
      issueGroup = await dbGet(`SELECT * FROM question_issue_groups WHERE id = ?`, [requestRow.question_issue_group_id]);
    }

    res.json({
      success: true,
      data: {
        request: requestRow,
        messages,
        attachments,
        statusHistory,
        questionOptions,
        issueGroup
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 6. POST /api/v1/requests/:id/messages - Conversation reply / reopen
// -------------------------------------------------------------
router.post('/:id/messages', authenticateToken, async (req, res, next) => {
  try {
    const { message, isSharedClarification = false, reopen = false, attachment = null } = req.body || {};
    if (!message || !String(message).trim()) {
      return res.status(400).json({ success: false, error: { message: 'Message text is required.' } });
    }

    const requestRow = await dbGet(`SELECT * FROM academic_requests WHERE id = ?`, [req.params.id]);
    if (!requestRow) {
      return res.status(404).json({ success: false, error: { message: 'Request not found.' } });
    }

    const isOwner = requestRow.student_id === req.user.id;
    const isTeacherAuth = await canTeacherAccessRequest(req.user, requestRow, true);
    if (!isOwner && !isTeacherAuth) {
      return res.status(403).json({ success: false, error: { message: 'Unauthorized to reply to this request.' } });
    }

    const senderRole = isTeacherAuth ? 'TEACHER' : 'STUDENT';
    const msgId = generateUUID();

    await dbRun(
      `INSERT INTO request_messages (id, request_id, sender_id, sender_role, message, is_shared_clarification)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [msgId, requestRow.id, req.user.id, senderRole, String(message).trim(), isTeacherAuth && isSharedClarification ? 1 : 0]
    );

    if (attachment && attachment.dataUrl && attachment.fileName) {
      await dbRun(
        `INSERT INTO request_attachments (id, request_id, message_id, file_name, mime_type, data_url, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [generateUUID(), requestRow.id, msgId, String(attachment.fileName).slice(0, 120), String(attachment.mimeType || 'application/octet-stream'), String(attachment.dataUrl), req.user.id]
      );
    }

    let nextStatus = requestRow.status;
    if (isOwner && reopen && requestRow.status === 'RESOLVED') {
      nextStatus = 'PENDING';
    } else if (isOwner && ['AWAITING_STUDENT', 'RESPONDED'].includes(requestRow.status)) {
      nextStatus = 'UNDER_REVIEW';
    } else if (isTeacherAuth && ['PENDING', 'UNDER_REVIEW', 'AWAITING_STUDENT'].includes(requestRow.status)) {
      nextStatus = 'RESPONDED';
    }

    if (nextStatus !== requestRow.status) {
      await dbRun(
        `UPDATE academic_requests SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [nextStatus, requestRow.id]
      );
      await dbRun(
        `INSERT INTO request_status_history (id, request_id, from_status, to_status, actor_id, note)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [generateUUID(), requestRow.id, requestRow.status, nextStatus, req.user.id, reopen ? 'Student requested reopen' : 'Reply posted']
      );
    } else {
      await dbRun(`UPDATE academic_requests SET updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [requestRow.id]);
    }

    if (isTeacherAuth) {
      await createNotification({
        userId: requestRow.student_id,
        title: `Teacher Responded (${requestRow.request_code})`,
        message: `${req.user.name} replied to "${requestRow.title}".`,
        type: 'INFO',
        linkUrl: '/#questions-requests'
      });

      if (isSharedClarification && requestRow.quiz_id) {
        const recipients = await dbAll(
          `SELECT DISTINCT ar.student_id
           FROM assignment_recipients ar
           JOIN assignments a ON ar.assignment_id = a.id
           WHERE a.quiz_id = ? AND ar.student_id != ?`,
          [requestRow.quiz_id, requestRow.student_id]
        );
        for (const rec of recipients) {
          await createNotification({
            userId: rec.student_id,
            title: `Shared Clarification Published`,
            message: `${req.user.name} published a clarification for "${requestRow.subject || 'Assessment'}": ${String(message).trim().slice(0, 140)}`,
            type: 'INFO',
            linkUrl: '/#questions-requests'
          });
        }
      }
    } else if (requestRow.assigned_teacher_id) {
      await createNotification({
        userId: requestRow.assigned_teacher_id,
        title: `Student Replied (${requestRow.request_code})`,
        message: `${req.user.name} replied to "${requestRow.title}".`,
        type: 'ACTION_REQUIRED',
        linkUrl: '/#questions-requests'
      });
    }

    res.status(201).json({ success: true, data: { messageId: msgId, status: nextStatus } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 7. PATCH /api/v1/requests/:id/status - Teacher status transition & issue investigation
// -------------------------------------------------------------
router.patch('/:id/status', authenticateToken, async (req, res, next) => {
  try {
    const { status, note = '', rejectionReason = '', issueResolutionStatus = null, flaggedForReevaluation = null } = req.body || {};
    const nextStatus = String(status || '').toUpperCase();
    if (!VALID_STATUSES.includes(nextStatus)) {
      return res.status(400).json({ success: false, error: { message: 'Invalid target status.' } });
    }

    const requestRow = await dbGet(`SELECT * FROM academic_requests WHERE id = ?`, [req.params.id]);
    if (!requestRow) {
      return res.status(404).json({ success: false, error: { message: 'Request not found.' } });
    }

    const isTeacherAuth = await canTeacherAccessRequest(req.user, requestRow, true);
    if (!isTeacherAuth) {
      return res.status(403).json({ success: false, error: { message: 'Unauthorized to update request status.' } });
    }

    await dbRun(
      `UPDATE academic_requests
       SET status = ?,
           resolution_summary = CASE WHEN ? != '' THEN ? ELSE resolution_summary END,
           rejection_reason = CASE WHEN ? != '' THEN ? ELSE rejection_reason END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [nextStatus, note, note, rejectionReason, rejectionReason, requestRow.id]
    );

    await dbRun(
      `INSERT INTO request_status_history (id, request_id, from_status, to_status, actor_id, note)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [generateUUID(), requestRow.id, requestRow.status, nextStatus, req.user.id, note || rejectionReason || `Status changed to ${nextStatus}`]
    );

    if (requestRow.question_issue_group_id && (issueResolutionStatus || flaggedForReevaluation !== null)) {
      await dbRun(
        `UPDATE question_issue_groups
         SET teacher_resolution_status = COALESCE(?, teacher_resolution_status),
             flagged_for_reevaluation = COALESCE(?, flagged_for_reevaluation),
             clarification_note = CASE WHEN ? != '' THEN ? ELSE clarification_note END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [
          issueResolutionStatus,
          flaggedForReevaluation === null ? null : (flaggedForReevaluation ? 1 : 0),
          note,
          note,
          requestRow.question_issue_group_id
        ]
      );
    }

    const statusLabelMap = {
      UNDER_REVIEW: 'is now Under Review',
      AWAITING_STUDENT: 'needs more information from you',
      RESPONDED: 'received a response',
      RESOLVED: 'has been Resolved',
      REJECTED: `was Rejected${rejectionReason ? `: ${rejectionReason}` : ''}`
    };

    await createNotification({
      userId: requestRow.student_id,
      title: `Request ${nextStatus.replace(/_/g, ' ')} (${requestRow.request_code})`,
      message: `Your request "${requestRow.title}" ${statusLabelMap[nextStatus] || 'was updated'}.`,
      type: nextStatus === 'RESOLVED' ? 'SUCCESS' : nextStatus === 'REJECTED' ? 'WARNING' : 'INFO',
      linkUrl: '/#questions-requests'
    });

    res.json({ success: true, data: { id: requestRow.id, status: nextStatus } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 8. POST /api/v1/requests/topics/publish-clarification - Common clarification to topic requesters
// -------------------------------------------------------------
router.post('/topics/publish-clarification', authenticateToken, async (req, res, next) => {
  try {
    const role = normalizeRole(req.user.role);
    const isAllowed = ['TEACHER', 'CREATOR', 'HOD', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(role) || Boolean(req.user.isHOD);
    if (!isAllowed) {
      return res.status(403).json({ success: false, error: { message: 'Teacher or HOD authorization required.' } });
    }

    const { subject, topic, explanation, markAddressed = true } = req.body || {};
    if (!subject || !topic || !explanation || !String(explanation).trim()) {
      return res.status(400).json({ success: false, error: { message: 'Subject, topic, and explanation are required.' } });
    }

    const matching = await dbAll(
      `SELECT * FROM academic_requests
       WHERE request_type = 'TOPIC_EXPLANATION'
         AND subject = ?
         AND topic = ?
         AND status NOT IN ('RESOLVED', 'REJECTED')`,
      [subject, topic]
    );

    const authorizedRows = [];
    for (const r of matching) {
      if (await canTeacherAccessRequest(req.user, r, true)) {
        authorizedRows.push(r);
      }
    }

    const nextStatus = markAddressed ? 'RESOLVED' : 'RESPONDED';
    const notifiedStudents = new Set();

    for (const r of authorizedRows) {
      await dbRun(
        `INSERT INTO request_messages (id, request_id, sender_id, sender_role, message, is_shared_clarification)
         VALUES (?, ?, ?, 'TEACHER', ?, 1)`,
        [generateUUID(), r.id, req.user.id, String(explanation).trim()]
      );
      await dbRun(
        `UPDATE academic_requests SET status = ?, resolution_summary = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [nextStatus, String(explanation).trim(), r.id]
      );
      await dbRun(
        `INSERT INTO request_status_history (id, request_id, from_status, to_status, actor_id, note)
         VALUES (?, ?, ?, ?, ?, 'Published common topic clarification')`,
        [generateUUID(), r.id, r.status, nextStatus, req.user.id]
      );
      if (!notifiedStudents.has(r.student_id)) {
        notifiedStudents.add(r.student_id);
        await createNotification({
          userId: r.student_id,
          title: `Topic Clarification Published: ${topic}`,
          message: `${req.user.name} published an explanation for ${subject} — ${topic}.`,
          type: 'SUCCESS',
          linkUrl: '/#questions-requests'
        });
      }
    }

    res.json({
      success: true,
      data: {
        updatedCount: authorizedRows.length,
        notifiedStudents: notifiedStudents.size,
        status: nextStatus
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
