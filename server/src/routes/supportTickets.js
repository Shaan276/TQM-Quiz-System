const express = require('express');
const crypto = require('crypto');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticateToken, requireRole, normalizeRole } = require('../middleware/auth');

const router = express.Router();

// POST /api/v1/support-tickets - Any authenticated user submits a technical/account ticket
router.post('/', authenticateToken, async (req, res, next) => {
  try {
    const { category = 'TECHNICAL', priority = 'MEDIUM', subject, description } = req.body || {};
    if (!subject || !subject.trim() || !description || !description.trim()) {
      return res.status(400).json({ success: false, error: { message: 'Subject and description are required' } });
    }

    const validCat = ['REGISTRATION', 'LOGIN', 'SUBMISSION', 'PIN_JOIN', 'ACCOUNT_LINK', 'COLLEGE_REQUEST', 'BUG', 'TECHNICAL'].includes(category.toUpperCase())
      ? category.toUpperCase()
      : 'TECHNICAL';
    const validPri = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(priority.toUpperCase())
      ? priority.toUpperCase()
      : 'MEDIUM';

    const wsScope = (req.user.workspaceType || 'INSTITUTIONAL').toUpperCase();
    const orgId = wsScope === 'INDIVIDUAL' ? null : (req.user.organizationId || null);

    const id = crypto.randomUUID();
    await dbRun(
      `INSERT INTO support_tickets (id, requester_id, organization_id, workspace_scope, category, priority, status, subject, description)
       VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?)`,
      [id, req.user.id, orgId, wsScope, validCat, validPri, subject.trim(), description.trim()]
    );

    res.status(201).json({ success: true, data: { id, message: 'Support ticket submitted.' } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/support-tickets - Support/SuperAdmin sees tickets; others see their own tickets
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const role = normalizeRole(req.user.role);
    const isStaff = ['SUPPORT', 'SUPER_ADMIN', 'ORG_ADMIN'].includes(role);
    const { status = '', assignedToMe = '' } = req.query;

    const params = [];
    let where = [];

    if (!isStaff) {
      where.push(`t.requester_id = ?`);
      params.push(req.user.id);
    } else if (role === 'ORG_ADMIN' && req.user.organizationId) {
      where.push(`t.organization_id = ?`);
      params.push(req.user.organizationId);
    }

    if (status && ['OPEN', 'IN_PROGRESS', 'ESCALATED', 'RESOLVED', 'CLOSED'].includes(status.toUpperCase())) {
      where.push(`t.status = ?`);
      params.push(status.toUpperCase());
    }
    if (assignedToMe === 'true') {
      where.push(`t.assigned_to = ?`);
      params.push(req.user.id);
    }

    const whereSQL = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const tickets = await dbAll(
      `SELECT t.*, u.name as requester_name, u.email as requester_email, u.role as requester_role,
              a.name as assignee_name, o.name as organization_name
       FROM support_tickets t
       JOIN users u ON t.requester_id = u.id
       LEFT JOIN users a ON t.assigned_to = a.id
       LEFT JOIN organizations o ON t.organization_id = o.id
       ${whereSQL}
       ORDER BY CASE t.status WHEN 'ESCALATED' THEN 0 WHEN 'OPEN' THEN 1 WHEN 'IN_PROGRESS' THEN 2 ELSE 3 END, t.created_at DESC
       LIMIT 100`,
      params
    );

    res.json({ success: true, data: { tickets } });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/support-tickets/:id - Support/Admin updates status, assignment, escalation, or resolution notes
// Note: Support NEVER modifies assessment marks or confidential quiz answers.
router.patch('/:id', authenticateToken, requireRole(['SUPPORT', 'SUPER_ADMIN', 'ORG_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { status, assignToMe, resolutionNotes, escalatedToAdmin } = req.body || {};
    const ticket = await dbGet(`SELECT * FROM support_tickets WHERE id = ?`, [req.params.id]);
    if (!ticket) {
      return res.status(404).json({ success: false, error: { message: 'Ticket not found' } });
    }

    const nextStatus = status && ['OPEN', 'IN_PROGRESS', 'ESCALATED', 'RESOLVED', 'CLOSED'].includes(status.toUpperCase())
      ? status.toUpperCase()
      : (escalatedToAdmin ? 'ESCALATED' : ticket.status);
    const nextAssignee = assignToMe ? req.user.id : ticket.assigned_to;
    const nextNotes = resolutionNotes !== undefined ? String(resolutionNotes) : ticket.resolution_notes;
    const nextEscalated = escalatedToAdmin !== undefined ? (escalatedToAdmin ? 1 : 0) : ticket.escalated_to_admin;

    await dbRun(
      `UPDATE support_tickets
       SET status = ?, assigned_to = ?, resolution_notes = ?, escalated_to_admin = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [nextStatus, nextAssignee, nextNotes, nextEscalated, ticket.id]
    );

    res.json({ success: true, data: { message: 'Support ticket updated.', status: nextStatus } });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/support-tickets/lookup/users - Support metadata-only user lookup (no passwords, no exam keys)
router.get('/lookup/users', authenticateToken, requireRole(['SUPPORT', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { q = '' } = req.query;
    const term = `%${String(q).trim()}%`;
    const users = await dbAll(
      `SELECT u.id, u.name, u.email, u.role, u.account_type, u.approval_status, u.is_verified,
              u.organization_id, o.name as organization_name, u.created_at
       FROM users u
       LEFT JOIN organizations o ON u.organization_id = o.id
       WHERE u.name LIKE ? OR u.email LIKE ?
       ORDER BY u.created_at DESC
       LIMIT 30`,
      [term, term]
    );
    res.json({ success: true, data: { users } });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
