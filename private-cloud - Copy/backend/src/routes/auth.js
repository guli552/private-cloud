const express = require('express');
const bcrypt = require('bcrypt');
const { body, validationResult } = require('express-validator');
const { pool } = require('../db/pool');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// ========== REGISTER ==========
router.post(
  '/register',
  [
    body('username')
      .trim()
      .isLength({ min: 3, max: 50 })
      .matches(/^[a-zA-Z0-9_]+$/)
      .withMessage('Username must be 3-50 characters, letters, numbers, underscore only'),
    body('password')
      .isLength({ min: 8 })
      .withMessage('Password must be at least 8 characters'),
    body('section')
      .isIn(['English', 'Russian', 'Chinese', 'Computer Science', 'Others'])
      .withMessage('Invalid section'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { username, password, section } = req.body;
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // Check username uniqueness
      const existing = await client.query(
        'SELECT id FROM users WHERE username = $1',
        [username]
      );
      if (existing.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Username already taken' });
      }

      // Find department that matches the selected section
      let departmentId = null;
      const depResult = await client.query(
        'SELECT id FROM departments WHERE lower(name) = lower($1) LIMIT 1',
        [section]
      );
      if (depResult.rows.length > 0) {
        departmentId = depResult.rows[0].id;
      } else {
        // fallback to "Others"
        const others = await client.query(
          `SELECT id FROM departments WHERE name = 'Others' LIMIT 1`
        );
        departmentId = others.rows[0]?.id || null;
      }

      const passwordHash = await bcrypt.hash(password, 12);

      // New users are always STUDENT
      const result = await client.query(
        `INSERT INTO users (username, password_hash, section, role, department_id)
         VALUES ($1, $2, $3, 'STUDENT', $4)
         RETURNING id, username, section, role, department_id, must_change_password, created_at`,
        [username, passwordHash, section, departmentId]
      );

      const user = result.rows[0];
      await client.query('COMMIT');

      // Auto-login
      req.session.userId = user.id;
      req.session.role = user.role;

      res.status(201).json({
        message: 'Registration successful',
        user: {
          id: user.id,
          username: user.username,
          section: user.section,
          role: user.role,
          mustChangePassword: user.must_change_password,
        },
      });
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('Register error:', err);
      res.status(500).json({ error: 'Internal server error' });
    } finally {
      client.release();
    }
  }
);

// ========== LOGIN ==========
router.post(
  '/login',
  [
    body('username').trim().notEmpty().withMessage('Username is required'),
    body('password').notEmpty().withMessage('Password is required'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { username, password } = req.body;

    try {
      const result = await pool.query(
        'SELECT * FROM users WHERE username = $1',
        [username]
      );

      if (result.rows.length === 0) {
        return res.status(401).json({ error: 'Invalid username or password' });
      }

      const user = result.rows[0];

      if (!user.is_active) {
        return res.status(403).json({ error: 'Account is deactivated' });
      }

      const match = await bcrypt.compare(password, user.password_hash);
      if (!match) {
        return res.status(401).json({ error: 'Invalid username or password' });
      }

      req.session.userId = user.id;
      req.session.role = user.role;

      res.json({
        message: 'Login successful',
        user: {
          id: user.id,
          username: user.username,
          section: user.section,
          role: user.role,
          mustChangePassword: user.must_change_password,
        },
      });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// ========== LOGOUT ==========
router.post('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error('Logout error:', err);
      return res.status(500).json({ error: 'Logout failed' });
    }
    res.clearCookie('connect.sid');
    res.json({ message: 'Logged out' });
  });
});

// ========== ME ==========
router.get('/me', requireAuth, async (req, res) => {
  try {
    const usageResult = await pool.query(
      'SELECT storage_used FROM users WHERE id = $1',
      [req.user.id]
    );
    const storageUsed = Number(usageResult.rows[0]?.storage_used || 0);

    res.json({
      user: {
        id: req.user.id,
        username: req.user.username,
        section: req.user.section,
        role: req.user.role,
        departmentId: req.user.departmentId,
        departmentName: req.user.departmentName,
        mustChangePassword: req.user.must_change_password,
        storageUsed,
      },
    });
  } catch (err) {
    console.error('Me error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ========== CHANGE PASSWORD (when must_change_password is true) ==========
router.post(
  '/change-password',
  requireAuth,
  [
    body('currentPassword').notEmpty(),
    body('newPassword').isLength({ min: 8 }),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { currentPassword, newPassword } = req.body;

    try {
      const result = await pool.query(
        'SELECT password_hash FROM users WHERE id = $1',
        [req.user.id]
      );
      const user = result.rows[0];

      const match = await bcrypt.compare(currentPassword, user.password_hash);
      if (!match) {
        return res.status(400).json({ error: 'Current password is incorrect' });
      }

      const hash = await bcrypt.hash(newPassword, 12);
      await pool.query(
        `UPDATE users
         SET password_hash = $1, must_change_password = false, updated_at = NOW()
         WHERE id = $2`,
        [hash, req.user.id]
      );

      res.json({ message: 'Password changed successfully' });
    } catch (err) {
      console.error('Change password error:', err);
      res.status(500).json({ error: 'Failed to change password' });
    }
  }
);

module.exports = router;