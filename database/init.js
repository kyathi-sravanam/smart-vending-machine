// Rebuilds the database: schema.sql (drops + creates tables), seed.sql, then sales history.
// Usage: npm run db:reset   (WARNING: deletes all existing data)
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const simulateSales = require('./simulate-sales');

const FILES = ['schema.sql', 'seed.sql'];

async function main() {
  // Connect without a database name: schema.sql creates it.
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    multipleStatements: true,
    dateStrings: true, // same as the app pool: dates as text, never shifted by this PC's timezone
  });
  await conn.query("SET time_zone = '+09:00'");

  for (const file of FILES) {
    const sql = fs.readFileSync(path.join(__dirname, file), 'utf8');
    await conn.query(sql);
    console.log(`Ran ${file}`);
  }

  const count = await simulateSales(conn);
  console.log(`Generated ${count} simulated sales`);

  await conn.end();
  console.log('Database reset complete.');
}

main().catch((err) => {
  console.error('Database reset failed:', err.message);
  process.exit(1);
});
