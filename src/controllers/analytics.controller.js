const dashboardService = require('../services/dashboard.service');
const analyticsService = require('../services/analytics.service');

// GET /api/dashboard
exports.dashboard = async (req, res) => {
  res.json(await dashboardService.get());
};

// GET /api/analytics?from=2026-11-01&to=2026-11-30&machine_id=&location_id=&product_id=
exports.analytics = async (req, res) => {
  res.json(await analyticsService.get(req.query));
};
