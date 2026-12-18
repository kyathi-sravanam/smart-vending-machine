const authService = require('../services/auth.service');

// POST /api/auth/login  { email, password }
exports.login = async (req, res) => {
  const { email, password } = req.body || {};
  res.json(await authService.login(email, password));
};

// GET /api/auth/me -> the logged-in user (set by authenticate middleware)
exports.me = (req, res) => {
  res.json(req.user);
};
