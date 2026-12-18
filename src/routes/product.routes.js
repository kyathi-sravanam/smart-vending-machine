const express = require('express');
const productController = require('../controllers/product.controller');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', productController.list);
router.get('/:id', productController.get);
router.post('/', authorize('ADMIN'), productController.create);
router.patch('/:id', authorize('ADMIN'), productController.update);

module.exports = router;
