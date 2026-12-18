const pool = require('../config/db');

// Appends one row to the stock ledger. Ledger rows are never updated or deleted.
exports.create = async (fields, conn = pool) => {
  const [result] = await conn.query('INSERT INTO stock_movements SET ?', [fields]);
  return result.insertId;
};

// Turns (type, id) into a readable name, e.g. 'Route Truck 1' or 'VM-0001 A3'.
// Each LEFT JOIN only matches when the type is right, so exactly one name is found.
const endpointName = (side) => `
  CASE sm.${side}_type
    WHEN 'WAREHOUSE' THEN ${side}_w.name
    WHEN 'VEHICLE'   THEN ${side}_v.name
    WHEN 'SLOT'      THEN CONCAT(${side}_m.machine_code, ' ', ${side}_s.slot_code)
    WHEN 'SUPPLIER'  THEN 'Supplier'
    WHEN 'DISPOSAL'  THEN 'Disposal'
  END`;

const endpointJoins = (side) => `
  LEFT JOIN warehouses ${side}_w   ON sm.${side}_type = 'WAREHOUSE' AND ${side}_w.id = sm.${side}_id
  LEFT JOIN vehicles ${side}_v     ON sm.${side}_type = 'VEHICLE'   AND ${side}_v.id = sm.${side}_id
  LEFT JOIN machine_slots ${side}_s ON sm.${side}_type = 'SLOT'     AND ${side}_s.id = sm.${side}_id
  LEFT JOIN machines ${side}_m     ON ${side}_m.id = ${side}_s.machine_id`;

function buildWhere({ product_id, reason, location_type, from, to }) {
  const conditions = [];
  const params = [];
  if (product_id) {
    conditions.push('sm.product_id = ?');
    params.push(product_id);
  }
  if (reason) {
    conditions.push('sm.reason = ?');
    params.push(reason);
  }
  if (location_type) {
    conditions.push('(sm.from_type = ? OR sm.to_type = ?)');
    params.push(location_type, location_type);
  }
  if (from) {
    conditions.push('sm.created_at >= ?');
    params.push(from);
  }
  if (to) {
    conditions.push('sm.created_at < DATE_ADD(?, INTERVAL 1 DAY)');
    params.push(to);
  }
  return { where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', params };
}

exports.findAll = async (filters, { limit, offset }) => {
  const { where, params } = buildWhere(filters);
  const [rows] = await pool.query(
    `SELECT sm.*, p.sku, p.name AS product_name, u.name AS user_name,
            ${endpointName('from')} AS from_name,
            ${endpointName('to')} AS to_name
     FROM stock_movements sm
     JOIN products p ON p.id = sm.product_id
     LEFT JOIN users u ON u.id = sm.user_id
     ${endpointJoins('from')}
     ${endpointJoins('to')}
     ${where}
     ORDER BY sm.created_at DESC, sm.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  return rows;
};

exports.count = async (filters) => {
  const { where, params } = buildWhere(filters);
  const [[row]] = await pool.query(`SELECT COUNT(*) AS total FROM stock_movements sm ${where}`, params);
  return row.total;
};
