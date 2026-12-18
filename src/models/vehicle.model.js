const pool = require('../config/db');

const BASE_SELECT = `
  SELECT v.*, u.name AS operator_name, w.name AS home_warehouse_name,
         COALESCE(t.units, 0) AS total_units
  FROM vehicles v
  LEFT JOIN users u ON u.id = v.assigned_operator_id
  LEFT JOIN warehouses w ON w.id = v.home_warehouse_id
  LEFT JOIN (SELECT vehicle_id, SUM(qty) AS units FROM vehicle_stock GROUP BY vehicle_id) t ON t.vehicle_id = v.id`;

exports.findAll = async () => {
  const [rows] = await pool.query(`${BASE_SELECT} ORDER BY v.name`);
  return rows;
};

exports.findById = async (id) => {
  const [rows] = await pool.query(`${BASE_SELECT} WHERE v.id = ?`, [id]);
  return rows[0];
};
