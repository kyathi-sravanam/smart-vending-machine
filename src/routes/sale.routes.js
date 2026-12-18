const express = require('express');
const saleController = require('../controllers/sale.controller');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', saleController.list);
// In production, machines would send sales with their own API key.
// For now an admin can record (simulate) a sale.
router.post('/', authorize('ADMIN'), saleController.record);

module.exports = router;
