let products = [];
let slides = [];
let currentSlideIndex = 0;
let selectedVariants = {};
let availableCoupons = [];
let appliedCoupons = [];
let currentShippingFee = 0;
let currentUser = JSON.parse(localStorage.getItem('adidas_user') || 'null');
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

  // KhĂ´ng gĂ¡n dá»¯ liá»‡u chung cÅ© cho tĂ i khoáº£n Admin.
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

let cart = isAdminUser(currentUser) ? [] : getStoredJSON(cartStorageKey(), []);
let emailInbox = isAdminUser(currentUser) ? [] : getStoredJSON(inboxStorageKey(), []);
migrateLegacyAccountStorage();
cart = isAdminUser(currentUser) ? [] : getStoredJSON(cartStorageKey(), []);
emailInbox = isAdminUser(currentUser) ? [] : getStoredJSON(inboxStorageKey(), []);

const formatVND = (n) => Number(n || 0).toLocaleString('vi-VN') + 'Ä‘';

document.addEventListener('DOMContentLoaded', async () => {
  updateUserUI();
  renderEmailInbox();
  await Promise.all([loadSlides(), loadProducts(), loadCoupons(), loadProvinces()]);
  renderCart();
  setInterval(() => {
    if (slides.length > 1) nextSlide();
  }, 6000);
});

// ================= ÄIá»€U HÆ¯á»NG TAB =================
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

// ================= SLIDER TRANG CHá»¦ =================
async function loadSlides() {
  try {
    const res = await fetch('/api/slides');
    const data = await res.json();
    if (Array.isArray(data) && data.length > 0) {
      slides = data;
      renderSlide();
    }
  } catch (e) {
    console.error('Lá»—i táº£i slides:', e);
  }
}

function renderSlide() {
  if (!slides.length) return;
  const idx = currentSlideIndex % slides.length;
  const s = slides[idx];
  document.getElementById('slide-img').src = s.image_url;
  document.getElementById('slide-title').textContent = s.title;
  document.getElementById('slide-subtitle').textContent = s.subtitle || '';

  document.getElementById('slide-dots').innerHTML = slides
    .map(
      (_, i) =>
        `<button onclick="goSlide(${i})" class="h-2 rounded-full transition-all ${
          i === idx ? 'w-6 bg-white' : 'w-2 bg-white/40'
        }"></button>`
    )
    .join('');
}

function goSlide(i) { currentSlideIndex = i; renderSlide(); }
function nextSlide() { if (slides.length) { currentSlideIndex = (currentSlideIndex + 1) % slides.length; renderSlide(); } }
function prevSlide() { if (slides.length) { currentSlideIndex = (currentSlideIndex - 1 + slides.length) % slides.length; renderSlide(); } }

// ================= Sáº¢N PHáº¨M & Bá»˜ Lá»ŒC (FR-01, FR-02, BR-03) =================
function resetFilters() {
  document.getElementById('filter-search').value = '';
  document.getElementById('filter-category').value = 'ALL';
  document.getElementById('filter-size').value = 'ALL';
  document.getElementById('filter-price').value = '';
  document.getElementById('filter-sort').value = 'default';
  loadProducts();
}

async function loadProducts() {
  const grid = document.getElementById('product-grid');
  try {
    const search = document.getElementById('filter-search').value;
    const category = document.getElementById('filter-category').value;
    const size = document.getElementById('filter-size').value;
    const maxPrice = document.getElementById('filter-price').value;

    const params = new URLSearchParams({ search, category, size, maxPrice });
    const res = await fetch(`/api/products?${params.toString()}`);
    const data = await res.json();

    if (!res.ok || !Array.isArray(data)) {
      grid.innerHTML = `<div class="col-span-full bg-red-50 border border-red-200 text-red-700 p-4 rounded-2xl text-sm">
        KhĂ´ng thá»ƒ táº£i danh sĂ¡ch sáº£n pháº©m tá»« MySQL: ${data.message || data.error || 'Lá»—i API'}
      </div>`;
      return;
    }

    products = data;
    renderProducts();
  } catch (err) {
    grid.innerHTML = `<div class="col-span-full bg-red-50 border border-red-200 text-red-700 p-4 rounded-2xl text-sm">
      Lá»—i káº¿t ná»‘i mĂ¡y chá»§: ${err.message}
    </div>`;
  }
}

