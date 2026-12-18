const pool = require('../config/db');

const DEFAULT_CAPACITY = 30;
const DEFAULT_PAR_LEVEL = 8;

// Creates an empty rows x cols grid of slots (A1, A2 ... B1 ...) for a new machine.
// `conn` lets this run inside the caller's transaction.
exports.createGrid = async (machineId, rows, cols, conn = pool) => {
  const values = [];
  for (let row = 1; row <= rows; row++) {
    for (let col = 1; col <= cols; col++) {
      const code = String.fromCharCode(64 + row) + col; // 65 = 'A'
      values.push([machineId, code, row, col, DEFAULT_CAPACITY, DEFAULT_PAR_LEVEL]);
    }
  }
  // `VALUES ?` with a nested array = one multi-row INSERT (fast, single round trip).
  await conn.query(
    'INSERT INTO machine_slots (machine_id, slot_code, row_no, col_no, capacity, par_level) VALUES ?',
    [values]
  );
};
