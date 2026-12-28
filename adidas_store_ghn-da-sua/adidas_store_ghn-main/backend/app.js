require('./config/env');

const express = require('express');
const cors = require('cors');
const multer = require('multer');
const adminRoutes = require('./routes/admin');
const authRoutes = require('./routes/auth');
const catalogRoutes = require('./routes/catalog');
const orderRoutes = require('./routes/orders');
const shippingRoutes = require('./routes/shipping');
const { prepareUploadDirectory } = require('./middleware/upload');

function createApp() {
  const app = express();
  // Frontend/Nginx chạy cùng máy chuyển tiếp địa chỉ thật của khách qua X-Forwarded-For
  app.set('trust proxy', 'loopback');

  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use('/uploads', express.static(prepareUploadDirectory()));

  app.use('/api/auth', authRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/ghn', shippingRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', catalogRoutes);
  app.use('/api', (req, res) => res.status(404).json({ message: 'Không tìm thấy API.' }));

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === 'LIMIT_FILE_SIZE';
      return res.status(tooLarge ? 413 : 400).json({
        message: tooLarge ? 'Ảnh tải lên vượt quá 5 MB.' : 'Tệp tải lên không hợp lệ.'
      });
    }

    if (error.status >= 400 && error.status < 500) {
      return res.status(error.status).json({ message: error.message });
    }

    console.error(error);
    res.status(500).json({ message: 'Lỗi máy chủ.' });
  });

  return app;
}

module.exports = { createApp };
