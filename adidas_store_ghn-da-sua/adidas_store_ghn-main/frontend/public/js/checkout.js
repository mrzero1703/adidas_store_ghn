// ================= ĐỊA CHỈ NHẬN HÀNG =================
const placeholderOption = (text) => `<option value="">-- ${text} --</option>`;
const options = (list, value, label) =>
  list.map((x) => `<option value="${escapeHtml(x[value])}">${escapeHtml(x[label])}</option>`).join('');

// Không lấy được dữ liệu GHN thì cho nhập địa chỉ bằng tay
function setManualAddress(on) {
  manualAddress = on;
  $('address-select').classList.toggle('hidden', on);
  $('address-manual').classList.toggle('hidden', !on);
}

async function loadProvinces() {
  const r = await api('/api/ghn/provinces');
  if (!r.ok || !Array.isArray(r.data) || !r.data.length) return setManualAddress(true);
  setManualAddress(false);
  $('ghn-province').innerHTML = placeholderOption('Tỉnh/Thành') + options(r.data, 'ProvinceID', 'ProvinceName');
}

function resetSelect(id, text) {
  $(id).innerHTML = placeholderOption(text);
  $(id).disabled = true;
}

async function onProvinceChange() {
  const provinceId = $('ghn-province').value;
  resetSelect('ghn-district', 'Quận/Huyện');
  resetSelect('ghn-ward', 'Phường/Xã');
  refreshCart();
  if (!provinceId) return;
  const r = await api(`/api/ghn/districts/${provinceId}`);
  if (!r.ok || !Array.isArray(r.data)) return setManualAddress(true);
  $('ghn-district').innerHTML += options(r.data, 'DistrictID', 'DistrictName');
  $('ghn-district').disabled = false;
}

async function onDistrictChange() {
  const districtId = $('ghn-district').value;
  resetSelect('ghn-ward', 'Phường/Xã');
  refreshCart();
  if (!districtId) return;
  const r = await api(`/api/ghn/wards/${districtId}`);
  if (!r.ok || !Array.isArray(r.data)) return setManualAddress(true);
  $('ghn-ward').innerHTML += options(r.data, 'WardCode', 'WardName');
  $('ghn-ward').disabled = false;
}

function onWardChange() {
  return refreshCart();
}

// ================= ĐẶT HÀNG =================
const selectedText = (id) => $(id).options[$(id).selectedIndex].text;

