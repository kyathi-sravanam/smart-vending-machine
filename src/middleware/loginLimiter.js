// Slows down password guessing: after MAX_FAILURES failed logins for the same
// email + IP address within WINDOW_MS, further attempts get 429 until the window ends.
//
// Kept in memory: fine for one server. With several servers behind a load balancer,
// the counters would need a shared store (e.g. Redis).
const AppError = require('../utils/AppError');

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
const failures = new Map(); // key -> { count, first }

const keyOf = (req) => `${req.ip}|${String(req.body?.email || '').trim().toLowerCase()}`;

// Remove expired entries so the map cannot grow forever.
function prune(now) {
  for (const [key, entry] of failures) {
    if (now - entry.first >= WINDOW_MS) failures.delete(key);
  }
}

// Middleware: runs before the login is checked.
exports.check = (req, res, next) => {
  const entry = failures.get(keyOf(req));
  const now = Date.now();
  if (entry && now - entry.first < WINDOW_MS && entry.count >= MAX_FAILURES) {
    const retrySeconds = Math.ceil((entry.first + WINDOW_MS - now) / 1000);
    res.setHeader('Retry-After', retrySeconds);
    return next(new AppError(429, `Too many failed logins. Try again in ${Math.ceil(retrySeconds / 60)} minute(s).`));
  }
  next();
};

exports.recordFailure = (req) => {
  const now = Date.now();
  if (failures.size > 10000) prune(now);
  const key = keyOf(req);
  const entry = failures.get(key);
  if (!entry || now - entry.first >= WINDOW_MS) failures.set(key, { count: 1, first: now });
  else entry.count++;
};

exports.reset = (req) => failures.delete(keyOf(req));

exports.MAX_FAILURES = MAX_FAILURES;
