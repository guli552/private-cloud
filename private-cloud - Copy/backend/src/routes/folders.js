const express = require('express');
const { body, query, validationResult } = require('express-validator');
const { pool } = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { requireFolderOwnership } = require('../middleware/ownership');
const config = require('../config');

const router = express.Router();

// Create folder
router.post(
  '/',
  requireAuth,
  [
    body('name').trim().isLength({ min: 1, max: 255 }).withMessage('Folder name is required'),
    body('parentFolderId').optional({ nullable: true }).isUUID(),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { name, parentFolderId = null } = req.body;

    try {
      if (parentFolderId) {
        const parent = await pool.query(
          'SELECT id FROM folders WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL',
          [parentFolderId, req.user.id]
        );
        if (parent.rows.length === 0) {
          return res.status(404).json({ error: 'Parent folder not found' });
        }
      }

      const result = await pool.query(
        `INSERT INTO folders (owner_id, parent_folder_id, name)
         VALUES ($1, $2, $3)
         RETURNING id, name, parent_folder_id, created_at`,
        [req.user.id, parentFolderId, name]
      );

      res.status(201).json({ folder: result.rows[0] });
    } catch (err) {
      console.error('Create folder error:', err);
      if (err.code === '23505') {
        return res.status(409).json({ error: 'A folder with this name already exists here' });
      }
      res.status(500).json({ error: 'Failed to create folder' });
    }
  }
);

// List folders in a parent (or root)
router.get(
  '/',
  requireAuth,
  [
    query('parentFolderId').optional().isUUID(),
    query('search').optional().isString().trim(),
  ],
  async (req, res) => {
    const parentFolderId = req.query.parentFolderId || null;
    const search = req.query.search ? `%${req.query.search}%` : null;

    try {
      let sql = `
        SELECT id, name, parent_folder_id, created_at, updated_at
        FROM folders
        WHERE owner_id = $1 AND deleted_at IS NULL
      `;
      const params = [req.user.id];

      if (parentFolderId) {
        sql += ` AND parent_folder_id = $${params.length + 1}`;
        params.push(parentFolderId);
      } else {
        sql += ` AND parent_folder_id IS NULL`;
      }

      if (search) {
        sql += ` AND name ILIKE $${params.length + 1}`;
        params.push(search);
      }

      sql += ` ORDER BY name ASC`;

      const result = await pool.query(sql, params);
      res.json({ folders: result.rows });
    } catch (err) {
      console.error('List folders error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Get folder tree (for sidebar / navigation)
router.get('/tree', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, parent_folder_id, created_at
       FROM folders
       WHERE owner_id = $1 AND deleted_at IS NULL
       ORDER BY name`,
      [req.user.id]
    );

    // Build nested tree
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

    res.json({ tree: roots });
  } catch (err) {
    console.error('Folder tree error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Breadcrumb for a folder
router.get('/:folderId/path', requireAuth, requireFolderOwnership, async (req, res) => {
  try {
    const path = [];
    let currentId = req.params.folderId;

    while (currentId) {
      const result = await pool.query(
        `SELECT id, name, parent_folder_id FROM folders 
         WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
        [currentId, req.user.id]
      );
      if (result.rows.length === 0) break;
      const folder = result.rows[0];
      path.unshift({ id: folder.id, name: folder.name });
      currentId = folder.parent_folder_id;
    }

    res.json({ path });
  } catch (err) {
    console.error('Breadcrumb error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Rename folder
router.patch(
  '/:folderId/rename',
  requireAuth,
  requireFolderOwnership,
  [body('name').trim().isLength({ min: 1, max: 255 })],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const result = await pool.query(
        `UPDATE folders SET name = $1, updated_at = NOW()
         WHERE id = $2 AND owner_id = $3 AND deleted_at IS NULL
         RETURNING id, name`,
        [req.body.name, req.params.folderId, req.user.id]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Folder not found' });
      }
      res.json({ folder: result.rows[0] });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: 'A folder with this name already exists here' });
      }
      console.error('Rename folder error:', err);
      res.status(500).json({ error: 'Rename failed' });
    }
  }
);

