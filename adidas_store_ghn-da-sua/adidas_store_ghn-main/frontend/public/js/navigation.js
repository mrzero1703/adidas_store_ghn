function switchTab(tab) {
  if (isAdminUser()) tab = 'admin';
  else if (tab === 'admin' || (tab === 'orders' && !currentUser)) tab = 'store';

  ['store', 'track', 'orders', 'admin'].forEach((t) => $(`view-${t}`).classList.toggle('hidden', t !== tab));
  ['store', 'track', 'orders'].forEach((t) => $(`nav-${t}`).classList.toggle('active', t === tab));
  applyRoleNavigationVisibility();

  if (tab === 'admin') checkAdminAccess();
  if (tab === 'orders') loadMyOrders();
}

// Quản trị viên chỉ thấy trang quản trị; "Đơn hàng của tôi" chỉ dành cho khách đã đăng nhập
function applyRoleNavigationVisibility() {
  const isAdmin = isAdminUser();
  ['header-search-wrap', 'customer-navigation', 'cart-toggle-button'].forEach((id) => $(id).classList.toggle('hidden', isAdmin));
  if (isAdmin) $('cart-drawer').classList.add('hidden');
  $('nav-orders').classList.toggle('hidden', !currentUser);
}

function syncHeaderSearch(value) {
  const catalogSearch = document.getElementById('filter-search');
  if (catalogSearch) catalogSearch.value = value;
  if (!isAdminUser() && $('view-store').classList.contains('hidden')) switchTab('store');
  loadProducts();
}