function renderProducts() {
  const grid = document.getElementById('product-grid');
  const sortMode = document.getElementById('filter-sort').value;

  let list = [...products];
  if (sortMode === 'price_asc') {
    list.sort((a, b) => Number(a.sale_price || a.original_price) - Number(b.sale_price || b.original_price));
  } else if (sortMode === 'price_desc') {
    list.sort((a, b) => Number(b.sale_price || b.original_price) - Number(a.sale_price || a.original_price));
  } else if (sortMode === 'sale') {
    list = list.filter((p) => Boolean(p.sale_price));
  }

  document.getElementById('product-total-badge').textContent = `${list.length} máº«u`;

  if (!list.length) {
    grid.innerHTML = `<div class="col-span-full bg-white border border-slate-200 rounded-3xl text-center py-12 text-slate-500 text-sm">
      KhĂ´ng tĂ¬m tháº¥y máº«u giĂ y Adidas phĂ¹ há»£p bá»™ lá»c hiá»‡n táº¡i.
    </div>`;
    return;
  }

  grid.innerHTML = list
    .map((p) => {
      const variants = p.variants || [];
      const defaultVar = variants.find((v) => v.stock_quantity > 0) || variants[0];
      if (!selectedVariants[p.id] && defaultVar) {
        selectedVariants[p.id] = defaultVar.id;
      }
      const activeVar = variants.find((v) => v.id === selectedVariants[p.id]) || defaultVar;
      const activePrice = Number(p.sale_price || p.original_price);
      const origPrice = Number(p.original_price);
      const discountPct = p.sale_price ? Math.round(((origPrice - activePrice) / origPrice) * 100) : 0;
      const outOfStockAll = variants.every((v) => v.stock_quantity <= 0);

      const sizeButtons = variants
        .map((v) => {
          const isSelected = activeVar && v.id === activeVar.id;
          return `<button type="button"
            onclick="selectVariant(${p.id}, ${v.id})"
            ${v.stock_quantity <= 0 ? 'disabled' : ''}
            class="size-pill border border-slate-300 rounded-lg px-2.5 py-1 text-xs ${isSelected ? 'active' : 'hover:border-black'}">
            ${v.size_eu} <span class="text-[10px] opacity-75">(${v.stock_quantity})</span>
          </button>`;
        })
        .join('');

      return `
      <div class="group bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-sm hover:shadow-md transition flex flex-col justify-between">
        <div>
          <div class="relative h-60 bg-slate-100 overflow-hidden cursor-pointer" onclick="openProductModal(${p.id})">
            <img src="${p.image_url}" alt="${p.name}" class="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
            <span class="absolute top-3 left-3 bg-black text-white text-[11px] font-bold px-3 py-1 rounded-full">${p.category}</span>
            ${discountPct > 0 ? `<span class="absolute top-3 right-3 bg-orange-600 text-white text-[11px] font-extrabold px-2.5 py-1 rounded-full">-${discountPct}%</span>` : ''}
          </div>
          <div class="p-5 space-y-2.5">
            <h3 onclick="openProductModal(${p.id})" class="font-extrabold text-base text-slate-900 hover:text-orange-600 cursor-pointer">${p.name}</h3>
            <p class="text-xs text-slate-500 line-clamp-2">${p.description || ''}</p>
            <div class="flex items-baseline gap-2">
              <span class="text-lg font-black text-slate-900">${formatVND(activePrice)}</span>
              ${p.sale_price ? `<span class="text-xs text-slate-400 line-through">${formatVND(origPrice)}</span>` : ''}
            </div>
            <div>
              <div class="text-[11px] font-semibold text-slate-600 mb-1.5">
                Size EU (${activeVar ? `${activeVar.color} â€¢ CĂ²n ${activeVar.stock_quantity} Ä‘Ă´i` : 'Háº¿t hĂ ng'}):
              </div>
              <div class="flex flex-wrap gap-1.5">${sizeButtons}</div>
            </div>
          </div>
        </div>
        <div class="p-5 pt-0">
          <div class="grid grid-cols-2 gap-2">
            <button onclick="addToCart(${p.id})" ${outOfStockAll ? 'disabled' : ''}
              class="py-3 rounded-full font-extrabold text-[11px] tracking-wide whitespace-nowrap ${
                outOfStockAll ? 'bg-slate-200 text-slate-500 cursor-not-allowed' : 'bg-black hover:bg-zinc-800 text-white'
              }">
              ${outOfStockAll ? 'Háº¾T HĂ€NG' : '+ GIá» HĂ€NG'}
            </button>
            <button onclick="buyNow(${p.id})" ${outOfStockAll ? 'disabled' : ''}
              class="py-3 rounded-full font-extrabold text-[11px] tracking-wide whitespace-nowrap ${
                outOfStockAll ? 'bg-slate-200 text-slate-500 cursor-not-allowed' : 'bg-orange-600 hover:bg-orange-700 text-white'
              }">
              MUA NGAY
            </button>
          </div>
        </div>
      </div>`;
    })
    .join('');
}

function selectVariant(productId, variantId) {
  selectedVariants[productId] = variantId;
  renderProducts();
}

function openProductModal(productId) {
  const p = products.find((item) => item.id === productId);
  if (!p) return;
  const variants = p.variants || [];
  const activeVar = variants.find((v) => v.id === selectedVariants[p.id]) || variants[0];
  const activePrice = Number(p.sale_price || p.original_price);
  const volWeight = Math.round((((p.length_cm || 33) * (p.width_cm || 22) * (p.height_cm || 12)) / 5000) * 1000);

  document.getElementById('product-modal-content').innerHTML = `
    <div class="grid grid-cols-1 md:grid-cols-2">
      <div class="bg-slate-100 h-72 md:h-full">
        <img src="${p.image_url}" alt="${p.name}" class="w-full h-full object-cover" />
      </div>
      <div class="p-6 space-y-4">
        <div class="flex justify-between items-start">
          <div>
            <span class="text-xs font-bold uppercase text-orange-600">${p.category}</span>
            <h3 class="text-xl font-black mt-0.5">${p.name}</h3>
          </div>
          <button onclick="closeProductModal()" class="text-2xl text-slate-400 hover:text-black font-bold">&times;</button>
        </div>
        <div class="flex items-baseline gap-2.5">
          <span class="text-2xl font-black">${formatVND(activePrice)}</span>
          ${p.sale_price ? `<span class="text-sm text-slate-400 line-through">${formatVND(p.original_price)}</span>` : ''}
        </div>
        <p class="text-xs text-slate-600 leading-relaxed">${p.description || ''}</p>
        <div class="bg-slate-50 border border-slate-200 rounded-2xl p-3 text-xs space-y-1">
          <div class="font-bold text-slate-800">ThĂ´ng sá»‘ Ä‘Ă³ng gĂ³i GHN (BR-02):</div>
          <div>Trá»ng lÆ°á»£ng thá»±c: <strong>${p.weight_gram || 1200}g</strong> | Quy Ä‘á»•i thá»ƒ tĂ­ch: <strong>${volWeight}g</strong></div>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${variants
            .map(
              (v) => `<button onclick="selectVariant(${p.id}, ${v.id}); openProductModal(${p.id})" ${v.stock_quantity <= 0 ? 'disabled' : ''}
                class="size-pill border rounded-lg px-3 py-1.5 text-xs ${activeVar && v.id === activeVar.id ? 'active' : ''}">
                EU ${v.size_eu} (${v.stock_quantity})
              </button>`
            )
            .join('')}
        </div>
        <button onclick="closeProductModal(); addToCart(${p.id})" class="w-full bg-black hover:bg-zinc-800 text-white py-3 rounded-full font-extrabold text-xs uppercase">
          ThĂªm size ${activeVar ? activeVar.size_eu : ''} vĂ o giá» hĂ ng
        </button>
      </div>
    </div>`;
  document.getElementById('product-modal').classList.remove('hidden');
}

