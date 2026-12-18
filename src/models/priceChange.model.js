const pool = require('../config/db');

const BASE_SELECT = `
  SELECT c.*, p.sku, p.name AS product_name, p.base_price AS current_base_price,
         m.machine_code, u.name AS created_by_name
  FROM scheduled_price_changes c
  JOIN products p ON p.id = c.product_id
  LEFT JOIN machines m ON m.id = c.machine_id
  LEFT JOIN users u ON u.id = c.created_by`;

exports.findAll = async ({ status } = {}) => {
  const [rows] = await pool.query(
    `${BASE_SELECT} ${status ? 'WHERE c.status = ?' : ''}
     ORDER BY c.status = 'PENDING' DESC, c.effective_at DESC`,
    status ? [status] : []
  );
  return rows;
};

exports.findById = async (id) => {
  const [rows] = await pool.query(`${BASE_SELECT} WHERE c.id = ?`, [id]);
  return rows[0];
};

exports.create = async (fields) => {
  const [result] = await pool.query('INSERT INTO scheduled_price_changes SET ?', [fields]);
  return result.insertId;
};

// Pending changes whose time has come (database clock = Japan time).
exports.findDue = async () => {
  const [rows] = await pool.query(
    "SELECT * FROM scheduled_price_changes WHERE status = 'PENDING' AND effective_at <= NOW() ORDER BY effective_at, id"
  );
  return rows;
};

// Claims a pending change. The WHERE status = 'PENDING' makes it safe to run twice:
// only the first call changes a row (affectedRows = 1), a repeat changes nothing.
exports.markApplied = async (id, oldPrice, conn) => {
  const [result] = await conn.query(
    "UPDATE scheduled_price_changes SET status = 'APPLIED', applied_at = NOW(), old_price = ? WHERE id = ? AND status = 'PENDING'",
    [oldPrice, id]
  );
  return result.affectedRows === 1;
};

exports.cancel = async (id) => {
  const [result] = await pool.query(
    "UPDATE scheduled_price_changes SET status = 'CANCELLED' WHERE id = ? AND status = 'PENDING'",
    [id]
  );
  return result.affectedRows === 1;
};
