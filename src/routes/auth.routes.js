const express = require('express');
const authController = require('../controllers/auth.controller');
const { authenticate } = require('../middleware/auth');
const loginLimiter = require('../middleware/loginLimiter');

const router = express.Router();

router.post('/login', loginLimiter.check, authController.login);
router.get('/me', authenticate, authController.me);

module.exports = router;
