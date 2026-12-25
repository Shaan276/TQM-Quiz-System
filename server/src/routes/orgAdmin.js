const express = require('express');
const crypto = require('crypto');
const { dbGet, dbAll, dbRun } = require('../database');
const {
  authenticateToken,
  normalizeRole,
  getEffectivePermissions
} = require('../middleware/auth');
const { createNotification } = require('../services/notificationService');

const router = express.Router();

function generateUUID() {
  return crypto.randomUUID();
}

async function logOrgAudit({ userId, actorRole, action, targetEntity, targetId = null, organizationId, previousValue = null, newValue = null, reason = null, details = '' }) {
  await dbRun(
    `INSERT INTO audit_logs (
      user_id, actor_role, action, target_entity, target_id, organization_id,
      previous_value, new_value, reason, details, result
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUCCESS')`,
    [
      userId,
      actorRole || 'ORG_ADMIN',
      action,
      targetEntity,
      targetId,
      organizationId,
      previousValue !== null ? (typeof previousValue === 'string' ? previousValue : JSON.stringify(previousValue)) : null,
      newValue !== null ? (typeof newValue === 'string' ? newValue : JSON.stringify(newValue)) : null,
      reason,
      details || action
    ]
  );
}

async function resolveOrgContext(req, res, next) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: { message: 'Authentication required.' } });
    }
    const role = normalizeRole(req.user.role);
    if (!['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(role)) {
      return res.status(403).json({ success: false, error: { message: 'Organizational Admin authorization required.' } });
    }

    const requestedOrgId = req.query.organizationId || req.query.orgId || req.body?.organizationId || req.body?.orgId || null;
    if (role === 'ORG_ADMIN') {
      if (!req.user.organizationId) {
        return res.status(403).json({ success: false, error: { message: 'No organization assigned to this administrator.' } });
      }
      if (requestedOrgId && requestedOrgId !== req.user.organizationId) {
        return res.status(403).json({
          success: false,
          error: { code: 'ERR_ORG_ISOLATION', message: 'Access denied: cannot access another organization.' }
        });
      }
      req.orgId = req.user.organizationId;
    } else {
      req.orgId = requestedOrgId || req.user.organizationId || 'demo-org-uuid';
    }

    const org = await dbGet(`SELECT * FROM organizations WHERE id = ?`, [req.orgId]);
    if (!org) {
      return res.status(404).json({ success: false, error: { message: 'Organization not found.' } });
    }
    req.organization = org;

    // Enforce SUSPENDED / ARCHIVED read-only restriction on write methods
    const effStatus = org.is_archived ? 'ARCHIVED' : (org.status || 'ACTIVE');
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && ['SUSPENDED', 'ARCHIVED'].includes(effStatus)) {
      return res.status(403).json({
        success: false,
        error: {
          code: `ERR_ORG_${effStatus}`,
          message: `Organization is ${effStatus.toLowerCase()}. Write operations are disabled.`
        }
      });
    }

    next();
  } catch (err) {
    next(err);
  }
}

function requireOrgPerm(perm) {
  return async (req, res, next) => {
    try {
      const role = normalizeRole(req.user.role);
      if (role === 'SUPER_ADMIN' || role === 'ADMIN') return next();
      const userRow = await dbGet(`SELECT permissions FROM users WHERE id = ?`, [req.user.id]);
      const effective = getEffectivePermissions(req.user.role, userRow?.permissions || '[]');
      if (effective.includes('*') || effective.includes(perm)) {
        return next();
      }
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_ORG_PERMISSION', message: `Missing organizational permission: ${perm}` }
      });
    } catch (err) {
      next(err);
    }
  };
}

router.use(authenticateToken, resolveOrgContext);

