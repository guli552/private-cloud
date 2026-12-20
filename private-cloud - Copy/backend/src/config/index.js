require('dotenv').config();

module.exports = {
  port: parseInt(process.env.PORT, 10) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',

  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 5432,
    database: process.env.DB_NAME || 'cloudstorage',
    user: process.env.DB_USER || 'clouduser',
    password: process.env.DB_PASSWORD || 'cloudpass',
  },

  sessionSecret: process.env.SESSION_SECRET || 'dev-secret-change-me-in-production-32chars',

  admin: {
    username: process.env.ADMIN_USERNAME || 'admin',
    password: process.env.ADMIN_PASSWORD || '123123123',
  },

  storage: {
    uploadDir: process.env.UPLOAD_DIR || './uploads',
    maxFileSizeMB: parseInt(process.env.MAX_FILE_SIZE_MB, 10) || 200,
    maxUserStorageGB: parseInt(process.env.MAX_USER_STORAGE_GB, 10) || 10,
    recycleRetentionDays: parseInt(process.env.RECYCLE_RETENTION_DAYS, 10) || 30,
  },

  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',

  // Computed
  get maxFileSizeBytes() {
    return this.storage.maxFileSizeMB * 1024 * 1024;
  },
  get maxUserStorageBytes() {
    return this.storage.maxUserStorageGB * 1024 * 1024 * 1024;
  },
};
