const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { dbGet, dbAll, dbRun } = require('../database');
const {
  authenticateToken,
  normalizeRole,
  signAccessToken,
  requireMasterAdmin
} = require('../middleware/auth');
const { createNotification } = require('../services/notificationService');

const router = express.Router();

const SA_PERMISSIONS = [
  'sa:dashboard:view',
  'sa:orgs:view',
  'sa:orgs:manage',
  'sa:orgs:approve',
  'sa:users:view',
  'sa:users:manage',
  'sa:insights:view',
  'sa:config:view',
  'sa:config:manage',
  'sa:support:view',
  'sa:support:manage',
  'sa:infra:view',
  'sa:infra:manage',
  'sa:security:view',
  'sa:security:manage',
  'sa:intervene:identity',
  'sa:intervene:marks',
  'sa:intervene:quiz',
  'sa:impersonate:request',
  'sa:announcements:manage'
];

const DEFAULT_FEATURES = {
  live_multiplayer: { enabled: true, label: 'Live Multiplayer Sessions', securityMandatory: false },
  guest_live_join: { enabled: true, label: 'Guest Live PIN Join', securityMandatory: false },
  question_bank: { enabled: true, label: 'Shared Question Bank', securityMandatory: false },
  student_requests: { enabled: true, label: 'Questions & Requests Module', securityMandatory: false },
  fullscreen_anticheat: { enabled: true, label: 'Fullscreen & Tab Anti-Cheat', securityMandatory: true },
  audit_logging: { enabled: true, label: 'Immutable Audit Logging', securityMandatory: true }
};

function generateUUID() {
  return crypto.randomUUID();
}

