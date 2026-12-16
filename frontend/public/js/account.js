const authModalTitles = {
  login: 'Đăng nhập tài khoản',
  register: 'Đăng ký tài khoản',
  reset: 'Đặt lại mật khẩu'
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
