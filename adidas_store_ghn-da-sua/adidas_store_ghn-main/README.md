# Adidas Vietnam Store

Website bán giày Adidas với danh mục sản phẩm, giỏ hàng, đặt hàng COD qua Giao Hàng Nhanh (GHN) và trang quản trị. Giao diện dùng HTML, CSS, Tailwind CSS và JavaScript. Backend dùng Node.js, Express và MySQL.

## Website hoạt động như thế nào

- **Mua hàng.** Khách xem và lọc sản phẩm, chọn size và màu theo tồn kho, thêm vào giỏ, áp mã giảm giá và nhập địa chỉ nhận hàng. Giỏ hàng được lưu trong trình duyệt bằng `localStorage`.
- **Tài khoản.** Người dùng có thể hiện hoặc ẩn mật khẩu khi đăng nhập và đăng ký. Liên kết **Quên mật khẩu?** gửi mã 8 chữ số qua email để tạo mật khẩu mới.
- **Đặt hàng và giao hàng.** Máy chủ tự tính giá, phí ship và giảm giá, lưu đơn, trừ tồn kho rồi yêu cầu GHN tạo vận đơn COD và gửi hóa đơn qua Gmail. Khách tra cứu bằng mã đơn hàng hoặc mã vận đơn, người đã đăng nhập xem và hủy được đơn của mình khi hàng chưa giao đi.
- **Quản trị.** Tài khoản có vai trò `admin` dùng JWT để truy cập API quản trị sản phẩm, biến thể, tồn kho, banner, tài khoản và đơn hàng. Trang quản trị có thống kê, cập nhật trạng thái giao hàng theo đúng thứ tự (hủy hoặc hoàn hàng thì cộng lại kho), tạo lại vận đơn bị lỗi, gửi lại hóa đơn và xuất CSV.

```mermaid
flowchart LR
    Browser[Trình duyệt] --> Frontend[Frontend Node.js cổng 3000]
    Frontend -->|/api và /uploads| Backend[Express API cổng 3001]
    Backend --> MySQL[(MySQL)]
    Backend --> GHN[Giao Hàng Nhanh API]
    Backend --> SMTP[Gmail SMTP]
```

Khi chạy trên máy cá nhân, trình duyệt gửi các yêu cầu `/api` và `/uploads` tới cùng địa chỉ frontend. Frontend chuyển tiếp chúng đến backend. Ảnh upload được lưu trong `backend/uploads/` và hiển thị qua URL `/uploads/<tên-tệp>`.

## Chạy trên máy cá nhân

Cần **Node.js 20 trở lên**, npm và MySQL đang chạy. Thực hiện các lệnh tại thư mục gốc, nơi có `package.json` và `package-lock.json`.

### 1. Cài thư viện và tạo cấu hình

```bash
npm ci
```

Tạo `.env` từ [.env.example](.env.example) nếu chưa có. Dùng `Copy-Item .env.example .env` trong PowerShell hoặc `cp .env.example .env` trong Bash.

| Biến môi trường | Dùng để cấu hình |
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Kết nối MySQL. Database mặc định là `adidas_store`. |
| `JWT_SECRET` | Bắt buộc. Khóa ký token đăng nhập. Dùng chuỗi ngẫu nhiên riêng cho mỗi môi trường. |
| `SEED_ADMIN_PASSWORD` | Mật khẩu cho `admin@adidas.vn`, chỉ dùng khi bảng `users` còn trống. |
| `PORT`, `BACKEND_HOST`, `BACKEND_PORT` | Frontend mặc định dùng cổng `3000`, backend nghe ở `127.0.0.1:3001`. |
| `GHN_API_URL`, `GHN_TOKEN`, `GHN_SHOP_ID` | Địa chỉ API, tài khoản và cửa hàng GHN. `.env.example` dùng môi trường thử nghiệm của GHN. |
| `SMTP_USER`, `SMTP_PASS` | Địa chỉ Gmail và mật khẩu ứng dụng để gửi hóa đơn và mã đặt lại mật khẩu. |

