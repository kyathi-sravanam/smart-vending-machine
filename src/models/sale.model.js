const pool = require('../config/db');

// Builds the WHERE clause shared by the list and the summary.
// Dates are 'YYYY-MM-DD'; `to` is inclusive (sold before the next midnight).
function buildWhere({ from, to, machine_id, product_id, location_id, payment_method }) {
  const conditions = [];
  const params = [];
  if (from) {
    conditions.push('s.sold_at >= ?');
    params.push(from);
  }
  if (to) {
    conditions.push('s.sold_at < DATE_ADD(?, INTERVAL 1 DAY)');
    params.push(to);
  }
  if (machine_id) {
    conditions.push('s.machine_id = ?');
    params.push(machine_id);
  }
  if (product_id) {
    conditions.push('s.product_id = ?');
    params.push(product_id);
  }
  if (location_id) {
    conditions.push('s.location_id = ?');
    params.push(location_id);
  }
  if (payment_method) {
    conditions.push('s.payment_method = ?');
    params.push(payment_method);
  }
  return { where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', params };
}
exports.buildWhere = buildWhere; // reused by the analytics model

const BASE_SELECT = `
  SELECT s.*, m.machine_code, l.name AS location_name, sl.slot_code, p.sku, p.name AS product_name
  FROM sales s
  JOIN machines m ON m.id = s.machine_id
  JOIN products p ON p.id = s.product_id
  LEFT JOIN locations l ON l.id = s.location_id
  LEFT JOIN machine_slots sl ON sl.id = s.slot_id`;

exports.findAll = async (filters, { limit, offset }) => {
  const { where, params } = buildWhere(filters);
  const [rows] = await pool.query(
    `${BASE_SELECT} ${where} ORDER BY s.sold_at DESC, s.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  return rows;
};

exports.findById = async (id) => {
  const [rows] = await pool.query(`${BASE_SELECT} WHERE s.id = ?`, [id]);
  return rows[0];
};

// Totals for the filtered sales, plus a breakdown by payment method.
exports.summary = async (filters) => {
  const { where, params } = buildWhere(filters);
  const [[totals]] = await pool.query(
    `SELECT COUNT(*) AS transactions,
            COALESCE(SUM(s.quantity), 0)     AS units,
            COALESCE(SUM(s.total_amount), 0) AS revenue
     FROM sales s ${where}`,
    params
  );
  const [byPayment] = await pool.query(
    `SELECT s.payment_method, COUNT(*) AS transactions, SUM(s.total_amount) AS revenue
     FROM sales s ${where}
     GROUP BY s.payment_method
     ORDER BY revenue DESC`,
    params
  );
  return { ...totals, by_payment: byPayment };
};

exports.create = async (fields, conn = pool) => {
  const [result] = await conn.query('INSERT INTO sales SET ?', [fields]);
  return result.insertId;
};
