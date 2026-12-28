async function checkAdminAccess() {
  const forbidden = document.getElementById('admin-forbidden');
  const dashboard = document.getElementById('admin-dashboard');
  if (!currentUser || currentUser.role !== 'admin') {
    forbidden.classList.remove('hidden');
    dashboard.classList.add('hidden');
    return;
  }
  forbidden.classList.add('hidden');
  dashboard.classList.remove('hidden');
  await loadAdminData();
}

function switchAdminTab(tab) {
  ['stats', 'products', 'orders', 'slides', 'users'].forEach((t) => {
    document.getElementById(`admin-sec-${t}`).classList.add('hidden');
    document.getElementById(`adtab-${t}`).className =
      'whitespace-nowrap px-5 py-2.5 rounded-full bg-white border border-slate-200 text-slate-700 text-xs sm:text-sm font-bold shadow-xs transition';
  });
  document.getElementById(`admin-sec-${tab}`).classList.remove('hidden');
  document.getElementById(`adtab-${tab}`).className =
    'whitespace-nowrap px-5 py-2.5 rounded-full bg-black text-white text-xs sm:text-sm font-bold shadow-xs transition';
}

async function loadAdminData() {
  const headers = { Authorization: `Bearer ${authToken}` };
  const [ordRes, usersRes] = await Promise.all([
    fetch('/api/admin/orders', { headers }),
    fetch('/api/admin/users', { headers })
  ]);

  if (ordRes.status === 403) {
    logout();
    return;
  }

  const orders = await ordRes.json();
  const users = await usersRes.json();
  adminOrdersCache = orders;

  const totalRev = orders.reduce((s, o) => s + Number(o.total_amount), 0);
  const deliveredCount = orders.filter((o) => o.shipping_status === 'Delivered').length;
  const deliveredPct = orders.length ? Math.round((deliveredCount / orders.length) * 100) : 0;
  const totalStock = products.reduce((s, p) => s + (p.variants || []).reduce((vs, v) => vs + v.stock_quantity, 0), 0);

  document.getElementById('kpi-revenue').textContent = formatVND(totalRev);
  document.getElementById('kpi-orders').textContent = orders.length;
  document.getElementById('kpi-delivered').textContent = `${deliveredCount} (${deliveredPct}%)`;
  document.getElementById('kpi-stock').textContent = `${totalStock} đôi`;

  // Biểu đồ tồn kho theo danh mục
  const catMap = {};
  products.forEach((p) => {
    const st = (p.variants || []).reduce((s, v) => s + v.stock_quantity, 0);
    catMap[p.category] = (catMap[p.category] || 0) + st;
  });
  const maxCat = Math.max(1, ...Object.values(catMap));
  document.getElementById('chart-category-bars').innerHTML = Object.entries(catMap)
    .map(
      ([cat, val]) => `
    <div>
      <div class="flex justify-between font-bold mb-1"><span>${cat}</span><span>${val} đôi</span></div>
      <div class="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
        <div class="bg-black h-full rounded-full" style="width: ${Math.round((val / maxCat) * 100)}%"></div>
      </div>
    </div>`
    )
    .join('');

  // Biểu đồ trạng thái GHN
  const totalOrd = Math.max(1, orders.length);
  document.getElementById('chart-ghn-status').innerHTML = ['Ready to pick', 'Delivering', 'Delivered']
    .map((st) => {
      const cnt = orders.filter((o) => o.shipping_status === st).length;
      const pct = Math.round((cnt / totalOrd) * 100);
      return `
      <div>
        <div class="flex justify-between font-bold mb-1"><span>${st}</span><span>${cnt} đơn (${pct}%)</span></div>
        <div class="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
          <div class="bg-orange-600 h-full rounded-full" style="width: ${pct}%"></div>
        </div>
      </div>`;
    })
    .join('');

  // Render Bảng Sản phẩm & Kho Size giống hệt ảnh mẫu
  document.getElementById('admin-products-tbody').innerHTML = products
    .map((p) => {
      const variants = p.variants || [];
      const totalProdStock = variants.reduce((sum, v) => sum + Number(v.stock_quantity || 0), 0);
      const uniqueColors = [...new Set(variants.map((v) => v.color))].join(', ') || 'Trắng, Đen';
      const activePrice = Number(p.sale_price || p.original_price);
      const skuCode = `PRD-${String(p.id).padStart(2, '0')}`;

      return `
      <tr class="hover:bg-slate-50/80 transition">
        <td class="py-4 px-5">
          <div class="flex items-center gap-3.5">
            <img src="${p.image_url}" alt="${p.name}" class="w-14 h-14 rounded-2xl object-cover border border-slate-200 bg-slate-100 shrink-0" />
            <div>
              <div class="font-extrabold text-slate-900 text-sm">${p.name}</div>
              <div class="text-xs text-slate-400 mt-0.5">ID: ${skuCode} • ${variants.length} biến thể size</div>
            </div>
          </div>
        </td>
        <td class="py-4 px-4 text-slate-700 font-medium">${p.category}</td>
        <td class="py-4 px-4">
          <div class="font-extrabold text-slate-900 underline decoration-slate-300 underline-offset-2">${formatVND(activePrice)}</div>
          ${p.sale_price ? `<div class="text-xs text-slate-400 line-through mt-0.5">${formatVND(p.original_price)}</div>` : ''}
        </td>
        <td class="py-4 px-4 text-slate-700 text-xs sm:text-sm">${uniqueColors}</td>
        <td class="py-4 px-4">
          <span class="inline-block px-3 py-1 rounded-full text-xs font-bold ${
            totalProdStock > 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'
          }">
            ${totalProdStock} đôi
          </span>
        </td>
        <td class="py-4 px-5 text-right whitespace-nowrap">
          <button onclick="openProductFormModal(${p.id})" class="bg-black hover:bg-zinc-800 text-white px-4 py-2 rounded-full text-xs font-bold mr-1.5 transition">
            Sửa / Kho Size
          </button>
          <button onclick="deleteProduct(${p.id})" class="bg-red-50 hover:bg-red-100 text-red-600 px-3.5 py-2 rounded-full text-xs font-bold transition">
            Xóa
          </button>
        </td>
      </tr>`;
    })
    .join('');

  // Render Bảng Đơn hàng
  document.getElementById('admin-orders-body').innerHTML = orders
    .map(
      (o) => `
    <tr class="hover:bg-slate-50/70">
      <td class="p-4">
        <div class="font-extrabold">${o.order_code}</div>
        <div class="text-xs text-orange-600 font-bold">${o.ghn_order_code || ''}</div>
      </td>
      <td class="p-4">
        <div class="font-bold">${o.customer_name} (${o.customer_phone})</div>
        <div class="text-xs text-slate-500 max-w-xs truncate">${o.customer_address || ''}</div>
      </td>
      <td class="p-4 font-extrabold">${formatVND(o.total_amount)}</td>
      <td class="p-4">
        <select onchange="updateOrderShipping(${o.id}, this.value)" class="border rounded-full px-3 py-1 text-xs font-bold bg-white">
          <option value="Ready to pick" ${o.shipping_status === 'Ready to pick' ? 'selected' : ''}>Ready to pick</option>
          <option value="Delivering" ${o.shipping_status === 'Delivering' ? 'selected' : ''}>Delivering</option>
          <option value="Delivered" ${o.shipping_status === 'Delivered' ? 'selected' : ''}>Delivered</option>
        </select>
      </td>
      <td class="p-4">
        <span class="px-2.5 py-1 rounded-full text-[11px] font-bold ${o.email_status === 'SENT' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}">
          ${o.email_status || 'N/A'}
        </span>
      </td>
      <td class="p-4 text-right whitespace-nowrap">
        <button onclick="openShippingLabel(${o.id})" class="bg-orange-600 hover:bg-orange-700 text-white px-3 py-1.5 rounded-full text-xs font-bold mr-1">In tem GHN</button>
        <button onclick="resendEmail(${o.id})" class="bg-slate-900 hover:bg-slate-700 text-white px-3 py-1.5 rounded-full text-xs font-bold">Gửi lại Mail</button>
      </td>
    </tr>`
    )
    .join('');

  // Render Slides
  document.getElementById('admin-slides-list').innerHTML = slides
    .map(
      (s) => `
    <div class="bg-white p-4 rounded-3xl border border-slate-200 flex items-center justify-between gap-3 shadow-xs">
      <div class="flex items-center gap-3">
        <img src="${s.image_url}" class="w-20 h-14 object-cover rounded-2xl border" />
        <div>
          <div class="font-extrabold text-xs">${s.title}</div>
          <div class="text-[11px] text-slate-500">${s.subtitle || ''}</div>
        </div>
      </div>
      <button onclick="deleteSlide(${s.id})" class="bg-red-50 text-red-600 px-3 py-1.5 rounded-full text-xs font-bold">Xóa</button>
    </div>`
    )
    .join('');

  // Render Users
  if (Array.isArray(users)) {
    document.getElementById('admin-users-body').innerHTML = users
      .map(
        (u) => `
      <tr>
        <td class="p-4 font-bold">#${u.id}</td>
        <td class="p-4 font-bold">${u.fullname}</td>
        <td class="p-4">${u.email}</td>
        <td class="p-4">${u.phone || '-'}</td>
        <td class="p-4">
          <span class="px-3 py-1 rounded-full text-xs font-bold ${u.role === 'admin' ? 'bg-black text-white' : 'bg-slate-100 text-slate-700'}">
            ${u.role.toUpperCase()}
          </span>
        </td>
        <td class="p-4 text-xs text-slate-500">${new Date(u.created_at).toLocaleDateString('vi-VN')}</td>
      </tr>`
      )
      .join('');
  }
}

