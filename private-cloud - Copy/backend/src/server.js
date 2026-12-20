const app = require('./app');
const config = require('./config');
const { startCleanupJob } = require('./jobs/cleanup');

const PORT = config.port;

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Private Cloud Storage API running on http://localhost:${PORT}`);
  console.log(`Environment: ${config.nodeEnv}`);
  console.log(`Upload directory: ${config.storage.uploadDir}`);
  console.log(`Max file size: ${config.storage.maxFileSizeMB} MB`);
  console.log(`User quota: ${config.storage.maxUserStorageGB} GB`);

  // Start background cleanup job
  startCleanupJob();
});
