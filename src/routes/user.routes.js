const express = require('express');
const userController = require('../controllers/user.controller');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// Every route below requires a logged-in ADMIN.
router.use(authenticate, authorize('ADMIN'));

router.get('/', userController.list);
router.post('/', userController.create);
router.get('/:id', userController.get);
router.patch('/:id', userController.update);

module.exports = router;