function closeProductModal() {
  document.getElementById('product-modal').classList.add('hidden');
}

// ================= GIá» HĂ€NG & MĂƒ GIáº¢M GIĂ (FR-03, FR-13) =================
function toggleCart(open) {
  if (isAdminUser(currentUser)) {
    document.getElementById('cart-drawer').classList.add('hidden');
    return;
  }
  const drawer = document.getElementById('cart-drawer');
  if (open) {
    drawer.classList.remove('hidden');
    if (currentUser) {
      if (!document.getElementById('chk-name').value) document.getElementById('chk-name').value = currentUser.fullname || '';
      if (!document.getElementById('chk-email').value) document.getElementById('chk-email').value = currentUser.email || '';
      if (!document.getElementById('chk-phone').value) document.getElementById('chk-phone').value = currentUser.phone || '';
    }
  } else {
    drawer.classList.add('hidden');
  }
}

function addToCart(productId) {
  if (isAdminUser(currentUser)) return;

  const product = products.find((p) => p.id === productId);
  const variantId = selectedVariants[productId];
  const variant = product?.variants.find((v) => v.id === variantId);
  if (!product || !variant || variant.stock_quantity <= 0) return alert('Vui lĂ²ng chá»n size cĂ²n hĂ ng.');

  const existing = cart.find((c) => c.variant_id === variant.id);
  if (existing) {
    if (existing.quantity + 1 > variant.stock_quantity) return alert(`Kho chá»‰ cĂ²n ${variant.stock_quantity} Ä‘Ă´i cho size ${variant.size_eu} EU!`);
    existing.quantity += 1;
  } else {
    cart.push({
      product_id: product.id,
      variant_id: variant.id,
      product_name: product.name,
      image_url: product.image_url,
      size_eu: variant.size_eu,
      color: variant.color,
      unit_price: Number(product.sale_price || product.original_price),
      weight_gram: Number(product.weight_gram || 1200),
      max_stock: variant.stock_quantity,
      quantity: 1
    });

    function flyToCart(imageUrl) {
  const source = document.querySelector(
    `img[src="${CSS.escape(imageUrl)}"]`
  );
  const cartButton = document.querySelector(
    '#cart-count'
  )?.parentElement;
  if (!source || !cartButton) return;
  const start = source.getBoundingClientRect();
  const end = cartButton.getBoundingChild?.() || cartButton.getBoundingClientRect();
  const flyingImage = document.createElement('img');
  flyingImage.src = imageUrl;
  flyingImage.style.cssText = `
    position: fixed;
    z-index: 9999;
    left: ${start.left + start.width / 2 - 35}px;
    top: ${start.top + start.height / 2 - 35}px;
    width: 70px;
    height: 70px;
    border-radius: 50%;
    object-fit: cover;
    pointer-events: none;
    transition: all 700ms cubic-bezier(.4, 0, .2, 1);
  `;
  document.body.appendChild(flyingImage);
  requestAnimationFrame(() => {
    flyingImage.style.left = `${end.left + end.width / 2 - 20}px`;
    flyingImage.style.top = `${end.top + end.height / 2 - 20}px`;
    flyingImage.style.width = '40px';
    flyingImage.style.height = '40px';
    flyingImage.style.opacity = '0.25';
    flyingImage.style.transform = 'scale(0.5)';
  });
  flyingImage.addEventListener('transitionend', () => {
    flyingImage.remove();
    cartButton.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.12)' },
        { transform: 'scale(1)' }
      ],
      { duration: 300 }
    );
  });
}
  }
  flyToCart(product.image_url);
  saveCart();
  renderCart();
  recalculateGHNFee();
  // toggleCart(true);
}

function buyNow(productId) {
  if (isAdminUser(currentUser)) return;

  const product = products.find((p) => p.id === productId);
  const variantId = selectedVariants[productId];
  const variant = product?.variants.find((v) => v.id === variantId);
  if (!product || !variant || variant.stock_quantity <= 0) {
    return alert('Vui lĂ²ng chá»n size cĂ²n hĂ ng.');
  }

  toggleCart(true);
}