// ================= MODAL THÊM / SỬA SẢN PHẨM & KHO SIZE (UPLOAD FILE ẢNH) =================
function openProductFormModal(productId = null) {
  let legacyDescription = document.getElementById('prod-form_desc');
  if (!legacyDescription) {
    legacyDescription = document.createElement('textarea');
    legacyDescription.id = 'prod-form_desc';
    legacyDescription.style.display = 'none';
    document.body.appendChild(legacyDescription);
  }

  const modal = document.getElementById('product-form-modal');
  const titleEl = document.getElementById('prod-modal-title');
  const idInput = document.getElementById('edit-prod-id');
  const fileInput = document.getElementById('prod-image-file');
  const previewImg = document.getElementById('prod-image-preview');
  const container = document.getElementById('variant-rows-container');

  fileInput.value = '';
  container.innerHTML = '';

  if (productId) {
    const p = products.find((item) => item.id === productId);
    if (!p) return;
    titleEl.textContent = `Chỉnh sửa Sản phẩm & Kho Size — ${p.name}`;
    idInput.value = p.id;
    document.getElementById('prod-form-name').value = p.name;
    document.getElementById('prod-form-cat').value = p.category;
    document.getElementById('prod-form-weight').value = p.weight_gram || 1200;
    document.getElementById('prod-form-price').value = p.original_price;
    document.getElementById('prod-form-sale').value = p.sale_price || '';
    document.getElementById('prod-form_desc').value = p.description || '';
    previewImg.src = p.image_url;

    (p.variants || []).forEach((v) => addVariantRow(v));
  } else {
    titleEl.textContent = 'Thêm sản phẩm Adidas mới';
    idInput.value = '';
    document.getElementById('prod-form-name').value = '';
    document.getElementById('prod-form-cat').value = 'Originals';
    document.getElementById('prod-form-weight').value = 1200;
    document.getElementById('prod-form-price').value = '';
    document.getElementById('prod-form-sale').value = '';
    document.getElementById('prod-form_desc').value = '';
    previewImg.src = 'https://images.unsplash.com/photo-1587563871167-1ee9c731aefb?auto=format&fit=crop&w=400&q=80';

    [39, 40, 41, 42].forEach((sz) => addVariantRow({ size_eu: sz, color: 'Trắng, Đen', stock_quantity: 10 }));
  }

  modal.classList.remove('hidden');
}

