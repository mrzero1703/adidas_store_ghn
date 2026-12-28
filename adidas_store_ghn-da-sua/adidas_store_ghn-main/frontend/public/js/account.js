const authModalTitles = {
  login: 'Đăng nhập tài khoản',
  register: 'Đăng ký tài khoản',
  reset: 'Đặt lại mật khẩu',
  profile: 'Tài khoản của tôi'
};
let passwordRecovery = null;

function setAuthModalMode(mode = 'login') {
  document.getElementById('auth-modal-title').textContent = authModalTitles[mode];
  for (const panel of Object.keys(authModalTitles)) {
    document.getElementById(`${panel}-panel`).classList.toggle('hidden', panel !== mode);
  }
  if (mode !== 'reset') clearPasswordRecovery();
  document.getElementById('login-status').classList.add('hidden');
  hideAuthPasswords();
}

function setPasswordVisibility(button, visible) {
  document.getElementById(button.getAttribute('aria-controls')).type = visible ? 'text' : 'password';
  button.textContent = visible ? 'Ẩn' : 'Hiện';
  button.setAttribute('aria-pressed', String(visible));
}

function togglePasswordVisibility(button) {
  setPasswordVisibility(button, button.getAttribute('aria-pressed') !== 'true');
}

function hideAuthPasswords() {
  for (const button of document.querySelectorAll('#auth-modal [data-password-toggle]')) {
    setPasswordVisibility(button, false);
  }
}

function openAuthModal() {
  closeAccountMenu();
  setAuthModalMode('login');
  $('auth-modal').classList.remove('hidden');
}

function openProfile() {
  closeAccountMenu();
  setAuthModalMode('profile');
  $('profile-email').textContent = currentUser.email;
  $('profile-name').value = currentUser.fullname || '';
  $('profile-phone').value = currentUser.phone || '';
  $('password-form').reset();
  $('auth-modal').classList.remove('hidden');
}

function closeAuthModal() {
  document.getElementById('auth-modal').classList.add('hidden');
  clearPasswordRecovery();
  hideAuthPasswords();
}

function clearPasswordRecovery() {
  passwordRecovery = null;
  document.getElementById('reset-form').reset();
}

function setPasswordRecoveryStatus(message, isError = false) {
  const status = document.getElementById('reset-status');
  status.textContent = message;
  status.classList.toggle('hidden', !message);
  status.classList.toggle('text-red-700', isError);
  status.classList.toggle('text-slate-700', !isError);
}

function setPasswordRecoveryStep(email) {
  const enterCode = Boolean(email);
  const emailInput = document.getElementById('reset-email');
  emailInput.value = email;
  emailInput.readOnly = enterCode;
  const fields = document.getElementById('reset-fields');
  fields.disabled = !enterCode;
  fields.classList.toggle('hidden', !enterCode);
  document.getElementById('reset-email-actions').classList.toggle('hidden', !enterCode);
  document.getElementById('reset-submit').textContent = enterCode ? 'Đặt lại mật khẩu' : 'Gửi mã qua email';
}

function openPasswordReset(email = document.getElementById('login-email').value) {
  clearPasswordRecovery();
  passwordRecovery = {};
  setPasswordRecoveryStep('');
  setPasswordRecoveryStatus('');
  document.getElementById('reset-submit').disabled = false;
  document.getElementById('reset-resend').disabled = false;
  setAuthModalMode('reset');
  const emailInput = document.getElementById('reset-email');
  emailInput.value = email;
  emailInput.focus();
}

