const machineService = require('../services/machine.service');
const parseId = require('../utils/parseId');

// GET /api/machines?status=ACTIVE&location_id=1
exports.list = async (req, res) => {
  res.json(await machineService.list(req.query));
};

// GET /api/machines/:id
exports.get = async (req, res) => {
  res.json(await machineService.get(parseId(req.params.id)));
};

// POST /api/machines
exports.create = async (req, res) => {
  res.status(201).json(await machineService.create(req.body || {}));
};

// PATCH /api/machines/:id
exports.update = async (req, res) => {
  res.json(await machineService.update(parseId(req.params.id), req.body || {}));
};

// PUT /api/machines/:id/layout  { slot_rows, slot_cols }
exports.changeLayout = async (req, res) => {
  res.json(await machineService.changeLayout(parseId(req.params.id), req.body || {}));
};
