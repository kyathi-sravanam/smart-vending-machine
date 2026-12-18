const pool = require('../config/db');

// Database "now" in Japan time. Using the DB clock keeps every query consistent.
exports.now = async () => {
  const [[row]] = await pool.query('SELECT NOW() AS now');
  return row.now;
};

// Revenue and transaction count between two times (start inclusive, end exclusive).
exports.totalsBetween = async (start, end) => {
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS transactions, COALESCE(SUM(total_amount), 0) AS revenue
     FROM sales WHERE sold_at >= ? AND sold_at < ?`,
    [start, end]
  );
  return row;
};

exports.dailyRevenue = async (start, end) => {
  const [rows] = await pool.query(
    `SELECT DATE(sold_at) AS date, SUM(total_amount) AS revenue, COUNT(*) AS transactions
     FROM sales WHERE sold_at >= ? AND sold_at < ?
     GROUP BY DATE(sold_at)`,
    [start, end]
  );
  return rows;
};

exports.machineCounts = async () => {
  const [rows] = await pool.query('SELECT status, COUNT(*) AS count FROM machines GROUP BY status');
  return rows;
};

exports.topProducts = async (start, end, limit) => {
  const [rows] = await pool.query(
    `SELECT p.id, p.sku, p.name, SUM(s.quantity) AS units, SUM(s.total_amount) AS revenue
     FROM sales s JOIN products p ON p.id = s.product_id
     WHERE s.sold_at >= ? AND s.sold_at < ?
     GROUP BY p.id
     ORDER BY revenue DESC
     LIMIT ?`,
    [start, end, limit]
  );
  return rows;
};

exports.revenueByLocation = async (start, end) => {
  const [rows] = await pool.query(
    `SELECT l.id, l.name, l.location_type, SUM(s.total_amount) AS revenue, COUNT(*) AS transactions,
            COUNT(DISTINCT s.machine_id) AS machines
     FROM sales s JOIN locations l ON l.id = s.location_id
     WHERE s.sold_at >= ? AND s.sold_at < ?
     GROUP BY l.id
     ORDER BY revenue DESC`,
    [start, end]
  );
  return rows;
};

// Revenue per machine for the current period [start, end) and the previous one [prevStart, start).
// CASE inside SUM splits one scan of the sales table into two totals.
exports.machineRevenue = async (prevStart, start, end) => {
  const [rows] = await pool.query(
    `SELECT machine_id,
            SUM(CASE WHEN sold_at >= ? THEN total_amount ELSE 0 END) AS revenue,
            SUM(CASE WHEN sold_at >= ? THEN 1 ELSE 0 END)            AS transactions,
            SUM(CASE WHEN sold_at <  ? THEN total_amount ELSE 0 END) AS prev_revenue
     FROM sales
     WHERE sold_at >= ? AND sold_at < ?
     GROUP BY machine_id`,
    [start, start, start, prevStart, end]
  );
  return rows;
};
