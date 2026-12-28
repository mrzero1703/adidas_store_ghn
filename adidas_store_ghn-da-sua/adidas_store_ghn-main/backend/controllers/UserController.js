const { createHmac } = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const mail = require('../services/MailService');
const passwordReset = require('../services/PasswordResetService');

const { JWT_SECRET } = require('../config/auth');
const { isEmail, isPhone, normalizePhone } = require('../services/validate');

// Địa chỉ admin mặc định không phải hộp thư thật nên không nhận mã qua email
const noEmailRecovery = ['admin@adidas.vn'];

// Đổi mật khẩu làm mọi phiên đăng nhập cũ hết hiệu lực
function passwordVersion(passwordHash) {
  return createHmac('sha256', JWT_SECRET).update(`password-version:${passwordHash}`).digest('hex');
}

function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, fullname: user.fullname, passwordVersion: passwordVersion(user.password_hash) },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
}

// Trả về tài khoản đang đăng nhập, hoặc null nếu token sai, hết hạn hay mật khẩu đã đổi
async function loadSession(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  let decoded;
  try {
    decoded = jwt.verify(header.slice(7), JWT_SECRET);
  } catch {
    return null;
  }
  if (!Number.isInteger(decoded.id)) return null;
  const [[account]] = await pool.execute('SELECT id, email, role, password_hash FROM users WHERE id = ?', [decoded.id]);
  if (!account || decoded.passwordVersion !== passwordVersion(account.password_hash)) return null;
  return { id: account.id, email: account.email, role: account.role };
}

const passwordProblem = (value) =>
  typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value) > 72
    ? 'Mật khẩu phải có ít nhất 8 ký tự và tối đa 72 byte.'
    : null;

function recoveryEmail(value) {
  const email = typeof value === 'string' ? value.trim() : '';
  return isEmail(email) ? email : null;
}

class UserController {
  // Chỉ tạo tài khoản quản trị khi bảng users trống và .env có SEED_ADMIN_PASSWORD
  async seedDefaultUsers() {
    try {
      const [rows] = await pool.query('SELECT COUNT(*) AS total FROM users');
      if (rows[0].total === 0) {
        const password = process.env.SEED_ADMIN_PASSWORD;
        if (passwordProblem(password)) {
          console.warn('Chưa tạo admin: đặt SEED_ADMIN_PASSWORD (từ 8 ký tự) trong .env rồi khởi động lại.');
          return;
        }
        await pool.query(
          "INSERT INTO users (fullname, email, password_hash, phone, role) VALUES (?, ?, ?, '', 'admin')",
          ['Quản trị viên Adidas', 'admin@adidas.vn', await bcrypt.hash(password, 10)]
        );
        console.log('Đã tạo tài khoản admin@adidas.vn');
        return;
      }
      const [admins] = await pool.query("SELECT email, password_hash FROM users WHERE role = 'admin'");
      for (const admin of admins) {
        if (await bcrypt.compare('123456', admin.password_hash)) {
          console.warn(`CẢNH BÁO: ${admin.email} vẫn dùng mật khẩu mặc định. Đổi ngay: node backend/scripts/set-password.js ${admin.email}`);
        }
      }
    } catch (err) {
      console.error('Lỗi seed users:', err.message);
    }
  }

