const { Router } = require('express');
const users = require('../controllers/UserController');

const router = Router();

router.post('/register', (req, res) => users.register(req, res));
router.post('/login', (req, res) => users.login(req, res));
router.post('/forgot-password', (req, res) => users.forgotPassword(req, res));
router.post('/reset-password', (req, res) => users.resetPassword(req, res));
router.put('/profile', (req, res) => users.updateProfile(req, res));

module.exports = router;
