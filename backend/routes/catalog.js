const { Router } = require('express');
const products = require('../controllers/ProductController');

const router = Router();

router.get('/products', (req, res) => products.getListProducts(req, res));
router.get('/products/:id', (req, res) => products.getProductDetail(req, res));
router.get('/slides', (req, res) => products.getSlides(req, res));

module.exports = router;
