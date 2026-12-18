const pool = require('../config/db');

// Warehouse and vehicle stock live in two tables with the same shape.
// Table/column names cannot be `?` placeholders, so they come ONLY from this fixed list.
const TABLES = {
  WAREHOUSE: { table: 'warehouse_stock', key: 'warehouse_id' },
  VEHICLE:   { table: 'vehicle_stock', key: 'vehicle_id' },
};

// Every active product with its quantity at one location (0 if none).
exports.listFor = async (type, id) => {
  const { table, key } = TABLES[type];
  const [rows] = await pool.query(
    `SELECT p.id AS product_id, p.sku, p.name AS product_name, p.category, COALESCE(st.qty, 0) AS qty
     FROM products p
     LEFT JOIN ${table} st ON st.product_id = p.id AND st.${key} = ?
     WHERE p.is_active = 1 OR st.qty > 0
     ORDER BY p.sku`,
    [id]
  );
  return rows;
};

// Reads and LOCKS the stock row so nobody else can change it until our transaction ends.
exports.lockQty = async (type, id, productId, conn) => {
  const { table, key } = TABLES[type];
  const [rows] = await conn.query(
    `SELECT qty FROM ${table} WHERE ${key} = ? AND product_id = ? FOR UPDATE`,
    [id, productId]
  );
  return rows.length ? rows[0].qty : 0;
};

// Adds stock; creates the row the first time this product arrives at this location ("upsert").
exports.increase = async (type, id, productId, qty, conn) => {
  const { table, key } = TABLES[type];
  await conn.query(
    `INSERT INTO ${table} (${key}, product_id, qty) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE qty = qty + ?`,
    [id, productId, qty, qty]
  );
};

exports.decrease = async (type, id, productId, qty, conn) => {
  const { table, key } = TABLES[type];
  await conn.query(`UPDATE ${table} SET qty = qty - ? WHERE ${key} = ? AND product_id = ?`, [qty, id, productId]);
};

// Company-wide view: where is each product right now, and how fast is it selling?
exports.overview = async () => {
  const [rows] = await pool.query(`
    SELECT p.id AS product_id, p.sku, p.name AS product_name, p.category,
           COALESCE(w.qty, 0)        AS warehouse_qty,
           COALESCE(v.qty, 0)        AS vehicle_qty,
           COALESCE(s.qty, 0)        AS machine_qty,
           COALESCE(s.capacity, 0)   AS machine_capacity,
           COALESCE(r.sold_7d, 0)    AS sold_7d
    FROM products p
    LEFT JOIN (SELECT product_id, SUM(qty) AS qty FROM warehouse_stock GROUP BY product_id) w ON w.product_id = p.id
    LEFT JOIN (SELECT product_id, SUM(qty) AS qty FROM vehicle_stock GROUP BY product_id) v ON v.product_id = p.id
    LEFT JOIN (SELECT product_id, SUM(current_qty) AS qty, SUM(capacity) AS capacity
               FROM machine_slots WHERE product_id IS NOT NULL GROUP BY product_id) s ON s.product_id = p.id
    LEFT JOIN (SELECT product_id, SUM(quantity) AS sold_7d
               FROM sales WHERE sold_at >= NOW() - INTERVAL 7 DAY GROUP BY product_id) r ON r.product_id = p.id
    WHERE p.is_active = 1 OR w.qty > 0 OR v.qty > 0 OR s.qty > 0
    ORDER BY p.sku`);
  return rows;
};

// Slots in active machines that are empty, low, or selling fast enough to run out soon.
exports.stockouts = async (withinDays) => {
  const [rows] = await pool.query(
    `SELECT s.id AS slot_id, s.slot_code, s.current_qty, s.capacity, s.par_level,
            m.id AS machine_id, m.machine_code, l.name AS location_name,
            p.id AS product_id, p.sku, p.name AS product_name,
            COALESCE(r.sold_7d, 0) AS sold_7d,
            CASE WHEN s.current_qty = 0 THEN 'SOLD_OUT'
                 WHEN s.current_qty <= s.par_level THEN 'LOW'
                 ELSE 'AT_RISK' END AS stock_status
     FROM machine_slots s
     JOIN machines m ON m.id = s.machine_id AND m.status = 'ACTIVE'
     JOIN products p ON p.id = s.product_id
     LEFT JOIN locations l ON l.id = m.location_id
     LEFT JOIN (SELECT slot_id, SUM(quantity) AS sold_7d
                FROM sales WHERE sold_at >= NOW() - INTERVAL 7 DAY GROUP BY slot_id) r ON r.slot_id = s.id
     WHERE s.current_qty <= s.par_level
        OR (r.sold_7d > 0 AND s.current_qty / (r.sold_7d / 7) <= ?)`,
    [withinDays]
  );
  return rows;
};
