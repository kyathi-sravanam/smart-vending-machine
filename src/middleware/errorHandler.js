// Express recognises an error handler by its 4 arguments.
// eslint-disable-next-line no-unused-vars
module.exports = (err, req, res, next) => {
  const status = err.status || 500;
  // 4xx = client mistakes (expected); only log full details for real server failures.
  if (status >= 500) console.error(err);
  res.status(status).json({
    error: status === 500 ? 'Internal Server Error' : err.message,
  });
};
