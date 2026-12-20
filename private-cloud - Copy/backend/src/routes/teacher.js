const express = require('express');
const { pool } = require('../db/pool');
const { requireAuth, requireTeacherOrAdmin } = require('../middleware/auth');

const router = express.Router();

// All routes require login + TEACHER or ADMIN
router.use(requireAuth, requireTeacherOrAdmin);

/**
 * GET /api/teacher/students
 * Returns all students in the current teacher's department.
 * Admin can pass ?departmentId= to view any department.
 */
router.get('/students', async (req, res) => {
  try {
    let departmentId = req.user.departmentId;

    // Admin can optionally filter by department
    if (req.user.role === 'ADMIN' && req.query.departmentId) {
      departmentId = req.query.departmentId;
    }

    if (!departmentId && req.user.role === 'TEACHER') {
      return res.status(400).json({ error: 'You are not assigned to a department' });
    }

    let sql = `
      SELECT u.id, u.username, u.section, u.role, u.is_active, u.created_at, u.storage_used,
             d.name AS department_name,
             (SELECT COUNT(*) FROM files f WHERE f.owner_id = u.id AND f.deleted_at IS NULL) AS file_count,
             (SELECT COUNT(*) FROM folders fo WHERE fo.owner_id = u.id AND fo.deleted_at IS NULL) AS folder_count
      FROM users u
      LEFT JOIN departments d ON d.id = u.department_id
      WHERE u.role = 'STUDENT'
    `;
    const params = [];

    if (departmentId) {
      params.push(departmentId);
      sql += ` AND u.department_id = $${params.length}`;
    }

    sql += ` ORDER BY u.username ASC`;

    const result = await pool.query(sql, params);

    const students = result.rows.map((u) => ({
      id: u.id,
      username: u.username,
      section: u.section,
      role: u.role,
      isActive: u.is_active,
      createdAt: u.created_at,
      storageUsed: Number(u.storage_used),
      fileCount: Number(u.file_count),
      folderCount: Number(u.folder_count),
      departmentName: u.department_name,
      remaining: Math.max(0, 10737418240 - Number(u.storage_used)),
    }));

    res.json({
      departmentId,
      departmentName: students[0]?.departmentName || req.user.departmentName || null,
      students,
    });
  } catch (err) {
    console.error('Teacher students error:', err);
    res.status(500).json({ error: 'Failed to load students' });
  }
});

/**
 * GET /api/teacher/students/:studentId
 * Get one student profile (only if same department, or admin)
 */
router.get('/students/:studentId', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT u.id, u.username, u.section, u.role, u.is_active, u.created_at, u.updated_at,
              u.storage_used, u.department_id, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.id = $1 AND u.role = 'STUDENT'`,
      [req.params.studentId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Student not found' });
    }

    const student = result.rows[0];

    // Teacher can only view students from their own department
    if (req.user.role === 'TEACHER') {
      if (!req.user.departmentId || student.department_id !== req.user.departmentId) {
        return res.status(403).json({ error: 'Access denied – different department' });
      }
    }

    const counts = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM files WHERE owner_id = $1 AND deleted_at IS NULL) AS file_count,
         (SELECT COUNT(*) FROM folders WHERE owner_id = $1 AND deleted_at IS NULL) AS folder_count,
         (SELECT COUNT(*) FROM files WHERE owner_id = $1 AND deleted_at IS NOT NULL) AS trash_file_count,
         (SELECT COUNT(*) FROM folders WHERE owner_id = $1 AND deleted_at IS NOT NULL) AS trash_folder_count`,
      [student.id]
    );

    const c = counts.rows[0];
    const storageUsed = Number(student.storage_used) || 0;
    const maxStorage = 10 * 1024 * 1024 * 1024;

    res.json({
      user: {
        id: student.id,
        username: student.username,
        section: student.section,
        role: student.role,
        isActive: student.is_active,
        createdAt: student.created_at,
        updatedAt: student.updated_at,
        departmentId: student.department_id,
        departmentName: student.department_name,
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
    console.error(err);
    res.status(500).json({ error: 'Failed to load student' });
  }
});
/**
 * Helper: verify the student belongs to the teacher's department
 */
async function assertStudentAccess(req, studentId) {
  const result = await pool.query(
    `SELECT id, role, department_id FROM users WHERE id = $1`,
    [studentId]
  );
  if (result.rows.length === 0) {
    return { error: 'Student not found', status: 404 };
  }
  const student = result.rows[0];
  if (student.role !== 'STUDENT') {
    return { error: 'User is not a student', status: 400 };
  }
  if (req.user.role === 'TEACHER') {
    if (!req.user.departmentId || student.department_id !== req.user.departmentId) {
      return { error: 'Access denied – different department', status: 403 };
    }
  }
  return { student };
}

// GET student's files
router.get('/students/:studentId/files', async (req, res) => {
  try {
    const check = await assertStudentAccess(req, req.params.studentId);
    if (check.error) return res.status(check.status).json({ error: check.error });

    const result = await pool.query(
      `SELECT f.id, f.original_name, f.size, f.mime_type, f.extension,
              f.created_at, f.folder_id, fo.name AS folder_name
       FROM files f
       LEFT JOIN folders fo ON fo.id = f.folder_id
       WHERE f.owner_id = $1 AND f.deleted_at IS NULL
       ORDER BY f.created_at DESC
       LIMIT 500`,
      [req.params.studentId]
    );

    res.json({ files: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load files' });
  }
});

// GET student's folder tree
router.get('/students/:studentId/folders', async (req, res) => {
  try {
    const check = await assertStudentAccess(req, req.params.studentId);
    if (check.error) return res.status(check.status).json({ error: check.error });

    const result = await pool.query(
      `SELECT id, name, parent_folder_id, created_at
       FROM folders
       WHERE owner_id = $1 AND deleted_at IS NULL
       ORDER BY name`,
      [req.params.studentId]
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
    res.status(500).json({ error: 'Failed to load folders' });
  }
});

// GET student's recycle bin
router.get('/students/:studentId/recycle', async (req, res) => {
  try {
    const check = await assertStudentAccess(req, req.params.studentId);
    if (check.error) return res.status(check.status).json({ error: check.error });

    const files = await pool.query(
      `SELECT id, original_name, size, deleted_at, permanent_deletion_at
       FROM files
       WHERE owner_id = $1 AND deleted_at IS NOT NULL
       ORDER BY deleted_at DESC`,
      [req.params.studentId]
    );

    const folders = await pool.query(
      `SELECT id, name, deleted_at
       FROM folders
       WHERE owner_id = $1 AND deleted_at IS NOT NULL
       ORDER BY deleted_at DESC`,
      [req.params.studentId]
    );

    const now = new Date();
    const items = [
      ...files.rows.map((f) => ({
        type: 'file',
        id: f.id,
        name: f.original_name,
        size: f.size,
        deletedAt: f.deleted_at,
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
    res.status(500).json({ error: 'Failed to load recycle bin' });
  }
});
module.exports = router;