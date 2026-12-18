const pool = require('../config/db');

// slot_count = how many machine slots currently sell this product.
const BASE_SELECT = `
  SELECT p.*,
         (SELECT COUNT(*) FROM machine_slots s WHERE s.product_id = p.id) AS slot_count
  FROM products p`;

exports.findAll = async ({ active, category, search } = {}) => {
  const conditions = [];
  const params = [];
  if (active !== undefined) {
    conditions.push('p.is_active = ?');
    params.push(active);
  }
  if (category) {
    conditions.push('p.category = ?');
    params.push(category);
  }
  if (search) {
    conditions.push('(p.name LIKE ? OR p.sku LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const [rows] = await pool.query(`${BASE_SELECT} ${where} ORDER BY p.sku`, params);
  return rows;
};

exports.findById = async (id) => {
  const [rows] = await pool.query(`${BASE_SELECT} WHERE p.id = ?`, [id]);
  return rows[0];
};

exports.create = async (fields) => {
  const [result] = await pool.query('INSERT INTO products SET ?', [fields]);
  return result.insertId;
};

exports.update = async (id, fields) => {
  await pool.query('UPDATE products SET ? WHERE id = ?', [fields, id]);
};
