// A connection pool reuses a few open MySQL connections
// instead of opening a new one for every request.
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  timezone: '+09:00',   // Japan Standard Time
  dateStrings: true,    // return dates as '2026-04-01' text, not JS Date objects (avoids timezone shifts)
  decimalNumbers: true, // return DECIMAL/SUM() results as numbers, not strings
});

// Make MySQL's NOW(), CURDATE() and CURRENT_TIMESTAMP use Japan time on every
// connection, whatever timezone this computer is set to.
pool.on('connection', (conn) => {
  conn.query("SET time_zone = '+09:00'");
});

module.exports = pool;
