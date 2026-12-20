const fs = require('fs').promises;
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const config = require('../config');

/**
 * StorageService abstracts file storage.
 * Designed so it can later be swapped for S3-compatible storage.
 */
class StorageService {
  constructor() {
    this.baseDir = path.resolve(config.storage.uploadDir);
  }

  async ensureUserDir(userId) {
    const userDir = path.join(this.baseDir, userId);
    await fs.mkdir(userDir, { recursive: true });
    return userDir;
  }

  /**
   * Save a file buffer to disk.
   * Returns metadata needed for the database record.
   */
  async save(buffer, userId, originalName) {
    const userDir = await this.ensureUserDir(userId);

    // Sanitize extension
    const ext = path.extname(originalName).toLowerCase().replace(/[^a-z0-9.]/gi, '') || '';
    const storageName = `${uuidv4()}${ext}`;
    const storagePath = path.join(userDir, storageName);

    await fs.writeFile(storagePath, buffer);

    return {
      storageName,
      storagePath, // absolute path on server (never expose to client)
      size: buffer.length,
      extension: ext.replace('.', '') || null,
    };
  }

  /**
   * Get a readable stream for a stored file.
   */
  async getStream(storagePath) {
    // Basic safety: ensure path is inside our upload directory
    const resolved = path.resolve(storagePath);
    if (!resolved.startsWith(this.baseDir)) {
      throw new Error('Invalid storage path');
    }
    const { createReadStream } = require('fs');
    return createReadStream(resolved);
  }

  /**
   * Delete a file from disk. Ignores missing files.
   */
  async delete(storagePath) {
    try {
      const resolved = path.resolve(storagePath);
      if (!resolved.startsWith(this.baseDir)) {
        throw new Error('Invalid storage path');
      }
      await fs.unlink(resolved);
    } catch (err) {
      if (err.code !== 'ENOENT') {
        throw err;
      }
    }
  }

  /**
   * Check if a file exists on disk.
   */
  async exists(storagePath) {
    try {
      await fs.access(storagePath);
      return true;
    } catch {
      return false;
    }
  }
}

module.exports = new StorageService();
