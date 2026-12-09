const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { authenticate, signToken } = require('../middleware/auth');
const { createRateLimit } = require('../middleware/rateLimit');

const router = express.Router();
router.use('/login', createRateLimit({ windowMs: 15 * 60 * 1000, max: 20 }));
router.use('/register', createRateLimit({ windowMs: 60 * 60 * 1000, max: 10 }));

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    created_at: user.created_at,
  };
}

router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};

    if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 120) {
      return res.status(400).json({ error: 'Name must be between 2 and 120 characters.' });
    }
    if (
      !email ||
      typeof email !== 'string' ||
      email.trim().length > 255 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (
      !password ||
      typeof password !== 'string' ||
      password.length < 8 ||
      Buffer.byteLength(password, 'utf8') > 72
    ) {
      return res.status(400).json({ error: 'Password must be at least 8 characters and at most 72 bytes.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await db.queryOne('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    // Public registration always creates a standard 'user' account to prevent privilege escalation.
    const created = await db.queryOne(
      'INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id, name, email, role, created_at',
      [name.trim(), normalizedEmail, passwordHash, 'user']
    );

    const token = signToken(created);
    return res.status(201).json({
      token,
      user: sanitizeUser(created),
    });
  } catch (error) {
    if (String(error.code || '').includes('UNIQUE') || error.code === '23505') {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    return next(error);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (
      typeof email !== 'string' ||
      email.length > 255 ||
      typeof password !== 'string' ||
      Buffer.byteLength(password, 'utf8') > 72
    ) {
      return res.status(400).json({ error: 'A valid email and password are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await db.queryOne(
      'SELECT id, name, email, password_hash, role, created_at FROM users WHERE email = $1',
      [normalizedEmail]
    );

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const isMatch = await bcrypt.compare(String(password), user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signToken(user);
    return res.json({
      token,
      user: sanitizeUser(user),
    });
  } catch (error) {
    return next(error);
  }
});

router.get('/me', authenticate, (req, res) => {
  return res.json({ user: sanitizeUser(req.user) });
});

router.patch('/me', authenticate, async (req, res, next) => {
  try {
    const { name, email } = req.body || {};
    if (
      typeof name !== 'string' ||
      name.trim().length < 2 ||
      name.trim().length > 120
    ) {
      return res.status(400).json({ error: 'Name must be between 2 and 120 characters.' });
    }
    if (
      typeof email !== 'string' ||
      email.trim().length > 255 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await db.queryOne(
      'SELECT id FROM users WHERE email = $1 AND id <> $2',
      [normalizedEmail, req.user.id]
    );
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const updated = await db.queryOne(
      'UPDATE users SET name = $1, email = $2 WHERE id = $3 RETURNING id, name, email, role, created_at',
      [name.trim(), normalizedEmail, req.user.id]
    );
    return res.json({ user: sanitizeUser(updated) });
  } catch (error) {
    if (String(error.code || '').includes('UNIQUE') || error.code === '23505') {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    return next(error);
  }
});

module.exports = router;
