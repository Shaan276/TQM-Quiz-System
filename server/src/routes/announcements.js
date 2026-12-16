const express = require('express');
const crypto = require('crypto');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticateToken, requireRole, normalizeRole } = require('../middleware/auth');

const router = express.Router();

// GET /api/v1/announcements - Workspace & institution-scoped announcements
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const wsScope = (req.user.workspaceType || 'INSTITUTIONAL').toUpperCase();
    const orgId = req.user.organizationId || null;
    const role = normalizeRole(req.user.role);

    if (wsScope === 'INDIVIDUAL') {
      // Individual accounts only see global platform announcements (never college-specific ones)
      const rows = await dbAll(
        `SELECT a.*, u.name as author_name
         FROM announcements a
         JOIN users u ON a.author_id = u.id
         WHERE a.is_global = 1
         ORDER BY a.created_at DESC LIMIT 30`
      );
      return res.json({ success: true, data: { announcements: rows } });
    }

    const rows = await dbAll(
      `SELECT a.*, u.name as author_name, o.name as organization_name
       FROM announcements a
       JOIN users u ON a.author_id = u.id
       LEFT JOIN organizations o ON a.organization_id = o.id
       WHERE (a.is_global = 1 OR a.organization_id = ?)
         AND (a.audience_role = 'ALL' OR a.audience_role = ? OR ? IN ('SUPER_ADMIN', 'ORG_ADMIN'))
       ORDER BY a.created_at DESC LIMIT 50`,
      [orgId || '', role, role]
    );

    res.json({ success: true, data: { announcements: rows } });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/announcements - Create institution or global announcement
router.post('/', authenticateToken, requireRole(['ORG_ADMIN', 'HOD', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const { title, body, audienceRole = 'ALL', isGlobal = false } = req.body || {};
    if (!title || !title.trim() || !body || !body.trim()) {
      return res.status(400).json({ success: false, error: { message: 'Title and announcement body are required' } });
    }

    const role = normalizeRole(req.user.role);
    const allowGlobal = role === 'SUPER_ADMIN' && !!isGlobal;
    const orgId = allowGlobal ? null : (req.user.organizationId || null);

    const id = crypto.randomUUID();
    await dbRun(
      `INSERT INTO announcements (id, organization_id, author_id, title, body, audience_role, is_global)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, orgId, req.user.id, title.trim(), body.trim(), String(audienceRole || 'ALL').toUpperCase(), allowGlobal ? 1 : 0]
    );

    res.status(201).json({ success: true, data: { id, message: 'Announcement published.' } });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/announcements/:id
router.delete('/:id', authenticateToken, requireRole(['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN']), async (req, res, next) => {
  try {
    const role = normalizeRole(req.user.role);
    const row = await dbGet(`SELECT * FROM announcements WHERE id = ?`, [req.params.id]);
    if (!row) return res.status(404).json({ success: false, error: { message: 'Announcement not found' } });
    if (role !== 'SUPER_ADMIN' && row.organization_id !== req.user.organizationId) {
      return res.status(403).json({ success: false, error: { message: 'Cannot delete another organization announcement' } });
    }
    await dbRun(`DELETE FROM announcements WHERE id = ?`, [req.params.id]);
    res.json({ success: true, data: { message: 'Announcement deleted.' } });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