function closeProductFormModal() {
  document.getElementById('product-form-modal').classList.add('hidden');
}

function previewProductImage(event) {
  const file = event.target.files[0];
  if (file) {
    document.getElementById('prod-image-preview').src = URL.createObjectURL(file);
  }
}

function addVariantRow(v = { size_eu: 40, color: 'Trắng, Đen', stock_quantity: 10 }) {
  const container = document.getElementById('variant-rows-container');
  const row = document.createElement('div');
  row.className = 'variant-item-row grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-xl border border-slate-200';
  row.dataset.variantId = v.id || '';
  row.innerHTML = `
    <div class="col-span-3">
      <input type="number" min="36" max="45" value="${v.size_eu}" placeholder="Size EU" class="var-size w-full border rounded-lg px-2 py-1 text-xs font-bold bg-white" required />
    </div>
    <div class="col-span-5">
      <input type="text" value="${v.color}" placeholder="Màu sắc" class="var-color w-full border rounded-lg px-2 py-1 text-xs bg-white" required />
    </div>
    <div class="col-span-3">
      <input type="number" min="0" value="${v.stock_quantity}" placeholder="Tồn kho" class="var-stock w-full border rounded-lg px-2 py-1 text-xs font-bold bg-white" required />
    </div>
    <div class="col-span-1 text-right">
      <button type="button" onclick="this.closest('.variant-item-row').remove()" class="text-red-600 font-black text-sm">&times;</button>
    </div>
  `;
  container.appendChild(row);
}

