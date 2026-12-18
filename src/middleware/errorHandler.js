// Translates MySQL constraint errors into friendly HTTP errors.
function fromMysqlError(err) {
  switch (err.code) {
    case 'ER_DUP_ENTRY': {
      // e.g. "Duplicate entry 'VM-0001' for key 'machines.machine_code'"
      const match = /Duplicate entry '(.*)' for key '(?:\w+\.)?(\w+)'/.exec(err.sqlMessage);
      return { status: 409, message: match ? `${match[2]} '${match[1]}' already exists` : 'Duplicate value' };
    }
    case 'ER_NO_REFERENCED_ROW_2':
      return { status: 400, message: 'A referenced record does not exist' };
    case 'ER_ROW_IS_REFERENCED_2':
      return { status: 409, message: 'This record is in use and cannot be removed' };
    case 'ER_BAD_NULL_ERROR':
    case 'ER_CHECK_CONSTRAINT_VIOLATED':
      return { status: 400, message: 'Invalid data: a required value is missing or out of range' };
    default:
      return null;
  }
}

// Express recognises an error handler by its 4 arguments.
// eslint-disable-next-line no-unused-vars
module.exports = (err, req, res, next) => {
  const mapped = fromMysqlError(err);
  const status = mapped ? mapped.status : err.status || 500;
  // 4xx = client mistakes (expected); only log full details for real server failures.
  if (status >= 500) {
    console.error(`[${req.id}] ${req.method} ${req.originalUrl}`, err);
    // Never send internal details to the browser - only an ID to find the log entry.
    return res.status(status).json({ error: 'Internal Server Error', request_id: req.id });
  }
  res.status(status).json({ error: mapped ? mapped.message : err.message });
};
