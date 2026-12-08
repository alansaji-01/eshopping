const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

const VALID_ROLES = ['admin', 'sales', 'user'];

router.use(authenticate, authorize('admin'));

router.get('/users', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      'SELECT id, name, email, role, created_at FROM users ORDER BY created_at DESC, id DESC'
    );
    return res.json({ users: rows });
  } catch (error) {
    return next(error);
  }
});

router.patch('/users/:id/role', async (req, res, next) => {
  try {
    const targetId = Number(req.params.id);
    const { role } = req.body || {};

    if (!Number.isInteger(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({
        error: `Invalid role. Must be one of: ${VALID_ROLES.join(', ')}.`,
      });
    }
    if (targetId === req.user.id && role !== 'admin') {
      return res.status(400).json({ error: 'You cannot demote your own admin account.' });
    }

    const updated = await db.queryOne(
      'UPDATE users SET role = $1 WHERE id = $2 RETURNING id, name, email, role, created_at',
      [role, targetId]
    );
    if (!updated) {
      return res.status(404).json({ error: 'User not found.' });
    }

    return res.json({ user: updated });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
