const pool = require('../config/db');

// Visit + operator, machine, location, truck, and a task summary.
// SUM(condition) counts the task rows where the condition is true.
const BASE_SELECT = `
  SELECT v.*,
         u.name AS operator_name,
         m.machine_code, m.status AS machine_status,
         l.name AS location_name, l.address AS location_address, l.prefecture,
         vh.name AS vehicle_name, vh.plate_no, vh.home_warehouse_id,
         COALESCE(t.task_count, 0)      AS task_count,
         COALESCE(t.done_count, 0)      AS done_count,
         COALESCE(t.skipped_count, 0)   AS skipped_count,
         COALESCE(t.planned_units, 0)   AS planned_units,
         COALESCE(t.restocked_units, 0) AS restocked_units
  FROM visits v
  JOIN users u ON u.id = v.operator_id
  JOIN machines m ON m.id = v.machine_id
  LEFT JOIN locations l ON l.id = m.location_id
  LEFT JOIN vehicles vh ON vh.id = v.vehicle_id
  LEFT JOIN (
    SELECT visit_id,
           COUNT(*)                          AS task_count,
           SUM(status = 'DONE')              AS done_count,
           SUM(status = 'SKIPPED')           AS skipped_count,
           SUM(planned_qty)                  AS planned_units,
           SUM(COALESCE(actual_qty, 0))      AS restocked_units
    FROM restock_tasks GROUP BY visit_id
  ) t ON t.visit_id = v.id`;

exports.findAll = async ({ from, to, operator_id, status }) => {
  const conditions = [];
  const params = [];
  if (from) {
    conditions.push('v.scheduled_date >= ?');
    params.push(from);
  }
  if (to) {
    conditions.push('v.scheduled_date <= ?');
    params.push(to);
  }
  if (operator_id) {
    conditions.push('v.operator_id = ?');
    params.push(operator_id);
  }
  if (status) {
    conditions.push('v.status = ?');
    params.push(status);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const [rows] = await pool.query(`${BASE_SELECT} ${where} ORDER BY v.scheduled_date, u.name, l.name, m.machine_code`, params);
  return rows;
};

exports.findById = async (id) => {
  const [rows] = await pool.query(`${BASE_SELECT} WHERE v.id = ?`, [id]);
  return rows[0];
};

// Is there already an active (not cancelled) visit for this machine on this date?
exports.findOpenForMachineDate = async (machineId, date) => {
  const [rows] = await pool.query(
    "SELECT id FROM visits WHERE machine_id = ? AND scheduled_date = ? AND status <> 'CANCELLED'",
    [machineId, date]
  );
  return rows[0];
};

exports.create = async (fields, conn = pool) => {
  const [result] = await conn.query('INSERT INTO visits SET ?', [fields]);
  return result.insertId;
};

// Status changes also stamp the matching time with the database clock (Japan time).
exports.setStatus = async (id, status, conn = pool) => {
  await conn.query(
    `UPDATE visits
     SET status = ?,
         started_at   = IF(? = 'IN_PROGRESS', NOW(), started_at),
         completed_at = IF(? = 'COMPLETED', NOW(), completed_at)
     WHERE id = ?`,
    [status, status, status, id]
  );
};

exports.update = async (id, fields, conn = pool) => {
  await conn.query('UPDATE visits SET ? WHERE id = ?', [fields, id]);
};

// Loading list: what an operator's pending tasks on a date need, per product.
exports.neededProducts = async (date, operatorId) => {
  const [rows] = await pool.query(
    `SELECT p.id AS product_id, p.sku, p.name AS product_name, SUM(t.planned_qty) AS needed
     FROM restock_tasks t
     JOIN visits v ON v.id = t.visit_id
     JOIN products p ON p.id = t.product_id
     WHERE v.scheduled_date = ? AND v.operator_id = ?
       AND v.status IN ('SCHEDULED', 'IN_PROGRESS') AND t.status = 'PENDING'
     GROUP BY p.id
     ORDER BY p.sku`,
    [date, operatorId]
  );
  return rows;
};
