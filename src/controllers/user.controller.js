const userService = require('../services/user.service');
const parseId = require('../utils/parseId');

// GET /api/users?role=OPERATOR
exports.list = async (req, res) => {
  res.json(await userService.list(req.query.role));
};

// GET /api/users/:id
exports.get = async (req, res) => {
  res.json(await userService.get(parseId(req.params.id)));
};

// POST /api/users
exports.create = async (req, res) => {
  res.status(201).json(await userService.create(req.body || {}));
};

// PATCH /api/users/:id
exports.update = async (req, res) => {
  res.json(await userService.update(parseId(req.params.id), req.body || {}, req.user));
};
