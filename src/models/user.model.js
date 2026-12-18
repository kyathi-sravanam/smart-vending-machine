// Models contain SQL only. `?` placeholders are filled safely by mysql2,
// which prevents SQL injection.
const pool = require('../config/db');

// Columns that are safe to send to the browser (never password_hash).
const PUBLIC_COLUMNS = 'id, name, email, role, phone, is_active, created_at';

exports.findByEmail = async (email) => {
  const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
  return rows[0];
};

exports.findById = async (id) => {
  const [rows] = await pool.query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ?`, [id]);
  return rows[0];
};

exports.findAll = async (role) => {
  let sql = `SELECT ${PUBLIC_COLUMNS} FROM users`;
  const params = [];
  if (role) {
    sql += ' WHERE role = ?';
    params.push(role);
  }
  sql += ' ORDER BY name';
  const [rows] = await pool.query(sql, params);
  return rows;
};

exports.create = async ({ name, email, passwordHash, role, phone }) => {
  const [result] = await pool.query(
    'INSERT INTO users (name, email, password_hash, role, phone) VALUES (?, ?, ?, ?, ?)',
    [name, email, passwordHash, role, phone || null]
  );
  return result.insertId;
};

// `fields` is an object like { name: 'X', is_active: 0 }; mysql2 expands `SET ?` safely.
exports.update = async (id, fields) => {
  await pool.query('UPDATE users SET ? WHERE id = ?', [fields, id]);
};
