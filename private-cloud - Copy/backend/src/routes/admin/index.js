const express = require('express');
const bcrypt = require('bcrypt');
const { body, query, validationResult } = require('express-validator');
const { pool } = require('../../db/pool');
const { requireAuth, requireAdmin } = require('../../middleware/auth');
const quotaService = require('../../services/quotaService');
const storageService = require('../../services/storageService');

const router = express.Router();

// All admin routes require auth + admin role
router.use(requireAuth, requireAdmin);

// Helper to write audit log
async function audit(adminId, action, targetType, targetId, details = {}) {
  await pool.query(
    `INSERT INTO admin_audit_logs (admin_id, action, target_type, target_id, details)
     VALUES ($1, $2, $3, $4, $5)`,
    [adminId, action, targetType, targetId, JSON.stringify(details)]
  );
}

// ========== USER MANAGEMENT ==========

router.get('/users', async (req, res) => {
  try {
    const { search, section, status, role, departmentId, sort = 'created_at', order = 'desc' } = req.query;

    let sql = `
      SELECT u.id, u.username, u.section, u.role, u.is_active, u.created_at, u.storage_used,
             u.department_id, d.name AS department_name,
             (SELECT COUNT(*) FROM files f WHERE f.owner_id = u.id AND f.deleted_at IS NULL) AS file_count,
             (SELECT COUNT(*) FROM folders fo WHERE fo.owner_id = u.id AND fo.deleted_at IS NULL) AS folder_count
      FROM users u
      LEFT JOIN departments d ON d.id = u.department_id
      WHERE 1=1
    `;
    const params = [];

    if (search) {
      params.push(`%${search}%`);
      sql += ` AND u.username ILIKE $${params.length}`;
    }
    if (section) {
      params.push(section);
      sql += ` AND u.section = $${params.length}`;
    }
    if (status === 'active') sql += ` AND u.is_active = true`;
    if (status === 'inactive') sql += ` AND u.is_active = false`;
    if (role) {
      params.push(role);
      sql += ` AND u.role = $${params.length}`;
    }
    if (departmentId) {
      params.push(departmentId);
      sql += ` AND u.department_id = $${params.length}`;
    }

    const allowedSort = {
      created_at: 'u.created_at',
      storage: 'u.storage_used',
      files: 'file_count',
      username: 'u.username',
    };
    const sortCol = allowedSort[sort] || 'u.created_at';
    const sortOrder = order.toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    sql += ` ORDER BY ${sortCol} ${sortOrder}`;

    const result = await pool.query(sql, params);

    const users = result.rows.map((u) => ({
      id: u.id,
      username: u.username,
      section: u.section,
      role: u.role,
      is_active: u.is_active,
      created_at: u.created_at,
      storageUsed: Number(u.storage_used),
      fileCount: Number(u.file_count),
      folderCount: Number(u.folder_count),
      remaining: Math.max(0, 10737418240 - Number(u.storage_used)),
      departmentId: u.department_id,
      departmentName: u.department_name,
    }));

    res.json({ users });
  } catch (err) {
    console.error('Admin list users error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});
// Get detailed user profile
// Get detailed user profile
router.get('/users/:userId', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT u.id, u.username, u.section, u.role, u.is_active, u.must_change_password,
              u.created_at, u.updated_at, u.storage_used, u.department_id,
              d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.id = $1`,
      [req.params.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = result.rows[0];

    // Counts (same logic as user dashboard)
    const countsResult = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM files WHERE owner_id = $1 AND deleted_at IS NULL) AS file_count,
         (SELECT COUNT(*) FROM folders WHERE owner_id = $1 AND deleted_at IS NULL) AS folder_count,
         (SELECT COUNT(*) FROM files WHERE owner_id = $1 AND deleted_at IS NOT NULL) AS trash_file_count,
         (SELECT COUNT(*) FROM folders WHERE owner_id = $1 AND deleted_at IS NOT NULL) AS trash_folder_count`,
      [user.id]
    );

    const c = countsResult.rows[0];
    const storageUsed = Number(user.storage_used) || 0;
    const maxStorage = 10 * 1024 * 1024 * 1024; // 10 GB

    res.json({
      user: {
        id: user.id,
        username: user.username,
        section: user.section,
        role: user.role,
        isActive: user.is_active,
        mustChangePassword: user.must_change_password,
        createdAt: user.created_at,
        updatedAt: user.updated_at,
        departmentId: user.department_id,
        departmentName: user.department_name || null,   // ← here
      },
      storage: {
        used: storageUsed,
        remaining: Math.max(0, maxStorage - storageUsed),
        max: maxStorage,
        percentUsed: +((storageUsed / maxStorage) * 100).toFixed(1),
      },
      counts: {
        files: Number(c.file_count) || 0,
        folders: Number(c.folder_count) || 0,
        trashFiles: Number(c.trash_file_count) || 0,
        trashFolders: Number(c.trash_folder_count) || 0,
      },
    });
  } catch (err) {
    console.error('Admin get user error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});
// Change user password (admin reset)
router.put(
  '/users/:userId/password',
  [body('newPassword').isLength({ min: 8 }).withMessage('Password must be at least 8 characters')],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    try {
      const hash = await bcrypt.hash(req.body.newPassword, 12);
      const result = await pool.query(
        `UPDATE users SET password_hash = $1, must_change_password = true, updated_at = NOW()
         WHERE id = $2 RETURNING id, username`,
        [hash, req.params.userId]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' });

      await audit(req.user.id, 'password_reset', 'user', req.params.userId, {
        username: result.rows[0].username,
      });

      res.json({ message: 'Password reset. User must change it on next login.' });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to reset password' });
    }
  }
);

// Activate / deactivate
router.patch('/users/:userId/status', async (req, res) => {
  const { isActive } = req.body;
  if (typeof isActive !== 'boolean') {
    return res.status(400).json({ error: 'isActive boolean required' });
  }

  try {
    // Prevent deactivating self
    if (req.params.userId === req.user.id && !isActive) {
      return res.status(400).json({ error: 'Cannot deactivate your own account' });
    }

    const result = await pool.query(
      `UPDATE users SET is_active = $1, updated_at = NOW()
       WHERE id = $2 RETURNING id, username, is_active`,
      [isActive, req.params.userId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' });

    await audit(req.user.id, isActive ? 'activate_user' : 'deactivate_user', 'user', req.params.userId, {
      username: result.rows[0].username,
    });

    res.json({ user: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update status' });
  }
});

// Delete user (cascade will remove files/folders)
router.delete('/users/:userId', async (req, res) => {
  if (req.params.userId === req.user.id) {
    return res.status(400).json({ error: 'Cannot delete your own account' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Get files to delete from disk
    const files = await client.query(
      'SELECT storage_path FROM files WHERE owner_id = $1',
      [req.params.userId]
    );

    const userResult = await client.query(
      'SELECT username FROM users WHERE id = $1',
      [req.params.userId]
    );
    if (userResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'User not found' });
    }

    // Delete user (cascades to files & folders)
    await client.query('DELETE FROM users WHERE id = $1', [req.params.userId]);

    await client.query('COMMIT');

    // Clean disk (best effort)
    for (const f of files.rows) {
      try {
        await storageService.delete(f.storage_path);
      } catch (_) {}
    }

    await audit(req.user.id, 'delete_user', 'user', req.params.userId, {
      username: userResult.rows[0].username,
    });

    res.json({ message: 'User deleted' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Failed to delete user' });
  } finally {
    client.release();
  }
});

// ========== SINGLE USER PROFILE ==========

// Get detailed user profile
router.get('/users/:userId', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, username, section, role, is_active, must_change_password,
              created_at, updated_at, storage_used
       FROM users WHERE id = $1`,
      [req.params.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = result.rows[0];

    const counts = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM files WHERE owner_id = $1 AND deleted_at IS NULL) AS file_count,
         (SELECT COUNT(*) FROM folders WHERE owner_id = $1 AND deleted_at IS NULL) AS folder_count,
         (SELECT COUNT(*) FROM files WHERE owner_id = $1 AND deleted_at IS NOT NULL) AS trash_file_count,
         (SELECT COUNT(*) FROM folders WHERE owner_id = $1 AND deleted_at IS NOT NULL) AS trash_folder_count`,
      [user.id]
    );

    const c = counts.rows[0];
    const storageUsed = Number(user.storage_used);
    const maxStorage = 10 * 1024 * 1024 * 1024;

    res.json({
      user: {
        id: user.id,
        username: user.username,
        section: user.section,
        role: user.role,
        isActive: user.is_active,
        mustChangePassword: user.must_change_password,
        createdAt: user.created_at,
        updatedAt: user.updated_at,
      },
      storage: {
        used: storageUsed,
        remaining: Math.max(0, maxStorage - storageUsed),
        max: maxStorage,
        percentUsed: +((storageUsed / maxStorage) * 100).toFixed(1),
      },
      counts: {
        files: Number(c.file_count),
        folders: Number(c.folder_count),
        trashFiles: Number(c.trash_file_count),
        trashFolders: Number(c.trash_folder_count),
      },
    });
  } catch (err) {
    console.error('Admin get user error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get user's files
router.get('/users/:userId/files', async (req, res) => {
  try {
    const { folderId, search } = req.query;
    let sql = `
      SELECT f.id, f.original_name, f.size, f.mime_type, f.extension,
             f.created_at, f.folder_id, f.deleted_at,
             fo.name AS folder_name
      FROM files f
      LEFT JOIN folders fo ON fo.id = f.folder_id
      WHERE f.owner_id = $1 AND f.deleted_at IS NULL
    `;
    const params = [req.params.userId];

    if (folderId) {
      sql += ` AND f.folder_id = $${params.length + 1}`;
      params.push(folderId);
    }
    if (search) {
      sql += ` AND f.original_name ILIKE $${params.length + 1}`;
      params.push(`%${search}%`);
    }

    sql += ` ORDER BY f.created_at DESC LIMIT 500`;

    const result = await pool.query(sql, params);
    res.json({ files: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get user's folder tree
router.get('/users/:userId/folders', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, parent_folder_id, created_at
       FROM folders
       WHERE owner_id = $1 AND deleted_at IS NULL
       ORDER BY name`,
      [req.params.userId]
    );

    const map = {};
    const roots = [];

    result.rows.forEach((f) => {
      map[f.id] = { ...f, children: [] };
    });

    result.rows.forEach((f) => {
      if (f.parent_folder_id && map[f.parent_folder_id]) {
        map[f.parent_folder_id].children.push(map[f.id]);
      } else {
        roots.push(map[f.id]);
      }
    });

    res.json({ tree: roots, folders: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get user's recycle bin
router.get('/users/:userId/recycle', async (req, res) => {
  try {
    const files = await pool.query(
      `SELECT id, original_name, size, mime_type, extension, deleted_at, permanent_deletion_at, folder_id
       FROM files
       WHERE owner_id = $1 AND deleted_at IS NOT NULL
       ORDER BY deleted_at DESC`,
      [req.params.userId]
    );

    const folders = await pool.query(
      `SELECT id, name, parent_folder_id, deleted_at
       FROM folders
       WHERE owner_id = $1 AND deleted_at IS NOT NULL
       ORDER BY deleted_at DESC`,
      [req.params.userId]
    );

    const now = new Date();
    const items = [
      ...files.rows.map((f) => ({
        type: 'file',
        id: f.id,
        name: f.original_name,
        size: f.size,
        deletedAt: f.deleted_at,
        permanentDeletionAt: f.permanent_deletion_at,
        daysRemaining: Math.max(
          0,
          Math.ceil((new Date(f.permanent_deletion_at) - now) / (1000 * 60 * 60 * 24))
        ),
      })),
      ...folders.rows.map((f) => ({
        type: 'folder',
        id: f.id,
        name: f.name,
        deletedAt: f.deleted_at,
        daysRemaining: Math.max(
          0,
          Math.ceil(
            (new Date(f.deleted_at).getTime() + 30 * 24 * 60 * 60 * 1000 - now.getTime()) /
              (1000 * 60 * 60 * 24)
          )
        ),
      })),
    ];

    res.json({ items });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update user (username, section, is_active)
// Update user (username, section, role, department, isActive)
router.patch('/users/:userId', async (req, res) => {
  const { username, section, role, departmentId, isActive } = req.body;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const existing = await client.query('SELECT * FROM users WHERE id = $1', [req.params.userId]);
    if (existing.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'User not found' });
    }

    const user = existing.rows[0];

    // ===== Username =====
    if (username && username !== user.username) {
      const dup = await client.query(
        'SELECT id FROM users WHERE username = $1 AND id != $2',
        [username, req.params.userId]
      );
      if (dup.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Username already taken' });
      }
      await client.query(
        'UPDATE users SET username = $1, updated_at = NOW() WHERE id = $2',
        [username, req.params.userId]
      );
      await audit(req.user.id, 'change_username', 'user', req.params.userId, {
        old: user.username,
        new: username,
      });
    }

    // ===== Section =====
    if (section && section !== user.section) {
      await client.query(
        'UPDATE users SET section = $1, updated_at = NOW() WHERE id = $2',
        [section, req.params.userId]
      );
      await audit(req.user.id, 'change_section', 'user', req.params.userId, {
        old: user.section,
        new: section,
      });
    }

    // ===== Role =====
    if (role && role !== user.role) {
      const allowedRoles = ['ADMIN', 'TEACHER', 'STUDENT'];
      if (!allowedRoles.includes(role)) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Invalid role' });
      }
      await client.query(
        'UPDATE users SET role = $1, updated_at = NOW() WHERE id = $2',
        [role, req.params.userId]
      );
      await audit(req.user.id, 'change_role', 'user', req.params.userId, {
        old: user.role,
        new: role,
      });
    }

    // ===== Department =====
    if (departmentId !== undefined) {
      // Allow null (no department)
      if (departmentId) {
        const depCheck = await client.query(
          'SELECT id FROM departments WHERE id = $1',
          [departmentId]
        );
        if (depCheck.rows.length === 0) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'Department not found' });
        }
      }

      await client.query(
        'UPDATE users SET department_id = $1, updated_at = NOW() WHERE id = $2',
        [departmentId || null, req.params.userId]
      );
      await audit(req.user.id, 'change_department', 'user', req.params.userId, {
        departmentId: departmentId || null,
      });
    }

    // ===== isActive =====
    if (typeof isActive === 'boolean' && isActive !== user.is_active) {
      if (user.role === 'ADMIN' && !isActive) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Cannot deactivate admin' });
      }
      await client.query(
        'UPDATE users SET is_active = $1, updated_at = NOW() WHERE id = $2',
        [isActive, req.params.userId]
      );
      await audit(req.user.id, isActive ? 'activate_user' : 'deactivate_user', 'user', req.params.userId, {
        username: user.username,
      });
    }

    await client.query('COMMIT');

    // Return updated user
    const updated = await pool.query(
      `SELECT u.id, u.username, u.section, u.role, u.is_active, u.created_at, u.updated_at,
              u.department_id, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.id = $1`,
      [req.params.userId]
    );

    const u = updated.rows[0];
    res.json({
      user: {
        id: u.id,
        username: u.username,
        section: u.section,
        role: u.role,
        isActive: u.is_active,
        createdAt: u.created_at,
        updatedAt: u.updated_at,
        departmentId: u.department_id,
        departmentName: u.department_name,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Admin update user error:', err);
    res.status(500).json({ error: 'Failed to update user' });
  } finally {
    client.release();
  }
});// ========== STORAGE STATISTICS ==========

router.get('/stats', async (req, res) => {
  try {
    const totals = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM users WHERE role = 'user') AS total_users,
        (SELECT COALESCE(SUM(storage_used), 0) FROM users) AS total_storage_used,
        (SELECT COUNT(*) FROM files WHERE deleted_at IS NULL) AS total_files,
        (SELECT COUNT(*) FROM folders WHERE deleted_at IS NULL) AS total_folders
    `);

   const byUser = await pool.query(`
  SELECT id, username, section, storage_used,
         (10737418240::bigint - storage_used) AS remaining
  FROM users
  WHERE role = 'user'
  ORDER BY storage_used DESC
  LIMIT 50
`);

    const byType = await pool.query(`
      SELECT COALESCE(extension, 'unknown') AS extension, COUNT(*) AS count, SUM(size) AS total_size
      FROM files
      WHERE deleted_at IS NULL
      GROUP BY extension
      ORDER BY total_size DESC
      LIMIT 20
    `);

    const t = totals.rows[0];
    res.json({
      totals: {
        users: Number(t.total_users),
        storageUsed: Number(t.total_storage_used),
        files: Number(t.total_files),
        folders: Number(t.total_folders),
        totalQuota: Number(t.total_users) * 10737418240,
      },
      topUsers: byUser.rows.map((u) => ({
        id: u.id,
        username: u.username,
        section: u.section,
        storageUsed: Number(u.storage_used),
        remaining: Number(u.remaining),
      })),
      byFileType: byType.rows.map((r) => ({
        extension: r.extension,
        count: Number(r.count),
        totalSize: Number(r.total_size),
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load stats' });
  }
});

// ========== AUDIT LOG ==========

router.get('/audit', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT a.id, a.action, a.target_type, a.target_id, a.details, a.created_at,
              u.username AS admin_username
       FROM admin_audit_logs a
       LEFT JOIN users u ON u.id = a.admin_id
       ORDER BY a.created_at DESC
       LIMIT 200`
    );
    res.json({ logs: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load audit log' });
  }
});

// ========== GLOBAL FILE LIST (admin) ==========

router.get('/files', async (req, res) => {
  try {
    const search = req.query.search ? `%${req.query.search}%` : null;
    let sql = `
      SELECT f.id, f.original_name, f.size, f.mime_type, f.extension, f.created_at, f.deleted_at,
             u.username AS owner_username, u.section AS owner_section
      FROM files f
      JOIN users u ON u.id = f.owner_id
    `;
    const params = [];
    if (search) {
      sql += ` WHERE f.original_name ILIKE $1 OR u.username ILIKE $1`;
      params.push(search);
    }
    sql += ` ORDER BY f.created_at DESC LIMIT 500`;

    const result = await pool.query(sql, params);
    res.json({ files: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to list files' });
  }
});
// Admin: permanently delete any file
router.delete('/files/:fileId', async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const result = await client.query(
      'SELECT * FROM files WHERE id = $1',
      [req.params.fileId]
    );

    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'File not found' });
    }

    const file = result.rows[0];

    // Delete from disk
    try {
      await storageService.delete(file.storage_path);
    } catch (err) {
      console.error('Disk delete error:', err.message);
    }

    // Remove from database
    await client.query('DELETE FROM files WHERE id = $1', [file.id]);

    // Update storage usage of the owner
    await client.query(
      `UPDATE users 
       SET storage_used = GREATEST(0, storage_used - $1), updated_at = NOW() 
       WHERE id = $2`,
      [file.size, file.owner_id]
    );

    // Audit log
    await audit(req.user.id, 'delete_file', 'file', file.id, {
      originalName: file.original_name,
      ownerId: file.owner_id,
      size: file.size,
    });

    await client.query('COMMIT');
    res.json({ message: 'File permanently deleted by admin' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Admin delete file error:', err);
    res.status(500).json({ error: 'Failed to delete file' });
  } finally {
    client.release();
  }
});
module.exports = router;
