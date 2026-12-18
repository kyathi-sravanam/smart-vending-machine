const saleService = require('../services/sale.service');

// GET /api/sales?from=2026-12-01&to=2026-12-18&machine_id=1&page=1
exports.list = async (req, res) => {
  res.json(await saleService.list(req.query));
};

// POST /api/sales  { machine_id, slot_code, quantity, payment_method }
exports.record = async (req, res) => {
  res.status(201).json(await saleService.record(req.body || {}));
};
