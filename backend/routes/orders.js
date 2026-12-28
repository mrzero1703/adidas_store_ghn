const { Router } = require('express');
const orders = require('../controllers/OrderController');

const router = Router();

router.post('/', (req, res) => orders.createOrder(req, res));
router.get('/track/:code', (req, res) => orders.trackOrder(req, res));

module.exports = router;
