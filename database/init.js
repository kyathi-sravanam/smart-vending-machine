// Runs database/schema.sql against MySQL. Usage: npm run db:init
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

async function main() {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');

  // Connect without a database name: schema.sql creates it.
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    multipleStatements: true,
  });

  await conn.query(sql);
  await conn.end();
  console.log('Database initialised.');
}

main().catch((err) => {
  console.error('Database init failed:', err.message);
  process.exit(1);
});
