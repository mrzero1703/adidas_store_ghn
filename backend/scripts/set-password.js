// Đổi mật khẩu một tài khoản: node backend/scripts/set-password.js admin@adidas.vn
const readline = require('node:readline');
const bcrypt = require('bcryptjs');
require('../config/env');
const pool = require('../config/db');

const email = process.argv[2];
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

rl.question(`Mật khẩu mới cho ${email} (từ 8 ký tự): `, async (password) => {
  rl.close();
  if (!email || password.length < 8) {
    console.log('Thiếu email hoặc mật khẩu quá ngắn.');
  } else {
    const [r] = await pool.query('UPDATE users SET password_hash = ? WHERE email = ?', [await bcrypt.hash(password, 10), email]);
    console.log(r.affectedRows ? 'Đã đổi mật khẩu.' : 'Không tìm thấy email.');
  }
  await pool.end();
});
