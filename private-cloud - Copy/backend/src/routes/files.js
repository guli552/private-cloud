const express = require('express');
const multer = require('multer');
const path = require('path');
const { body, query, validationResult } = require('express-validator');
const { pool } = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { requireFileOwnership } = require('../middleware/ownership');
const storageService = require('../services/storageService');
const quotaService = require('../services/quotaService');
const config = require('../config');

const router = express.Router();

// Memory storage – we write to disk ourselves via StorageService
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.maxFileSizeBytes,
    files: 10, // allow multiple
  },
  fileFilter: (req, file, cb) => {
    // Basic safety – reject executable-looking extensions
    const forbidden = ['.exe', '.bat', '.cmd', '.sh', '.php', '.js', '.msi', '.dll'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (forbidden.includes(ext)) {
      return cb(new Error('File type not allowed'));
    }
    cb(null, true);
  },
});

// Upload one or more files into a folder (or root)
router.post(
  '/upload',
  requireAuth,
  upload.array('files', 10),
  async (req, res) => {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No files provided' });
    }

    const folderId = req.body.folderId || null;
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // Validate folder ownership if provided
      if (folderId) {
        const folderCheck = await client.query(
          'SELECT id FROM folders WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL',
          [folderId, req.user.id]
        );
        if (folderCheck.rows.length === 0) {
          await client.query('ROLLBACK');
          return res.status(404).json({ error: 'Folder not found or access denied' });
        }
      }

      const uploaded = [];
      const errors = [];

      for (const file of req.files) {
        // Quota check (locks the user row)
        const quota = await quotaService.canUpload(req.user.id, file.size, client);
        if (!quota.allowed) {
          errors.push({ name: file.originalname, error: quota.reason });
          continue;
        }

        // Save to disk
        const meta = await storageService.save(file.buffer, req.user.id, file.originalname);

        // Insert DB record
        const result = await client.query(
          `INSERT INTO files 
             (owner_id, folder_id, original_name, storage_name, storage_path, mime_type, extension, size)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id, original_name, size, mime_type, extension, created_at, folder_id`,
          [
            req.user.id,
            folderId,
            file.originalname,
            meta.storageName,
            meta.storagePath,
            file.mimetype,
            meta.extension,
            meta.size,
          ]
        );

        // Update storage_used
        await quotaService.addUsage(req.user.id, meta.size, client);

        uploaded.push(result.rows[0]);
      }

      await client.query('COMMIT');

      const usage = await quotaService.getUsage(req.user.id);

      res.status(201).json({
        message: `${uploaded.length} file(s) uploaded`,
        files: uploaded,
        errors: errors.length ? errors : undefined,
        storage: usage,
      });
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('Upload error:', err);
      if (err.message === 'File type not allowed') {
        return res.status(400).json({ error: err.message });
      }
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: `File exceeds ${config.storage.maxFileSizeMB} MB limit` });
      }
      res.status(500).json({ error: 'Upload failed' });
    } finally {
      client.release();
    }
  }
);

