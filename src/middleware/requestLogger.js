// Gives every request an ID and logs one line per API call when it finishes.
// The ID is also sent back in the X-Request-Id header (and in 500 error bodies), so a
// user's "it failed" can be matched to the exact log line.
//
// Production: one JSON object per line (easy for log tools to search).
// Development: short readable text.
const crypto = require('crypto');

module.exports = (req, res, next) => {
  req.id = crypto.randomUUID().slice(0, 8);
  res.setHeader('X-Request-Id', req.id);
  const start = process.hrtime.bigint();

  res.on('finish', () => {
    if (!req.originalUrl.startsWith('/api') || process.env.LOG_REQUESTS === 'false') return;
    const entry = {
      time: new Date().toISOString(),
      id: req.id,
      method: req.method,
      path: req.originalUrl.split('?')[0], // no query string: it can contain personal data
      status: res.statusCode,
      ms: Math.round(Number(process.hrtime.bigint() - start) / 1e6),
      user: req.user?.id ?? null,
    };
    if (process.env.NODE_ENV === 'production') {
      console.log(JSON.stringify(entry));
    } else {
      console.log(`${entry.time.slice(11, 19)} ${entry.id} ${entry.method} ${entry.path} ${entry.status} ${entry.ms}ms${entry.user ? ` user=${entry.user}` : ''}`);
    }
  });
  next();
};
