async function loadProvinces() {
  const provinceSelect = document.getElementById('ghn-province');
  try {
    const res = await fetch('/api/ghn/provinces', { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || data.message || 'Không thể tải tỉnh/thành');
    if (!Array.isArray(data)) throw new Error('Dữ liệu GHN không hợp lệ');

    provinceSelect.innerHTML =
      `<option value="">-- Tỉnh/Thành --</option>` +
      data.map((p) => `<option value="${p.ProvinceID}">${p.ProvinceName}</option>`).join('');
  } catch (e) {
    provinceSelect.innerHTML = `<option value="">-- Không tải được dữ liệu GHN --</option>`;
    provinceSelect.disabled = true;
    console.error('GHN load provinces error:', e);
  }
}

async function onProvinceChange() {
  const provinceId = document.getElementById('ghn-province').value;
  const distSel = document.getElementById('ghn-district');
  const wardSel = document.getElementById('ghn-ward');
  wardSel.innerHTML = `<option value="">-- Phường/Xã --</option>`;
  wardSel.disabled = true;

  if (!provinceId) {
    distSel.innerHTML = `<option value="">-- Quận/Huyện --</option>`;
    distSel.disabled = true;
    return;
  }
  const res = await fetch(`/api/ghn/districts/${provinceId}`);
  const data = await res.json();
  distSel.innerHTML = `<option value="">-- Quận/Huyện --</option>` + data.map((d) => `<option value="${d.DistrictID}">${d.DistrictName}</option>`).join('');
  distSel.disabled = false;
}

async function onDistrictChange() {
  const districtId = document.getElementById('ghn-district').value;
  const wardSel = document.getElementById('ghn-ward');
  if (!districtId) {
    wardSel.innerHTML = `<option value="">-- Phường/Xã --</option>`;
    wardSel.disabled = true;
    return;
  }
  const res = await fetch(`/api/ghn/wards/${districtId}`);
  const data = await res.json();
  wardSel.innerHTML = `<option value="">-- Phường/Xã --</option>` + data.map((w) => `<option value="${w.WardCode}">${w.WardName}</option>`).join('');
  wardSel.disabled = false;
}

async function onWardChange() {
  await recalculateGHNFee();
}

async function fillTestAddressUS02() {
  if (!document.getElementById('chk-name').value) document.getElementById('chk-name').value = 'Đỗ Hoàng Minh Sơn';
  if (!document.getElementById('chk-phone').value) document.getElementById('chk-phone').value = '0857645286';
  if (!document.getElementById('chk-email').value) document.getElementById('chk-email').value = currentUser?.email || 'sonnhat0710@gmail.com';
  document.getElementById('chk-address').value = 'Số 12 Đường Máy Chai';

  const provSel = document.getElementById('ghn-province');
  const hpOpt = Array.from(provSel.options).find((o) => o.text.includes('Hải Phòng'));
  if (!hpOpt) return;
  provSel.value = hpOpt.value;
  await onProvinceChange();

  const distSel = document.getElementById('ghn-district');
  const nqOpt = Array.from(distSel.options).find((o) => o.text.includes('Ngô Quyền'));
  if (nqOpt) {
    distSel.value = nqOpt.value;
    await onDistrictChange();
    const wardSel = document.getElementById('ghn-ward');
    const mcOpt = Array.from(wardSel.options).find((o) => o.text.includes('Máy Chai'));
    if (mcOpt) {
      wardSel.value = mcOpt.value;
      await recalculateGHNFee();
    }
  }
}

async function recalculateGHNFee() {
  const to_district_id = document.getElementById('ghn-district').value;
  const to_ward_code = document.getElementById('ghn-ward').value;
  const simulateOffline = document.getElementById('simulate-ghn-offline').checked;

  if (!to_district_id || !to_ward_code || !cart.length) {
    currentShippingFee = 0;
    renderCart();
    return;
  }

  const totalWeight = cart.reduce((sum, i) => sum + i.weight_gram * i.quantity, 0);
  const subtotal = cart.reduce((sum, i) => sum + i.unit_price * i.quantity, 0);

  document.getElementById('ghn-fee-display').textContent = 'Đang gọi API GHN...';
  const t0 = performance.now();
  const res = await fetch('/api/ghn/calculate-fee', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      to_district_id: simulateOffline ? -9999 : to_district_id,
      to_ward_code,
      weight: totalWeight,
      length: 33,
      width: 22,
      height: 12 * cart.reduce((s, i) => s + i.quantity, 0),
      insurance_value: subtotal
    })
  });
  const data = await res.json();
  const latencyMs = Math.round(performance.now() - t0);

  currentShippingFee = Number(data.shipping_fee || 0);
  document.getElementById('ghn-fee-display').textContent = `${formatVND(currentShippingFee)} [${data.source} • ${latencyMs}ms]`;
  document.getElementById('ghn-weight-info').textContent = `Cân nặng thực: ${data.actual_weight}g | Quy đổi thể tích: ${data.volumetric_weight}g | Tính cước GHN: ${data.chargeable_weight}g`;
  renderCart();
}

