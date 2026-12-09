const { Router } = require('express');
const users = require('../controllers/UserController');
const products = require('../controllers/ProductController');
const orders = require('../controllers/OrderController');
const { upload } = require('../middleware/upload');

const router = Router();
const uploadImage = upload.single('image');

router.use(users.verifyAdmin);
router.get('/users', (req, res) => users.getAllUsers(req, res));
router.post('/products', uploadImage, (req, res) => products.addProduct(req, res));
router.put('/products/:id', uploadImage, (req, res) => products.updateProduct(req, res));
router.put('/variants/:variantId', (req, res) => products.updateVariantStock(req, res));
router.delete('/products/:id', (req, res) => products.deleteProduct(req, res));
router.post('/slides', uploadImage, (req, res) => products.addSlide(req, res));
router.delete('/slides/:id', (req, res) => products.deleteSlide(req, res));
router.get('/orders', (req, res) => orders.getAllOrders(req, res));
router.put('/orders/:id/shipping', (req, res) => orders.updateShippingStatus(req, res));
router.post('/orders/:id/resend-email', (req, res) => orders.resendInvoiceEmail(req, res));
router.get('/export-csv', (req, res) => orders.exportOrdersCsv(req, res));

module.exports = router;
