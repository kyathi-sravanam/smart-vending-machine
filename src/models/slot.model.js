const pool = require('../config/db');

const DEFAULT_CAPACITY = 30;
const DEFAULT_PAR_LEVEL = 8;

// Slot + product details. effective_price = slot override, else product base price.
// (Time-based price schedules are applied on top of this in Phase 9.)
const BASE_SELECT = `
  SELECT s.*,
         p.sku,
         p.name       AS product_name,
         p.temp_type  AS product_temp_type,
         p.base_price,
         p.is_active  AS product_active,
         COALESCE(s.price, p.base_price) AS effective_price,
         CASE
           WHEN s.product_id IS NULL        THEN 'UNASSIGNED'
           WHEN s.current_qty = 0           THEN 'SOLD_OUT'
           WHEN s.current_qty <= s.par_level THEN 'LOW'
           ELSE 'OK'
         END AS stock_status
  FROM machine_slots s
  LEFT JOIN products p ON p.id = s.product_id`;

exports.findByMachine = async (machineId, conn = pool) => {
  const [rows] = await conn.query(`${BASE_SELECT} WHERE s.machine_id = ? ORDER BY s.row_no, s.col_no`, [machineId]);
  return rows;
};

exports.findById = async (id, conn = pool) => {
  const [rows] = await conn.query(`${BASE_SELECT} WHERE s.id = ?`, [id]);
  return rows[0];
};

// FOR UPDATE locks the slot row until the transaction ends. If two customers buy
// the last can at the same moment, the second request waits, then sees qty = 0.
exports.findByCodeForUpdate = async (machineId, slotCode, conn) => {
  const [rows] = await conn.query(
    `${BASE_SELECT} WHERE s.machine_id = ? AND s.slot_code = ? FOR UPDATE OF s`,
    [machineId, slotCode]
  );
  return rows[0];
};

// Relative update (qty = qty - n) is safe even if the value changed since we read it.
exports.decreaseQty = async (id, quantity, conn = pool) => {
  await conn.query('UPDATE machine_slots SET current_qty = current_qty - ? WHERE id = ?', [quantity, id]);
};

exports.increaseQty = async (id, quantity, conn = pool) => {
  await conn.query('UPDATE machine_slots SET current_qty = current_qty + ? WHERE id = ?', [quantity, id]);
};

exports.update = async (id, fields, conn = pool) => {
  await conn.query('UPDATE machine_slots SET ? WHERE id = ?', [fields, id]);
};

// positions: [{ row, col }] -> empty slots named A1, A2 ... B1 ...
exports.createSlots = async (machineId, positions, conn = pool) => {
  if (positions.length === 0) return;
  const values = positions.map(({ row, col }) => [
    machineId,
    String.fromCharCode(64 + row) + col, // 65 = 'A'
    row,
    col,
    DEFAULT_CAPACITY,
    DEFAULT_PAR_LEVEL,
  ]);
  // `VALUES ?` with a nested array = one multi-row INSERT (fast, single round trip).
  await conn.query(
    'INSERT INTO machine_slots (machine_id, slot_code, row_no, col_no, capacity, par_level) VALUES ?',
    [values]
  );
};

// Creates a full rows x cols grid for a new machine.
exports.createGrid = async (machineId, rows, cols, conn = pool) => {
  const positions = [];
  for (let row = 1; row <= rows; row++) {
    for (let col = 1; col <= cols; col++) positions.push({ row, col });
  }
  await exports.createSlots(machineId, positions, conn);
};

exports.deleteByIds = async (ids, conn = pool) => {
  if (ids.length === 0) return;
  await conn.query('DELETE FROM machine_slots WHERE id IN (?)', [ids]);
};
