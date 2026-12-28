const crypto = require('crypto');
const pool = require('../config/db');
const { calculateDiscount } = require('../services/pricing');
const ghnService = require('../services/GHNService');
const mailService = require('../services/MailService');
const { isEmail, isPhone, normalizePhone, csvCell } = require('../services/validate');

const SHIPPING_STATUSES = ['Not on GHN', 'Ready to pick', 'Delivering', 'Delivered', 'Cancelled', 'Returned'];
// Trạng thái được phép chuyển tiếp; 'Ready to pick' chỉ đạt được khi đã có vận đơn
const TRANSITIONS = {
  'Not on GHN': ['Cancelled'],
  'Ready to pick': ['Delivering', 'Cancelled'],
  Delivering: ['Delivered', 'Returned'],
  Delivered: ['Returned'],
  Cancelled: [],
  Returned: []
};
const CUSTOMER_CAN_CANCEL = ['Not on GHN', 'Ready to pick'];
const BOX_HEIGHT = 12;
const MAX_HEIGHT = 200;

// Che thông tin cá nhân khi người tra cứu không phải chủ đơn hoặc admin
const maskPhone = (v) => String(v || '').replace(/.(?=.{3})/g, '*');
const maskEmail = (v) => String(v || '').replace(/^(.{2})[^@]*/, '$1***');
const maskAddress = (v) => '***, ' + String(v || '').split(',').slice(-2).join(',').trim();

class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
const sendError = (res, error) =>
  res.status(error.status || 400).json({ message: error.message || 'Lỗi xử lý yêu cầu', ...error.extra });

// Kiểm tra mã giảm giá: hạn dùng, đơn tối thiểu, số lượt
async function loadCoupons(db, codes, subtotal, phone, email, lock) {
  if (!Array.isArray(codes)) throw new HttpError(400, 'Mã giảm giá không hợp lệ.');
  const coupons = [];
  for (const raw of codes) {
    const code = String(raw).trim().toUpperCase();
    const [rows] = await db.query(`SELECT * FROM coupons WHERE code = ? AND is_active = 1${lock ? ' FOR UPDATE' : ''}`, [code]);
    if (!rows.length) throw new HttpError(400, `Mã giảm giá ${code} không hợp lệ.`, { coupon: code });
    coupons.push(rows[0]);
  }
  for (const c of coupons) {
    const fail = (message) => { throw new HttpError(400, message, { coupon: c.code }); };
    if (c.expires_at && new Date(c.expires_at) < new Date()) fail(`Mã ${c.code} đã hết hạn.`);
    if (subtotal < Number(c.min_order_value)) {
      fail(`Mã ${c.code} chỉ áp dụng cho đơn từ ${Number(c.min_order_value).toLocaleString('vi-VN')}đ.`);
    }
    const used = 'SELECT COUNT(*) AS n FROM order_coupons oc JOIN orders o ON o.id = oc.order_id WHERE oc.coupon_id = ? AND o.status <> \'CANCELLED\'';
    if (c.usage_limit !== null) {
      const [[row]] = await db.query(used, [c.id]);
      if (row.n >= c.usage_limit) fail(`Mã ${c.code} đã hết lượt sử dụng.`);
    }
    if (c.per_customer_limit !== null && (phone || email)) {
      const [[row]] = await db.query(`${used} AND (o.customer_phone = ? OR o.customer_email = ?)`, [c.id, phone || '', email || '']);
      if (row.n >= c.per_customer_limit) fail(`Bạn đã dùng hết lượt của mã ${c.code}.`);
    }
  }
  return coupons;
}