// Move folder
router.patch(
  '/:folderId/move',
  requireAuth,
  requireFolderOwnership,
  [body('parentFolderId').optional({ nullable: true }).isUUID()],
  async (req, res) => {
    const targetParentId = req.body.parentFolderId || null;
    const folderId = req.params.folderId;

    try {
      // Prevent moving into itself or a descendant
      if (targetParentId) {
        if (targetParentId === folderId) {
          return res.status(400).json({ error: 'Cannot move folder into itself' });
        }

        // Check target belongs to user
        const target = await pool.query(
          'SELECT id FROM folders WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL',
          [targetParentId, req.user.id]
        );
        if (target.rows.length === 0) {
          return res.status(404).json({ error: 'Target folder not found' });
        }

        // Simple cycle check using recursive CTE
        const cycle = await pool.query(
          `WITH RECURSIVE descendants AS (
             SELECT id FROM folders WHERE id = $1
             UNION ALL
             SELECT f.id FROM folders f
             JOIN descendants d ON f.parent_folder_id = d.id
             WHERE f.deleted_at IS NULL
           )
           SELECT 1 FROM descendants WHERE id = $2`,
          [folderId, targetParentId]
        );
        if (cycle.rows.length > 0) {
          return res.status(400).json({ error: 'Cannot move folder into one of its descendants' });
        }
      }

      const result = await pool.query(
        `UPDATE folders SET parent_folder_id = $1, updated_at = NOW()
         WHERE id = $2 AND owner_id = $3 AND deleted_at IS NULL
         RETURNING id, parent_folder_id`,
        [targetParentId, folderId, req.user.id]
      );

      res.json({ folder: result.rows[0] });
    } catch (err) {
      console.error('Move folder error:', err);
      res.status(500).json({ error: 'Move failed' });
    }
  }
);

// Soft-delete folder (and all descendants)
router.delete('/:folderId', requireAuth, requireFolderOwnership, async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const folderId = req.params.folderId;
    const retentionDays = config.storage.recycleRetentionDays;
    const permanentAt = new Date();
    permanentAt.setDate(permanentAt.getDate() + retentionDays);

    // Soft-delete the folder and all descendant folders
    await client.query(
      `WITH RECURSIVE tree AS (
         SELECT id FROM folders WHERE id = $1 AND owner_id = $2
         UNION ALL
         SELECT f.id FROM folders f
         JOIN tree t ON f.parent_folder_id = t.id
         WHERE f.deleted_at IS NULL
       )
       UPDATE folders SET deleted_at = NOW(), updated_at = NOW()
       WHERE id IN (SELECT id FROM tree)`,
      [folderId, req.user.id]
    );

    // Soft-delete all files inside those folders
    await client.query(
      `WITH RECURSIVE tree AS (
         SELECT id FROM folders WHERE id = $1
         UNION ALL
         SELECT f.id FROM folders f
         JOIN tree t ON f.parent_folder_id = t.id
       )
       UPDATE files 
       SET deleted_at = NOW(), permanent_deletion_at = $2, updated_at = NOW()
       WHERE folder_id IN (SELECT id FROM tree) AND deleted_at IS NULL AND owner_id = $3`,
      [folderId, permanentAt, req.user.id]
    );

    // Also soft-delete files that were directly in this folder (already covered above)
    // and any files that might have been moved? No – the CTE covers the tree.

    await client.query('COMMIT');
    res.json({ message: 'Folder and contents moved to recycle bin', permanentDeletionAt: permanentAt });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Delete folder error:', err);
    res.status(500).json({ error: 'Delete failed' });
  } finally {
    client.release();
  }
});

module.exports = router;
