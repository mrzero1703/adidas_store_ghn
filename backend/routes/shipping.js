const { Router } = require('express');
const ghn = require('../services/GHNService');
const orders = require('../controllers/OrderController');

const router = Router();

router.get('/provinces', async (req, res) => {
  try {
    res.json(await ghn.getProvinces());
  } catch (error) {
    res.status(500).json({ message: 'Lỗi tải danh sách Tỉnh/Thành GHN', error: error.message });
  }
});

router.get('/districts/:provinceId', async (req, res) => {
  try {
    res.json(await ghn.getDistricts(req.params.provinceId));
  } catch (error) {
    res.status(500).json({ message: 'Lỗi tải danh sách Quận/Huyện GHN', error: error.message });
  }
});

router.get('/wards/:districtId', async (req, res) => {
  try {
    res.json(await ghn.getWards(req.params.districtId));
  } catch (error) {
    res.status(500).json({ message: 'Lỗi tải danh sách Phường/Xã GHN', error: error.message });
  }
});

router.post('/calculate-fee', (req, res) => orders.calculateShippingFee(req, res));

module.exports = router;
