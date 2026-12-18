const pool = require('../config/db');

// tasks: [{ slot_id, product_id, planned_qty }]
exports.createMany = async (visitId, tasks, conn = pool) => {
  if (tasks.length === 0) return;
  await conn.query(
    'INSERT INTO restock_tasks (visit_id, slot_id, product_id, planned_qty) VALUES ?',
    [tasks.map((t) => [visitId, t.slot_id, t.product_id, t.planned_qty])]
  );
};

// Tasks with LIVE slot data, so the operator sees the current quantity, not the planned one.
exports.findByVisit = async (visitId) => {
  const [rows] = await pool.query(
    `SELECT t.*, s.slot_code, s.current_qty, s.capacity, s.par_level, s.temp_mode,
            s.product_id AS slot_product_id, p.sku, p.name AS product_name
     FROM restock_tasks t
     JOIN machine_slots s ON s.id = t.slot_id
     JOIN products p ON p.id = t.product_id
     WHERE t.visit_id = ?
     ORDER BY s.row_no, s.col_no`,
    [visitId]
  );
  return rows;
};

// Locks the task so the same task cannot be completed twice (e.g. a double tap).
exports.findByIdForUpdate = async (id, conn) => {
  const [rows] = await conn.query(
    `SELECT t.*, s.slot_code FROM restock_tasks t
     JOIN machine_slots s ON s.id = t.slot_id
     WHERE t.id = ? FOR UPDATE OF t`,
    [id]
  );
  return rows[0];
};

exports.update = async (id, fields, conn = pool) => {
  await conn.query('UPDATE restock_tasks SET ? WHERE id = ?', [fields, id]);
};

exports.countPending = async (visitId) => {
  const [[row]] = await pool.query(
    "SELECT COUNT(*) AS pending FROM restock_tasks WHERE visit_id = ? AND status = 'PENDING'",
    [visitId]
  );
  return row.pending;
};

exports.skipPending = async (visitId, conn = pool) => {
  await conn.query("UPDATE restock_tasks SET status = 'SKIPPED' WHERE visit_id = ? AND status = 'PENDING'", [visitId]);
};