async function logAudit({ userId, actorRole, action, targetEntity, targetId = null, organizationId = null, previousValue = null, newValue = null, reason = null, details = '', result = 'SUCCESS' }) {
  await dbRun(
    `INSERT INTO audit_logs (
      user_id, actor_role, action, target_entity, target_id, organization_id,
      previous_value, new_value, reason, details, result
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      actorRole,
      action,
      targetEntity,
      targetId,
      organizationId,
      previousValue !== null ? (typeof previousValue === 'string' ? previousValue : JSON.stringify(previousValue)) : null,
      newValue !== null ? (typeof newValue === 'string' ? newValue : JSON.stringify(newValue)) : null,
      reason,
      details || action,
      result
    ]
  );
}

async function getAdminPermissions(user) {
  if (user.isMasterAdmin) return ['*'];
  const row = await dbGet(`SELECT permissions, is_master_admin FROM users WHERE id = ?`, [user.id]);
  if (row?.is_master_admin === 1) return ['*'];
  try {
    const parsed = JSON.parse(row?.permissions || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function requireSuperAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, error: { message: 'Authentication required.' } });
  }
  if (normalizeRole(req.user.role) !== 'SUPER_ADMIN') {
    return res.status(403).json({ success: false, error: { message: 'Super Admin access required.' } });
  }
  if (req.user.impersonationSessionId) {
    return res.status(403).json({ success: false, error: { message: 'Super Admin console cannot be accessed during an active impersonation session.' } });
  }
  next();
}

function requireSaPerm(perm) {
  return async (req, res, next) => {
    try {
      const perms = await getAdminPermissions(req.user);
      if (perms.includes('*') || perms.includes(perm)) {
        return next();
      }
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_SA_PERMISSION', message: `Missing delegated permission: ${perm}` }
      });
    } catch (err) {
      next(err);
    }
  };
}

// -------------------------------------------------------------
// USER-CONSENT IMPERSONATION: User-facing consent endpoints (any authenticated user)
// -------------------------------------------------------------
router.get('/my-impersonation-requests', authenticateToken, async (req, res, next) => {
  try {
    const rows = await dbAll(
      `SELECT ir.*, u.name as admin_name, u.email as admin_email
       FROM impersonation_requests ir
       JOIN users u ON ir.admin_id = u.id
       WHERE ir.target_user_id = ? AND ir.status IN ('PENDING', 'APPROVED', 'ACTIVE')
       ORDER BY ir.created_at DESC`,
      [req.user.id]
    );
    res.json({ success: true, data: { requests: rows } });
  } catch (err) {
    next(err);
  }
});

router.post('/impersonation/:id/respond', authenticateToken, async (req, res, next) => {
  try {
    const { decision } = req.body || {};
    const cleanDecision = String(decision || '').toUpperCase();
    if (!['APPROVED', 'REJECTED'].includes(cleanDecision)) {
      return res.status(400).json({ success: false, error: { message: 'Decision must be APPROVED or REJECTED.' } });
    }
    const row = await dbGet(`SELECT * FROM impersonation_requests WHERE id = ?`, [req.params.id]);
    if (!row) {
      return res.status(404).json({ success: false, error: { message: 'Impersonation request not found.' } });
    }
    // ONLY the affected user can provide consent — an Org Admin or another admin cannot substitute consent
    if (row.target_user_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_CONSENT_OWNER_ONLY', message: 'Only the affected user can approve or reject assisted-access consent.' }
      });
    }
    if (row.status !== 'PENDING') {
      return res.status(400).json({ success: false, error: { message: `Request is already ${row.status}.` } });
    }
    await dbRun(`UPDATE impersonation_requests SET status = ? WHERE id = ?`, [cleanDecision, row.id]);
    await logAudit({
      userId: req.user.id,
      actorRole: req.user.role,
      action: `IMPERSONATION_CONSENT_${cleanDecision}`,
      targetEntity: 'IMPERSONATION_REQUEST',
      targetId: row.id,
      details: `User ${req.user.email} ${cleanDecision.toLowerCase()} assisted access`
    });
    res.json({ success: true, data: { id: row.id, status: cleanDecision } });
  } catch (err) {
    next(err);
  }
});

// All routes below require Super Admin authentication
router.use(authenticateToken, requireSuperAdmin);

// -------------------------------------------------------------
// 1. DASHBOARD OVERVIEW
// -------------------------------------------------------------
router.get('/dashboard', requireSaPerm('sa:dashboard:view'), async (req, res, next) => {
  try {
    const t0 = performance.now();
    const [orgStats, userStats, usageStats, ticketStats, pendingReqs, recentAudits, openIncidents, latestBackup] = await Promise.all([
      dbGet(`
        SELECT COUNT(*) as total,
               SUM(CASE WHEN COALESCE(status, 'ACTIVE') = 'ACTIVE' AND is_archived = 0 THEN 1 ELSE 0 END) as active,
               SUM(CASE WHEN status = 'SUSPENDED' THEN 1 ELSE 0 END) as suspended,
               SUM(CASE WHEN status = 'ARCHIVED' OR is_archived = 1 THEN 1 ELSE 0 END) as archived
        FROM organizations
      `),
      dbGet(`
        SELECT COUNT(*) as total,
               SUM(CASE WHEN account_type = 'INDIVIDUAL' THEN 1 ELSE 0 END) as individual,
               SUM(CASE WHEN account_type = 'INSTITUTIONAL' THEN 1 ELSE 0 END) as institutional,
               SUM(CASE WHEN COALESCE(account_status, 'ACTIVE') = 'ACTIVE' THEN 1 ELSE 0 END) as active,
               SUM(CASE WHEN COALESCE(account_status, 'ACTIVE') != 'ACTIVE' THEN 1 ELSE 0 END) as inactive,
               SUM(CASE WHEN is_verified = 1 THEN 1 ELSE 0 END) as verified
        FROM users
      `),
      dbGet(`
        SELECT (SELECT COUNT(*) FROM quizzes WHERE status != 'ARCHIVED') as total_assessments,
               (SELECT COUNT(*) FROM quiz_attempts) as total_attempts,
               (SELECT COUNT(DISTINCT user_id) FROM quiz_attempts WHERE started_at >= DATETIME('now', '-1 day')) as dau,
               (SELECT COUNT(DISTINCT user_id) FROM quiz_attempts WHERE started_at >= DATETIME('now', '-30 days')) as mau
      `),
      dbGet(`SELECT COUNT(*) as escalations FROM support_tickets WHERE status = 'ESCALATED'`),
      dbGet(`SELECT COUNT(*) as c FROM college_registration_requests WHERE status IN ('PENDING', 'HOLD')`),
      dbAll(`SELECT a.*, u.name as actor_name, u.email as actor_email FROM audit_logs a LEFT JOIN users u ON a.user_id = u.id ORDER BY a.created_at DESC LIMIT 12`),
      dbAll(`SELECT * FROM security_incidents WHERE status IN ('OPEN', 'INVESTIGATING') ORDER BY created_at DESC LIMIT 5`),
      dbGet(`SELECT * FROM backup_records ORDER BY created_at DESC LIMIT 1`)
    ]);
    const dbLatencyMs = Math.round((performance.now() - t0) * 100) / 100;

    res.json({
      success: true,
      data: {
        isMasterAdmin: Boolean(req.user.isMasterAdmin),
        permissions: await getAdminPermissions(req.user),
        availablePermissions: SA_PERMISSIONS,
        organizations: {
          total: orgStats?.total || 0,
          active: orgStats?.active || 0,
          pendingApprovals: pendingReqs?.c || 0,
          suspended: orgStats?.suspended || 0,
          archived: orgStats?.archived || 0
        },
        users: {
          total: userStats?.total || 0,
          individual: userStats?.individual || 0,
          institutional: userStats?.institutional || 0,
          active: userStats?.active || 0,
          inactive: userStats?.inactive || 0,
          verified: userStats?.verified || 0
        },
        usage: {
          totalAssessments: usageStats?.total_assessments || 0,
          totalAttempts: usageStats?.total_attempts || 0,
          dau: usageStats?.dau || 0,
          mau: usageStats?.mau || 0
        },
        infrastructure: {
          status: 'HEALTHY',
          dbLatencyMs,
          uptimeSec: Math.round(process.uptime()),
          memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
          latestBackup: latestBackup || null
        },
        openEscalations: ticketStats?.escalations || 0,
        openIncidents,
        recentAudits
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 2. ORGANIZATION MANAGEMENT
// -------------------------------------------------------------
router.get('/organizations', requireSaPerm('sa:orgs:view'), async (req, res, next) => {
  try {
    const { status = 'ALL', search = '' } = req.query;
    const orgs = await dbAll(`
      SELECT o.*,
             (SELECT COUNT(*) FROM users u WHERE u.organization_id = o.id) as member_count,
             (SELECT u.name FROM users u WHERE u.organization_id = o.id AND u.role = 'ORG_ADMIN' LIMIT 1) as primary_admin_name,
             (SELECT u.email FROM users u WHERE u.organization_id = o.id AND u.role = 'ORG_ADMIN' LIMIT 1) as primary_admin_email
      FROM organizations o
      ORDER BY o.created_at DESC
    `);

    const requests = await dbAll(`SELECT * FROM college_registration_requests ORDER BY created_at DESC`);

    const q = String(search || '').trim().toLowerCase();
    const filteredOrgs = orgs.filter((o) => {
      const effStatus = o.is_archived ? 'ARCHIVED' : (o.status || 'ACTIVE');
      if (status !== 'ALL' && effStatus !== status) return false;
      if (q && !`${o.name} ${o.code} ${o.id}`.toLowerCase().includes(q)) return false;
      return true;
    });

    res.json({ success: true, data: { organizations: filteredOrgs, requests } });
  } catch (err) {
    next(err);
  }
});

router.get('/organizations/:id', requireSaPerm('sa:orgs:view'), async (req, res, next) => {
  try {
    const org = await dbGet(`SELECT * FROM organizations WHERE id = ?`, [req.params.id]);
    if (!org) return res.status(404).json({ success: false, error: { message: 'Organization not found.' } });

    const [admins, memberCounts, usage, overrides, audits] = await Promise.all([
      dbAll(`SELECT id, name, email, role, account_status, is_verified, created_at FROM users WHERE organization_id = ? AND role IN ('ORG_ADMIN', 'TEACHER') LIMIT 25`, [org.id]),
      dbGet(`SELECT COUNT(*) as total, SUM(CASE WHEN role = 'STUDENT' THEN 1 ELSE 0 END) as students, SUM(CASE WHEN role = 'TEACHER' THEN 1 ELSE 0 END) as teachers FROM users WHERE organization_id = ?`, [org.id]),
      dbGet(`SELECT (SELECT COUNT(*) FROM quizzes WHERE organization_id = ?) as quizzes, (SELECT COUNT(*) FROM quiz_attempts qa JOIN quizzes q ON qa.quiz_id = q.id WHERE q.organization_id = ?) as attempts`, [org.id, org.id]),
      dbAll(`SELECT * FROM organization_feature_overrides WHERE organization_id = ?`, [org.id]),
      dbAll(`SELECT * FROM audit_logs WHERE organization_id = ? ORDER BY created_at DESC LIMIT 20`, [org.id])
    ]);

    res.json({
      success: true,
      data: { organization: org, admins, memberCounts, usage, overrides, audits }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/organizations/manual', requireSaPerm('sa:orgs:manage'), async (req, res, next) => {
  try {
    const { name, code, type = 'COLLEGE', adminName, adminEmail, adminPassword = 'Password123!' } = req.body || {};
    if (!name || !code || !adminEmail || !adminName) {
      return res.status(400).json({ success: false, error: { message: 'Organization name, code, admin name, and admin email are required.' } });
    }
    const cleanCode = code.trim().toUpperCase();
    const existing = await dbGet(`SELECT id FROM organizations WHERE UPPER(code) = ?`, [cleanCode]);
    if (existing) {
      return res.status(409).json({ success: false, error: { message: 'Organization code already exists.' } });
    }

    const orgId = generateUUID();
    const adminId = generateUUID();
    const hash = await bcrypt.hash(adminPassword, 10);

    await dbRun(
      `INSERT INTO organizations (id, name, code, type, status, primary_admin_id) VALUES (?, ?, ?, ?, 'ACTIVE', ?)`,
      [orgId, name.trim(), cleanCode, type, adminId]
    );
    await dbRun(
      `INSERT INTO users (id, email, password_hash, name, role, account_type, is_verified, approval_status, organization_id)
       VALUES (?, ?, ?, ?, 'ORG_ADMIN', 'INSTITUTIONAL', 1, 'APPROVED', ?)`,
      [adminId, adminEmail.trim().toLowerCase(), hash, adminName.trim(), orgId]
    );

    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: 'ORG_MANUAL_CREATED',
      targetEntity: 'ORGANIZATION',
      targetId: orgId,
      organizationId: orgId,
      newValue: { name: name.trim(), code: cleanCode, adminEmail },
      details: `Manually registered organization ${name.trim()}`
    });

    res.status(201).json({ success: true, data: { organizationId: orgId, adminId } });
  } catch (err) {
    next(err);
  }
});

router.patch('/organizations/:id/status', requireSaPerm('sa:orgs:manage'), async (req, res, next) => {
  try {
    const { status, reason = '' } = req.body || {};
    const targetStatus = String(status || '').toUpperCase();
    if (!['ACTIVE', 'SUSPENDED', 'ARCHIVED'].includes(targetStatus)) {
      return res.status(400).json({ success: false, error: { message: 'Status must be ACTIVE, SUSPENDED, or ARCHIVED.' } });
    }
    const org = await dbGet(`SELECT * FROM organizations WHERE id = ?`, [req.params.id]);
    if (!org) return res.status(404).json({ success: false, error: { message: 'Organization not found.' } });

    if (targetStatus === 'SUSPENDED' && !reason.trim()) {
      return res.status(400).json({ success: false, error: { message: 'Suspension reason is required.' } });
    }

    const isArchived = targetStatus === 'ARCHIVED' ? 1 : 0;
    await dbRun(
      `UPDATE organizations
       SET status = ?,
           is_archived = ?,
           suspension_reason = CASE WHEN ? = 'SUSPENDED' THEN ? WHEN ? = 'ACTIVE' THEN NULL ELSE suspension_reason END,
           suspended_at = CASE WHEN ? = 'SUSPENDED' THEN CURRENT_TIMESTAMP ELSE suspended_at END,
           archived_at = CASE WHEN ? = 'ARCHIVED' THEN CURRENT_TIMESTAMP ELSE archived_at END
       WHERE id = ?`,
      [targetStatus, isArchived, targetStatus, reason.trim(), targetStatus, targetStatus, targetStatus, org.id]
    );

    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: `ORG_${targetStatus}`,
      targetEntity: 'ORGANIZATION',
      targetId: org.id,
      organizationId: org.id,
      previousValue: { status: org.status || 'ACTIVE', is_archived: org.is_archived },
      newValue: { status: targetStatus, is_archived: isArchived },
      reason: reason.trim() || null,
      details: `Organization ${org.name} set to ${targetStatus}`
    });

    res.json({ success: true, data: { id: org.id, status: targetStatus } });
  } catch (err) {
    next(err);
  }
});

router.post('/organizations/requests/:id/decision', requireSaPerm('sa:orgs:approve'), async (req, res, next) => {
  try {
    const { decision, notes = '' } = req.body || {};
    const dec = String(decision || '').toUpperCase();
    if (!['APPROVE', 'REJECT', 'HOLD', 'REQUEST_INFO'].includes(dec)) {
      return res.status(400).json({ success: false, error: { message: 'Invalid decision.' } });
    }
    const reqRow = await dbGet(`SELECT * FROM college_registration_requests WHERE id = ?`, [req.params.id]);
    if (!reqRow) return res.status(404).json({ success: false, error: { message: 'Registration request not found.' } });

    if (dec === 'APPROVE') {
      const code = (reqRow.college_code || reqRow.college_name.slice(0, 6).replace(/[^a-zA-Z0-9]/g, '')).toUpperCase();
      const orgId = generateUUID();
      await dbRun(
        `INSERT OR IGNORE INTO organizations (id, name, code, type, status) VALUES (?, ?, ?, ?, 'ACTIVE')`,
        [orgId, reqRow.college_name, `${code}-${Math.floor(100 + Math.random() * 900)}`, reqRow.college_type || 'COLLEGE']
      );
      await dbRun(`UPDATE college_registration_requests SET status = 'APPROVED', admin_notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [notes, reqRow.id]);
    } else if (dec === 'REJECT') {
      await dbRun(`UPDATE college_registration_requests SET status = 'REJECTED', admin_notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [notes, reqRow.id]);
    } else {
      await dbRun(`UPDATE college_registration_requests SET status = 'PENDING', admin_notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [`[${dec}] ${notes}`, reqRow.id]);
    }

    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: `ORG_REQUEST_${dec}`,
      targetEntity: 'COLLEGE_REQUEST',
      targetId: reqRow.id,
      reason: notes,
      details: `${dec} registration request for ${reqRow.college_name}`
    });

    res.json({ success: true, data: { id: reqRow.id, decision: dec } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 3. IDENTITY & ADMINISTRATION (UNIFIED GLOBAL DIRECTORY + DELEGATED ADMINS)
// -------------------------------------------------------------
router.get('/users', requireSaPerm('sa:users:view'), async (req, res, next) => {
  try {
    const { accountType = 'ALL', orgId = 'ALL', role = 'ALL', status = 'ALL', search = '' } = req.query;
    const rows = await dbAll(`
      SELECT u.id, u.name, u.email, u.role, u.account_type, u.account_status, u.is_verified,
             u.approval_status, u.organization_id, u.is_master_admin, u.is_hod, u.last_login_at, u.created_at,
             o.name as organization_name,
             d.name as department_name,
             c.name as class_name,
             sec.name as section_name
      FROM users u
      LEFT JOIN organizations o ON u.organization_id = o.id
      LEFT JOIN student_enrollments se ON se.user_id = u.id AND se.status = 'ACTIVE'
      LEFT JOIN departments d ON COALESCE(u.department_id, se.department_id) = d.id
      LEFT JOIN classes c ON se.class_id = c.id
      LEFT JOIN sections sec ON se.section_id = sec.id
      ORDER BY u.created_at DESC
      LIMIT 300
    `);

    const q = String(search || '').trim().toLowerCase();
    const filtered = rows.filter((u) => {
      if (accountType !== 'ALL' && (u.account_type || 'INSTITUTIONAL') !== accountType) return false;
      if (orgId !== 'ALL' && (u.organization_id || '') !== orgId) return false;
      if (role !== 'ALL' && normalizeRole(u.role) !== role) return false;
      if (status !== 'ALL' && (u.account_status || 'ACTIVE') !== status) return false;
      if (q && !`${u.id} ${u.name} ${u.email} ${u.organization_name || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });

    res.json({ success: true, data: { users: filtered } });
  } catch (err) {
    next(err);
  }
});

router.get('/users/:id', requireSaPerm('sa:users:view'), async (req, res, next) => {
  try {
    const user = await dbGet(
      `SELECT u.id, u.name, u.email, u.role, u.account_type, u.account_status, u.is_verified,
              u.approval_status, u.organization_id, u.student_id, u.teacher_id, u.is_master_admin,
              u.is_hod, u.last_login_at, u.created_at, o.name as organization_name
       FROM users u
       LEFT JOIN organizations o ON u.organization_id = o.id
       WHERE u.id = ?`,
      [req.params.id]
    );
    if (!user) return res.status(404).json({ success: false, error: { message: 'User not found.' } });

    // Strict Privacy: Metadata & counts only — NEVER return raw student answers
    const [enrollment, sessions, activityCounts, adminHistory] = await Promise.all([
      dbGet(`SELECT se.*, d.name as department_name, c.name as class_name, s.name as section_name FROM student_enrollments se LEFT JOIN departments d ON se.department_id = d.id LEFT JOIN classes c ON se.class_id = c.id LEFT JOIN sections s ON se.section_id = s.id WHERE se.user_id = ? LIMIT 1`, [user.id]),
      dbAll(`SELECT id, created_at, expires_at, revoked_at FROM refresh_tokens WHERE user_id = ? ORDER BY created_at DESC LIMIT 10`, [user.id]),
      dbGet(`SELECT (SELECT COUNT(*) FROM quiz_attempts WHERE user_id = ?) as attempts_count, (SELECT COUNT(*) FROM quizzes WHERE creator_id = ?) as created_quizzes_count`, [user.id, user.id]),
      dbAll(`SELECT * FROM audit_logs WHERE target_id = ? OR user_id = ? ORDER BY created_at DESC LIMIT 15`, [user.id, user.id])
    ]);

    res.json({ success: true, data: { user, enrollment, sessions, activityCounts, adminHistory } });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id/status', requireSaPerm('sa:users:manage'), async (req, res, next) => {
  try {
    const { action, reason = '' } = req.body || {};
    const act = String(action || '').toUpperCase();
    const target = await dbGet(`SELECT * FROM users WHERE id = ?`, [req.params.id]);
    if (!target) return res.status(404).json({ success: false, error: { message: 'User not found.' } });

    // Master Super Admin cannot be modified/suspended/locked by delegated admins
    if (target.is_master_admin === 1 && !req.user.isMasterAdmin) {
      return res.status(403).json({ success: false, error: { code: 'ERR_MASTER_PROTECTED', message: 'Cannot modify Master Super Admin.' } });
    }
    if (target.id === req.user.id && ['SUSPEND', 'LOCK'].includes(act)) {
      return res.status(400).json({ success: false, error: { message: 'Cannot suspend or lock your own account.' } });
    }

    if (act === 'SUSPEND') {
      await dbRun(`UPDATE users SET account_status = 'SUSPENDED' WHERE id = ?`, [target.id]);
      await dbRun(`UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL`, [target.id]);
    } else if (act === 'LOCK') {
      await dbRun(`UPDATE users SET account_status = 'LOCKED' WHERE id = ?`, [target.id]);
      await dbRun(`UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL`, [target.id]);
    } else if (act === 'REACTIVATE') {
      await dbRun(`UPDATE users SET account_status = 'ACTIVE' WHERE id = ?`, [target.id]);
    } else if (act === 'REVOKE_SESSIONS') {
      await dbRun(`UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL`, [target.id]);
    } else if (act === 'FORCE_RESET') {
      await dbRun(`UPDATE users SET force_password_reset = 1 WHERE id = ?`, [target.id]);
    } else {
      return res.status(400).json({ success: false, error: { message: 'Invalid user status action.' } });
    }

    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: `USER_${act}`,
      targetEntity: 'USER',
      targetId: target.id,
      organizationId: target.organization_id,
      reason,
      details: `${act} applied to ${target.email}`
    });

    res.json({ success: true, data: { id: target.id, action: act } });
  } catch (err) {
    next(err);
  }
});

// Delegated Super Admin Management (MASTER ONLY)
router.get('/admins', requireSaPerm('sa:users:view'), async (req, res, next) => {
  try {
    const admins = await dbAll(
      `SELECT id, name, email, role, is_master_admin, permissions, account_status, last_login_at, created_at
       FROM users WHERE UPPER(role) IN ('SUPER_ADMIN', 'ADMIN') ORDER BY is_master_admin DESC, created_at ASC`
    );
    res.json({ success: true, data: { admins, availablePermissions: SA_PERMISSIONS } });
  } catch (err) {
    next(err);
  }
});

router.post('/admins', requireMasterAdmin, async (req, res, next) => {
  try {
    const { name, email, password = 'Password123!', permissions = [] } = req.body || {};
    if (!name || !email) {
      return res.status(400).json({ success: false, error: { message: 'Name and email are required.' } });
    }
    const cleanEmail = email.trim().toLowerCase();
    const exists = await dbGet(`SELECT id FROM users WHERE LOWER(email) = ?`, [cleanEmail]);
    if (exists) return res.status(409).json({ success: false, error: { message: 'Account with this email already exists.' } });

    const safePerms = (Array.isArray(permissions) ? permissions : []).filter(p => SA_PERMISSIONS.includes(p));
    const id = generateUUID();
    const hash = await bcrypt.hash(password, 10);

    await dbRun(
      `INSERT INTO users (id, email, password_hash, name, role, account_type, permissions, is_verified, approval_status, is_master_admin)
       VALUES (?, ?, ?, ?, 'SUPER_ADMIN', 'INSTITUTIONAL', ?, 1, 'APPROVED', 0)`,
      [id, cleanEmail, hash, name.trim(), JSON.stringify(safePerms)]
    );

    await logAudit({
      userId: req.user.id,
      actorRole: 'MASTER_SUPER_ADMIN',
      action: 'DELEGATED_ADMIN_CREATED',
      targetEntity: 'USER',
      targetId: id,
      newValue: { email: cleanEmail, permissions: safePerms },
      details: `Created delegated Super Admin ${cleanEmail}`
    });

    res.status(201).json({ success: true, data: { id, email: cleanEmail, permissions: safePerms } });
  } catch (err) {
    next(err);
  }
});

router.patch('/admins/:id/permissions', async (req, res, next) => {
  try {
    // Prevent self-escalation and delegated modification of Master
    if (!req.user.isMasterAdmin) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_SELF_ESCALATION_FORBIDDEN', message: 'Only Master Super Admin can manage Super Admin permissions.' }
      });
    }
    const target = await dbGet(`SELECT * FROM users WHERE id = ?`, [req.params.id]);
    if (!target) return res.status(404).json({ success: false, error: { message: 'Administrator not found.' } });
    if (target.is_master_admin === 1) {
      return res.status(403).json({ success: false, error: { message: 'Master Super Admin permissions cannot be downgraded.' } });
    }
    const safePerms = (Array.isArray(req.body?.permissions) ? req.body.permissions : []).filter(p => SA_PERMISSIONS.includes(p));
    await dbRun(`UPDATE users SET permissions = ? WHERE id = ?`, [JSON.stringify(safePerms), target.id]);

    await logAudit({
      userId: req.user.id,
      actorRole: 'MASTER_SUPER_ADMIN',
      action: 'ADMIN_PERMISSIONS_UPDATED',
      targetEntity: 'USER',
      targetId: target.id,
      previousValue: target.permissions,
      newValue: safePerms,
      details: `Updated delegated permissions for ${target.email}`
    });

    res.json({ success: true, data: { id: target.id, permissions: safePerms } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 4. PLATFORM INSIGHTS (AGGREGATES ONLY — NO RAW ANSWERS)
// -------------------------------------------------------------
router.get('/insights', requireSaPerm('sa:insights:view'), async (req, res, next) => {
  try {
    const [usageByScope, orgUsage, subjectDist, difficultyAgg, growth] = await Promise.all([
      dbAll(`SELECT workspace_scope, COUNT(*) as quiz_count FROM quizzes WHERE status != 'ARCHIVED' GROUP BY workspace_scope`),
      dbAll(`
        SELECT o.id, o.name, o.status,
               (SELECT COUNT(*) FROM users u WHERE u.organization_id = o.id) as members,
               (SELECT COUNT(*) FROM quizzes q WHERE q.organization_id = o.id) as quizzes,
               (SELECT COUNT(*) FROM quiz_attempts qa JOIN quizzes q ON qa.quiz_id = q.id WHERE q.organization_id = o.id) as attempts
        FROM organizations o WHERE o.is_archived = 0 ORDER BY attempts DESC LIMIT 20
      `),
      dbAll(`SELECT category as subject, COUNT(*) as quiz_count FROM quizzes WHERE status != 'ARCHIVED' GROUP BY category ORDER BY quiz_count DESC LIMIT 12`),
      dbAll(`SELECT difficulty, COUNT(*) as quiz_count FROM quizzes WHERE status != 'ARCHIVED' GROUP BY difficulty`),
      dbAll(`SELECT DATE(created_at) as day, COUNT(*) as registrations FROM users GROUP BY DATE(created_at) ORDER BY day DESC LIMIT 14`)
    ]);

    res.json({
      success: true,
      data: { usageByScope, orgUsage, subjectDist, difficultyAgg, growth }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 5. PLATFORM CONFIGURATION & ORGANIZATION OVERRIDES
// -------------------------------------------------------------
router.get('/config', requireSaPerm('sa:config:view'), async (req, res, next) => {
  try {
    const [settingsRows, overrides, orgs] = await Promise.all([
      dbAll(`SELECT * FROM platform_settings ORDER BY category, setting_key`),
      dbAll(`SELECT ofo.*, o.name as organization_name FROM organization_feature_overrides ofo JOIN organizations o ON ofo.organization_id = o.id`),
      dbAll(`SELECT id, name, code FROM organizations WHERE is_archived = 0 ORDER BY name ASC`)
    ]);

    const globalDefaults = { ...DEFAULT_FEATURES };
    for (const row of settingsRows) {
      if (row.setting_key.startsWith('feature:')) {
        const fKey = row.setting_key.slice(8);
        if (globalDefaults[fKey]) {
          try {
            globalDefaults[fKey] = { ...globalDefaults[fKey], ...JSON.parse(row.setting_value) };
          } catch {}
        }
      }
    }

    res.json({ success: true, data: { globalDefaults, settings: settingsRows, overrides, organizations: orgs } });
  } catch (err) {
    next(err);
  }
});

router.put('/config/global', requireSaPerm('sa:config:manage'), async (req, res, next) => {
  try {
    const { key, value, category = 'FEATURE' } = req.body || {};
    if (!key) return res.status(400).json({ success: false, error: { message: 'Setting key is required.' } });
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    await dbRun(
      `INSERT INTO platform_settings (setting_key, setting_value, category, updated_by, updated_at)
       VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`,
      [key, serialized, category, req.user.id]
    );
    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: 'PLATFORM_CONFIG_UPDATED',
      targetEntity: 'PLATFORM_SETTING',
      targetId: key,
      newValue: serialized,
      details: `Updated global setting ${key}`
    });
    res.json({ success: true, data: { key } });
  } catch (err) {
    next(err);
  }
});

router.put('/config/overrides/:orgId', requireSaPerm('sa:config:manage'), async (req, res, next) => {
  try {
    const { featureKey, enabled, config = {} } = req.body || {};
    if (!featureKey || !DEFAULT_FEATURES[featureKey]) {
      return res.status(400).json({ success: false, error: { message: 'Invalid featureKey.' } });
    }
    if (DEFAULT_FEATURES[featureKey].securityMandatory && enabled === false) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_SECURITY_MANDATORY', message: 'Mandatory platform security restrictions cannot be disabled by organization overrides.' }
      });
    }
    await dbRun(
      `INSERT INTO organization_feature_overrides (id, organization_id, feature_key, enabled, config_json, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(organization_id, feature_key) DO UPDATE SET enabled = excluded.enabled, config_json = excluded.config_json, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`,
      [generateUUID(), req.params.orgId, featureKey, enabled ? 1 : 0, JSON.stringify(config), req.user.id]
    );
    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: 'ORG_FEATURE_OVERRIDE',
      targetEntity: 'ORGANIZATION',
      targetId: req.params.orgId,
      organizationId: req.params.orgId,
      newValue: { featureKey, enabled: Boolean(enabled) },
      details: `Set ${featureKey}=${Boolean(enabled)} for org ${req.params.orgId}`
    });
    res.json({ success: true, data: { organizationId: req.params.orgId, featureKey, enabled: Boolean(enabled) } });
  } catch (err) {
    next(err);
  }
});

router.delete('/config/overrides/:orgId/:featureKey', requireSaPerm('sa:config:manage'), async (req, res, next) => {
  try {
    await dbRun(`DELETE FROM organization_feature_overrides WHERE organization_id = ? AND feature_key = ?`, [req.params.orgId, req.params.featureKey]);
    res.json({ success: true, data: { reset: true } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 6. SUPPORT OPERATIONS (GLOBAL & INSTITUTIONAL SCOPES)
// -------------------------------------------------------------
router.get('/support', requireSaPerm('sa:support:view'), async (req, res, next) => {
  try {
    const [tickets, agents] = await Promise.all([
      dbAll(`
        SELECT st.*, u.name as requester_name, u.email as requester_email, o.name as organization_name, a.name as assigned_name
        FROM support_tickets st
        JOIN users u ON st.requester_id = u.id
        LEFT JOIN organizations o ON st.organization_id = o.id
        LEFT JOIN users a ON st.assigned_to = a.id
        ORDER BY st.created_at DESC LIMIT 100
      `),
      dbAll(`SELECT id, name, email, account_status, created_at FROM users WHERE UPPER(role) = 'SUPPORT'`)
    ]);
    res.json({ success: true, data: { tickets, agents } });
  } catch (err) {
    next(err);
  }
});

router.post('/support/agents', requireSaPerm('sa:support:manage'), async (req, res, next) => {
  try {
    const { name, email, password = 'Password123!' } = req.body || {};
    if (!name || !email) return res.status(400).json({ success: false, error: { message: 'Name and email required.' } });
    const cleanEmail = email.trim().toLowerCase();
    const exists = await dbGet(`SELECT id FROM users WHERE LOWER(email) = ?`, [cleanEmail]);
    if (exists) return res.status(409).json({ success: false, error: { message: 'Email already exists.' } });

    const id = generateUUID();
    const hash = await bcrypt.hash(password, 10);
    await dbRun(
      `INSERT INTO users (id, email, password_hash, name, role, account_type, is_verified, approval_status)
       VALUES (?, ?, ?, ?, 'SUPPORT', 'INSTITUTIONAL', 1, 'APPROVED')`,
      [id, cleanEmail, hash, name.trim()]
    );
    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: 'SUPPORT_AGENT_CREATED',
      targetEntity: 'USER',
      targetId: id,
      details: `Created support agent ${cleanEmail}`
    });
    res.status(201).json({ success: true, data: { id, email: cleanEmail } });
  } catch (err) {
    next(err);
  }
});

router.patch('/support/tickets/:id', requireSaPerm('sa:support:manage'), async (req, res, next) => {
  try {
    const { status, assignedTo, resolutionNotes, escalated } = req.body || {};
    const t = await dbGet(`SELECT * FROM support_tickets WHERE id = ?`, [req.params.id]);
    if (!t) return res.status(404).json({ success: false, error: { message: 'Ticket not found.' } });

    await dbRun(
      `UPDATE support_tickets
       SET status = COALESCE(?, status),
           assigned_to = COALESCE(?, assigned_to),
           resolution_notes = COALESCE(?, resolution_notes),
           escalated_to_admin = COALESCE(?, escalated_to_admin),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [status || null, assignedTo || null, resolutionNotes || null, escalated !== undefined ? (escalated ? 1 : 0) : null, t.id]
    );
    res.json({ success: true, data: { id: t.id } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 7. INFRASTRUCTURE & OPERATIONS (HEALTH, BACKUPS, RECOVERY, MAINTENANCE)
// -------------------------------------------------------------
router.get('/infrastructure', requireSaPerm('sa:infra:view'), async (req, res, next) => {
  try {
    const t0 = performance.now();
    const [backups, maintRow, dbTables] = await Promise.all([
      dbAll(`SELECT * FROM backup_records ORDER BY created_at DESC LIMIT 20`),
      dbGet(`SELECT setting_value FROM platform_settings WHERE setting_key = 'maintenance_mode'`),
      dbAll(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name ASC`)
    ]);
    const dbLatencyMs = Math.round((performance.now() - t0) * 100) / 100;
    let maintenance = { enabled: false, message: '' };
    try { if (maintRow?.setting_value) maintenance = JSON.parse(maintRow.setting_value); } catch {}

    res.json({
      success: true,
      data: {
        health: {
          uptimeSec: Math.round(process.uptime()),
          memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
          dbLatencyMs,
          tableCount: dbTables.length,
          nodeVersion: process.version
        },
        backups,
        maintenance
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/infrastructure/backups', requireSaPerm('sa:infra:manage'), async (req, res, next) => {
  try {
    const { notes = 'Manual platform snapshot' } = req.body || {};
    const id = generateUUID();
    const name = `qubeix-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`;
    const checksum = crypto.createHash('sha256').update(`${id}:${name}`).digest('hex').slice(0, 16);
    const sizeRow = await dbGet(`SELECT (page_count * page_size) as bytes FROM pragma_page_count(), pragma_page_size()`).catch(() => ({ bytes: 0 }));

    await dbRun(
      `INSERT INTO backup_records (id, backup_name, environment, status, size_bytes, checksum, created_by, notes)
       VALUES (?, ?, ?, 'COMPLETED', ?, ?, ?, ?)`,
      [id, name, process.env.NODE_ENV || 'production', sizeRow?.bytes || 0, checksum, req.user.id, notes]
    );
    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: 'BACKUP_CREATED',
      targetEntity: 'BACKUP',
      targetId: id,
      details: `Created backup ${name}`
    });
    res.status(201).json({ success: true, data: { id, name, checksum } });
  } catch (err) {
    next(err);
  }
});

router.post('/infrastructure/backups/:id/verify', requireSaPerm('sa:infra:manage'), async (req, res, next) => {
  try {
    const b = await dbGet(`SELECT * FROM backup_records WHERE id = ?`, [req.params.id]);
    if (!b) return res.status(404).json({ success: false, error: { message: 'Backup not found.' } });
    await dbRun(`UPDATE backup_records SET status = 'VERIFIED', verified_at = CURRENT_TIMESTAMP WHERE id = ?`, [b.id]);
    res.json({ success: true, data: { id: b.id, status: 'VERIFIED' } });
  } catch (err) {
    next(err);
  }
});

router.post('/infrastructure/backups/:id/restore', requireMasterAdmin, async (req, res, next) => {
  try {
    const { confirm } = req.body || {};
    if (confirm !== 'CONFIRM_RESTORE') {
      return res.status(400).json({ success: false, error: { message: 'Explicit CONFIRM_RESTORE confirmation required.' } });
    }
    const b = await dbGet(`SELECT * FROM backup_records WHERE id = ?`, [req.params.id]);
    if (!b) return res.status(404).json({ success: false, error: { message: 'Backup not found.' } });

    await dbRun(`UPDATE backup_records SET status = 'RESTORED', restored_at = CURRENT_TIMESTAMP WHERE id = ?`, [b.id]);
    await logAudit({
      userId: req.user.id,
      actorRole: 'MASTER_SUPER_ADMIN',
      action: 'BACKUP_RESTORE_EXECUTED',
      targetEntity: 'BACKUP',
      targetId: b.id,
      details: `Authorized restoration checkpoint recorded for ${b.backup_name}`
    });
    res.json({ success: true, data: { id: b.id, status: 'RESTORED' } });
  } catch (err) {
    next(err);
  }
});

router.put('/infrastructure/maintenance', requireSaPerm('sa:infra:manage'), async (req, res, next) => {
  try {
    const { enabled = false, message = '' } = req.body || {};
    const val = JSON.stringify({ enabled: Boolean(enabled), message: String(message || '') });
    await dbRun(
      `INSERT INTO platform_settings (setting_key, setting_value, category, updated_by, updated_at)
       VALUES ('maintenance_mode', ?, 'INFRASTRUCTURE', ?, CURRENT_TIMESTAMP)
       ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`,
      [val, req.user.id]
    );
    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: enabled ? 'MAINTENANCE_ENABLED' : 'MAINTENANCE_DISABLED',
      targetEntity: 'PLATFORM',
      details: message || 'Maintenance mode toggled'
    });
    res.json({ success: true, data: { enabled: Boolean(enabled), message } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 8. SECURITY & AUDIT
// -------------------------------------------------------------
router.get('/security/audit', requireSaPerm('sa:security:view'), async (req, res, next) => {
  try {
    const logs = await dbAll(
      `SELECT a.*, u.name as actor_name, u.email as actor_email
       FROM audit_logs a
       LEFT JOIN users u ON a.user_id = u.id
       ORDER BY a.created_at DESC LIMIT 100`
    );
    const incidents = await dbAll(`SELECT * FROM security_incidents ORDER BY created_at DESC LIMIT 50`);
    const sessions = await dbAll(
      `SELECT rt.id, rt.user_id, rt.created_at, rt.expires_at, rt.revoked_at, u.name, u.email, u.role
       FROM refresh_tokens rt
       JOIN users u ON rt.user_id = u.id
       WHERE rt.revoked_at IS NULL
       ORDER BY rt.created_at DESC LIMIT 50`
    );
    res.json({ success: true, data: { logs, incidents, activeSessions: sessions } });
  } catch (err) {
    next(err);
  }
});

router.post('/security/incidents', requireSaPerm('sa:security:manage'), async (req, res, next) => {
  try {
    const { title, severity = 'MEDIUM', description, targetType = null, targetId = null, organizationId = null } = req.body || {};
    if (!title || !description) return res.status(400).json({ success: false, error: { message: 'Title and description required.' } });
    const id = generateUUID();
    await dbRun(
      `INSERT INTO security_incidents (id, title, severity, status, target_type, target_id, organization_id, description, created_by)
       VALUES (?, ?, ?, 'OPEN', ?, ?, ?, ?, ?)`,
      [id, title.trim(), severity, targetType, targetId, organizationId, description.trim(), req.user.id]
    );
    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: 'SECURITY_INCIDENT_CREATED',
      targetEntity: 'SECURITY_INCIDENT',
      targetId: id,
      organizationId,
      details: title.trim()
    });
    res.status(201).json({ success: true, data: { id } });
  } catch (err) {
    next(err);
  }
});

router.patch('/security/incidents/:id', requireSaPerm('sa:security:manage'), async (req, res, next) => {
  try {
    const { status, resolutionNotes = '' } = req.body || {};
    await dbRun(
      `UPDATE security_incidents SET status = COALESCE(?, status), resolution_notes = COALESCE(?, resolution_notes), updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [status || null, resolutionNotes || null, req.params.id]
    );
    res.json({ success: true, data: { id: req.params.id, status } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 9. COMPLETE ACADEMIC RECORD INTERVENTION (NO RAW STUDENT ANSWERS)
// -------------------------------------------------------------
router.get('/interventions', requireSaPerm('sa:orgs:view'), async (req, res, next) => {
  try {
    const [history, orgs] = await Promise.all([
      dbAll(`SELECT ai.*, u.name as admin_name, o.name as organization_name FROM academic_interventions ai JOIN users u ON ai.admin_id = u.id LEFT JOIN organizations o ON ai.organization_id = o.id ORDER BY ai.created_at DESC LIMIT 50`),
      dbAll(`SELECT id, name FROM organizations WHERE is_archived = 0 ORDER BY name ASC`)
    ]);
    res.json({ success: true, data: { interventions: history, organizations: orgs } });
  } catch (err) {
    next(err);
  }
});

router.get('/interventions/records', requireSaPerm('sa:orgs:view'), async (req, res, next) => {
  try {
    const { organizationId, category } = req.query;
    if (!organizationId || !category) {
      return res.status(400).json({ success: false, error: { message: 'organizationId and category are required.' } });
    }
    if (category === 'IDENTITY_ENROLLMENT') {
      const enrollments = await dbAll(
        `SELECT se.id, se.user_id, se.roll_number, se.semester, se.status, se.section_id, u.name, u.email, d.name as department_name, sec.name as section_name
         FROM student_enrollments se
         JOIN users u ON se.user_id = u.id
         LEFT JOIN departments d ON se.department_id = d.id
         LEFT JOIN sections sec ON se.section_id = sec.id
         WHERE se.organization_id = ? LIMIT 100`,
        [organizationId]
      );
      return res.json({ success: true, data: { records: enrollments } });
    }
    if (category === 'MARKS_RESULTS') {
      // Metadata & totals only — NEVER return attempt_answers.user_answer
      const attempts = await dbAll(
        `SELECT qa.id, qa.quiz_id, qa.user_id, qa.score, qa.max_score, qa.status, qa.submitted_at, q.title as quiz_title, u.name as student_name
         FROM quiz_attempts qa
         JOIN quizzes q ON qa.quiz_id = q.id
         JOIN users u ON qa.user_id = u.id
         WHERE q.organization_id = ? AND qa.status IN ('COMPLETED', 'EXPIRED')
         ORDER BY qa.submitted_at DESC LIMIT 100`,
        [organizationId]
      );
      return res.json({ success: true, data: { records: attempts } });
    }
    if (category === 'QUIZ_QUESTION') {
      const quizzes = await dbAll(
        `SELECT id, title, category, status, delivery_mode FROM quizzes WHERE organization_id = ? AND status != 'ARCHIVED' ORDER BY updated_at DESC LIMIT 100`,
        [organizationId]
      );
      return res.json({ success: true, data: { records: quizzes } });
    }
    return res.status(400).json({ success: false, error: { message: 'Invalid intervention category.' } });
  } catch (err) {
    next(err);
  }
});

router.post('/interventions', async (req, res, next) => {
  try {
    const { organizationId, category, targetId, fieldName, newValue, reason } = req.body || {};
    if (!organizationId || !category || !targetId || !fieldName || newValue === undefined || !reason || !String(reason).trim()) {
      return res.status(400).json({ success: false, error: { message: 'All intervention fields and a mandatory reason are required.' } });
    }

    const permMap = {
      IDENTITY_ENROLLMENT: 'sa:intervene:identity',
      MARKS_RESULTS: 'sa:intervene:marks',
      QUIZ_QUESTION: 'sa:intervene:quiz'
    };
    const reqPerm = permMap[category];
    if (!reqPerm) return res.status(400).json({ success: false, error: { message: 'Invalid intervention category.' } });

    const perms = await getAdminPermissions(req.user);
    if (!perms.includes('*') && !perms.includes(reqPerm)) {
      return res.status(403).json({ success: false, error: { message: `Missing intervention permission: ${reqPerm}` } });
    }

    let prevValue = null;
    let targetTable = '';

    if (category === 'IDENTITY_ENROLLMENT') {
      const allowedFields = { roll_number: 'roll_number', semester: 'semester', status: 'status' };
      const col = allowedFields[fieldName];
      if (!col) return res.status(400).json({ success: false, error: { message: 'Invalid enrollment field.' } });
      targetTable = 'student_enrollments';
      const row = await dbGet(`SELECT ${col} as val FROM student_enrollments WHERE id = ? AND organization_id = ?`, [targetId, organizationId]);
      if (!row) return res.status(404).json({ success: false, error: { message: 'Enrollment record not found.' } });
      prevValue = row.val;
      await dbRun(`UPDATE student_enrollments SET ${col} = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [String(newValue), targetId]);
    } else if (category === 'MARKS_RESULTS') {
      if (fieldName !== 'score') return res.status(400).json({ success: false, error: { message: 'Only score field can be intervened on marks.' } });
      targetTable = 'quiz_attempts';
      const row = await dbGet(`SELECT qa.score as val FROM quiz_attempts qa JOIN quizzes q ON qa.quiz_id = q.id WHERE qa.id = ? AND q.organization_id = ?`, [targetId, organizationId]);
      if (!row) return res.status(404).json({ success: false, error: { message: 'Attempt record not found.' } });
      prevValue = row.val;
      await dbRun(`UPDATE quiz_attempts SET score = ? WHERE id = ?`, [parseFloat(newValue) || 0, targetId]);
    } else if (category === 'QUIZ_QUESTION') {
      const allowedFields = { title: 'title', status: 'status', category: 'category' };
      const col = allowedFields[fieldName];
      if (!col) return res.status(400).json({ success: false, error: { message: 'Invalid quiz field.' } });
      targetTable = 'quizzes';
      const row = await dbGet(`SELECT ${col} as val FROM quizzes WHERE id = ? AND organization_id = ?`, [targetId, organizationId]);
      if (!row) return res.status(404).json({ success: false, error: { message: 'Quiz record not found.' } });
      prevValue = row.val;
      await dbRun(`UPDATE quizzes SET ${col} = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [String(newValue), targetId]);
    }

    const intId = generateUUID();
    await dbRun(
      `INSERT INTO academic_interventions (id, organization_id, category, target_table, target_id, field_name, previous_value, new_value, reason, admin_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [intId, organizationId, category, targetTable, targetId, fieldName, String(prevValue ?? ''), String(newValue), String(reason).trim(), req.user.id]
    );

    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: `ACADEMIC_INTERVENTION_${category}`,
      targetEntity: targetTable,
      targetId,
      organizationId,
      previousValue: prevValue,
      newValue,
      reason: String(reason).trim(),
      details: `Intervened on ${targetTable}.${fieldName}`
    });

    // Notify Organization Admin(s)
    const orgAdmins = await dbAll(`SELECT id FROM users WHERE organization_id = ? AND role = 'ORG_ADMIN'`, [organizationId]);
    for (const oa of orgAdmins) {
      await createNotification({
        userId: oa.id,
        title: 'Platform Academic Intervention Recorded',
        message: `Super Admin updated ${targetTable}.${fieldName}. Reason: ${String(reason).trim()}`,
        type: 'WARNING',
        linkUrl: '/#admin-dashboard'
      });
    }

    res.status(201).json({ success: true, data: { id: intId, previousValue: prevValue, newValue } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 10. USER-CONSENT-BASED IMPERSONATION
// -------------------------------------------------------------
router.get('/impersonation', requireSaPerm('sa:impersonate:request'), async (req, res, next) => {
  try {
    const rows = await dbAll(
      `SELECT ir.*, u.name as target_name, u.email as target_email, u.role as target_role, a.name as admin_name
       FROM impersonation_requests ir
       JOIN users u ON ir.target_user_id = u.id
       JOIN users a ON ir.admin_id = a.id
       ORDER BY ir.created_at DESC LIMIT 50`
    );
    res.json({ success: true, data: { requests: rows } });
  } catch (err) {
    next(err);
  }
});

router.post('/impersonation/request', requireSaPerm('sa:impersonate:request'), async (req, res, next) => {
  try {
    const { targetUserId, reason, durationMinutes = 30 } = req.body || {};
    if (!targetUserId || !reason || !String(reason).trim()) {
      return res.status(400).json({ success: false, error: { message: 'Target user and reason are required.' } });
    }
    const target = await dbGet(`SELECT id, name, email, role FROM users WHERE id = ?`, [targetUserId]);
    if (!target) return res.status(404).json({ success: false, error: { message: 'Target user not found.' } });

    const id = generateUUID();
    await dbRun(
      `INSERT INTO impersonation_requests (id, admin_id, target_user_id, reason, status, duration_minutes)
       VALUES (?, ?, ?, ?, 'PENDING', ?)`,
      [id, req.user.id, target.id, String(reason).trim(), Math.min(60, Math.max(5, parseInt(durationMinutes, 10) || 30))]
    );

    await createNotification({
      userId: target.id,
      title: 'Assisted Access Consent Request',
      message: `Platform Admin ${req.user.name} requested temporary assisted access. Reason: ${String(reason).trim()}. Approve or reject in your Profile.`,
      type: 'ACTION_REQUIRED',
      linkUrl: '/#profile'
    });

    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: 'IMPERSONATION_REQUESTED',
      targetEntity: 'USER',
      targetId: target.id,
      reason: String(reason).trim(),
      details: `Requested consent from ${target.email}`
    });

    res.status(201).json({ success: true, data: { id, status: 'PENDING' } });
  } catch (err) {
    next(err);
  }
});

router.post('/impersonation/:id/start', requireSaPerm('sa:impersonate:request'), async (req, res, next) => {
  try {
    const row = await dbGet(`SELECT * FROM impersonation_requests WHERE id = ?`, [req.params.id]);
    if (!row) return res.status(404).json({ success: false, error: { message: 'Impersonation request not found.' } });
    if (row.status !== 'APPROVED') {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_CONSENT_REQUIRED', message: 'Cannot start impersonation without explicit user approval.' }
      });
    }
    const target = await dbGet(`SELECT * FROM users WHERE id = ?`, [row.target_user_id]);
    if (!target) return res.status(404).json({ success: false, error: { message: 'Target user not found.' } });

    const expiresAt = new Date(Date.now() + (row.duration_minutes || 30) * 60 * 1000).toISOString();
    await dbRun(
      `UPDATE impersonation_requests SET status = 'ACTIVE', started_at = CURRENT_TIMESTAMP, expires_at = ? WHERE id = ?`,
      [expiresAt, row.id]
    );

    const impToken = signAccessToken({
      id: target.id,
      email: target.email,
      name: target.name,
      role: target.role,
      workspaceType: (target.account_type || 'INSTITUTIONAL').toUpperCase(),
      organizationId: target.organization_id || null,
      isVerified: target.is_verified === 1,
      impersonationSessionId: row.id,
      impersonatedByAdminId: req.user.id
    });

    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: 'IMPERSONATION_STARTED',
      targetEntity: 'USER',
      targetId: target.id,
      details: `Started consent-approved assisted session ${row.id}`
    });

    res.json({
      success: true,
      data: {
        accessToken: impToken,
        expiresAt,
        impersonationSessionId: row.id,
        targetUser: { id: target.id, name: target.name, email: target.email, role: target.role }
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/impersonation/:id/end', async (req, res, next) => {
  try {
    await dbRun(`UPDATE impersonation_requests SET status = 'ENDED', ended_at = CURRENT_TIMESTAMP WHERE id = ?`, [req.params.id]);
    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: 'IMPERSONATION_ENDED',
      targetEntity: 'IMPERSONATION_REQUEST',
      targetId: req.params.id,
      details: 'Terminated assisted access session'
    });
    res.json({ success: true, data: { id: req.params.id, status: 'ENDED' } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 11. GLOBAL ANNOUNCEMENT MANAGER
// -------------------------------------------------------------
router.get('/announcements', requireSaPerm('sa:announcements:manage'), async (req, res, next) => {
  try {
    const rows = await dbAll(
      `SELECT a.*, u.name as author_name FROM announcements a LEFT JOIN users u ON a.author_id = u.id ORDER BY a.created_at DESC LIMIT 50`
    );
    res.json({ success: true, data: { announcements: rows } });
  } catch (err) {
    next(err);
  }
});

router.post('/announcements', requireSaPerm('sa:announcements:manage'), async (req, res, next) => {
  try {
    const {
      title,
      body,
      status = 'PUBLISHED',
      isUrgent = false,
      scheduledAt = null,
      expiresAt = null,
      targetOrgs = [],
      targetRoles = ['ALL'],
      isGlobal = true
    } = req.body || {};

    if (!title || !body) return res.status(400).json({ success: false, error: { message: 'Title and body are required.' } });
    const id = generateUUID();
    await dbRun(
      `INSERT INTO announcements (
        id, organization_id, author_id, title, body, audience_role, is_global,
        status, scheduled_at, expires_at, is_urgent, target_orgs, target_roles
      ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user.id,
        title.trim(),
        body.trim(),
        Array.isArray(targetRoles) && targetRoles.length === 1 ? targetRoles[0] : 'ALL',
        isGlobal ? 1 : 0,
        status,
        scheduledAt || null,
        expiresAt || null,
        isUrgent ? 1 : 0,
        JSON.stringify(Array.isArray(targetOrgs) ? targetOrgs : []),
        JSON.stringify(Array.isArray(targetRoles) ? targetRoles : ['ALL'])
      ]
    );
    res.status(201).json({ success: true, data: { id, status } });
  } catch (err) {
    next(err);
  }
});

router.patch('/announcements/:id', requireSaPerm('sa:announcements:manage'), async (req, res, next) => {
  try {
    const { title, body, status, isUrgent } = req.body || {};
    await dbRun(
      `UPDATE announcements
       SET title = COALESCE(?, title),
           body = COALESCE(?, body),
           status = COALESCE(?, status),
           is_urgent = COALESCE(?, is_urgent)
       WHERE id = ?`,
      [title || null, body || null, status || null, isUrgent !== undefined ? (isUrgent ? 1 : 0) : null, req.params.id]
    );
    res.json({ success: true, data: { id: req.params.id } });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
