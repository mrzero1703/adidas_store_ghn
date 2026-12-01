const pool = require('../config/db');
const ghnService = require('../services/GHNService');
const mailService = require('../services/MailService');

class OrderController {
  // Tính phí vận chuyển GHN (FR-05, BR-02)
  async calculateShippingFee(req, res) {
    try {
      const result = await ghnService.calculateFee(req.body);
      res.json(result);
    } catch (error) {
      res.status(500).json({ message: 'Lỗi tính phí vận chuyển', error: error.message });
    }
  }

  // Kiểm tra mã giảm giá (FR-13)
  async getCoupons(req, res) {
    try {
      const [rows] = await pool.query('SELECT * FROM coupons WHERE is_active = 1');
      res.json(rows);
    } catch (error) {
      res.status(500).json({ message: 'Lỗi tải mã giảm giá', error: error.message });
    }
  }

  // Đặt hàng với ACID Transaction -> Trừ kho -> Tạo vận đơn GHN -> Gửi Email hóa đơn (FR-06, FR-07, BR-01..BR-05)
  async createOrder(req, res) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const {
        user_id,
        customer_name,
        customer_email,
        customer_phone,
        customer_address,
        to_province_id,
        to_district_id,
        to_ward_code,
        items,
        discount_amount = 0,
        shipping_fee = 0
      } = req.body;

      if (!items || items.length === 0) {
        throw new Error('Giỏ hàng đang trống.');
      }

      // 1. Kiểm tra tồn kho thực tế (BR-03) & tính lại tạm tính chính xác 0 VNĐ sai số (NFR-01)
      let subtotal = 0;
      let totalWeight = 0;
      const verifiedItems = [];

      for (const item of items) {
        const [vRows] = await conn.query(
          `SELECT pv.id AS variant_id, pv.size_eu, pv.color, pv.stock_quantity,
                  p.name AS product_name, COALESCE(p.sale_price, p.original_price) AS active_price, p.weight_gram
           FROM product_variants pv
           JOIN products p ON pv.product_id = p.id
           WHERE pv.id = ? FOR UPDATE`,
          [item.variant_id]
        );

        if (vRows.length === 0) {
          throw new Error(`Không tìm thấy biến thể sản phẩm ID ${item.variant_id}`);
        }
        const variant = vRows[0];
        if (variant.stock_quantity < item.quantity) {
          throw new Error(`Sản phẩm "${variant.product_name}" (Size ${variant.size_eu}) chỉ còn ${variant.stock_quantity} đôi.`);
        }

        // Trừ tồn kho
        await conn.query('UPDATE product_variants SET stock_quantity = stock_quantity - ? WHERE id = ?', [
          item.quantity,
          variant.variant_id
        ]);

        subtotal += Number(variant.active_price) * Number(item.quantity);
        totalWeight += Number(variant.weight_gram || 1200) * Number(item.quantity);

        verifiedItems.push({
          variant_id: variant.variant_id,
          product_name: variant.product_name,
          size_eu: variant.size_eu,
          color: variant.color,
          quantity: Number(item.quantity),
          unit_price: Number(variant.active_price)
        });
      }

      const finalDiscount = Math.min(Number(discount_amount), subtotal + Number(shipping_fee));
      const totalAmount = Math.max(0, subtotal - finalDiscount + Number(shipping_fee));
      const orderCode = `ORD_${Date.now().toString().slice(-6)}`;

      // 2. Lưu bảng orders (Trạng thái ban đầu PENDING -> sau khi gọi GHN chuyển PROCESSING theo BR-05)
      const [orderRes] = await conn.query(
        `INSERT INTO orders (order_code, user_id, customer_name, customer_email, customer_phone, subtotal, discount_amount, shipping_fee, total_amount, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PROCESSING')`,
        [orderCode, user_id || null, customer_name, customer_email, customer_phone, subtotal, finalDiscount, Number(shipping_fee), totalAmount]
      );
      const orderId = orderRes.insertId;

