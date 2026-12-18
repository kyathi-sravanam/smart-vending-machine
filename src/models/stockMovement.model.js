const pool = require('../config/db');

// Appends one row to the stock ledger. Ledger rows are never updated or deleted.
exports.create = async (fields, conn = pool) => {
  const [result] = await conn.query('INSERT INTO stock_movements SET ?', [fields]);
  return result.insertId;
};
