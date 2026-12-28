function fillCheckoutFromAccount() {
  if (!currentUser) return;
  if (!$('chk-name').value) $('chk-name').value = currentUser.fullname || '';
  if (!$('chk-email').value) $('chk-email').value = currentUser.email || '';
  if (!$('chk-phone').value) $('chk-phone').value = currentUser.phone || '';
}

function toggleCart(open) {
  const drawer = $('cart-drawer');
  if (isAdminUser() || !open) return drawer.classList.add('hidden');
  drawer.classList.remove('hidden');
  fillCheckoutFromAccount();
  syncCart();
}

// Cập nhật giá, tồn kho của giỏ theo dữ liệu mới nhất
async function syncCart() {
  if (isAdminUser()) return;
  await loadAllProducts();
  if (allProducts.length) {
    const removed = [];
    cart = cart.filter((item) => {
      const p = allProducts.find((x) => x.id === item.product_id);
      const v = p?.variants.find((x) => x.id === item.variant_id);
      if (!v || v.stock_quantity <= 0) {
        removed.push(`${item.product_name} (size ${item.size_eu})`);
        return false;
      }
      Object.assign(item, {
        product_name: p.name, image_url: p.image_url, size_eu: v.size_eu, color: v.color,
        unit_price: Number(p.sale_price || p.original_price), max_stock: v.stock_quantity,
        quantity: Math.min(item.quantity, v.stock_quantity)
      });
      return true;
    });
    if (removed.length) alert(`Đã bỏ khỏi giỏ vì hết hàng hoặc ngừng bán:\n${removed.join('\n')}`);
    saveCart();
  }
  await refreshCart();
}

// Thêm size đang chọn vào giỏ; trả về false nếu không thêm được
function putInCart(productId) {
  if (isAdminUser()) return false;
  const product = products.find((p) => p.id === productId);
  const variantId = selectedVariants[productId];
  const variant = product?.variants.find((v) => v.id === variantId);
  if (!product || !variant || variant.stock_quantity <= 0) {
    alert('Vui lòng chọn size còn hàng.');
    return false;
  }

  const existing = cart.find((c) => c.variant_id === variant.id);
  if (existing) {
    if (existing.quantity + 1 > variant.stock_quantity) {
      alert(`Kho chỉ còn ${variant.stock_quantity} đôi cho size ${variant.size_eu} EU!`);
      return false;
    }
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
      max_stock: variant.stock_quantity,
      quantity: 1
    });
  }
  saveCart();
  return true;
}

function addToCart(productId) {
  if (!putInCart(productId)) return;
  flyToCart(products.find((p) => p.id === productId).image_url);
  refreshCart();
}

