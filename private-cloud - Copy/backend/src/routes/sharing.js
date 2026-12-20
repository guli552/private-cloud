const express = require('express');
const { body, validationResult } = require('express-validator');
const { pool } = require('../db/pool');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

/**
 * Helper: load file and verify the current user owns it
 * (or is ADMIN)
 */
async function getOwnedFile(fileId, user) {
  const result = await pool.query('SELECT * FROM files WHERE id = $1', [fileId]);
  if (result.rows.length === 0) return { error: 'File not found', status: 404 };

  const file = result.rows[0];
  if (file.owner_id !== user.id && user.role !== 'ADMIN') {
    return { error: 'Only the owner can manage sharing', status: 403 };
  }
  if (file.deleted_at) {
    return { error: 'Cannot share a deleted file', status: 400 };
  }
  return { file };
}

/**
 * GET /api/sharing/files/:fileId/permissions
 * List who currently has access to this file
 */
router.get('/files/:fileId/permissions', async (req, res) => {
  try {
    const check = await getOwnedFile(req.params.fileId, req.user);
    if (check.error) return res.status(check.status).json({ error: check.error });

    const result = await pool.query(
      `SELECT fp.id, fp.recipient_user_id, fp.permission_type, fp.created_at,
              u.username, u.role, u.department_id, d.name AS department_name
       FROM file_permissions fp
       JOIN users u ON u.id = fp.recipient_user_id
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE fp.file_id = $1
       ORDER BY u.username`,
      [req.params.fileId]
    );

    res.json({
      fileId: req.params.fileId,
      permissions: result.rows.map((p) => ({
        id: p.id,
        userId: p.recipient_user_id,
        username: p.username,
        role: p.role,
        departmentName: p.department_name,
        permissionType: p.permission_type,
        createdAt: p.created_at,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load permissions' });
  }
});

/**
 * POST /api/sharing/files/:fileId/permissions
 * Grant access to one or more users
 * Body: { userIds: string[], permissionType?: 'read' | 'read_download' }
 */
router.post(
  '/files/:fileId/permissions',
  [body('userIds').isArray({ min: 1 }).withMessage('userIds array is required')],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    try {
      const check = await getOwnedFile(req.params.fileId, req.user);
      if (check.error) return res.status(check.status).json({ error: check.error });

      const { userIds, permissionType = 'read_download' } = req.body;
      const granted = [];
      const skipped = [];

      for (const recipientId of userIds) {
        // Cannot share with yourself
        if (recipientId === req.user.id) {
          skipped.push({ userId: recipientId, reason: 'Cannot share with yourself' });
          continue;
        }

        // Load recipient
        const recip = await pool.query(
          'SELECT id, role, department_id, username FROM users WHERE id = $1 AND is_active = true',
          [recipientId]
        );
        if (recip.rows.length === 0) {
          skipped.push({ userId: recipientId, reason: 'User not found' });
          continue;
        }

        const recipient = recip.rows[0];

        // Teachers can only share with:
        // - students in their department
        // - other teachers (same or other department – allowed explicitly)
        if (req.user.role === 'TEACHER') {
          if (recipient.role === 'STUDENT') {
            if (recipient.department_id !== req.user.departmentId) {
              skipped.push({ userId: recipientId, reason: 'Student is in another department' });
              continue;
            }
          }
          // sharing with other teachers is allowed
        }

        // Insert permission (ignore if already exists)
        try {
          await pool.query(
            `INSERT INTO file_permissions (file_id, recipient_user_id, granted_by, permission_type)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (file_id, recipient_user_id) DO UPDATE
             SET permission_type = EXCLUDED.permission_type`,
            [req.params.fileId, recipientId, req.user.id, permissionType]
          );
          granted.push({ userId: recipientId, username: recipient.username });
        } catch (e) {
          skipped.push({ userId: recipientId, reason: 'Database error' });
        }
      }

      res.json({ message: 'Permissions updated', granted, skipped });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to grant permissions' });
    }
  }
);

/**
 * DELETE /api/sharing/files/:fileId/permissions/:userId
 * Revoke access for one user
 */
router.delete('/files/:fileId/permissions/:userId', async (req, res) => {
  try {
    const check = await getOwnedFile(req.params.fileId, req.user);
    if (check.error) return res.status(check.status).json({ error: check.error });

    const result = await pool.query(
      `DELETE FROM file_permissions
       WHERE file_id = $1 AND recipient_user_id = $2
       RETURNING id`,
      [req.params.fileId, req.params.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Permission not found' });
    }

    res.json({ message: 'Access revoked' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to revoke access' });
  }
});

/**
 * POST /api/sharing/files/:fileId/share-department-students
 * Share with ALL students in the teacher's department
 */
router.post('/files/:fileId/share-department-students', async (req, res) => {
  try {
    const check = await getOwnedFile(req.params.fileId, req.user);
    if (check.error) return res.status(check.status).json({ error: check.error });

    if (req.user.role !== 'TEACHER' && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Only teachers can use this action' });
    }

    if (!req.user.departmentId && req.user.role === 'TEACHER') {
      return res.status(400).json({ error: 'You are not assigned to a department' });
    }

    const departmentId = req.user.role === 'ADMIN' && req.body.departmentId
      ? req.body.departmentId
      : req.user.departmentId;

    const students = await pool.query(
      `SELECT id, username FROM users
       WHERE role = 'STUDENT' AND department_id = $1 AND is_active = true`,
      [departmentId]
    );

    let granted = 0;
    for (const s of students.rows) {
      await pool.query(
        `INSERT INTO file_permissions (file_id, recipient_user_id, granted_by, permission_type)
         VALUES ($1, $2, $3, 'read_download')
         ON CONFLICT (file_id, recipient_user_id) DO NOTHING`,
        [req.params.fileId, s.id, req.user.id]
      );
      granted++;
    }

    res.json({
      message: `Shared with ${granted} students in the department`,
      count: granted,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to share with department' });
  }
});

/**
 * GET /api/sharing/shared-with-me
 * Files that other users have shared with the current user
 */
router.get('/shared-with-me', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT f.id, f.original_name, f.size, f.mime_type, f.extension, f.created_at,
              u.username AS owner_username, u.role AS owner_role,
              d.name AS owner_department,
              fp.created_at AS shared_at, fp.permission_type
       FROM file_permissions fp
       JOIN files f ON f.id = fp.file_id
       JOIN users u ON u.id = f.owner_id
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE fp.recipient_user_id = $1
         AND f.deleted_at IS NULL
       ORDER BY fp.created_at DESC`,
      [req.user.id]
    );

    res.json({
      files: result.rows.map((f) => ({
        id: f.id,
        originalName: f.original_name,
        size: f.size,
        mimeType: f.mime_type,
        extension: f.extension,
        createdAt: f.created_at,
        sharedAt: f.shared_at,
        permissionType: f.permission_type,
        owner: {
          username: f.owner_username,
          role: f.owner_role,
          department: f.owner_department,
        },
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load shared files' });
  }
});

/**
 * GET /api/sharing/possible-recipients
 * List users the current teacher can share with
 * (students in same department + all teachers)
 */
router.get('/possible-recipients', async (req, res) => {
  try {
    if (req.user.role !== 'TEACHER' && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Only teachers and admins can share' });
    }

    // Students in my department
    let students = [];
    if (req.user.departmentId || req.user.role === 'ADMIN') {
      const params = [];
      let sql = `
        SELECT id, username, role, department_id
        FROM users
        WHERE role = 'STUDENT' AND is_active = true
      `;
      if (req.user.role === 'TEACHER') {
        params.push(req.user.departmentId);
        sql += ` AND department_id = $1`;
      }
      sql += ` ORDER BY username`;
      const s = await pool.query(sql, params);
      students = s.rows;
    }

    // Other teachers
    const teachers = await pool.query(
      `SELECT id, username, role, department_id
       FROM users
       WHERE role = 'TEACHER' AND is_active = true AND id != $1
       ORDER BY username`,
      [req.user.id]
    );

    res.json({
      students: students.map((u) => ({
        id: u.id,
        username: u.username,
        role: u.role,
      })),
      teachers: teachers.rows.map((u) => ({
        id: u.id,
        username: u.username,
        role: u.role,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load recipients' });
  }
});

module.exports = router;