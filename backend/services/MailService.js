const nodemailer = require('nodemailer');

const escapeHtml = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

class MailService {
  constructor() {
    this.transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
  }

  formatCurrency(amount) {
    return Number(amount).toLocaleString('vi-VN') + ' VNĐ';
  }

  isConfigured() {
    return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
  }

  async sendPasswordResetCode(email, code, expiresInMinutes) {
    await this.transporter.sendMail({
      from: `"ADIDAS VIETNAM STORE" <${process.env.SMTP_USER}>`,
      to: { address: email },
      subject: '[ADIDAS] Mã đặt lại mật khẩu',
      text: `Mã đặt lại mật khẩu của bạn là ${code}. Mã có hiệu lực trong ${expiresInMinutes} phút và dùng một lần. Hãy dùng mã từ yêu cầu gần nhất. Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.`
    });
  }

  async sendPasswordChangedNotice(email) {
    await this.transporter.sendMail({
      from: `"ADIDAS VIETNAM STORE" <${process.env.SMTP_USER}>`,
      to: { address: email },
      subject: '[ADIDAS] Mật khẩu đã được thay đổi',
      text: 'Mật khẩu tài khoản Adidas của bạn đã được đặt lại. Nếu bạn không thực hiện thay đổi này, hãy đặt lại mật khẩu và liên hệ cửa hàng.'
    });
  }

  // 1. Gửi Email hóa đơn HTML tự động khi đặt hàng thành công (FR-07, US-04)
  async sendInvoiceEmail(orderInfo) {
    const {
      order_code,
      ghn_order_code,
      customer_name,
      customer_email,
      customer_phone,
      customer_address,
      items,
      subtotal,
      discount_amount,
      shipping_fee,
      total_amount
    } = orderInfo;

    // Đơn chưa có vận đơn GHN thì không được báo là đã tạo
    const hasShipment = !String(ghn_order_code).startsWith('LOCAL_');
    const shipmentText = hasShipment
      ? 'Đơn hàng của bạn đã được tạo vận đơn trên hệ thống <strong>Giao Hàng Nhanh (GHN)</strong>.'
      : 'Chúng tôi đã nhận đơn hàng. Vận đơn giao hàng sẽ được tạo sau.';
    const shownCode = hasShipment ? ghn_order_code : 'Đang chờ tạo';

    const itemRows = items
      .map(
        (item) => `
        <tr>
          <td style="padding: 10px; border-bottom: 1px solid #e5e7eb;">
            <strong>${escapeHtml(item.product_name)}</strong><br/>
            <span style="font-size: 12px; color: #6b7280;">Size: ${item.size_eu} EU | Màu: ${escapeHtml(item.color)}</span>
          </td>
          <td style="padding: 10px; border-bottom: 1px solid #e5e7eb; text-align: center;">${item.quantity}</td>
          <td style="padding: 10px; border-bottom: 1px solid #e5e7eb; text-align: right;">${this.formatCurrency(item.unit_price * item.quantity)}</td>
        </tr>`
      )
      .join('');

    const htmlContent = `
      <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; border: 1px solid #111827;">
        <div style="background-color: #000000; color: #ffffff; padding: 20px; text-align: center;">
          <h1 style="margin: 0; letter-spacing: 3px; font-size: 24px;">ADIDAS VIETNAM</h1>
          <p style="margin: 6px 0 0; font-size: 13px; color: #d1d5db;">XÁC NHẬN ĐƠN HÀNG</p>
        </div>

        <div style="padding: 24px;">
          <p>Xin chào <strong>${escapeHtml(customer_name)}</strong>,</p>
          <p>Cảm ơn bạn đã đặt mua giày tại hệ thống <strong>ADIDAS VIETNAM</strong>. ${shipmentText}</p>

          <div style="background-color: #f3f4f6; border-left: 4px solid #000000; padding: 14px; margin: 18px 0;">
            <p style="margin: 4px 0;"><strong>Mã đơn hàng:</strong> ${escapeHtml(order_code)}</p>
            <p style="margin: 4px 0;"><strong>Mã vận đơn GHN:</strong> <span style="color: #ea580c; font-weight: bold;">${escapeHtml(shownCode)}</span></p>
            <p style="margin: 4px 0;"><strong>Người nhận:</strong> ${escapeHtml(customer_name)} (${escapeHtml(customer_phone)})</p>
            <p style="margin: 4px 0;"><strong>Địa chỉ giao:</strong> ${escapeHtml(customer_address)}</p>
          </div>

          <table style="width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 14px;">
            <thead>
              <tr style="background-color: #111827; color: #ffffff;">
                <th style="padding: 10px; text-align: left;">Sản phẩm</th>
                <th style="padding: 10px; text-align: center;">SL</th>
                <th style="padding: 10px; text-align: right;">Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              ${itemRows}
            </tbody>
          </table>

          <div style="margin-top: 18px; text-align: right; font-size: 14px; line-height: 1.8;">
            <div>Tạm tính: <strong>${this.formatCurrency(subtotal)}</strong></div>
            <div>Giảm giá Coupon: <strong>- ${this.formatCurrency(discount_amount)}</strong></div>
            <div>Phí vận chuyển GHN: <strong>${this.formatCurrency(shipping_fee)}</strong></div>
            <div style="font-size: 18px; color: #000000; border-top: 2px solid #000000; padding-top: 8px; margin-top: 6px;">
              TỔNG THANH TOÁN: <strong>${this.formatCurrency(total_amount)}</strong>
            </div>
          </div>
        </div>

        <div style="background-color: #f9fafb; padding: 14px; text-align: center; font-size: 12px; color: #6b7280; border-top: 1px solid #e5e7eb;">
          ADIDAS VIETNAM STORE
        </div>
      </div>
    `;

    const subject = `[ADIDAS] Xác nhận đơn hàng ${order_code}${hasShipment ? ` - Mã vận đơn GHN: ${ghn_order_code}` : ''}`;

    await this.transporter.sendMail({
      from: `"ADIDAS VIETNAM STORE" <${process.env.SMTP_USER}>`,
      to: customer_email,
      subject,
      html: htmlContent
    });

    return { subject, status: 'SENT' };
  }

  // 2. Gửi thông báo cập nhật trạng thái giao vận (Class Diagram)
  async sendTrackingUpdate(customerEmail, orderCode, ghnOrderCode, newStatus) {
    const subject = `[ADIDAS] Cập nhật trạng thái vận đơn ${ghnOrderCode}: ${newStatus}`;
    await this.transporter.sendMail({
      from: `"ADIDAS VIETNAM STORE" <${process.env.SMTP_USER}>`,
      to: customerEmail,
      subject,
      html: `<p>Đơn hàng <strong>${orderCode}</strong> (Mã vận đơn GHN: <strong>${ghnOrderCode}</strong>) vừa được cập nhật trạng thái mới: <strong>${newStatus}</strong>.</p>`
    });
  }
}

module.exports = new MailService();
