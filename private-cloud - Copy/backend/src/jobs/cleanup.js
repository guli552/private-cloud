const cron = require('node-cron');
const { pool } = require('../db/pool');
const storageService = require('../services/storageService');
const quotaService = require('../services/quotaService');

/**
 * Permanently delete files whose permanent_deletion_at has passed.
 * Also cleans up soft-deleted folders that no longer have any files.
 * Runs every hour.
 */
async function runCleanup() {
  const client = await pool.connect();
  try {
    console.log('[Cleanup] Starting expired recycle bin cleanup...');

    // Find expired files
    const expired = await client.query(
      `SELECT id, owner_id, storage_path, size 
       FROM files 
       WHERE deleted_at IS NOT NULL 
         AND permanent_deletion_at IS NOT NULL 
         AND permanent_deletion_at <= NOW()`
    );

    if (expired.rows.length === 0) {
      console.log('[Cleanup] No expired files found.');
      return;
    }

    console.log(`[Cleanup] Found ${expired.rows.length} expired file(s).`);

    // Group by owner for quota updates
    const byOwner = {};

    for (const file of expired.rows) {
      try {
        await storageService.delete(file.storage_path);
      } catch (err) {
        console.error(`[Cleanup] Failed to delete file from disk: ${file.storage_path}`, err.message);
      }

      if (!byOwner[file.owner_id]) byOwner[file.owner_id] = 0;
      byOwner[file.owner_id] += Number(file.size);
    }

    await client.query('BEGIN');

    // Delete DB records
    const ids = expired.rows.map((f) => f.id);
    await client.query('DELETE FROM files WHERE id = ANY($1::uuid[])', [ids]);

    // Update quotas
    for (const [ownerId, bytes] of Object.entries(byOwner)) {
      await quotaService.removeUsage(ownerId, bytes, client);
    }

    // Optionally clean empty soft-deleted folders that have no remaining children
    await client.query(`
      DELETE FROM folders f
      WHERE f.deleted_at IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM folders c WHERE c.parent_folder_id = f.id
        )
        AND NOT EXISTS (
          SELECT 1 FROM files fi WHERE fi.folder_id = f.id
        )
    `);

    await client.query('COMMIT');
    console.log(`[Cleanup] Permanently deleted ${expired.rows.length} file(s).`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[Cleanup] Error:', err);
  } finally {
    client.release();
  }
}

function startCleanupJob() {
  // Run every hour at minute 0
  cron.schedule('0 * * * *', () => {
    runCleanup().catch(console.error);
  });

  // Also run once shortly after startup
  setTimeout(() => {
    runCleanup().catch(console.error);
  }, 10000);

  console.log('[Cleanup] Scheduled job started (hourly).');
}

module.exports = { startCleanupJob, runCleanup };
