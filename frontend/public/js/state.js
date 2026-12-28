let products = [];
let slides = [];
let currentSlideIndex = 0;
let selectedVariants = {};
let availableCoupons = [];
let appliedCoupons = [];
let currentShippingFee = 0;
let currentUser = getStoredJSON('adidas_user', null);
let authToken = localStorage.getItem('adidas_token') || '';
let lastCreatedCode = '';
let adminOrdersCache = [];

function getAccountScope(user = currentUser) {
  return user?.id != null ? `user:${user.id}` : 'guest';
}

function cartStorageKey(user = currentUser) {
  return `adidas_cart:${getAccountScope(user)}`;
}

function inboxStorageKey(user = currentUser) {
  return `adidas_email_inbox:${getAccountScope(user)}`;
}

function getStoredJSON(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
  } catch (_) {
    return fallback;
  }
}

function isAdminUser(user = currentUser) {
  return user?.role === 'admin';
}

function migrateLegacyAccountStorage() {
  const legacyCart = localStorage.getItem('adidas_cart');
  const legacyInbox = localStorage.getItem('adidas_email_inbox');

  // Không gán dữ liệu chung cũ cho tài khoản Admin.
  if (!isAdminUser(currentUser)) {
    if (legacyCart !== null && localStorage.getItem(cartStorageKey()) === null) {
      localStorage.setItem(cartStorageKey(), legacyCart);
    }
    if (legacyInbox !== null && localStorage.getItem(inboxStorageKey()) === null) {
      localStorage.setItem(inboxStorageKey(), legacyInbox);
    }
  } else {
    localStorage.removeItem(cartStorageKey(currentUser));
    localStorage.removeItem(inboxStorageKey(currentUser));
  }

  localStorage.removeItem('adidas_cart');
  localStorage.removeItem('adidas_email_inbox');
}

migrateLegacyAccountStorage();
let cart = isAdminUser(currentUser) ? [] : getStoredJSON(cartStorageKey(), []);
let emailInbox = isAdminUser(currentUser) ? [] : getStoredJSON(inboxStorageKey(), []);

const formatVND = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
