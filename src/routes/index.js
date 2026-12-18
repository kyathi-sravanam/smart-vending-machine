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

module.exports = router;
