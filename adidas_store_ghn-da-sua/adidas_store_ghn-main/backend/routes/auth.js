const { Router } = require('express');
const users = require('../controllers/UserController');
const loginLimiter = require('../services/loginLimiter');

const router = Router();

router.post('/register', (req, res) => users.register(req, res));
router.post('/login', loginLimiter, (req, res) => users.login(req, res));
router.post('/forgot-password', (req, res) => users.forgotPassword(req, res));
router.post('/reset-password', (req, res) => users.resetPassword(req, res));
router.get('/profile', users.requireAuth, (req, res) => users.getProfile(req, res));
router.put('/profile', users.requireAuth, (req, res) => users.updateProfile(req, res));
router.put('/password', users.requireAuth, loginLimiter, (req, res) => users.changePassword(req, res));

module.exports = router;