async function placeOrder() {
  if (!cart.length) return alert('Giỏ hàng đang trống!');
  const customer_name = $('chk-name').value.trim();
  const customer_phone = $('chk-phone').value.trim();
  const customer_email = $('chk-email').value.trim();
  const street = $('chk-address').value.trim();

  const parts = manualAddress
    ? ['manual-ward', 'manual-district', 'manual-province'].map((id) => $(id).value.trim())
    : $('ghn-ward').value ? ['ghn-ward', 'ghn-district', 'ghn-province'].map(selectedText) : [];

  if (!customer_name || !customer_phone || !customer_email || !street || parts.length !== 3 || parts.some((x) => !x)) {
    return alert('Vui lòng điền đầy đủ thông tin người nhận, email và địa chỉ.');
  }
  if (!isPhone(customer_phone)) return alert('Số điện thoại không đúng (10 chữ số, bắt đầu bằng 0).');

  const btn = $('btn-place-order');
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'ĐANG XỬ LÝ...';
  try {
    if (!quote || quote.shipping_fee === null) await refreshCart();
    if (!quote || quote.shipping_fee === null) return alert($('cart-message').textContent || 'Chưa tính được phí vận chuyển.');

    const r = await api('/api/orders', {
      method: 'POST',
      json: {
        ...orderPayload(),
        customer_name,
        customer_address: [street, ...parts].join(', '),
        expected_total: quote.total_amount
      }
    });
    if (!r.ok) {
      alert('Đặt hàng thất bại: ' + (r.data.message || 'Lỗi không xác định'));
      return await syncCart();
    }

    cart = [];
    appliedCoupons = [];
    saveCart();
    $('chk-address').value = '';
    await refreshCart();
    toggleCart(false);
    await loadProducts();
    showSuccess(r.data.order, customer_email);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

function showSuccess(order, email) {
  const live = order.ghn_source === 'GHN_API_LIVE';
  const sent = order.email_status === 'SENT';
  lastCreatedCode = order.order_code;
  $('success-title').textContent = live ? 'Đặt hàng thành công!' : 'Đã nhận đơn hàng';
  $('success-order-info').innerHTML = `
    <div><strong>Mã đơn hàng:</strong> ${escapeHtml(order.order_code)}</div>
    ${live
      ? `<div><strong>Mã vận đơn GHN:</strong> <span class="text-orange-600 font-extrabold">${escapeHtml(order.ghn_order_code)}</span></div>`
      : `<div class="text-amber-700">Chưa tạo được vận đơn giao hàng. Cửa hàng sẽ tạo sau.</div>`}
    <div class="${sent ? 'text-emerald-700' : 'text-red-600'}">${sent
      ? `Hóa đơn đã gửi tới ${escapeHtml(email)}`
      : 'Chưa gửi được email hóa đơn. Bạn vẫn tra cứu được bằng mã đơn hàng.'}</div>
    <div><strong>Tổng thanh toán khi nhận hàng:</strong> ${formatVND(order.total_amount)}</div>`;
  $('success-orders-btn').classList.toggle('hidden', !currentUser);
  $('success-modal').classList.remove('hidden');
}

function closeSuccessModal() { $('success-modal').classList.add('hidden'); }
function goTrackFromSuccess() { closeSuccessModal(); switchTab('track'); $('track-code-input').value = lastCreatedCode; trackOrder(); }
function goOrdersFromSuccess() { closeSuccessModal(); switchTab('orders'); }

// ================= ĐƠN HÀNG CỦA TÔI =================
async function loadMyOrders() {
  const box = $('my-orders-list');
  const r = await api('/api/orders/mine');
  if (!r.ok) {
    box.innerHTML = `<div class="bg-red-50 border border-red-200 text-red-700 p-4 rounded-2xl text-sm">${escapeHtml(r.data.message)}</div>`;
    return;
  }
  box.innerHTML = !r.data.length
    ? `<div class="bg-white p-8 rounded-3xl border border-slate-200 text-center text-sm text-slate-500">Bạn chưa có đơn hàng nào.</div>`
    : r.data
        .map(
          (o) => `
    <div class="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-3 text-xs">
      <div class="flex flex-wrap justify-between gap-2 border-b pb-3">
        <div><div class="font-extrabold text-sm">${escapeHtml(o.order_code)}</div>
          <div class="text-slate-500">${new Date(o.created_at).toLocaleString('vi-VN')}</div></div>
        <span class="bg-black text-white font-bold px-3 py-1 rounded-full h-fit">${STATUS_LABELS[o.shipping_status] || ''}</span>
      </div>
      ${o.items.map((i) => `<div class="flex justify-between gap-2"><span>${escapeHtml(i.product_name)} (Size ${i.size_eu}) &times; ${i.quantity}</span><strong>${formatVND(i.unit_price * i.quantity)}</strong></div>`).join('')}
      <div class="flex flex-wrap justify-between items-center gap-2 border-t pt-3">
        <strong class="text-sm">Tổng: ${formatVND(o.total_amount)}</strong>
        <div class="flex gap-2">
          <button onclick="trackCode('${escapeHtml(o.order_code)}')" class="border px-3 py-1.5 rounded-full font-bold">Theo dõi</button>
          ${o.can_cancel ? `<button onclick="cancelOrder('${escapeHtml(o.order_code)}')" class="bg-red-50 text-red-600 px-3 py-1.5 rounded-full font-bold">Hủy đơn</button>` : ''}
        </div>
      </div>
    </div>`
        )
        .join('');
}

function trackCode(code) {
  switchTab('track');
  $('track-code-input').value = code;
  trackOrder();
}

async function cancelOrder(code) {
  if (!confirm(`Hủy đơn hàng ${code}?`)) return;
  const r = await api(`/api/orders/${encodeURIComponent(code)}/cancel`, { method: 'POST' });
  alert(r.data.message);
  await loadProducts();
  if (!$('view-track').classList.contains('hidden')) await trackOrder();
  else await loadMyOrders();
}

// ================= TRA CỨU VẬN ĐƠN =================
async function trackOrder() {
  const code = $('track-code-input').value.trim();
  if (!code) return;
  const box = $('track-result');

  const r = await api(`/api/orders/track/${encodeURIComponent(code)}`);
  const data = r.data;
  if (!r.ok) {
    box.innerHTML = `<div class="bg-red-50 border border-red-200 text-red-700 p-4 rounded-2xl text-sm">${escapeHtml(data.message)}</div>`;
    return;
  }

  const closed = ['Cancelled', 'Returned'].includes(data.shipping_status);
  const step = ['Ready to pick', 'Delivering', 'Delivered'].indexOf(data.shipping_status);
  const cell = (done, text) => `<div class="p-3 rounded-2xl ${done ? 'bg-emerald-600 text-white font-bold' : 'bg-slate-100'}">${text}</div>`;

  box.innerHTML = `
    <div class="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-5">
      <div class="flex flex-wrap justify-between gap-2 border-b pb-4">
        <div>
          <div class="text-xs text-slate-500">Mã đơn hàng: <strong>${escapeHtml(data.order_code)}</strong></div>
          <div class="text-xl font-black text-orange-600 mt-0.5">Mã vận đơn GHN: ${isLocalCode(data.ghn_order_code) ? 'chưa có' : escapeHtml(data.ghn_order_code)}</div>
        </div>
        <div class="text-right">
          <span class="bg-black text-white text-xs font-extrabold px-3.5 py-1.5 rounded-full">${STATUS_LABELS[data.shipping_status] || ''}</span>
          <div class="text-xs text-slate-500 mt-1.5">Tổng thu khi nhận hàng: <strong>${formatVND(data.total_amount)}</strong></div>
        </div>
      </div>

      ${closed
        ? `<div class="bg-red-50 text-red-700 p-3 rounded-2xl text-xs font-bold text-center">Đơn hàng ${data.shipping_status === 'Cancelled' ? 'đã bị hủy' : 'đã được hoàn về cửa hàng'}.</div>`
        : `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
        ${cell(true, '1. Đã đặt hàng')}${cell(step >= 0, '2. Đã tạo vận đơn')}${cell(step >= 1, '3. Đang giao hàng')}${cell(step >= 2, '4. Hoàn thành')}
      </div>`}

      <div class="bg-slate-50 p-4 rounded-2xl text-xs text-slate-700 space-y-1.5">
        <div><strong>Người nhận:</strong> ${escapeHtml(data.customer_name)} (${escapeHtml(data.customer_phone)})</div>
        <div><strong>Địa chỉ nhận:</strong> ${escapeHtml(data.customer_address)}</div>
      </div>
      ${data.can_cancel ? `<button onclick="cancelOrder('${escapeHtml(data.order_code)}')" class="bg-red-50 text-red-600 px-4 py-2 rounded-full text-xs font-bold">Hủy đơn</button>` : ''}
    </div>`;
}

