const authService = require('../services/auth.service');
const loginLimiter = require('../middleware/loginLimiter');

// POST /api/auth/login  { email, password }
// (loginLimiter.check runs first - see auth.routes.js)
exports.login = async (req, res) => {
  const { email, password } = req.body || {};
  try {
    const result = await authService.login(email, password);
    loginLimiter.reset(req); // success clears the failure counter
    res.json(result);
  } catch (err) {
    if (err.status === 401) loginLimiter.recordFailure(req);
    throw err;
  }
};

// GET /api/auth/me -> the logged-in user (set by authenticate middleware)
exports.me = (req, res) => {
  res.json(req.user);
};
