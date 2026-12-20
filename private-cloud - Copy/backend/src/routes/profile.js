const express = require('express');
const bcrypt = require('bcrypt');
const { body, validationResult } = require('express-validator');
const { pool } = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const quotaService = require('../services/quotaService');

const router = express.Router();

const SECTIONS = ['English', 'Russian', 'Chinese', 'Computer Science', 'Others'];

// Get profile + storage stats
router.get('/', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, username, section, role, created_at, storage_used
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    const user = result.rows[0];
    const usage = await quotaService.getUsage(req.user.id);

    // Count files and folders
    const counts = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM files WHERE owner_id = $1 AND deleted_at IS NULL) AS total_files,
         (SELECT COUNT(*) FROM folders WHERE owner_id = $1 AND deleted_at IS NULL) AS total_folders`,
      [req.user.id]
    );

    res.json({
      user: {
        id: user.id,
        username: user.username,
        section: user.section,
        role: user.role,
        createdAt: user.created_at,
      },
      storage: usage,
      counts: {
        files: Number(counts.rows[0].total_files),
        folders: Number(counts.rows[0].total_folders),
      },
    });
  } catch (err) {
    console.error('Profile error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Change username
router.put(
  '/username',
  requireAuth,
  [
    body('username')
      .trim()
      .isLength({ min: 3, max: 50 })
      .matches(/^[a-zA-Z0-9_]+$/)
      .withMessage('Username must be 3-50 characters and contain only letters, numbers, and underscores'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { username } = req.body;

    try {
      // Check uniqueness
      const existing = await pool.query(
        'SELECT id FROM users WHERE username = $1 AND id != $2',
        [username, req.user.id]
      );
      if (existing.rows.length > 0) {
        return res.status(409).json({ error: 'Username already taken' });
      }

      await pool.query(
        'UPDATE users SET username = $1, updated_at = NOW() WHERE id = $2',
        [username, req.user.id]
      );

      res.json({ message: 'Username updated', username });
    } catch (err) {
      console.error('Change username error:', err);
      if (err.code === '23505') {
        return res.status(409).json({ error: 'Username already taken' });
      }
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Change password
router.put(
  '/password',
  requireAuth,
  [
    body('currentPassword').notEmpty().withMessage('Current password is required'),
    body('newPassword')
      .isLength({ min: 8, max: 128 })
      .withMessage('New password must be at least 8 characters'),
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
        return res.status(401).json({ error: 'Current password is incorrect' });
      }

      const newHash = await bcrypt.hash(newPassword, 12);

      await pool.query(
        `UPDATE users 
         SET password_hash = $1, must_change_password = false, updated_at = NOW() 
         WHERE id = $2`,
        [newHash, req.user.id]
      );

      // Optionally destroy other sessions – for simplicity we keep current session
      res.json({ message: 'Password updated successfully' });
    } catch (err) {
      console.error('Change password error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Change section
router.put(
  '/section',
  requireAuth,
  [
    body('section').isIn(SECTIONS).withMessage(`Section must be one of: ${SECTIONS.join(', ')}`),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      await pool.query(
        'UPDATE users SET section = $1, updated_at = NOW() WHERE id = $2',
        [req.body.section, req.user.id]
      );
      res.json({ message: 'Section updated', section: req.body.section });
    } catch (err) {
      console.error('Change section error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

module.exports = router;
