const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
require('dotenv').config();

const userController = require('./controllers/UserController');
const productController = require('./controllers/ProductController');
const orderController = require('./controllers/OrderController');
const ghnService = require('./services/GHNService');

const app = express();
const PORT = process.env.PORT || 3000;

const uploadDir = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `adidas_${Date.now()}_${Math.round(Math.random() * 1e5)}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Chỉ chấp nhận file hình ảnh (JPG, PNG, WEBP).'));
  }
});

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// ================= API XÁC THỰC & NGƯỜI DÙNG =================
app.post('/api/auth/register', (req, res) => userController.register(req, res));
app.post('/api/auth/login', (req, res) => userController.login(req, res));
app.put('/api/auth/profile', (req, res) => userController.updateProfile(req, res));

// ================= API SẢN PHẨM, BIẾN THỂ & SLIDER =================
app.get('/api/products', (req, res) => productController.getListProducts(req, res));
app.get('/api/products/:id', (req, res) => productController.getProductDetail(req, res));
app.get('/api/slides', (req, res) => productController.getSlides(req, res));
app.get('/api/coupons', (req, res) => orderController.getCoupons(req, res));

// ================= API TÍCH HỢP GIAO HÀNG NHANH (GHN) =================
app.get('/api/ghn/provinces', async (req, res) => {
  try {
    res.json(await ghnService.getProvinces());
  } catch (err) {
    res.status(500).json({ message: 'Lỗi tải danh sách Tỉnh/Thành GHN', error: err.message });
  }
});

app.get('/api/ghn/districts/:provinceId', async (req, res) => {
  try {
    res.json(await ghnService.getDistricts(req.params.provinceId));
  } catch (err) {
    res.status(500).json({ message: 'Lỗi tải danh sách Quận/Huyện GHN', error: err.message });
  }
});

app.get('/api/ghn/wards/:districtId', async (req, res) => {
  try {
    res.json(await ghnService.getWards(req.params.districtId));
  } catch (err) {
    res.status(500).json({ message: 'Lỗi tải danh sách Phường/Xã GHN', error: err.message });
  }
});

app.post('/api/ghn/calculate-fee', (req, res) => orderController.calculateShippingFee(req, res));

// ================= API ĐƠN HÀNG & TRA CỨU VẬN ĐƠN =================
app.post('/api/orders', (req, res) => orderController.createOrder(req, res));
app.get('/api/orders/track/:code', (req, res) => orderController.trackOrder(req, res));

// ================= API QUẢN TRỊ ADMIN (CÓ UPLOAD FILE ẢNH TỪ MÁY) =================
app.get('/api/admin/users', userController.verifyAdmin, (req, res) => userController.getAllUsers(req, res));
app.post('/api/admin/products', userController.verifyAdmin, upload.single('image'), (req, res) => productController.addProduct(req, res));
app.put('/api/admin/products/:id', userController.verifyAdmin, upload.single('image'), (req, res) => productController.updateProduct(req, res));
app.put('/api/admin/variants/:variantId', userController.verifyAdmin, (req, res) => productController.updateVariantStock(req, res));
app.delete('/api/admin/products/:id', userController.verifyAdmin, (req, res) => productController.deleteProduct(req, res));
app.post('/api/admin/slides', userController.verifyAdmin, upload.single('image'), (req, res) => productController.addSlide(req, res));
app.delete('/api/admin/slides/:id', userController.verifyAdmin, (req, res) => productController.deleteSlide(req, res));
app.get('/api/admin/orders', userController.verifyAdmin, (req, res) => orderController.getAllOrders(req, res));
app.put('/api/admin/orders/:id/shipping', userController.verifyAdmin, (req, res) => orderController.updateShippingStatus(req, res));
app.post('/api/admin/orders/:id/resend-email', userController.verifyAdmin, (req, res) => orderController.resendInvoiceEmail(req, res));
app.get('/api/admin/export-csv', userController.verifyAdmin, (req, res) => orderController.exportOrdersCsv(req, res));

app.listen(PORT, async () => {
  console.log(`Server ADIDAS VIETNAM dang chay tai: http://localhost:${PORT}`);
  await userController.seedDefaultUsers();
});