function updateCartQty(variantId, delta) {
  const item = cart.find((c) => c.variant_id === variantId);
  if (!item) return;

  const nextQty = item.quantity + delta;
  if (nextQty < 1) return;
  if (nextQty > item.max_stock) return alert(`KhĂ´ng thá»ƒ vÆ°á»£t quĂ¡ tá»“n kho (${item.max_stock} Ä‘Ă´i).`);

  item.quantity = nextQty;
  saveCart();
  renderCart();
  recalculateGHNFee();
}

function removeCartItem(variantId) {
  cart = cart.filter((item) => item.variant_id !== variantId);
  saveCart();
  renderCart();
  recalculateGHNFee();
}

function saveCart() {
  localStorage.setItem(cartStorageKey(), JSON.stringify(cart));
}

async function loadCoupons() {
  try {
    const res = await fetch('/api/coupons');
    const data = await res.json();
    if (Array.isArray(data)) availableCoupons = data;
  } catch (e) {}
}

function quickFillCoupon(code) {
  document.getElementById('coupon-input').value = code;
  applyCoupon();
}

function applyCoupon() {
  const code = document.getElementById('coupon-input').value.trim().toUpperCase();
  if (!code) return;
  const found = availableCoupons.find((c) => c.code === code);
  if (!found) return alert('MĂ£ giáº£m giĂ¡ khĂ´ng tá»“n táº¡i.');
  if (appliedCoupons.some((c) => c.code === code)) return alert('MĂ£ nĂ y Ä‘Ă£ Ä‘Æ°á»£c Ă¡p dá»¥ng.');

  if (appliedCoupons.filter((c) => c.type === found.type).length >= 1) {
    const typeLabel = found.type === 'ORDER' ? 'mĂ£ giáº£m giĂ¡ Ä‘Æ¡n hĂ ng' : 'mĂ£ giáº£m phĂ­ váº­n chuyá»ƒn';
    return alert(`Má»—i Ä‘Æ¡n hĂ ng chá»‰ Ä‘Æ°á»£c Ă¡p dá»¥ng tá»‘i Ä‘a 1 ${typeLabel} (${found.type}).`);
  }

  appliedCoupons.push(found);
  document.getElementById('coupon-input').value = '';
  renderCart();
}

function removeCoupon(code) {
  appliedCoupons = appliedCoupons.filter((c) => c.code !== code);
  renderCart();
}

function renderCart() {
  document.getElementById('cart-count').textContent = cart.reduce((sum, i) => sum + i.quantity, 0);
  const list = document.getElementById('cart-items-list');

  if (!cart.length) {
    list.innerHTML = `<div class="text-center py-6 text-sm text-slate-400">Giá» hĂ ng cá»§a báº¡n Ä‘ang trá»‘ng.</div>`;
  } else {
    list.innerHTML = cart
      .map(
        (item) => `
      <div class="flex gap-3 bg-white border border-slate-200 p-2.5 rounded-2xl items-center">
        <img src="${item.image_url}" class="w-16 h-16 rounded-xl object-cover bg-slate-100" />
        <div class="flex-1 min-w-0">
          <div class="font-bold text-xs truncate">${item.product_name}</div>
          <div class="text-[11px] text-slate-500">Size ${item.size_eu} EU â€¢ ${item.color}</div>
          <div class="font-extrabold text-xs text-orange-600 mt-0.5">${formatVND(item.unit_price)}</div>
        </div>
        <div class="flex items-center gap-1.5">
          <button onclick="updateCartQty(${item.variant_id}, -1)" ${item.quantity <= 1 ? 'disabled' : ''}
            class="w-6 h-6 border rounded-lg font-bold text-xs ${item.quantity <= 1 ? 'bg-slate-100 text-slate-300 cursor-not-allowed' : 'hover:bg-slate-100'}">-</button>
          <span class="text-xs font-extrabold w-5 text-center">${item.quantity}</span>
          <button onclick="updateCartQty(${item.variant_id}, 1)" class="w-6 h-6 border rounded-lg font-bold text-xs hover:bg-slate-100">+</button>
          <button onclick="removeCartItem(${item.variant_id})"
            title="XĂ³a sáº£n pháº©m"
            class="ml-1 w-7 h-7 rounded-full bg-red-50 text-red-600 hover:bg-red-100 font-black text-sm transition"
            aria-label="XĂ³a ${item.product_name}">&times;</button>
        </div>
      </div>`
      )
      .join('');
  }

  document.getElementById('applied-coupons').innerHTML = appliedCoupons
    .map(
      (c) => `<span class="bg-emerald-100 text-emerald-800 text-[11px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1.5">
        ${c.code} <button onclick="removeCoupon('${c.code}')" class="font-black text-red-600">&times;</button>
      </span>`
    )
    .join('');

  const subtotal = cart.reduce((sum, i) => sum + i.unit_price * i.quantity, 0);
  let orderDiscount = 0;
  let shipDiscount = 0;

  appliedCoupons.forEach((c) => {
    if (c.type === 'ORDER') {
      orderDiscount += c.discount_type === 'PERCENT' ? Math.min((subtotal * c.discount_value) / 100, c.max_discount || Infinity) : Number(c.discount_value);
    } else if (c.type === 'SHIPPING') {
      shipDiscount += Number(c.discount_value);
    }
  });

  orderDiscount = Math.min(orderDiscount, subtotal);
  shipDiscount = Math.min(shipDiscount, currentShippingFee);
  const totalDiscount = orderDiscount + shipDiscount;
  const totalAmount = Math.max(0, subtotal - totalDiscount + currentShippingFee);

  document.getElementById('sum-subtotal').textContent = formatVND(subtotal);
  document.getElementById('sum-discount').textContent = `- ${formatVND(totalDiscount)}`;
  document.getElementById('sum-shipping').textContent = formatVND(currentShippingFee);
  document.getElementById('sum-total').textContent = formatVND(totalAmount);
}

