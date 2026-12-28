async function checkAdminAccess() {
  const admin = isAdminUser();
  $('admin-forbidden').classList.toggle('hidden', admin);
  $('admin-dashboard').classList.toggle('hidden', !admin);
  if (admin) await loadAdminData();
}

function switchAdminTab(tab) {
  ['stats', 'products', 'orders', 'slides', 'users'].forEach((t) => {
    $(`admin-sec-${t}`).classList.add('hidden');
    $(`adtab-${t}`).className =
      'whitespace-nowrap px-5 py-2.5 rounded-full bg-white border border-slate-200 text-slate-700 text-xs sm:text-sm font-bold shadow-xs transition';
  });
  $(`admin-sec-${tab}`).classList.remove('hidden');
  $(`adtab-${tab}`).className =
    'whitespace-nowrap px-5 py-2.5 rounded-full bg-black text-white text-xs sm:text-sm font-bold shadow-xs transition';
}

async function loadAdminData() {
  if (currentUser?.role !== 'admin') return;
  await loadAllProducts();
  const [ordRes, usersRes] = await Promise.all([api('/api/admin/orders'), api('/api/admin/users')]);
  if (!ordRes.ok || currentUser?.role !== 'admin') return;

  const orders = ordRes.data;
  const users = usersRes.data;
  adminOrdersCache = orders;

  const products = allProducts; // trang quản trị không theo bộ lọc của cửa hàng
  const totalRev = orders.filter((o) => o.shipping_status === 'Delivered').reduce((s, o) => s + Number(o.total_amount), 0);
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
      <div class="flex justify-between font-bold mb-1"><span>${escapeHtml(cat)}</span><span>${val} đôi</span></div>
      <div class="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
        <div class="bg-black h-full rounded-full" style="width: ${Math.round((val / maxCat) * 100)}%"></div>
      </div>
    </div>`
    )
    .join('');

  // Biểu đồ trạng thái GHN
  const totalOrd = Math.max(1, orders.length);
  document.getElementById('chart-ghn-status').innerHTML = Object.keys(STATUS_LABELS)
    .map((st) => {
      const cnt = orders.filter((o) => o.shipping_status === st).length;
      const pct = Math.round((cnt / totalOrd) * 100);
      return `
      <div>
        <div class="flex justify-between font-bold mb-1"><span>${STATUS_LABELS[st]}</span><span>${cnt} đơn (${pct}%)</span></div>
        <div class="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
          <div class="bg-orange-600 h-full rounded-full" style="width: ${pct}%"></div>
        </div>
      </div>`;
    })
    .join('');

  // Bảng sản phẩm & tồn kho
  document.getElementById('admin-products-tbody').innerHTML = products
    .map((p) => {
      const variants = p.variants || [];
      const totalProdStock = variants.reduce((sum, v) => sum + Number(v.stock_quantity || 0), 0);
      const uniqueColors = [...new Set(variants.map((v) => v.color))].join(', ') || '-';
      const activePrice = Number(p.sale_price || p.original_price);
      const skuCode = `PRD-${String(p.id).padStart(2, '0')}`;

      return `
      <tr class="hover:bg-slate-50/80 transition">
        <td class="py-4 px-5">
          <div class="flex items-center gap-3.5">
            <img src="${escapeHtml(p.image_url)}" alt="${escapeHtml(p.name)}" class="w-14 h-14 rounded-2xl object-cover border border-slate-200 bg-slate-100 shrink-0" />
            <div>
              <div class="font-extrabold text-slate-900 text-sm">${escapeHtml(p.name)}</div>
              <div class="text-xs text-slate-400 mt-0.5">ID: ${skuCode} • ${variants.length} biến thể size</div>
            </div>
          </div>
        </td>
        <td class="py-4 px-4 text-slate-700 font-medium">${escapeHtml(p.category)}</td>
        <td class="py-4 px-4">
          <div class="font-extrabold text-slate-900 underline decoration-slate-300 underline-offset-2">${formatVND(activePrice)}</div>
          ${p.sale_price ? `<div class="text-xs text-slate-400 line-through mt-0.5">${formatVND(p.original_price)}</div>` : ''}
        </td>
        <td class="py-4 px-4 text-slate-700 text-xs sm:text-sm">${escapeHtml(uniqueColors)}</td>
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
        <div class="font-extrabold">${escapeHtml(o.order_code)}</div>
        <div class="text-xs text-orange-600 font-bold">${isLocalCode(o.ghn_order_code) ? 'Chưa có vận đơn' : escapeHtml(o.ghn_order_code)}</div>
      </td>
      <td class="p-4">
        <div class="font-bold">${escapeHtml(o.customer_name)} (${escapeHtml(o.customer_phone)})</div>
        <div class="text-xs text-slate-500 max-w-xs truncate">${escapeHtml(o.customer_address || '')}</div>
      </td>
      <td class="p-4 font-extrabold">${formatVND(o.total_amount)}</td>
      <td class="p-4">
        <select onchange="updateOrderShipping(${o.id}, this.value)" class="border rounded-full px-3 py-1 text-xs font-bold bg-white"
          ${(NEXT_STATUSES[o.shipping_status] || []).length ? '' : 'disabled'}>
          ${[o.shipping_status, ...(NEXT_STATUSES[o.shipping_status] || [])]
            .map((st) => `<option value="${st}">${STATUS_LABELS[st]}</option>`)
            .join('')}
        </select>
      </td>
      <td class="p-4">
        <span class="px-2.5 py-1 rounded-full text-[11px] font-bold ${o.email_status === 'SENT' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}">
          ${o.email_status || 'N/A'}
        </span>
      </td>
      <td class="p-4 text-right whitespace-nowrap">
        ${o.shipping_status === 'Not on GHN'
          ? `<button onclick="createShipment(${o.id})" class="bg-orange-600 hover:bg-orange-700 text-white px-3 py-1.5 rounded-full text-xs font-bold mr-1">Tạo vận đơn</button>`
          : ['Ready to pick', 'Delivering'].includes(o.shipping_status)
            ? `<button onclick="openShippingLabel(${o.id})" class="bg-orange-600 hover:bg-orange-700 text-white px-3 py-1.5 rounded-full text-xs font-bold mr-1">In tem GHN</button>`
            : ''}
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
        <img src="${escapeHtml(s.image_url)}" class="w-20 h-14 object-cover rounded-2xl border" />
        <div>
          <div class="font-extrabold text-xs">${escapeHtml(s.title)}</div>
          <div class="text-[11px] text-slate-500">${escapeHtml(s.subtitle || '')}</div>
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
        <td class="p-4 font-bold">${escapeHtml(u.fullname)}</td>
        <td class="p-4">${escapeHtml(u.email)}</td>
        <td class="p-4">${escapeHtml(u.phone || '-')}</td>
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

// ================= THÊM / SỬA SẢN PHẨM & KHO SIZE =================
function openProductFormModal(productId = null) {
  const modal = document.getElementById('product-form-modal');
  const titleEl = document.getElementById('prod-modal-title');
  const idInput = document.getElementById('edit-prod-id');
  const fileInput = document.getElementById('prod-image-file');
  const previewImg = document.getElementById('prod-image-preview');
  const container = document.getElementById('variant-rows-container');

  fileInput.value = '';
  container.innerHTML = '';

  if (productId) {
    const p = allProducts.find((item) => item.id === productId);
    if (!p) return;
    titleEl.textContent = `Chỉnh sửa Sản phẩm & Kho Size — ${p.name}`;
    idInput.value = p.id;
    document.getElementById('prod-form-name').value = p.name;
    document.getElementById('prod-form-cat').value = p.category;
    document.getElementById('prod-form-weight').value = p.weight_gram || 1200;
    document.getElementById('prod-form-price').value = p.original_price;
    document.getElementById('prod-form-sale').value = p.sale_price || '';
    document.getElementById('prod-form-desc').value = p.description || '';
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
    document.getElementById('prod-form-desc').value = '';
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
  row.dataset.originalStock = v.id ? v.stock_quantity : '';
  row.innerHTML = `
    <div class="col-span-3">
      <input type="number" min="36" max="45" value="${v.size_eu}" placeholder="Size EU" class="var-size w-full border rounded-lg px-2 py-1 text-xs font-bold bg-white" required />
    </div>
    <div class="col-span-5">
      <input type="text" value="${escapeHtml(v.color)}" placeholder="Màu sắc" class="var-color w-full border rounded-lg px-2 py-1 text-xs bg-white" required />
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
  const formData = new FormData();

  formData.append('name', document.getElementById('prod-form-name').value);
  formData.append('category', document.getElementById('prod-form-cat').value);
  formData.append('weight_gram', document.getElementById('prod-form-weight').value || 1200);
  formData.append('original_price', document.getElementById('prod-form-price').value);
  formData.append('sale_price', document.getElementById('prod-form-sale').value || '');
  formData.append('description', document.getElementById('prod-form-desc').value);

  const fileInput = document.getElementById('prod-image-file');
  if (fileInput.files[0]) {
    formData.append('image', fileInput.files[0]);
  }

  const variants = Array.from(document.querySelectorAll('.variant-item-row')).map((row) => ({
    id: row.dataset.variantId ? Number(row.dataset.variantId) : null,
    size_eu: Number(row.querySelector('.var-size').value),
    color: row.querySelector('.var-color').value,
    stock_quantity: Number(row.querySelector('.var-stock').value),
    original_stock: row.dataset.originalStock === '' ? null : Number(row.dataset.originalStock)
  }));
  formData.append('variants', JSON.stringify(variants));

  const r = await api(editId ? `/api/admin/products/${editId}` : '/api/admin/products', {
    method: editId ? 'PUT' : 'POST',
    body: formData
  });
  if (!r.ok) return alert(r.data.message || 'Lỗi lưu sản phẩm');
  closeProductFormModal();
  await loadProducts();
  await loadAdminData();
}

async function deleteProduct(id) {
  if (!confirm('Xác nhận xóa sản phẩm này khỏi hệ thống?')) return;
  const r = await api(`/api/admin/products/${id}`, { method: 'DELETE' });
  if (!r.ok) return alert(r.data.message);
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

  const r = await api('/api/admin/slides', { method: 'POST', body: formData });
  if (!r.ok) return alert(r.data.message || 'Không thêm được slide.');
  e.target.reset();
  await loadSlides();
  await loadAdminData();
}

async function deleteSlide(id) {
  if (!confirm('Xóa banner này?')) return;
  const r = await api(`/api/admin/slides/${id}`, { method: 'DELETE' });
  if (!r.ok) return alert(r.data.message || 'Không xóa được slide.');
  slides = slides.filter((s) => s.id !== id);
  currentSlideIndex = 0;
  renderSlide();
  await loadSlides();
  await loadAdminData();
}

function openShippingLabel(orderId) {
  const o = adminOrdersCache.find((item) => item.id === orderId);
  if (!o) return;
  document.getElementById('shipping-label-content').innerHTML = `
    <div class="flex justify-between items-center border-b-2 border-black pb-2">
      <strong class="text-base tracking-widest">GIAO HÀNG NHANH</strong>
      <span class="bg-black text-white px-2 py-0.5 font-bold">ADIDAS VIETNAM</span>
    </div>
    <div class="text-center py-2 bg-slate-100 font-mono font-black text-base tracking-widest border border-dashed border-black">
      ${escapeHtml(o.ghn_order_code)}
    </div>
    <div class="space-y-1">
      <div><strong>Người gửi:</strong> Kho Adidas Vietnam - Quận Ngô Quyền, Hải Phòng</div>
      <div><strong>Người nhận:</strong> ${escapeHtml(o.customer_name)} - ${escapeHtml(o.customer_phone)}</div>
      <div><strong>Địa chỉ giao:</strong> ${escapeHtml(o.customer_address)}</div>
    </div>
    <div class="border-t-2 border-black pt-2 flex justify-between items-center">
      <span>Tiền thu hộ (COD):</span>
      <strong class="text-base">${formatVND(o.total_amount)}</strong>
    </div>`;
  document.getElementById('label-modal').classList.remove('hidden');
}

function closeLabelModal() { document.getElementById('label-modal').classList.add('hidden'); }

async function updateOrderShipping(orderId, shipping_status) {
  if (['Cancelled', 'Returned'].includes(shipping_status) &&
      !confirm(`Chuyển đơn sang "${STATUS_LABELS[shipping_status]}"? Hàng sẽ được cộng lại vào kho và không đổi lại được.`)) {
    return loadAdminData();
  }
  const r = await api(`/api/admin/orders/${orderId}/shipping`, { method: 'PUT', json: { shipping_status } });
  if (!r.ok) alert(r.data.message);
  await loadProducts();
  await loadAdminData();
}

async function createShipment(orderId) {
  let r = await api(`/api/admin/orders/${orderId}/shipment`, { method: 'POST', json: {} });
  if (r.data.need_code) {
    const ghn_order_code = prompt(r.data.message);
    if (!ghn_order_code) return;
    r = await api(`/api/admin/orders/${orderId}/shipment`, { method: 'POST', json: { ghn_order_code } });
  }
  alert(r.data.message);
  await loadAdminData();
}

async function resendEmail(orderId) {
  const r = await api(`/api/admin/orders/${orderId}/resend-email`, { method: 'POST' });
  alert(r.data.message);
  await loadAdminData();
}

async function exportOrdersCsv() {
  const res = await fetch('/api/admin/export-csv', { headers: authHeaders() });
  if (!res.ok) return alert('Không xuất được báo cáo. Hãy đăng nhập lại.');
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'BaoCao_DonHang_Adidas_GHN.csv';
  a.click();
  URL.revokeObjectURL(url);
}
