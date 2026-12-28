const fs = require('fs');
const path = require('path');
const axios = require('axios');
require('../config/env');

// Lưu lại danh sách địa giới đã tải để dùng khi GHN mất kết nối
const CACHE_FILE = path.join(__dirname, '..', 'data', 'ghn-cache.json');
let cache = {};
try { cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch (e) {}

async function cached(key, load) {
  try {
    const data = await load();
    if (data.length) {
      cache[key] = data;
      try {
        fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
        fs.writeFileSync(CACHE_FILE, JSON.stringify(cache));
      } catch (e) {}
    }
    return data;
  } catch (error) {
    if (cache[key]) return cache[key];
    throw error;
  }
}

class GHNService {
  constructor() {
    this.apiUrl = process.env.GHN_API_URL || 'https://dev-online-gateway.ghn.vn/shiip/public-api';
    this.token = process.env.GHN_TOKEN;
    this.shopId = Number(process.env.GHN_SHOP_ID);
    // Địa chỉ kho gửi hàng mặc định (Quận Ngô Quyền, Hải Phòng)
    this.fromDistrictId = 1528;
    this.fromWardCode = '20208';
  }

  getHeaders(includeShopId = false) {
    if (!this.token) throw new Error('Thiếu GHN_TOKEN trong file .env');
    if (includeShopId && !this.shopId) throw new Error('Thiếu GHN_SHOP_ID trong file .env');

    const headers = {
      'Content-Type': 'application/json',
      Token: this.token
    };
    if (includeShopId) {
      headers.ShopId = this.shopId;
    }
    return headers;
  }

  async fetchProvinces() {
    const res = await axios.get(`${this.apiUrl}/master-data/province`, { headers: this.getHeaders(false), timeout: 5000 });
    return res.data.data || [];
  }

  // 1. Lấy danh sách Tỉnh/Thành phố từ GHN (FR-04)
  async getProvinces() {
    return cached('provinces', () => this.fetchProvinces());
  }

  // 2. Lấy danh sách Quận/Huyện theo ProvinceID (FR-04)
  async getDistricts(provinceId) {
    return cached(`districts:${Number(provinceId)}`, async () => {
      const res = await axios.post(`${this.apiUrl}/master-data/district`, { province_id: Number(provinceId) },
        { headers: this.getHeaders(false), timeout: 5000 });
      return res.data.data || [];
    });
  }

  // 3. Lấy danh sách Phường/Xã theo DistrictID (FR-04)
  async getWards(districtId) {
    return cached(`wards:${Number(districtId)}`, async () => {
      const res = await axios.post(`${this.apiUrl}/master-data/ward`, { district_id: Number(districtId) },
        { headers: this.getHeaders(false), timeout: 5000 });
      return res.data.data || [];
    });
  }

  async isReachable() {
    try {
      await this.fetchProvinces();
      return true;
    } catch (e) {
      return false;
    }
  }

  // Hủy vận đơn trên GHN
  async cancelOrder(orderCode) {
    const res = await axios.post(`${this.apiUrl}/v2/switch-status/cancel`, { order_codes: [orderCode] },
      { headers: this.getHeaders(true), timeout: 5000 });
    const result = res.data.data?.[0];
    if (result && result.result === false) throw new Error(result.message || 'GHN từ chối hủy vận đơn.');
  }

  // 4. Tính phí vận chuyển GHN + Quy đổi trọng lượng BR-02 + Dự phòng lỗi NFR-04 (FR-05)
  async calculateFee({ to_province_id, to_district_id, to_ward_code, weight = 1200, length = 33, width = 22, height = 12, insurance_value = 0 }) {
    // Quy tắc BR-02: W_quy_đổi (kg) = (Dài x Rộng x Cao) / 5000 -> đổi sang gram (* 1000)
    const volumetricWeightGram = Math.round(((length * width * height) / 5000) * 1000);
    const chargeableWeight = Math.max(Number(weight), volumetricWeightGram);

    try {
      const payload = {
        service_type_id: 2, // Hàng nhẹ (< 20kg)
        from_district_id: this.fromDistrictId,
        from_ward_code: this.fromWardCode,
        to_district_id: Number(to_district_id),
        to_ward_code: String(to_ward_code),
        weight: chargeableWeight,
        length: Number(length),
        width: Number(width),
        height: Number(height),
        insurance_value: Math.min(Number(insurance_value), 5000000)
      };

      const res = await axios.post(`${this.apiUrl}/v2/shipping-order/fee`, payload, {
        headers: this.getHeaders(true),
        timeout: 4000
      });

      const feeData = res.data.data;
      return {
        shipping_fee: feeData.total,
        actual_weight: Number(weight),
        volumetric_weight: volumetricWeightGram,
        chargeable_weight: chargeableWeight,
        source: 'GHN_API_LIVE'
      };
    } catch (error) {
      // Đáp ứng NFR-04: Tự động chuyển sang bảng phí Local dự phòng khi GHN API gián đoạn
      console.warn('GHN CalculateFee Fallback:', error.response?.data?.message || error.message);
      const isHaiPhong = Number(to_province_id) === 224; // ProvinceID Hải Phòng trên GHN
      const fallbackFee = isHaiPhong ? 22000 : 35000;

      return {
        shipping_fee: fallbackFee,
        actual_weight: Number(weight),
        volumetric_weight: volumetricWeightGram,
        chargeable_weight: chargeableWeight,
        source: 'LOCAL_FALLBACK'
      };
    }
  }

  // 5. Tự động tạo vận đơn trên hệ thống GHN Sandbox (FR-06)
  async createGHNOrder(orderData) {
    const {
      to_name,
      to_phone,
      to_address,
      to_ward_code,
      to_district_id,
      cod_amount,
      client_order_code,
      weight = 1200,
      length = 33,
      width = 22,
      height = 12,
      items = []
    } = orderData;

    const volumetricWeightGram = Math.round(((length * width * height) / 5000) * 1000);
    const chargeableWeight = Math.max(Number(weight), volumetricWeightGram);

    try {
      const payload = {
        payment_type_id: 1, // Shop trả phí cho GHN (phí ship đã nằm trong tiền thu hộ)
        client_order_code, // Gọi lại với cùng mã sẽ không tạo vận đơn trùng
        note: 'Đơn hàng giày Adidas chính hãng - Cho xem hàng, không thử',
        required_note: 'CHOXEMHANGKHONGTHU',
        to_name,
        to_phone,
        to_address,
        to_ward_code: String(to_ward_code),
        to_district_id: Number(to_district_id),
        cod_amount: Number(cod_amount),
        content: 'Giày thể thao Adidas chính hãng',
        weight: chargeableWeight,
        length: Number(length),
        width: Number(width),
        height: Number(height),
        service_type_id: 2,
        items: items.map((item) => ({
          name: `${item.product_name} (Size ${item.size_eu})`,
          quantity: Number(item.quantity),
          price: Number(item.unit_price),
          weight: Number(item.weight_gram || 1200)
        }))
      };

      const res = await axios.post(`${this.apiUrl}/v2/shipping-order/create`, payload, {
        headers: this.getHeaders(true),
        timeout: 5000
      });

      return {
        ghn_order_code: res.data.data.order_code,
        expected_delivery_time: res.data.data.expected_delivery_time,
        source: 'GHN_API_LIVE'
      };
    } catch (error) {
      // GHN từ chối hoặc mất kết nối: trả mã tạm, đơn giữ trạng thái chờ tạo vận đơn
      console.warn('GHN CreateOrder Fallback:', error.response?.data?.message || error.message);
      const fallbackCode = `LOCAL_${require('node:crypto').randomBytes(5).toString('hex').toUpperCase()}`;
      return {
        ghn_order_code: fallbackCode,
        expected_delivery_time: new Date(Date.now() + 3 * 86400000).toISOString(),
        source: 'LOCAL_FALLBACK'
      };
    }
  }
}

module.exports = new GHNService();