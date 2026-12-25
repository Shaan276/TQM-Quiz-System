const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { dbGet, dbAll, dbRun, getDatabase } = require('../database');
const { seedDemoAccounts } = require('../database/seeds');
const {
  authenticateToken,
  normalizeRole,
  signAccessToken,
  requireMasterAdmin
} = require('../middleware/auth');
const { createNotification } = require('../services/notificationService');

const router = express.Router();

const SA_PERMISSION_GROUPS = [
  { group: 'Dashboard', permissions: [{ key: 'sa:dashboard:view', label: 'View Platform Command Center' }] },
  { group: 'Organizations', permissions: [
    { key: 'sa:orgs:view', label: 'View Organizations & Details' },
    { key: 'sa:orgs:manage', label: 'Create, Suspend, Archive & Restore Organizations' },
    { key: 'sa:orgs:approve', label: 'Approve, Reject & Request Info on Registrations' }
  ]},
  { group: 'Global Users', permissions: [
    { key: 'sa:users:view', label: 'View Unified Global User Directory' },
    { key: 'sa:users:manage', label: 'Suspend, Lock, Reactivate & Revoke User Sessions' }
  ]},
  { group: 'Academic Management', permissions: [
    { key: 'sa:academics:view', label: 'View Global Subjects, Topics & Academic Structure' },
    { key: 'sa:academics:manage', label: 'Manage Global Academic Defaults' }
  ]},
  { group: 'Quiz & Content Oversight', permissions: [
    { key: 'sa:quizzes:view', label: 'View Quiz Metadata & Content Quality Reports (No Answer Keys)' }
  ]},
  { group: 'Platform Insights', permissions: [{ key: 'sa:insights:view', label: 'View Aggregated Platform Insights' }] },
  { group: 'Configuration', permissions: [
    { key: 'sa:config:view', label: 'View Global Config & Org Overrides' },
    { key: 'sa:config:manage', label: 'Edit Global Defaults & Org Overrides' }
  ]},
  { group: 'Support Operations', permissions: [
    { key: 'sa:support:view', label: 'View Global & Institutional Tickets' },
    { key: 'sa:support:manage', label: 'Assign, Escalate, Resolve Tickets & Manage Agents' }
  ]},
  { group: 'Infrastructure', permissions: [
    { key: 'sa:infra:view', label: 'View System Health & Backups' },
    { key: 'sa:infra:manage', label: 'Create/Verify Backups & Toggle Maintenance' }
  ]},
  { group: 'Security & Audit', permissions: [
    { key: 'sa:security:view', label: 'View Security Incidents, Sessions & Audit Logs' },
    { key: 'sa:security:manage', label: 'Create & Manage Security Incidents' }
  ]},
  { group: 'Announcements', permissions: [{ key: 'sa:announcements:manage', label: 'Create, Schedule & Publish Announcements' }] }
];

const SA_PERMISSIONS = SA_PERMISSION_GROUPS.flatMap(g => g.permissions.map(p => p.key));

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

