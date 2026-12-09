# Adidas Vietnam Store

Dự án chạy trên Node.js 20 trở lên và MySQL. [Danh sách chức năng](tuto.md) mô tả nghiệp vụ cửa hàng.

| Thư mục | Nội dung |
| --- | --- |
| `frontend/` | Máy chủ Node.js, giao diện HTML/CSS và JavaScript theo nhóm chức năng trong `public/js/` |
| `backend/` | Express API, xử lý nghiệp vụ, MySQL, GHN, email và tệp tải lên |
| `backend/database/` | Khởi tạo bảng và mã giảm giá cho cơ sở dữ liệu mới |

## Chạy cả dự án

1. Cài thư viện tại thư mục gốc bằng `npm ci`. Hai dịch vụ dùng chung `package-lock.json` và `node_modules/` tại thư mục gốc.
2. Dùng `.env` hiện có hoặc tạo từ `.env.example` bằng `Copy-Item .env.example .env` trong PowerShell. Điền thông tin MySQL và đặt `JWT_SECRET`. Các biến `GHN_TOKEN`, `GHN_SHOP_ID`, `SMTP_USER` và `SMTP_PASS` dùng cho giao hàng và gửi hóa đơn.
3. Với MySQL mới, chạy hai lệnh dưới đây trong thư mục gốc. Đổi `adidas_store`, tên người dùng và máy chủ theo cấu hình của bạn. Với cơ sở dữ liệu đã dùng cho dự án, tiếp tục dùng cấu hình và dữ liệu hiện có.

   ```powershell
   mysql -h localhost -u root -p -e "CREATE DATABASE IF NOT EXISTS adidas_store CHARACTER SET utf8mb4"
   mysql -h localhost -u root -p adidas_store -e "source backend/database/schema.sql"
   ```

4. Chạy `npm start` và mở [cửa hàng](http://localhost:3000). Frontend mặc định ở cổng `3000` và backend ở cổng `3001`. Lệnh `node server.js` tại thư mục gốc cũng khởi động cả hai.

Backend khởi tạo hai tài khoản mẫu khi bảng `users` còn trống. Dữ liệu sản phẩm và banner có thể thêm từ giao diện quản trị.

## Chạy riêng từng dịch vụ

Mở hai cửa sổ terminal tại thư mục gốc rồi chạy mỗi lệnh trong một cửa sổ.

```powershell
npm run start:backend
npm run start:frontend
```

Backend đọc `BACKEND_PORT` và `BACKEND_HOST` từ `.env`. Frontend chạy riêng đọc `PORT` và `BACKEND_URL` từ biến môi trường của terminal. Nếu đổi địa chỉ backend, ví dụ sang cổng `4000`, đặt `$env:BACKEND_URL = 'http://127.0.0.1:4000'` trước khi chạy frontend. Khi dùng `npm start`, frontend tự kết nối tới backend vừa khởi động.

Trình duyệt truy cập `/api` và `/uploads` tại cùng địa chỉ với frontend. Backend lưu ảnh tại `backend/uploads/` và phục vụ ảnh theo URL `/uploads/<tên-tệp>`.
