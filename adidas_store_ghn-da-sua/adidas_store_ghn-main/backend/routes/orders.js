const { Router } = require('express');
const users = require('../controllers/UserController');
const orders = require('../controllers/OrderController');

const router = Router();

router.post('/quote', users.optionalAuth, (req, res) => orders.quoteOrder(req, res));
router.get('/mine', users.requireAuth, (req, res) => orders.getMyOrders(req, res));
router.post('/:code/cancel', users.requireAuth, (req, res) => orders.cancelMyOrder(req, res));
router.post('/', users.optionalAuth, (req, res) => orders.createOrder(req, res));
router.get('/track/:code', users.optionalAuth, (req, res) => orders.trackOrder(req, res));

module.exports = router;
