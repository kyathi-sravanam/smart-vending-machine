const pricingService = require('../services/pricing.service');
const parseId = require('../utils/parseId');

// GET /api/machines/:id/price-schedules
exports.listSchedules = async (req, res) => res.json(await pricingService.listSchedules(parseId(req.params.id)));

// GET /api/price-schedules  (all machines)
exports.listAllSchedules = async (req, res) => res.json(await pricingService.listAllSchedules());

// POST /api/machines/:id/price-schedules  { name, start_time, end_time, effective_from, effective_to, items }
exports.createSchedule = async (req, res) =>
  res.status(201).json(await pricingService.createSchedule(parseId(req.params.id), req.body || {}));

// PATCH /api/machines/:id/price-schedules/:scheduleId
exports.updateSchedule = async (req, res) =>
  res.json(await pricingService.updateSchedule(parseId(req.params.id), parseId(req.params.scheduleId), req.body || {}));

// GET /api/price-changes?status=PENDING
exports.listChanges = async (req, res) => res.json(await pricingService.listChanges(req.query));

// POST /api/price-changes  { product_id, machine_id, new_price, effective_at, note }
exports.createChange = async (req, res) => res.status(201).json(await pricingService.createChange(req.body || {}, req.user));

// POST /api/price-changes/:id/cancel
exports.cancelChange = async (req, res) => res.json(await pricingService.cancelChange(parseId(req.params.id)));

// POST /api/price-changes/apply-due  (run the background job now - handy for testing/demos)
exports.applyDue = async (req, res) => res.json({ applied: await pricingService.applyDueChanges() });