async function handlePasswordRecovery(event, resend = false) {
  event.preventDefault();
  const flow = passwordRecovery;
  const submitButton = document.getElementById('reset-submit');
  if (!flow || submitButton.disabled) return;

  const resendButton = document.getElementById('reset-resend');
  const email = flow.email || document.getElementById('reset-email').value.trim();
  const requestCode = resend || !flow.email;
  const payload = { email };
  if (!requestCode) {
    payload.code = document.getElementById('reset-code').value;
    payload.password = document.getElementById('reset-pass').value;
    if (payload.password !== document.getElementById('reset-confirm').value) {
      setPasswordRecoveryStatus('Hai mật khẩu mới chưa khớp.', true);
      document.getElementById('reset-confirm').focus();
      return;
    }
  }

  submitButton.disabled = true;
  resendButton.disabled = true;
  setPasswordRecoveryStatus(requestCode ? 'Đang yêu cầu mã…' : 'Đang đặt lại mật khẩu…');
  try {
    const route = requestCode ? 'forgot-password' : 'reset-password';
    const response = await fetch(`/api/auth/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (passwordRecovery !== flow) return;
    if (!response.ok) {
      setPasswordRecoveryStatus(data.message, true);
      return;
    }
    if (requestCode) {
      flow.email = email;
      setPasswordRecoveryStep(email);
      setPasswordRecoveryStatus(data.message);
      document.getElementById('reset-code').value = '';
      document.getElementById('reset-code').focus();
    } else {
      setAuthModalMode('login');
      document.getElementById('login-email').value = email;
      const loginPassword = document.getElementById('login-pass');
      loginPassword.value = '';
      const loginStatus = document.getElementById('login-status');
      loginStatus.textContent = data.message;
      loginStatus.classList.remove('hidden');
      loginPassword.focus();
    }
  } catch {
    if (passwordRecovery === flow) setPasswordRecoveryStatus('Không thể kết nối máy chủ. Vui lòng thử lại.', true);
  } finally {
    if (passwordRecovery === flow) {
      submitButton.disabled = false;
      resendButton.disabled = false;
    }
  }
}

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

function setCurrentUser(user) {
  currentUser = user;
  localStorage.setItem('adidas_user', JSON.stringify(user));
  updateUserUI();
}

async function handleLogin(e) {
  e.preventDefault();
  await loginRequest($('login-email').value, $('login-pass').value);
}

async function loginRequest(email, password) {
  const r = await api('/api/auth/login', { method: 'POST', json: { email, password } });
  if (!r.ok) return alert(r.data.message);

  authToken = r.data.token;
  localStorage.setItem('adidas_token', authToken);
  switchAccountData(r.data.user);
  setCurrentUser(r.data.user);
  $('login-pass').value = '';
  $('register-panel').querySelector('form').reset();
  closeAuthModal();
  switchTab(isAdminUser() ? 'admin' : 'store');
  if (!isAdminUser()) {
    fillCheckoutFromAccount();
    await syncCart();
  }
}

// Đổi giỏ hàng theo tài khoản; giỏ lúc chưa đăng nhập được gộp vào tài khoản khách
function switchAccountData(nextUser) {
  const guestCart = currentUser ? [] : cart;
  if (currentUser) saveCart();
  currentUser = nextUser;

  if (isAdminUser()) {
    cart = [];
  } else {
    cart = getStoredJSON(cartStorageKey(), []);
    if (nextUser) {
      for (const item of guestCart) {
        const same = cart.find((c) => c.variant_id === item.variant_id);
        if (same) same.quantity = Math.max(same.quantity, item.quantity);
        else cart.push(item);
      }
      localStorage.removeItem(cartStorageKey(null));
      saveCart();
    }
  }
  clearPersonalData();
}

// Xóa mọi thông tin của người dùng trước đó khỏi giao diện
function clearPersonalData() {
  appliedCoupons = [];
  quote = null;
  adminOrdersCache = [];
  lastCreatedCode = '';
  ['chk-name', 'chk-phone', 'chk-email', 'chk-address', 'coupon-input', 'track-code-input',
    'manual-province', 'manual-district', 'manual-ward', 'profile-name', 'profile-phone'].forEach((id) => ($(id).value = ''));
  ['track-result', 'my-orders-list', 'success-order-info', 'shipping-label-content',
    'admin-orders-body', 'admin-users-body'].forEach((id) => ($(id).innerHTML = ''));
  $('profile-email').textContent = '';
  $('password-form').reset();
  $('ghn-province').value = '';
  resetSelect('ghn-district', 'Quận/Huyện');
  resetSelect('ghn-ward', 'Phường/Xã');
  ['success-modal', 'label-modal', 'product-form-modal', 'cart-drawer'].forEach((id) => $(id).classList.add('hidden'));
}

function logout() {
  $('login-email').value = '';
  $('login-pass').value = '';
  switchAccountData(null);
  authToken = '';
  localStorage.removeItem('adidas_token');
  localStorage.removeItem('adidas_user');
  updateUserUI();
  closeAuthModal();
  switchTab('store');
  refreshCart();
}

async function handleRegister(e) {
  e.preventDefault();
  const email = $('reg-email').value;
  const password = $('reg-pass').value;
  const r = await api('/api/auth/register', {
    method: 'POST',
    json: { fullname: $('reg-name').value, email, phone: $('reg-phone').value, password }
  });
  if (!r.ok) return alert(r.data.message);
  await loginRequest(email, password);
}

async function handleProfile(e) {
  e.preventDefault();
  const r = await api('/api/auth/profile', {
    method: 'PUT',
    json: { fullname: $('profile-name').value, phone: $('profile-phone').value }
  });
  if (r.ok) setCurrentUser({ ...currentUser, ...r.data.user });
  alert(r.data.message);
}

async function handlePassword(e) {
  e.preventDefault();
  if ($('pass-new').value !== $('pass-confirm').value) return alert('Hai mật khẩu mới chưa khớp.');
  const r = await api('/api/auth/password', {
    method: 'PUT',
    json: { current_password: $('pass-current').value, new_password: $('pass-new').value }
  });
  if (r.ok) {
    authToken = r.data.token;
    localStorage.setItem('adidas_token', authToken);
    $('password-form').reset();
    hideAuthPasswords();
  }
  alert(r.data.message);
}

function openRegisterModal() {
  closeAccountMenu();
  setAuthModalMode('register');
  $('auth-modal').classList.remove('hidden');
}

document.addEventListener('click', (event) => {
  const accountWrap = $('account-menu-wrap');
  if (accountWrap && !accountWrap.contains(event.target)) closeAccountMenu();
});

function handleAccountClick() {
  if (!currentUser) return openAuthModal();
  closeAuthModal();
  const menu = $('account-menu');
  const willOpen = menu.classList.contains('hidden');
  menu.classList.toggle('hidden', !willOpen);
  $('auth-btn').setAttribute('aria-expanded', String(willOpen));
}