// Một nơi duy nhất tính tiền: dùng cho cả xem trước giỏ hàng và đặt hàng
async function buildQuote(db, body, lock) {
  const { items, coupon_codes = [], to_province_id, to_district_id, to_ward_code, manual_province } = body;
  if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, 'Giỏ hàng đang trống.');
  if (items.some((i) => !Number.isInteger(i.quantity) || i.quantity < 1)) {
    throw new HttpError(400, 'Số lượng phải là số nguyên từ 1 trở lên.');
  }

  const merged = new Map();
  for (const i of items) merged.set(Number(i.variant_id), (merged.get(Number(i.variant_id)) || 0) + i.quantity);

  let subtotal = 0;
  let totalWeight = 0;
  let totalQty = 0;
  const lines = [];
  for (const [variantId, quantity] of [...merged].sort((a, b) => a[0] - b[0])) {
    const [rows] = await db.query(
      `SELECT pv.id AS variant_id, pv.size_eu, pv.color, pv.stock_quantity,
              p.name AS product_name, COALESCE(p.sale_price, p.original_price) AS active_price, p.weight_gram
       FROM product_variants pv
       JOIN products p ON pv.product_id = p.id
       WHERE pv.id = ? AND pv.is_active = 1${lock ? ' FOR UPDATE' : ''}`,
      [variantId]
    );
    if (!rows.length) throw new HttpError(400, `Không tìm thấy biến thể sản phẩm ID ${variantId} (có thể đã ngừng bán).`);
    const v = rows[0];
    if (v.stock_quantity < quantity) {
      throw new HttpError(400, `Sản phẩm "${v.product_name}" (Size ${v.size_eu}) chỉ còn ${v.stock_quantity} đôi.`);
    }
    subtotal += Number(v.active_price) * quantity;
    totalWeight += Number(v.weight_gram || 1200) * quantity;
    totalQty += quantity;
    lines.push({
      variant_id: v.variant_id, product_name: v.product_name, size_eu: v.size_eu, color: v.color,
      quantity, unit_price: Number(v.active_price)
    });
  }

  let shipping_fee = null;
  if (to_district_id && to_ward_code) {
    const fee = await ghnService.calculateFee({
      to_province_id, to_district_id, to_ward_code, weight: totalWeight,
      height: Math.min(BOX_HEIGHT * totalQty, MAX_HEIGHT), insurance_value: subtotal
    });
    shipping_fee = Number(fee.shipping_fee);
  } else if (manual_province) {
    // Chỉ cho nhập địa chỉ tay khi thật sự không lấy được dữ liệu GHN
    if (await ghnService.isReachable()) throw new HttpError(400, 'Vui lòng tải lại trang và chọn địa chỉ từ danh sách.');
    shipping_fee = /hải phòng/i.test(String(manual_province)) ? 22000 : 35000;
  }

  const phone = isPhone(body.customer_phone) ? normalizePhone(body.customer_phone) : '';
  const email = isEmail(body.customer_email) ? body.customer_email : '';
  const coupons = await loadCoupons(db, coupon_codes, subtotal, phone, email, lock);
  let discount;
  try {
    discount = calculateDiscount(coupons, subtotal, shipping_fee || 0);
  } catch (e) {
    throw new HttpError(400, e.message, { coupon: coupons[coupons.length - 1].code });
  }
  return { lines, subtotal, shipping_fee, discount, total: subtotal - discount + (shipping_fee || 0), totalWeight, totalQty, coupons };
}

// Tạo vận đơn GHN cho đơn đã lưu (dùng khi đặt hàng và khi admin bấm tạo lại)
async function createShipment(orderId) {
  const [[order]] = await pool.query(
    `SELECT o.*, s.customer_address, s.to_district_id, s.to_ward_code
     FROM orders o JOIN shipping_orders s ON s.order_id = o.id WHERE o.id = ?`,
    [orderId]
  );
  const [items] = await pool.query(
    `SELECT od.*, COALESCE(p.weight_gram, 1200) AS weight_gram
     FROM order_details od
     JOIN product_variants pv ON pv.id = od.variant_id
     JOIN products p ON p.id = pv.product_id
     WHERE od.order_id = ?`,
    [orderId]
  );
  const qty = items.reduce((s, i) => s + i.quantity, 0);
  const result = await ghnService.createGHNOrder({
    to_name: order.customer_name,
    to_phone: order.customer_phone,
    to_address: order.customer_address,
    to_ward_code: order.to_ward_code,
    to_district_id: order.to_district_id,
    cod_amount: Number(order.total_amount),
    client_order_code: order.order_code,
    weight: items.reduce((s, i) => s + i.weight_gram * i.quantity, 0),
    height: Math.min(BOX_HEIGHT * qty, MAX_HEIGHT),
    items
  });
  if (result.source !== 'GHN_API_LIVE') return { created: false };

  const [updated] = await pool.query(
    "UPDATE shipping_orders SET ghn_order_code = ?, shipping_status = 'Ready to pick' WHERE order_id = ? AND shipping_status = 'Not on GHN'",
    [result.ghn_order_code, orderId]
  );
  if (!updated.affectedRows) {
    // Đơn vừa bị hủy trong lúc tạo vận đơn: hủy luôn trên GHN
    await ghnService.cancelOrder(result.ghn_order_code).catch((e) => console.error('Không hủy được vận đơn thừa:', e.message));
    return { created: false };
  }
  return { created: true, ghn_order_code: result.ghn_order_code };
}

