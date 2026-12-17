const express = require('express');
const crypto = require('crypto');
const { dbGet, dbAll, dbRun } = require('../database');
const { authenticateToken, requireRole, normalizeRole } = require('../middleware/auth');
const { createNotification, notifyUsers } = require('../services/notificationService');

const router = express.Router();

function generateUUID() {
  return crypto.randomUUID();
}

/**
 * Helper: Resolve organization ID for current user.
 * ORG_ADMIN must be explicitly bound to an organization; only SUPER_ADMIN falls back to demo-org-uuid.
 */
async function getEffectiveOrgId(req) {
  if (req.user.organization_id) return req.user.organization_id;
  const user = await dbGet(`SELECT organization_id FROM users WHERE id = ?`, [req.user.id]);
  if (user?.organization_id) return user.organization_id;

  const role = normalizeRole(req.user.role);
  if (role === 'ORG_ADMIN') {
    const err = new Error('Organization Admin account is not bound to an organization.');
    err.status = 403;
    err.code = 'ERR_FORBIDDEN';
    throw err;
  }

  return 'demo-org-uuid';
}

// -------------------------------------------------------------
// GET /api/v1/institutions/my-enrollment (Student view)
// -------------------------------------------------------------
router.get('/my-enrollment', authenticateToken, async (req, res, next) => {
  try {
    const enrollment = await dbGet(`
      SELECT e.*, 
        o.name AS organization_name, o.code AS organization_code,
        ay.name AS academic_year_name,
        d.name AS department_name, d.code AS department_code,
        c.name AS class_name, c.code AS class_code,
        s.name AS section_name
      FROM student_enrollments e
      JOIN organizations o ON e.organization_id = o.id
      JOIN academic_years ay ON e.academic_year_id = ay.id
      JOIN departments d ON e.department_id = d.id
      JOIN classes c ON e.class_id = c.id
      JOIN sections s ON e.section_id = s.id
      WHERE e.user_id = ? AND e.status IN ('ACTIVE', 'PENDING')
      ORDER BY CASE WHEN e.status = 'ACTIVE' THEN 1 ELSE 2 END
      LIMIT 1
    `, [req.user.id]);

    res.json({
      success: true,
      data: { enrollment: enrollment || null }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// GET /api/v1/institutions/my-assignments (Teacher view)
// -------------------------------------------------------------
router.get('/my-assignments', authenticateToken, async (req, res, next) => {
  try {
    const teacherId = req.user.id;
    const isTeacher = req.user.role === 'TEACHER' || req.user.role === 'CREATOR';
    const isAdmin = req.user.role === 'ORG_ADMIN' || req.user.role === 'SUPER_ADMIN' || req.user.role === 'ADMIN';

    const orgId = await getEffectiveOrgId(req);

    let allocations = [];
    if (isAdmin) {
      // Admins see all active allocations across org
      allocations = await dbAll(`
        SELECT ta.*, 
          u.name AS teacher_name, u.email AS teacher_email,
          d.name AS department_name, sub.name AS subject_name, sub.code AS subject_code,
          c.name AS class_name, s.name AS section_name, ay.name AS academic_year_name
        FROM teacher_assignments ta
        JOIN users u ON ta.teacher_id = u.id
        JOIN departments d ON ta.department_id = d.id
        JOIN subjects sub ON ta.subject_id = sub.id
        JOIN classes c ON ta.class_id = c.id
        JOIN sections s ON ta.section_id = s.id
        JOIN academic_years ay ON ta.academic_year_id = ay.id
        WHERE ta.organization_id = ? AND ta.is_active = 1
      `, [orgId]);
    } else {
      // Scoped teacher allocations
      allocations = await dbAll(`
        SELECT ta.*, 
          d.name AS department_name, sub.name AS subject_name, sub.code AS subject_code,
          c.name AS class_name, s.name AS section_name, ay.name AS academic_year_name
        FROM teacher_assignments ta
        JOIN departments d ON ta.department_id = d.id
        JOIN subjects sub ON ta.subject_id = sub.id
        JOIN classes c ON ta.class_id = c.id
        JOIN sections s ON ta.section_id = s.id
        JOIN academic_years ay ON ta.academic_year_id = ay.id
        WHERE ta.teacher_id = ? AND ta.is_active = 1
      `, [teacherId]);
    }

    // Extract unique sections and subjects taught
    const assignedSectionIds = [...new Set(allocations.map(a => a.section_id))];

    // Fetch eligible students in these sections
    let eligibleStudents = [];
    if (assignedSectionIds.length > 0) {
      const placeholders = assignedSectionIds.map(() => '?').join(',');
      eligibleStudents = await dbAll(`
        SELECT u.id, u.name, u.email, se.roll_number, se.section_id, s.name AS section_name, c.name AS class_name
        FROM student_enrollments se
        JOIN users u ON se.user_id = u.id
        JOIN sections s ON se.section_id = s.id
        JOIN classes c ON se.class_id = c.id
        WHERE se.section_id IN (${placeholders}) AND se.status = 'ACTIVE'
        ORDER BY s.name ASC, se.roll_number ASC, u.name ASC
      `, assignedSectionIds);
    }

    res.json({
      success: true,
      data: {
        allocations,
        sections: allocations.map(a => ({ id: a.section_id, name: a.section_name, class_name: a.class_name })),
        eligibleStudents,
        totalSections: assignedSectionIds.length,
        totalStudents: eligibleStudents.length
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// GET /api/v1/institutions/structure (All hierarchy entities)
// -------------------------------------------------------------
router.get('/structure', authenticateToken, async (req, res, next) => {
  try {
    const orgId = await getEffectiveOrgId(req);

    const organization = await dbGet(`SELECT * FROM organizations WHERE id = ?`, [orgId]);
    const academicYears = await dbAll(`SELECT * FROM academic_years WHERE organization_id = ? AND is_archived = 0 ORDER BY is_current DESC, name DESC`, [orgId]);
    const departments = await dbAll(`SELECT * FROM departments WHERE organization_id = ? AND is_archived = 0 ORDER BY name ASC`, [orgId]);
    const classes = await dbAll(`SELECT * FROM classes WHERE organization_id = ? AND is_archived = 0 ORDER BY name ASC`, [orgId]);
    const sections = await dbAll(`
      SELECT s.*, c.department_id, c.name AS class_name 
      FROM sections s 
      JOIN classes c ON s.class_id = c.id 
      WHERE c.organization_id = ? AND s.is_archived = 0 
      ORDER BY s.semester ASC, s.name ASC
    `, [orgId]);
    const subjects = await dbAll(`SELECT * FROM subjects WHERE organization_id = ? AND is_archived = 0 ORDER BY name ASC`, [orgId]);

    res.json({
      success: true,
      data: {
        organization,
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

// -------------------------------------------------------------
// GET /api/v1/institutions/colleges (List all colleges / orgs - public directory)
// -------------------------------------------------------------
router.get('/colleges', async (req, res, next) => {
  try {
    const colleges = await dbAll(`
      SELECT o.*,
        (SELECT COUNT(*) FROM departments d WHERE d.organization_id = o.id AND d.is_archived = 0) AS departments_count,
        (SELECT COUNT(*) FROM classes c WHERE c.organization_id = o.id AND c.is_archived = 0) AS classes_count,
        (SELECT COUNT(*) FROM sections s JOIN classes cl ON s.class_id = cl.id WHERE cl.organization_id = o.id AND s.is_archived = 0) AS sections_count,
        (SELECT COUNT(*) FROM student_enrollments se WHERE se.organization_id = o.id AND se.status = 'ACTIVE') AS students_count,
        (SELECT COUNT(DISTINCT ta.teacher_id) FROM teacher_assignments ta WHERE ta.organization_id = o.id AND ta.is_active = 1) AS teachers_count
      FROM organizations o
      WHERE o.is_archived = 0
      ORDER BY o.name ASC
    `);

    res.json({
      success: true,
      data: { colleges }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/colleges (Superadmin creates college)
// -------------------------------------------------------------
router.post('/colleges', authenticateToken, requireRole(['SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { name, code, type = 'COLLEGE', dept_term = 'Department', class_term = 'Program/Class' } = req.body;

    if (!name || !code) {
      return res.status(400).json({ success: false, error: { message: 'College name and institutional code are required' } });
    }

    const cleanCode = code.trim().toUpperCase();
    const existing = await dbGet(`SELECT id FROM organizations WHERE code = ?`, [cleanCode]);
    if (existing) {
      return res.status(409).json({ success: false, error: { message: `A college with code "${cleanCode}" already exists.` } });
    }

    const orgId = generateUUID();
    await dbRun(`
      INSERT INTO organizations (id, name, code, type, dept_term, class_term, is_archived)
      VALUES (?, ?, ?, ?, ?, ?, 0)
    `, [orgId, name.trim(), cleanCode, type, dept_term, class_term]);

    // Automatically seed an initial Academic Session (e.g. 2026-2027) so departments can be created immediately
    const ayId = generateUUID();
    await dbRun(`
      INSERT INTO academic_years (id, organization_id, name, start_date, end_date, is_current, is_archived)
      VALUES (?, ?, ?, ?, ?, 1, 0)
    `, [ayId, orgId, '2026-2027', '2026-07-01', '2027-06-30']);

    res.status(201).json({
      success: true,
      data: {
        message: `College "${name}" registered successfully.`,
        college: {
          id: orgId,
          name: name.trim(),
          code: cleanCode,
          type
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/request-college-registration (Public submission)
// -------------------------------------------------------------
router.post('/request-college-registration', async (req, res, next) => {
  try {
    const {
      collegeName,
      collegeCode = '',
      collegeType = 'COLLEGE',
      city,
      website,
      requesterName,
      requesterEmail,
      requesterRole = '',
      notes = ''
    } = req.body || {};

    const normalizedReqRole = String(requesterRole || '').trim().toUpperCase();
    const ALLOWED_HEAD_ROLES = ['INSTITUTION_HEAD', 'SCHOOL_HEAD', 'PRINCIPAL', 'DIRECTOR', 'DEAN', 'CHANCELLOR', 'VICE_CHANCELLOR', 'HEAD_OF_INSTITUTION', 'ORG_ADMIN', 'ADMIN'];
    if (!normalizedReqRole || ['STUDENT', 'LEARNER', 'TEACHER', 'CREATOR', 'FACULTY', 'INSTRUCTOR'].includes(normalizedReqRole) || !ALLOWED_HEAD_ROLES.includes(normalizedReqRole)) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ERR_ORG_REG_ROLE_FORBIDDEN',
          message: 'Only an authorized School/Institution Head (Principal, Director, Dean, or Institution Head) may request organization registration. Students and Teachers cannot register organizations.'
        }
      });
    }

    if (!collegeName || !collegeName.trim()) {
      return res.status(400).json({ success: false, error: { message: 'College or University name is required' } });
    }
    if (!requesterName || !requesterName.trim()) {
      return res.status(400).json({ success: false, error: { message: 'Authorized representative full name is required' } });
    }
    if (!requesterEmail || !requesterEmail.trim() || !requesterEmail.includes('@')) {
      return res.status(400).json({ success: false, error: { message: 'A valid primary institutional email address is required' } });
    }

    const id = generateUUID();
    await dbRun(`
      INSERT INTO college_registration_requests (id, college_name, college_code, college_type, city, website, requester_name, requester_email, requester_role, notes, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')
    `, [
      id,
      collegeName.trim(),
      collegeCode ? collegeCode.trim().toUpperCase() : null,
      ['COLLEGE', 'UNIVERSITY', 'SCHOOL', 'INSTITUTE', 'CORPORATE'].includes(String(collegeType).toUpperCase()) ? String(collegeType).toUpperCase() : 'COLLEGE',
      city ? city.trim() : null,
      website ? website.trim() : null,
      requesterName.trim(),
      requesterEmail.trim().toLowerCase(),
      normalizedReqRole,
      notes.trim()
    ]);

    // Send notification to Super Admins
    try {
      const admins = await dbAll(`SELECT id FROM users WHERE role IN ('SUPER_ADMIN', 'ADMIN')`);
      if (admins.length > 0) {
        await notifyUsers(admins.map(a => a.id), {
          title: 'New College Registration Request',
          message: `'${requesterName}' requested onboarding for '${collegeName.trim()}'.`,
          type: 'INFO',
          linkUrl: '/admin-dashboard'
        });
      }
    } catch (notifErr) {
      console.error('Error notifying admins of college request:', notifErr);
    }

    return res.status(201).json({
      success: true,
      data: {
        message: 'College registration request submitted successfully! Our administrative team will review and onboard your institution.',
        requestId: id
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// GET /api/v1/institutions/college-requests (Superadmin list requests)
// -------------------------------------------------------------
router.get('/college-requests', authenticateToken, requireRole(['SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { status = '', page = 1, limit = 50 } = req.query;
    const offset = (Math.max(1, parseInt(page, 10)) - 1) * Math.min(100, parseInt(limit, 10) || 50);
    const params = [];
    let whereClause = '';
    if (status && ['PENDING', 'APPROVED', 'REJECTED'].includes(status.toUpperCase())) {
      whereClause = 'WHERE status = ?';
      params.push(status.toUpperCase());
    }

    const countRow = await dbGet(`SELECT COUNT(*) AS total FROM college_registration_requests ${whereClause}`, params);
    const requests = await dbAll(`
      SELECT *
      FROM college_registration_requests
      ${whereClause}
      ORDER BY CASE WHEN status = 'PENDING' THEN 0 ELSE 1 END, created_at DESC
      LIMIT ? OFFSET ?
    `, [...params, Math.min(100, parseInt(limit, 10) || 50), offset]);

    res.json({
      success: true,
      data: {
        requests,
        pagination: {
          page: Math.max(1, parseInt(page, 10)),
          limit: Math.min(100, parseInt(limit, 10) || 50),
          total: countRow?.total || 0
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/college-requests/:id/approve (Superadmin)
// -------------------------------------------------------------
router.post('/college-requests/:id/approve', authenticateToken, requireRole(['SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { id } = req.params;
    const { code, type = 'COLLEGE', adminNotes = '' } = req.body || {};

    const reqRow = await dbGet(`SELECT * FROM college_registration_requests WHERE id = ?`, [id]);
    if (!reqRow) {
      return res.status(404).json({ success: false, error: { message: 'College registration request not found' } });
    }
    if (reqRow.status === 'APPROVED') {
      return res.status(400).json({ success: false, error: { message: 'This college registration request is already approved' } });
    }

    const baseCode = (code || reqRow.college_name.replace(/[^A-Za-z0-9]/g, '').slice(0, 6) || 'CLG').toUpperCase();
    let finalCode = baseCode;
    const existingCode = await dbGet(`SELECT id FROM organizations WHERE code = ?`, [finalCode]);
    if (existingCode) {
      finalCode = `${baseCode.slice(0, 4)}${Math.floor(100 + Math.random() * 900)}`;
    }

    const orgId = generateUUID();
    await dbRun(`
      INSERT INTO organizations (id, name, code, type, dept_term, class_term, is_archived)
      VALUES (?, ?, ?, ?, 'Department', 'Program/Class', 0)
    `, [orgId, reqRow.college_name.trim(), finalCode, type]);

    const ayId = generateUUID();
    await dbRun(`
      INSERT INTO academic_years (id, organization_id, name, start_date, end_date, is_current, is_archived)
      VALUES (?, ?, '2026-2027', '2026-07-01', '2027-06-30', 1, 0)
    `, [ayId, orgId]);

    await dbRun(`
      UPDATE college_registration_requests
      SET status = 'APPROVED'
      WHERE id = ?
    `, [id]);

    res.json({
      success: true,
      data: {
        message: `College "${reqRow.college_name}" approved and onboarded (${finalCode}).`,
        college: { id: orgId, name: reqRow.college_name.trim(), code: finalCode, type }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/college-requests/:id/reject (Superadmin)
// -------------------------------------------------------------
router.post('/college-requests/:id/reject', authenticateToken, requireRole(['SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { id } = req.params;
    const { adminNotes = '' } = req.body || {};

    const reqRow = await dbGet(`SELECT * FROM college_registration_requests WHERE id = ?`, [id]);
    if (!reqRow) {
      return res.status(404).json({ success: false, error: { message: 'College registration request not found' } });
    }

    await dbRun(`
      UPDATE college_registration_requests
      SET status = 'REJECTED'
      WHERE id = ?
    `, [id]);

    res.json({
      success: true,
      data: { message: `College registration request for "${reqRow.college_name}" rejected.` }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// GET /api/v1/institutions/colleges/:id/structure (Public hierarchy lookup)
// -------------------------------------------------------------
router.get('/colleges/:id/structure', async (req, res, next) => {
  try {
    const orgId = req.params.id;
    const organization = await dbGet(`SELECT * FROM organizations WHERE id = ?`, [orgId]);
    if (!organization) {
      return res.status(404).json({ success: false, error: { message: 'College not found' } });
    }

    const academicYears = await dbAll(`SELECT * FROM academic_years WHERE organization_id = ? AND is_archived = 0 ORDER BY is_current DESC, name DESC`, [orgId]);
    const departments = await dbAll(`SELECT * FROM departments WHERE organization_id = ? AND is_archived = 0 ORDER BY name ASC`, [orgId]);
    const classes = await dbAll(`SELECT * FROM classes WHERE organization_id = ? AND is_archived = 0 ORDER BY name ASC`, [orgId]);
    const sections = await dbAll(`
      SELECT s.*, c.department_id, c.name AS class_name 
      FROM sections s 
      JOIN classes c ON s.class_id = c.id 
      WHERE c.organization_id = ? AND s.is_archived = 0 
      ORDER BY s.semester ASC, s.name ASC
    `, [orgId]);
    const subjects = await dbAll(`SELECT * FROM subjects WHERE organization_id = ? AND is_archived = 0 ORDER BY name ASC`, [orgId]);

    res.json({
      success: true,
      data: {
        organization,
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

// -------------------------------------------------------------
// POST /api/v1/institutions/departments (Create Dept)
// -------------------------------------------------------------
router.post('/departments', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const orgId = await getEffectiveOrgId(req);
    const { name, code, description = '' } = req.body;

    if (!name || !code) {
      return res.status(400).json({ success: false, error: { message: 'Name and code are required' } });
    }

    const existing = await dbGet(`SELECT id FROM departments WHERE organization_id = ? AND code = ?`, [orgId, code]);
    if (existing) {
      return res.status(409).json({ success: false, error: { message: 'Department code already exists in this organization' } });
    }

    const id = generateUUID();
    await dbRun(`
      INSERT INTO departments (id, organization_id, name, code, description)
      VALUES (?, ?, ?, ?, ?)
    `, [id, orgId, name.trim(), code.trim().toUpperCase(), description.trim()]);

    const created = await dbGet(`SELECT * FROM departments WHERE id = ?`, [id]);
    res.status(201).json({ success: true, data: { ...created, department: created } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/classes (Create Class)
// -------------------------------------------------------------
router.post('/classes', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const orgId = await getEffectiveOrgId(req);
    const { department_id, name, code } = req.body;

    if (!department_id || !name || !code) {
      return res.status(400).json({ success: false, error: { message: 'Department, name and code are required' } });
    }

    const existing = await dbGet(`SELECT id FROM classes WHERE organization_id = ? AND department_id = ? AND code = ?`, [orgId, department_id, code]);
    if (existing) {
      return res.status(409).json({ success: false, error: { message: 'Class code already exists in this department' } });
    }

    const id = generateUUID();
    await dbRun(`
      INSERT INTO classes (id, organization_id, department_id, name, code)
      VALUES (?, ?, ?, ?, ?)
    `, [id, orgId, department_id, name.trim(), code.trim().toUpperCase()]);

    const created = await dbGet(`SELECT * FROM classes WHERE id = ?`, [id]);
    res.status(201).json({ success: true, data: { ...created, class: created } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/sections (Create Section)
// -------------------------------------------------------------
router.post('/sections', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { class_id, academic_year_id, name, capacity = 60, semester = 1 } = req.body;

    if (!class_id || !academic_year_id || !name) {
      return res.status(400).json({ success: false, error: { message: 'Class, academic year, and section name are required' } });
    }

    const existing = await dbGet(`SELECT id FROM sections WHERE class_id = ? AND academic_year_id = ? AND name = ? AND semester = ?`, [class_id, academic_year_id, name, semester]);
    if (existing) {
      return res.status(409).json({ success: false, error: { message: 'Section already exists for this class, academic year, and semester' } });
    }

    const id = generateUUID();
    await dbRun(`
      INSERT INTO sections (id, class_id, academic_year_id, name, capacity, semester)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [id, class_id, academic_year_id, name.trim(), capacity, parseInt(semester, 10) || 1]);

    const created = await dbGet(`SELECT * FROM sections WHERE id = ?`, [id]);
    res.status(201).json({ success: true, data: { ...created, section: created } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/subjects (Create Subject)
// -------------------------------------------------------------
router.post('/subjects', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const orgId = await getEffectiveOrgId(req);
    const { name, code, department_id = null, description = '' } = req.body;

    if (!name || !code) {
      return res.status(400).json({ success: false, error: { message: 'Subject name and code are required' } });
    }

    const existing = await dbGet(`SELECT id FROM subjects WHERE organization_id = ? AND code = ?`, [orgId, code]);
    if (existing) {
      return res.status(409).json({ success: false, error: { message: 'Subject code already exists in this organization' } });
    }

    const id = generateUUID();
    await dbRun(`
      INSERT INTO subjects (id, organization_id, department_id, name, code, description)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [id, orgId, department_id, name.trim(), code.trim().toUpperCase(), description.trim()]);

    const created = await dbGet(`SELECT * FROM subjects WHERE id = ?`, [id]);
    res.status(201).json({ success: true, data: { ...created, subject: created } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/students/enroll (Enroll Student)
// -------------------------------------------------------------
router.post('/students/enroll', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const orgId = await getEffectiveOrgId(req);
    let { user_id, academic_year_id, department_id, class_id, section_id, roll_number = null } = req.body;

    if (!user_id || !section_id) {
      return res.status(400).json({ success: false, error: { message: 'user_id and section_id are required' } });
    }

    if (!class_id || !department_id || !academic_year_id) {
      const sec = await dbGet(`
        SELECT s.id, s.academic_year_id, s.class_id, c.department_id 
        FROM sections s 
        JOIN classes c ON s.class_id = c.id 
        WHERE s.id = ?
      `, [section_id]);
      if (!sec) {
        return res.status(404).json({ success: false, error: { message: 'Section not found' } });
      }
      academic_year_id = academic_year_id || sec.academic_year_id;
      class_id = class_id || sec.class_id;
      department_id = department_id || sec.department_id;
    }

    // Check if user is a student
    const student = await dbGet(`SELECT id, role, organization_id FROM users WHERE id = ?`, [user_id]);
    if (!student) {
      return res.status(404).json({ success: false, error: { message: 'User not found' } });
    }

    // Update user organization_id
    await dbRun(`UPDATE users SET organization_id = ? WHERE id = ?`, [orgId, user_id]);

    const existingEnroll = await dbGet(`SELECT id FROM student_enrollments WHERE user_id = ? AND academic_year_id = ?`, [user_id, academic_year_id]);
    if (existingEnroll) {
      // Update existing enrollment
      await dbRun(`
        UPDATE student_enrollments
        SET department_id = ?, class_id = ?, section_id = ?, roll_number = ?, status = 'ACTIVE', updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `, [department_id, class_id, section_id, roll_number, existingEnroll.id]);

      const updated = await dbGet(`SELECT * FROM student_enrollments WHERE id = ?`, [existingEnroll.id]);
      return res.json({ success: true, data: { enrollment: updated, action: 'UPDATED' } });
    }

    const id = generateUUID();
    await dbRun(`
      INSERT INTO student_enrollments (id, user_id, organization_id, academic_year_id, department_id, class_id, section_id, roll_number, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
    `, [id, user_id, orgId, academic_year_id, department_id, class_id, section_id, roll_number]);

    const created = await dbGet(`SELECT * FROM student_enrollments WHERE id = ?`, [id]);
    res.status(201).json({ success: true, data: { enrollment: created, action: 'CREATED' } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// PUT /api/v1/institutions/students/:userId/transfer (Transfer Section Safely)
// -------------------------------------------------------------
router.put('/students/:userId/transfer', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { userId } = req.params;
    const target_section_id = req.body.target_section_id || req.body.targetSectionId;
    const target_class_id = req.body.target_class_id || req.body.targetClassId;

    if (!target_section_id) {
      return res.status(400).json({ success: false, error: { message: 'target_section_id is required' } });
    }

    const currentEnrollment = await dbGet(`SELECT * FROM student_enrollments WHERE user_id = ? AND status = 'ACTIVE'`, [userId]);
    if (!currentEnrollment) {
      return res.status(404).json({ success: false, error: { message: 'Active enrollment not found for student' } });
    }

    const targetSection = await dbGet(`SELECT * FROM sections WHERE id = ?`, [target_section_id]);
    if (!targetSection) {
      return res.status(404).json({ success: false, error: { message: 'Target section not found' } });
    }

    const newClassId = target_class_id || targetSection.class_id;

    // Update enrollment. Past assignments in `assignment_recipients` keep historical section_id snapshot untouched!
    await dbRun(`
      UPDATE student_enrollments
      SET section_id = ?, class_id = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [target_section_id, newClassId, currentEnrollment.id]);

    const updated = await dbGet(`SELECT * FROM student_enrollments WHERE id = ?`, [currentEnrollment.id]);
    res.json({
      success: true,
      data: {
        enrollment: updated,
        message: 'Student transferred successfully. Historical assignment snapshots preserved.'
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/teachers/assign (Allocate Teaching Assignment)
// -------------------------------------------------------------
router.post('/teachers/assign', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const orgId = await getEffectiveOrgId(req);
    let { teacher_id, academic_year_id, department_id, subject_id, class_id, section_id } = req.body;

    if (!teacher_id || !subject_id || !section_id) {
      return res.status(400).json({ success: false, error: { message: 'teacher_id, subject_id, and section_id are required' } });
    }

    if (!class_id || !department_id || !academic_year_id) {
      const sec = await dbGet(`
        SELECT s.id, s.academic_year_id, s.class_id, c.department_id 
        FROM sections s 
        JOIN classes c ON s.class_id = c.id 
        WHERE s.id = ?
      `, [section_id]);
      if (!sec) {
        return res.status(404).json({ success: false, error: { message: 'Section not found' } });
      }
      academic_year_id = academic_year_id || sec.academic_year_id;
      class_id = class_id || sec.class_id;
      department_id = department_id || sec.department_id;
    }

    // Ensure teacher belongs to this organization
    await dbRun(`UPDATE users SET organization_id = ? WHERE id = ?`, [orgId, teacher_id]);

    const existing = await dbGet(`
      SELECT id FROM teacher_assignments
      WHERE teacher_id = ? AND subject_id = ? AND section_id = ? AND academic_year_id = ?
    `, [teacher_id, subject_id, section_id, academic_year_id]);

    if (existing) {
      await dbRun(`UPDATE teacher_assignments SET is_active = 1 WHERE id = ?`, [existing.id]);
      const updated = await dbGet(`SELECT * FROM teacher_assignments WHERE id = ?`, [existing.id]);
      return res.json({ success: true, data: { allocation: updated } });
    }

    const id = generateUUID();
    await dbRun(`
      INSERT INTO teacher_assignments (id, teacher_id, organization_id, academic_year_id, department_id, subject_id, class_id, section_id, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
    `, [id, teacher_id, orgId, academic_year_id, department_id, subject_id, class_id, section_id]);

    const created = await dbGet(`SELECT * FROM teacher_assignments WHERE id = ?`, [id]);
    res.status(201).json({ success: true, data: { allocation: created } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// GET /api/v1/institutions/students (Search & list students by filter)
// -------------------------------------------------------------
router.get('/students', authenticateToken, async (req, res, next) => {
  try {
    const orgId = await getEffectiveOrgId(req);
    const { department_id, class_id, section_id, search = '' } = req.query;

    let query = `
      SELECT u.id, u.name, u.email, se.roll_number, se.status AS enrollment_status,
        d.name AS department_name, c.name AS class_name, s.name AS section_name, s.id AS section_id
      FROM student_enrollments se
      JOIN users u ON se.user_id = u.id
      JOIN departments d ON se.department_id = d.id
      JOIN classes c ON se.class_id = c.id
      JOIN sections s ON se.section_id = s.id
      WHERE se.organization_id = ? AND se.status = 'ACTIVE'
    `;
    const params = [orgId];

    if (department_id) {
      query += ` AND se.department_id = ?`;
      params.push(department_id);
    }
    if (class_id) {
      query += ` AND se.class_id = ?`;
      params.push(class_id);
    }
    if (section_id) {
      query += ` AND se.section_id = ?`;
      params.push(section_id);
    }
    if (search) {
      query += ` AND (u.name LIKE ? OR u.email LIKE ? OR se.roll_number LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    query += ` ORDER BY s.name ASC, se.roll_number ASC, u.name ASC LIMIT 200`;

    const students = await dbAll(query, params);
    res.json({ success: true, data: { students } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// GET /api/v1/institutions/teachers/pending - Org Admin gets pending teachers
// -------------------------------------------------------------
router.get('/teachers/pending', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const orgId = await getEffectiveOrgId(req);
    const teachers = await dbAll(`
      SELECT id, name, email, role, approval_status, created_at
      FROM users
      WHERE role IN ('TEACHER', 'CREATOR') 
        AND approval_status = 'PENDING'
        AND (organization_id = ? OR organization_id IS NULL)
      ORDER BY created_at DESC
    `, [orgId]);

    res.json({ success: true, data: { teachers } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/teachers/:userId/approve - Org Admin approves teacher
// -------------------------------------------------------------
router.post('/teachers/:userId/approve', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const orgId = await getEffectiveOrgId(req);
    const { userId } = req.params;

    const teacher = await dbGet(`SELECT id, name, email, role, approval_status FROM users WHERE id = ?`, [userId]);
    if (!teacher) {
      return res.status(404).json({ success: false, error: { message: 'Teacher user not found' } });
    }

    await dbRun(`UPDATE users SET approval_status = 'APPROVED', organization_id = ? WHERE id = ?`, [orgId, userId]);

    // Send in-app notification to the teacher
    await createNotification({
      userId,
      title: 'Teacher Account Approved',
      message: 'Your teacher account has been approved by the organization administrator. You now have full access to create quizzes, manage assessments, and assign work.',
      type: 'SUCCESS',
      linkUrl: '/creator'
    });

    res.json({
      success: true,
      data: {
        message: `Teacher ${teacher.name} has been approved successfully.`,
        teacher: { ...teacher, approval_status: 'APPROVED', organization_id: orgId }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/teachers/:userId/reject - Org Admin rejects teacher
// -------------------------------------------------------------
router.post('/teachers/:userId/reject', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { userId } = req.params;

    const teacher = await dbGet(`SELECT id, name, email FROM users WHERE id = ?`, [userId]);
    if (!teacher) {
      return res.status(404).json({ success: false, error: { message: 'Teacher user not found' } });
    }

    await dbRun(`UPDATE users SET approval_status = 'REJECTED' WHERE id = ?`, [userId]);

    await createNotification({
      userId,
      title: 'Teacher Account Registration Declined',
      message: 'Your registration request for a teacher account was reviewed and declined by the organization administrator.',
      type: 'WARNING'
    });

    res.json({
      success: true,
      data: {
        message: `Teacher registration for ${teacher.name} has been declined.`,
        teacher: { ...teacher, approval_status: 'REJECTED' }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/students/request-enrollment - Student requests section enrollment
// -------------------------------------------------------------
router.post('/students/request-enrollment', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { section_id, semester = null, roll_number = null } = req.body;

    if (!section_id) {
      return res.status(400).json({ success: false, error: { message: 'section_id is required' } });
    }

    // Lookup section hierarchy
    const sec = await dbGet(`
      SELECT s.id, s.name AS section_name, s.academic_year_id, s.class_id, s.semester,
             c.name AS class_name, c.department_id, c.organization_id,
             d.name AS department_name
      FROM sections s
      JOIN classes c ON s.class_id = c.id
      JOIN departments d ON c.department_id = d.id
      WHERE s.id = ?
    `, [section_id]);

    if (!sec) {
      return res.status(404).json({ success: false, error: { message: 'Selected section not found' } });
    }

    const studentSemester = semester ? parseInt(semester, 10) : (sec.semester || 1);

    // Check if user already has an ACTIVE or PENDING enrollment for this academic year
    const existing = await dbGet(`
      SELECT id, status, section_id FROM student_enrollments
      WHERE user_id = ? AND academic_year_id = ?
    `, [userId, sec.academic_year_id]);

    if (existing) {
      if (existing.status === 'ACTIVE') {
        return res.status(400).json({
          success: false,
          error: { message: 'You are already actively enrolled in this academic year.' }
        });
      }
      if (existing.status === 'PENDING') {
        return res.status(400).json({
          success: false,
          error: { message: 'You already have a pending enrollment request awaiting approval.' }
        });
      }
      // If REJECTED or ARCHIVED, allow re-request
      await dbRun(`
        UPDATE student_enrollments
        SET department_id = ?, class_id = ?, section_id = ?, semester = ?, roll_number = ?, status = 'PENDING',
            approved_by = NULL, approved_at = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `, [sec.department_id, sec.class_id, sec.id, studentSemester, roll_number, existing.id]);

      const updated = await dbGet(`SELECT * FROM student_enrollments WHERE id = ?`, [existing.id]);
      await notifyAdminsAndTeachers(sec, req.user);
      return res.json({
        success: true,
        data: { enrollment: updated, message: 'Enrollment request re-submitted. Awaiting approval.' }
      });
    }

    const enrollmentId = generateUUID();
    await dbRun(`
      INSERT INTO student_enrollments (
        id, user_id, organization_id, academic_year_id, department_id, class_id, section_id, semester, roll_number, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')
    `, [enrollmentId, userId, sec.organization_id, sec.academic_year_id, sec.department_id, sec.class_id, sec.id, studentSemester, roll_number]);

    // Ensure student organization is updated
    await dbRun(`UPDATE users SET organization_id = ? WHERE id = ?`, [sec.organization_id, userId]);

    const created = await dbGet(`SELECT * FROM student_enrollments WHERE id = ?`, [enrollmentId]);
    await notifyAdminsAndTeachers(sec, req.user);

    res.status(201).json({
      success: true,
      data: {
        enrollment: created,
        message: `Enrollment request for ${sec.section_name} submitted successfully. Awaiting teacher or admin approval.`
      }
    });
  } catch (err) {
    next(err);
  }
});

// Helper to notify both Org Admins and Section Teachers of enrollment requests
async function notifyAdminsAndTeachers(sectionData, student) {
  try {
    const adminRows = await dbAll(`
      SELECT id FROM users 
      WHERE (organization_id = ? OR organization_id IS NULL) 
        AND role IN ('ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN')
    `, [sectionData.organization_id]);

    const teacherRows = await dbAll(`
      SELECT teacher_id AS id FROM teacher_assignments
      WHERE section_id = ? AND is_active = 1
    `, [sectionData.id]);

    const recipientIds = [...new Set([...adminRows.map(r => r.id), ...teacherRows.map(r => r.id)])];

    if (recipientIds.length > 0) {
      await notifyUsers(recipientIds, {
        title: 'New Student Enrollment Request',
        message: `${student.name || 'A student'} requested enrollment in section '${sectionData.section_name}' (${sectionData.class_name}).`,
        type: 'ACTION_REQUIRED',
        linkUrl: '/creator'
      });
    }
  } catch (err) {
    console.error('[Institutions] notifyAdminsAndTeachers error:', err);
  }
}

// -------------------------------------------------------------
// GET /api/v1/institutions/enrollments/pending - Get pending student enrollments
// -------------------------------------------------------------
router.get('/enrollments/pending', authenticateToken, requireRole(['TEACHER', 'CREATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const userId = req.user.id;
    const isOrgAdmin = ['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(req.user.role);
    const orgId = await getEffectiveOrgId(req);

    let enrollments = [];

    if (isOrgAdmin) {
      enrollments = await dbAll(`
        SELECT se.*, 
               u.name AS student_name, u.email AS student_email,
               s.name AS section_name, c.name AS class_name, d.name AS department_name,
               ay.name AS academic_year_name
        FROM student_enrollments se
        JOIN users u ON se.user_id = u.id
        JOIN sections s ON se.section_id = s.id
        JOIN classes c ON se.class_id = c.id
        JOIN departments d ON se.department_id = d.id
        JOIN academic_years ay ON se.academic_year_id = ay.id
        WHERE se.status = 'PENDING' AND se.organization_id = ?
        ORDER BY se.enrolled_at DESC
      `, [orgId]);
    } else {
      // Teacher: only enrollments for sections they teach
      const teacherSections = await dbAll(`
        SELECT DISTINCT section_id FROM teacher_assignments
        WHERE teacher_id = ? AND is_active = 1
      `, [userId]);

      const secIds = teacherSections.map(t => t.section_id);
      if (secIds.length > 0) {
        const placeholders = secIds.map(() => '?').join(',');
        enrollments = await dbAll(`
          SELECT se.*, 
                 u.name AS student_name, u.email AS student_email,
                 s.name AS section_name, c.name AS class_name, d.name AS department_name,
                 ay.name AS academic_year_name
          FROM student_enrollments se
          JOIN users u ON se.user_id = u.id
          JOIN sections s ON se.section_id = s.id
          JOIN classes c ON se.class_id = c.id
          JOIN departments d ON se.department_id = d.id
          JOIN academic_years ay ON se.academic_year_id = ay.id
          WHERE se.status = 'PENDING' AND se.section_id IN (${placeholders})
          ORDER BY se.enrolled_at DESC
        `, secIds);
      }
    }

    res.json({ success: true, data: { pendingEnrollments: enrollments } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/enrollments/:id/approve - Teacher OR Org Admin approves student enrollment
// -------------------------------------------------------------
router.post('/enrollments/:id/approve', authenticateToken, requireRole(['TEACHER', 'CREATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const isOrgAdmin = ['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(req.user.role);

    const enrollment = await dbGet(`
      SELECT se.*, s.name AS section_name, c.name AS class_name, u.name AS student_name
      FROM student_enrollments se
      JOIN sections s ON se.section_id = s.id
      JOIN classes c ON se.class_id = c.id
      JOIN users u ON se.user_id = u.id
      WHERE se.id = ?
    `, [id]);

    if (!enrollment) {
      return res.status(404).json({ success: false, error: { message: 'Enrollment record not found' } });
    }

    if (enrollment.status !== 'PENDING') {
      return res.status(400).json({ success: false, error: { message: `Enrollment is already in status: ${enrollment.status}` } });
    }

    // If teacher, verify they teach this section
    if (!isOrgAdmin) {
      const authAssignment = await dbGet(`
        SELECT id FROM teacher_assignments 
        WHERE teacher_id = ? AND section_id = ? AND is_active = 1
      `, [userId, enrollment.section_id]);

      if (!authAssignment) {
        return res.status(403).json({
          success: false,
          error: { message: 'You are not assigned to teach this section and cannot approve this student.' }
        });
      }
    }

    await dbRun(`
      UPDATE student_enrollments
      SET status = 'ACTIVE', approved_by = ?, approved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [userId, id]);

    // Synchronously activate user institutional access
    await dbRun(`
      UPDATE users
      SET approval_status = 'APPROVED', organization_id = COALESCE(organization_id, ?), updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [enrollment.organization_id, enrollment.user_id]);

    // Send in-app notification to the approved student
    await createNotification({
      userId: enrollment.user_id,
      title: 'Enrollment Approved!',
      message: `Your enrollment in section '${enrollment.section_name}' (${enrollment.class_name}) has been approved. You now have access to all tests and coursework for this class.`,
      type: 'SUCCESS',
      linkUrl: '/student/quizzes'
    });

    res.json({
      success: true,
      data: {
        message: `Student ${enrollment.student_name} enrolled successfully into section ${enrollment.section_name}.`,
        enrollmentId: id,
        status: 'ACTIVE'
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/enrollments/:id/reject - Teacher OR Org Admin rejects student enrollment
// -------------------------------------------------------------
router.post('/enrollments/:id/reject', authenticateToken, requireRole(['TEACHER', 'CREATOR', 'ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const isOrgAdmin = ['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(req.user.role);

    const enrollment = await dbGet(`
      SELECT se.*, s.name AS section_name, c.name AS class_name, u.name AS student_name
      FROM student_enrollments se
      JOIN sections s ON se.section_id = s.id
      JOIN classes c ON se.class_id = c.id
      JOIN users u ON se.user_id = u.id
      WHERE se.id = ?
    `, [id]);

    if (!enrollment) {
      return res.status(404).json({ success: false, error: { message: 'Enrollment record not found' } });
    }

    if (!isOrgAdmin) {
      const authAssignment = await dbGet(`
        SELECT id FROM teacher_assignments 
        WHERE teacher_id = ? AND section_id = ? AND is_active = 1
      `, [userId, enrollment.section_id]);

      if (!authAssignment) {
        return res.status(403).json({
          success: false,
          error: { message: 'You are not assigned to teach this section and cannot review this student.' }
        });
      }
    }

    await dbRun(`
      UPDATE student_enrollments
      SET status = 'REJECTED', approved_by = ?, approved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [userId, id]);

    // Check if user has any other active enrollments; if none, reflect REJECTED status on user account
    const otherActive = await dbGet(`
      SELECT id FROM student_enrollments WHERE user_id = ? AND status = 'ACTIVE'
    `, [enrollment.user_id]);
    if (!otherActive) {
      await dbRun(`UPDATE users SET approval_status = 'REJECTED', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [enrollment.user_id]);
    }

    // Send in-app notification to student
    await createNotification({
      userId: enrollment.user_id,
      title: 'Enrollment Request Declined',
      message: `Your enrollment request for section '${enrollment.section_name}' was not approved. You can submit an appeal with corrected data.`,
      type: 'WARNING',
      linkUrl: '/student'
    });

    res.json({
      success: true,
      data: {
        message: `Enrollment request for ${enrollment.student_name} was rejected.`,
        enrollmentId: id,
        status: 'REJECTED'
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/students/:userId/approve - Org Admin directly approves student
// -------------------------------------------------------------
router.post('/students/:userId/approve', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const orgId = await getEffectiveOrgId(req);
    const { userId } = req.params;

    const student = await dbGet(`SELECT id, name, email, role, approval_status, organization_id FROM users WHERE id = ?`, [userId]);
    if (!student) {
      return res.status(404).json({ success: false, error: { message: 'Student user not found' } });
    }

    const targetOrgId = student.organization_id || orgId;
    await dbRun(`UPDATE users SET approval_status = 'APPROVED', organization_id = ? WHERE id = ?`, [targetOrgId, userId]);

    // Activate any pending student enrollments
    await dbRun(`
      UPDATE student_enrollments
      SET status = 'ACTIVE', approved_by = ?, approved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ? AND status = 'PENDING'
    `, [req.user.id, userId]);

    await createNotification({
      userId,
      title: 'Student Account Approved',
      message: 'Your institutional student account has been approved. You now have full access to class coursework and quizzes.',
      type: 'SUCCESS',
      linkUrl: '/student'
    });

    res.json({
      success: true,
      data: {
        message: `Student ${student.name} approved successfully.`,
        student: { ...student, approval_status: 'APPROVED', organization_id: targetOrgId }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/students/:userId/reject - Org Admin rejects student
// -------------------------------------------------------------
router.post('/students/:userId/reject', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { userId } = req.params;

    const student = await dbGet(`SELECT id, name, email FROM users WHERE id = ?`, [userId]);
    if (!student) {
      return res.status(404).json({ success: false, error: { message: 'Student user not found' } });
    }

    await dbRun(`UPDATE users SET approval_status = 'REJECTED' WHERE id = ?`, [userId]);
    await dbRun(`
      UPDATE student_enrollments
      SET status = 'REJECTED', approved_by = ?, approved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ? AND status = 'PENDING'
    `, [req.user.id, userId]);

    await createNotification({
      userId,
      title: 'Student Registration Declined',
      message: 'Your institutional registration was declined. You can submit an appeal with updated credentials.',
      type: 'WARNING'
    });

    res.json({
      success: true,
      data: {
        message: `Student ${student.name} registration declined.`,
        student: { ...student, approval_status: 'REJECTED' }
      }
    });
  } catch (err) {
    next(err);
  }
});

// =============================================================
// TEACHER TRANSFER SYSTEM
// =============================================================

// -------------------------------------------------------------
// POST /api/v1/institutions/teachers/request-transfer - Teacher requests transfer to another college
// -------------------------------------------------------------
router.post('/teachers/request-transfer', authenticateToken, requireRole(['TEACHER', 'CREATOR']), async (req, res, next) => {
  try {
    const teacherId = req.user.id;
    const { toOrganizationId, toDepartmentId, newTeacherId, reason } = req.body;

    if (!toOrganizationId) {
      return res.status(400).json({ success: false, error: { message: 'Target institution/college is required for transfer.' } });
    }

    // Check target organization exists
    const targetOrg = await dbGet(`SELECT id, name FROM organizations WHERE id = ?`, [toOrganizationId]);
    if (!targetOrg) {
      return res.status(404).json({ success: false, error: { message: 'Target institution not found.' } });
    }

    // Teacher's current user record
    const teacher = await dbGet(`SELECT id, name, email, organization_id, teacher_id FROM users WHERE id = ?`, [teacherId]);
    if (!teacher) {
      return res.status(404).json({ success: false, error: { message: 'Teacher record not found.' } });
    }

    if (teacher.organization_id === toOrganizationId) {
      return res.status(400).json({ success: false, error: { message: 'You are already registered under this institution.' } });
    }

    // Check if there is already a pending transfer request
    const existingPending = await dbGet(`
      SELECT id FROM teacher_transfer_requests 
      WHERE teacher_id = ? AND status = 'PENDING'
    `, [teacherId]);

    if (existingPending) {
      return res.status(400).json({
        success: false,
        error: { message: 'You already have an active pending transfer request. Please wait for administration review or cancel it before submitting a new one.' }
      });
    }

    const transferId = crypto.randomUUID();
    const finalTeacherId = newTeacherId ? newTeacherId.trim() : teacher.teacher_id;

    await dbRun(`
      INSERT INTO teacher_transfer_requests 
      (id, teacher_id, from_organization_id, to_organization_id, to_department_id, new_teacher_id, reason, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')
    `, [
      transferId,
      teacherId,
      teacher.organization_id || null,
      toOrganizationId,
      toDepartmentId || null,
      finalTeacherId,
      reason ? reason.trim() : null
    ]);

    // Notify administrators of the target organization
    const { notifyUsers } = require('../services/notificationService');
    const targetAdmins = await dbAll(`
      SELECT id FROM users 
      WHERE (role = 'SUPER_ADMIN') OR (role IN ('ORG_ADMIN', 'ADMIN') AND organization_id = ?)
    `, [toOrganizationId]);

    if (targetAdmins.length > 0) {
      await notifyUsers(targetAdmins.map(a => a.id), {
        title: 'Incoming Faculty Transfer Request',
        message: `Instructor '${teacher.name}' (${teacher.email}) has requested transfer to ${targetOrg.name}.`,
        type: 'ACTION_REQUIRED',
        linkUrl: '/super-admin'
      });
    }

    res.status(201).json({
      success: true,
      data: {
        message: `Transfer request to ${targetOrg.name} submitted successfully. Pending administrative review.`,
        transferId,
        targetOrganization: targetOrg.name
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// GET /api/v1/institutions/teachers/my-transfers - Teacher views their transfer history
// -------------------------------------------------------------
router.get('/teachers/my-transfers', authenticateToken, requireRole(['TEACHER', 'CREATOR']), async (req, res, next) => {
  try {
    const teacherId = req.user.id;
    const transfers = await dbAll(`
      SELECT ttr.*,
             from_org.name AS from_organization_name,
             to_org.name AS to_organization_name,
             dept.name AS to_department_name
      FROM teacher_transfer_requests ttr
      LEFT JOIN organizations from_org ON ttr.from_organization_id = from_org.id
      JOIN organizations to_org ON ttr.to_organization_id = to_org.id
      LEFT JOIN departments dept ON ttr.to_department_id = dept.id
      WHERE ttr.teacher_id = ?
      ORDER BY ttr.created_at DESC
    `, [teacherId]);

    res.json({ success: true, data: { transfers } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// GET /api/v1/institutions/teachers/transfer-requests - Org Admin / Super Admin lists transfer requests
// -------------------------------------------------------------
router.get('/teachers/transfer-requests', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const isSuperAdmin = req.user.role === 'SUPER_ADMIN';
    const orgId = await getEffectiveOrgId(req);

    let query = `
      SELECT ttr.*,
             u.name AS teacher_name, u.email AS teacher_email, u.teacher_id AS current_teacher_id,
             from_org.name AS from_organization_name,
             to_org.name AS to_organization_name,
             dept.name AS to_department_name,
             reviewer.name AS reviewer_name
      FROM teacher_transfer_requests ttr
      JOIN users u ON ttr.teacher_id = u.id
      LEFT JOIN organizations from_org ON ttr.from_organization_id = from_org.id
      JOIN organizations to_org ON ttr.to_organization_id = to_org.id
      LEFT JOIN departments dept ON ttr.to_department_id = dept.id
      LEFT JOIN users reviewer ON ttr.reviewed_by = reviewer.id
    `;
    const params = [];

    if (!isSuperAdmin) {
      query += ` WHERE ttr.to_organization_id = ? OR ttr.from_organization_id = ? `;
      params.push(orgId, orgId);
    }

    query += ` ORDER BY CASE WHEN ttr.status = 'PENDING' THEN 0 ELSE 1 END, ttr.created_at DESC `;

    const requests = await dbAll(query, params);
    res.json({ success: true, data: { requests } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/teachers/transfer-requests/:id/approve - Approve teacher transfer
// -------------------------------------------------------------
router.post('/teachers/transfer-requests/:id/approve', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { id } = req.params;
    const reviewerId = req.user.id;

    const request = await dbGet(`
      SELECT ttr.*, u.name AS teacher_name, u.email AS teacher_email, to_org.name AS to_org_name
      FROM teacher_transfer_requests ttr
      JOIN users u ON ttr.teacher_id = u.id
      JOIN organizations to_org ON ttr.to_organization_id = to_org.id
      WHERE ttr.id = ?
    `, [id]);

    if (!request) {
      return res.status(404).json({ success: false, error: { message: 'Transfer request not found' } });
    }

    if (request.status !== 'PENDING') {
      return res.status(400).json({ success: false, error: { message: `Request is already ${request.status.toLowerCase()}` } });
    }

    // Update request status
    await dbRun(`
      UPDATE teacher_transfer_requests
      SET status = 'APPROVED', reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [reviewerId, id]);

    // Update teacher user affiliation to the new organization
    await dbRun(`
      UPDATE users
      SET organization_id = ?, teacher_id = COALESCE(?, teacher_id), approval_status = 'APPROVED', updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [request.to_organization_id, request.new_teacher_id, request.teacher_id]);

    // Deactivate previous active section assignments from previous institution
    await dbRun(`
      UPDATE teacher_assignments
      SET is_active = 0, updated_at = CURRENT_TIMESTAMP
      WHERE teacher_id = ?
    `, [request.teacher_id]);

    // Notify teacher
    await createNotification({
      userId: request.teacher_id,
      title: 'Institutional Transfer Approved!',
      message: `Your transfer to ${request.to_org_name} has been approved. You are now formally affiliated with your new institution.`,
      type: 'SUCCESS',
      linkUrl: '/creator'
    });

    res.json({
      success: true,
      data: {
        message: `Teacher ${request.teacher_name} transferred successfully to ${request.to_org_name}.`,
        transferId: id,
        status: 'APPROVED'
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/institutions/teachers/transfer-requests/:id/reject - Reject teacher transfer
// -------------------------------------------------------------
router.post('/teachers/transfer-requests/:id/reject', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { id } = req.params;
    const reviewerId = req.user.id;

    const request = await dbGet(`
      SELECT ttr.*, u.name AS teacher_name, to_org.name AS to_org_name
      FROM teacher_transfer_requests ttr
      JOIN users u ON ttr.teacher_id = u.id
      JOIN organizations to_org ON ttr.to_organization_id = to_org.id
      WHERE ttr.id = ?
    `, [id]);

    if (!request) {
      return res.status(404).json({ success: false, error: { message: 'Transfer request not found' } });
    }

    if (request.status !== 'PENDING') {
      return res.status(400).json({ success: false, error: { message: `Request is already ${request.status.toLowerCase()}` } });
    }

    await dbRun(`
      UPDATE teacher_transfer_requests
      SET status = 'REJECTED', reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [reviewerId, id]);

    await createNotification({
      userId: request.teacher_id,
      title: 'Transfer Request Declined',
      message: `Your transfer request to ${request.to_org_name} was reviewed and declined by administration.`,
      type: 'WARNING',
      linkUrl: '/profile'
    });

    res.json({
      success: true,
      data: {
        message: `Transfer request for ${request.teacher_name} was declined.`,
        transferId: id,
        status: 'REJECTED'
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