// ================= ĐẶT HÀNG & TẠO VẬN ĐƠN GHN =================
async function placeOrder() {
  if (!cart.length) return alert('Giỏ hàng đang trống!');
  const customer_name = document.getElementById('chk-name').value.trim();
  const customer_phone = document.getElementById('chk-phone').value.trim();
  const customer_email = document.getElementById('chk-email').value.trim();
  const street = document.getElementById('chk-address').value.trim();

  const provSel = document.getElementById('ghn-province');
  const distSel = document.getElementById('ghn-district');
  const wardSel = document.getElementById('ghn-ward');

  if (!customer_name || !customer_phone || !customer_email || !street || !provSel.value || !distSel.value || !wardSel.value) {
    return alert('Vui lòng điền đầy đủ thông tin người nhận, email và địa chỉ 3 cấp GHN.');
  }

  const fullAddress = `${street}, ${wardSel.options[wardSel.selectedIndex].text}, ${distSel.options[distSel.selectedIndex].text}, ${provSel.options[provSel.selectedIndex].text}`;
  const subtotal = cart.reduce((sum, i) => sum + i.unit_price * i.quantity, 0);
  let discount_amount = 0;
  appliedCoupons.forEach((c) => {
    if (c.type === 'ORDER') {
      discount_amount += c.discount_type === 'PERCENT' ? Math.min((subtotal * c.discount_value) / 100, c.max_discount || Infinity) : Number(c.discount_value);
    } else {
      discount_amount += Math.min(Number(c.discount_value), currentShippingFee);
    }
  });

  const snapshotItems = [...cart];
  const snapshotShipping = currentShippingFee;

  const btn = document.getElementById('btn-place-order');
  btn.disabled = true;
  btn.textContent = 'ĐANG TẠO VẬN ĐƠN GHN & GỬI EMAIL...';

  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: currentUser ? currentUser.id : null,
        customer_name,
        customer_email,
        customer_phone,
        customer_address: fullAddress,
        to_province_id: Number(provSel.value),
        to_district_id: Number(distSel.value),
        to_ward_code: wardSel.value,
        items: cart.map((c) => ({ variant_id: c.variant_id, quantity: c.quantity })),
        discount_amount,
        shipping_fee: currentShippingFee
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.message);

    lastCreatedCode = data.order.ghn_order_code;
    emailInbox.unshift({
      order_code: data.order.order_code,
      ghn_order_code: data.order.ghn_order_code,
      customer_name,
      customer_email,
      customer_phone,
      customer_address: fullAddress,
      items: snapshotItems,
      subtotal,
      discount_amount,
      shipping_fee: snapshotShipping,
      total_amount: data.order.total_amount,
      email_status: data.order.email_status,
      sent_at: new Date().toLocaleString('vi-VN')
    });
    localStorage.setItem(inboxStorageKey(), JSON.stringify(emailInbox));
    renderEmailInbox();

    cart = [];
    appliedCoupons = [];
    currentShippingFee = 0;
    saveCart();
    renderCart();
    toggleCart(false);
    await loadProducts();

    document.getElementById('success-order-info').innerHTML = `
      <div><strong>Mã đơn hàng:</strong> ${data.order.order_code}</div>
      <div><strong>Mã vận đơn GHN:</strong> <span class="text-orange-600 font-extrabold">${data.order.ghn_order_code}</span> (${data.order.ghn_source})</div>
      <div><strong>Email hóa đơn SMTP:</strong> <span class="font-bold ${data.order.email_status === 'SENT' ? 'text-emerald-600' : 'text-red-600'}">${data.order.email_status}</span> &rarr; ${customer_email}</div>
      <div><strong>Tổng thanh toán COD:</strong> ${formatVND(data.order.total_amount)}</div>
    `;
    document.getElementById('success-modal').classList.remove('hidden');
  } catch (err) {
    alert('Đặt hàng thất bại: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'XÁC NHẬN ĐẶT HÀNG & TẠO VẬN ĐƠN GHN';
  }
}

function closeSuccessModal() { document.getElementById('success-modal').classList.add('hidden'); }
function goTrackFromSuccess() { closeSuccessModal(); switchTab('track'); document.getElementById('track-code-input').value = lastCreatedCode; trackOrder(); }
function goInboxFromSuccess() { closeSuccessModal(); switchTab('inbox'); }