// Đổi trạng thái; hủy hoặc hoàn đơn thì cộng lại kho đúng một lần
async function changeStatus(orderId, next) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      'SELECT order_id, ghn_order_code, shipping_status FROM shipping_orders WHERE order_id = ? FOR UPDATE',
      [orderId]
    );
    if (!rows.length) throw new HttpError(404, 'Không tìm thấy đơn hàng.');
    const { shipping_status: current, ghn_order_code } = rows[0];
    if (current !== next) {
      if (!(TRANSITIONS[current] || []).includes(next)) {
        throw new HttpError(409, `Không thể chuyển từ "${current}" sang "${next}".`);
      }
      // Mã LOCAL_ và GHN_ADIDAS_ (do bản cũ tự sinh) không tồn tại trên GHN
      if (next === 'Cancelled' && !/^(LOCAL_|GHN_ADIDAS_)/.test(ghn_order_code)) {
        try {
          await ghnService.cancelOrder(ghn_order_code);
        } catch (e) {
          throw new HttpError(502, `Chưa hủy được vận đơn trên GHN nên đơn chưa bị hủy: ${e.message}`);
        }
      }
      if (next === 'Cancelled' || next === 'Returned') {
        const [items] = await conn.query('SELECT variant_id, quantity FROM order_details WHERE order_id = ?', [orderId]);
        for (const i of items) {
          await conn.query('UPDATE product_variants SET stock_quantity = stock_quantity + ? WHERE id = ?', [i.quantity, i.variant_id]);
        }
      }
    }
    const orderStatus = next === 'Delivered' ? 'COMPLETED' : next === 'Cancelled' || next === 'Returned' ? 'CANCELLED' : 'PROCESSING';
    await conn.query('UPDATE shipping_orders SET shipping_status = ? WHERE order_id = ?', [next, orderId]);
    await conn.query('UPDATE orders SET status = ? WHERE id = ?', [orderStatus, orderId]);
    await conn.commit();
    return orderStatus;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

async function sendInvoice(order) {
  const mailInfo = await mailService.sendInvoiceEmail(order);
  await pool.query('INSERT INTO email_logs (order_id, recipient_email, subject, status) VALUES (?, ?, ?, ?)', [
    order.id, order.customer_email, mailInfo.subject, 'SENT'
  ]);
}

async function attachItems(orders) {
  for (const order of orders) {
    const [items] = await pool.query('SELECT * FROM order_details WHERE order_id = ?', [order.id]);
    order.items = items;
  }
  return orders;
}

class OrderController {
  // Tính phí vận chuyển GHN (FR-05, BR-02)
  async calculateShippingFee(req, res) {
    try {
      res.json(await ghnService.calculateFee(req.body));
    } catch (error) {
      res.status(500).json({ message: 'Lỗi tính phí vận chuyển', error: error.message });
    }
  }

  // Xem trước số tiền, đúng như khi đặt hàng
  async quoteOrder(req, res) {
    try {
      const q = await buildQuote(pool, req.body, false);
      res.json({
        subtotal: q.subtotal, discount_amount: q.discount, shipping_fee: q.shipping_fee, total_amount: q.total,
        coupon_codes: q.coupons.map((c) => c.code)
      });
    } catch (error) {
      sendError(res, error);
    }
  }