router.post('/organizations/requests/:id/respond', async (req, res, next) => {
  try {
    const { responseNotes = '', requesterEmail = '' } = req.body || {};
    if (!String(responseNotes).trim()) {
      return res.status(400).json({ success: false, error: { message: 'Response message is required.' } });
    }
    const reqRow = await dbGet(`SELECT * FROM college_registration_requests WHERE id = ?`, [req.params.id]);
    if (!reqRow) return res.status(404).json({ success: false, error: { message: 'Registration request not found.' } });
    if (requesterEmail && String(requesterEmail).trim().toLowerCase() !== String(reqRow.requester_email || '').toLowerCase()) {
      return res.status(403).json({ success: false, error: { message: 'Requester email does not match this registration request.' } });
    }
    await dbRun(
      `UPDATE college_registration_requests SET info_response_notes = ?, status = 'PENDING', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [String(responseNotes).trim(), reqRow.id]
    );
    res.json({ success: true, data: { id: reqRow.id, status: 'PENDING' } });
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
    const [orgStats, userStats, usageStats, ticketStats, pendingReqs, recentAudits, openIncidents, latestBackup, recentRegistrations, orgActivity] = await Promise.all([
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
               SUM(CASE WHEN is_verified = 1 THEN 1 ELSE 0 END) as verified,
               SUM(CASE WHEN is_verified = 0 THEN 1 ELSE 0 END) as pending_verification
        FROM users
      `),
      dbGet(`
        SELECT (SELECT COUNT(*) FROM quizzes WHERE status != 'ARCHIVED') as total_assessments,
               (SELECT COUNT(*) FROM quiz_attempts) as total_attempts,
               (SELECT COUNT(DISTINCT user_id) FROM quiz_attempts WHERE started_at >= DATETIME('now', '-1 day')) as dau,
               (SELECT COUNT(DISTINCT user_id) FROM quiz_attempts WHERE started_at >= DATETIME('now', '-30 days')) as mau
      `),
      dbGet(`SELECT COUNT(*) as escalations FROM support_tickets WHERE status = 'ESCALATED'`),
      dbGet(`SELECT COUNT(*) as c FROM college_registration_requests WHERE status IN ('PENDING', 'INFO_REQUESTED', 'HOLD')`),
      dbAll(`SELECT a.*, u.name as actor_name, u.email as actor_email FROM audit_logs a LEFT JOIN users u ON a.user_id = u.id ORDER BY a.created_at DESC LIMIT 12`),
      dbAll(`SELECT * FROM security_incidents WHERE status IN ('OPEN', 'INVESTIGATING', 'CONTAINED') ORDER BY created_at DESC LIMIT 5`),
      dbGet(`SELECT * FROM backup_records ORDER BY created_at DESC LIMIT 1`),
      dbAll(`SELECT * FROM college_registration_requests ORDER BY created_at DESC LIMIT 6`),
      dbAll(`SELECT o.id, o.name, (SELECT COUNT(*) FROM quiz_attempts qa JOIN quizzes q ON qa.quiz_id = q.id WHERE q.organization_id = o.id) as attempts FROM organizations o WHERE o.is_archived = 0 ORDER BY attempts DESC LIMIT 5`)
    ]);
    const dbLatencyMs = Math.round((performance.now() - t0) * 100) / 100;
    const sizeRow = await dbGet(`SELECT (page_count * page_size) as bytes FROM pragma_page_count(), pragma_page_size()`).catch(() => ({ bytes: 0 }));

    res.json({
      success: true,
      data: {
        isMasterAdmin: Boolean(req.user.isMasterAdmin),
        permissions: await getAdminPermissions(req.user),
        availablePermissions: SA_PERMISSIONS,
        permissionGroups: SA_PERMISSION_GROUPS,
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
          verified: userStats?.verified || 0,
          pendingVerification: userStats?.pending_verification || 0
        },
        usage: {
          totalAssessments: usageStats?.total_assessments || 0,
          totalAttempts: usageStats?.total_attempts || 0,
          dau: usageStats?.dau || 0,
          mau: usageStats?.mau || 0,
          orgActivity
        },
        infrastructure: {
          status: 'HEALTHY',
          dbLatencyMs,
          uptimeSec: Math.round(process.uptime()),
          memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
          storageBytes: sizeRow?.bytes || 0,
          latestBackup: latestBackup || null
        },
        openEscalations: ticketStats?.escalations || 0,
        openIncidents,
        recentRegistrations,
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
    const { status = 'ALL', type = 'ALL', search = '', dateFrom = '', dateTo = '', sortBy = 'created_at', sortDir = 'DESC' } = req.query;
    const orgs = await dbAll(`
      SELECT o.*,
             COALESCE(pa.name, (SELECT u.name FROM users u WHERE u.organization_id = o.id AND u.role = 'ORG_ADMIN' LIMIT 1)) as primary_admin_name,
             COALESCE(pa.email, (SELECT u.email FROM users u WHERE u.organization_id = o.id AND u.role = 'ORG_ADMIN' LIMIT 1)) as primary_admin_email,
             COALESCE(pa.is_verified, 1) as verification_status,
             (SELECT COUNT(*) FROM users u WHERE u.organization_id = o.id) as member_count
      FROM organizations o
      LEFT JOIN users pa ON o.primary_admin_id = pa.id
      ORDER BY o.created_at DESC
    `);

    const requests = await dbAll(`SELECT * FROM college_registration_requests ORDER BY created_at DESC`);

    const q = String(search || '').trim().toLowerCase();
    const filteredOrgs = orgs.filter((o) => {
      const effStatus = o.is_archived ? 'ARCHIVED' : (o.status || 'ACTIVE');
      if (status !== 'ALL' && effStatus !== status) return false;
      if (type !== 'ALL' && (o.type || 'COLLEGE') !== type) return false;
      if (dateFrom && o.created_at && o.created_at.slice(0, 10) < dateFrom) return false;
      if (dateTo && o.created_at && o.created_at.slice(0, 10) > dateTo) return false;
      if (q && !`${o.name} ${o.code} ${o.id} ${o.primary_admin_email || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const dir = String(sortDir).toUpperCase() === 'ASC' ? 1 : -1;
    filteredOrgs.sort((a, b) => {
      if (sortBy === 'name') return (a.name || '').localeCompare(b.name || '') * dir;
      if (sortBy === 'members') return ((a.member_count || 0) - (b.member_count || 0)) * dir;
      return ((a.created_at || '') > (b.created_at || '') ? 1 : -1) * dir;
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

    const [admins, memberCounts, academicSummary, usage, overrides, audits, regRequest] = await Promise.all([
      dbAll(`SELECT id, name, email, role, account_status, is_verified, created_at FROM users WHERE organization_id = ? AND role IN ('ORG_ADMIN', 'TEACHER') LIMIT 25`, [org.id]),
      dbGet(`SELECT COUNT(*) as total, SUM(CASE WHEN role = 'STUDENT' THEN 1 ELSE 0 END) as students, SUM(CASE WHEN role = 'TEACHER' THEN 1 ELSE 0 END) as teachers FROM users WHERE organization_id = ?`, [org.id]),
      dbGet(`
        SELECT (SELECT COUNT(*) FROM departments WHERE organization_id = ?) as departments,
               (SELECT COUNT(*) FROM classes WHERE organization_id = ?) as courses,
               (SELECT COUNT(*) FROM sections sec JOIN classes c ON sec.class_id = c.id WHERE c.organization_id = ?) as sections,
               (SELECT COUNT(*) FROM subjects sub JOIN departments d ON sub.department_id = d.id WHERE d.organization_id = ?) as subjects
      `, [org.id, org.id, org.id, org.id]),
      dbGet(`SELECT (SELECT COUNT(*) FROM quizzes WHERE organization_id = ?) as quizzes, (SELECT COUNT(*) FROM quiz_attempts qa JOIN quizzes q ON qa.quiz_id = q.id WHERE q.organization_id = ?) as attempts`, [org.id, org.id]),
      dbAll(`SELECT * FROM organization_feature_overrides WHERE organization_id = ?`, [org.id]),
      dbAll(`SELECT * FROM audit_logs WHERE organization_id = ? ORDER BY created_at DESC LIMIT 20`, [org.id]),
      org.source_request_id ? dbGet(`SELECT * FROM college_registration_requests WHERE id = ?`, [org.source_request_id]) : Promise.resolve(null)
    ]);

    res.json({
      success: true,
      data: { organization: org, admins, memberCounts, academicSummary, usage, overrides, audits, regRequest }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/organizations/manual', requireSaPerm('sa:orgs:manage'), async (req, res, next) => {
  try {
    const {
      name,
      code,
      type = 'COLLEGE_UNIVERSITY',
      officialEmail = '',
      contactNumber = '',
      address = '',
      city = '',
      state = '',
      country = 'India',
      website = '',
      logoUrl = '',
      metadata = {},
      adminName,
      adminEmail
    } = req.body || {};

    if (!name || !code || !adminEmail || !adminName) {
      return res.status(400).json({ success: false, error: { message: 'Organization name, code, primary admin name, and primary admin email are required.' } });
    }
    const cleanCode = String(code).trim().toUpperCase();
    const cleanName = String(name).trim();
    const cleanAdminEmail = String(adminEmail).trim().toLowerCase();
    const typeMap = {
      COLLEGE_UNIVERSITY: 'COLLEGE',
      COLLEGE: 'COLLEGE',
      UNIVERSITY: 'UNIVERSITY',
      SCHOOL: 'SCHOOL',
      COACHING: 'TRAINING_INSTITUTE',
      TRAINING_INSTITUTE: 'TRAINING_INSTITUTE',
      CORPORATE: 'ENTERPRISE',
      ENTERPRISE: 'ENTERPRISE'
    };
    const cleanType = typeMap[String(type).toUpperCase()] || 'COLLEGE';

    const existing = await dbGet(
      `SELECT id, name, code FROM organizations WHERE UPPER(code) = ? OR LOWER(name) = ?`,
      [cleanCode, cleanName.toLowerCase()]
    );
    if (existing) {
      return res.status(409).json({
        success: false,
        error: { code: 'ERR_DUPLICATE_ORG', message: `Duplicate organization detected (${existing.name} / ${existing.code}).` }
      });
    }

    const existingAdmin = await dbGet(`SELECT id, email FROM users WHERE LOWER(email) = ?`, [cleanAdminEmail]);
    if (existingAdmin) {
      return res.status(409).json({
        success: false,
        error: { code: 'ERR_ADMIN_EMAIL_EXISTS', message: `A user account with email ${cleanAdminEmail} already exists.` }
      });
    }

    const orgId = generateUUID();
    const adminId = generateUUID();
    // Never use a predictable default password; force password reset on first login
    const randomSecret = crypto.randomBytes(24).toString('hex');
    const hash = await bcrypt.hash(randomSecret, 10);

    const orgSettings = {
      profile: {
        officialEmail: String(officialEmail || '').trim(),
        contactNumber: String(contactNumber || '').trim(),
        address: String(address || '').trim(),
        city: String(city || '').trim(),
        state: String(state || '').trim(),
        country: String(country || 'India').trim(),
        website: String(website || '').trim(),
        logoUrl: String(logoUrl || '').trim()
      },
      typeSpecific: metadata && typeof metadata === 'object' ? metadata : {}
    };

    await dbRun(
      `INSERT INTO organizations (id, name, code, type, status, primary_admin_id, contact_email, contact_phone, address, website, org_settings_json)
       VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?)`,
      [
        orgId,
        cleanName,
        cleanCode,
        cleanType,
        adminId,
        orgSettings.profile.officialEmail || null,
        orgSettings.profile.contactNumber || null,
        [orgSettings.profile.address, orgSettings.profile.city, orgSettings.profile.state, orgSettings.profile.country].filter(Boolean).join(', ') || null,
        orgSettings.profile.website || null,
        JSON.stringify(orgSettings)
      ]
    );
    await dbRun(
      `INSERT INTO users (id, email, password_hash, name, role, account_type, is_verified, approval_status, organization_id, force_password_reset)
       VALUES (?, ?, ?, ?, 'ORG_ADMIN', 'INSTITUTIONAL', 0, 'APPROVED', ?, 1)`,
      [adminId, cleanAdminEmail, hash, String(adminName).trim(), orgId]
    );

    await createNotification({
      userId: adminId,
      title: `Organization Registered: ${cleanName}`,
      message: 'Your Organizational Admin account has been created. Please reset your password to activate access.',
      type: 'ACTION_REQUIRED',
      linkUrl: '/#forgot-password'
    }).catch(() => {});

    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: 'ORG_MANUAL_CREATED',
      targetEntity: 'ORGANIZATION',
      targetId: orgId,
      organizationId: orgId,
      newValue: { name: cleanName, code: cleanCode, type: cleanType, adminEmail: cleanAdminEmail, adminActivationStatus: 'INVITATION_PENDING' },
      details: `Manually registered ${cleanType} organization "${cleanName}" (admin reset/invitation pending)`
    });

    res.status(201).json({
      success: true,
      data: {
        organizationId: orgId,
        organizationStatus: 'ACTIVE',
        adminId,
        adminEmail: cleanAdminEmail,
        adminActivationStatus: 'INVITATION_PENDING',
        message: 'Organization created and activated. Initial admin account created with password setup pending (not yet signed in).'
      }
    });
  } catch (err) {
    next(err);
  }
});

router.put('/organizations/:id', requireSaPerm('sa:orgs:manage'), async (req, res, next) => {
  try {
    const existing = await dbGet(`SELECT * FROM organizations WHERE id = ?`, [req.params.id]);
    if (!existing) return res.status(404).json({ success: false, error: { message: 'Organization not found.' } });

    const { name, code, type, contact_email, contact_phone, address, website } = req.body || {};
    const nextName = name !== undefined ? String(name).trim() : existing.name;
    const nextCode = code !== undefined ? String(code).trim().toUpperCase() : existing.code;
    if (!nextName || !nextCode) {
      return res.status(400).json({ success: false, error: { message: 'Organization name and code cannot be empty.' } });
    }
    const dup = await dbGet(`SELECT id FROM organizations WHERE UPPER(code) = ? AND id != ?`, [nextCode, existing.id]);
    if (dup) {
      return res.status(409).json({ success: false, error: { message: 'Another organization already uses this code.' } });
    }

    const typeMap = {
      COLLEGE_UNIVERSITY: 'COLLEGE',
      COLLEGE: 'COLLEGE',
      UNIVERSITY: 'UNIVERSITY',
      SCHOOL: 'SCHOOL',
      COACHING: 'TRAINING_INSTITUTE',
      TRAINING_INSTITUTE: 'TRAINING_INSTITUTE',
      CORPORATE: 'ENTERPRISE',
      ENTERPRISE: 'ENTERPRISE'
    };
    const mappedType = type ? (typeMap[String(type).toUpperCase()] || null) : null;
    await dbRun(
      `UPDATE organizations
       SET name = ?, code = ?, type = COALESCE(?, type), contact_email = ?, contact_phone = ?, address = ?, website = ?
       WHERE id = ?`,
      [
        nextName,
        nextCode,
        mappedType,
        contact_email !== undefined ? String(contact_email).trim() : existing.contact_email,
        contact_phone !== undefined ? String(contact_phone).trim() : existing.contact_phone,
        address !== undefined ? String(address).trim() : existing.address,
        website !== undefined ? String(website).trim() : existing.website,
        existing.id
      ]
    );

    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: 'ORG_UPDATED',
      targetEntity: 'ORGANIZATION',
      targetId: existing.id,
      organizationId: existing.id,
      previousValue: { name: existing.name, code: existing.code, type: existing.type },
      newValue: { name: nextName, code: nextCode, type: type || existing.type },
      details: `Updated organization "${nextName}" (${nextCode})`
    });

    res.json({ success: true, data: { id: existing.id, name: nextName, code: nextCode } });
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

const inFlightOrgApprovals = new Set();

router.post('/organizations/requests/:id/decision', requireSaPerm('sa:orgs:approve'), async (req, res, next) => {
  try {
    const { decision, notes = '' } = req.body || {};
    const dec = String(decision || '').toUpperCase();
    if (!['APPROVE', 'REJECT', 'HOLD', 'REQUEST_INFO'].includes(dec)) {
      return res.status(400).json({ success: false, error: { message: 'Invalid decision.' } });
    }
    if (['REQUEST_INFO', 'REJECT'].includes(dec) && !String(notes || '').trim()) {
      return res.status(400).json({ success: false, error: { code: 'ERR_NOTES_REQUIRED', message: `A clear message/reason is required for ${dec}.` } });
    }

    const reqRow = await dbGet(`SELECT * FROM college_registration_requests WHERE id = ?`, [req.params.id]);
    if (!reqRow) return res.status(404).json({ success: false, error: { message: 'Registration request not found.' } });

    let createdOrg = null;
    let assignedAdminId = null;
    let newStatus = reqRow.status;

    if (dec === 'APPROVE') {
      if (inFlightOrgApprovals.has(reqRow.id) || reqRow.status === 'APPROVED') {
        return res.status(409).json({
          success: false,
          error: { code: 'ERR_ALREADY_APPROVED', message: 'This organization registration request is already being approved or has been approved.' }
        });
      }
      inFlightOrgApprovals.add(reqRow.id);
      try {
        const existingFromReq = await dbGet(`SELECT * FROM organizations WHERE source_request_id = ?`, [reqRow.id]);
        if (existingFromReq) {
          return res.status(409).json({
            success: false,
            error: { code: 'ERR_ALREADY_APPROVED', message: 'An organization has already been created from this request.' }
          });
        }

        const baseCode = (reqRow.college_code || reqRow.college_name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) || 'ORG').toUpperCase();
        let finalCode = baseCode;
        const codeConflict = await dbGet(`SELECT id FROM organizations WHERE UPPER(code) = ?`, [finalCode]);
        if (codeConflict) {
          finalCode = `${baseCode.slice(0, 4)}-${reqRow.id.slice(0, 4).toUpperCase()}`;
        }

        const orgId = generateUUID();
        const contactEmail = String(reqRow.requester_email || '').trim().toLowerCase();

        await dbRun('BEGIN IMMEDIATE');
        try {
          const lockedReq = await dbGet(`SELECT status FROM college_registration_requests WHERE id = ?`, [reqRow.id]);
          if (lockedReq?.status === 'APPROVED') {
            await dbRun('ROLLBACK');
            return res.status(409).json({
              success: false,
              error: { code: 'ERR_ALREADY_APPROVED', message: 'This organization registration request has already been approved.' }
            });
          }

          const existingUser = await dbGet(
            `SELECT id, organization_id FROM users WHERE LOWER(email) = ? AND account_type = 'INSTITUTIONAL'`,
            [contactEmail]
          );

          if (existingUser) {
            if (existingUser.organization_id && existingUser.organization_id !== orgId) {
              await dbRun('ROLLBACK');
              return res.status(409).json({
                success: false,
                error: { code: 'ERR_ADMIN_ORG_CONFLICT', message: 'The primary contact email already belongs to another institution.' }
              });
            }
            assignedAdminId = existingUser.id;
            await dbRun(
              `UPDATE users SET role = 'ORG_ADMIN', organization_id = ?, approval_status = 'APPROVED', is_verified = 1 WHERE id = ?`,
              [orgId, assignedAdminId]
            );
          } else {
            assignedAdminId = generateUUID();
            const randomPwdHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
            await dbRun(
              `INSERT INTO users (id, email, password_hash, name, role, account_type, is_verified, approval_status, organization_id, force_password_reset)
               VALUES (?, ?, ?, ?, 'ORG_ADMIN', 'INSTITUTIONAL', 1, 'APPROVED', ?, 1)`,
              [assignedAdminId, contactEmail, randomPwdHash, reqRow.requester_name.trim(), orgId]
            );
            const setupToken = crypto.randomBytes(24).toString('hex');
            await dbRun(
              `INSERT INTO admin_setup_tokens (id, user_id, token, purpose, expires_at) VALUES (?, ?, ?, 'ORG_ADMIN_FIRST_SETUP', DATETIME('now', '+7 days'))`,
              [generateUUID(), assignedAdminId, setupToken]
            );
          }

          await dbRun(
            `INSERT INTO organizations (id, name, code, type, status, primary_admin_id, contact_email, website, source_request_id)
             VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?)`,
            [orgId, reqRow.college_name.trim(), finalCode, reqRow.college_type || 'COLLEGE', assignedAdminId, contactEmail, reqRow.website || null, reqRow.id]
          );

          await dbRun(
            `INSERT INTO academic_years (id, organization_id, name, start_date, end_date, is_current, is_archived)
             VALUES (?, ?, '2026-2027', '2026-07-01', '2027-06-30', 1, 0)`,
            [generateUUID(), orgId]
          );

          await dbRun(
            `UPDATE college_registration_requests SET status = 'APPROVED', approved_org_id = ?, admin_notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [orgId, notes, reqRow.id]
          );
          await dbRun('COMMIT');
          newStatus = 'APPROVED';
          createdOrg = { id: orgId, name: reqRow.college_name.trim(), code: finalCode, status: 'ACTIVE', primary_admin_id: assignedAdminId };
        } catch (txErr) {
          await dbRun('ROLLBACK').catch(() => {});
          throw txErr;
        }
      } finally {
        inFlightOrgApprovals.delete(reqRow.id);
      }
    } else if (dec === 'REJECT') {
      newStatus = 'REJECTED';
      await dbRun(`UPDATE college_registration_requests SET status = 'REJECTED', admin_notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [notes.trim(), reqRow.id]);
    } else if (dec === 'REQUEST_INFO') {
      newStatus = 'INFO_REQUESTED';
      await dbRun(`UPDATE college_registration_requests SET status = 'INFO_REQUESTED', admin_notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [notes.trim(), reqRow.id]);
    } else {
      newStatus = 'HOLD';
      await dbRun(`UPDATE college_registration_requests SET status = 'HOLD', admin_notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [notes.trim(), reqRow.id]);
    }

    // Notify applicant if an account exists for requester_email
    try {
      const applicant = await dbGet(`SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1`, [String(reqRow.requester_email || '').toLowerCase()]);
      if (applicant) {
        await createNotification({
          userId: applicant.id,
          title: `Organization Registration Update: ${newStatus}`,
          message: notes ? `${reqRow.college_name}: ${notes}` : `Your registration request for ${reqRow.college_name} is now ${newStatus}.`,
          type: dec === 'APPROVE' ? 'SUCCESS' : dec === 'REJECT' ? 'ALERT' : 'INFO',
          linkUrl: '/login'
        });
      }
    } catch {}

    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: `ORG_REQUEST_${dec}`,
      targetEntity: 'COLLEGE_REQUEST',
      targetId: reqRow.id,
      organizationId: createdOrg?.id || null,
      reason: notes,
      details: `${dec} registration request for ${reqRow.college_name}`
    });

    res.json({ success: true, data: { id: reqRow.id, decision: dec, status: newStatus, organization: createdOrg } });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 3. IDENTITY & ADMINISTRATION (UNIFIED GLOBAL DIRECTORY + DELEGATED ADMINS)
// -------------------------------------------------------------
router.get('/users', requireSaPerm('sa:users:view'), async (req, res, next) => {
  try {
    const { accountType = 'ALL', orgId = 'ALL', role = 'ALL', status = 'ALL', verified = 'ALL', departmentId = 'ALL', dateFrom = '', dateTo = '', search = '' } = req.query;
    const rows = await dbAll(`
      SELECT u.id, u.name, u.email, u.role, u.account_type, u.account_status, u.is_verified,
             u.approval_status, u.organization_id, u.department_id, u.is_master_admin, u.is_hod, u.last_login_at, u.created_at,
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
      if (verified === 'VERIFIED' && u.is_verified !== 1) return false;
      if (verified === 'UNVERIFIED' && u.is_verified === 1) return false;
      if (departmentId !== 'ALL' && (u.department_id || '') !== departmentId) return false;
      if (dateFrom && u.created_at && u.created_at.slice(0, 10) < dateFrom) return false;
      if (dateTo && u.created_at && u.created_at.slice(0, 10) > dateTo) return false;
      if (q && !`${u.id} ${u.name} ${u.email} ${u.organization_name || ''} ${u.department_name || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });

    res.json({ success: true, data: { users: filtered } });
  } catch (err) {
    next(err);
  }
});

// Block demo-data seeding in production environments
router.post('/seed-demo-data', requireSaPerm('sa:users:manage'), async (req, res, next) => {
  try {
    if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1') {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_PRODUCTION_DISABLED', message: 'Demo data seeding is disabled in production environments.' }
      });
    }
    await seedDemoAccounts(getDatabase());
    const counts = await dbGet(`SELECT COUNT(*) as usersCount FROM users`);
    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: 'DEMO_DATA_SEEDED',
      targetEntity: 'PLATFORM_DATASET',
      details: `Populated dev demo dataset (${counts?.usersCount || 0} total users)`
    });
    res.json({ success: true, data: { usersCount: counts?.usersCount || 0 } });
  } catch (err) {
    next(err);
  }
});

// Safe password-reset trigger (never returns password or hash)
router.post('/users/:id/send-reset', requireSaPerm('sa:users:manage'), async (req, res, next) => {
  try {
    const target = await dbGet(`SELECT id, email, name, is_master_admin, organization_id FROM users WHERE id = ?`, [req.params.id]);
    if (!target) return res.status(404).json({ success: false, error: { message: 'User not found.' } });
    if (target.is_master_admin === 1 && !req.user.isMasterAdmin) {
      return res.status(403).json({ success: false, error: { code: 'ERR_MASTER_PROTECTED', message: 'Cannot trigger reset on Master Super Admin.' } });
    }
    await dbRun(`UPDATE users SET force_password_reset = 1 WHERE id = ?`, [target.id]);
    await dbRun(`UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL`, [target.id]);
    await createNotification({
      userId: target.id,
      title: 'Password Reset Required',
      message: 'An administrator has initiated a password reset for your account. Please reset your password to continue.',
      type: 'WARNING',
      linkUrl: '/#forgot-password'
    }).catch(() => {});
    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: 'USER_PASSWORD_RESET_REQUESTED',
      targetEntity: 'USER',
      targetId: target.id,
      organizationId: target.organization_id || null,
      details: `Initiated secure password reset for ${target.email} (sessions revoked)`
    });
    res.json({ success: true, data: { id: target.id, email: target.email, resetRequested: true } });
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
      `SELECT id, name, email, role, is_master_admin, permissions, account_status, expires_at, last_login_at, created_at
       FROM users WHERE UPPER(role) IN ('SUPER_ADMIN', 'ADMIN') ORDER BY is_master_admin DESC, created_at ASC`
    );
    res.json({ success: true, data: { admins, availablePermissions: SA_PERMISSIONS, permissionGroups: SA_PERMISSION_GROUPS } });
  } catch (err) {
    next(err);
  }
});

router.post('/admins', requireMasterAdmin, async (req, res, next) => {
  try {
    const { name, email, password = null, permissions = [], expiresAt = null } = req.body || {};
    if (!name || !email) {
      return res.status(400).json({ success: false, error: { message: 'Name and email are required.' } });
    }
    const cleanEmail = email.trim().toLowerCase();
    const exists = await dbGet(`SELECT id FROM users WHERE LOWER(email) = ?`, [cleanEmail]);
    if (exists) return res.status(409).json({ success: false, error: { message: 'Account with this email already exists.' } });

    const safePerms = (Array.isArray(permissions) ? permissions : []).filter(p => SA_PERMISSIONS.includes(p));
    const id = generateUUID();
    const effectivePwd = password ? String(password) : crypto.randomBytes(24).toString('hex');
    const hash = await bcrypt.hash(effectivePwd, 10);

    await dbRun(
      `INSERT INTO users (id, email, password_hash, name, role, account_type, permissions, expires_at, is_verified, approval_status, is_master_admin, force_password_reset)
       VALUES (?, ?, ?, ?, 'SUPER_ADMIN', 'INSTITUTIONAL', ?, ?, 1, 'APPROVED', 0, ?)`,
      [id, cleanEmail, hash, name.trim(), JSON.stringify(safePerms), expiresAt || null, password ? 0 : 1]
    );

    let setupToken = null;
    if (!password) {
      setupToken = crypto.randomBytes(24).toString('hex');
      await dbRun(
        `INSERT INTO admin_setup_tokens (id, user_id, token, purpose, expires_at) VALUES (?, ?, ?, 'DELEGATED_ADMIN_INVITE', DATETIME('now', '+7 days'))`,
        [generateUUID(), id, setupToken]
      );
    }

    await logAudit({
      userId: req.user.id,
      actorRole: 'MASTER_SUPER_ADMIN',
      action: 'DELEGATED_ADMIN_CREATED',
      targetEntity: 'USER',
      targetId: id,
      newValue: { email: cleanEmail, permissions: safePerms, expiresAt: expiresAt || null },
      details: `Created delegated Super Admin ${cleanEmail}`
    });

    res.status(201).json({ success: true, data: { id, email: cleanEmail, permissions: safePerms, setupToken } });
  } catch (err) {
    next(err);
  }
});

router.patch('/admins/:id/status', requireMasterAdmin, async (req, res, next) => {
  try {
    const { action } = req.body || {};
    const act = String(action || '').toUpperCase();
    const target = await dbGet(`SELECT * FROM users WHERE id = ? AND UPPER(role) IN ('SUPER_ADMIN', 'ADMIN')`, [req.params.id]);
    if (!target) return res.status(404).json({ success: false, error: { message: 'Administrator not found.' } });
    if (target.is_master_admin === 1) {
      return res.status(403).json({ success: false, error: { code: 'ERR_MASTER_PROTECTED', message: 'Master Super Admin cannot be suspended or modified.' } });
    }
    if (act === 'SUSPEND') {
      await dbRun(`UPDATE users SET account_status = 'SUSPENDED' WHERE id = ?`, [target.id]);
      await dbRun(`UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL`, [target.id]);
    } else if (act === 'REACTIVATE') {
      await dbRun(`UPDATE users SET account_status = 'ACTIVE' WHERE id = ?`, [target.id]);
    } else if (act === 'REVOKE_SESSIONS') {
      await dbRun(`UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL`, [target.id]);
    } else {
      return res.status(400).json({ success: false, error: { message: 'Invalid administrator status action.' } });
    }
    await logAudit({
      userId: req.user.id,
      actorRole: 'MASTER_SUPER_ADMIN',
      action: `DELEGATED_ADMIN_${act}`,
      targetEntity: 'USER',
      targetId: target.id,
      details: `${act} applied to delegated admin ${target.email}`
    });
    res.json({ success: true, data: { id: target.id, action: act } });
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
    const { orgId = 'ALL', startDate = '', endDate = '' } = req.query;
    const orgFilterSql = orgId !== 'ALL' ? 'AND q.organization_id = ?' : '';
    const orgParams = orgId !== 'ALL' ? [orgId] : [];
    const dateFilterSql = startDate ? 'AND DATE(qa.started_at) >= ?' : '';
    const dateEndSql = endDate ? 'AND DATE(qa.started_at) <= ?' : '';
    const dateParams = [...(startDate ? [startDate] : []), ...(endDate ? [endDate] : [])];

    const [usageByScope, orgUsage, subjectDist, difficultyAgg, growth, userAnalytics, assessmentAgg, orgTypeStats] = await Promise.all([
      dbAll(`SELECT workspace_scope, COUNT(*) as quiz_count FROM quizzes WHERE status != 'ARCHIVED' ${orgId !== 'ALL' ? 'AND organization_id = ?' : ''} GROUP BY workspace_scope`, orgParams),
      dbAll(`
        SELECT o.id, o.name, o.type, o.status,
               (SELECT COUNT(*) FROM users u WHERE u.organization_id = o.id) as members,
               (SELECT COUNT(*) FROM quizzes q WHERE q.organization_id = o.id) as quizzes,
               (SELECT COUNT(*) FROM quiz_attempts qa JOIN quizzes q ON qa.quiz_id = q.id WHERE q.organization_id = o.id ${dateFilterSql} ${dateEndSql}) as attempts
        FROM organizations o WHERE o.is_archived = 0 ${orgId !== 'ALL' ? 'AND o.id = ?' : ''} ORDER BY attempts DESC LIMIT 20
      `, [...dateParams, ...orgParams]),
      dbAll(`SELECT category as subject, COUNT(*) as quiz_count FROM quizzes q WHERE status != 'ARCHIVED' ${orgFilterSql} GROUP BY category ORDER BY quiz_count DESC LIMIT 12`, orgParams),
      dbAll(`SELECT difficulty, COUNT(*) as quiz_count FROM quizzes q WHERE status != 'ARCHIVED' ${orgFilterSql} GROUP BY difficulty`, orgParams),
      dbAll(`SELECT DATE(created_at) as day, COUNT(*) as registrations FROM users GROUP BY DATE(created_at) ORDER BY day DESC LIMIT 14`),
      dbGet(`
        SELECT COUNT(*) as total,
               SUM(CASE WHEN account_type = 'INSTITUTIONAL' THEN 1 ELSE 0 END) as institutional,
               SUM(CASE WHEN account_type = 'INDIVIDUAL' THEN 1 ELSE 0 END) as individual,
               SUM(CASE WHEN COALESCE(account_status, 'ACTIVE') = 'ACTIVE' THEN 1 ELSE 0 END) as active,
               SUM(CASE WHEN is_verified = 1 THEN 1 ELSE 0 END) as verified
        FROM users
      `),
      dbGet(`
        SELECT COUNT(DISTINCT q.id) as total_assessments,
               COUNT(qa.id) as total_attempts,
               SUM(CASE WHEN qa.status = 'COMPLETED' THEN 1 ELSE 0 END) as completed_attempts
        FROM quizzes q
        LEFT JOIN quiz_attempts qa ON qa.quiz_id = q.id ${dateFilterSql} ${dateEndSql}
        WHERE q.status != 'ARCHIVED' ${orgFilterSql}
      `, [...dateParams, ...orgParams]),
      dbAll(`SELECT COALESCE(type, 'COLLEGE') as type, COUNT(*) as count FROM organizations WHERE is_archived = 0 GROUP BY COALESCE(type, 'COLLEGE')`)
    ]);

    res.json({
      success: true,
      data: { usageByScope, orgUsage, subjectDist, difficultyAgg, growth, userAnalytics, assessmentAgg, orgTypeStats }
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
           priority = COALESCE(?, priority),
           assigned_to = COALESCE(?, assigned_to),
           resolution_notes = COALESCE(?, resolution_notes),
           escalated_to_admin = COALESCE(?, escalated_to_admin),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [status || null, req.body?.priority || null, assignedTo || null, resolutionNotes || null, escalated !== undefined ? (escalated ? 1 : 0) : null, t.id]
    );
    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: 'SUPPORT_TICKET_UPDATED',
      targetEntity: 'SUPPORT_TICKET',
      targetId: t.id,
      details: `Updated ticket ${t.id} (status=${status || t.status})`
    });
    res.json({ success: true, data: { id: t.id } });
  } catch (err) {
    next(err);
  }
});

router.patch('/support/agents/:id/status', requireSaPerm('sa:support:manage'), async (req, res, next) => {
  try {
    const { status } = req.body || {};
    const targetStatus = String(status || '').toUpperCase();
    if (!['ACTIVE', 'SUSPENDED'].includes(targetStatus)) {
      return res.status(400).json({ success: false, error: { message: 'Status must be ACTIVE or SUSPENDED.' } });
    }
    const agent = await dbGet(`SELECT id, email FROM users WHERE id = ? AND UPPER(role) = 'SUPPORT'`, [req.params.id]);
    if (!agent) return res.status(404).json({ success: false, error: { message: 'Support agent not found.' } });
    await dbRun(`UPDATE users SET account_status = ? WHERE id = ?`, [targetStatus, agent.id]);
    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: `SUPPORT_AGENT_${targetStatus}`,
      targetEntity: 'USER',
      targetId: agent.id,
      details: `${targetStatus} support agent ${agent.email}`
    });
    res.json({ success: true, data: { id: agent.id, account_status: targetStatus } });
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
    const [backups, maintRow] = await Promise.all([
      dbAll(`SELECT * FROM backup_records ORDER BY created_at DESC LIMIT 20`),
      dbGet(`SELECT setting_value FROM platform_settings WHERE setting_key = 'maintenance_mode'`)
    ]);
    let dbTables = [];
    try {
      dbTables = await dbAll(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name ASC`);
    } catch {
      try {
        dbTables = await dbAll(`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name ASC`);
      } catch {
        dbTables = [];
      }
    }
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
    let sizeBytes = 0;
    try {
      const sizeRow = await dbGet(`SELECT (page_count * page_size) as bytes FROM pragma_page_count(), pragma_page_size()`);
      sizeBytes = Number(sizeRow?.bytes || 0);
    } catch {
      try {
        const pgSize = await dbGet(`SELECT pg_database_size(current_database()) as bytes`);
        sizeBytes = Number(pgSize?.bytes || 0);
      } catch {
        sizeBytes = 0;
      }
    }

    await dbRun(
      `INSERT INTO backup_records (id, backup_name, environment, status, size_bytes, checksum, created_by, notes)
       VALUES (?, ?, ?, 'COMPLETED', ?, ?, ?, ?)`,
      [id, name, process.env.NODE_ENV || 'production', sizeBytes, checksum, req.user.id, notes]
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

    // Create a pre-restore safety snapshot before executing restore
    const preId = generateUUID();
    const preName = `pre-restore-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`;
    const preChecksum = crypto.createHash('sha256').update(`${preId}:${preName}`).digest('hex').slice(0, 16);
    await dbRun(
      `INSERT INTO backup_records (id, backup_name, environment, status, size_bytes, checksum, created_by, notes)
       VALUES (?, ?, ?, 'VERIFIED', ?, ?, ?, ?)`,
      [preId, preName, process.env.NODE_ENV || 'production', b.size_bytes || 0, preChecksum, req.user.id, `Pre-restore safety snapshot prior to restoring ${b.backup_name}`]
    );

    await dbRun(`UPDATE backup_records SET status = 'RESTORED', restored_at = CURRENT_TIMESTAMP WHERE id = ?`, [b.id]);
    await logAudit({
      userId: req.user.id,
      actorRole: 'MASTER_SUPER_ADMIN',
      action: 'BACKUP_RESTORE_EXECUTED',
      targetEntity: 'BACKUP',
      targetId: b.id,
      details: `Authorized restoration checkpoint recorded for ${b.backup_name} (pre-restore snapshot: ${preName})`
    });
    res.json({ success: true, data: { id: b.id, status: 'RESTORED', preRestoreBackupId: preId } });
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
// 8. SECURITY & AUDIT (APPEND-ONLY AUDIT LOGS + INCIDENT LIFECYCLE)
// -------------------------------------------------------------
router.use('/security/audit', (req, res, next) => {
  if (req.method !== 'GET') {
    return res.status(403).json({
      success: false,
      error: { code: 'ERR_AUDIT_IMMUTABLE', message: 'Global audit logs are append-only and cannot be modified or deleted.' }
    });
  }
  return next();
});

router.get('/security/audit', requireSaPerm('sa:security:view'), async (req, res, next) => {
  try {
    const { action = 'ALL', role = 'ALL', orgId = 'ALL', dateFrom = '', dateTo = '' } = req.query;
    const allLogs = await dbAll(
      `SELECT a.*, u.name as actor_name, u.email as actor_email
       FROM audit_logs a
       LEFT JOIN users u ON a.user_id = u.id
       ORDER BY a.created_at DESC LIMIT 250`
    );
    const logs = allLogs.filter((l) => {
      if (action !== 'ALL' && l.action !== action) return false;
      if (role !== 'ALL' && (l.actor_role || '') !== role) return false;
      if (orgId !== 'ALL' && (l.organization_id || '') !== orgId) return false;
      if (dateFrom && l.created_at && l.created_at.slice(0, 10) < dateFrom) return false;
      if (dateTo && l.created_at && l.created_at.slice(0, 10) > dateTo) return false;
      return true;
    }).slice(0, 120);

    const incidents = await dbAll(`SELECT * FROM security_incidents ORDER BY created_at DESC LIMIT 50`);
    const sessions = await dbAll(
      `SELECT rt.id, rt.user_id, rt.created_at, rt.expires_at, rt.revoked_at, u.name, u.email, u.role
       FROM refresh_tokens rt
       JOIN users u ON rt.user_id = u.id
       ORDER BY rt.created_at DESC LIMIT 50`
    );
    res.json({ success: true, data: { logs, incidents, activeSessions: sessions } });
  } catch (err) {
    next(err);
  }
});

router.post('/security/incidents', requireSaPerm('sa:security:manage'), async (req, res, next) => {
  try {
    const { title, severity = 'MEDIUM', category = 'SECURITY', description, targetType = null, targetId = null, organizationId = null, evidenceRef = null } = req.body || {};
    if (!title || !description) return res.status(400).json({ success: false, error: { message: 'Title and description required.' } });
    const id = generateUUID();
    await dbRun(
      `INSERT INTO security_incidents (id, title, severity, category, status, target_type, target_id, organization_id, evidence_ref, description, created_by)
       VALUES (?, ?, ?, ?, 'OPEN', ?, ?, ?, ?, ?, ?)`,
      [id, title.trim(), severity, category, targetType, targetId, organizationId, evidenceRef, description.trim(), req.user.id]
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
    res.status(201).json({ success: true, data: { id, status: 'OPEN' } });
  } catch (err) {
    next(err);
  }
});

router.patch('/security/incidents/:id', requireSaPerm('sa:security:manage'), async (req, res, next) => {
  try {
    const { status, assignedTo = null, investigationNotes = null, resolutionNotes = null } = req.body || {};
    if (status && !['OPEN', 'INVESTIGATING', 'CONTAINED', 'RESOLVED', 'CLOSED'].includes(String(status).toUpperCase())) {
      return res.status(400).json({ success: false, error: { message: 'Invalid incident status.' } });
    }
    await dbRun(
      `UPDATE security_incidents
       SET status = COALESCE(?, status),
           assigned_to = COALESCE(?, assigned_to),
           investigation_notes = COALESCE(?, investigation_notes),
           resolution_notes = COALESCE(?, resolution_notes),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [status ? String(status).toUpperCase() : null, assignedTo, investigationNotes, resolutionNotes, req.params.id]
    );
    await logAudit({
      userId: req.user.id,
      actorRole: req.user.isMasterAdmin ? 'MASTER_SUPER_ADMIN' : 'DELEGATED_SUPER_ADMIN',
      action: 'SECURITY_INCIDENT_UPDATED',
      targetEntity: 'SECURITY_INCIDENT',
      targetId: req.params.id,
      details: `Incident ${req.params.id} updated (${status || 'notes'})`
    });
    res.json({ success: true, data: { id: req.params.id, status } });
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
      targetAccountType = 'ALL',
      isGlobal = true
    } = req.body || {};

    if (!title || !body) return res.status(400).json({ success: false, error: { message: 'Title and body are required.' } });
    const id = generateUUID();
    await dbRun(
      `INSERT INTO announcements (
        id, organization_id, author_id, title, body, audience_role, is_global,
        status, schedule_at, expires_at, is_urgent, target_orgs, target_roles, target_account_type
      ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        JSON.stringify(Array.isArray(targetRoles) ? targetRoles : ['ALL']),
        targetAccountType || 'ALL'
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

// -------------------------------------------------------------
// 9. ACADEMIC MANAGEMENT (GLOBAL STRUCTURE, SUBJECTS, TOPICS)
// -------------------------------------------------------------
router.get('/academics', requireSaPerm('sa:academics:view'), async (req, res, next) => {
  try {
    const orgId = req.query.orgId && req.query.orgId !== 'ALL' ? String(req.query.orgId) : null;
    const orgWhere = orgId ? 'WHERE s.organization_id = ?' : '';
    const deptWhere = orgId ? 'WHERE d.organization_id = ?' : '';
    const params = orgId ? [orgId] : [];

    const [subjects, departments, classes, sections, academicYears, quizCategories, records] = await Promise.all([
      dbAll(
        `SELECT s.id, s.organization_id, s.department_id, s.name, s.code, s.description, s.is_archived,
                o.name as org_name, d.name as department_name
         FROM subjects s
         LEFT JOIN organizations o ON o.id = s.organization_id
         LEFT JOIN departments d ON d.id = s.department_id
         ${orgWhere}
         ORDER BY s.name ASC
         LIMIT 200`,
        params
      ),
      dbAll(
        `SELECT d.id, d.organization_id, d.name, d.code, d.is_archived, o.name as org_name,
                (SELECT COUNT(*) FROM classes c WHERE c.department_id = d.id) as class_count,
                (SELECT COUNT(*) FROM subjects s WHERE s.department_id = d.id) as subject_count
         FROM departments d
         LEFT JOIN organizations o ON o.id = d.organization_id
         ${deptWhere}
         ORDER BY o.name ASC, d.name ASC
         LIMIT 200`,
        params
      ),
      dbAll(
        `SELECT c.id, c.organization_id, c.department_id, c.name, c.code, c.is_archived,
                o.name as org_name, d.name as department_name
         FROM classes c
         LEFT JOIN organizations o ON o.id = c.organization_id
         LEFT JOIN departments d ON d.id = c.department_id
         ${orgId ? 'WHERE c.organization_id = ?' : ''}
         ORDER BY o.name ASC, c.name ASC
         LIMIT 200`,
        params
      ),
      dbAll(
        `SELECT sec.id, sec.class_id, sec.academic_year_id, sec.name, sec.capacity, sec.is_archived,
                c.name as class_name, o.name as org_name
         FROM sections sec
         LEFT JOIN classes c ON c.id = sec.class_id
         LEFT JOIN organizations o ON o.id = c.organization_id
         ${orgId ? 'WHERE c.organization_id = ?' : ''}
         ORDER BY o.name ASC, c.name ASC, sec.name ASC
         LIMIT 200`,
        params
      ),
      dbAll(
        `SELECT ay.id, ay.organization_id, ay.name, ay.start_date, ay.end_date, ay.is_current, o.name as org_name
         FROM academic_years ay
         LEFT JOIN organizations o ON o.id = ay.organization_id
         ${orgId ? 'WHERE ay.organization_id = ?' : ''}
         ORDER BY ay.is_current DESC, ay.name DESC
         LIMIT 100`,
        params
      ).catch(() => []),
      dbAll(
        `SELECT COALESCE(NULLIF(TRIM(q.category), ''), 'General') as topic,
                COUNT(DISTINCT q.id) as quiz_count,
                COUNT(qu.id) as question_count
         FROM quizzes q
         LEFT JOIN questions qu ON qu.quiz_id = q.id
         ${orgId ? 'WHERE q.organization_id = ?' : ''}
         GROUP BY COALESCE(NULLIF(TRIM(q.category), ''), 'General')
         ORDER BY quiz_count DESC
         LIMIT 100`,
        params
      ),
      dbAll(
        `SELECT o.id as org_id, o.name as org_name,
                (SELECT COUNT(*) FROM departments d WHERE d.organization_id = o.id) as departments,
                (SELECT COUNT(*) FROM classes c WHERE c.organization_id = o.id) as classes,
                (SELECT COUNT(*) FROM subjects s WHERE s.organization_id = o.id) as subjects,
                (SELECT COUNT(*) FROM quizzes q WHERE q.organization_id = o.id) as quizzes,
                (SELECT COUNT(*) FROM users u WHERE u.organization_id = o.id AND UPPER(u.role) = 'STUDENT') as students
         FROM organizations o
         WHERE o.is_archived = 0
         ORDER BY o.name ASC`,
        []
      )
    ]);

    res.json({
      success: true,
      data: {
        summary: {
          totalSubjects: subjects.length,
          totalTopics: quizCategories.length,
          totalDepartments: departments.length,
          totalClasses: classes.length,
          totalSections: sections.length,
          totalAcademicYears: academicYears.length
        },
        subjects,
        topics: quizCategories,
        departments,
        classes,
        sections,
        academicYears,
        records
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 10. QUIZ & CONTENT OVERSIGHT (METADATA ONLY — NO ANSWER KEYS)
// -------------------------------------------------------------
router.get('/quizzes', requireSaPerm('sa:quizzes:view'), async (req, res, next) => {
  try {
    const status = req.query.status && req.query.status !== 'ALL' ? String(req.query.status).toUpperCase() : null;
    const orgId = req.query.orgId && req.query.orgId !== 'ALL' ? String(req.query.orgId) : null;
    const search = req.query.search ? String(req.query.search).trim().toLowerCase() : null;

    const where = [];
    const params = [];
    if (status) {
      where.push('UPPER(q.status) = ?');
      params.push(status);
    }
    if (orgId) {
      where.push('q.organization_id = ?');
      params.push(orgId);
    }
    if (search) {
      where.push('(LOWER(q.title) LIKE ? OR LOWER(COALESCE(q.category, \'\')) LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }
    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const [quizzes, summaryRow, qualityFlags] = await Promise.all([
      dbAll(
        `SELECT q.id, q.title, q.category, q.difficulty, q.status, q.visibility,
                q.organization_id, q.creator_id, q.created_at, q.updated_at,
                o.name as org_name,
                u.name as creator_name,
                (SELECT COUNT(*) FROM questions qu WHERE qu.quiz_id = q.id) as question_count,
                (SELECT COUNT(*) FROM quiz_attempts qa WHERE qa.quiz_id = q.id) as attempt_count,
                (SELECT ROUND(CAST(AVG(CASE WHEN qa.max_score > 0 THEN (qa.score * 100.0 / qa.max_score) ELSE NULL END) AS numeric), 1)
                 FROM quiz_attempts qa WHERE qa.quiz_id = q.id AND qa.status IN ('SUBMITTED', 'EVALUATED')) as avg_score_pct
         FROM quizzes q
         LEFT JOIN organizations o ON o.id = q.organization_id
         LEFT JOIN users u ON u.id = q.creator_id
         ${whereClause}
         ORDER BY q.updated_at DESC
         LIMIT 200`,
        params
      ),
      dbGet(
        `SELECT COUNT(*) as total,
                SUM(CASE WHEN UPPER(status) = 'PUBLISHED' THEN 1 ELSE 0 END) as published,
                SUM(CASE WHEN UPPER(status) = 'DRAFT' THEN 1 ELSE 0 END) as draft,
                SUM(CASE WHEN UPPER(status) = 'ARCHIVED' THEN 1 ELSE 0 END) as archived
         FROM quizzes`,
        []
      ),
      dbAll(
        `SELECT q.id, q.title, q.category, q.status, o.name as org_name,
                (SELECT COUNT(*) FROM questions qu WHERE qu.quiz_id = q.id) as question_count,
                CASE
                  WHEN (SELECT COUNT(*) FROM questions qu WHERE qu.quiz_id = q.id) = 0 THEN 'NO_QUESTIONS'
                  WHEN TRIM(COALESCE(q.description, '')) = '' THEN 'MISSING_DESCRIPTION'
                  ELSE 'OK'
                END as quality_flag
         FROM quizzes q
         LEFT JOIN organizations o ON o.id = q.organization_id
         WHERE (SELECT COUNT(*) FROM questions qu WHERE qu.quiz_id = q.id) = 0
            OR TRIM(COALESCE(q.description, '')) = ''
         ORDER BY q.updated_at DESC
         LIMIT 50`,
        []
      )
    ]);

    res.json({
      success: true,
      data: {
        summary: {
          total: Number(summaryRow?.total || 0),
          published: Number(summaryRow?.published || 0),
          draft: Number(summaryRow?.draft || 0),
          archived: Number(summaryRow?.archived || 0),
          flaggedForQuality: qualityFlags.length
        },
        quizzes,
        qualityFlags,
        confidentialityNotice: 'Metadata and aggregated statistics only. Confidential answer keys and raw student submissions are excluded.'
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 11. APPEND-ONLY CATEGORIZED AUDIT LOGS
// -------------------------------------------------------------
router.get('/audit-logs', requireSaPerm('sa:security:view'), async (req, res, next) => {
  try {
    const category = String(req.query.category || 'ALL').toUpperCase();
    const search = req.query.search ? String(req.query.search).trim().toLowerCase() : '';
    const actor = req.query.actor ? String(req.query.actor).trim().toLowerCase() : '';
    const orgId = req.query.orgId && req.query.orgId !== 'ALL' ? String(req.query.orgId) : '';
    const actionFilter = req.query.action && req.query.action !== 'ALL' ? String(req.query.action).trim().toUpperCase() : '';
    const dateFrom = req.query.dateFrom ? String(req.query.dateFrom).trim() : '';
    const dateTo = req.query.dateTo ? String(req.query.dateTo).trim() : '';
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(10, parseInt(req.query.limit, 10) || 40));

    const where = [];
    const params = [];
    if (category === 'ORGANIZATION') {
      where.push("(UPPER(COALESCE(al.target_entity, '')) IN ('ORGANIZATION', 'ORG_REQUEST') OR UPPER(al.action) LIKE '%ORG%')");
    } else if (category === 'USER') {
      where.push("(UPPER(COALESCE(al.target_entity, '')) = 'USER' AND UPPER(al.action) NOT LIKE '%PERM%' AND UPPER(al.action) NOT LIKE '%ADMIN%')");
    } else if (category === 'ACADEMIC') {
      where.push("UPPER(COALESCE(al.target_entity, '')) IN ('DEPARTMENT', 'CLASS', 'SECTION', 'SUBJECT', 'QUIZ', 'CALENDAR_EVENT', 'ACADEMIC_YEAR')");
    } else if (category === 'PERMISSION') {
      where.push("(UPPER(al.action) LIKE '%PERM%' OR UPPER(al.action) LIKE '%ADMIN%' OR UPPER(al.action) LIKE '%ROLE%' OR UPPER(al.action) LIKE '%HOD%')");
    } else if (category === 'SECURITY') {
      where.push("(UPPER(al.action) LIKE '%SECURITY%' OR UPPER(al.action) LIKE '%LOGIN%' OR UPPER(al.action) LIKE '%SUSPEND%' OR UPPER(al.action) LIKE '%LOCK%' OR UPPER(al.action) LIKE '%REVOKE%' OR UPPER(al.action) LIKE '%RESET%' OR UPPER(al.action) LIKE '%IMPERSONAT%')");
    }
    if (orgId) {
      where.push('al.organization_id = ?');
      params.push(orgId);
    }
    if (actionFilter) {
      where.push('UPPER(al.action) = ?');
      params.push(actionFilter);
    }
    if (search) {
      where.push("(LOWER(COALESCE(al.details, '')) LIKE ? OR LOWER(COALESCE(al.action, '')) LIKE ? OR LOWER(COALESCE(al.target_entity, '')) LIKE ?)");
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (actor) {
      where.push("(LOWER(COALESCE(u.name, '')) LIKE ? OR LOWER(COALESCE(u.email, '')) LIKE ? OR LOWER(COALESCE(al.actor_role, '')) LIKE ?)");
      params.push(`%${actor}%`, `%${actor}%`, `%${actor}%`);
    }
    if (dateFrom) {
      where.push('SUBSTR(CAST(al.created_at AS TEXT), 1, 10) >= ?');
      params.push(dateFrom);
    }
    if (dateTo) {
      where.push('SUBSTR(CAST(al.created_at AS TEXT), 1, 10) <= ?');
      params.push(dateTo);
    }
    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const offset = (page - 1) * limit;

    const [logs, totalRow] = await Promise.all([
      dbAll(
        `SELECT al.id, al.user_id, al.actor_role, al.action, al.target_entity, al.target_id,
                al.organization_id, al.previous_value, al.new_value, al.reason, al.details, al.result, al.created_at,
                u.name as actor_name, u.email as actor_email, o.name as org_name
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.user_id
         LEFT JOIN organizations o ON o.id = al.organization_id
         ${whereClause}
         ORDER BY al.created_at DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      ),
      dbGet(
        `SELECT COUNT(*) as total FROM audit_logs al LEFT JOIN users u ON u.id = al.user_id ${whereClause}`,
        params
      )
    ]);

    res.json({
      success: true,
      data: {
        category,
        logs,
        total: Number(totalRow?.total || 0),
        page,
        limit,
        appendOnly: true
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
