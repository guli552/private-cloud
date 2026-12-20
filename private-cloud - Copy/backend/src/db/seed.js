const bcrypt = require('bcrypt');
const { pool } = require('./pool');
const config = require('../config');

async function seed() {
  const client = await pool.connect();
  try {
    console.log('Seeding database...');

    // Check if admin already exists
    const existing = await client.query(
      'SELECT id FROM users WHERE username = $1',
      [config.admin.username]
    );

    if (existing.rows.length > 0) {
      console.log(`Admin user "${config.admin.username}" already exists. Skipping seed.`);
      return;
    }

    const passwordHash = await bcrypt.hash(config.admin.password, 12);

    await client.query(
      `INSERT INTO users (username, password_hash, section, role, is_active, must_change_password)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        config.admin.username,
        passwordHash,
        'Others',
        'admin',
        true,
        true, // Force password change on first login
      ]
    );

    console.log(`Admin user "${config.admin.username}" created successfully.`);
    console.log('IMPORTANT: Change the admin password on first login.');
  } catch (err) {
    console.error('Seed failed:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