// List files in a folder (or root) – active only
router.get(
  '/',
  requireAuth,
  [
    query('folderId').optional().isUUID(),
    query('sort').optional().isIn(['name', 'size', 'date', 'type']),
    query('order').optional().isIn(['asc', 'desc']),
    query('search').optional().isString().trim(),
  ],
  async (req, res) => {
    const folderId = req.query.folderId || null;
    const sort = req.query.sort || 'name';
    const order = (req.query.order || 'asc').toUpperCase();
    const search = req.query.search ? `%${req.query.search}%` : null;

    let orderBy = 'original_name';
    if (sort === 'size') orderBy = 'size';
    if (sort === 'date') orderBy = 'created_at';
    if (sort === 'type') orderBy = 'extension';

    try {
      let sql = `
        SELECT id, original_name, size, mime_type, extension, created_at, updated_at, folder_id
        FROM files
        WHERE owner_id = $1 AND deleted_at IS NULL
      `;
      const params = [req.user.id];

      if (folderId) {
        sql += ` AND folder_id = $${params.length + 1}`;
        params.push(folderId);
      } else {
        sql += ` AND folder_id IS NULL`;
      }

      if (search) {
        sql += ` AND original_name ILIKE $${params.length + 1}`;
        params.push(search);
      }

      sql += ` ORDER BY ${orderBy} ${order}`;

      const result = await pool.query(sql, params);
      res.json({ files: result.rows });
    } catch (err) {
      console.error('List files error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Get single file metadata
router.get('/:fileId', requireAuth, requireFileOwnership, (req, res) => {
  const f = req.fileRecord;
  res.json({
    file: {
      id: f.id,
      originalName: f.original_name,
      size: f.size,
      mimeType: f.mime_type,
      extension: f.extension,
      createdAt: f.created_at,
      updatedAt: f.updated_at,
      folderId: f.folder_id,
      deletedAt: f.deleted_at,
    },
  });
});

// Download / stream file
router.get('/:fileId/download', requireAuth, requireFileOwnership, async (req, res) => {
  try {
    const f = req.fileRecord;

    if (f.deleted_at) {
      return res.status(410).json({ error: 'File is in recycle bin' });
    }

    // Build a safe filename that always includes the extension
    let downloadName = f.original_name || 'download';

    // If original_name lost the extension, recover it from the extension column
    if (f.extension && !downloadName.toLowerCase().endsWith('.' + f.extension.toLowerCase())) {
      downloadName = `${downloadName}.${f.extension}`;
    }

    // Remove characters that break Content-Disposition
    const safeName = downloadName.replace(/[\r\n"]/g, '_');

    // RFC 5987 encoding for UTF-8 filenames
    const encodedName = encodeURIComponent(safeName)
      .replace(/['()]/g, escape)
      .replace(/\*/g, '%2A');

    const stream = await storageService.getStream(f.storage_path);

    res.setHeader('Content-Type', f.mime_type || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeName}"; filename*=UTF-8''${encodedName}`
    );
    res.setHeader('Content-Length', f.size);
    res.setHeader('Cache-Control', 'no-cache');

    stream.pipe(res);
  } catch (err) {
    console.error('Download error:', err);
    res.status(500).json({ error: 'Download failed' });
  }
});
// Preview (same as download but inline for supported types)
router.get('/:fileId/preview', requireAuth, requireFileOwnership, async (req, res) => {
  try {
    const f = req.fileRecord;
    if (f.deleted_at) {
      return res.status(410).json({ error: 'File is in recycle bin' });
    }

    const stream = await storageService.getStream(f.storage_path);
    const inlineTypes = ['image/', 'application/pdf', 'text/'];
    const isInline = inlineTypes.some((t) => (f.mime_type || '').startsWith(t));

    res.setHeader(
  'Content-Disposition',
  `${isInline ? 'inline' : 'attachment'}; filename="${originalName.replace(/"/g, '\\"')}"; filename*=UTF-8''${encodedName}`
);
    res.setHeader('Content-Type', f.mime_type || 'application/octet-stream');
    stream.pipe(res);
  } catch (err) {
    console.error('Preview error:', err);
    res.status(500).json({ error: 'Preview failed' });
  }
});

// Rename file
router.patch(
  '/:fileId/rename',
  requireAuth,
  requireFileOwnership,
  [body('name').trim().isLength({ min: 1, max: 255 })],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const result = await pool.query(
        `UPDATE files SET original_name = $1, updated_at = NOW()
         WHERE id = $2 AND owner_id = $3 AND deleted_at IS NULL
         RETURNING id, original_name`,
        [req.body.name, req.params.fileId, req.user.id]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'File not found or already deleted' });
      }
      res.json({ file: result.rows[0] });
    } catch (err) {
      console.error('Rename error:', err);
      res.status(500).json({ error: 'Rename failed' });
    }
  }
);

// Move file to another folder
router.patch(
  '/:fileId/move',
  requireAuth,
  requireFileOwnership,
  [body('folderId').optional({ nullable: true }).isUUID()],
  async (req, res) => {
    const targetFolderId = req.body.folderId || null;

    try {
      if (targetFolderId) {
        const folderCheck = await pool.query(
          'SELECT id FROM folders WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL',
          [targetFolderId, req.user.id]
        );
        if (folderCheck.rows.length === 0) {
          return res.status(404).json({ error: 'Target folder not found' });
        }
      }

      const result = await pool.query(
        `UPDATE files SET folder_id = $1, updated_at = NOW()
         WHERE id = $2 AND owner_id = $3 AND deleted_at IS NULL
         RETURNING id, folder_id`,
        [targetFolderId, req.params.fileId, req.user.id]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'File not found or already deleted' });
      }
      res.json({ file: result.rows[0] });
    } catch (err) {
      console.error('Move error:', err);
      res.status(500).json({ error: 'Move failed' });
    }
  }
);

// Soft-delete (move to recycle bin)
router.delete('/:fileId', requireAuth, requireFileOwnership, async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const f = req.fileRecord;
    if (f.deleted_at) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'File is already in recycle bin' });
    }

    const retentionDays = config.storage.recycleRetentionDays;
    const permanentAt = new Date();
    permanentAt.setDate(permanentAt.getDate() + retentionDays);

    await client.query(
      `UPDATE files 
       SET deleted_at = NOW(), permanent_deletion_at = $1, updated_at = NOW()
       WHERE id = $2`,
      [permanentAt, f.id]
    );

    await client.query('COMMIT');
    // Note: storage_used is NOT decreased – file still counts toward quota

    res.json({ message: 'File moved to recycle bin', permanentDeletionAt: permanentAt });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Soft delete error:', err);
    res.status(500).json({ error: 'Delete failed' });
  } finally {
    client.release();
  }
});

module.exports = router;
