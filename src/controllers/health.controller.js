const pool = require('../config/db');

// GET /api/health -> reports whether the server and database are reachable
exports.check = async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'up', time: new Date().toISOString() });
  } catch (err) {
    res.status(503).json({ status: 'error', database: 'down', message: err.code });
  }
};