// ================= Äá»A GIá»I 3 Cáº¤P & PHĂ SHIP GHN =================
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
  wardSel.innerHTML = `<option value="">-- PhÆ°á»ng/XĂ£ --</option>`;
  wardSel.disabled = true;

  if (!provinceId) {
    distSel.innerHTML = `<option value="">-- Quáº­n/Huyá»‡n --</option>`;
    distSel.disabled = true;
    return;
  }
  const res = await fetch(`/api/ghn/districts/${provinceId}`);
  const data = await res.json();
  distSel.innerHTML = `<option value="">-- Quáº­n/Huyá»‡n --</option>` + data.map((d) => `<option value="${d.DistrictID}">${d.DistrictName}</option>`).join('');
  distSel.disabled = false;
}

async function onDistrictChange() {
  const districtId = document.getElementById('ghn-district').value;
  const wardSel = document.getElementById('ghn-ward');
  if (!districtId) {
    wardSel.innerHTML = `<option value="">-- PhÆ°á»ng/XĂ£ --</option>`;
    wardSel.disabled = true;
    return;
  }
  const res = await fetch(`/api/ghn/wards/${districtId}`);
  const data = await res.json();
  wardSel.innerHTML = `<option value="">-- PhÆ°á»ng/XĂ£ --</option>` + data.map((w) => `<option value="${w.WardCode}">${w.WardName}</option>`).join('');
  wardSel.disabled = false;
}

async function onWardChange() {
  await recalculateGHNFee();
}

