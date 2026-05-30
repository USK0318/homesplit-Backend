const { Router } = require('express');
const { signup, login, requestOTP, verifyOTP, resetPassword, getMe } = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');

const router = Router();

router.post('/signup', signup);
router.post('/login', login);
router.post('/request-otp', requestOTP);
router.post('/verify-otp', verifyOTP);
router.post('/reset-password', resetPassword);
router.get('/me', authenticate, getMe);

module.exports = router;
