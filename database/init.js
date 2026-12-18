// Rebuilds a database: schema.sql (drops + creates tables), seed.sql, then sales history.
// Usage: npm run db:reset   (WARNING: deletes all existing data in DB_NAME)
// Also used by the integration tests to build a separate test database.
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const simulateSales = require('./simulate-sales');

const FILES = ['schema.sql', 'seed.sql'];

async function resetDatabase({ dbName = process.env.DB_NAME, withSales = true, log = console.log } = {}) {
  // The name is put into SQL text, so allow only safe characters.
  if (!/^\w+$/.test(dbName || '')) throw new Error(`Invalid database name: ${dbName}`);

  // Connect without a database name: schema.sql creates it.
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    multipleStatements: true,
    dateStrings: true, // same as the app pool: dates as text, never shifted by this PC's timezone
  });
  try {
    await conn.query("SET time_zone = '+09:00'");
    for (const file of FILES) {
      // The SQL files say `vending_db`; point them at the requested database instead.
      const sql = fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\bvending_db\b/g, `\`${dbName}\``);
      await conn.query(sql);
      log(`Ran ${file} on ${dbName}`);
    }
    if (withSales) {
      const count = await simulateSales(conn);
      log(`Generated ${count} simulated sales`);
    }
  } finally {
    await conn.end();
  }
}

module.exports = { resetDatabase };

// Run directly (npm run db:reset)
if (require.main === module) {
  resetDatabase()
    .then(() => console.log('Database reset complete.'))
    .catch((err) => {
      console.error('Database reset failed:', err.message);
      process.exit(1);
    });
}
