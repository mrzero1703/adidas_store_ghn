// Kiểm tra dữ liệu đầu vào dùng chung
const isEmail = (v) => typeof v === 'string' && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
// Số điện thoại Việt Nam: 0xxxxxxxxx hoặc +84xxxxxxxxx
const normalizePhone = (v) => String(v ?? '').replace(/[\s.-]/g, '').replace(/^\+84/, '0');
const isPhone = (v) => /^0\d{9}$/.test(normalizePhone(v));
const isPositive = (v) => Number.isFinite(Number(v)) && Number(v) > 0;
const isStock = (v) => v !== '' && v !== null && Number.isInteger(Number(v)) && Number(v) >= 0;
// Ô CSV do người dùng nhập: chặn công thức Excel và thoát dấu nháy kép
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

module.exports = { isEmail, isPhone, normalizePhone, isPositive, isStock, csvCell };
