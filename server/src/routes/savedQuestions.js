const express = require('express');
const crypto = require('crypto');
const { dbAll, dbGet, dbRun } = require('../database');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// GET /api/v1/saved-questions - Workspace-scoped bookmarks
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const wsScope = (req.user.workspaceType || 'INSTITUTIONAL').toUpperCase() === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'INSTITUTIONAL';
    const orgId = wsScope === 'INDIVIDUAL' ? null : (req.user.organizationId || null);

    const { subject = '', search = '' } = req.query;
    const params = [userId, wsScope];
    let where = `user_id = ? AND workspace_scope = ?`;
    if (orgId) {
      where += ` AND (organization_id = ? OR organization_id IS NULL)`;
      params.push(orgId);
    } else {
      where += ` AND organization_id IS NULL`;
    }
    if (subject.trim()) {
      where += ` AND subject = ?`;
      params.push(subject.trim());
    }
    if (search.trim()) {
      where += ` AND (question_text LIKE ? OR notes LIKE ? OR topic LIKE ?)`;
      params.push(`%${search.trim()}%`, `%${search.trim()}%`, `%${search.trim()}%`);
    }

    const items = await dbAll(
      `SELECT * FROM saved_questions WHERE ${where} ORDER BY created_at DESC LIMIT 100`,
      params
    );

    res.json({ success: true, data: { savedQuestions: items } });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/saved-questions - Bookmark a question inside the active workspace
router.post('/', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const wsScope = (req.user.workspaceType || 'INSTITUTIONAL').toUpperCase() === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'INSTITUTIONAL';
    const orgId = wsScope === 'INDIVIDUAL' ? null : (req.user.organizationId || null);
    const {
      questionId = null,
      quizId = null,
      subject = 'General',
      topic = null,
      questionText,
      questionType = 'MCQ_SINGLE',
      notes = ''
    } = req.body || {};

    if (!questionText || !String(questionText).trim()) {
      return res.status(400).json({ success: false, error: { message: 'questionText is required' } });
    }

    const existing = questionId
      ? await dbGet(
          `SELECT id FROM saved_questions WHERE user_id = ? AND workspace_scope = ? AND question_id = ?`,
          [userId, wsScope, questionId]
        )
      : null;

    if (existing) {
      await dbRun(`UPDATE saved_questions SET notes = ? WHERE id = ?`, [String(notes || ''), existing.id]);
      return res.json({ success: true, data: { id: existing.id, alreadySaved: true } });
    }

    const id = crypto.randomUUID();
    await dbRun(
      `INSERT INTO saved_questions (id, user_id, workspace_scope, organization_id, question_id, quiz_id, subject, topic, question_text, question_type, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, userId, wsScope, orgId, questionId, quizId, subject, topic, String(questionText).trim(), questionType, String(notes || '')]
    );

    res.status(201).json({ success: true, data: { id, message: 'Question saved to workspace bookmarks.' } });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/saved-questions/:id
router.delete('/:id', authenticateToken, async (req, res, next) => {
  try {
    const wsScope = (req.user.workspaceType || 'INSTITUTIONAL').toUpperCase() === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'INSTITUTIONAL';
    const existing = await dbGet(
      `SELECT id FROM saved_questions WHERE id = ? AND user_id = ? AND workspace_scope = ?`,
      [req.params.id, req.user.id, wsScope]
    );
    if (!existing) {
      return res.status(404).json({ success: false, error: { message: 'Saved question not found' } });
    }
    await dbRun(`DELETE FROM saved_questions WHERE id = ?`, [req.params.id]);
    res.json({ success: true, data: { message: 'Bookmark removed.' } });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
