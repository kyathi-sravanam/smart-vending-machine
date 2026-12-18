const express = require('express');
const inventoryController = require('../controllers/inventory.controller');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

// Any logged-in user can view inventory
router.get('/overview', inventoryController.overview);
router.get('/stockouts', inventoryController.stockouts);
router.get('/warehouses', inventoryController.warehouses);
router.get('/warehouses/:id/stock', inventoryController.warehouseStock);
router.get('/vehicles', inventoryController.vehicles);
router.get('/vehicles/:id/stock', inventoryController.vehicleStock);
router.get('/movements', inventoryController.movements);

// Field work: operators (own vehicle only - checked in the service) and admins
router.post('/transfer', authorize('ADMIN', 'OPERATOR'), inventoryController.transfer);
router.post('/restock', authorize('ADMIN', 'OPERATOR'), inventoryController.restock);

// Office work: admins only
router.post('/purchase', authorize('ADMIN'), inventoryController.purchase);
router.post('/adjust', authorize('ADMIN'), inventoryController.adjust);

module.exports = router;