  // Đặt hàng: trừ kho và lưu đơn trong một giao dịch, sau đó mới tạo vận đơn và gửi email (FR-06, FR-07)
  async createOrder(req, res) {
    const conn = await pool.getConnection();
    let orderId, orderCode, quote;
    try {
      const { customer_name, customer_email, customer_phone, customer_address, to_province_id, to_district_id, to_ward_code, expected_total } = req.body;
      const manual = !to_district_id && req.body.manual_province;
      if (!customer_name || !customer_email || !customer_phone || !customer_address || (!manual && (!to_district_id || !to_ward_code))) {
        throw new HttpError(400, 'Thiếu thông tin người nhận hoặc địa chỉ.');
      }
      if (!isEmail(customer_email)) throw new HttpError(400, 'Email không đúng định dạng.');
      if (!isPhone(customer_phone)) throw new HttpError(400, 'Số điện thoại không đúng (10 chữ số, bắt đầu bằng 0).');

      await conn.beginTransaction();
      quote = await buildQuote(conn, req.body, true);
      // Không âm thầm thu khác số tiền khách đã thấy
      if (expected_total !== undefined && Number(expected_total) !== quote.total) {
        throw new HttpError(409, 'Giá, phí ship hoặc mã giảm giá vừa thay đổi. Vui lòng kiểm tra lại tổng tiền rồi đặt hàng.');
      }
      for (const line of quote.lines) {
        await conn.query('UPDATE product_variants SET stock_quantity = stock_quantity - ? WHERE id = ?', [line.quantity, line.variant_id]);
      }
      orderCode = `ORD_${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
      const [orderRes] = await conn.query(
        `INSERT INTO orders (order_code, user_id, customer_name, customer_email, customer_phone, subtotal, discount_amount, shipping_fee, total_amount, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PROCESSING')`,
        [orderCode, req.user?.id || null, customer_name, customer_email, normalizePhone(customer_phone),
          quote.subtotal, quote.discount, quote.shipping_fee, quote.total]
      );
      orderId = orderRes.insertId;
      for (const l of quote.lines) {
        await conn.query(
          'INSERT INTO order_details (order_id, variant_id, product_name, size_eu, color, quantity, unit_price) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [orderId, l.variant_id, l.product_name, l.size_eu, l.color, l.quantity, l.unit_price]
        );
      }
      for (const c of quote.coupons) {
        await conn.query('INSERT INTO order_coupons (order_id, coupon_id) VALUES (?, ?)', [orderId, c.id]);
      }
      await conn.query(
        `INSERT INTO shipping_orders (order_id, ghn_order_code, shipping_fee, customer_address, to_province_id, to_district_id, to_ward_code, shipping_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Not on GHN')`,
        [orderId, `LOCAL_${crypto.randomBytes(5).toString('hex').toUpperCase()}`, quote.shipping_fee, customer_address,
          to_province_id || null, to_district_id || null, to_ward_code || null]
      );
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      return sendError(res, error);
    } finally {
      conn.release();
    }

    // Đơn đã lưu: lỗi ở GHN hoặc email không được làm mất đơn
    try {
      if (req.body.to_district_id) {
        await createShipment(orderId).catch((e) => console.error('Lỗi tạo vận đơn:', e.message));
      }
      const [[order]] = await pool.query(
        `SELECT o.*, s.ghn_order_code, s.customer_address, s.shipping_status
         FROM orders o JOIN shipping_orders s ON s.order_id = o.id WHERE o.id = ?`,
        [orderId]
      );
      order.items = quote.lines;
      let emailStatus = 'SENT';
      try {
        await sendInvoice(order);
      } catch (mailErr) {
        emailStatus = 'FAILED';
        console.error('Lỗi gửi Email hóa đơn:', mailErr.message);
        await pool.query('INSERT INTO email_logs (order_id, recipient_email, subject, status) VALUES (?, ?, ?, ?)', [
          orderId, order.customer_email, `[ADIDAS] Hóa đơn đơn hàng ${orderCode}`, 'FAILED'
        ]);
      }
      const live = order.shipping_status !== 'Not on GHN';
      res.status(201).json({
        message: live ? 'Đặt hàng thành công!' : 'Đã nhận đơn hàng, vận đơn giao hàng sẽ được tạo sau.',
        order: {
          id: orderId,
          order_code: orderCode,
          ghn_order_code: order.ghn_order_code,
          ghn_source: live ? 'GHN_API_LIVE' : 'LOCAL_FALLBACK',
          email_status: emailStatus,
          discount_amount: quote.discount,
          shipping_fee: quote.shipping_fee,
          total_amount: quote.total
        }
      });
    } catch (error) {
      console.error(error);
      res.status(201).json({ message: 'Đã nhận đơn hàng.', order: { id: orderId, order_code: orderCode, ghn_source: 'LOCAL_FALLBACK', email_status: 'FAILED', total_amount: quote.total } });
    }
  }

