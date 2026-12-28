// Chặn dò mật khẩu: tối đa 10 lần sai trong 15 phút cho mỗi cặp IP + email (lưu trong bộ nhớ)
const MAX_FAILS = 10;
const WINDOW_MS = 15 * 60 * 1000;
const fails = new Map();

module.exports = (req, res, next) => {
  const key = `${req.ip}|${String(req.user?.email || req.body?.email || '').trim().toLowerCase()}`;
  const now = Date.now();
  let entry = fails.get(key);
  if (!entry || now - entry.since > WINDOW_MS) entry = { count: 0, since: now };
  if (entry.count >= MAX_FAILS) {
    return res.status(429).json({ message: 'Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.' });
  }
  // Tính trước để các yêu cầu gửi đồng thời không vượt giới hạn
  entry.count += 1;
  fails.set(key, entry);
  res.on('finish', () => {
    if (res.statusCode === 200) fails.delete(key);
  });
  next();
};
