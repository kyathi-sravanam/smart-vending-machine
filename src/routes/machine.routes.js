const express = require('express');
const machineController = require('../controllers/machine.controller');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', machineController.list);
router.get('/:id', machineController.get);
router.post('/', authorize('ADMIN'), machineController.create);
router.patch('/:id', authorize('ADMIN'), machineController.update);

module.exports = router;
