-- TÙY CHỌN: xóa TOÀN BỘ đơn hàng đã đặt thử trước khi đưa vào dùng thật.
-- Không chạy tự động. Sao lưu database trước khi chạy (phpMyAdmin > Export).
-- Cách chạy: phpMyAdmin > chọn database adidas_store > Import > chọn file này.
-- Vận đơn đã tạo trên trang GHN không bị xóa.
START TRANSACTION;

-- Cộng lại kho cho những đơn chưa hủy
UPDATE product_variants pv
JOIN (
  SELECT od.variant_id, SUM(od.quantity) AS qty
  FROM order_details od
  JOIN orders o ON o.id = od.order_id
  WHERE o.status <> 'CANCELLED'
  GROUP BY od.variant_id
) x ON x.variant_id = pv.id
SET pv.stock_quantity = pv.stock_quantity + x.qty;

-- Chi tiết đơn, vận đơn và nhật ký email được xóa theo (ON DELETE CASCADE)
DELETE FROM orders;

COMMIT;
