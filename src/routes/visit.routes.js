const express = require('express');
const visitController = require('../controllers/visit.controller');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

// Viewing: operators automatically see only their own visits (checked in the service).
router.get('/', visitController.list);
router.get('/load-list', visitController.loadList); // must come before /:id
router.get('/:id', visitController.get);

// Planning: admins
router.post('/', authorize('ADMIN'), visitController.create);
router.post('/auto-plan', authorize('ADMIN'), visitController.autoPlan);
router.post('/:id/cancel', authorize('ADMIN'), visitController.cancel);

// Field work: the assigned operator (or an admin)
router.post('/:id/start', visitController.start);
router.post('/:id/complete', visitController.complete);
router.post('/:id/tasks/:taskId/complete', visitController.completeTask);
router.post('/:id/tasks/:taskId/skip', visitController.skipTask);

module.exports = router;
