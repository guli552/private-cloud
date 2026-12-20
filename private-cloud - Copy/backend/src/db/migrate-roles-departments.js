const { pool } = require('./pool');

async function migrate() {
  const client = await pool.connect();
  try {
    console.log('Starting roles & departments migration...');
    await client.query('BEGIN');

    // 1. Create departments table
    await client.query(`
      CREATE TABLE IF NOT EXISTS departments (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name        TEXT UNIQUE NOT NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    console.log('✓ departments table ready');

    // 2. Seed default departments
    const defaultDepartments = [
      'English',
      'Russian',
      'Chinese',
      'Computer Science',
      'Mathematics',
      'Physics',
      'Chemistry',
      'Others'
    ];

    for (const name of defaultDepartments) {
      await client.query(
        `INSERT INTO departments (name)
         VALUES ($1)
         ON CONFLICT (name) DO NOTHING`,
        [name]
      );
    }
    console.log('✓ default departments seeded');

    // 3. Add department_id column
    await client.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES departments(id) ON DELETE SET NULL;
    `);
    console.log('✓ department_id column added');

    // 4. IMPORTANT: Drop the old role constraint FIRST
    await client.query(`
      ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
    `);
    console.log('✓ old role constraint dropped');

    // 5. Now safely migrate role values
    await client.query(`
      UPDATE users
      SET role = 'ADMIN'
      WHERE lower(role) = 'admin';
    `);

    await client.query(`
      UPDATE users
      SET role = 'STUDENT'
      WHERE lower(role) IN ('user', 'student') OR role IS NULL OR role = '';
    `);

    // Catch any remaining unexpected values
    await client.query(`
      UPDATE users
      SET role = 'STUDENT'
      WHERE role NOT IN ('ADMIN', 'TEACHER', 'STUDENT');
    `);
    console.log('✓ roles migrated');

    // 6. Assign departments based on old section
    await client.query(`
      UPDATE users u
      SET department_id = d.id
      FROM departments d
      WHERE u.department_id IS NULL
        AND u.role != 'ADMIN'
        AND lower(d.name) = lower(u.section);
    `);

    // Remaining users → Others
    await client.query(`
      UPDATE users
      SET department_id = (SELECT id FROM departments WHERE name = 'Others' LIMIT 1)
      WHERE department_id IS NULL
        AND role != 'ADMIN';
    `);
    console.log('✓ department assignment completed');

    // 7. Add the NEW role constraint
    await client.query(`
      ALTER TABLE users
      ADD CONSTRAINT users_role_check
      CHECK (role IN ('ADMIN', 'TEACHER', 'STUDENT'));
    `);
    console.log('✓ new role constraint added');

    // 8. Create file_permissions table
    await client.query(`
      CREATE TABLE IF NOT EXISTS file_permissions (
        id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        file_id           UUID NOT NULL REFERENCES files(id) ON DELETE CASCADE,
        recipient_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        granted_by        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        permission_type   TEXT NOT NULL DEFAULT 'read'
                          CHECK (permission_type IN ('read', 'read_download')),
        created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (file_id, recipient_user_id)
      );
    `);

    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_file_permissions_file
      ON file_permissions(file_id);
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_file_permissions_recipient
      ON file_permissions(recipient_user_id);
    `);
    console.log('✓ file_permissions table ready');

    // 9. Create folder_permissions table
    await client.query(`
      CREATE TABLE IF NOT EXISTS folder_permissions (
        id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        folder_id         UUID NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
        recipient_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        granted_by        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        permission_type   TEXT NOT NULL DEFAULT 'read'
                          CHECK (permission_type IN ('read', 'read_download')),
        created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (folder_id, recipient_user_id)
      );
    `);
    console.log('✓ folder_permissions table ready');

    // 10. Indexes
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_users_department ON users(department_id);
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    `);

    await client.query('COMMIT');
    console.log('✅ Migration completed successfully!');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Migration failed:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();