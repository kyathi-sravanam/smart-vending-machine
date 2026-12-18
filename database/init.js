// Rebuilds the database: runs schema.sql (drops + creates tables), then seed.sql.
// Usage: npm run db:reset   (WARNING: deletes all existing data)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const FILES = ['schema.sql', 'seed.sql'];

async function main() {
  // Connect without a database name: schema.sql creates it.
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    multipleStatements: true,
  });

  for (const file of FILES) {
    const sql = fs.readFileSync(path.join(__dirname, file), 'utf8');
    await conn.query(sql);
    console.log(`Ran ${file}`);
  }

  await conn.end();
  console.log('Database reset complete.');
}

main().catch((err) => {
  console.error('Database reset failed:', err.message);
  process.exit(1);
});