async function submitProductForm(e) {
  e.preventDefault();
  const editId = document.getElementById('edit-prod-id').value;
  const name = document.getElementById('prod-form-name').value.trim();
  const price = document.getElementById('prod-form-price').value;
  const submitButton = e.submitter;

  if (!name) return alert('Vui lòng nhập tên sản phẩm.');
  if (!price || Number(price) <= 0) return alert('Vui lòng nhập giá niêm yết hợp lệ.');

  const formData = new FormData();
  formData.append('name', name);
  formData.append('category', document.getElementById('prod-form-cat').value);
  formData.append('weight_gram', document.getElementById('prod-form-weight').value || 1200);
  formData.append('original_price', price);
  formData.append('sale_price', document.getElementById('prod-form-sale').value || '');
  formData.append('description', document.getElementById('prod-form-desc')?.value || document.getElementById('prod-form_desc')?.value || '');

  const fileInput = document.getElementById('prod-image-file');
  if (fileInput.files[0]) formData.append('image', fileInput.files[0]);

  const variants = Array.from(document.querySelectorAll('.variant-item-row')).map((row) => ({
    id: row.dataset.variantId ? Number(row.dataset.variantId) : null,
    size_eu: Number(row.querySelector('.var-size').value),
    color: row.querySelector('.var-color').value,
    stock_quantity: Number(row.querySelector('.var-stock').value)
  }));

  if (!variants.length) return alert('Vui lòng thêm ít nhất một size và tồn kho.');
  formData.append('variants', JSON.stringify(variants));

  const url = editId ? `/api/admin/products/${editId}` : '/api/admin/products';
  const method = editId ? 'PUT' : 'POST';

  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = 'ĐANG LƯU...';
  }

  try {
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${authToken}` },
      body: formData
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      return alert(`${data.message || 'Lỗi lưu sản phẩm'}${data.error ? ':\n' + data.error : ''}`);
    }

    closeProductFormModal();
    await loadProducts();
    await loadAdminData();
  } catch (error) {
    alert('Không thể kết nối máy chủ: ' + error.message);
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = 'LƯU SẢN PHẨM';
    }
  }
}

async function deleteProduct(id) {
  if (!confirm('Xác nhận xóa sản phẩm này khỏi hệ thống?')) return;
  const res = await fetch(`/api/admin/products/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${authToken}` }
  });
  const data = await res.json();
  if (!res.ok) return alert(data.message);
  await loadProducts();
  await loadAdminData();
}

async function handleAddSlide(e) {
  e.preventDefault();
  const formData = new FormData();
  formData.append('title', document.getElementById('new-slide-title').value);
  formData.append('subtitle', document.getElementById('new-slide-sub').value);
  const fileInput = document.getElementById('new-slide-file');
  if (fileInput.files[0]) {
    formData.append('image', fileInput.files[0]);
  }

  const res = await fetch('/api/admin/slides', {
    method: 'POST',
    headers: { Authorization: `Bearer ${authToken}` },
    body: formData
  });
  if (res.ok) {
    e.target.reset();
    await loadSlides();
    await loadAdminData();
  }
}

async function deleteSlide(id) {
  await fetch(`/api/admin/slides/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${authToken}` }
  });
  await loadSlides();
  await loadAdminData();
}

function openShippingLabel(orderId) {
  const o = adminOrdersCache.find((item) => item.id === orderId);
  if (!o) return;
  document.getElementById('shipping-label-content').innerHTML = `
    <div class="flex justify-between items-center border-b-2 border-black pb-2">
      <strong class="text-base tracking-widest">GIAO HÀNG NHANH</strong>
      <span class="bg-black text-white px-2 py-0.5 font-bold">ADIDAS VMU</span>
    </div>
    <div class="text-center py-2 bg-slate-100 font-mono font-black text-base tracking-widest border border-dashed border-black">
      ${o.ghn_order_code}
    </div>
    <div class="space-y-1">
      <div><strong>Người gửi:</strong> Kho Adidas Vietnam - Quận Ngô Quyền, Hải Phòng</div>
      <div><strong>Người nhận:</strong> ${o.customer_name} - ${o.customer_phone}</div>
      <div><strong>Địa chỉ giao:</strong> ${o.customer_address}</div>
    </div>
    <div class="border-t-2 border-black pt-2 flex justify-between items-center">
      <span>Tiền thu hộ (COD):</span>
      <strong class="text-base">${formatVND(o.total_amount)}</strong>
    </div>`;
  document.getElementById('label-modal').classList.remove('hidden');
}

function closeLabelModal() { document.getElementById('label-modal').classList.add('hidden'); }

async function updateOrderShipping(orderId, shipping_status) {
  await fetch(`/api/admin/orders/${orderId}/shipping`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
    body: JSON.stringify({ shipping_status })
  });
  await loadAdminData();
}

async function resendEmail(orderId) {
  const res = await fetch(`/api/admin/orders/${orderId}/resend-email`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${authToken}` }
  });
  const data = await res.json();
  alert(data.message);
  await loadAdminData();
}

async function exportOrdersCsv() {
  const res = await fetch('/api/admin/export-csv', {
    headers: { Authorization: `Bearer ${authToken}` }
  });
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'BaoCao_DonHang_Adidas_GHN.csv';
  a.click();
  URL.revokeObjectURL(url);
}
