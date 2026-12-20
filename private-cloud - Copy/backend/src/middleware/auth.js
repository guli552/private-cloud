const { pool } = require('../db/pool');

/**
 * Require authenticated session.
 * Attaches req.user with role and department info.
 */
async function requireAuth(req, res, next) {
  if (!req.session || !req.session.userId) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const result = await pool.query(
      `SELECT u.id, u.username, u.role, u.section, u.is_active, u.must_change_password,
              u.department_id, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.id = $1`,
      [req.session.userId]
    );

    if (result.rows.length === 0) {
      req.session.destroy(() => {});
      return res.status(401).json({ error: 'User not found' });
    }

    const user = result.rows[0];

    if (!user.is_active) {
      req.session.destroy(() => {});
      return res.status(403).json({ error: 'Account is deactivated' });
    }

    req.user = {
      id: user.id,
      username: user.username,
      role: user.role,                       // ADMIN | TEACHER | STUDENT
      section: user.section,
      departmentId: user.department_id,
      departmentName: user.department_name,
      must_change_password: user.must_change_password,
      is_active: user.is_active,
    };

    next();
  } catch (err) {
    console.error('Auth middleware error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/** Require ADMIN role */
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Administrator access required' });
  }
  next();
}

/** Require TEACHER or ADMIN */
function requireTeacherOrAdmin(req, res, next) {
  if (!req.user || !['TEACHER', 'ADMIN'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Teacher or Administrator access required' });
  }
  next();
}

/** If user must change password, only allow the change-password endpoint */
function requirePasswordChanged(req, res, next) {
  if (req.user && req.user.must_change_password) {
    if (req.path === '/change-password' || req.originalUrl.endsWith('/change-password') || req.path === '/password') {
      return next();
    }
    return res.status(403).json({
      error: 'Password change required',
      mustChangePassword: true,
    });
  }
  next();
}

module.exports = {
  requireAuth,
  requireAdmin,
  requireTeacherOrAdmin,
  requirePasswordChanged,
};