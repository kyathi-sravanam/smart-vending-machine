const pool = require('../config/db');

// Machine + location name + slot summary. The subquery `s` aggregates slots per machine;
// SUM(condition) counts the rows where the condition is true.
const BASE_SELECT = `
  SELECT m.*,
         l.name AS location_name,
         COALESCE(s.slot_count, 0)      AS slot_count,
         COALESCE(s.empty_slots, 0)     AS empty_slots,
         COALESCE(s.low_stock_slots, 0) AS low_stock_slots,
         COALESCE(s.total_qty, 0)       AS total_qty,
         COALESCE(s.total_capacity, 0)  AS total_capacity
  FROM machines m
  LEFT JOIN locations l ON l.id = m.location_id
  LEFT JOIN (
    SELECT machine_id,
           COUNT(*) AS slot_count,
           SUM(product_id IS NOT NULL AND current_qty = 0)          AS empty_slots,
           SUM(product_id IS NOT NULL AND current_qty <= par_level) AS low_stock_slots,
           SUM(current_qty) AS total_qty,
           SUM(capacity)    AS total_capacity
    FROM machine_slots
    GROUP BY machine_id
  ) s ON s.machine_id = m.id`;

exports.findAll = async ({ status, locationId } = {}) => {
  const conditions = [];
  const params = [];
  if (status) {
    conditions.push('m.status = ?');
    params.push(status);
  }
  if (locationId) {
    conditions.push('m.location_id = ?');
    params.push(locationId);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const [rows] = await pool.query(`${BASE_SELECT} ${where} ORDER BY m.machine_code`, params);
  return rows;
};

exports.findById = async (id) => {
  const [rows] = await pool.query(`${BASE_SELECT} WHERE m.id = ?`, [id]);
  return rows[0];
};

exports.create = async (fields, conn = pool) => {
  const [result] = await conn.query('INSERT INTO machines SET ?', [fields]);
  return result.insertId;
};

exports.update = async (id, fields, conn = pool) => {
  await conn.query('UPDATE machines SET ? WHERE id = ?', [fields, id]);
};
