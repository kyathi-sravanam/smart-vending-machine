// Central router: each module mounts its own routes here.
const express = require('express');

const router = express.Router();

router.use('/health', require('./health.routes'));
router.use('/auth', require('./auth.routes'));
router.use('/users', require('./user.routes'));
router.use('/locations', require('./location.routes'));
router.use('/products', require('./product.routes'));
router.use('/machines', require('./machine.routes'));
router.use('/sales', require('./sale.routes'));
router.use('/inventory', require('./inventory.routes'));
router.use('/visits', require('./visit.routes'));
router.use('/', require('./pricing.routes')); // /price-schedules, /price-changes

// Read-only reporting endpoints for any logged-in user
const { authenticate } = require('../middleware/auth');
const analyticsController = require('../controllers/analytics.controller');
router.get('/dashboard', authenticate, analyticsController.dashboard);
router.get('/analytics', authenticate, analyticsController.analytics);
router.get('/forecast', authenticate, analyticsController.forecast);

// Reports contain financial data (costs, profit, fees): admins only
const { authorize } = require('../middleware/auth');
const reportController = require('../controllers/report.controller');
router.get('/reports/:type', authenticate, authorize('ADMIN'), reportController.get);

module.exports = router;