function flyToCart(imageUrl) {
  const source = document.querySelector(`img[src="${CSS.escape(imageUrl)}"]`);
  const cartButton = document.getElementById('cart-toggle-button');
  if (!source || !cartButton) return;
  const start = source.getBoundingClientRect();
  const end = cartButton.getBoundingClientRect();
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
// Mua ngay: bỏ vào giỏ (nếu chưa có) rồi mở thanh toán
function buyNow(productId) {
  const variantId = selectedVariants[productId];
  if (!cart.some((c) => c.variant_id === variantId) && !putInCart(productId)) return;
  toggleCart(true);
}

function updateCartQty(variantId, delta) {
  const item = cart.find((c) => c.variant_id === variantId);
  if (!item) return;
  const nextQty = item.quantity + delta;
  if (nextQty < 1) return;
  if (nextQty > item.max_stock) return alert(`Không thể vượt quá tồn kho (${item.max_stock} đôi).`);
  item.quantity = nextQty;
  saveCart();
  refreshCart();
}

function removeCartItem(variantId) {
  cart = cart.filter((item) => item.variant_id !== variantId);
  saveCart();
  refreshCart();
}

function saveCart() {
  if (!isAdminUser()) localStorage.setItem(cartStorageKey(), JSON.stringify(cart));
}

async function applyCoupon() {
  const code = $('coupon-input').value.trim().toUpperCase();
  if (!code) return;
  if (!/^[A-Z0-9_-]{1,30}$/.test(code)) return alert('Mã giảm giá không hợp lệ.');
  if (!cart.length) return alert('Giỏ hàng đang trống!');
  if (appliedCoupons.includes(code)) return alert('Mã này đã được áp dụng.');
  appliedCoupons.push(code);
  $('coupon-input').value = '';
  await refreshCart();
}

function removeCoupon(code) {
  appliedCoupons = appliedCoupons.filter((c) => c !== code);
  refreshCart();
}

function renderCartItems() {
  $('cart-count').textContent = cart.reduce((sum, i) => sum + i.quantity, 0);
  $('cart-items-list').innerHTML = !cart.length
    ? `<div class="text-center py-6 text-sm text-slate-400">Giỏ hàng của bạn đang trống.</div>`
    : cart
        .map(
          (item) => `
      <div class="flex gap-3 bg-white border border-slate-200 p-2.5 rounded-2xl items-center">
        <img src="${escapeHtml(item.image_url)}" class="w-16 h-16 rounded-xl object-cover bg-slate-100" />
        <div class="flex-1 min-w-0">
          <div class="font-bold text-xs truncate">${escapeHtml(item.product_name)}</div>
          <div class="text-[11px] text-slate-500">Size ${item.size_eu} EU • ${escapeHtml(item.color)}</div>
          <div class="font-extrabold text-xs text-orange-600 mt-0.5">${formatVND(item.unit_price)}</div>
        </div>
        <div class="flex items-center gap-1.5">
          <button onclick="updateCartQty(${item.variant_id}, -1)" ${item.quantity <= 1 ? 'disabled' : ''}
            class="w-6 h-6 border rounded-lg font-bold text-xs ${item.quantity <= 1 ? 'bg-slate-100 text-slate-300 cursor-not-allowed' : 'hover:bg-slate-100'}">-</button>
          <span class="text-xs font-extrabold w-5 text-center">${item.quantity}</span>
          <button onclick="updateCartQty(${item.variant_id}, 1)" class="w-6 h-6 border rounded-lg font-bold text-xs hover:bg-slate-100">+</button>
          <button onclick="removeCartItem(${item.variant_id})" title="Xóa sản phẩm" aria-label="Xóa ${escapeHtml(item.product_name)}"
            class="ml-1 w-7 h-7 rounded-full bg-red-50 text-red-600 hover:bg-red-100 font-black text-sm transition">&times;</button>
        </div>
      </div>`
        )
        .join('');
}

function renderTotals() {
  const subtotal = quote ? quote.subtotal : cart.reduce((sum, i) => sum + i.unit_price * i.quantity, 0);
  const shipping = quote ? quote.shipping_fee : null;
  $('sum-subtotal').textContent = formatVND(subtotal);
  $('sum-discount').textContent = `- ${formatVND(quote?.discount_amount)}`;
  $('sum-shipping').textContent = shipping === null ? '—' : formatVND(shipping);
  $('sum-total').textContent = formatVND(quote ? quote.total_amount : subtotal);
  $('ghn-fee-display').textContent = shipping === null ? 'Chọn đủ địa chỉ để tính phí' : formatVND(shipping);
  $('applied-coupons').innerHTML = appliedCoupons
    .map(
      (code) => `<span class="bg-emerald-100 text-emerald-800 text-[11px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1.5">
        ${escapeHtml(code)} <button onclick="removeCoupon('${escapeHtml(code)}')" class="font-black text-red-600">&times;</button>
      </span>`
    )
    .join('');
}

function addressPayload() {
  if (manualAddress) return { manual_province: $('manual-province').value.trim() };
  if (!$('ghn-district').value || !$('ghn-ward').value) return {};
  return {
    to_province_id: Number($('ghn-province').value),
    to_district_id: Number($('ghn-district').value),
    to_ward_code: $('ghn-ward').value
  };
}

const orderPayload = () => ({
  items: cart.map((c) => ({ variant_id: c.variant_id, quantity: c.quantity })),
  coupon_codes: [...appliedCoupons],
  customer_phone: $('chk-phone').value.trim(),
  customer_email: $('chk-email').value.trim(),
  ...addressPayload()
});

// Vẽ lại giỏ và xin máy chủ tính tiền (phí ship, giảm giá, tổng)
async function refreshCart() {
  renderCartItems();
  const seq = ++quoteSeq;
  quote = null;
  if (!cart.length) {
    appliedCoupons = [];
    $('cart-message').textContent = '';
    renderTotals();
    return;
  }
  renderTotals();
  const r = await api('/api/orders/quote', { method: 'POST', json: orderPayload() });
  if (seq !== quoteSeq) return;
  if (r.ok) {
    quote = r.data;
    $('cart-message').textContent = '';
  } else if (r.data.coupon && appliedCoupons.includes(r.data.coupon)) {
    appliedCoupons = appliedCoupons.filter((c) => c !== r.data.coupon);
    alert(r.data.message);
    return refreshCart();
  } else {
    $('cart-message').textContent = r.data.message || 'Không tính được tổng tiền.';
  }
  renderTotals();
}

