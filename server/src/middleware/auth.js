const jwt = require('jsonwebtoken');
const config = require('../config');
const { dbGet } = require('../database');

const ROLE_DEFAULT_PERMISSIONS = {
  STUDENT: [
    'quiz:attempt',
    'live:join',
    'mistake:manage',
    'challenge:create'
  ],
  TEACHER: [
    'quiz:create',
    'quiz:edit',
    'quiz:publish',
    'quiz:delete',
    'question_bank:manage',
    'assignment:create',
    'live:host',
    'challenge:resolve',
    'analytics:teacher_view'
  ],
  EVALUATOR: [
    'evaluation:grade',
    'challenge:resolve',
    'analytics:teacher_view',
    'requests:resolve'
  ],
  HOD: [
    'analytics:org_view',
    'analytics:dept_view',
    'enrollment:approve',
    'oversight:view'
  ],
  SUPPORT: [
    'support:tickets',
    'support:user_lookup',
    'support:org_lookup',
    'support:escalate'
  ],
  ORG_ADMIN: [
    'quiz:create',
    'quiz:edit',
    'quiz:publish',
    'quiz:delete',
    'question_bank:manage',
    'assignment:create',
    'live:host',
    'challenge:resolve',
    'analytics:teacher_view',
    'enrollment:approve',
    'teacher:approve',
    'teacher:assign',
    'org:structure_manage',
    'org:users_view',
    'org:permissions_manage',
    'analytics:org_view',
    'org:students:view',
    'org:students:manage',
    'org:students:invite',
    'org:teachers:request',
    'org:teachers:approve',
    'org:admins:request',
    'org:structure:manage',
    'org:assessments:create',
    'org:assessments:edit',
    'org:assessments:publish',
    'org:assessments:manage',
    'org:submissions:view',
    'org:submissions:export',
    'org:results:view',
    'org:results:export',
    'org:reports:export',
    'org:announcements:manage',
    'org:settings:manage',
    'org:permissions:manage',
    'org:audit:view',
    'org:calendar:view',
    'org:calendar:manage'
  ],
  SUPER_ADMIN: ['*']
};

const DELEGATABLE_ORG_PERMISSIONS = [
  'quiz:create',
  'quiz:edit',
  'quiz:publish',
  'quiz:delete',
  'question_bank:manage',
  'assignment:create',
  'live:host',
  'challenge:resolve',
  'enrollment:approve',
  'analytics:org_view'
];

function parseUserPermissions(raw) {
  if (Array.isArray(raw)) return raw.filter(p => typeof p === 'string');
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(p => typeof p === 'string') : [];
  } catch {
    return [];
  }
}

function getEffectivePermissions(role, customPermissions = []) {
  const normalized = normalizeRole(role);
  const defaults = ROLE_DEFAULT_PERMISSIONS[normalized] || ROLE_DEFAULT_PERMISSIONS.STUDENT;
  const custom = parseUserPermissions(customPermissions);
  return Array.from(new Set([...defaults, ...custom]));
}

function normalizeRole(role) {
  if (!role) return 'STUDENT';
  const r = role.toUpperCase();
  if (r === 'LEARNER') return 'STUDENT';
  if (r === 'CREATOR') return 'TEACHER';
  if (r === 'ADMIN') return 'SUPER_ADMIN';
  return r;
}

function signAccessToken(payload) {
  const normalized = {
    ...payload,
    role: payload.role ? normalizeRole(payload.role) : 'STUDENT'
  };
  return jwt.sign(normalized, config.jwt.accessSecret, {
    expiresIn: config.jwt.accessExpiresIn
  });
}

function signRefreshToken(payload) {
  return jwt.sign(payload, config.jwt.refreshSecret, {
    expiresIn: config.jwt.refreshExpiresIn
  });
}

function verifyAccessToken(token) {
  try {
    return { valid: true, decoded: jwt.verify(token, config.jwt.accessSecret) };
  } catch (err) {
    return { valid: false, error: err.message };
  }
}

function verifyRefreshToken(token) {
  try {
    return { valid: true, decoded: jwt.verify(token, config.jwt.refreshSecret) };
  } catch (err) {
    return { valid: false, error: err.message };
  }
}

