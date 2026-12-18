const pool = require('../config/db');

const BASE_SELECT = `
  SELECT w.*, COALESCE(SUM(ws.qty), 0) AS total_units
  FROM warehouses w
  LEFT JOIN warehouse_stock ws ON ws.warehouse_id = w.id`;

exports.findAll = async () => {
  const [rows] = await pool.query(`${BASE_SELECT} GROUP BY w.id ORDER BY w.name`);
  return rows;
};

exports.findById = async (id) => {
  const [rows] = await pool.query(`${BASE_SELECT} WHERE w.id = ? GROUP BY w.id`, [id]);
  return rows[0];
};
