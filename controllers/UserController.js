const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET || 'vmu_adidas_102278_secret_key';

class UserController {
  // Tự động khởi tạo 2 tài khoản mẫu (Admin & Sinh viên) mã hóa Bcrypt nếu bảng users đang trống (NFR-05)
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
            'admin@adidas.vn',
            adminHash,
            '0901234567',
            'admin',
            'Đỗ Hoàng Minh Sơn',
            'son102278@vmu.edu.vn',
            userHash,
            '0857645286',
            'customer'
          ]
        );
        console.log('Đã tạo tài khoản mẫu: admin@adidas.vn / 123456 và son102278@vmu.edu.vn / 123456');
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
        { id: user.id, email: user.email, role: user.role, fullname: user.fullname },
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
  verifyAdmin(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(403).json({ message: 'HTTP 403 Forbidden: Bạn cần đăng nhập tài khoản Quản trị viên.' });
    }
    try {
      const token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, JWT_SECRET);
      if (decoded.role !== 'admin') {
        return res.status(403).json({ message: 'HTTP 403 Forbidden: Tài khoản không có quyền Quản trị (Admin).' });
      }
      req.user = decoded;
      next();
    } catch (error) {
      return res.status(403).json({ message: 'HTTP 403 Forbidden: Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
    }
  }
}

module.exports = new UserController();