// -------------------------------------------------------------
// 1. DASHBOARD (REAL-TIME INSTITUTIONAL OVERVIEW)
// -------------------------------------------------------------
router.get('/dashboard', async (req, res, next) => {
  try {
    const orgId = req.orgId;
    const [
      userCounts,
      structCounts,
      quizCounts,
      pendingStats,
      recentAssessments,
      recentAudits,
      announcements
    ] = await Promise.all([
      dbGet(`
        SELECT
          SUM(CASE WHEN UPPER(role) IN ('STUDENT', 'LEARNER') THEN 1 ELSE 0 END) as total_students,
          SUM(CASE WHEN UPPER(role) IN ('TEACHER', 'CREATOR') THEN 1 ELSE 0 END) as total_teachers,
          SUM(CASE WHEN COALESCE(account_status, 'ACTIVE') = 'ACTIVE' THEN 1 ELSE 0 END) as active_users,
          SUM(CASE WHEN COALESCE(account_status, 'ACTIVE') != 'ACTIVE' THEN 1 ELSE 0 END) as inactive_users
        FROM users WHERE organization_id = ?
      `, [orgId]),
      dbGet(`
        SELECT
          (SELECT COUNT(*) FROM departments WHERE organization_id = ?) as departments,
          (SELECT COUNT(*) FROM classes WHERE organization_id = ?) as courses,
          (SELECT COUNT(*) FROM sections s JOIN classes c ON s.class_id = c.id WHERE c.organization_id = ?) as sections,
          (SELECT COUNT(*) FROM subjects WHERE organization_id = ?) as subjects
      `, [orgId, orgId, orgId, orgId]),
      dbGet(`
        SELECT
          COUNT(*) as total,
          SUM(CASE WHEN status = 'DRAFT' THEN 1 ELSE 0 END) as draft,
          SUM(CASE WHEN status = 'PUBLISHED' AND start_at IS NOT NULL AND start_at > CURRENT_TIMESTAMP THEN 1 ELSE 0 END) as scheduled,
          SUM(CASE WHEN status = 'PUBLISHED' AND (start_at IS NULL OR start_at <= CURRENT_TIMESTAMP) AND (end_at IS NULL OR end_at >= CURRENT_TIMESTAMP) THEN 1 ELSE 0 END) as active,
          SUM(CASE WHEN status = 'PUBLISHED' AND end_at IS NOT NULL AND end_at < CURRENT_TIMESTAMP THEN 1 ELSE 0 END) as completed,
          SUM(CASE WHEN status = 'ARCHIVED' THEN 1 ELSE 0 END) as archived
        FROM quizzes WHERE organization_id = ?
      `, [orgId]),
      dbGet(`
        SELECT
          (SELECT COUNT(*) FROM onboarding_requests WHERE organization_id = ? AND status = 'PENDING_APPROVAL') as pending_onboarding,
          (SELECT COUNT(*) FROM student_invitations WHERE organization_id = ? AND status = 'PENDING') as pending_invites,
          (SELECT COUNT(*) FROM support_tickets WHERE organization_id = ? AND status IN ('OPEN', 'IN_PROGRESS', 'ESCALATED')) as open_tickets
      `, [orgId, orgId, orgId]),
      dbAll(`
        SELECT q.id, q.title, q.category, q.status, q.delivery_mode, q.updated_at, u.name as creator_name,
               (SELECT COUNT(*) FROM quiz_attempts qa WHERE qa.quiz_id = q.id) as attempts_count
        FROM quizzes q
        JOIN users u ON q.creator_id = u.id
        WHERE q.organization_id = ?
        ORDER BY q.updated_at DESC LIMIT 8
      `, [orgId]),
      dbAll(`
        SELECT a.*, u.name as actor_name
        FROM audit_logs a
        LEFT JOIN users u ON a.user_id = u.id
        WHERE a.organization_id = ?
        ORDER BY a.created_at DESC LIMIT 12
      `, [orgId]),
      dbAll(`
        SELECT id, title, body, audience_role, is_urgent, status, created_at
        FROM announcements
        WHERE organization_id = ?
        ORDER BY created_at DESC LIMIT 5
      `, [orgId])
    ]);

    res.json({
      success: true,
      data: {
        organization: req.organization,
        metrics: {
          students: userCounts?.total_students || 0,
          teachers: userCounts?.total_teachers || 0,
          activeUsers: userCounts?.active_users || 0,
          inactiveUsers: userCounts?.inactive_users || 0,
          departments: structCounts?.departments || 0,
          courses: structCounts?.courses || 0,
          sections: structCounts?.sections || 0,
          subjects: structCounts?.subjects || 0,
          assessmentsTotal: quizCounts?.total || 0,
          assessmentsDraft: quizCounts?.draft || 0,
          assessmentsScheduled: quizCounts?.scheduled || 0,
          assessmentsActive: quizCounts?.active || 0,
          assessmentsCompleted: quizCounts?.completed || 0,
          pendingOnboarding: pendingStats?.pending_onboarding || 0,
          pendingInvites: pendingStats?.pending_invites || 0,
          openTickets: pendingStats?.open_tickets || 0
        },
        recentAssessments,
        recentAudits,
        announcements
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 2. INSTITUTION PROFILE & ACADEMIC STRUCTURE
// -------------------------------------------------------------
router.get('/institution', async (req, res, next) => {
  try {
    const primaryAdmin = req.organization.primary_admin_id
      ? await dbGet(`SELECT id, name, email FROM users WHERE id = ?`, [req.organization.primary_admin_id])
      : await dbGet(`SELECT id, name, email FROM users WHERE organization_id = ? AND role = 'ORG_ADMIN' LIMIT 1`, [req.orgId]);

    const [academicYears, departments, classes, sections, subjects] = await Promise.all([
      dbAll(`SELECT * FROM academic_years WHERE organization_id = ? ORDER BY name DESC`, [req.orgId]),
      dbAll(`SELECT * FROM departments WHERE organization_id = ? ORDER BY name ASC`, [req.orgId]),
      dbAll(`SELECT c.*, d.name as department_name FROM classes c JOIN departments d ON c.department_id = d.id WHERE c.organization_id = ? ORDER BY c.name ASC`, [req.orgId]),
      dbAll(`SELECT s.*, c.name as class_name, ay.name as academic_year_name FROM sections s JOIN classes c ON s.class_id = c.id LEFT JOIN academic_years ay ON s.academic_year_id = ay.id WHERE c.organization_id = ? ORDER BY s.name ASC`, [req.orgId]),
      dbAll(`SELECT sub.*, d.name as department_name FROM subjects sub LEFT JOIN departments d ON sub.department_id = d.id WHERE sub.organization_id = ? ORDER BY sub.name ASC`, [req.orgId])
    ]);

    res.json({
      success: true,
      data: {
        organization: req.organization,
        primaryAdmin,
        academicYears,
        departments,
        classes,
        sections,
        subjects
      }
    });
  } catch (err) {
    next(err);
  }
});

router.put('/institution', requireOrgPerm('org:settings:manage'), async (req, res, next) => {
  try {
    const { name, contactEmail, contactPhone, address, website, deptTerm, classTerm } = req.body || {};
    await dbRun(
      `UPDATE organizations
       SET name = COALESCE(?, name),
           contact_email = COALESCE(?, contact_email),
           contact_phone = COALESCE(?, contact_phone),
           address = COALESCE(?, address),
           website = COALESCE(?, website),
           dept_term = COALESCE(?, dept_term),
           class_term = COALESCE(?, class_term)
       WHERE id = ?`,
      [name || null, contactEmail || null, contactPhone || null, address || null, website || null, deptTerm || null, classTerm || null, req.orgId]
    );
    await logOrgAudit({
      userId: req.user.id,
      action: 'ORG_PROFILE_UPDATED',
      targetEntity: 'ORGANIZATION',
      targetId: req.orgId,
      organizationId: req.orgId,
      details: 'Updated institutional profile details'
    });
    const updated = await dbGet(`SELECT * FROM organizations WHERE id = ?`, [req.orgId]);
    res.json({ success: true, data: { organization: updated } });
  } catch (err) {
    next(err);
  }
});

router.post('/academic/sessions', requireOrgPerm('org:structure:manage'), async (req, res, next) => {
  try {
    const { name, startDate, endDate, isCurrent = true } = req.body || {};
    if (!name || !String(name).trim()) return res.status(400).json({ success: false, error: { message: 'Session name is required.' } });
    const id = generateUUID();
    if (isCurrent) {
      await dbRun(`UPDATE academic_years SET is_current = 0 WHERE organization_id = ?`, [req.orgId]);
    }
    await dbRun(
      `INSERT INTO academic_years (id, organization_id, name, start_date, end_date, is_current) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, req.orgId, name.trim(), startDate || null, endDate || null, isCurrent ? 1 : 0]
    );
    await logOrgAudit({
      userId: req.user.id,
      action: 'ACADEMIC_SESSION_CREATED',
      targetEntity: 'ACADEMIC_YEAR',
      targetId: id,
      organizationId: req.orgId,
      details: `Created academic session ${name.trim()}`
    });
    res.status(201).json({ success: true, data: { id, name: name.trim() } });
  } catch (err) {
    next(err);
  }
});

router.delete('/academic/:entityType/:id', requireOrgPerm('org:structure:manage'), async (req, res, next) => {
  try {
    const { entityType, id } = req.params;
    if (entityType === 'department') {
      const deps = await dbGet(`SELECT COUNT(*) as c FROM student_enrollments WHERE department_id = ? AND organization_id = ?`, [id, req.orgId]);
      if ((deps?.c || 0) > 0) {
        return res.status(409).json({ success: false, error: { code: 'ERR_STRUCTURE_IN_USE', message: 'Cannot delete department with active/historical student enrollments.' } });
      }
      await dbRun(`DELETE FROM departments WHERE id = ? AND organization_id = ?`, [id, req.orgId]);
    } else if (entityType === 'class') {
      const deps = await dbGet(`SELECT COUNT(*) as c FROM student_enrollments WHERE class_id = ? AND organization_id = ?`, [id, req.orgId]);
      if ((deps?.c || 0) > 0) {
        return res.status(409).json({ success: false, error: { code: 'ERR_STRUCTURE_IN_USE', message: 'Cannot delete course/class with student enrollments.' } });
      }
      await dbRun(`DELETE FROM classes WHERE id = ? AND organization_id = ?`, [id, req.orgId]);
    } else if (entityType === 'section') {
      const deps = await dbGet(`SELECT COUNT(*) as c FROM student_enrollments WHERE section_id = ? AND organization_id = ?`, [id, req.orgId]);
      if ((deps?.c || 0) > 0) {
        return res.status(409).json({ success: false, error: { code: 'ERR_STRUCTURE_IN_USE', message: 'Cannot delete section with student enrollments.' } });
      }
      await dbRun(`DELETE FROM sections WHERE id = ?`, [id]);
    } else if (entityType === 'subject') {
      await dbRun(`DELETE FROM subjects WHERE id = ?`, [id]);
    } else {
      return res.status(400).json({ success: false, error: { message: 'Unsupported academic entity type.' } });
    }
    await logOrgAudit({
      userId: req.user.id,
      action: 'ACADEMIC_ENTITY_REMOVED',
      targetEntity: entityType.toUpperCase(),
      targetId: id,
      organizationId: req.orgId,
      details: `Removed ${entityType} ${id}`
    });
    res.json({ success: true, data: { removed: true } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 3. USER MANAGEMENT (STUDENTS, TEACHERS, INVITATIONS, ONBOARDING)
// -------------------------------------------------------------
router.get('/users', requireOrgPerm('org:students:view'), async (req, res, next) => {
  try {
    const [members, invitations, onboardingRequests] = await Promise.all([
      dbAll(`
        SELECT u.id, u.name, u.email, u.role, u.account_status, u.is_verified, u.approval_status,
               u.student_id, u.teacher_id, u.is_hod, u.hod_department_id, u.permissions, u.created_at,
               se.roll_number, se.semester, se.status as enrollment_status,
               d.name as department_name, c.name as class_name, sec.name as section_name
        FROM users u
        LEFT JOIN student_enrollments se ON se.user_id = u.id AND se.organization_id = ? AND se.status = 'ACTIVE'
        LEFT JOIN departments d ON COALESCE(u.department_id, se.department_id) = d.id
        LEFT JOIN classes c ON se.class_id = c.id
        LEFT JOIN sections sec ON se.section_id = sec.id
        WHERE u.organization_id = ?
        ORDER BY u.created_at DESC
      `, [req.orgId, req.orgId]),
      dbAll(`SELECT * FROM student_invitations WHERE organization_id = ? ORDER BY created_at DESC`, [req.orgId]),
      dbAll(`SELECT * FROM onboarding_requests WHERE organization_id = ? ORDER BY created_at DESC`, [req.orgId])
    ]);

    res.json({ success: true, data: { members, invitations, onboardingRequests } });
  } catch (err) {
    next(err);
  }
});

router.post('/students/invite', requireOrgPerm('org:students:invite'), async (req, res, next) => {
  try {
    const body = req.body || {};
    const email = body.email;
    const name = body.name || body.fullName;
    const departmentId = body.departmentId || null;
    const classId = body.classId || null;
    const sectionId = body.sectionId || null;
    const rollNumber = body.rollNumber || body.studentCode || null;
    if (!email || !name) {
      return res.status(400).json({ success: false, error: { message: 'Student email and name are required.' } });
    }
    const cleanEmail = email.trim().toLowerCase();

    // Prevent conflicting active institutional memberships
    const existingMember = await dbGet(
      `SELECT id, organization_id FROM users WHERE LOWER(email) = ? AND account_type = 'INSTITUTIONAL'`,
      [cleanEmail]
    );
    if (existingMember) {
      if (existingMember.organization_id === req.orgId) {
        return res.status(409).json({ success: false, error: { code: 'ERR_MEMBERSHIP_CONFLICT', message: 'Student is already a member of this organization.' } });
      }
      return res.status(409).json({ success: false, error: { code: 'ERR_MEMBERSHIP_CONFLICT', message: 'This email already holds an active institutional membership in another college.' } });
    }

    const id = generateUUID();
    const token = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    await dbRun(
      `INSERT INTO student_invitations (id, organization_id, email, name, department_id, class_id, section_id, roll_number, invite_token, status, invited_by, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
      [id, req.orgId, cleanEmail, name.trim(), departmentId, classId, sectionId, rollNumber, token, req.user.id, expiresAt]
    );

    await logOrgAudit({
      userId: req.user.id,
      action: 'STUDENT_INVITED',
      targetEntity: 'STUDENT_INVITATION',
      targetId: id,
      organizationId: req.orgId,
      details: `Invited student ${cleanEmail}`
    });

    res.status(201).json({ success: true, data: { id, email: cleanEmail, status: 'PENDING', inviteToken: token } });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/org-admin/students/bulk-invite - Mass upload student invitations via CSV payload
router.post('/students/bulk-invite', requireOrgPerm('org:students:invite'), async (req, res, next) => {
  try {
    const { students = [], departmentId = null, classId = null, sectionId = null } = req.body || {};
    if (!Array.isArray(students) || students.length === 0) {
      return res.status(400).json({ success: false, error: { message: 'Please provide at least one student row.' } });
    }
    if (students.length > 500) {
      return res.status(400).json({ success: false, error: { message: 'Maximum 500 students per bulk upload.' } });
    }

    let invitedCount = 0;
    let skippedCount = 0;
    const errors = [];
    const seenEmails = new Set();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    for (let i = 0; i < students.length; i++) {
      const row = students[i] || {};
      const name = String(row.name || row.fullName || '').trim();
      const email = String(row.email || '').trim().toLowerCase();
      const rollNumber = String(row.rollNumber || row.studentCode || '').trim() || null;
      const rowDept = row.departmentId || departmentId || null;

      if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        skippedCount++;
        errors.push(`Row ${i + 1}: Invalid name or email (${email || 'empty'}).`);
        continue;
      }
      if (seenEmails.has(email)) {
        skippedCount++;
        errors.push(`Row ${i + 1}: Duplicate email in CSV (${email}).`);
        continue;
      }
      seenEmails.add(email);

      const existingMember = await dbGet(
        `SELECT id, organization_id FROM users WHERE LOWER(email) = ? AND account_type = 'INSTITUTIONAL'`,
        [email]
      );
      if (existingMember) {
        skippedCount++;
        errors.push(`Row ${i + 1}: ${email} already has an institutional account.`);
        continue;
      }

      const existingInv = await dbGet(
        `SELECT id FROM student_invitations WHERE LOWER(email) = ? AND organization_id = ? AND status = 'PENDING'`,
        [email, req.orgId]
      );
      if (existingInv) {
        skippedCount++;
        errors.push(`Row ${i + 1}: Pending invitation already exists for ${email}.`);
        continue;
      }

      const id = generateUUID();
      const token = crypto.randomBytes(16).toString('hex');
      await dbRun(
        `INSERT INTO student_invitations (id, organization_id, email, name, department_id, class_id, section_id, roll_number, invite_token, status, invited_by, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
        [id, req.orgId, email, name, rowDept, row.classId || classId || null, row.sectionId || sectionId || null, rollNumber, token, req.user.id, expiresAt]
      );
      invitedCount++;
    }

    await logOrgAudit({
      userId: req.user.id,
      action: 'STUDENTS_BULK_INVITED',
      targetEntity: 'STUDENT_INVITATION',
      targetId: req.orgId,
      organizationId: req.orgId,
      details: `Bulk invited ${invitedCount} students (${skippedCount} skipped)`
    });

    res.status(201).json({
      success: true,
      data: { invitedCount, skippedCount, errors: errors.slice(0, 20) }
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/students/invitations/:id', requireOrgPerm('org:students:invite'), async (req, res, next) => {
  try {
    const { status } = req.body || {};
    if (!['CANCELLED', 'EXPIRED'].includes(String(status || '').toUpperCase())) {
      return res.status(400).json({ success: false, error: { message: 'Status must be CANCELLED or EXPIRED.' } });
    }
    await dbRun(
      `UPDATE student_invitations SET status = ? WHERE id = ? AND organization_id = ?`,
      [status.toUpperCase(), req.params.id, req.orgId]
    );
    res.json({ success: true, data: { id: req.params.id, status: status.toUpperCase() } });
  } catch (err) {
    next(err);
  }
});

router.post('/onboarding/request', async (req, res, next) => {
  try {
    const body = req.body || {};
    const targetRole = body.targetRole || 'TEACHER';
    const email = body.email;
    const name = body.name || body.fullName;
    const departmentId = body.departmentId || null;
    const proposedResponsibilities = body.proposedResponsibilities || body.designation || body.responsibilities || '';
    const roleUpper = String(targetRole).toUpperCase();
    if (!['TEACHER', 'ORG_ADMIN'].includes(roleUpper)) {
      return res.status(400).json({ success: false, error: { message: 'targetRole must be TEACHER or ORG_ADMIN.' } });
    }
    const permNeeded = roleUpper === 'ORG_ADMIN' ? 'org:admins:request' : 'org:teachers:request';
    const userRow = await dbGet(`SELECT permissions FROM users WHERE id = ?`, [req.user.id]);
    const eff = getEffectivePermissions(req.user.role, userRow?.permissions || '[]');
    if (normalizeRole(req.user.role) !== 'SUPER_ADMIN' && !eff.includes(permNeeded)) {
      return res.status(403).json({ success: false, error: { message: `Missing permission: ${permNeeded}` } });
    }

    if (!email || !name) return res.status(400).json({ success: false, error: { message: 'Email and name are required.' } });

    const id = generateUUID();
    await dbRun(
      `INSERT INTO onboarding_requests (id, organization_id, target_role, email, name, department_id, proposed_responsibilities, status, requested_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING_APPROVAL', ?)`,
      [id, req.orgId, roleUpper, email.trim().toLowerCase(), name.trim(), departmentId, proposedResponsibilities, req.user.id]
    );

    await logOrgAudit({
      userId: req.user.id,
      action: `${roleUpper}_ONBOARDING_REQUESTED`,
      targetEntity: 'ONBOARDING_REQUEST',
      targetId: id,
      organizationId: req.orgId,
      details: `Requested ${roleUpper} onboarding for ${email.trim().toLowerCase()} (requires approval)`
    });

    res.status(201).json({ success: true, data: { id, targetRole: roleUpper, status: 'PENDING_APPROVAL' } });
  } catch (err) {
    next(err);
  }
});

router.post('/onboarding/:id/decision', async (req, res, next) => {
  try {
    const { decision, notes = '' } = req.body || {};
    const dec = String(decision || '').toUpperCase();
    if (!['APPROVED', 'REJECTED'].includes(dec)) {
      return res.status(400).json({ success: false, error: { message: 'Decision must be APPROVED or REJECTED.' } });
    }
    const row = await dbGet(`SELECT * FROM onboarding_requests WHERE id = ? AND organization_id = ?`, [req.params.id, req.orgId]);
    if (!row) return res.status(404).json({ success: false, error: { message: 'Onboarding request not found.' } });

    const callerNorm = normalizeRole(req.user.role);
    // Admin onboarding approval requires Super Admin authority
    if (row.target_role === 'ORG_ADMIN' && callerNorm !== 'SUPER_ADMIN') {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_SUPER_ADMIN_APPROVAL_REQUIRED', message: 'Institutional Administrator onboarding requires Super Admin approval.' }
      });
    }

    await dbRun(
      `UPDATE onboarding_requests SET status = ?, approved_by = ?, notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [dec, req.user.id, notes, row.id]
    );
    await logOrgAudit({
      userId: req.user.id,
      action: `ONBOARDING_${dec}`,
      targetEntity: 'ONBOARDING_REQUEST',
      targetId: row.id,
      organizationId: req.orgId,
      reason: notes,
      details: `${dec} ${row.target_role} onboarding for ${row.email}`
    });
    res.json({ success: true, data: { id: row.id, status: dec } });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id/status', requireOrgPerm('org:students:manage'), async (req, res, next) => {
  try {
    const { action } = req.body || {};
    const act = String(action || '').toUpperCase();
    const target = await dbGet(`SELECT * FROM users WHERE id = ?`, [req.params.id]);
    if (!target || target.organization_id !== req.orgId) {
      return res.status(403).json({ success: false, error: { code: 'ERR_ORG_ISOLATION', message: 'Cannot modify users outside your organization.' } });
    }
    if (normalizeRole(target.role) === 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: { message: 'Cannot modify Super Admin accounts.' } });
    }
    const nextStatus = act === 'SUSPEND' ? 'SUSPENDED' : 'ACTIVE';
    await dbRun(`UPDATE users SET account_status = ? WHERE id = ?`, [nextStatus, target.id]);
    await logOrgAudit({
      userId: req.user.id,
      action: `ORG_USER_${nextStatus}`,
      targetEntity: 'USER',
      targetId: target.id,
      organizationId: req.orgId,
      details: `Set ${target.email} account status to ${nextStatus}`
    });
    res.json({ success: true, data: { id: target.id, accountStatus: nextStatus } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 4. FULL ASSESSMENT CONTROL (ORG-SCOPED)
// -------------------------------------------------------------
router.get('/assessments', async (req, res, next) => {
  try {
    const { status = 'ALL', search = '' } = req.query;
    const rows = await dbAll(`
      SELECT q.*, u.name as creator_name,
             (SELECT COUNT(*) FROM questions qu WHERE qu.quiz_id = q.id) as question_count,
             (SELECT COUNT(*) FROM quiz_attempts qa WHERE qa.quiz_id = q.id) as attempt_count
      FROM quizzes q
      JOIN users u ON q.creator_id = u.id
      WHERE q.organization_id = ?
      ORDER BY q.updated_at DESC
    `, [req.orgId]);

    const qLower = String(search || '').trim().toLowerCase();
    const filtered = rows.filter(r => {
      if (status !== 'ALL' && r.status !== status) return false;
      if (qLower && !`${r.title} ${r.category} ${r.creator_name}`.toLowerCase().includes(qLower)) return false;
      return true;
    });

    res.json({ success: true, data: { assessments: filtered } });
  } catch (err) {
    next(err);
  }
});

router.patch('/assessments/:id/lifecycle', requireOrgPerm('org:assessments:manage'), async (req, res, next) => {
  try {
    const { status } = req.body || {};
    const targetStatus = String(status || '').toUpperCase();
    if (!['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(targetStatus)) {
      return res.status(400).json({ success: false, error: { message: 'Invalid assessment lifecycle status.' } });
    }
    const quiz = await dbGet(`SELECT * FROM quizzes WHERE id = ?`, [req.params.id]);
    if (!quiz || quiz.organization_id !== req.orgId) {
      return res.status(403).json({ success: false, error: { code: 'ERR_ORG_ISOLATION', message: 'Assessment does not belong to your organization.' } });
    }

    await dbRun(`UPDATE quizzes SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [targetStatus, quiz.id]);
    await logOrgAudit({
      userId: req.user.id,
      action: `ORG_ASSESSMENT_${targetStatus}`,
      targetEntity: 'QUIZ',
      targetId: quiz.id,
      organizationId: req.orgId,
      previousValue: quiz.status,
      newValue: targetStatus,
      details: `Updated assessment "${quiz.title}" to ${targetStatus}`
    });
    res.json({ success: true, data: { id: quiz.id, status: targetStatus } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 5. STUDENT SUBMISSION INSPECTION (STRICTLY READ-ONLY)
// -------------------------------------------------------------
router.get('/submissions/:quizId', requireOrgPerm('org:submissions:view'), async (req, res, next) => {
  try {
    const quiz = await dbGet(`SELECT id, title, category, organization_id, result_visibility FROM quizzes WHERE id = ?`, [req.params.quizId]);
    if (!quiz || quiz.organization_id !== req.orgId) {
      return res.status(403).json({ success: false, error: { code: 'ERR_ORG_ISOLATION', message: 'Assessment does not belong to your organization.' } });
    }
    const attempts = await dbAll(`
      SELECT qa.id, qa.user_id, qa.status, qa.score, qa.max_score, qa.started_at, qa.submitted_at,
             u.name as student_name, u.email as student_email, COALESCE(u.student_id, se.roll_number) as student_identifier
      FROM quiz_attempts qa
      JOIN users u ON qa.user_id = u.id
      LEFT JOIN student_enrollments se ON se.user_id = u.id AND se.organization_id = ? AND se.status = 'ACTIVE'
      WHERE qa.quiz_id = ?
      ORDER BY qa.started_at DESC
    `, [req.orgId, quiz.id]);

    res.json({ success: true, data: { quiz, submissions: attempts, readOnly: true } });
  } catch (err) {
    next(err);
  }
});

router.get('/submissions/:quizId/:attemptId', requireOrgPerm('org:submissions:view'), async (req, res, next) => {
  try {
    const quiz = await dbGet(`SELECT id, title, organization_id, result_visibility FROM quizzes WHERE id = ?`, [req.params.quizId]);
    if (!quiz || quiz.organization_id !== req.orgId) {
      return res.status(403).json({ success: false, error: { code: 'ERR_ORG_ISOLATION', message: 'Assessment does not belong to your organization.' } });
    }
    const attempt = await dbGet(
      `SELECT qa.*, u.name as student_name, u.email as student_email
       FROM quiz_attempts qa
       JOIN users u ON qa.user_id = u.id
       WHERE qa.id = ? AND qa.quiz_id = ?`,
      [req.params.attemptId, quiz.id]
    );
    if (!attempt) return res.status(404).json({ success: false, error: { message: 'Submission not found.' } });

    const answers = await dbAll(
      `SELECT aa.id, aa.question_id, aa.question_type, aa.user_answer, aa.is_correct, aa.earned_score, aa.max_marks, aa.evaluation_status, aa.evaluation_notes,
              q.question_text
       FROM attempt_answers aa
       LEFT JOIN questions q ON aa.question_id = q.id
       WHERE aa.attempt_id = ?`,
      [attempt.id]
    );

    await logOrgAudit({
      userId: req.user.id,
      action: 'SUBMISSION_INSPECTED',
      targetEntity: 'QUIZ_ATTEMPT',
      targetId: attempt.id,
      organizationId: req.orgId,
      details: `Read-only inspection of attempt ${attempt.id} by ${req.user.email}`
    });

    res.json({ success: true, data: { quiz, attempt, answers, readOnly: true } });
  } catch (err) {
    next(err);
  }
});

// Explicit read-only guard: block any attempt to modify submitted answers
router.use('/submissions', (req, res, next) => {
  if (req.method !== 'GET') {
    return res.status(403).json({
      success: false,
      error: { code: 'ERR_READ_ONLY_SUBMISSIONS', message: 'Submission inspection is strictly read-only. Student responses cannot be modified.' }
    });
  }
  return next();
});

// -------------------------------------------------------------
// 6. RESULTS & MARKS GOVERNANCE (EXPLICIT PERMISSION REQUIRED)
// -------------------------------------------------------------
router.get('/results/:quizId', requireOrgPerm('org:results:view'), async (req, res, next) => {
  try {
    const quiz = await dbGet(`SELECT id, title, organization_id, result_visibility FROM quizzes WHERE id = ?`, [req.params.quizId]);
    if (!quiz || quiz.organization_id !== req.orgId) {
      return res.status(403).json({ success: false, error: { code: 'ERR_ORG_ISOLATION', message: 'Assessment does not belong to your organization.' } });
    }
    const results = await dbAll(`
      SELECT qa.id, qa.user_id, qa.score, qa.max_score, qa.status, qa.submitted_at, u.name as student_name, u.email as student_email
      FROM quiz_attempts qa
      JOIN users u ON qa.user_id = u.id
      WHERE qa.quiz_id = ?
      ORDER BY qa.submitted_at DESC
    `, [quiz.id]);
    const modifications = await dbAll(
      `SELECT rm.*, u.name as modifier_name FROM result_modifications rm JOIN users u ON rm.modified_by = u.id WHERE rm.quiz_id = ? AND rm.organization_id = ? ORDER BY rm.created_at DESC`,
      [quiz.id, req.orgId]
    );
    res.json({ success: true, data: { quiz, results, modifications } });
  } catch (err) {
    next(err);
  }
});

router.post('/results/:attemptId/modify', async (req, res, next) => {
  try {
    const { newScore, reason } = req.body || {};
    if (newScore === undefined || !reason || !String(reason).trim()) {
      return res.status(400).json({ success: false, error: { message: 'newScore and mandatory reason are required.' } });
    }
    const attempt = await dbGet(
      `SELECT qa.*, q.organization_id, q.result_visibility, q.title as quiz_title
       FROM quiz_attempts qa
       JOIN quizzes q ON qa.quiz_id = q.id
       WHERE qa.id = ?`,
      [req.params.attemptId]
    );
    if (!attempt || attempt.organization_id !== req.orgId) {
      return res.status(403).json({ success: false, error: { code: 'ERR_ORG_ISOLATION', message: 'Result does not belong to your organization.' } });
    }

    const isPublishedResult = attempt.result_visibility !== 'MANUAL';
    const requiredPerm = isPublishedResult ? 'org:results:modify_published' : 'org:results:modify_unpublished';
    const userRow = await dbGet(`SELECT permissions FROM users WHERE id = ?`, [req.user.id]);
    const eff = getEffectivePermissions(req.user.role, userRow?.permissions || '[]');
    if (normalizeRole(req.user.role) !== 'SUPER_ADMIN' && !eff.includes(requiredPerm)) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_RESULT_MOD_FORBIDDEN', message: `Explicit permission required: ${requiredPerm}` }
      });
    }

    const parsedScore = Math.max(0, Math.min(attempt.max_score || 9999, parseFloat(newScore)));
    const modId = generateUUID();
    await dbRun(
      `INSERT INTO result_modifications (id, organization_id, attempt_id, quiz_id, student_id, previous_score, new_score, was_published, reason, modified_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [modId, req.orgId, attempt.id, attempt.quiz_id, attempt.user_id, attempt.score, parsedScore, isPublishedResult ? 1 : 0, String(reason).trim(), req.user.id]
    );
    await dbRun(`UPDATE quiz_attempts SET score = ? WHERE id = ?`, [parsedScore, attempt.id]);

    await logOrgAudit({
      userId: req.user.id,
      action: 'RESULT_SCORE_MODIFIED',
      targetEntity: 'QUIZ_ATTEMPT',
      targetId: attempt.id,
      organizationId: req.orgId,
      previousValue: attempt.score,
      newValue: parsedScore,
      reason: String(reason).trim(),
      details: `Modified score on "${attempt.quiz_title}" from ${attempt.score} to ${parsedScore}`
    });

    await createNotification({
      userId: attempt.user_id,
      title: `Result Updated: ${attempt.quiz_title}`,
      message: `Your score was updated to ${parsedScore}/${attempt.max_score}. Reason: ${String(reason).trim()}`,
      type: 'INFO',
      linkUrl: '/#attempt-history'
    });

    res.json({ success: true, data: { id: modId, previousScore: attempt.score, newScore: parsedScore } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 7. ANALYTICS, ANNOUNCEMENTS, SETTINGS, SUPPORT & AUDIT
// -------------------------------------------------------------
router.get('/analytics', requireOrgPerm('analytics:org_view'), async (req, res, next) => {
  try {
    const [deptStats, teacherActivity, subjectPerf] = await Promise.all([
      dbAll(`
        SELECT d.id, d.name,
               (SELECT COUNT(*) FROM student_enrollments se WHERE se.department_id = d.id AND se.status = 'ACTIVE') as students
        FROM departments d WHERE d.organization_id = ?
      `, [req.orgId]),
      dbAll(`
        SELECT u.id, u.name,
               (SELECT COUNT(*) FROM quizzes q WHERE q.creator_id = u.id AND q.organization_id = ?) as quizzes_created
        FROM users u WHERE u.organization_id = ? AND UPPER(u.role) IN ('TEACHER', 'CREATOR')
      `, [req.orgId, req.orgId]),
      dbAll(`
        SELECT q.category as subject, COUNT(DISTINCT q.id) as quiz_count, COUNT(qa.id) as attempt_count,
               ROUND(CAST(AVG(CASE WHEN qa.max_score > 0 THEN (qa.score * 100.0 / qa.max_score) ELSE NULL END) AS numeric), 1) as avg_pct
        FROM quizzes q
        LEFT JOIN quiz_attempts qa ON qa.quiz_id = q.id AND qa.status = 'COMPLETED'
        WHERE q.organization_id = ?
        GROUP BY q.category
      `, [req.orgId])
    ]);
    res.json({ success: true, data: { deptStats, teacherActivity, subjectPerf } });
  } catch (err) {
    next(err);
  }
});

router.get('/announcements', async (req, res, next) => {
  try {
    const rows = await dbAll(
      `SELECT a.*, u.name as author_name FROM announcements a LEFT JOIN users u ON a.author_id = u.id WHERE a.organization_id = ? ORDER BY a.created_at DESC`,
      [req.orgId]
    );
    res.json({ success: true, data: { announcements: rows } });
  } catch (err) {
    next(err);
  }
});

router.post('/announcements', requireOrgPerm('org:announcements:manage'), async (req, res, next) => {
  try {
    const {
      title,
      body,
      audienceRole = 'ALL',
      targetAudience = null,
      status = 'PUBLISHED',
      isUrgent = false,
      scheduleAt = null,
      expiresAt = null,
      targetDepartmentId = null,
      targetClassId = null,
      targetSectionId = null,
      targetUserIds = null
    } = req.body || {};
    if (!title || !body) return res.status(400).json({ success: false, error: { message: 'Title and body required.' } });
    const id = generateUUID();
    const aud = String(targetAudience || audienceRole || 'ALL').toUpperCase();
    const st = ['DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED'].includes(String(status).toUpperCase()) ? String(status).toUpperCase() : 'PUBLISHED';
    await dbRun(
      `INSERT INTO announcements (
        id, organization_id, author_id, title, body, audience_role, is_global, status, is_urgent,
        schedule_at, expires_at, target_department_id, target_class_id, target_section_id, target_user_ids
       ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id, req.orgId, req.user.id, title.trim(), body.trim(), aud, st, isUrgent ? 1 : 0,
        scheduleAt || null, expiresAt || null, targetDepartmentId || null, targetClassId || null, targetSectionId || null,
        targetUserIds ? JSON.stringify(targetUserIds) : null
      ]
    );
    await logOrgAudit({
      userId: req.user.id,
      action: 'ORG_ANNOUNCEMENT_CREATED',
      targetEntity: 'ANNOUNCEMENT',
      targetId: id,
      organizationId: req.orgId,
      details: `Created institutional announcement (${st}): ${title.trim()}`
    });
    res.status(201).json({ success: true, data: { id, status: st } });
  } catch (err) {
    next(err);
  }
});

router.patch('/announcements/:id/status', requireOrgPerm('org:announcements:manage'), async (req, res, next) => {
  try {
    const { status } = req.body || {};
    const st = String(status || '').toUpperCase();
    if (!['DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED'].includes(st)) {
      return res.status(400).json({ success: false, error: { message: 'Invalid announcement status.' } });
    }
    const row = await dbGet(`SELECT id, title FROM announcements WHERE id = ? AND organization_id = ?`, [req.params.id, req.orgId]);
    if (!row) return res.status(404).json({ success: false, error: { message: 'Announcement not found.' } });
    await dbRun(`UPDATE announcements SET status = ? WHERE id = ?`, [st, row.id]);
    await logOrgAudit({
      userId: req.user.id,
      action: `ORG_ANNOUNCEMENT_${st}`,
      targetEntity: 'ANNOUNCEMENT',
      targetId: row.id,
      organizationId: req.orgId,
      details: `Updated announcement "${row.title}" to ${st}`
    });
    res.json({ success: true, data: { id: row.id, status: st } });
  } catch (err) {
    next(err);
  }
});

router.get('/settings', async (req, res, next) => {
  try {
    const overrides = await dbAll(`SELECT * FROM organization_feature_overrides WHERE organization_id = ?`, [req.orgId]);
    let orgSettings = {};
    try { orgSettings = JSON.parse(req.organization.org_settings_json || '{}'); } catch {}
    res.json({
      success: true,
      data: {
        orgSettings,
        platformOverrides: overrides,
        mandatorySecurityLocks: ['fullscreen_anticheat', 'audit_logging']
      }
    });
  } catch (err) {
    next(err);
  }
});

router.put('/settings', requireOrgPerm('org:settings:manage'), async (req, res, next) => {
  try {
    const { orgSettings = {} } = req.body || {};
    // Cannot override mandatory security locks
    const sanitized = { ...orgSettings, fullscreen_anticheat: true, audit_logging: true };
    await dbRun(`UPDATE organizations SET org_settings_json = ? WHERE id = ?`, [JSON.stringify(sanitized), req.orgId]);
    await logOrgAudit({
      userId: req.user.id,
      action: 'ORG_SETTINGS_UPDATED',
      targetEntity: 'ORGANIZATION',
      targetId: req.orgId,
      organizationId: req.orgId,
      details: 'Updated organization settings'
    });
    res.json({ success: true, data: { orgSettings: sanitized } });
  } catch (err) {
    next(err);
  }
});

router.get('/support-audit', requireOrgPerm('org:audit:view'), async (req, res, next) => {
  try {
    const [tickets, audits] = await Promise.all([
      dbAll(`
        SELECT st.*, u.name as requester_name
        FROM support_tickets st
        JOIN users u ON st.requester_id = u.id
        WHERE st.organization_id = ?
        ORDER BY st.created_at DESC
      `, [req.orgId]),
      dbAll(`
        SELECT a.*, u.name as actor_name
        FROM audit_logs a
        LEFT JOIN users u ON a.user_id = u.id
        WHERE a.organization_id = ?
        ORDER BY a.created_at DESC LIMIT 100
      `, [req.orgId])
    ]);
    res.json({ success: true, data: { tickets, audits } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 8. SECURITY & GOVERNANCE HISTORY (NO SUPPORT)
// -------------------------------------------------------------
router.get('/security-history', requireOrgPerm('org:audit:view'), async (req, res, next) => {
  try {
    const [auditLogs, resultModifications] = await Promise.all([
      dbAll(`
        SELECT a.*, u.name as actor_name
        FROM audit_logs a
        LEFT JOIN users u ON a.user_id = u.id
        WHERE a.organization_id = ?
        ORDER BY a.created_at DESC LIMIT 120
      `, [req.orgId]),
      dbAll(`
        SELECT rm.*, u.name as modifier_name, q.title as quiz_title
        FROM result_modifications rm
        LEFT JOIN users u ON rm.modified_by = u.id
        LEFT JOIN quizzes q ON rm.quiz_id = q.id
        WHERE rm.organization_id = ?
        ORDER BY rm.created_at DESC LIMIT 60
      `, [req.orgId])
    ]);
    res.json({ success: true, data: { auditLogs, resultModifications } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 9. ASSESSMENT DETAIL VIEW (7-TAB WORKSPACE)
// -------------------------------------------------------------
router.get('/assessments/:id/detail', async (req, res, next) => {
  try {
    const quiz = await dbGet(
      `SELECT q.*, u.name as creator_name
       FROM quizzes q
       JOIN users u ON q.creator_id = u.id
       WHERE q.id = ? AND q.organization_id = ?`,
      [req.params.id, req.orgId]
    );
    if (!quiz) return res.status(404).json({ success: false, error: { message: 'Assessment not found in your organization.' } });

    const [questions, assignments, submissionStats, audits] = await Promise.all([
      dbAll(`SELECT id, question_text, question_type, marks, sort_order FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC`, [quiz.id]),
      dbAll(`SELECT id, title, scope_type, start_date, due_date, target_sections, target_students, target_filters FROM assignments WHERE quiz_id = ?`, [quiz.id]),
      dbGet(`SELECT COUNT(*) as total_attempts, SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) as completed, ROUND(CAST(AVG(CASE WHEN max_score > 0 AND status = 'COMPLETED' THEN (score * 100.0 / max_score) ELSE NULL END) AS numeric), 1) as avg_pct FROM quiz_attempts WHERE quiz_id = ?`, [quiz.id]),
      dbAll(`SELECT a.*, u.name as actor_name FROM audit_logs a LEFT JOIN users u ON a.user_id = u.id WHERE a.organization_id = ? AND (a.target_id = ? OR a.details LIKE ?) ORDER BY a.created_at DESC LIMIT 25`, [req.orgId, quiz.id, `%${quiz.title}%`])
    ]);
    res.json({ success: true, data: { quiz, questions, assignments, submissionStats, audits } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 10. ACADEMIC CALENDAR & CONFLICT DETECTION
// -------------------------------------------------------------
async function detectScheduleConflicts({ orgId, startAt, endAt, departmentId = null, classId = null, sectionId = null, excludeEventId = null }) {
  const existingEvents = await dbAll(
    `SELECT id, title, category, start_at, end_at, department_id, class_id, section_id
     FROM calendar_events
     WHERE organization_id = ? AND status = 'SCHEDULED'
       AND start_at < ? AND end_at > ?
       ${excludeEventId ? 'AND id != ?' : ''}`,
    excludeEventId ? [orgId, endAt, startAt, excludeEventId] : [orgId, endAt, startAt]
  );

  const overlappingEvents = existingEvents.filter((ev) => {
    if (!departmentId && !classId && !sectionId) return true;
    if (!ev.department_id && !ev.class_id && !ev.section_id) return true;
    if (sectionId && ev.section_id && ev.section_id === sectionId) return true;
    if (classId && ev.class_id && ev.class_id === classId && (!sectionId || !ev.section_id)) return true;
    if (departmentId && ev.department_id && ev.department_id === departmentId && (!classId || !ev.class_id)) return true;
    return false;
  });

  const overlappingQuizzes = await dbAll(
    `SELECT id, title, status, start_at, end_at
     FROM quizzes
     WHERE organization_id = ? AND status IN ('PUBLISHED', 'DRAFT')
       AND start_at IS NOT NULL AND end_at IS NOT NULL
       AND start_at < ? AND end_at > ?`,
    [orgId, endAt, startAt]
  );

  return [
    ...overlappingEvents.map(e => ({ type: 'CALENDAR_EVENT', id: e.id, title: e.title, category: e.category, start_at: e.start_at, end_at: e.end_at })),
    ...overlappingQuizzes.map(q => ({ type: 'ASSESSMENT', id: q.id, title: q.title, category: 'ASSESSMENT', start_at: q.start_at, end_at: q.end_at }))
  ];
}

router.get('/calendar', async (req, res, next) => {
  try {
    const [events, assessments, sessions] = await Promise.all([
      dbAll(`
        SELECT ce.*, d.name as department_name, c.name as class_name, s.name as section_name, q.title as linked_quiz_title
        FROM calendar_events ce
        LEFT JOIN departments d ON ce.department_id = d.id
        LEFT JOIN classes c ON ce.class_id = c.id
        LEFT JOIN sections s ON ce.section_id = s.id
        LEFT JOIN quizzes q ON ce.linked_quiz_id = q.id
        WHERE ce.organization_id = ?
        ORDER BY ce.start_at ASC
      `, [req.orgId]),
      dbAll(`
        SELECT q.id, q.title, q.category, q.status, q.start_at, q.end_at, q.created_at, u.name as creator_name
        FROM quizzes q
        JOIN users u ON q.creator_id = u.id
        WHERE q.organization_id = ? AND q.status != 'ARCHIVED'
        ORDER BY COALESCE(q.start_at, q.created_at) ASC
      `, [req.orgId]),
      dbAll(`SELECT * FROM academic_years WHERE organization_id = ? ORDER BY is_current DESC, start_date DESC`, [req.orgId])
    ]);
    res.json({ success: true, data: { events, assessments, sessions } });
  } catch (err) {
    next(err);
  }
});

router.post('/calendar/events', requireOrgPerm('org:calendar:manage'), async (req, res, next) => {
  try {
    const {
      title,
      category = 'INSTITUTIONAL_EVENT',
      startAt,
      endAt,
      description = '',
      departmentId = null,
      classId = null,
      sectionId = null,
      audience = 'ALL',
      linkedQuizId = null,
      reminderMinutes = 60,
      ignoreConflicts = false
    } = req.body || {};

    if (!title || !startAt || !endAt) {
      return res.status(400).json({ success: false, error: { message: 'Title, startAt, and endAt are required.' } });
    }
    const startDate = new Date(startAt);
    const endDate = new Date(endAt);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
      return res.status(400).json({ success: false, error: { code: 'ERR_INVALID_DATE_RANGE', message: 'End date/time must be strictly after start date/time.' } });
    }

    const conflicts = await detectScheduleConflicts({
      orgId: req.orgId,
      startAt: startDate.toISOString(),
      endAt: endDate.toISOString(),
      departmentId: departmentId || null,
      classId: classId || null,
      sectionId: sectionId || null
    });

    if (conflicts.length > 0 && !ignoreConflicts) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'ERR_SCHEDULE_CONFLICT',
          message: `Schedule conflict detected with ${conflicts.length} existing event(s)/assessment(s).`,
          conflicts
        }
      });
    }

    const id = generateUUID();
    await dbRun(
      `INSERT INTO calendar_events (
        id, organization_id, title, category, start_at, end_at, description,
        department_id, class_id, section_id, audience, linked_quiz_id, reminder_minutes, status, created_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SCHEDULED', ?)`,
      [
        id, req.orgId, title.trim(), String(category).toUpperCase(),
        startDate.toISOString(), endDate.toISOString(), description,
        departmentId || null, classId || null, sectionId || null,
        audience, linkedQuizId || null, Number(reminderMinutes) || 60, req.user.id
      ]
    );

    await logOrgAudit({
      userId: req.user.id,
      action: 'CALENDAR_EVENT_CREATED',
      targetEntity: 'CALENDAR_EVENT',
      targetId: id,
      organizationId: req.orgId,
      details: `Scheduled ${category}: ${title.trim()} (${startDate.toISOString()})`
    });

    res.status(201).json({ success: true, data: { id, title: title.trim(), category, start_at: startDate.toISOString(), end_at: endDate.toISOString(), conflicts } });
  } catch (err) {
    next(err);
  }
});

router.put('/calendar/events/:id', requireOrgPerm('org:calendar:manage'), async (req, res, next) => {
  try {
    const existing = await dbGet(`SELECT * FROM calendar_events WHERE id = ? AND organization_id = ?`, [req.params.id, req.orgId]);
    if (!existing) return res.status(404).json({ success: false, error: { message: 'Calendar event not found.' } });

    const {
      title = existing.title,
      category = existing.category,
      startAt = existing.start_at,
      endAt = existing.end_at,
      description = existing.description,
      departmentId = existing.department_id,
      classId = existing.class_id,
      sectionId = existing.section_id,
      audience = existing.audience,
      linkedQuizId = existing.linked_quiz_id,
      reminderMinutes = existing.reminder_minutes,
      ignoreConflicts = false
    } = req.body || {};

    const startDate = new Date(startAt);
    const endDate = new Date(endAt);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
      return res.status(400).json({ success: false, error: { code: 'ERR_INVALID_DATE_RANGE', message: 'End date/time must be strictly after start date/time.' } });
    }

    const conflicts = await detectScheduleConflicts({
      orgId: req.orgId,
      startAt: startDate.toISOString(),
      endAt: endDate.toISOString(),
      departmentId: departmentId || null,
      classId: classId || null,
      sectionId: sectionId || null,
      excludeEventId: existing.id
    });

    if (conflicts.length > 0 && !ignoreConflicts) {
      return res.status(409).json({
        success: false,
        error: { code: 'ERR_SCHEDULE_CONFLICT', message: 'Schedule conflict detected.', conflicts }
      });
    }

    await dbRun(
      `UPDATE calendar_events
       SET title = ?, category = ?, start_at = ?, end_at = ?, description = ?,
           department_id = ?, class_id = ?, section_id = ?, audience = ?, linked_quiz_id = ?,
           reminder_minutes = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        String(title).trim(), String(category).toUpperCase(), startDate.toISOString(), endDate.toISOString(), description,
        departmentId || null, classId || null, sectionId || null, audience, linkedQuizId || null,
        Number(reminderMinutes) || 60, existing.id
      ]
    );
    res.json({ success: true, data: { id: existing.id } });
  } catch (err) {
    next(err);
  }
});

router.patch('/calendar/events/:id/cancel', requireOrgPerm('org:calendar:manage'), async (req, res, next) => {
  try {
    const existing = await dbGet(`SELECT id, title FROM calendar_events WHERE id = ? AND organization_id = ?`, [req.params.id, req.orgId]);
    if (!existing) return res.status(404).json({ success: false, error: { message: 'Calendar event not found.' } });
    await dbRun(`UPDATE calendar_events SET status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [existing.id]);
    await logOrgAudit({
      userId: req.user.id,
      action: 'CALENDAR_EVENT_CANCELLED',
      targetEntity: 'CALENDAR_EVENT',
      targetId: existing.id,
      organizationId: req.orgId,
      details: `Cancelled event ${existing.title}`
    });
    res.json({ success: true, data: { id: existing.id, status: 'CANCELLED' } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 8. CONSOLIDATED INSIGHTS & TOPICS (SINGLE-ORG ISOLATED)
// -------------------------------------------------------------
router.get('/academics/topics', requireOrgPerm('org:students:view'), async (req, res, next) => {
  try {
    const topics = await dbAll(
      `SELECT COALESCE(NULLIF(TRIM(q.category), ''), 'General') as topic,
              COUNT(DISTINCT q.id) as quiz_count,
              COUNT(qu.id) as question_count
       FROM quizzes q
       LEFT JOIN questions qu ON qu.quiz_id = q.id
       WHERE q.organization_id = ?
       GROUP BY COALESCE(NULLIF(TRIM(q.category), ''), 'General')
       ORDER BY quiz_count DESC`,
      [req.orgId]
    );
    res.json({ success: true, data: { topics } });
  } catch (err) {
    next(err);
  }
});

router.get('/insights', requireOrgPerm('analytics:org_view'), async (req, res, next) => {
  try {
    const orgId = req.orgId;
    const [studentInsights, teacherInsights, quizInsights, sectionComparison, subjectAnalysis] = await Promise.all([
      dbAll(
        `SELECT u.id, u.name, u.email, u.account_status,
                COUNT(qa.id) as total_attempts,
                SUM(CASE WHEN qa.status IN ('SUBMITTED', 'EVALUATED') THEN 1 ELSE 0 END) as completed_attempts,
                ROUND(CAST(AVG(CASE WHEN qa.max_score > 0 AND qa.status IN ('SUBMITTED', 'EVALUATED') THEN (qa.score * 100.0 / qa.max_score) ELSE NULL END) AS numeric), 1) as avg_pct
         FROM users u
         LEFT JOIN quiz_attempts qa ON qa.user_id = u.id
         WHERE u.organization_id = ? AND UPPER(u.role) = 'STUDENT'
         GROUP BY u.id, u.name, u.email, u.account_status
         ORDER BY avg_pct DESC NULLS LAST, u.name ASC
         LIMIT 100`,
        [orgId]
      ),
      dbAll(
        `SELECT u.id, u.name, u.email, u.is_hod,
                COUNT(DISTINCT q.id) as quizzes_created,
                SUM(CASE WHEN UPPER(q.status) = 'PUBLISHED' THEN 1 ELSE 0 END) as published_quizzes,
                (SELECT COUNT(*) FROM quiz_attempts qa2 JOIN quizzes q2 ON qa2.quiz_id = q2.id WHERE q2.creator_id = u.id AND q2.organization_id = ?) as total_attempts_received
         FROM users u
         LEFT JOIN quizzes q ON q.creator_id = u.id AND q.organization_id = ?
         WHERE u.organization_id = ? AND UPPER(u.role) IN ('TEACHER', 'CREATOR', 'HOD')
         GROUP BY u.id, u.name, u.email, u.is_hod
         ORDER BY quizzes_created DESC, u.name ASC
         LIMIT 100`,
        [orgId, orgId, orgId]
      ),
      dbAll(
        `SELECT q.id, q.title, q.category, q.status, q.difficulty, u.name as creator_name,
                COUNT(qa.id) as attempt_count,
                ROUND(CAST(AVG(CASE WHEN qa.max_score > 0 AND qa.status IN ('SUBMITTED', 'EVALUATED') THEN (qa.score * 100.0 / qa.max_score) ELSE NULL END) AS numeric), 1) as avg_pct
         FROM quizzes q
         LEFT JOIN users u ON u.id = q.creator_id
         LEFT JOIN quiz_attempts qa ON qa.quiz_id = q.id
         WHERE q.organization_id = ?
         GROUP BY q.id, q.title, q.category, q.status, q.difficulty, u.name
         ORDER BY attempt_count DESC, q.title ASC
         LIMIT 100`,
        [orgId]
      ),
      dbAll(
        `SELECT sec.id, sec.name as section_name, c.name as class_name, d.name as department_name,
                COUNT(DISTINCT se.user_id) as student_count,
                ROUND(CAST(AVG(CASE WHEN qa.max_score > 0 AND qa.status IN ('SUBMITTED', 'EVALUATED') THEN (qa.score * 100.0 / qa.max_score) ELSE NULL END) AS numeric), 1) as avg_pct
         FROM sections sec
         JOIN classes c ON c.id = sec.class_id
         JOIN departments d ON d.id = c.department_id
         LEFT JOIN student_enrollments se ON se.section_id = sec.id AND se.status = 'ACTIVE'
         LEFT JOIN quiz_attempts qa ON qa.user_id = se.user_id
         WHERE d.organization_id = ?
         GROUP BY sec.id, sec.name, c.name, d.name
         ORDER BY d.name ASC, c.name ASC, sec.name ASC
         LIMIT 100`,
        [orgId]
      ),
      dbAll(
        `SELECT COALESCE(NULLIF(TRIM(q.category), ''), 'General') as subject,
                COUNT(DISTINCT q.id) as quiz_count,
                COUNT(qa.id) as attempt_count,
                ROUND(CAST(AVG(CASE WHEN qa.max_score > 0 AND qa.status IN ('SUBMITTED', 'EVALUATED') THEN (qa.score * 100.0 / qa.max_score) ELSE NULL END) AS numeric), 1) as avg_pct
         FROM quizzes q
         LEFT JOIN quiz_attempts qa ON qa.quiz_id = q.id
         WHERE q.organization_id = ?
         GROUP BY COALESCE(NULLIF(TRIM(q.category), ''), 'General')
         ORDER BY attempt_count DESC`,
        [orgId]
      )
    ]);

    res.json({
      success: true,
      data: {
        studentInsights,
        teacherInsights,
        quizInsights,
        sectionComparison,
        subjectAnalysis
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
