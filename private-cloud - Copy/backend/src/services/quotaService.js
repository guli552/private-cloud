const { pool } = require('../db/pool');
const config = require('../config');

/**
 * QuotaService – all storage accounting happens here.
 * storage_used includes files that are in the Recycle Bin.
 * Only permanent deletion decreases storage_used.
 */
class QuotaService {
  /**
   * Check whether the user has enough remaining quota for a new file of given size.
   * Uses SELECT FOR UPDATE to prevent race conditions on concurrent uploads.
   */
  async canUpload(userId, fileSizeBytes, client = null) {
    const db = client || pool;
    const result = await db.query(
      'SELECT storage_used FROM users WHERE id = $1 FOR UPDATE',
      [userId]
    );

    if (result.rows.length === 0) {
      throw new Error('User not found');
    }

    const used = Number(result.rows[0].storage_used);
    const remaining = config.maxUserStorageBytes - used;

    if (fileSizeBytes > config.maxFileSizeBytes) {
      return {
        allowed: false,
        reason: `File exceeds maximum size of ${config.storage.maxFileSizeMB} MB`,
        used,
        remaining,
        maxFileSize: config.maxFileSizeBytes,
      };
    }

    if (fileSizeBytes > remaining) {
      return {
        allowed: false,
        reason: `Not enough storage. You have ${(remaining / (1024 * 1024)).toFixed(1)} MB remaining.`,
        used,
        remaining,
        maxFileSize: config.maxFileSizeBytes,
      };
    }

    return {
      allowed: true,
      used,
      remaining,
      maxFileSize: config.maxFileSizeBytes,
    };
  }

  /**
   * Increase user's storage_used after a successful upload.
   * Must be called inside the same transaction that inserts the file record.
   */
  async addUsage(userId, bytes, client) {
    await client.query(
      'UPDATE users SET storage_used = storage_used + $1, updated_at = NOW() WHERE id = $2',
      [bytes, userId]
    );
  }

  /**
   * Decrease user's storage_used after permanent deletion.
   * Must be called inside the same transaction that deletes the file record.
   */
  async removeUsage(userId, bytes, client) {
    await client.query(
      `UPDATE users 
       SET storage_used = GREATEST(0, storage_used - $1), updated_at = NOW() 
       WHERE id = $2`,
      [bytes, userId]
    );
  }

  /**
   * Get current usage stats for a user.
   */
  async getUsage(userId) {
    const result = await pool.query(
      'SELECT storage_used FROM users WHERE id = $1',
      [userId]
    );
    if (result.rows.length === 0) throw new Error('User not found');

    const used = Number(result.rows[0].storage_used);
    const max = config.maxUserStorageBytes;
    const remaining = Math.max(0, max - used);

    return {
      used,
      remaining,
      max,
      usedMB: +(used / (1024 * 1024)).toFixed(2),
      remainingMB: +(remaining / (1024 * 1024)).toFixed(2),
      maxGB: config.storage.maxUserStorageGB,
      percentUsed: +((used / max) * 100).toFixed(1),
    };
  }
}

module.exports = new QuotaService();