Có thể tạo `JWT_SECRET` bằng `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. GitHub chỉ cần file mẫu `.env.example`. Giữ `.env` chứa mật khẩu và token trên máy chạy ứng dụng.

### 2. Khởi tạo MySQL

Với database mới, dùng tài khoản MySQL có quyền tạo database và bảng. Nếu `DB_NAME` khác mặc định, đổi tên database trong hai lệnh sau. Nếu đã có database của dự án, dùng cấu hình và dữ liệu hiện có.

```bash
mysql -h localhost -u root -p -e "CREATE DATABASE IF NOT EXISTS adidas_store CHARACTER SET utf8mb4"
mysql -h localhost -u root -p adidas_store -e "source backend/database/schema.sql"
```

Schema tạo bảng và mã giảm giá mẫu. Thêm sản phẩm, ảnh và banner từ trang quản trị. Khi bảng `users` trống, backend tạo tài khoản quản trị `admin@adidas.vn` bằng mật khẩu `SEED_ADMIN_PASSWORD`. Khách hàng tự đăng ký.

Với database đã tạo từ bản cũ, không cần chạy lại file SQL: backend tự thêm các cột và bảng còn thiếu khi khởi động, không xóa dữ liệu. Nên sao lưu database trước. Đổi mật khẩu một tài khoản bằng lệnh sau.

```bash
node backend/scripts/set-password.js admin@adidas.vn
```

Chức năng quên mật khẩu cần `SMTP_USER` và `SMTP_PASS`. Mã có hiệu lực 10 phút. Tài khoản `admin@adidas.vn` không nhận mã qua email.

### 3. Mở cửa hàng

```bash
npm start
```

Lệnh này khởi động cả frontend và backend. Mở [cửa hàng trên cổng 3000](http://localhost:3000). Bạn có thể kiểm tra kết nối từ giao diện đến MySQL bằng cách mở [API sản phẩm](http://localhost:3000/api/products). Kết quả `[]` là bình thường khi chưa có sản phẩm.

Để chạy riêng, mở hai terminal tại thư mục gốc. Chạy `npm run start:backend` ở terminal thứ nhất và `npm run start:frontend` ở terminal thứ hai. Với frontend chạy riêng, đặt `PORT` và `BACKEND_URL` trong terminal nếu dùng cổng khác mặc định. Ví dụ với PowerShell và backend ở cổng `4000`.

```powershell
$env:BACKEND_URL = 'http://127.0.0.1:4000'
npm run start:frontend
```

### Thử giao hàng và hóa đơn

Danh mục và quản trị có thể chạy với MySQL trước khi cấu hình GHN và Gmail. Để thử chọn địa chỉ, tính phí và tạo vận đơn, điền `GHN_TOKEN` và `GHN_SHOP_ID` của môi trường thử nghiệm. Khi GHN không phản hồi, phí ship lấy theo bảng dự phòng và đơn ở trạng thái "Chờ tạo vận đơn" để quản trị viên tạo lại. `SENT` và `FAILED` là trạng thái gửi hóa đơn qua Gmail SMTP.

## Cấu trúc mã nguồn

| Đường dẫn | Nội dung |
| --- | --- |
| [`server.js`](server.js) | Khởi động backend rồi kết nối frontend với backend. |
| [`frontend/public/`](frontend/public/) | Giao diện và JavaScript cho danh mục, giỏ hàng, đặt hàng, tài khoản và quản trị. |
| [`backend/routes/`](backend/routes/) | Các nhóm API danh mục, xác thực, đơn hàng, GHN và quản trị. |
| [`backend/controllers/`](backend/controllers/) | Xử lý tài khoản, sản phẩm, đơn hàng và tồn kho. |
| [`backend/services/`](backend/services/) | Tích hợp GHN và gửi email qua Nodemailer. |
| [`backend/database/schema.sql`](backend/database/schema.sql) | Schema MySQL và mã giảm giá mẫu. |
| [`backend/uploads/`](backend/uploads/) | Ảnh sản phẩm và banner lưu trên máy chủ. |

## Triển khai trên VPS

Cửa hàng dùng MySQL riêng trên VPS và có thể chạy cùng ứng dụng IoT dùng SQLite. Cài thư viện ở thư mục gốc, tạo `.env` trên VPS và chạy `backend/server.js` bằng systemd. Cấu hình Nginx phục vụ `frontend/public/` và chuyển tiếp `/api/` cùng `/uploads/` tới cổng nội bộ của backend. Trước khi nhận đơn thật, cấu hình HTTPS, đặt `X-Forwarded-For` trong Nginx, đổi mật khẩu quản trị và kiểm thử quyền truy cập cùng luồng thanh toán COD.
