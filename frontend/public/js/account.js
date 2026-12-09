function setAuthModalMode(mode = 'login') {
  const title = document.getElementById('auth-modal-title');
  const loginPanel = document.getElementById('login-panel');
  const registerPanel = document.getElementById('register-panel');

  if (mode === 'register') {
    if (title) title.textContent = 'Đăng ký tài khoản';
    if (loginPanel) loginPanel.classList.add('hidden');
    if (registerPanel) registerPanel.classList.remove('hidden');
  } else {
    if (title) title.textContent = 'Đăng nhập tài khoản';
    if (loginPanel) loginPanel.classList.remove('hidden');
    if (registerPanel) registerPanel.classList.add('hidden');
  }
}

function openAuthModal(forceLogin = false) {
  if (currentUser && !forceLogin) {
    const menu = document.getElementById('account-menu');
    const authBtn = document.getElementById('auth-btn');
    const willOpen = menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !willOpen);
    authBtn?.setAttribute('aria-expanded', String(willOpen));
    return;
  }

  closeAccountMenu();
  setAuthModalMode('login');
  document.getElementById('auth-modal').classList.remove('hidden');
}

function closeAuthModal() { document.getElementById('auth-modal').classList.add('hidden'); }

function closeAccountMenu() {
  document.getElementById('account-menu')?.classList.add('hidden');
  document.getElementById('auth-btn')?.setAttribute('aria-expanded', 'false');
}

function updateUserUI() {
  const authBtn = document.getElementById('auth-btn');
  const registerBtn = document.getElementById('register-btn');
  const authLabel = authBtn?.querySelector('span');
  const accountMenuName = document.getElementById('account-menu-name');

  if (!currentUser) {
    if (authLabel) authLabel.textContent = 'Đăng nhập';
    if (registerBtn) registerBtn.style.display = '';
    closeAccountMenu();
  } else if (currentUser.role === 'admin') {
    if (authLabel) authLabel.textContent = 'Admin';
    if (accountMenuName) accountMenuName.textContent = 'Admin';
    if (registerBtn) registerBtn.style.display = 'none';
  } else {
    const displayName = currentUser.fullname || 'Tài khoản';
    if (authLabel) authLabel.textContent = displayName.split(' ').slice(-2).join(' ') || 'Tài khoản';
    if (accountMenuName) accountMenuName.textContent = displayName;
    if (registerBtn) registerBtn.style.display = 'none';
  }
  applyRoleNavigationVisibility();
}

async function handleQuickRoleSwitch(role) {
  if (role === 'guest') logout();
  else if (role === 'customer') await loginRequest('son102278@vmu.edu.vn', '123456');
  else if (role === 'admin') {
    await loginRequest('admin@adidas.vn', '123456');
    if (!document.getElementById('view-admin').classList.contains('hidden')) checkAdminAccess();
  }
}

async function fillAndLogin(email, password) {
  document.getElementById('login-email').value = email;
  document.getElementById('login-pass').value = password;
  await loginRequest(email, password);
}

async function handleLogin(e) {
  e.preventDefault();
  await loginRequest(document.getElementById('login-email').value, document.getElementById('login-pass').value);
}

async function loginRequest(email, password) {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const data = await res.json();
  if (!res.ok) return alert(data.message);

  authToken = data.token;
  localStorage.setItem('adidas_token', authToken);

  if (isAdminUser(data.user) || currentUser?.id !== data.user.id) {
    switchAccountData(data.user);
  } else {
    currentUser = data.user;
    localStorage.setItem('adidas_user', JSON.stringify(currentUser));
  }

  updateUserUI();
  closeAuthModal();
  switchTab(isAdminUser() ? 'admin' : 'store');
}

function logout() {
  authToken = '';
  localStorage.removeItem('adidas_token');
  switchAccountData(null);
  updateUserUI();
  closeAuthModal();
  switchTab('store');
}

function persistAccountSession(user = currentUser) {
  if (isAdminUser(user)) {
    localStorage.removeItem(cartStorageKey(user));
    localStorage.removeItem(inboxStorageKey(user));
    return;
  }
  localStorage.setItem(cartStorageKey(user), JSON.stringify(cart));
  localStorage.setItem(inboxStorageKey(user), JSON.stringify(emailInbox));
}

function switchAccountData(nextUser) {
  persistAccountSession(currentUser);
  currentUser = nextUser;

  if (isAdminUser(nextUser)) {
    cart = [];
    emailInbox = [];
    localStorage.removeItem(cartStorageKey(nextUser));
    localStorage.removeItem(inboxStorageKey(nextUser));
  } else {
    cart = getStoredJSON(cartStorageKey(nextUser), []);
    emailInbox = getStoredJSON(inboxStorageKey(nextUser), []);
  }
  appliedCoupons = [];
  currentShippingFee = 0;

  if (currentUser) {
    localStorage.setItem('adidas_user', JSON.stringify(currentUser));
  } else {
    localStorage.removeItem('adidas_user');
  }
  renderCart();
  renderEmailInbox();
}

async function handleRegister(e) {
  e.preventDefault();
  const email = document.getElementById('reg-email').value;
  const password = document.getElementById('reg-pass').value;
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullname: document.getElementById('reg-name').value,
      email,
      phone: document.getElementById('reg-phone').value,
      password
    })
  });
  const data = await res.json();
  if (!res.ok) return alert(data.message);
  await loginRequest(email, password);
}

function openRegisterModal() {
  closeAccountMenu();
  setAuthModalMode('register');
  document.getElementById('auth-modal').classList.remove('hidden');
}

document.addEventListener('click', (event) => {
  const accountWrap = document.getElementById('account-menu-wrap');
  if (accountWrap && !accountWrap.contains(event.target)) closeAccountMenu();
});

function toggleAuthMode(details) {
  setAuthModalMode(details?.open ? 'register' : 'login');
}

function handleAccountClick() {
  closeAuthModal();
  if (currentUser) {
    const menu = document.getElementById('account-menu');
    const authBtn = document.getElementById('auth-btn');
    if (!menu) return;

    const willOpen = menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !willOpen);
    authBtn?.setAttribute('aria-expanded', String(willOpen));
    return;
  }

  setAuthModalMode('login');
  document.getElementById('auth-modal').classList.remove('hidden');
}
