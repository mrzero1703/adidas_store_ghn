function switchTab(tab) {
  if (isAdminUser(currentUser) && tab !== 'admin') {
    tab = 'admin';
  }

  ['store', 'track', 'inbox', 'admin'].forEach((t) => {
    document.getElementById(`view-${t}`).classList.add('hidden');
    const btn = document.getElementById(`nav-${t}`);
    btn.className = 'px-4 py-2 rounded-full text-gray-300 hover:text-white hover:bg-zinc-900 transition flex items-center gap-1.5';
  });
  document.getElementById(`view-${tab}`).classList.remove('hidden');
  document.getElementById(`nav-${tab}`).className = 'px-4 py-2 rounded-full bg-white text-black transition flex items-center gap-1.5';

  if (tab === 'admin') checkAdminAccess();
  if (tab === 'inbox') renderEmailInbox();
}

function applyRoleNavigationVisibility() {
  const isAdmin = isAdminUser(currentUser);
  const guest = !currentUser;

  const customerUiIds = ['header-search-wrap', 'customer-navigation', 'cart-toggle-button', 'nav-store', 'view-store'];
  customerUiIds.forEach((id) => {
    const element = document.getElementById(id);
    if (element) {
      element.style.display = isAdmin ? 'none' : '';
      element.classList.toggle('hidden', isAdmin);
    }
  });

  ['nav-track', 'nav-inbox'].forEach((id) => {
    const element = document.getElementById(id);
    if (element) {
      element.style.display = isAdmin || guest ? 'none' : '';
      element.classList.toggle('hidden', isAdmin || guest);
    }
  });

  ['view-track', 'view-inbox'].forEach((id) => {
    const element = document.getElementById(id);
    if (element) element.classList.add('hidden');
  });

  const registerBtn = document.getElementById('register-btn');
  if (isAdmin && registerBtn) registerBtn.style.display = 'none';

  const cartDrawer = document.getElementById('cart-drawer');
  if (isAdmin && cartDrawer) {
    cartDrawer.classList.add('hidden');
  }

  const adminNav = document.getElementById('nav-admin');
  if (adminNav) adminNav.style.display = isAdmin ? '' : 'none';
}

function syncHeaderSearch(value) {
  const catalogSearch = document.getElementById('filter-search');
  if (catalogSearch) catalogSearch.value = value;
  loadProducts();
}