  // Tra cứu đơn theo mã đơn hoặc mã GHN (FR-08)
  async trackOrder(req, res) {
    try {
      const code = req.params.code.trim();
      const [rows] = await pool.query(
        `SELECT o.*, s.ghn_order_code, s.customer_address, s.shipping_status, s.updated_at AS shipping_updated_at
         FROM orders o
         LEFT JOIN shipping_orders s ON o.id = s.order_id
         WHERE o.order_code = ? OR s.ghn_order_code = ?`,
        [code, code]
      );
      if (rows.length === 0) return res.status(404).json({ message: 'Không tìm thấy đơn hàng hoặc mã vận đơn này.' });
      const [order] = await attachItems(rows.slice(0, 1));
      const mine = req.user && req.user.id === order.user_id;
      order.can_cancel = Boolean(mine) && CUSTOMER_CAN_CANCEL.includes(order.shipping_status);
      if (!mine && req.user?.role !== 'admin') {
        delete order.user_id;
        order.customer_email = maskEmail(order.customer_email);
        order.customer_phone = maskPhone(order.customer_phone);
        order.customer_address = maskAddress(order.customer_address);
      }
      res.json(order);
    } catch (error) {
      res.status(500).json({ message: 'Lỗi tra cứu vận đơn', error: error.message });
    }
  }

  async getMyOrders(req, res) {
    try {
      const [rows] = await pool.query(
        `SELECT o.*, s.ghn_order_code, s.customer_address, s.shipping_status
         FROM orders o LEFT JOIN shipping_orders s ON o.id = s.order_id
         WHERE o.user_id = ? ORDER BY o.id DESC`,
        [req.user.id]
      );
      for (const o of rows) o.can_cancel = CUSTOMER_CAN_CANCEL.includes(o.shipping_status);
      res.json(await attachItems(rows));
    } catch (error) {
      res.status(500).json({ message: 'Lỗi tải đơn hàng', error: error.message });
    }
  }

  async cancelMyOrder(req, res) {
    try {
      const [rows] = await pool.query(
        `SELECT o.id, s.shipping_status FROM orders o JOIN shipping_orders s ON s.order_id = o.id
         WHERE o.order_code = ? AND o.user_id = ?`,
        [req.params.code, req.user.id]
      );
      if (!rows.length) throw new HttpError(404, 'Không tìm thấy đơn hàng của bạn.');
      if (!CUSTOMER_CAN_CANCEL.includes(rows[0].shipping_status)) {
        throw new HttpError(409, 'Đơn đã được giao cho vận chuyển hoặc đã đóng, không thể tự hủy.');
      }
      await changeStatus(rows[0].id, 'Cancelled');
      res.json({ message: 'Đã hủy đơn hàng.' });
    } catch (error) {
      sendError(res, error);
    }
  }

  // Admin: danh sách đơn + trạng thái + nhật ký email (FR-10)
  async getAllOrders(req, res) {
    try {
      const [orders] = await pool.query(
        `SELECT o.*, s.ghn_order_code, s.customer_address, s.shipping_status, s.to_district_id,
                (SELECT status FROM email_logs WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS email_status
         FROM orders o
         LEFT JOIN shipping_orders s ON o.id = s.order_id
         ORDER BY o.id DESC`
      );
      res.json(await attachItems(orders));
    } catch (error) {
      res.status(500).json({ message: 'Lỗi tải danh sách đơn hàng', error: error.message });
    }
  }

