const express = require('express');
const pricingController = require('../controllers/pricing.controller');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// This router is mounted at /api itself, so auth is set per route
// (a router-wide router.use(authenticate) would also catch unrelated URLs).
const admin = [authenticate, authorize('ADMIN')];

router.get('/price-schedules', authenticate, pricingController.listAllSchedules);

router.get('/price-changes', authenticate, pricingController.listChanges);
router.post('/price-changes', admin, pricingController.createChange);
router.post('/price-changes/apply-due', admin, pricingController.applyDue);
router.post('/price-changes/:id/cancel', admin, pricingController.cancelChange);

module.exports = router;
