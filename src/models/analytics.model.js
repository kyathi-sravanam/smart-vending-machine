const pool = require('../config/db');
const { buildWhere } = require('./sale.model');

// Each query groups the same filtered sales a different way.
// All use the `s` alias so the shared WHERE clause from sale.model fits.

exports.daily = async (filters) => {
  const { where, params } = buildWhere(filters);
  const [rows] = await pool.query(
    `SELECT DATE(s.sold_at) AS date, SUM(s.total_amount) AS revenue,
            COUNT(*) AS transactions, SUM(s.quantity) AS units
     FROM sales s ${where} GROUP BY DATE(s.sold_at) ORDER BY date`,
    params
  );
  return rows;
};

exports.byProduct = async (filters) => {
  const { where, params } = buildWhere(filters);
  const [rows] = await pool.query(
    `SELECT p.id, p.sku, p.name, p.category,
            SUM(s.quantity) AS units, SUM(s.total_amount) AS revenue,
            SUM(s.quantity * p.cost_price) AS cost
     FROM sales s JOIN products p ON p.id = s.product_id
     ${where} GROUP BY p.id ORDER BY revenue DESC`,
    params
  );
  return rows;
};

exports.byMachine = async (filters) => {
  const { where, params } = buildWhere(filters);
  const [rows] = await pool.query(
    `SELECT m.id, m.machine_code, l.name AS location_name,
            SUM(s.total_amount) AS revenue, COUNT(*) AS transactions, SUM(s.quantity) AS units
     FROM sales s
     JOIN machines m ON m.id = s.machine_id
     LEFT JOIN locations l ON l.id = s.location_id
     ${where} GROUP BY m.id, l.id ORDER BY revenue DESC`,
    params
  );
  return rows;
};

exports.byLocation = async (filters) => {
  const { where, params } = buildWhere(filters);
  const [rows] = await pool.query(
    `SELECT l.id, l.name, l.location_type,
            SUM(s.total_amount) AS revenue, COUNT(*) AS transactions,
            COUNT(DISTINCT s.machine_id) AS machines
     FROM sales s JOIN locations l ON l.id = s.location_id
     ${where} GROUP BY l.id ORDER BY revenue DESC`,
    params
  );
  return rows;
};

exports.byHour = async (filters) => {
  const { where, params } = buildWhere(filters);
  const [rows] = await pool.query(
    `SELECT HOUR(s.sold_at) AS hour, SUM(s.total_amount) AS revenue, COUNT(*) AS transactions
     FROM sales s ${where} GROUP BY HOUR(s.sold_at)`,
    params
  );
  return rows;
};

// WEEKDAY(): 0 = Monday ... 6 = Sunday
exports.byWeekday = async (filters) => {
  const { where, params } = buildWhere(filters);
  const [rows] = await pool.query(
    `SELECT WEEKDAY(s.sold_at) AS weekday, SUM(s.total_amount) AS revenue, COUNT(*) AS transactions,
            COUNT(DISTINCT DATE(s.sold_at)) AS days
     FROM sales s ${where} GROUP BY WEEKDAY(s.sold_at)`,
    params
  );
  return rows;
};
