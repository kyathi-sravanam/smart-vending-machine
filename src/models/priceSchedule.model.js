const pool = require('../config/db');

// Loads schedules and attaches their items: [{ ..., items: [{ product_id, price, sku, product_name }] }]
async function withItems(schedules) {
  if (schedules.length === 0) return schedules;
  const [items] = await pool.query(
    `SELECT i.schedule_id, i.product_id, i.price, p.sku, p.name AS product_name, p.base_price
     FROM price_schedule_items i JOIN products p ON p.id = i.product_id
     WHERE i.schedule_id IN (?) ORDER BY p.sku`,
    [schedules.map((s) => s.id)]
  );
  return schedules.map((s) => ({ ...s, items: items.filter((i) => i.schedule_id === s.id) }));
}

const BASE_SELECT = `
  SELECT ps.*, m.machine_code, l.name AS location_name
  FROM price_schedules ps
  JOIN machines m ON m.id = ps.machine_id
  LEFT JOIN locations l ON l.id = m.location_id`;

exports.findByMachine = async (machineId) => {
  const [rows] = await pool.query(`${BASE_SELECT} WHERE ps.machine_id = ? ORDER BY ps.is_active DESC, ps.start_time`, [machineId]);
  return withItems(rows);
};

exports.findAll = async () => {
  const [rows] = await pool.query(`${BASE_SELECT} ORDER BY m.machine_code, ps.is_active DESC, ps.start_time`);
  return withItems(rows);
};

exports.findById = async (id) => {
  const [rows] = await pool.query(`${BASE_SELECT} WHERE ps.id = ?`, [id]);
  return (await withItems(rows))[0];
};

exports.create = async (fields, conn = pool) => {
  const [result] = await conn.query('INSERT INTO price_schedules SET ?', [fields]);
  return result.insertId;
};

exports.update = async (id, fields, conn = pool) => {
  await conn.query('UPDATE price_schedules SET ? WHERE id = ?', [fields, id]);
};

// Replace the whole item list (simpler and safer than diffing old vs new).
exports.replaceItems = async (scheduleId, items, conn = pool) => {
  await conn.query('DELETE FROM price_schedule_items WHERE schedule_id = ?', [scheduleId]);
  if (items.length) {
    await conn.query(
      'INSERT INTO price_schedule_items (schedule_id, product_id, price) VALUES ?',
      [items.map((i) => [scheduleId, i.product_id, i.price])]
    );
  }
};
