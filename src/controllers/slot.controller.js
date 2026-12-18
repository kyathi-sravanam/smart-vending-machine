const slotService = require('../services/slot.service');
const parseId = require('../utils/parseId');

// GET /api/machines/:id/slots?at=2026-12-19T07:30  (at = optional price preview time)
exports.list = async (req, res) => {
  res.json(await slotService.listForMachine(parseId(req.params.id), req.query));
};

// PATCH /api/machines/:id/slots/:slotId
exports.update = async (req, res) => {
  res.json(
    await slotService.update(parseId(req.params.id), parseId(req.params.slotId), req.body || {}, req.user)
  );
};
