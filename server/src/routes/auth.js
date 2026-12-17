const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { dbGet, dbRun, dbAll } = require('../database');
const { signAccessToken, signRefreshToken, verifyRefreshToken, authenticateToken, normalizeRole } = require('../middleware/auth');
const { rateLimiter } = require('../middleware/rateLimiter');
const { 
  generateSecureToken, 
  hashToken, 
  sendVerificationEmail, 
  sendPasswordResetEmail 
} = require('../services/emailService');

const router = express.Router();

// Helper: Email format validator
function isValidEmail(email) {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(String(email).toLowerCase());
}

// Helper: Strict Password complexity validator (min 8 chars, 1 uppercase, 1 lowercase, 1 digit, 1 special character)
function validatePassword(password) {
  if (!password || typeof password !== 'string') return false;
  if (password.length < 8) return false;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecial = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(password);
  return hasUpper && hasLower && hasNumber && hasSpecial;
}

// -------------------------------------------------------------
// 1. User Registration (POST /api/v1/auth/register)
// -------------------------------------------------------------
router.post(
  '/register',
  rateLimiter({ windowMs: 60 * 1000, maxRequests: 5, message: 'Too many registration attempts. Please wait.' }),
  async (req, res, next) => {
    try {
      const { name, email, password, passwordConfirmation } = req.body;

      // Validation
      if (!name || !name.trim()) {
        return res.status(400).json({
          success: false,
          error: { code: 'ERR_VALIDATION', message: 'Name is required' }
        });
      }

      if (!email || !isValidEmail(email)) {
        return res.status(400).json({
          success: false,
          error: { code: 'ERR_VALIDATION', message: 'A valid email address is required' }
        });
      }

      if (!validatePassword(password)) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'ERR_VALIDATION',
            message: 'Password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, one number, and one special symbol (e.g. !@#$%).'
          }
        });
      }

      if (password !== passwordConfirmation) {
        return res.status(400).json({
          success: false,
          error: { code: 'ERR_VALIDATION', message: 'Password confirmation does not match' }
        });
      }

      const cleanEmail = email.trim().toLowerCase();
      const cleanName = name.trim();

      // Determine workspace accountType & role safely
      const explicitIndividual = req.body.accountType === 'INDIVIDUAL';
      const isInstitutional = !explicitIndividual && (req.body.accountType === 'INSTITUTIONAL' || !!req.body.organizationId);
      const accountTypeVal = explicitIndividual ? 'INDIVIDUAL' : 'INSTITUTIONAL';
      const targetOrgId = isInstitutional ? (req.body.organizationId || null) : null;

      // Scoped duplicate check: same email may exist once in INDIVIDUAL and once per institution
      const existingUser = await dbGet(
        `SELECT id FROM users WHERE LOWER(email) = ? AND account_type = ? AND COALESCE(organization_id, '') = COALESCE(?, '')`,
        [cleanEmail, accountTypeVal, targetOrgId || '']
      );
      if (existingUser) {
        return res.status(409).json({
          success: false,
          error: { code: 'ERR_DUPLICATE_EMAIL', message: `An ${accountTypeVal.toLowerCase()} account with this email address already exists` }
        });
      }

      // Hash password (bcrypt 10 rounds)
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(password, salt);
      const userId = crypto.randomUUID();

      let assignedRole = explicitIndividual ? 'TEACHER' : 'STUDENT';
      if (!explicitIndividual && req.body.role) {
        const requested = normalizeRole(req.body.role);
        if (['STUDENT', 'TEACHER'].includes(requested)) {
          assignedRole = requested;
        }
      }

      // Individual accounts are approved immediately; Institutional accounts require Admin / Teacher approval
      const initialApproval = explicitIndividual
        ? 'APPROVED'
        : (isInstitutional ? 'PENDING' : (assignedRole === 'TEACHER' ? 'PENDING' : 'APPROVED'));

      const isAutoVerify = req.headers['x-auto-verify'] === 'true'
        || (process.env.NODE_ENV !== 'test' && req.headers['x-require-verification'] !== 'true')
        || process.env.AUTO_VERIFY === 'true';
      const isVerifiedVal = isAutoVerify ? 1 : 0;

      const teacherIdVal = !explicitIndividual && assignedRole === 'TEACHER' ? (req.body.teacherId ? req.body.teacherId.trim() : null) : null;
      const studentIdVal = !explicitIndividual && assignedRole === 'STUDENT' ? ((req.body.studentId || req.body.rollNumber) ? (req.body.studentId || req.body.rollNumber).trim() : null) : null;
      const avatarUrlVal = req.body.avatarUrl || null;

      await dbRun(
        `INSERT INTO users (id, email, password_hash, name, role, account_type, organization_id, is_verified, approval_status, avatar_url, teacher_id, student_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [userId, cleanEmail, passwordHash, cleanName, assignedRole, accountTypeVal, targetOrgId, isVerifiedVal, initialApproval, avatarUrlVal, teacherIdVal, studentIdVal]
      );

      // If registered under an academic section in institutional mode, record pending student enrollment
      if (isInstitutional && assignedRole === 'STUDENT' && req.body.sectionId) {
        try {
          const sec = await dbGet(`
            SELECT s.id, s.academic_year_id, s.class_id, s.semester, c.department_id, c.organization_id
            FROM sections s
            JOIN classes c ON s.class_id = c.id
            WHERE s.id = ?
          `, [req.body.sectionId]);

          if (sec) {
            const studentSemester = req.body.semester ? parseInt(req.body.semester, 10) : (sec.semester || 1);
            await dbRun(`
              INSERT OR REPLACE INTO student_enrollments 
              (id, user_id, organization_id, academic_year_id, department_id, class_id, section_id, semester, roll_number, status)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')
            `, [crypto.randomUUID(), userId, sec.organization_id, sec.academic_year_id, sec.department_id, sec.class_id, sec.id, studentSemester, req.body.rollNumber || null]);

            const { notifyUsers } = require('../services/notificationService');
            const teachers = await dbAll(`SELECT DISTINCT teacher_id AS id FROM teacher_assignments WHERE section_id = ? AND is_active = 1`, [sec.id]);
            const admins = await dbAll(`SELECT id FROM users WHERE role IN ('ORG_ADMIN', 'SUPER_ADMIN') AND (organization_id = ? OR organization_id IS NULL)`, [sec.organization_id]);
            const recipientIds = [...new Set([...teachers.map(t => t.id), ...admins.map(a => a.id)])];
            if (recipientIds.length > 0) {
              await notifyUsers(recipientIds, {
                title: 'New Student Enrollment Approval',
                message: `Student '${cleanName}' registered under section and awaits verification.`,
                type: 'ACTION_REQUIRED',
                linkUrl: '/admin-dashboard'
              });
            }
          }
        } catch (enrollErr) {
          console.error('[Auth] Error setting up student enrollment on register:', enrollErr);
        }
      }

      // If teacher registered, notify all Organization / Super Admins
      if (assignedRole === 'TEACHER') {
        try {
          const { notifyUsers } = require('../services/notificationService');
          const admins = await dbAll(`SELECT id FROM users WHERE role IN ('ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN')`);
          if (admins.length > 0) {
            await notifyUsers(admins.map(a => a.id), {
              title: 'Teacher Approval Required',
              message: `New teacher '${cleanName}' (${cleanEmail}) registered and is awaiting approval.`,
              type: 'ACTION_REQUIRED',
              linkUrl: '/super-admin'
            });
          }
        } catch (notifErr) {
          console.error('[Auth] Failed to send teacher registration notification:', notifErr);
        }
      }

      // Generate Verification Token
      const rawToken = generateSecureToken();
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(); // 24 hours

      await dbRun(
        `INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
        [crypto.randomUUID(), userId, tokenHash, expiresAt]
      );

      // Dispatch verification email
      await sendVerificationEmail(cleanEmail, rawToken, cleanName);

      // Audit log
      await dbRun(
        `INSERT INTO audit_logs (user_id, action, details) VALUES (?, 'USER_REGISTERED', ?)`,
        [userId, `User '${cleanEmail}' registered with role ${assignedRole}`]
      );

      return res.status(201).json({
        success: true,
        data: {
          user: {
            id: userId,
            name: cleanName,
            email: cleanEmail,
            role: assignedRole,
            workspaceType: accountTypeVal,
            isVerified: isVerifiedVal === 1
          },
          message: isAutoVerify
            ? 'Account created successfully! You can now log in directly.'
            : 'Account created. Please check your email to verify your account.'
        }
      });
    } catch (err) {
      next(err);
    }
  }
);