      // 3. Lưu bảng order_details bảo toàn lịch sử giá mua (BR-04)
      for (const vi of verifiedItems) {
        await conn.query(
          'INSERT INTO order_details (order_id, variant_id, product_name, size_eu, color, quantity, unit_price) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [orderId, vi.variant_id, vi.product_name, vi.size_eu, vi.color, vi.quantity, vi.unit_price]
        );
      }

      // 4. Gọi API GHN Sandbox tạo vận đơn tự động (FR-06)
      const ghnRes = await ghnService.createGHNOrder({
        to_name: customer_name,
        to_phone: customer_phone,
        to_address: customer_address,
        to_ward_code,
        to_district_id,
        cod_amount: totalAmount,
        weight: totalWeight,
        items: verifiedItems
      });

      // 5. Lưu bảng shipping_orders (Mục 3.2.2)
      await conn.query(
        `INSERT INTO shipping_orders (order_id, ghn_order_code, shipping_fee, customer_address, to_province_id, to_district_id, to_ward_code, shipping_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Ready to pick')`,
        [orderId, ghnRes.ghn_order_code, Number(shipping_fee), customer_address, to_province_id || null, to_district_id || null, to_ward_code || null]
      );

      await conn.commit();

      // 6. Gửi Email hóa đơn HTML tự động & ghi vào bảng email_logs (FR-07)
      let emailStatus = 'SENT';
      try {
        const mailInfo = await mailService.sendInvoiceEmail({
          order_code: orderCode,
          ghn_order_code: ghnRes.ghn_order_code,
          customer_name,
          customer_email,
          customer_phone,
          customer_address,
          items: verifiedItems,
          subtotal,
          discount_amount: finalDiscount,
          shipping_fee: Number(shipping_fee),
          total_amount: totalAmount
        });
        await pool.query(
          'INSERT INTO email_logs (order_id, recipient_email, subject, status) VALUES (?, ?, ?, ?)',
          [orderId, customer_email, mailInfo.subject, 'SENT']
        );
      } catch (mailErr) {
        emailStatus = 'FAILED';
        console.error('Lỗi gửi Email hóa đơn:', mailErr.message);
        await pool.query(
          'INSERT INTO email_logs (order_id, recipient_email, subject, status) VALUES (?, ?, ?, ?)',
          [orderId, customer_email, `[ADIDAS] Hóa đơn đơn hàng ${orderCode}`, 'FAILED']
        );
      }

