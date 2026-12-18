const pool = require('../config/db');
const { buildWhere } = require('./sale.model');

// Sales grouped one of several ways. Group SQL comes ONLY from this fixed list
// (never from user input), because GROUP BY / ORDER BY cannot use ? placeholders.
// Cost uses the product's current cost price (cost is not stored per sale).
const SALES_GROUPS = {
  day:      { select: 'DATE(s.sold_at) AS date', group: 'DATE(s.sold_at)', order: 'date' },
  product:  { select: 'p.sku, p.name AS product_name, p.category', group: 'p.id', order: 'revenue DESC' },
  machine:  { select: 'm.machine_code, l.name AS location_name', group: 'm.id, l.id', order: 'revenue DESC' },
  location: { select: 'l.name AS location_name, l.location_type', group: 'l.id', order: 'revenue DESC' },
  payment:  { select: 's.payment_method', group: 's.payment_method', order: 'revenue DESC' },
};
exports.SALES_GROUPS = Object.keys(SALES_GROUPS);

exports.sales = async (groupBy, filters) => {
  const g = SALES_GROUPS[groupBy];
  const { where, params } = buildWhere(filters);
  const [rows] = await pool.query(
    `SELECT ${g.select},
            COUNT(*) AS transactions, SUM(s.quantity) AS units,
            SUM(s.total_amount) AS revenue, SUM(s.quantity * p.cost_price) AS cost
     FROM sales s
     JOIN products p ON p.id = s.product_id
     JOIN machines m ON m.id = s.machine_id
     LEFT JOIN locations l ON l.id = s.location_id
     ${where}
     GROUP BY ${g.group}
     ORDER BY ${g.order}`,
    params
  );
  return rows;
};

// Stock now (per place) + what happened to it during [from, to].
exports.inventory = async (from, to) => {
  const [rows] = await pool.query(
    `SELECT p.sku, p.name AS product_name, p.category, p.cost_price,
            COALESCE(w.qty, 0) AS warehouse_qty,
            COALESCE(v.qty, 0) AS vehicle_qty,
            COALESCE(sl.qty, 0) AS machine_qty,
            COALESCE(sa.sold, 0) AS sold,
            COALESCE(mv.purchased, 0) AS purchased,
            COALESCE(mv.restocked, 0) AS restocked,
            COALESCE(mv.disposed, 0) AS disposed,
            COALESCE(mv.adjusted, 0) AS adjusted
     FROM products p
     LEFT JOIN (SELECT product_id, SUM(qty) AS qty FROM warehouse_stock GROUP BY product_id) w ON w.product_id = p.id
     LEFT JOIN (SELECT product_id, SUM(qty) AS qty FROM vehicle_stock GROUP BY product_id) v ON v.product_id = p.id
     LEFT JOIN (SELECT product_id, SUM(current_qty) AS qty FROM machine_slots
                WHERE product_id IS NOT NULL GROUP BY product_id) sl ON sl.product_id = p.id
     LEFT JOIN (SELECT product_id, SUM(quantity) AS sold FROM sales
                WHERE sold_at >= ? AND sold_at < DATE_ADD(?, INTERVAL 1 DAY) GROUP BY product_id) sa ON sa.product_id = p.id
     LEFT JOIN (SELECT product_id,
                       SUM(CASE WHEN reason = 'PURCHASE' THEN qty ELSE 0 END) AS purchased,
                       SUM(CASE WHEN reason = 'RESTOCK'  THEN qty ELSE 0 END) AS restocked,
                       SUM(CASE WHEN reason = 'DISPOSAL' THEN qty ELSE 0 END) AS disposed,
                       -- adjustments add stock when they have a destination, remove it when they have a source
                       SUM(CASE WHEN reason = 'ADJUSTMENT' THEN IF(to_type IS NOT NULL, qty, -qty) ELSE 0 END) AS adjusted
                FROM stock_movements
                WHERE created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)
                GROUP BY product_id) mv ON mv.product_id = p.id
     WHERE p.is_active = 1 OR w.qty > 0 OR v.qty > 0 OR sl.qty > 0
     ORDER BY p.sku`,
    [from, to, from, to]
  );
  return rows;
};

// Per machine for [from, to]: sales, profit, field work.
exports.machines = async (from, to) => {
  const [rows] = await pool.query(
    `SELECT m.id, m.machine_code, l.name AS location_name, m.status,
            COALESCE(sa.transactions, 0) AS transactions,
            COALESCE(sa.units, 0)        AS units,
            COALESCE(sa.revenue, 0)      AS revenue,
            COALESCE(sa.cost, 0)         AS cost,
            COALESCE(vi.visits, 0)       AS visits,
            COALESCE(rs.restocked, 0)    AS restocked
     FROM machines m
     LEFT JOIN locations l ON l.id = m.location_id
     LEFT JOIN (SELECT s.machine_id, COUNT(*) AS transactions, SUM(s.quantity) AS units,
                       SUM(s.total_amount) AS revenue, SUM(s.quantity * p.cost_price) AS cost
                FROM sales s JOIN products p ON p.id = s.product_id
                WHERE s.sold_at >= ? AND s.sold_at < DATE_ADD(?, INTERVAL 1 DAY)
                GROUP BY s.machine_id) sa ON sa.machine_id = m.id
     LEFT JOIN (SELECT machine_id, COUNT(*) AS visits FROM visits
                WHERE status = 'COMPLETED' AND scheduled_date BETWEEN ? AND ?
                GROUP BY machine_id) vi ON vi.machine_id = m.id
     LEFT JOIN (SELECT sl.machine_id, SUM(sm.qty) AS restocked
                FROM stock_movements sm JOIN machine_slots sl ON sl.id = sm.to_id
                WHERE sm.reason = 'RESTOCK' AND sm.to_type = 'SLOT'
                  AND sm.created_at >= ? AND sm.created_at < DATE_ADD(?, INTERVAL 1 DAY)
                GROUP BY sl.machine_id) rs ON rs.machine_id = m.id
     ORDER BY revenue DESC, m.machine_code`,
    [from, to, from, to, from, to]
  );
  return rows;
};

// Per location for one month [start, nextMonthStart): revenue for the fee calculation.
exports.settlement = async (start, end) => {
  const [rows] = await pool.query(
    `SELECT l.id, l.name AS location_name, l.location_type, l.fee_fixed_monthly, l.fee_percent,
            l.contact_name,
            COALESCE(sa.revenue, 0)      AS revenue,
            COALESCE(sa.transactions, 0) AS transactions,
            COALESCE(sa.cost, 0)         AS cost,
            COALESCE(sa.machines, 0)     AS machines
     FROM locations l
     LEFT JOIN (SELECT s.location_id, SUM(s.total_amount) AS revenue, COUNT(*) AS transactions,
                       SUM(s.quantity * p.cost_price) AS cost, COUNT(DISTINCT s.machine_id) AS machines
                FROM sales s JOIN products p ON p.id = s.product_id
                WHERE s.sold_at >= ? AND s.sold_at < ?
                GROUP BY s.location_id) sa ON sa.location_id = l.id
     WHERE l.is_active = 1 OR sa.revenue > 0
     ORDER BY revenue DESC`,
    [start, end]
  );
  return rows;
};
