const pool = require('../config/db');

// Runs work(conn) inside a database transaction: either every query succeeds
// and is saved (COMMIT), or an error undoes all of them (ROLLBACK).
// Models accept the `conn` argument so their queries join the transaction.
module.exports = async function withTransaction(work) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release(); // always return the connection to the pool
  }
};
