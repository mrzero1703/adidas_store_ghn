const escapeHtml = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let products = [];      // danh sách đang hiển thị (theo bộ lọc)
let allProducts = [];   // toàn bộ sản phẩm: dùng cho giỏ hàng và trang quản trị
let slides = [];
let currentSlideIndex = 0;
let selectedVariants = {};
let appliedCoupons = [];
let quote = null;       // số tiền do máy chủ tính
let quoteSeq = 0;
let productSeq = 0;
let manualAddress = false;
let currentUser = getStoredJSON('adidas_user', null);
let authToken = localStorage.getItem('adidas_token') || '';
let lastCreatedCode = '';
let adminOrdersCache = [];

const $ = (id) => document.getElementById(id);
const formatVND = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
const authHeaders = () => (authToken ? { Authorization: `Bearer ${authToken}` } : {});
const normalizePhone = (v) => String(v ?? '').replace(/[\s.-]/g, '').replace(/^\+84/, '0');
const isPhone = (v) => /^0\d{9}$/.test(normalizePhone(v));
const isLocalCode = (code) => !code || String(code).startsWith('LOCAL_');

const STATUS_LABELS = {
  'Not on GHN': 'Chờ tạo vận đơn',
  'Ready to pick': 'Chờ lấy hàng',
  Delivering: 'Đang giao',
  Delivered: 'Đã giao',
  Cancelled: 'Đã hủy',
  Returned: 'Đã hoàn hàng'
};
const NEXT_STATUSES = {
  'Not on GHN': ['Cancelled'],
  'Ready to pick': ['Delivering', 'Cancelled'],
  Delivering: ['Delivered', 'Returned'],
  Delivered: ['Returned'],
  Cancelled: [],
  Returned: []
};

// Gọi API: luôn trả về { ok, status, data }; phiên hết hạn thì đăng xuất
async function api(url, options = {}) {
  let res;
  try {
    const headers = { ...authHeaders(), ...(options.headers || {}) };
    if (options.json) headers['Content-Type'] = 'application/json';
    res = await fetch(url, { ...options, headers, body: options.json ? JSON.stringify(options.json) : options.body });
  } catch (e) {
    return { ok: false, status: 0, data: { message: 'Không kết nối được máy chủ.' } };
  }
  const data = await res.json().catch(() => ({}));
  if (authToken && (res.status === 401 || res.status === 403)) {
    const check = await fetch('/api/auth/profile', { headers: authHeaders() }).catch(() => null);
    if (check && check.status === 401) {
      logout();
      alert('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      openAuthModal();
    }
  }
  return { ok: res.ok, status: res.status, data };
}

function getStoredJSON(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch (_) {
    return fallback;
  }
}

function getAccountScope(user = currentUser) {
  return user?.id != null ? `user:${user.id}` : 'guest';
}

function cartStorageKey(user = currentUser) {
  return `adidas_cart:${getAccountScope(user)}`;
}

function isAdminUser(user = currentUser) {
  return user?.role === 'admin';
}

// Xóa dữ liệu trình duyệt do phiên bản cũ để lại
Object.keys(localStorage)
  .filter((key) => key === 'adidas_cart' || key.startsWith('adidas_email_inbox'))
  .forEach((key) => localStorage.removeItem(key));

let cart = isAdminUser(currentUser) ? [] : getStoredJSON(cartStorageKey(), []);
