const express = require('express');
const crypto = require('crypto');
const { dbGet, dbAll, dbRun } = require('../database');
const { authenticateToken, normalizeRole } = require('../middleware/auth');

const router = express.Router();

// -------------------------------------------------------------
// GET /api/v1/notifications - List user's notifications + scoped announcements
// -------------------------------------------------------------
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { limit = 50 } = req.query;
    const lim = Math.min(100, parseInt(limit, 10) || 50);

    const personal = await dbAll(
      `SELECT id, user_id, title, message, type, link_url, is_read, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT ?`,
      [userId, lim]
    );

    const wsScope = (req.user.workspaceType || 'INSTITUTIONAL').toUpperCase();
    const orgId = req.user.organizationId || '';
    const role = normalizeRole(req.user.role);

    let announcements = [];
    if (wsScope === 'INDIVIDUAL') {
      announcements = await dbAll(
        `SELECT a.id, a.title, a.body as message, a.created_at, u.name as author_name
         FROM announcements a
         LEFT JOIN users u ON a.author_id = u.id
         WHERE a.is_global = 1
         ORDER BY a.created_at DESC LIMIT 20`
      );
    } else {
      announcements = await dbAll(
        `SELECT a.id, a.title, a.body as message, a.created_at, a.audience_role, u.name as author_name
         FROM announcements a
         LEFT JOIN users u ON a.author_id = u.id
         WHERE (a.is_global = 1 OR a.organization_id = ?)
           AND (a.audience_role = 'ALL' OR a.audience_role = ? OR ? IN ('SUPER_ADMIN', 'ORG_ADMIN'))
         ORDER BY a.created_at DESC LIMIT 20`,
        [orgId, role, role]
      );
    }

    const mappedAnnouncements = announcements.map(a => ({
      id: `ann:${a.id}`,
      user_id: userId,
      title: `Notice: ${a.title}`,
      message: a.author_name ? `${a.message} — ${a.author_name}` : a.message,
      type: 'ANNOUNCEMENT',
      link_url: '/#notifications',
      is_read: 1,
      isAnnouncement: true,
      created_at: a.created_at
    }));

    const combined = [...personal, ...mappedAnnouncements]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, lim);

    const unreadRow = await dbGet(
      `SELECT COUNT(*) as unread_count FROM notifications WHERE user_id = ? AND is_read = 0`,
      [userId]
    );

    res.json({
      success: true,
      data: {
        notifications: combined,
        unreadCount: unreadRow?.unread_count || 0
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/notifications/broadcast - Send institutional/global notice as notifications
// -------------------------------------------------------------
router.post('/broadcast', authenticateToken, async (req, res, next) => {
  try {
    const role = normalizeRole(req.user.role);
    const canBroadcast = ['ORG_ADMIN', 'SUPER_ADMIN', 'ADMIN'].includes(role) || Boolean(req.user.isHOD);
    if (!canBroadcast) {
      return res.status(403).json({ success: false, error: { message: 'Only administrators or HODs can broadcast notices.' } });
    }

    const { title, message, audienceRole = 'ALL', isGlobal = false } = req.body || {};
    if (!title || !title.trim() || !message || !message.trim()) {
      return res.status(400).json({ success: false, error: { message: 'Title and message are required.' } });
    }

    const allowGlobal = role === 'SUPER_ADMIN' && Boolean(isGlobal);
    const orgId = allowGlobal ? null : (req.user.organizationId || null);
    const cleanAudience = String(audienceRole || 'ALL').toUpperCase();
    const annId = crypto.randomUUID();

    await dbRun(
      `INSERT INTO announcements (id, organization_id, author_id, title, body, audience_role, is_global)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [annId, orgId, req.user.id, title.trim(), message.trim(), cleanAudience, allowGlobal ? 1 : 0]
    );

    // Fan out personal notification rows to matching active users
    let recipients = [];
    if (allowGlobal) {
      recipients = await dbAll(`SELECT id FROM users WHERE approval_status = 'APPROVED'`);
    } else if (orgId) {
      if (cleanAudience === 'ALL') {
        recipients = await dbAll(`SELECT id FROM users WHERE organization_id = ? AND approval_status = 'APPROVED'`, [orgId]);
      } else {
        recipients = await dbAll(
          `SELECT id FROM users WHERE organization_id = ? AND UPPER(role) = ? AND approval_status = 'APPROVED'`,
          [orgId, cleanAudience]
        );
      }
    }

    for (const r of recipients) {
      await dbRun(
        `INSERT INTO notifications (id, user_id, title, message, type, link_url, is_read)
         VALUES (?, ?, ?, ?, 'INFO', '/#notifications', 0)`,
        [crypto.randomUUID(), r.id, title.trim(), message.trim()]
      );
    }

    res.status(201).json({
      success: true,
      data: { id: annId, recipientCount: recipients.length, message: 'Notification sent.' }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// PATCH or PUT /api/v1/notifications/:id/read - Mark single as read
// -------------------------------------------------------------
router.patch('/:id/read', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    if (id.startsWith('ann:')) {
      const unreadRow = await dbGet(
        `SELECT COUNT(*) as unread_count FROM notifications WHERE user_id = ? AND is_read = 0`,
        [userId]
      );
      return res.json({ success: true, data: { id, is_read: 1, unreadCount: unreadRow?.unread_count || 0 } });
    }

    const existing = await dbGet(`SELECT id FROM notifications WHERE id = ? AND user_id = ?`, [id, userId]);
    if (!existing) {
      return res.status(404).json({ success: false, error: { message: 'Notification not found' } });
    }

    await dbRun(`UPDATE notifications SET is_read = 1 WHERE id = ?`, [id]);

    const unreadRow = await dbGet(
      `SELECT COUNT(*) as unread_count FROM notifications WHERE user_id = ? AND is_read = 0`,
      [userId]
    );

    res.json({
      success: true,
      data: {
        id,
        is_read: 1,
        unreadCount: unreadRow?.unread_count || 0
      }
    });
  } catch (err) {
    next(err);
  }
});

router.put('/:id/read', authenticateToken, async (req, res, next) => {
  req.method = 'PATCH';
  router.handle(req, res, next);
});

// -------------------------------------------------------------
// POST /api/v1/notifications/read-all - Mark all as read
// -------------------------------------------------------------
router.post('/read-all', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    await dbRun(`UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0`, [userId]);

    res.json({
      success: true,
      data: { message: 'All notifications marked as read', unreadCount: 0 }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// DELETE /api/v1/notifications/:id - Delete single notification
// -------------------------------------------------------------
router.delete('/:id', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    await dbRun(`DELETE FROM notifications WHERE id = ? AND user_id = ?`, [id, userId]);

    const unreadRow = await dbGet(
      `SELECT COUNT(*) as unread_count FROM notifications WHERE user_id = ? AND is_read = 0`,
      [userId]
    );

    res.json({
      success: true,
      data: { message: 'Notification deleted', unreadCount: unreadRow?.unread_count || 0 }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// POST /api/v1/notifications/report-error - Report page error to admins (Aggregated)
// -------------------------------------------------------------
const errorReportTracker = new Map();

router.post('/report-error', async (req, res, next) => {
  try {
    const { route = 'unknown', errorMessage = 'Rendering error', errorStack } = req.body || {};
    const reporter = req.headers.authorization ? 'Authenticated User' : 'Visitor/Student';
    
    const cleanRoute = String(route).replace(/[^a-zA-Z0-9_-]/g, '').trim() || 'unknown';
    const cleanMsg = String(errorMessage).slice(0, 200).trim();
    const aggregateKey = `${cleanRoute}::${cleanMsg}`;
    
    const count = (errorReportTracker.get(aggregateKey) || 0) + 1;
    errorReportTracker.set(aggregateKey, count);

    // Fetch all platform & institutional admins
    const admins = await dbAll(`SELECT id FROM users WHERE role IN ('SUPER_ADMIN', 'ORG_ADMIN', 'ADMIN')`);
    
    if (admins.length > 0) {
      const crypto = require('crypto');
      const title = `⚠️ Page Error: #${cleanRoute}`;
      const msg = `"${cleanMsg}" encountered on #${cleanRoute}. (Reported ${count} time${count > 1 ? 's' : ''} by users)`;
      const linkUrl = `/#${cleanRoute}`;

      for (const admin of admins) {
        // Check for existing unread error notification for this route
        const existing = await dbGet(
          `SELECT id FROM notifications WHERE user_id = ? AND title = ? AND is_read = 0`,
          [admin.id, title]
        );

        if (existing) {
          // Update the existing notification message with incremented count (avoids spamming admins)
          await dbRun(
            `UPDATE notifications SET message = ?, created_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [msg, existing.id]
          );
        } else {
          // Insert a fresh notification
          await dbRun(
            `INSERT INTO notifications (id, user_id, title, message, type, link_url, is_read) VALUES (?, ?, ?, ?, 'ACTION_REQUIRED', ?, 0)`,
            [crypto.randomUUID(), admin.id, title, msg, linkUrl]
          );
        }
      }
    }

    return res.json({
      success: true,
      data: {
        count,
        message: 'Error reported to admin successfully. Thank you for reporting this issue.'
      }
    });
  } catch (err) {
    console.error('[ErrorReport] Failed to record error report:', err);
    return res.status(500).json({ success: false, error: { message: 'Failed to process error report' } });
  }
});

// -------------------------------------------------------------
// DELETE /api/v1/notifications - Clear all read notifications
// -------------------------------------------------------------
router.delete('/', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    await dbRun(`DELETE FROM notifications WHERE user_id = ? AND is_read = 1`, [userId]);

    res.json({
      success: true,
      data: { message: 'Cleared read notifications' }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