      res.status(201).json({
        message: 'Đặt hàng và khởi tạo vận đơn GHN thành công!',
        order: {
          id: orderId,
          order_code: orderCode,
          ghn_order_code: ghnRes.ghn_order_code,
          ghn_source: ghnRes.source,
          email_status: emailStatus,
          total_amount: totalAmount
        }
      });
    } catch (error) {
      await conn.rollback();
      res.status(400).json({ message: error.message || 'Lỗi tạo đơn hàng' });
    } finally {
      conn.release();
    }
  }

  // Tra cứu đơn hàng & hành trình vận đơn GHN theo mã đơn hoặc mã GHN (FR-08)
  async trackOrder(req, res) {
    try {
      const { code } = req.params;
      const [rows] = await pool.query(
        `SELECT o.*, s.ghn_order_code, s.customer_address, s.shipping_status, s.updated_at AS shipping_updated_at
         FROM orders o
         LEFT JOIN shipping_orders s ON o.id = s.order_id
         WHERE o.order_code = ? OR s.ghn_order_code = ?`,
        [code.trim(), code.trim()]
      );
      if (rows.length === 0) {
        return res.status(404).json({ message: 'Không tìm thấy đơn hàng hoặc mã vận đơn GHN này.' });
      }
      const order = rows[0];
      const [details] = await pool.query('SELECT * FROM order_details WHERE order_id = ?', [order.id]);
      res.json({ ...order, items: details });
    } catch (error) {
      res.status(500).json({ message: 'Lỗi tra cứu vận đơn', error: error.message });
    }
  }

  // Admin: Danh sách tất cả đơn hàng + trạng thái GHN + nhật ký Email (FR-10)
  async getAllOrders(req, res) {
    try {
      const [orders] = await pool.query(
        `SELECT o.*, s.ghn_order_code, s.customer_address, s.shipping_status,
                (SELECT status FROM email_logs WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS email_status
         FROM orders o
         LEFT JOIN shipping_orders s ON o.id = s.order_id
         ORDER BY o.id DESC`
      );
      for (const ord of orders) {
        const [items] = await pool.query('SELECT * FROM order_details WHERE order_id = ?', [ord.id]);
        ord.items = items;
      }
      res.json(orders);
    } catch (error) {
      res.status(500).json({ message: 'Lỗi tải danh sách đơn hàng', error: error.message });
    }
  }

  // Admin: Cập nhật trạng thái giao vận GHN & trạng thái đơn (BR-05, FR-10)
  async updateShippingStatus(req, res) {
    try {
      const { id } = req.params;
      const { shipping_status } = req.body;
      const orderStatus = shipping_status === 'Delivered' ? 'COMPLETED' : 'PROCESSING';

      await pool.query('UPDATE shipping_orders SET shipping_status = ? WHERE order_id = ?', [shipping_status, id]);
      await pool.query('UPDATE orders SET status = ? WHERE id = ?', [orderStatus, id]);

      res.json({ message: 'Đã cập nhật trạng thái giao vận!', shipping_status, order_status: orderStatus });
    } catch (error) {
      res.status(500).json({ message: 'Lỗi cập nhật trạng thái', error: error.message });
    }
  }

  // Admin: Gửi lại Email hóa đơn (FR-10)
  async resendInvoiceEmail(req, res) {
    try {
      const { id } = req.params;
      const [rows] = await pool.query(
        `SELECT o.*, s.ghn_order_code, s.customer_address
         FROM orders o JOIN shipping_orders s ON o.id = s.order_id WHERE o.id = ?`,
        [id]
      );
      if (rows.length === 0) return res.status(404).json({ message: 'Không tìm thấy đơn hàng.' });
      const ord = rows[0];
      const [items] = await pool.query('SELECT * FROM order_details WHERE order_id = ?', [id]);

      const mailInfo = await mailService.sendInvoiceEmail({ ...ord, items });
      await pool.query('INSERT INTO email_logs (order_id, recipient_email, subject, status) VALUES (?, ?, ?, ?)', [
        id,
        ord.customer_email,
        mailInfo.subject,
        'SENT'
      ]);
      res.json({ message: `Đã gửi lại email hóa đơn tới ${ord.customer_email}!` });
    } catch (error) {
      res.status(500).json({ message: 'Lỗi gửi lại email: ' + error.message });
    }
  }

  // Admin: Thống kê Dashboard & Xuất file CSV chuẩn UTF-8 BOM (FR-12)
  async exportOrdersCsv(req, res) {
    try {
      const [rows] = await pool.query(
        `SELECT o.order_code, s.ghn_order_code, o.customer_name, o.customer_phone, s.customer_address,
                o.subtotal, o.discount_amount, o.shipping_fee, o.total_amount, s.shipping_status, o.created_at
         FROM orders o LEFT JOIN shipping_orders s ON o.id = s.order_id ORDER BY o.id DESC`
      );
      const header = 'MaDonHang,MaVanDonGHN,KhachHang,SoDienThoai,DiaChi,TamTinh,GiamGia,PhiShipGHN,TongTien,TrangThaiGHN,NgayTao\n';
      const body = rows
        .map(
          (r) =>
            `"${r.order_code}","${r.ghn_order_code || ''}","${r.customer_name}","${r.customer_phone}","${(r.customer_address || '').replace(/"/g, '""')}",${r.subtotal},${r.discount_amount},${r.shipping_fee},${r.total_amount},"${r.shipping_status || ''}",${new Date(r.created_at).toISOString()}`
        )
        .join('\n');

      // Thêm ký tự BOM \uFEFF để mở bằng Excel không bị lỗi font tiếng Việt (FR-12)
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="BaoCao_DonHang_Adidas_GHN.csv"');
      res.send('\uFEFF' + header + body);
    } catch (error) {
      res.status(500).json({ message: 'Lỗi xuất báo cáo CSV', error: error.message });
    }
  }
}

module.exports = new OrderController();