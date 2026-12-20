const express = require('express');
const { pool } = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const storageService = require('../services/storageService');
const quotaService = require('../services/quotaService');
const config = require('../config');

const router = express.Router();

// List items in recycle bin
router.get('/', requireAuth, async (req, res) => {
  try {
    const files = await pool.query(
      `SELECT id, original_name, size, mime_type, extension, deleted_at, permanent_deletion_at, folder_id
       FROM files
       WHERE owner_id = $1 AND deleted_at IS NOT NULL
       ORDER BY deleted_at DESC`,
      [req.user.id]
    );

    const folders = await pool.query(
      `SELECT id, name, parent_folder_id, deleted_at
       FROM folders
       WHERE owner_id = $1 AND deleted_at IS NOT NULL
       ORDER BY deleted_at DESC`,
      [req.user.id]
    );

    const now = new Date();
    const items = [
      ...files.rows.map((f) => ({
        type: 'file',
        id: f.id,
        name: f.original_name,
        size: f.size,
        mimeType: f.mime_type,
        extension: f.extension,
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
        // Folders inherit the 30-day window of their deletion time
        daysRemaining: Math.max(
          0,
          Math.ceil(
            (new Date(f.deleted_at).getTime() +
              config.storage.recycleRetentionDays * 24 * 60 * 60 * 1000 -
              now.getTime()) /
              (1000 * 60 * 60 * 24)
          )
        ),
      })),
    ];

    res.json({ items });
  } catch (err) {
    console.error('Recycle list error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Restore a file
router.post('/files/:fileId/restore', requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const result = await client.query(
      `SELECT * FROM files WHERE id = $1 AND owner_id = $2 AND deleted_at IS NOT NULL`,
      [req.params.fileId, req.user.id]
    );
    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'File not found in recycle bin' });
    }

    const file = result.rows[0];

    // Try to restore to original folder if it still exists and is not deleted
    let targetFolderId = file.folder_id;
    if (targetFolderId) {
      const folderCheck = await client.query(
        'SELECT id FROM folders WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL',
        [targetFolderId, req.user.id]
      );
      if (folderCheck.rows.length === 0) {
        targetFolderId = null; // fall back to root
      }
    }

    await client.query(
      `UPDATE files 
       SET deleted_at = NULL, permanent_deletion_at = NULL, folder_id = $1, updated_at = NOW()
       WHERE id = $2`,
      [targetFolderId, file.id]
    );

    await client.query('COMMIT');
    // storage_used does NOT change – file was already counted

    res.json({ message: 'File restored', folderId: targetFolderId });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Restore file error:', err);
    res.status(500).json({ error: 'Restore failed' });
  } finally {
    client.release();
  }
});

// Restore a folder (and its contents)
router.post('/folders/:folderId/restore', requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const folderResult = await client.query(
      `SELECT * FROM folders WHERE id = $1 AND owner_id = $2 AND deleted_at IS NOT NULL`,
      [req.params.folderId, req.user.id]
    );
    if (folderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Folder not found in recycle bin' });
    }

    const folder = folderResult.rows[0];

    // Determine target parent
    let targetParentId = folder.parent_folder_id;
    if (targetParentId) {
      const parentCheck = await client.query(
        'SELECT id FROM folders WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL',
        [targetParentId, req.user.id]
      );
      if (parentCheck.rows.length === 0) {
        targetParentId = null;
      }
    }

    // Restore the folder itself
    await client.query(
      `UPDATE folders SET deleted_at = NULL, parent_folder_id = $1, updated_at = NOW()
       WHERE id = $2`,
      [targetParentId, folder.id]
    );

    // Restore all descendant folders that were deleted at the same time or later
    // (simplified: restore everything under this tree that is still soft-deleted)
    await client.query(
      `WITH RECURSIVE tree AS (
         SELECT id FROM folders WHERE id = $1
         UNION ALL
         SELECT f.id FROM folders f
         JOIN tree t ON f.parent_folder_id = t.id
       )
       UPDATE folders SET deleted_at = NULL, updated_at = NOW()
       WHERE id IN (SELECT id FROM tree) AND deleted_at IS NOT NULL AND owner_id = $2`,
      [folder.id, req.user.id]
    );

    // Restore files that belonged to any of those folders
    await client.query(
      `WITH RECURSIVE tree AS (
         SELECT id FROM folders WHERE id = $1
         UNION ALL
         SELECT f.id FROM folders f
         JOIN tree t ON f.parent_folder_id = t.id
       )
       UPDATE files 
       SET deleted_at = NULL, permanent_deletion_at = NULL, updated_at = NOW()
       WHERE folder_id IN (SELECT id FROM tree) AND deleted_at IS NOT NULL AND owner_id = $2`,
      [folder.id, req.user.id]
    );

    await client.query('COMMIT');
    res.json({ message: 'Folder and contents restored', parentFolderId: targetParentId });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Restore folder error:', err);
    res.status(500).json({ error: 'Restore failed' });
  } finally {
    client.release();
  }
});

// Permanently delete a file
router.delete('/files/:fileId', requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const result = await client.query(
      `SELECT * FROM files WHERE id = $1 AND owner_id = $2 AND deleted_at IS NOT NULL`,
      [req.params.fileId, req.user.id]
    );
    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'File not found in recycle bin' });
    }

    const file = result.rows[0];

    // Delete from disk
    await storageService.delete(file.storage_path);

    // Remove DB record
    await client.query('DELETE FROM files WHERE id = $1', [file.id]);

    // Decrease storage usage
    await quotaService.removeUsage(req.user.id, file.size, client);

    await client.query('COMMIT');
    res.json({ message: 'File permanently deleted' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Permanent delete file error:', err);
    res.status(500).json({ error: 'Permanent delete failed' });
  } finally {
    client.release();
  }
});

// Empty entire recycle bin
router.delete('/empty', requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Get all deleted files for this user
    const files = await client.query(
      `SELECT id, storage_path, size FROM files 
       WHERE owner_id = $1 AND deleted_at IS NOT NULL`,
      [req.user.id]
    );

    let totalFreed = 0;
    for (const file of files.rows) {
      await storageService.delete(file.storage_path);
      totalFreed += Number(file.size);
    }

    // Delete file records
    await client.query(
      'DELETE FROM files WHERE owner_id = $1 AND deleted_at IS NOT NULL',
      [req.user.id]
    );

    // Delete folder records (soft-deleted ones)
    await client.query(
      'DELETE FROM folders WHERE owner_id = $1 AND deleted_at IS NOT NULL',
      [req.user.id]
    );

    if (totalFreed > 0) {
      await quotaService.removeUsage(req.user.id, totalFreed, client);
    }

    await client.query('COMMIT');

    const usage = await quotaService.getUsage(req.user.id);
    res.json({ message: 'Recycle bin emptied', freedBytes: totalFreed, storage: usage });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Empty recycle bin error:', err);
    res.status(500).json({ error: 'Failed to empty recycle bin' });
  } finally {
    client.release();
  }
});

module.exports = router;
