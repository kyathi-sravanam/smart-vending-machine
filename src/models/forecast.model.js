const pool = require('../config/db');
const { buildWhere } = require('./sale.model');

// Daily units and revenue per product (filters: from/to dates, machine, location, product).
exports.dailyByProduct = async (filters) => {
  const { where, params } = buildWhere(filters);
  const [rows] = await pool.query(
    `SELECT DATE(s.sold_at) AS date, s.product_id, p.sku, p.name AS product_name,
            SUM(s.quantity) AS units, SUM(s.total_amount) AS revenue
     FROM sales s JOIN products p ON p.id = s.product_id
     ${where}
     GROUP BY DATE(s.sold_at), s.product_id`,
    params
  );
  return rows;
};

// Daily revenue per machine.
exports.dailyByMachine = async (filters) => {
  const { where, params } = buildWhere(filters);
  const [rows] = await pool.query(
    `SELECT DATE(s.sold_at) AS date, s.machine_id, m.machine_code, l.name AS location_name,
            SUM(s.total_amount) AS revenue, SUM(s.quantity) AS units
     FROM sales s
     JOIN machines m ON m.id = s.machine_id
     LEFT JOIN locations l ON l.id = m.location_id
     ${where}
     GROUP BY DATE(s.sold_at), s.machine_id`,
    params
  );
  return rows;
};
