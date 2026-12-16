const express = require('express');
const { dbGet, dbRun, dbAll } = require('../database');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// -------------------------------------------------------------
// 1. GET /api/v1/mistakes - List learner's logged mistakes
// -------------------------------------------------------------
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const {
      page = 1,
      limit = 20,
      subject = '',
      quizTitle = '',
      questionType = '',
      isResolved = '', // '0', '1', or empty for all
      search = ''
    } = req.query;

    const offset = (Math.max(1, parseInt(page)) - 1) * parseInt(limit);
    let whereClauses = [`mn.user_id = ?`];
    const params = [userId];

    if (subject.trim()) {
      whereClauses.push(`mn.subject = ?`);
      params.push(subject.trim());
    }

    if (quizTitle.trim()) {
      whereClauses.push(`mn.quiz_title = ?`);
      params.push(quizTitle.trim());
    }

    if (questionType.trim()) {
      whereClauses.push(`mn.question_type = ?`);
      params.push(questionType.trim());
    }

    if (isResolved !== '' && isResolved !== undefined) {
      whereClauses.push(`mn.is_resolved = ?`);
      params.push(parseInt(isResolved) === 1 ? 1 : 0);
    }

    if (search.trim()) {
      whereClauses.push(`(mn.question_text LIKE ? OR mn.quiz_title LIKE ? OR mn.explanation LIKE ?)`);
      params.push(`%${search.trim()}%`, `%${search.trim()}%`, `%${search.trim()}%`);
    }

    const whereSQL = `WHERE ${whereClauses.join(' AND ')}`;

    const countRow = await dbGet(`SELECT COUNT(*) as total FROM mistake_notebook mn ${whereSQL}`, params);
    const total = countRow?.total || 0;

    const mistakes = await dbAll(
      `SELECT mn.*, q.result_visibility, q.results_published_at, q.end_at as quiz_end_at
       FROM mistake_notebook mn
       LEFT JOIN quizzes q ON mn.quiz_id = q.id
       ${whereSQL} 
       ORDER BY mn.is_resolved ASC, mn.mistake_count DESC, mn.created_at DESC 
       LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );

    const now = new Date();
    const safeMistakes = mistakes.map((m) => {
      const released =
        !m.quiz_id ||
        !m.result_visibility ||
        m.result_visibility === 'IMMEDIATE' ||
        (m.result_visibility === 'MANUAL' && !!m.results_published_at) ||
        (m.result_visibility === 'AFTER_DUE_DATE' && m.quiz_end_at && new Date(m.quiz_end_at) <= now);

      return {
        ...m,
        answersReleased: released,
        correct_answer: released ? m.correct_answer : null,
        explanation: released ? m.explanation : 'Answer key and explanation will appear once results are published.'
      };
    });

    res.json({
      success: true,
      data: {
        mistakes: safeMistakes,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          totalPages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 2. GET /api/v1/mistakes/stats - Mistake Notebook summary
// -------------------------------------------------------------
router.get('/stats', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;

    const totalRow = await dbGet(`SELECT COUNT(*) as count FROM mistake_notebook WHERE user_id = ?`, [userId]);
    const unresolvedRow = await dbGet(`SELECT COUNT(*) as count FROM mistake_notebook WHERE user_id = ? AND is_resolved = 0`, [userId]);
    const resolvedRow = await dbGet(`SELECT COUNT(*) as count FROM mistake_notebook WHERE user_id = ? AND is_resolved = 1`, [userId]);

    const subjectBreakdown = await dbAll(
      `SELECT subject, COUNT(*) as count 
       FROM mistake_notebook 
       WHERE user_id = ? 
       GROUP BY subject 
       ORDER BY count DESC`,
      [userId]
    );

    const quizBreakdown = await dbAll(
      `SELECT quiz_title, COUNT(*) as count
       FROM mistake_notebook
       WHERE user_id = ? AND quiz_title IS NOT NULL AND quiz_title != ''
       GROUP BY quiz_title
       ORDER BY count DESC`,
      [userId]
    );

    res.json({
      success: true,
      data: {
        totalMistakes: totalRow?.count || 0,
        unresolvedCount: unresolvedRow?.count || 0,
        resolvedCount: resolvedRow?.count || 0,
        subjectBreakdown,
        quizBreakdown
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 3. PATCH /api/v1/mistakes/:id/resolve - Toggle resolution state
// -------------------------------------------------------------
router.patch('/:id/resolve', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;
    const { isResolved } = req.body;

    const mistake = await dbGet(`SELECT * FROM mistake_notebook WHERE id = ? AND user_id = ?`, [id, userId]);
    if (!mistake) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Mistake notebook item not found' }
      });
    }

    const newResolvedState = isResolved !== undefined
      ? (isResolved ? 1 : 0)
      : (mistake.is_resolved === 1 ? 0 : 1);

    await dbRun(
      `UPDATE mistake_notebook SET is_resolved = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [newResolvedState, id]
    );

    res.json({
      success: true,
      data: {
        id,
        isResolved: newResolvedState === 1,
        message: newResolvedState === 1 ? 'Marked as resolved' : 'Marked as pending review'
      }
    });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------------------
// 4. DELETE /api/v1/mistakes/:id - Remove item from notebook
// -------------------------------------------------------------
router.delete('/:id', authenticateToken, async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const mistake = await dbGet(`SELECT id FROM mistake_notebook WHERE id = ? AND user_id = ?`, [id, userId]);
    if (!mistake) {
      return res.status(404).json({
        success: false,
        error: { code: 'ERR_NOT_FOUND', message: 'Mistake notebook item not found' }
      });
    }

    await dbRun(`DELETE FROM mistake_notebook WHERE id = ?`, [id]);

    res.json({
      success: true,
      data: { message: 'Item removed from Mistake Notebook' }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;