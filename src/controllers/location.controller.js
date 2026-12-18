const locationService = require('../services/location.service');
const parseId = require('../utils/parseId');

// GET /api/locations?active=1
exports.list = async (req, res) => {
  res.json(await locationService.list(req.query));
};

// GET /api/locations/:id
exports.get = async (req, res) => {
  res.json(await locationService.get(parseId(req.params.id)));
};

// POST /api/locations
exports.create = async (req, res) => {
  res.status(201).json(await locationService.create(req.body || {}));
};

// PATCH /api/locations/:id
exports.update = async (req, res) => {
  res.json(await locationService.update(parseId(req.params.id), req.body || {}));
};
