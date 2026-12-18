const express = require('express');
const locationController = require('../controllers/location.controller');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// Any logged-in user can view; only admins can change.
router.use(authenticate);

router.get('/', locationController.list);
router.get('/:id', locationController.get);
router.post('/', authorize('ADMIN'), locationController.create);
router.patch('/:id', authorize('ADMIN'), locationController.update);

module.exports = router;
