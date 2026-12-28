// Nâng cấp cơ sở dữ liệu khi khởi động: chỉ thêm cột/bảng còn thiếu, không xóa dữ liệu
const pool = require('../config/db');

async function addColumn(table, column, definition) {
  const [rows] = await pool.query(`SHOW COLUMNS FROM ${table} LIKE ?`, [column]);
  if (rows.length === 0) await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

// Khóa ngoại phải cùng kiểu với cột được tham chiếu (database cũ dùng INT, bản mới dùng INT UNSIGNED)
async function idType(table) {
  const [[column]] = await pool.query(`SHOW COLUMNS FROM ${table} LIKE 'id'`);
  return /unsigned/i.test(column.Type) ? 'INT UNSIGNED' : 'INT';
}

module.exports = async function migrate() {
  await addColumn('coupons', 'usage_limit', 'INT NULL');
  await addColumn('coupons', 'per_customer_limit', 'INT NULL DEFAULT 1');
  await addColumn('coupons', 'min_order_value', 'DECIMAL(12,0) NOT NULL DEFAULT 0');
  await addColumn('coupons', 'expires_at', 'DATETIME NULL');
  await addColumn('product_variants', 'is_active', 'TINYINT(1) NOT NULL DEFAULT 1');
  await pool.query(`CREATE TABLE IF NOT EXISTS order_coupons (
    order_id ${await idType('orders')} NOT NULL,
    coupon_id ${await idType('coupons')} NOT NULL,
    PRIMARY KEY (order_id, coupon_id),
    FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);
  await pool.query(`CREATE TABLE IF NOT EXISTS password_reset_codes (
    user_id ${await idType('users')} NOT NULL PRIMARY KEY,
    code_hash BINARY(32),
    requested_at DATETIME(3) NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    password_reset_at DATETIME(3),
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
};
