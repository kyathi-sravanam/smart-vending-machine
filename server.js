// Entry point: load and check configuration, start the HTTP server and background jobs.
require('dotenv').config({ quiet: true });
const { assertConfig } = require('./src/config/env');

try {
  assertConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1); // refuse to start with a broken configuration
}

const app = require('./src/app');
const pool = require('./src/config/db');

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  require('./src/jobs/priceChangeJob').start();
});

// Graceful shutdown (Ctrl+C, or systemd/Docker stopping the service): stop accepting
// new requests, let running ones finish, then close the database connections.
function shutdown(signal) {
  console.log(`${signal} received, shutting down...`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref(); // force-quit if something hangs
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