// ================= HỘP THƯ HÓA ĐƠN HTML =================
function renderEmailInbox() {
  document.getElementById('inbox-badge').textContent = emailInbox.length;
  const container = document.getElementById('email-inbox-list');
  if (!emailInbox.length) {
    container.innerHTML = `<div class="bg-white p-8 rounded-3xl border border-slate-200 text-center text-sm text-slate-500">
      Chưa có hóa đơn điện tử nào. Hãy đặt thử một đơn giày Adidas để kiểm tra tính năng tự động gửi Email hóa đơn HTML!
    </div>`;
    return;
  }

  container.innerHTML = emailInbox
    .map(
      (mail) => `
    <div class="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
      <div class="bg-black text-white px-5 py-3.5 flex flex-wrap justify-between items-center gap-2">
        <div>
          <div class="text-xs text-gray-400">Tới: ${mail.customer_email} • Lúc: ${mail.sent_at}</div>
          <div class="font-extrabold text-sm">[ADIDAS] Xác nhận đơn hàng ${mail.order_code} - Mã vận đơn GHN: ${mail.ghn_order_code}</div>
        </div>
        <span class="bg-emerald-500 text-white text-[11px] font-extrabold px-3 py-1 rounded-full">SMTP ${mail.email_status}</span>
      </div>
      <div class="p-5 space-y-3 text-xs">
        <div class="bg-slate-50 border-l-4 border-black p-3 space-y-1">
          <div><strong>Khách hàng:</strong> ${mail.customer_name} (${mail.customer_phone})</div>
          <div><strong>Địa chỉ giao GHN:</strong> ${mail.customer_address}</div>
          <div><strong>Mã tra cứu vận đơn GHN:</strong> <span class="text-orange-600 font-bold">${mail.ghn_order_code}</span></div>
        </div>
        <div class="divide-y">
          ${mail.items.map((i) => `<div class="py-2 flex justify-between"><span><strong>${i.product_name}</strong> (Size ${i.size_eu} EU) &times; ${i.quantity}</span><strong>${formatVND(i.unit_price * i.quantity)}</strong></div>`).join('')}
        </div>
        <div class="border-t pt-2.5 text-right space-y-1">
          <div>Tạm tính: <strong>${formatVND(mail.subtotal)}</strong></div>
          <div>Giảm giá: <strong>- ${formatVND(mail.discount_amount)}</strong></div>
          <div>Phí vận chuyển GHN: <strong>${formatVND(mail.shipping_fee)}</strong></div>
          <div class="text-sm font-black text-orange-600">TỔNG THANH TOÁN: ${formatVND(mail.total_amount)}</div>
        </div>
      </div>
    </div>`
    )
    .join('');
}

// ================= TRA CỨU VẬN ĐƠN GHN =================
async function trackOrder() {
  const code = document.getElementById('track-code-input').value.trim();
  if (!code) return;
  const box = document.getElementById('track-result');

  const res = await fetch(`/api/orders/track/${encodeURIComponent(code)}`);
  const data = await res.json();
  if (!res.ok) {
    box.innerHTML = `<div class="bg-red-50 border border-red-200 text-red-700 p-4 rounded-2xl text-sm">${data.message}</div>`;
    return;
  }

  const steps = ['Ready to pick', 'Delivering', 'Delivered'];
  const currentStepIdx = steps.indexOf(data.shipping_status);

  box.innerHTML = `
    <div class="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-5">
      <div class="flex flex-wrap justify-between gap-2 border-b pb-4">
        <div>
          <div class="text-xs text-slate-500">Mã đơn hàng: <strong>${data.order_code}</strong></div>
          <div class="text-xl font-black text-orange-600 mt-0.5">Mã vận đơn GHN: ${data.ghn_order_code}</div>
        </div>
        <div class="text-right">
          <span class="bg-black text-white text-xs font-extrabold px-3.5 py-1.5 rounded-full">${data.shipping_status}</span>
          <div class="text-xs text-slate-500 mt-1.5">Tổng thu hộ COD: <strong>${formatVND(data.total_amount)}</strong></div>
        </div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
        <div class="p-3 rounded-2xl bg-emerald-600 text-white font-bold">1. Đã đặt hàng</div>
        <div class="p-3 rounded-2xl ${currentStepIdx >= 0 ? 'bg-emerald-600 text-white font-bold' : 'bg-slate-100'}">2. Đã tạo vận đơn GHN</div>
        <div class="p-3 rounded-2xl ${currentStepIdx >= 1 ? 'bg-emerald-600 text-white font-bold' : 'bg-slate-100'}">3. Đang giao hàng</div>
        <div class="p-3 rounded-2xl ${currentStepIdx >= 2 ? 'bg-emerald-600 text-white font-bold' : 'bg-slate-100'}">4. Hoàn thành</div>
      </div>

      <div class="bg-slate-50 p-4 rounded-2xl text-xs text-slate-700 space-y-1.5">
        <div><strong>Người nhận:</strong> ${data.customer_name} (${data.customer_phone})</div>
        <div><strong>Địa chỉ nhận:</strong> ${data.customer_address}</div>
      </div>
    </div>`;
}
