const { pool } = require('../db/pool');

/**
 * Verify that the authenticated user can access the file.
 * - Owner always can
 * - ADMIN always can
 * - TEACHER can access files of students in the same department
 * - Shared permissions (file_permissions) will be checked in a later step
 */
async function requireFileOwnership(req, res, next) {
  const fileId = req.params.fileId || req.params.id;
  if (!fileId) {
    return res.status(400).json({ error: 'File ID required' });
  }

  try {
    const result = await pool.query('SELECT * FROM files WHERE id = $1', [fileId]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'File not found' });
    }

    const file = result.rows[0];
    const user = req.user;

    // Owner
    if (file.owner_id === user.id) {
      req.fileRecord = file;
      return next();
    }

    // Admin
    if (user.role === 'ADMIN') {
      req.fileRecord = file;
      return next();
    }

    // Teacher: can access files owned by students in the same department
    if (user.role === 'TEACHER' && user.departmentId) {
      const ownerCheck = await pool.query(
        `SELECT id, role, department_id FROM users WHERE id = $1`,
        [file.owner_id]
      );
      if (ownerCheck.rows.length > 0) {
        const owner = ownerCheck.rows[0];
        if (owner.role === 'STUDENT' && owner.department_id === user.departmentId) {
          req.fileRecord = file;
          return next();
        }
      }
    }

    // Shared permission (read access)
    const perm = await pool.query(
      `SELECT 1 FROM file_permissions
       WHERE file_id = $1 AND recipient_user_id = $2`,
      [fileId, user.id]
    );
    if (perm.rows.length > 0) {
      req.fileRecord = file;
      req.fileAccess = 'shared'; // mark as shared (read-only for now)
      return next();
    }

    return res.status(403).json({ error: 'Access denied' });
  } catch (err) {
    console.error('File ownership check error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/**
 * Verify folder access (similar rules)
 */
async function requireFolderOwnership(req, res, next) {
  const folderId = req.params.folderId || req.params.id;
  if (!folderId) {
    return res.status(400).json({ error: 'Folder ID required' });
  }

  try {
    const result = await pool.query('SELECT * FROM folders WHERE id = $1', [folderId]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Folder not found' });
    }

    const folder = result.rows[0];
    const user = req.user;

    if (folder.owner_id === user.id || user.role === 'ADMIN') {
      req.folderRecord = folder;
      return next();
    }

    // Teacher can access student folders in same department
    if (user.role === 'TEACHER' && user.departmentId) {
      const ownerCheck = await pool.query(
        `SELECT id, role, department_id FROM users WHERE id = $1`,
        [folder.owner_id]
      );
      if (ownerCheck.rows.length > 0) {
        const owner = ownerCheck.rows[0];
        if (owner.role === 'STUDENT' && owner.department_id === user.departmentId) {
          req.folderRecord = folder;
          return next();
        }
      }
    }

    return res.status(403).json({ error: 'Access denied' });
  } catch (err) {
    console.error('Folder ownership check error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = {
  requireFileOwnership,
  requireFolderOwnership,
};