const { createHmac } = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const mail = require('../services/MailService');
const passwordReset = require('../services/PasswordResetService');

const JWT_SECRET = process.env.JWT_SECRET || 'vmu_adidas_102278_secret_key';
const demoAdminEmail = 'admin@adidas.vn';
const demoCustomerEmail = 'son102278@vmu.edu.vn';
const demoEmails = [demoAdminEmail, demoCustomerEmail];

function passwordVersion(passwordHash) {
  return createHmac('sha256', JWT_SECRET).update(`password-version:${passwordHash}`).digest('hex');
}

function recoveryEmail(value) {
  const email = typeof value === 'string' ? value.trim() : '';
  return email.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(email) ? email : null;
}

class UserController {
  async seedDefaultUsers() {
    try {
      const [rows] = await pool.query('SELECT COUNT(*) AS total FROM users');
      if (rows[0].total === 0) {
        const adminHash = await bcrypt.hash('123456', 10);
        const userHash = await bcrypt.hash('123456', 10);
        await pool.query(
          'INSERT INTO users (fullname, email, password_hash, phone, role) VALUES (?, ?, ?, ?, ?), (?, ?, ?, ?, ?)',
          [
            'Quản trị viên Adidas',
            demoAdminEmail,
            adminHash,
            '0901234567',
            'admin',
            'Đỗ Hoàng Minh Sơn',
            demoCustomerEmail,
            userHash,
            '0857645286',
            'customer'
          ]
        );
      }
    } catch (err) {
      console.error('Lỗi seed users:', err.message);
    }
  }

  // Đăng ký tài khoản mới (FR-11, NFR-05)
  async register(req, res) {
    try {
      const { fullname, email, password, phone } = req.body;
      if (!fullname || !email || !password) {
        return res.status(400).json({ message: 'Vui lòng nhập đầy đủ họ tên, email và mật khẩu.' });
      }
      const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
      if (existing.length > 0) {
        return res.status(400).json({ message: 'Email này đã được đăng ký.' });
      }
      const passwordHash = await bcrypt.hash(password, 10);
      const [result] = await pool.query(
        'INSERT INTO users (fullname, email, password_hash, phone, role) VALUES (?, ?, ?, ?, ?)',
        [fullname, email, passwordHash, phone || '', 'customer']
      );
      res.status(201).json({
        message: 'Đăng ký thành công!',
        user: { id: result.insertId, fullname, email, phone, role: 'customer' }
      });
    } catch (error) {
      res.status(500).json({ message: 'Lỗi máy chủ khi đăng ký', error: error.message });
    }
  }

  // Đăng nhập & cấp JWT Token (FR-11)
  async login(req, res) {
    try {
      const { email, password } = req.body;
      const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
      if (rows.length === 0) {
        return res.status(401).json({ message: 'Email hoặc mật khẩu không chính xác.' });
      }
      const user = rows[0];
      const isMatch = await bcrypt.compare(password, user.password_hash);
      if (!isMatch) {
        return res.status(401).json({ message: 'Email hoặc mật khẩu không chính xác.' });
      }
      const token = jwt.sign(
        { id: user.id, email: user.email, role: user.role, fullname: user.fullname, passwordVersion: passwordVersion(user.password_hash) },
        JWT_SECRET,
        { expiresIn: '24h' }
      );
      res.json({
        message: 'Đăng nhập thành công!',
        token,
        user: {
          id: user.id,
          fullname: user.fullname,
          email: user.email,
          phone: user.phone,
          role: user.role
        }
      });
    } catch (error) {
      res.status(500).json({ message: 'Lỗi đăng nhập', error: error.message });
    }
  }

  forgotPassword(req, res) {
    const email = recoveryEmail(req.body?.email);
    if (!email) return res.status(400).json({ message: 'Vui lòng nhập email hợp lệ.' });

    const secret = process.env.JWT_SECRET;
    if (!secret || !mail.isConfigured()) {
      return res.status(503).json({ message: 'Dịch vụ gửi mã đang tạm thời chưa sẵn sàng.' });
    }

    res.status(202).json({ message: 'Nếu email có tài khoản, bạn sẽ nhận được mã đặt lại mật khẩu. Kiểm tra cả thư rác hoặc thử gửi lại sau 60 giây.' });
    void passwordReset.issueCode(email, secret, demoEmails).catch((error) => {
      console.error('Lỗi gửi mã đặt lại mật khẩu:', error.code || error.name);
    });
  }

  async resetPassword(req, res) {
    const { email: rawEmail, code, password } = req.body || {};
    const email = recoveryEmail(rawEmail);
    if (!email || typeof code !== 'string' || !/^\d{8}$/.test(code)) {
      return res.status(400).json({ message: 'Vui lòng nhập email hợp lệ và mã gồm 8 chữ số.' });
    }
    if (typeof password !== 'string' || !password || Buffer.byteLength(password) > 72) {
      return res.status(400).json({ message: 'Vui lòng nhập mật khẩu mới. Mật khẩu tối đa 72 byte.' });
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) return res.status(503).json({ message: 'Dịch vụ đặt lại mật khẩu đang tạm thời chưa sẵn sàng.' });

    const recipient = await passwordReset.resetPassword(email, code, password, secret, demoEmails);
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

  // Cập nhật thông tin cá nhân
  async updateProfile(req, res) {
    try {
      const { id, fullname, phone } = req.body;
      await pool.query('UPDATE users SET fullname = ?, phone = ? WHERE id = ?', [fullname, phone, id]);
      res.json({ message: 'Cập nhật hồ sơ thành công!' });
    } catch (error) {
      res.status(500).json({ message: 'Lỗi cập nhật hồ sơ', error: error.message });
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

  // Middleware kiểm tra quyền Admin -> Chặn HTTP 403 Forbidden nếu không có quyền (FR-11, BR-06)
  async verifyAdmin(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(403).json({ message: 'HTTP 403 Forbidden: Bạn cần đăng nhập tài khoản Quản trị viên.' });
    }
    let decoded;
    try {
      decoded = jwt.verify(authHeader.slice(7), JWT_SECRET);
    } catch {
      return res.status(403).json({ message: 'HTTP 403 Forbidden: Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
    }
    if (decoded.role !== 'admin' || !Number.isInteger(decoded.id)) {
      return res.status(403).json({ message: 'HTTP 403 Forbidden: Tài khoản không có quyền Quản trị (Admin).' });
    }

    const [[account]] = await pool.execute(
      `SELECT u.role, u.password_hash, r.password_reset_at
       FROM users u LEFT JOIN password_reset_codes r ON r.user_id = u.id
       WHERE u.id = ?`,
      [decoded.id]
    );
    const isCurrentSession = account && (decoded.passwordVersion
      ? decoded.passwordVersion === passwordVersion(account.password_hash)
      : !account.password_reset_at);
    if (account?.role !== 'admin' || !isCurrentSession) {
      return res.status(403).json({ message: 'HTTP 403 Forbidden: Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
    }
    req.user = decoded;
    next();
  }
}

module.exports = new UserController();
