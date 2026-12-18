const visitService = require('../services/visit.service');
const parseId = require('../utils/parseId');

// GET /api/visits?from=&to=&operator_id=&status=
exports.list = async (req, res) => res.json(await visitService.list(req.query, req.user));

// GET /api/visits/load-list?date=&operator_id=
exports.loadList = async (req, res) => res.json(await visitService.loadList(req.query, req.user));

// GET /api/visits/:id
exports.get = async (req, res) => res.json(await visitService.get(parseId(req.params.id), req.user));

// POST /api/visits  { operator_id, machine_id, scheduled_date, notes }
exports.create = async (req, res) => res.status(201).json(await visitService.create(req.body || {}));

// POST /api/visits/auto-plan  { operator_id, scheduled_date, within_days }
exports.autoPlan = async (req, res) => res.status(201).json(await visitService.autoPlan(req.body || {}));

// POST /api/visits/:id/start | /complete | /cancel
exports.start = async (req, res) => res.json(await visitService.start(parseId(req.params.id), req.user));
exports.complete = async (req, res) =>
  res.json(await visitService.complete(parseId(req.params.id), req.body || {}, req.user));
exports.cancel = async (req, res) => res.json(await visitService.cancel(parseId(req.params.id), req.user));

// POST /api/visits/:id/tasks/:taskId/complete  { actual_qty }
exports.completeTask = async (req, res) =>
  res.json(await visitService.completeTask(parseId(req.params.id), parseId(req.params.taskId), req.body || {}, req.user));

// POST /api/visits/:id/tasks/:taskId/skip
exports.skipTask = async (req, res) =>
  res.json(await visitService.skipTask(parseId(req.params.id), parseId(req.params.taskId), req.user));