async function fillTestAddressUS02() {
  if (!document.getElementById('chk-name').value) document.getElementById('chk-name').value = 'Äá»— HoĂ ng Minh SÆ¡n';
  if (!document.getElementById('chk-phone').value) document.getElementById('chk-phone').value = '0857645286';
  if (!document.getElementById('chk-email').value) document.getElementById('chk-email').value = currentUser?.email || 'sonnhat0710@gmail.com';
  document.getElementById('chk-address').value = 'Sá»‘ 12 ÄÆ°á»ng MĂ¡y Chai';

  const provSel = document.getElementById('ghn-province');
  const hpOpt = Array.from(provSel.options).find((o) => o.text.includes('Háº£i PhĂ²ng'));
  if (!hpOpt) return;
  provSel.value = hpOpt.value;
  await onProvinceChange();

  const distSel = document.getElementById('ghn-district');
  const nqOpt = Array.from(distSel.options).find((o) => o.text.includes('NgĂ´ Quyá»n'));
  if (nqOpt) {
    distSel.value = nqOpt.value;
    await onDistrictChange();
    const wardSel = document.getElementById('ghn-ward');
    const mcOpt = Array.from(wardSel.options).find((o) => o.text.includes('MĂ¡y Chai'));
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

  document.getElementById('ghn-fee-display').textContent = 'Äang gá»i API GHN...';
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
  document.getElementById('ghn-fee-display').textContent = `${formatVND(currentShippingFee)} [${data.source} â€¢ ${latencyMs}ms]`;
  document.getElementById('ghn-weight-info').textContent = `CĂ¢n náº·ng thá»±c: ${data.actual_weight}g | Quy Ä‘á»•i thá»ƒ tĂ­ch: ${data.volumetric_weight}g | TĂ­nh cÆ°á»›c GHN: ${data.chargeable_weight}g`;
  renderCart();
}

// ================= Äáº¶T HĂ€NG & Táº O Váº¬N ÄÆ N GHN =================
async function placeOrder() {
  if (!cart.length) return alert('Giá» hĂ ng Ä‘ang trá»‘ng!');
  const customer_name = document.getElementById('chk-name').value.trim();
  const customer_phone = document.getElementById('chk-phone').value.trim();
  const customer_email = document.getElementById('chk-email').value.trim();
  const street = document.getElementById('chk-address').value.trim();

  const provSel = document.getElementById('ghn-province');
  const distSel = document.getElementById('ghn-district');
  const wardSel = document.getElementById('ghn-ward');

  if (!customer_name || !customer_phone || !customer_email || !street || !provSel.value || !distSel.value || !wardSel.value) {
    return alert('Vui lĂ²ng Ä‘iá»n Ä‘áº§y Ä‘á»§ thĂ´ng tin ngÆ°á»i nháº­n, email vĂ  Ä‘á»‹a chá»‰ 3 cáº¥p GHN.');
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
  btn.textContent = 'ÄANG Táº O Váº¬N ÄÆ N GHN & Gá»¬I EMAIL...';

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
      <div><strong>MĂ£ Ä‘Æ¡n hĂ ng:</strong> ${data.order.order_code}</div>
      <div><strong>MĂ£ váº­n Ä‘Æ¡n GHN:</strong> <span class="text-orange-600 font-extrabold">${data.order.ghn_order_code}</span> (${data.order.ghn_source})</div>
      <div><strong>Email hĂ³a Ä‘Æ¡n SMTP:</strong> <span class="font-bold ${data.order.email_status === 'SENT' ? 'text-emerald-600' : 'text-red-600'}">${data.order.email_status}</span> &rarr; ${customer_email}</div>
      <div><strong>Tá»•ng thanh toĂ¡n COD:</strong> ${formatVND(data.order.total_amount)}</div>
    `;
    document.getElementById('success-modal').classList.remove('hidden');
  } catch (err) {
    alert('Äáº·t hĂ ng tháº¥t báº¡i: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'XĂC NHáº¬N Äáº¶T HĂ€NG & Táº O Váº¬N ÄÆ N GHN';
  }
}

function closeSuccessModal() { document.getElementById('success-modal').classList.add('hidden'); }
function goTrackFromSuccess() { closeSuccessModal(); switchTab('track'); document.getElementById('track-code-input').value = lastCreatedCode; trackOrder(); }
function goInboxFromSuccess() { closeSuccessModal(); switchTab('inbox'); }

// ================= Há»˜P THÆ¯ HĂ“A ÄÆ N HTML =================
function renderEmailInbox() {
  document.getElementById('inbox-badge').textContent = emailInbox.length;
  const container = document.getElementById('email-inbox-list');
  if (!emailInbox.length) {
    container.innerHTML = `<div class="bg-white p-8 rounded-3xl border border-slate-200 text-center text-sm text-slate-500">
      ChÆ°a cĂ³ hĂ³a Ä‘Æ¡n Ä‘iá»‡n tá»­ nĂ o. HĂ£y Ä‘áº·t thá»­ má»™t Ä‘Æ¡n giĂ y Adidas Ä‘á»ƒ kiá»ƒm tra tĂ­nh nÄƒng tá»± Ä‘á»™ng gá»­i Email hĂ³a Ä‘Æ¡n HTML!
    </div>`;
    return;
  }

  container.innerHTML = emailInbox
    .map(
      (mail) => `
    <div class="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
      <div class="bg-black text-white px-5 py-3.5 flex flex-wrap justify-between items-center gap-2">
        <div>
          <div class="text-xs text-gray-400">Tá»›i: ${mail.customer_email} â€¢ LĂºc: ${mail.sent_at}</div>
          <div class="font-extrabold text-sm">[ADIDAS] XĂ¡c nháº­n Ä‘Æ¡n hĂ ng ${mail.order_code} - MĂ£ váº­n Ä‘Æ¡n GHN: ${mail.ghn_order_code}</div>
        </div>
        <span class="bg-emerald-500 text-white text-[11px] font-extrabold px-3 py-1 rounded-full">SMTP ${mail.email_status}</span>
      </div>
      <div class="p-5 space-y-3 text-xs">
        <div class="bg-slate-50 border-l-4 border-black p-3 space-y-1">
          <div><strong>KhĂ¡ch hĂ ng:</strong> ${mail.customer_name} (${mail.customer_phone})</div>
          <div><strong>Äá»‹a chá»‰ giao GHN:</strong> ${mail.customer_address}</div>
          <div><strong>MĂ£ tra cá»©u váº­n Ä‘Æ¡n GHN:</strong> <span class="text-orange-600 font-bold">${mail.ghn_order_code}</span></div>
        </div>
        <div class="divide-y">
          ${mail.items.map((i) => `<div class="py-2 flex justify-between"><span><strong>${i.product_name}</strong> (Size ${i.size_eu} EU) &times; ${i.quantity}</span><strong>${formatVND(i.unit_price * i.quantity)}</strong></div>`).join('')}
        </div>
        <div class="border-t pt-2.5 text-right space-y-1">
          <div>Táº¡m tĂ­nh: <strong>${formatVND(mail.subtotal)}</strong></div>
          <div>Giáº£m giĂ¡: <strong>- ${formatVND(mail.discount_amount)}</strong></div>
          <div>PhĂ­ váº­n chuyá»ƒn GHN: <strong>${formatVND(mail.shipping_fee)}</strong></div>
          <div class="text-sm font-black text-orange-600">Tá»”NG THANH TOĂN: ${formatVND(mail.total_amount)}</div>
        </div>
      </div>
    </div>`
    )
    .join('');
}

// ================= TRA Cá»¨U Váº¬N ÄÆ N GHN =================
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
          <div class="text-xs text-slate-500">MĂ£ Ä‘Æ¡n hĂ ng: <strong>${data.order_code}</strong></div>
          <div class="text-xl font-black text-orange-600 mt-0.5">MĂ£ váº­n Ä‘Æ¡n GHN: ${data.ghn_order_code}</div>
        </div>
        <div class="text-right">
          <span class="bg-black text-white text-xs font-extrabold px-3.5 py-1.5 rounded-full">${data.shipping_status}</span>
          <div class="text-xs text-slate-500 mt-1.5">Tá»•ng thu há»™ COD: <strong>${formatVND(data.total_amount)}</strong></div>
        </div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
        <div class="p-3 rounded-2xl bg-emerald-600 text-white font-bold">1. ÄĂ£ Ä‘áº·t hĂ ng</div>
        <div class="p-3 rounded-2xl ${currentStepIdx >= 0 ? 'bg-emerald-600 text-white font-bold' : 'bg-slate-100'}">2. ÄĂ£ táº¡o váº­n Ä‘Æ¡n GHN</div>
        <div class="p-3 rounded-2xl ${currentStepIdx >= 1 ? 'bg-emerald-600 text-white font-bold' : 'bg-slate-100'}">3. Äang giao hĂ ng</div>
        <div class="p-3 rounded-2xl ${currentStepIdx >= 2 ? 'bg-emerald-600 text-white font-bold' : 'bg-slate-100'}">4. HoĂ n thĂ nh</div>
      </div>

      <div class="bg-slate-50 p-4 rounded-2xl text-xs text-slate-700 space-y-1.5">
        <div><strong>NgÆ°á»i nháº­n:</strong> ${data.customer_name} (${data.customer_phone})</div>
        <div><strong>Äá»‹a chá»‰ nháº­n:</strong> ${data.customer_address}</div>
      </div>
    </div>`;
}

// ================= XĂC THá»°C & PHĂ‚N QUYá»€N =================
function setAuthModalMode(mode = 'login') {
  const title = document.getElementById('auth-modal-title');
  const loginPanel = document.getElementById('login-panel');
  const registerPanel = document.getElementById('register-panel');

  if (mode === 'register') {
    if (title) title.textContent = 'ÄÄƒng kĂ½ tĂ i khoáº£n';
    if (loginPanel) loginPanel.classList.add('hidden');
    if (registerPanel) registerPanel.classList.remove('hidden');
  } else {
    if (title) title.textContent = 'ÄÄƒng nháº­p tĂ i khoáº£n';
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
    if (authLabel) authLabel.textContent = 'ÄÄƒng nháº­p';
    if (registerBtn) registerBtn.style.display = '';
    closeAccountMenu();
  } else if (currentUser.role === 'admin') {
    if (authLabel) authLabel.textContent = 'Admin';
    if (accountMenuName) accountMenuName.textContent = 'Admin';
    if (registerBtn) registerBtn.style.display = 'none';
  } else {
    const displayName = currentUser.fullname || 'TĂ i khoáº£n';
    if (authLabel) authLabel.textContent = displayName.split(' ').slice(-2).join(' ') || 'TĂ i khoáº£n';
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

  if (isAdminUser(data.user) || !currentUser || currentUser.id !== data.user.id) {
    switchAccountData(data.user);
  }

  updateUserUI();
  closeAuthModal();
  if (isAdminUser(data.user)) {
    switchTab('admin');
  } else {
    switchTab('store');
  }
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

  localStorage.setItem('adidas_user', JSON.stringify(currentUser));
  updateUserUI();
  applyRoleNavigationVisibility();
  renderCart();
  renderEmailInbox();
}

// ================= QUáº¢N TRá» ADMIN (GIAO DIá»†N Báº¢NG Sáº¢N PHáº¨M & UPLOAD áº¢NH) =================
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
  document.getElementById('kpi-stock').textContent = `${totalStock} Ä‘Ă´i`;

  // Biá»ƒu Ä‘á»“ tá»“n kho theo danh má»¥c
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
      <div class="flex justify-between font-bold mb-1"><span>${cat}</span><span>${val} Ä‘Ă´i</span></div>
      <div class="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
        <div class="bg-black h-full rounded-full" style="width: ${Math.round((val / maxCat) * 100)}%"></div>
      </div>
    </div>`
    )
    .join('');

  // Biá»ƒu Ä‘á»“ tráº¡ng thĂ¡i GHN
  const totalOrd = Math.max(1, orders.length);
  document.getElementById('chart-ghn-status').innerHTML = ['Ready to pick', 'Delivering', 'Delivered']
    .map((st) => {
      const cnt = orders.filter((o) => o.shipping_status === st).length;
      const pct = Math.round((cnt / totalOrd) * 100);
      return `
      <div>
        <div class="flex justify-between font-bold mb-1"><span>${st}</span><span>${cnt} Ä‘Æ¡n (${pct}%)</span></div>
        <div class="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
          <div class="bg-orange-600 h-full rounded-full" style="width: ${pct}%"></div>
        </div>
      </div>`;
    })
    .join('');

  // Render Báº£ng Sáº£n pháº©m & Kho Size giá»‘ng há»‡t áº£nh máº«u
  document.getElementById('admin-products-tbody').innerHTML = products
    .map((p) => {
      const variants = p.variants || [];
      const totalProdStock = variants.reduce((sum, v) => sum + Number(v.stock_quantity || 0), 0);
      const uniqueColors = [...new Set(variants.map((v) => v.color))].join(', ') || 'Tráº¯ng, Äen';
      const activePrice = Number(p.sale_price || p.original_price);
      const skuCode = `PRD-${String(p.id).padStart(2, '0')}`;

      return `
      <tr class="hover:bg-slate-50/80 transition">
        <td class="py-4 px-5">
          <div class="flex items-center gap-3.5">
            <img src="${p.image_url}" alt="${p.name}" class="w-14 h-14 rounded-2xl object-cover border border-slate-200 bg-slate-100 shrink-0" />
            <div>
              <div class="font-extrabold text-slate-900 text-sm">${p.name}</div>
              <div class="text-xs text-slate-400 mt-0.5">ID: ${skuCode} â€¢ ${variants.length} biáº¿n thá»ƒ size</div>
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
            ${totalProdStock} Ä‘Ă´i
          </span>
        </td>
        <td class="py-4 px-5 text-right whitespace-nowrap">
          <button onclick="openProductFormModal(${p.id})" class="bg-black hover:bg-zinc-800 text-white px-4 py-2 rounded-full text-xs font-bold mr-1.5 transition">
            Sá»­a / Kho Size
          </button>
          <button onclick="deleteProduct(${p.id})" class="bg-red-50 hover:bg-red-100 text-red-600 px-3.5 py-2 rounded-full text-xs font-bold transition">
            XĂ³a
          </button>
        </td>
      </tr>`;
    })
    .join('');

  // Render Báº£ng ÄÆ¡n hĂ ng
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
        <button onclick="resendEmail(${o.id})" class="bg-slate-900 hover:bg-slate-700 text-white px-3 py-1.5 rounded-full text-xs font-bold">Gá»­i láº¡i Mail</button>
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
      <button onclick="deleteSlide(${s.id})" class="bg-red-50 text-red-600 px-3 py-1.5 rounded-full text-xs font-bold">XĂ³a</button>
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

// ================= MODAL THĂM / Sá»¬A Sáº¢N PHáº¨M & KHO SIZE (UPLOAD FILE áº¢NH) =================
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
    titleEl.textContent = `Chá»‰nh sá»­a Sáº£n pháº©m & Kho Size â€” ${p.name}`;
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
    titleEl.textContent = 'ThĂªm sáº£n pháº©m Adidas má»›i';
    idInput.value = '';
    document.getElementById('prod-form-name').value = '';
    document.getElementById('prod-form-cat').value = 'Originals';
    document.getElementById('prod-form-weight').value = 1200;
    document.getElementById('prod-form-price').value = '';
    document.getElementById('prod-form-sale').value = '';
    document.getElementById('prod-form_desc').value = '';
    previewImg.src = 'https://images.unsplash.com/photo-1587563871167-1ee9c731aefb?auto=format&fit=crop&w=400&q=80';

    [39, 40, 41, 42].forEach((sz) => addVariantRow({ size_eu: sz, color: 'Tráº¯ng, Äen', stock_quantity: 10 }));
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

function addVariantRow(v = { size_eu: 40, color: 'Tráº¯ng, Äen', stock_quantity: 10 }) {
  const container = document.getElementById('variant-rows-container');
  const row = document.createElement('div');
  row.className = 'variant-item-row grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-xl border border-slate-200';
  row.dataset.variantId = v.id || '';
  row.innerHTML = `
    <div class="col-span-3">
      <input type="number" min="36" max="45" value="${v.size_eu}" placeholder="Size EU" class="var-size w-full border rounded-lg px-2 py-1 text-xs font-bold bg-white" required />
    </div>
    <div class="col-span-5">
      <input type="text" value="${v.color}" placeholder="MĂ u sáº¯c" class="var-color w-full border rounded-lg px-2 py-1 text-xs bg-white" required />
    </div>
    <div class="col-span-3">
      <input type="number" min="0" value="${v.stock_quantity}" placeholder="Tá»“n kho" class="var-stock w-full border rounded-lg px-2 py-1 text-xs font-bold bg-white" required />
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

  if (!name) return alert('Vui lĂ²ng nháº­p tĂªn sáº£n pháº©m.');
  if (!price || Number(price) <= 0) return alert('Vui lĂ²ng nháº­p giĂ¡ niĂªm yáº¿t há»£p lá»‡.');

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

  if (!variants.length) return alert('Vui lĂ²ng thĂªm Ă­t nháº¥t má»™t size vĂ  tá»“n kho.');
  formData.append('variants', JSON.stringify(variants));

  const url = editId ? `/api/admin/products/${editId}` : '/api/admin/products';
  const method = editId ? 'PUT' : 'POST';

  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = 'ÄANG LÆ¯U...';
  }

  try {
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${authToken}` },
      body: formData
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      return alert(`${data.message || 'Lá»—i lÆ°u sáº£n pháº©m'}${data.error ? ':\n' + data.error : ''}`);
    }

    closeProductFormModal();
    await loadProducts();
    await loadAdminData();
  } catch (error) {
    alert('KhĂ´ng thá»ƒ káº¿t ná»‘i mĂ¡y chá»§: ' + error.message);
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = 'LÆ¯U Sáº¢N PHáº¨M';
    }
  }
}

async function deleteProduct(id) {
  if (!confirm('XĂ¡c nháº­n xĂ³a sáº£n pháº©m nĂ y khá»i há»‡ thá»‘ng?')) return;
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
      <strong class="text-base tracking-widest">GIAO HĂ€NG NHANH</strong>
      <span class="bg-black text-white px-2 py-0.5 font-bold">ADIDAS VMU</span>
    </div>
    <div class="text-center py-2 bg-slate-100 font-mono font-black text-base tracking-widest border border-dashed border-black">
      ${o.ghn_order_code}
    </div>
    <div class="space-y-1">
      <div><strong>NgÆ°á»i gá»­i:</strong> Kho Adidas Vietnam - Quáº­n NgĂ´ Quyá»n, Háº£i PhĂ²ng</div>
      <div><strong>NgÆ°á»i nháº­n:</strong> ${o.customer_name} - ${o.customer_phone}</div>
      <div><strong>Äá»‹a chá»‰ giao:</strong> ${o.customer_address}</div>
    </div>
    <div class="border-t-2 border-black pt-2 flex justify-between items-center">
      <span>Tiá»n thu há»™ (COD):</span>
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

// ================= HIá»‚N THá» THEO VAI TRĂ’ =================
applyRoleNavigationVisibility();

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
    cartDrawer.style.display = 'none';
    cartDrawer.classList.add('hidden');
  }

  const adminNav = document.getElementById('nav-admin');
  if (adminNav) adminNav.style.display = isAdmin ? '' : 'none';

  if (isAdmin) switchTab('admin');
}

function syncHeaderSearch(value) {
  const catalogSearch = document.getElementById('filter-search');
  if (catalogSearch) catalogSearch.value = value;
  loadProducts();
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
