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
  if (!product || !variant || variant.stock_quantity <= 0) return alert('Vui lòng chọn size còn hàng.');

  const existing = cart.find((c) => c.variant_id === variant.id);
  if (existing) {
    if (existing.quantity + 1 > variant.stock_quantity) return alert(`Kho chỉ còn ${variant.stock_quantity} đôi cho size ${variant.size_eu} EU!`);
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
  }
  flyToCart(product.image_url);
  saveCart();
  renderCart();
  recalculateGHNFee();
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
function buyNow(productId) {
  if (isAdminUser(currentUser)) return;

  const product = products.find((p) => p.id === productId);
  const variantId = selectedVariants[productId];
  const variant = product?.variants.find((v) => v.id === variantId);
  if (!product || !variant || variant.stock_quantity <= 0) {
    return alert('Vui lòng chọn size còn hàng.');
  }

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
  if (!found) return alert('Mã giảm giá không tồn tại.');
  if (appliedCoupons.some((c) => c.code === code)) return alert('Mã này đã được áp dụng.');

  if (appliedCoupons.filter((c) => c.type === found.type).length >= 1) {
    const typeLabel = found.type === 'ORDER' ? 'mã giảm giá đơn hàng' : 'mã giảm phí vận chuyển';
    return alert(`Mỗi đơn hàng chỉ được áp dụng tối đa 1 ${typeLabel} (${found.type}).`);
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
    list.innerHTML = `<div class="text-center py-6 text-sm text-slate-400">Giỏ hàng của bạn đang trống.</div>`;
  } else {
    list.innerHTML = cart
      .map(
        (item) => `
      <div class="flex gap-3 bg-white border border-slate-200 p-2.5 rounded-2xl items-center">
        <img src="${item.image_url}" class="w-16 h-16 rounded-xl object-cover bg-slate-100" />
        <div class="flex-1 min-w-0">
          <div class="font-bold text-xs truncate">${item.product_name}</div>
          <div class="text-[11px] text-slate-500">Size ${item.size_eu} EU • ${item.color}</div>
          <div class="font-extrabold text-xs text-orange-600 mt-0.5">${formatVND(item.unit_price)}</div>
        </div>
        <div class="flex items-center gap-1.5">
          <button onclick="updateCartQty(${item.variant_id}, -1)" ${item.quantity <= 1 ? 'disabled' : ''}
            class="w-6 h-6 border rounded-lg font-bold text-xs ${item.quantity <= 1 ? 'bg-slate-100 text-slate-300 cursor-not-allowed' : 'hover:bg-slate-100'}">-</button>
          <span class="text-xs font-extrabold w-5 text-center">${item.quantity}</span>
          <button onclick="updateCartQty(${item.variant_id}, 1)" class="w-6 h-6 border rounded-lg font-bold text-xs hover:bg-slate-100">+</button>
          <button onclick="removeCartItem(${item.variant_id})"
            title="Xóa sản phẩm"
            class="ml-1 w-7 h-7 rounded-full bg-red-50 text-red-600 hover:bg-red-100 font-black text-sm transition"
            aria-label="Xóa ${item.product_name}">&times;</button>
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
