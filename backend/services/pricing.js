// Tính giảm giá hoàn toàn ở server từ mã coupon trong CSDL
function calculateDiscount(coupons, subtotal, shippingFee) {
  const used = new Set();
  let discount = 0;
  for (const c of coupons) {
    if (used.has(c.type)) throw new Error('Mỗi đơn chỉ được dùng 1 mã cho mỗi loại.');
    used.add(c.type);
    const base = c.type === 'SHIPPING' ? shippingFee : subtotal;
    let value = Number(c.discount_value);
    if (c.discount_type === 'PERCENT') value = Math.round((base * value) / 100);
    if (c.max_discount) value = Math.min(value, Number(c.max_discount));
    discount += Math.min(value, base);
  }
  return discount;
}

module.exports = { calculateDiscount };
