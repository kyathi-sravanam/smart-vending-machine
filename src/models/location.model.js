const pool = require('../config/db');

// LEFT JOIN keeps locations that have zero machines (COUNT = 0).
const BASE_SELECT = `
  SELECT l.*, COUNT(m.id) AS machine_count
  FROM locations l
  LEFT JOIN machines m ON m.location_id = l.id`;

exports.findAll = async ({ active } = {}) => {
  const params = [];
  let where = '';
  if (active !== undefined) {
    where = 'WHERE l.is_active = ?';
    params.push(active);
  }
  const [rows] = await pool.query(`${BASE_SELECT} ${where} GROUP BY l.id ORDER BY l.name`, params);
  return rows;
};

exports.findById = async (id) => {
  const [rows] = await pool.query(`${BASE_SELECT} WHERE l.id = ? GROUP BY l.id`, [id]);
  return rows[0];
};

exports.create = async (fields) => {
  const [result] = await pool.query('INSERT INTO locations SET ?', [fields]);
  return result.insertId;
};

exports.update = async (id, fields) => {
  await pool.query('UPDATE locations SET ? WHERE id = ?', [fields, id]);
};
