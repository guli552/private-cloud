const express = require('express');
const { body, validationResult } = require('express-validator');
const { pool } = require('../../db/pool');
const { requireAuth, requireAdmin } = require('../../middleware/auth');

const router = express.Router();
router.use(requireAuth, requireAdmin);

// List all departments with counts
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT d.id, d.name, d.created_at, d.updated_at,
             (SELECT COUNT(*) FROM users u WHERE u.department_id = d.id AND u.role = 'TEACHER') AS teacher_count,
             (SELECT COUNT(*) FROM users u WHERE u.department_id = d.id AND u.role = 'STUDENT') AS student_count
      FROM departments d
      ORDER BY d.name
    `);

    const departments = result.rows.map((d) => ({
      id: d.id,
      name: d.name,
      createdAt: d.created_at,
      updatedAt: d.updated_at,
      teacherCount: Number(d.teacher_count),
      studentCount: Number(d.student_count),
    }));

    res.json({ departments });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load departments' });
  }
});

// Create department
router.post(
  '/',
  [body('name').trim().isLength({ min: 1, max: 100 }).withMessage('Name is required')],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    try {
      const result = await pool.query(
        `INSERT INTO departments (name) VALUES ($1)
         RETURNING id, name, created_at, updated_at`,
        [req.body.name.trim()]
      );
      res.status(201).json({ department: result.rows[0] });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: 'Department already exists' });
      }
      console.error(err);
      res.status(500).json({ error: 'Failed to create department' });
    }
  }
);

// Rename department
router.patch(
  '/:id',
  [body('name').trim().isLength({ min: 1, max: 100 })],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    try {
      const result = await pool.query(
        `UPDATE departments SET name = $1, updated_at = NOW()
         WHERE id = $2
         RETURNING id, name, created_at, updated_at`,
        [req.body.name.trim(), req.params.id]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Department not found' });
      }
      res.json({ department: result.rows[0] });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: 'Department name already exists' });
      }
      console.error(err);
      res.status(500).json({ error: 'Failed to rename department' });
    }
  }
);

// Delete department (only if empty)
router.delete('/:id', async (req, res) => {
  try {
    const users = await pool.query(
      'SELECT COUNT(*) AS count FROM users WHERE department_id = $1',
      [req.params.id]
    );
    if (Number(users.rows[0].count) > 0) {
      return res.status(400).json({
        error: 'Cannot delete department while users are still assigned to it. Reassign them first.',
      });
    }

    const result = await pool.query(
      'DELETE FROM departments WHERE id = $1 RETURNING id, name',
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Department not found' });
    }
    res.json({ message: 'Department deleted', department: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete department' });
  }
});

module.exports = router;