  // Admin: cập nhật trạng thái giao vận (BR-05, FR-10)
  async updateShippingStatus(req, res) {
    try {
      const { shipping_status } = req.body;
      if (!SHIPPING_STATUSES.includes(shipping_status)) throw new HttpError(400, 'Trạng thái giao vận không hợp lệ.');
      const orderStatus = await changeStatus(req.params.id, shipping_status);
      res.json({ message: 'Đã cập nhật trạng thái giao vận!', shipping_status, order_status: orderStatus });
    } catch (error) {
      sendError(res, error);
    }
  }

  // Admin: tạo lại vận đơn, hoặc nhập mã vận đơn đã tạo trực tiếp trên GHN
  async createShipmentForOrder(req, res) {
    try {
      const [rows] = await pool.query('SELECT shipping_status, to_district_id FROM shipping_orders WHERE order_id = ?', [req.params.id]);
      if (!rows.length) throw new HttpError(404, 'Không tìm thấy đơn hàng.');
      if (rows[0].shipping_status !== 'Not on GHN') throw new HttpError(409, 'Đơn này đã có vận đơn hoặc đã đóng.');

      const manualCode = String(req.body.ghn_order_code || '').trim().toUpperCase();
      if (manualCode) {
        if (!/^[A-Z0-9-]{4,40}$/.test(manualCode)) throw new HttpError(400, 'Mã vận đơn không hợp lệ.');
        await pool.query("UPDATE shipping_orders SET ghn_order_code = ?, shipping_status = 'Ready to pick' WHERE order_id = ?", [manualCode, req.params.id]);
        return res.json({ message: `Đã lưu mã vận đơn ${manualCode}.` });
      }
      if (!rows[0].to_district_id) {
        throw new HttpError(400, 'Đơn nhập địa chỉ tay: hãy tạo vận đơn trên trang GHN rồi nhập mã vào đây.', { need_code: true });
      }
      const result = await createShipment(req.params.id);
      if (!result.created) throw new HttpError(502, 'GHN chưa nhận được vận đơn. Kiểm tra kết nối, token và địa chỉ rồi thử lại.');
      res.json({ message: `Đã tạo vận đơn ${result.ghn_order_code}.` });
    } catch (error) {
      sendError(res, error);
    }
  }

  // Admin: gửi lại email hóa đơn (FR-10)
  async resendInvoiceEmail(req, res) {
    try {
      const [rows] = await pool.query(
        `SELECT o.*, s.ghn_order_code, s.customer_address
         FROM orders o JOIN shipping_orders s ON o.id = s.order_id WHERE o.id = ?`,
        [req.params.id]
      );
      if (rows.length === 0) return res.status(404).json({ message: 'Không tìm thấy đơn hàng.' });
      const [order] = await attachItems(rows);
      await sendInvoice(order);
      res.json({ message: `Đã gửi lại email hóa đơn tới ${order.customer_email}!` });
    } catch (error) {
      res.status(500).json({ message: 'Lỗi gửi lại email: ' + error.message });
    }
  }

  // Admin: xuất CSV chuẩn UTF-8 BOM (FR-12)
  async exportOrdersCsv(req, res) {
    try {
      const [rows] = await pool.query(
        `SELECT o.order_code, s.ghn_order_code, o.customer_name, o.customer_phone, s.customer_address,
                o.subtotal, o.discount_amount, o.shipping_fee, o.total_amount, s.shipping_status, o.created_at
         FROM orders o LEFT JOIN shipping_orders s ON o.id = s.order_id ORDER BY o.id DESC`
      );
      const header = 'MaDonHang,MaVanDonGHN,KhachHang,SoDienThoai,DiaChi,TamTinh,GiamGia,PhiShipGHN,TongTien,TrangThaiGHN,NgayTao\n';
      const body = rows
        .map((r) =>
          [
            ...[r.order_code, r.ghn_order_code, r.customer_name, r.customer_phone, r.customer_address].map(csvCell),
            r.subtotal, r.discount_amount, r.shipping_fee, r.total_amount,
            csvCell(r.shipping_status),
            new Date(r.created_at).toISOString()
          ].join(',')
        )
        .join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="BaoCao_DonHang_Adidas_GHN.csv"');
      res.send('\uFEFF' + header + body);
    } catch (error) {
      res.status(500).json({ message: 'Lỗi xuất báo cáo CSV', error: error.message });
    }
  }
}

module.exports = new OrderController();