// Authentication Middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'ERR_UNAUTHORIZED',
        message: 'Authentication token required'
      }
    });
  }

  const result = verifyAccessToken(token);
  if (!result.valid) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'ERR_TOKEN_EXPIRED_OR_INVALID',
        message: 'Invalid or expired session token'
      }
    });
  }

  req.user = result.decoded;
  if (req.user && req.user.role) {
    req.user.normalizedRole = normalizeRole(req.user.role);
  }
  if (req.user) {
    req.user.workspaceType = (req.user.workspaceType || 'INSTITUTIONAL').toUpperCase();
    req.user.organizationId = req.user.organizationId || null;
    req.user.isHOD = Boolean(req.user.isHOD || normalizeRole(req.user.role) === 'HOD');
    req.user.hodDepartmentId = req.user.hodDepartmentId || null;
    req.user.isMasterAdmin = Boolean(req.user.isMasterAdmin);
    req.user.impersonationSessionId = req.user.impersonationSessionId || null;
  }
  next();
}

function requireWorkspace(...allowedWorkspaces) {
  const allowed = allowedWorkspaces.flat().map(w => String(w).toUpperCase());
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, error: { code: 'ERR_UNAUTHORIZED', message: 'Authentication required' } });
    }
    const ws = (req.user.workspaceType || 'INSTITUTIONAL').toUpperCase();
    if (!allowed.includes(ws)) {
      return res.status(403).json({
        success: false,
        error: { code: 'ERR_WORKSPACE_FORBIDDEN', message: `This operation is not available in ${ws} workspace.` }
      });
    }
    next();
  };
}

// Role-Based Authorization Guard Middleware
function requireRole(...allowedRoles) {
  const roles = allowedRoles.flat();

  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'ERR_UNAUTHORIZED', message: 'Authentication required' }
      });
    }

    const userRole = (req.user.role || '').toUpperCase();
    const userNormalized = normalizeRole(userRole);

    // SUPER_ADMIN (or ADMIN) has universal access
    if (userNormalized === 'SUPER_ADMIN' || userRole === 'ADMIN') {
      return next();
    }

    const normalizedAllowed = roles.map(r => normalizeRole(r));
    const rawAllowed = roles.map(r => r.toUpperCase());

    const isAuthorized = normalizedAllowed.includes(userNormalized) || 
                         rawAllowed.includes(userRole) || 
                         normalizedAllowed.includes(userRole) ||
                         (req.user.isHOD && rawAllowed.includes('HOD'));

    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ERR_FORBIDDEN',
          message: `Access denied. Requires one of roles: [${allowedRoles.join(', ')}]`
        }
      });
    }

    next();
  };
}

// Capability-Based Authorization Guard Middleware
function requirePermission(...requiredPerms) {
  const perms = requiredPerms.flat();

  return async (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'ERR_UNAUTHORIZED', message: 'Authentication required' }
      });
    }

    try {
      const dbUser = await dbGet(`SELECT role, permissions FROM users WHERE id = ?`, [req.user.id]);
      const role = normalizeRole(dbUser?.role || req.user.role);
      const effective = getEffectivePermissions(role, dbUser?.permissions ?? req.user.permissions);

      if (role === 'SUPER_ADMIN' || effective.includes('*')) {
        req.user.effectivePermissions = effective;
        return next();
      }

      const hasAny = perms.some(p => effective.includes(p));
      if (!hasAny) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'ERR_FORBIDDEN',
            message: `Access denied. Requires permission: [${perms.join(', ')}]`
          }
        });
      }

      req.user.effectivePermissions = effective;
      next();
    } catch (err) {
      next(err);
    }
  };
}

function requireMasterAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, error: { code: 'ERR_UNAUTHORIZED', message: 'Authentication required' } });
  }
  const norm = normalizeRole(req.user.role);
  if (norm !== 'SUPER_ADMIN' || !req.user.isMasterAdmin) {
    return res.status(403).json({
      success: false,
      error: { code: 'ERR_MASTER_REQUIRED', message: 'This operation is restricted exclusively to the Master Super Admin.' }
    });
  }
  next();
}

module.exports = {
  normalizeRole,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  authenticateToken,
  requireRole,
  requirePermission,
  requireWorkspace,
  requireMasterAdmin,
  getEffectivePermissions,
  parseUserPermissions,
  ROLE_DEFAULT_PERMISSIONS,
  DELEGATABLE_ORG_PERMISSIONS
};