  // Đăng ký tài khoản mới (FR-11, NFR-05)
  async register(req, res) {
    try {
      const { email, password, phone } = req.body || {};
      const fullname = String(req.body?.fullname || '').trim();
      if (!fullname || !email || !password) {
        return res.status(400).json({ message: 'Vui lòng nhập đầy đủ họ tên, email và mật khẩu.' });
      }
      if (!isEmail(email)) return res.status(400).json({ message: 'Email không đúng định dạng.' });
      if (passwordProblem(password)) return res.status(400).json({ message: passwordProblem(password) });
      if (phone && !isPhone(phone)) {
        return res.status(400).json({ message: 'Số điện thoại không đúng (10 chữ số, bắt đầu bằng 0).' });
      }
      const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
      if (existing.length > 0) {
        return res.status(400).json({ message: 'Email này đã được đăng ký.' });
      }
      const passwordHash = await bcrypt.hash(password, 10);
      const [result] = await pool.query(
        'INSERT INTO users (fullname, email, password_hash, phone, role) VALUES (?, ?, ?, ?, ?)',
        [fullname, email, passwordHash, phone ? normalizePhone(phone) : '', 'customer']
      );
      res.status(201).json({
        message: 'Đăng ký thành công!',
        user: { id: result.insertId, fullname, email, phone, role: 'customer' }
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Lỗi máy chủ khi đăng ký' });
    }
  }

  // Đăng nhập & cấp JWT Token (FR-11)
  async login(req, res) {
    try {
      const { email, password } = req.body || {};
      const wrong = () => res.status(401).json({ message: 'Email hoặc mật khẩu không chính xác.' });
      if (typeof email !== 'string' || typeof password !== 'string') return wrong();
      const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
      if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash))) return wrong();
      const user = rows[0];
      res.json({
        message: 'Đăng nhập thành công!',
        token: signToken(user),
        user: { id: user.id, fullname: user.fullname, email: user.email, phone: user.phone, role: user.role }
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Lỗi đăng nhập' });
    }
  }

  forgotPassword(req, res) {
    const email = recoveryEmail(req.body?.email);
    if (!email) return res.status(400).json({ message: 'Vui lòng nhập email hợp lệ.' });

    if (!mail.isConfigured()) {
      return res.status(503).json({ message: 'Dịch vụ gửi mã đang tạm thời chưa sẵn sàng.' });
    }

    res.status(202).json({ message: 'Nếu email có tài khoản, bạn sẽ nhận được mã đặt lại mật khẩu. Kiểm tra cả thư rác hoặc thử gửi lại sau 60 giây.' });
    void passwordReset.issueCode(email, JWT_SECRET, noEmailRecovery).catch((error) => {
      console.error('Lỗi gửi mã đặt lại mật khẩu:', error.code || error.name);
    });
  }

  async resetPassword(req, res) {
    const { email: rawEmail, code, password } = req.body || {};
    const email = recoveryEmail(rawEmail);
    if (!email || typeof code !== 'string' || !/^\d{8}$/.test(code)) {
      return res.status(400).json({ message: 'Vui lòng nhập email hợp lệ và mã gồm 8 chữ số.' });
    }
    if (passwordProblem(password)) return res.status(400).json({ message: passwordProblem(password) });

    const recipient = await passwordReset.resetPassword(email, code, password, JWT_SECRET, noEmailRecovery);
    if (!recipient) {
      return res.status(400).json({ message: 'Mã không hợp lệ, đã hết hạn hoặc đã dùng. Bạn có thể yêu cầu mã mới.' });
    }

    res.json({ message: 'Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.' });
    if (mail.isConfigured()) {
      void mail.sendPasswordChangedNotice(recipient).catch((error) => {
        console.error('Lỗi gửi thông báo đổi mật khẩu:', error.code || error.name);
      });
    }
  }

  // Chỉ xem và sửa được hồ sơ của chính mình
  async getProfile(req, res) {
    const [rows] = await pool.query('SELECT id, fullname, email, phone, role FROM users WHERE id = ?', [req.user.id]);
    res.json(rows[0]);
  }

  async updateProfile(req, res) {
    try {
      const fullname = String(req.body?.fullname || '').trim();
      const phone = req.body?.phone;
      if (!fullname || !isPhone(phone)) {
        return res.status(400).json({ message: 'Cần họ tên và số điện thoại 10 chữ số.' });
      }
      await pool.query('UPDATE users SET fullname = ?, phone = ? WHERE id = ?', [fullname, normalizePhone(phone), req.user.id]);
      res.json({ message: 'Cập nhật hồ sơ thành công!', user: { fullname, phone: normalizePhone(phone) } });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Lỗi cập nhật hồ sơ' });
    }
  }

  // Đổi mật khẩu: phải nhập đúng mật khẩu hiện tại, trả token mới cho phiên đang dùng
  async changePassword(req, res) {
    try {
      const { current_password, new_password } = req.body || {};
      if (passwordProblem(new_password)) return res.status(400).json({ message: passwordProblem(new_password) });
      const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
      if (!(await bcrypt.compare(String(current_password || ''), rows[0].password_hash))) {
        return res.status(400).json({ message: 'Mật khẩu hiện tại không đúng.' });
      }
      const password_hash = await bcrypt.hash(new_password, 10);
      await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash, req.user.id]);
      res.json({ message: 'Đã đổi mật khẩu.', token: signToken({ ...rows[0], password_hash }) });
    } catch (error) {
      console.error(error);
      res.status(500).json({ message: 'Lỗi đổi mật khẩu' });
    }
  }

  // Admin: Lấy danh sách tài khoản
  async getAllUsers(req, res) {
    try {
      const [rows] = await pool.query('SELECT id, fullname, email, phone, role, created_at FROM users ORDER BY id DESC');
      res.json(rows);
    } catch (error) {
      res.status(500).json({ message: 'Lỗi tải danh sách người dùng', error: error.message });
    }
  }

  // Khách vãng lai đi tiếp; có token nhưng hết hiệu lực thì báo để đăng nhập lại
  async optionalAuth(req, res, next) {
    if (!(req.headers.authorization || '').startsWith('Bearer ')) return next();
    req.user = await loadSession(req);
    if (!req.user) return res.status(401).json({ message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' });
    next();
  }

  async requireAuth(req, res, next) {
    req.user = await loadSession(req);
    if (!req.user) return res.status(401).json({ message: 'Phiên đăng nhập đã hết hạn hoặc bạn chưa đăng nhập.' });
    next();
  }

  // Chặn HTTP 403 nếu không phải quản trị viên (FR-11, BR-06)
  async verifyAdmin(req, res, next) {
    const user = await loadSession(req);
    if (user?.role !== 'admin') {
      return res.status(403).json({ message: 'HTTP 403 Forbidden: Cần đăng nhập tài khoản Quản trị viên.' });
    }
    req.user = user;
    next();
  }
}

module.exports = new UserController();