// -------------------------------------------------------------
// 2. User Login (POST /api/v1/auth/login)
// -------------------------------------------------------------
router.post(
  '/login',
  rateLimiter({ windowMs: 60 * 1000, maxRequests: 10, message: 'Too many login attempts. Please try again in a minute.' }),
  async (req, res, next) => {
    try {
      const { email, password, loginMode, organizationId } = req.body;

      if (!email || !password) {
        return res.status(400).json({
          success: false,
          error: { code: 'ERR_VALIDATION', message: 'Email and password are required' }
        });
      }

      const cleanEmail = email.trim().toLowerCase();
      const candidates = await dbAll(`SELECT * FROM users WHERE LOWER(email) = ?`, [cleanEmail]);

      if (!candidates || candidates.length === 0) {
        return res.status(401).json({
          success: false,
          error: { code: 'ERR_INVALID_CREDENTIALS', message: 'Invalid email or password' }
        });
      }

      let pool = candidates;
      if (loginMode === 'INDIVIDUAL') {
        pool = candidates.filter(u => (u.account_type || 'INSTITUTIONAL') === 'INDIVIDUAL');
        if (pool.length === 0) {
          return res.status(401).json({
            success: false,
            error: { code: 'ERR_WRONG_PORTAL', message: 'No Individual QUBEIX account found for this email. Use School / College Login or register an Individual account.' }
          });
        }
      } else if (loginMode === 'INSTITUTIONAL') {
        pool = candidates.filter(u => (u.account_type || 'INSTITUTIONAL') === 'INSTITUTIONAL');
        if (organizationId) {
          const orgFiltered = pool.filter(u => u.organization_id === organizationId);
          if (orgFiltered.length > 0) pool = orgFiltered;
        }
        if (pool.length === 0) {
          return res.status(401).json({
            success: false,
            error: { code: 'ERR_WRONG_PORTAL', message: 'No Institutional account found for this email. Use Individual Login or register under your college.' }
          });
        }
      }

      let user = null;
      for (const candidate of pool) {
        if (await bcrypt.compare(password, candidate.password_hash)) {
          user = candidate;
          break;
        }
      }

      if (!user) {
        return res.status(401).json({
          success: false,
          error: { code: 'ERR_INVALID_CREDENTIALS', message: 'Invalid email or password' }
        });
      }

      if (user.account_status === 'SUSPENDED' || user.account_status === 'LOCKED') {
        return res.status(403).json({
          success: false,
          error: {
            code: `ERR_ACCOUNT_${user.account_status}`,
            message: `This account has been ${user.account_status.toLowerCase()}. Please contact Platform Support.`
          }
        });
      }

      // Check Institutional Approval Status Gate
      if (user.approval_status === 'PENDING') {
        let orgName = 'your institution';
        if (user.organization_id) {
          const org = await dbGet(`SELECT name FROM organizations WHERE id = ?`, [user.organization_id]);
          if (org) orgName = org.name;
        }
        return res.status(403).json({
          success: false,
          error: {
            code: 'ERR_APPROVAL_PENDING',
            message: `Your account under ${orgName} is pending administrator or instructor approval. You will be able to access the platform once approved.`,
            institutionName: orgName
          }
        });
      }

      if (user.approval_status === 'REJECTED') {
        let orgName = 'your institution';
        if (user.organization_id) {
          const org = await dbGet(`SELECT name FROM organizations WHERE id = ?`, [user.organization_id]);
          if (org) orgName = org.name;
        }
        return res.status(403).json({
          success: false,
          error: {
            code: 'ERR_APPROVAL_REJECTED',
            message: `Your institutional registration under ${orgName} was declined. You can submit an appeal with corrected details or explanation.`,
            institutionName: orgName,
            userRole: user.role,
            userName: user.name,
            userEmail: user.email,
            teacherId: user.teacher_id,
            studentId: user.student_id,
            organizationId: user.organization_id
          }
        });
      }

      const workspaceType = (user.account_type || 'INSTITUTIONAL').toUpperCase();
      const isHOD = user.is_hod === 1 || normalizeRole(user.role) === 'HOD';
      const hodDepartmentId = user.hod_department_id || user.department_id || null;
      const isMasterAdmin = user.is_master_admin === 1;

      await dbRun(`UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?`, [user.id]);

      // Generate JWT Access and Refresh Tokens
      const tokenPayload = {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        isHOD,
        hodDepartmentId,
        isMasterAdmin,
        permissions: user.permissions ? (() => { try { return JSON.parse(user.permissions); } catch { return []; } })() : [],
        workspaceType,
        organizationId: user.organization_id || null,
        isVerified: user.is_verified === 1
      };

      const accessToken = signAccessToken(tokenPayload);
      const rawRefreshToken = generateSecureToken();
      const refreshHash = hashToken(rawRefreshToken);
      const refreshExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

      // Persist refresh token in database
      await dbRun(
        `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
        [crypto.randomUUID(), user.id, refreshHash, refreshExpiresAt]
      );

      // Audit log
      await dbRun(
        `INSERT INTO audit_logs (user_id, action, details) VALUES (?, 'USER_LOGIN', ?)`,
        [user.id, `User authenticated in ${workspaceType} workspace`]
      );

      return res.json({
        success: true,
        data: {
          accessToken,
          refreshToken: rawRefreshToken,
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            isHOD,
            hodDepartmentId,
            isMasterAdmin,
            permissions: tokenPayload.permissions,
            workspaceType,
            accountType: workspaceType,
            avatarUrl: user.avatar_url || null,
            teacherId: user.teacher_id || null,
            studentId: user.student_id || null,
            isVerified: user.is_verified === 1,
            approvalStatus: user.approval_status || 'APPROVED',
            organizationId: user.organization_id || null,
            createdAt: user.created_at
          }
        }
      });
    } catch (err) {
      next(err);
    }
  }
);

// -------------------------------------------------------------
// 2c. Dedicated Platform Admin Login (POST /api/v1/auth/platform-admin-login)
// -------------------------------------------------------------
router.post('/platform-admin-login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ success: false, error: { code: 'ERR_VALIDATION', message: 'Email and password are required.' } });
    }
    const cleanEmail = email.trim().toLowerCase();
    const adminUser = await dbGet(
      `SELECT * FROM users WHERE LOWER(email) = ? AND UPPER(role) IN ('SUPER_ADMIN', 'ADMIN') LIMIT 1`,
      [cleanEmail]
    );
    if (!adminUser || !(await bcrypt.compare(password, adminUser.password_hash))) {
      return res.status(401).json({ success: false, error: { code: 'ERR_INVALID_CREDENTIALS', message: 'Invalid Platform Administrator credentials.' } });
    }
    if (adminUser.account_status === 'SUSPENDED' || adminUser.account_status === 'LOCKED') {
      return res.status(403).json({ success: false, error: { code: 'ERR_ACCOUNT_SUSPENDED', message: `Administrator account is ${adminUser.account_status.toLowerCase()}.` } });
    }

    const isMasterAdmin = adminUser.is_master_admin === 1;
    let customPerms = [];
    try { customPerms = JSON.parse(adminUser.permissions || '[]'); } catch {}

    await dbRun(`UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?`, [adminUser.id]);

    const accessToken = signAccessToken({
      id: adminUser.id,
      email: adminUser.email,
      name: adminUser.name,
      role: 'SUPER_ADMIN',
      isMasterAdmin,
      permissions: customPerms,
      workspaceType: 'INSTITUTIONAL',
      organizationId: null,
      isVerified: true
    });
    const rawRefreshToken = generateSecureToken();
    const refreshHash = hashToken(rawRefreshToken);
    const refreshExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    await dbRun(
      `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
      [crypto.randomUUID(), adminUser.id, refreshHash, refreshExpiresAt]
    );
    await dbRun(
      `INSERT INTO audit_logs (user_id, actor_role, action, target_entity, target_id, details, result)
       VALUES (?, ?, 'PLATFORM_ADMIN_LOGIN', 'USER', ?, ?, 'SUCCESS')`,
      [adminUser.id, isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN', adminUser.id, 'Platform Admin Portal sign-in']
    );

    res.json({
      success: true,
      data: {
        accessToken,
        refreshToken: rawRefreshToken,
        user: {
          id: adminUser.id,
          name: adminUser.name,
          email: adminUser.email,
          role: 'SUPER_ADMIN',
          isMasterAdmin,
          permissions: customPerms,
          workspaceType: 'INSTITUTIONAL',
          accountType: 'INSTITUTIONAL',
          isVerified: true,
          approvalStatus: 'APPROVED'
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 2b. Appeal Declined Registration (POST /api/v1/auth/appeal-registration)
// -------------------------------------------------------------
router.post('/appeal-registration', async (req, res, next) => {
  try {
    const { email, password, updatedData } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: { message: 'Email and password are required to verify your appeal submission.' }
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await dbGet(`SELECT * FROM users WHERE LOWER(email) = ?`, [cleanEmail]);

    if (!user) {
      return res.status(401).json({
        success: false,
        error: { message: 'Invalid credentials. User not found.' }
      });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        error: { message: 'Invalid email or password' }
      });
    }

    if (user.approval_status !== 'REJECTED') {
      return res.status(400).json({
        success: false,
        error: { message: `Account is currently in '${user.approval_status}' state. Appeals are only applicable for declined/rejected accounts.` }
      });
    }

    const data = updatedData || {};
    const newName = data.name ? data.name.trim() : user.name;
    const newTeacherId = data.teacherId !== undefined ? (data.teacherId ? data.teacherId.trim() : null) : user.teacher_id;
    const newStudentId = data.studentId !== undefined ? (data.studentId ? data.studentId.trim() : null) : user.student_id;
    const newOrgId = data.organizationId || user.organization_id;
    const appealNotes = data.notes ? data.notes.trim() : 'Updated application data submitted via registration appeal.';

    // Reset user approval_status to PENDING and update data
    await dbRun(`
      UPDATE users 
      SET approval_status = 'PENDING',
          name = ?,
          teacher_id = ?,
          student_id = ?,
          organization_id = ?,
          appeal_notes = ?,
          appealed_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [newName, newTeacherId, newStudentId, newOrgId, appealNotes, user.id]);

    // If student has rejected enrollments, reset them or update section
    if (user.role === 'STUDENT') {
      if (data.sectionId) {
        const sec = await dbGet(`
          SELECT s.id, s.academic_year_id, s.class_id, s.semester, c.department_id, c.organization_id
          FROM sections s
          JOIN classes c ON s.class_id = c.id
          WHERE s.id = ?
        `, [data.sectionId]);

        if (sec) {
          const studentSemester = data.semester ? parseInt(data.semester, 10) : (sec.semester || 1);
          await dbRun(`
            INSERT INTO student_enrollments 
            (id, user_id, organization_id, academic_year_id, department_id, class_id, section_id, semester, roll_number, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')
          `, [crypto.randomUUID(), user.id, sec.organization_id, sec.academic_year_id, sec.department_id, sec.class_id, sec.id, studentSemester, newStudentId]);
        }
      } else {
        // Reset any existing rejected enrollment to PENDING
        await dbRun(`
          UPDATE student_enrollments
          SET status = 'PENDING', updated_at = CURRENT_TIMESTAMP
          WHERE user_id = ? AND status = 'REJECTED'
        `, [user.id]);
      }
    }

    // Notify organization admins & super admins
    try {
      const { notifyUsers } = require('../services/notificationService');
      const org = newOrgId ? await dbGet(`SELECT name FROM organizations WHERE id = ?`, [newOrgId]) : null;
      const admins = await dbAll(`
        SELECT id FROM users 
        WHERE (role = 'SUPER_ADMIN') OR (role IN ('ORG_ADMIN', 'ADMIN') AND (organization_id = ? OR organization_id IS NULL))
      `, [newOrgId]);

      if (admins.length > 0) {
        await notifyUsers(admins.map(a => a.id), {
          title: `Registration Appeal: ${newName} (${user.role})`,
          message: `${user.role} '${newName}' (${cleanEmail}) has submitted an appeal with updated registration details for ${org?.name || 'institution'}. Note: "${appealNotes.slice(0, 100)}"`,
          type: 'ACTION_REQUIRED',
          linkUrl: '/super-admin'
        });
      }
    } catch (notifErr) {
      console.error('[Auth] Failed to dispatch appeal notification:', notifErr);
    }

    return res.json({
      success: true,
      data: {
        message: 'Your registration appeal and updated details have been submitted. Administration will re-review your application.',
        user: {
          id: user.id,
          name: newName,
          email: cleanEmail,
          role: user.role,
          approvalStatus: 'PENDING'
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 3. User Logout (POST /api/v1/auth/logout)
// -------------------------------------------------------------
router.post('/logout', authenticateToken, async (req, res, next) => {
  try {
    const { refreshToken } = req.body;

    if (refreshToken) {
      const tokenHash = hashToken(refreshToken);
      await dbRun(
        `UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE token_hash = ?`,
        [tokenHash]
      );
    }

    return res.json({
      success: true,
      data: { message: 'Logged out successfully' }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 4. Email Verification (POST /api/v1/auth/verify-email)
// -------------------------------------------------------------
router.post('/verify-email', async (req, res, next) => {
  try {
    const { token } = req.body;

    if (!token) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_VALIDATION', message: 'Verification token is required' }
      });
    }

    const tokenHash = hashToken(token);
    const tokenRecord = await dbGet(
      `SELECT * FROM email_verification_tokens WHERE token_hash = ?`,
      [tokenHash]
    );

    if (!tokenRecord) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_INVALID_TOKEN', message: 'Invalid or unrecognized verification token' }
      });
    }

    if (tokenRecord.used_at) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_TOKEN_ALREADY_USED', message: 'This verification link has already been used' }
      });
    }

    if (new Date(tokenRecord.expires_at) < new Date()) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_TOKEN_EXPIRED', message: 'This verification link has expired. Please request a new one.' }
      });
    }

    // Mark token used and update user verification flag atomically
    await dbRun(`UPDATE email_verification_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = ?`, [tokenRecord.id]);
    await dbRun(`UPDATE users SET is_verified = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [tokenRecord.user_id]);

    await dbRun(
      `INSERT INTO audit_logs (user_id, action, details) VALUES (?, 'EMAIL_VERIFIED', 'User email address verified')`,
      [tokenRecord.user_id]
    );

    return res.json({
      success: true,
      data: { message: 'Email address verified successfully!' }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 5. Resend Verification Email (POST /api/v1/auth/resend-verification)
// -------------------------------------------------------------
router.post(
  '/resend-verification',
  rateLimiter({ windowMs: 60 * 1000, maxRequests: 3, message: 'Please wait before requesting another verification email.' }),
  async (req, res, next) => {
    try {
      const { email } = req.body;

      if (!email || !isValidEmail(email)) {
        return res.status(400).json({
          success: false,
          error: { code: 'ERR_VALIDATION', message: 'Valid email address is required' }
        });
      }

      const cleanEmail = email.trim().toLowerCase();
      const user = await dbGet(`SELECT id, name, is_verified FROM users WHERE LOWER(email) = ?`, [cleanEmail]);

      // Protect against user enumeration: respond with generic success even if user not found
      if (!user) {
        return res.json({
          success: true,
          data: { message: 'If an account exists with this email, a verification link has been sent.' }
        });
      }

      if (user.is_verified === 1) {
        return res.status(400).json({
          success: false,
          error: { code: 'ERR_ALREADY_VERIFIED', message: 'This email address is already verified.' }
        });
      }

      // Generate new token
      const rawToken = generateSecureToken();
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      await dbRun(
        `INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
        [crypto.randomUUID(), user.id, tokenHash, expiresAt]
      );

      await sendVerificationEmail(cleanEmail, rawToken, user.name);

      return res.json({
        success: true,
        data: { message: 'If an account exists with this email, a verification link has been sent.' }
      });
    } catch (err) {
      next(err);
    }
  }
);

// -------------------------------------------------------------
// 6. Forgot Password (POST /api/v1/auth/forgot-password)
// -------------------------------------------------------------
router.post(
  '/forgot-password',
  rateLimiter({ windowMs: 60 * 1000, maxRequests: 3, message: 'Please wait before requesting another password reset.' }),
  async (req, res, next) => {
    try {
      const { email } = req.body;

      if (!email || !isValidEmail(email)) {
        return res.status(400).json({
          success: false,
          error: { code: 'ERR_VALIDATION', message: 'Valid email address is required' }
        });
      }

      const cleanEmail = email.trim().toLowerCase();
      const user = await dbGet(`SELECT id, name FROM users WHERE LOWER(email) = ?`, [cleanEmail]);

      // Protect against enumeration: respond identically regardless of whether user exists
      if (user) {
        const rawToken = generateSecureToken();
        const tokenHash = hashToken(rawToken);
        const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1 hour

        await dbRun(
          `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
          [crypto.randomUUID(), user.id, tokenHash, expiresAt]
        );

        await sendPasswordResetEmail(cleanEmail, rawToken, user.name);
      }

      return res.json({
        success: true,
        data: { message: 'If an account exists with this email, a password reset link has been dispatched.' }
      });
    } catch (err) {
      next(err);
    }
  }
);

// -------------------------------------------------------------
// 7. Reset Password (POST /api/v1/auth/reset-password)
// -------------------------------------------------------------
router.post('/reset-password', async (req, res, next) => {
  try {
    const { token, newPassword, newPasswordConfirmation } = req.body;

    if (!token) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_VALIDATION', message: 'Reset token is required' }
      });
    }

    if (!validatePassword(newPassword)) {
      return res.status(400).json({
        success: false,
        error: { 
          code: 'ERR_VALIDATION', 
          message: 'Password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, one number, and one special symbol (e.g. !@#$%).' 
        }
      });
    }

    if (newPassword !== newPasswordConfirmation) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_VALIDATION', message: 'Password confirmation does not match' }
      });
    }

    const tokenHash = hashToken(token);
    const tokenRecord = await dbGet(
      `SELECT * FROM password_reset_tokens WHERE token_hash = ?`,
      [tokenHash]
    );

    if (!tokenRecord) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_INVALID_TOKEN', message: 'Invalid or unrecognized reset token' }
      });
    }

    if (tokenRecord.used_at) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_TOKEN_ALREADY_USED', message: 'This password reset link has already been used' }
      });
    }

    if (new Date(tokenRecord.expires_at) < new Date()) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_TOKEN_EXPIRED', message: 'This password reset link has expired' }
      });
    }

    // Hash new password
    const salt = await bcrypt.genSalt(10);
    const newPasswordHash = await bcrypt.hash(newPassword, salt);

    // Atomically update password, mark token used, and revoke all existing sessions
    await dbRun(`UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = ?`, [tokenRecord.id]);
    await dbRun(
      `UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [newPasswordHash, tokenRecord.user_id]
    );
    await dbRun(
      `UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
      [tokenRecord.user_id]
    );

    await dbRun(
      `INSERT INTO audit_logs (user_id, action, details) VALUES (?, 'PASSWORD_RESET', 'Password reset successfully completed')`,
      [tokenRecord.user_id]
    );

    return res.json({
      success: true,
      data: { message: 'Password reset successfully. You can now log in with your new password.' }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 8. Refresh Token (POST /api/v1/auth/refresh)
// -------------------------------------------------------------
router.post('/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(400).json({
        success: false,
        error: { code: 'ERR_VALIDATION', message: 'Refresh token is required' }
      });
    }

    const tokenHash = hashToken(refreshToken);
    const tokenRecord = await dbGet(
      `SELECT * FROM refresh_tokens WHERE token_hash = ? AND revoked_at IS NULL`,
      [tokenHash]
    );

    if (!tokenRecord || new Date(tokenRecord.expires_at) < new Date()) {
      return res.status(401).json({
        success: false,
        error: { code: 'ERR_INVALID_REFRESH_TOKEN', message: 'Invalid or expired refresh token' }
      });
    }

    const user = await dbGet(`SELECT * FROM users WHERE id = ?`, [tokenRecord.user_id]);
    if (!user) {
      return res.status(401).json({
        success: false,
        error: { code: 'ERR_USER_NOT_FOUND', message: 'User account not found' }
      });
    }

    // Token Rotation: revoke used refresh token and issue new pair
    await dbRun(`UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = ?`, [tokenRecord.id]);

    const newAccessToken = signAccessToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      isHOD: user.is_hod === 1 || normalizeRole(user.role) === 'HOD',
      hodDepartmentId: user.hod_department_id || user.department_id || null,
      workspaceType: (user.account_type || 'INSTITUTIONAL').toUpperCase(),
      organizationId: user.organization_id || null,
      isVerified: user.is_verified === 1
    });

    const newRawRefreshToken = generateSecureToken();
    const newRefreshHash = hashToken(newRawRefreshToken);
    const newRefreshExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    await dbRun(
      `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
      [crypto.randomUUID(), user.id, newRefreshHash, newRefreshExpiresAt]
    );

    return res.json({
      success: true,
      data: {
        accessToken: newAccessToken,
        refreshToken: newRawRefreshToken
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 9. List Authorized Workspaces (GET /api/v1/auth/workspaces)
// -------------------------------------------------------------
router.get('/workspaces', authenticateToken, async (req, res, next) => {
  try {
    const cleanEmail = (req.user.email || '').trim().toLowerCase();
    const accounts = await dbAll(
      `SELECT u.id, u.name, u.email, u.role, u.account_type, u.organization_id, u.approval_status,
              o.name as organization_name, o.code as organization_code
       FROM users u
       LEFT JOIN organizations o ON u.organization_id = o.id
       WHERE LOWER(u.email) = ? AND u.approval_status = 'APPROVED'
       ORDER BY CASE WHEN u.account_type = 'INDIVIDUAL' THEN 0 ELSE 1 END, o.name ASC`,
      [cleanEmail]
    );

    const workspaces = accounts.map((acc) => {
      const wsType = (acc.account_type || 'INSTITUTIONAL').toUpperCase();
      return {
        id: acc.id,
        workspaceType: wsType,
        role: acc.role,
        organizationId: acc.organization_id || null,
        organizationName: acc.organization_name || null,
        organizationCode: acc.organization_code || null,
        label: wsType === 'INDIVIDUAL'
          ? 'Individual QUBEIX (Personal)'
          : `${acc.organization_name || 'Institutional'} (${acc.role})`,
        isCurrent: acc.id === req.user.id
      };
    });

    res.json({ success: true, data: { workspaces } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 10. Switch Authorized Workspace (POST /api/v1/auth/switch-workspace)
// -------------------------------------------------------------
router.post('/switch-workspace', authenticateToken, async (req, res, next) => {
  try {
    const { workspaceUserId } = req.body || {};
    if (!workspaceUserId) {
      return res.status(400).json({ success: false, error: { message: 'workspaceUserId is required' } });
    }

    const cleanEmail = (req.user.email || '').trim().toLowerCase();
    const target = await dbGet(
      `SELECT * FROM users WHERE id = ? AND LOWER(email) = ? AND approval_status = 'APPROVED'`,
      [workspaceUserId, cleanEmail]
    );

    if (!target) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_WORKSPACE_DENIED', message: 'You are not authorized to switch to this workspace.' }
      });
    }

    const workspaceType = (target.account_type || 'INSTITUTIONAL').toUpperCase();
    const targetIsHOD = target.is_hod === 1 || normalizeRole(target.role) === 'HOD';
    const targetHodDeptId = target.hod_department_id || target.department_id || null;
    const accessToken = signAccessToken({
      id: target.id,
      email: target.email,
      name: target.name,
      role: target.role,
      isHOD: targetIsHOD,
      hodDepartmentId: targetHodDeptId,
      workspaceType,
      organizationId: target.organization_id || null,
      isVerified: target.is_verified === 1
    });

    const rawRefreshToken = generateSecureToken();
    const refreshHash = hashToken(rawRefreshToken);
    const refreshExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    await dbRun(
      `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
      [crypto.randomUUID(), target.id, refreshHash, refreshExpiresAt]
    );

    res.json({
      success: true,
      data: {
        accessToken,
        refreshToken: rawRefreshToken,
        user: {
          id: target.id,
          name: target.name,
          email: target.email,
          role: target.role,
          isHOD: targetIsHOD,
          hodDepartmentId: targetHodDeptId,
          workspaceType,
          accountType: workspaceType,
          avatarUrl: target.avatar_url || null,
          teacherId: target.teacher_id || null,
          studentId: target.student_id || null,
          isVerified: target.is_verified === 1,
          approvalStatus: target.approval_status || 'APPROVED',
          organizationId: target.organization_id || null,
          createdAt: target.created_at
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
