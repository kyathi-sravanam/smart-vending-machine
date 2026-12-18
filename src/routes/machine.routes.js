const express = require('express');
const machineController = require('../controllers/machine.controller');
const slotController = require('../controllers/slot.controller');
const pricingController = require('../controllers/pricing.controller');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', machineController.list);
router.get('/:id', machineController.get);
router.post('/', authorize('ADMIN'), machineController.create);
router.patch('/:id', authorize('ADMIN'), machineController.update);
router.put('/:id/layout', authorize('ADMIN'), machineController.changeLayout);

// Slots are nested under their machine: /api/machines/:id/slots
router.get('/:id/slots', slotController.list);
router.patch('/:id/slots/:slotId', authorize('ADMIN'), slotController.update);

// Time-of-day price schedules: /api/machines/:id/price-schedules
router.get('/:id/price-schedules', pricingController.listSchedules);
router.post('/:id/price-schedules', authorize('ADMIN'), pricingController.createSchedule);
router.patch('/:id/price-schedules/:scheduleId', authorize('ADMIN'), pricingController.updateSchedule);

module.exports = router;
