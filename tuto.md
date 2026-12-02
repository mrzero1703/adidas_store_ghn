# Các chức năng của trang web ADIDAS VIETNAM

## 1. Cửa hàng và hiển thị sản phẩm

- Hiển thị danh sách sản phẩm giày Adidas lấy từ cơ sở dữ liệu MySQL.
- Hiển thị thông tin sản phẩm: tên, danh mục, mô tả, hình ảnh, giá gốc, giá khuyến mãi và tồn kho.
- Hiển thị slider/banner khuyến mãi, có nút chuyển trước/sau và chuyển tự động.
- Tìm kiếm sản phẩm theo tên hoặc từ khóa.
- Lọc sản phẩm theo danh mục, size EU và mức giá tối đa.
- Sắp xếp sản phẩm theo mới nhất, giá tăng dần, giá giảm dần hoặc đang khuyến mãi.
- Chọn size và màu sắc tương ứng với từng biến thể sản phẩm.
- Kiểm tra tình trạng còn hàng hoặc hết hàng của từng size.
- Xem chi tiết sản phẩm trong cửa sổ popup, gồm kích thước đóng gói và khối lượng tính phí vận chuyển.

## 2. Giỏ hàng

- Thêm sản phẩm và size đã chọn vào giỏ hàng.
- Tăng hoặc giảm số lượng sản phẩm trong giỏ hàng.
- Tự động xóa sản phẩm khỏi giỏ khi số lượng giảm về 0.
- Không cho thêm vượt quá số lượng tồn kho của size tương ứng.
- Tính tạm tính, giảm giá, phí vận chuyển và tổng thanh toán theo thời gian thực.
- Lưu giỏ hàng riêng cho từng tài khoản bằng `localStorage`.
- Khi chuyển tài khoản hoặc đăng xuất, giỏ hàng của tài khoản cũ không còn hiển thị ở tài khoản mới.
- Tự động xóa giỏ hàng sau khi đặt hàng thành công.

## 3. Mã giảm giá

- Tải danh sách mã giảm giá đang áp dụng từ máy chủ.
- Nhập hoặc sử dụng mã giảm giá nhanh.
- Hỗ trợ mã giảm giá theo phần trăm hoặc số tiền cố định.
- Hỗ trợ mã giảm phí vận chuyển và mã giảm giá đơn hàng.
- Kiểm tra và giới hạn tối đa một mã cho mỗi loại giảm giá trong một đơn hàng.
- Cho phép hủy mã giảm giá đã áp dụng.
- Tính lại tổng tiền sau khi thay đổi mã hoặc giỏ hàng.

## 4. Địa chỉ và phí vận chuyển GHN

- Lấy danh sách Tỉnh/Thành, Quận/Huyện và Phường/Xã từ API Giao Hàng Nhanh.
- Chọn địa chỉ nhận hàng theo 3 cấp địa chính.
- Tự động tải Quận/Huyện sau khi chọn Tỉnh/Thành.
- Tự động tải Phường/Xã sau khi chọn Quận/Huyện.
- Tính cân nặng thực tế và cân nặng quy đổi theo kích thước đóng gói.
- Gọi API GHN để tính phí vận chuyển theo địa chỉ và thông tin kiện hàng.
- Hỗ trợ chế độ mô phỏng khi GHN ngoại tuyến để tiếp tục kiểm thử đặt hàng.
- Cung cấp chức năng điền địa chỉ thử nghiệm để kiểm tra quy trình đặt hàng.

## 5. Đặt hàng và tạo vận đơn

- Kiểm tra giỏ hàng và bắt buộc nhập đầy đủ thông tin người nhận.
- Gửi yêu cầu đặt hàng kèm danh sách sản phẩm, địa chỉ và mã giảm giá.
- Sử dụng transaction để bảo toàn tính toàn vẹn dữ liệu đặt hàng.
- Trừ tồn kho sau khi tạo đơn hàng thành công.
- Lưu thông tin đơn hàng và chi tiết từng sản phẩm trong MySQL.
- Tạo mã đơn hàng nội bộ và mã vận đơn GHN.
- Lưu thông tin vận chuyển, địa chỉ giao hàng và trạng thái vận đơn.
- Hiển thị popup xác nhận sau khi đặt hàng thành công.
- Cho phép mở trực tiếp trang tra cứu hoặc hộp thư hóa đơn từ popup.

## 6. Hóa đơn điện tử và hộp thư

- Tự động tạo hóa đơn HTML sau khi đặt hàng thành công.
- Gửi hóa đơn qua Gmail bằng Nodemailer SMTP.
- Ghi trạng thái gửi Email là `SENT` hoặc `FAILED`.
- Lưu bản sao hóa đơn trong hộp thư của tài khoản trên trình duyệt.
- Hiển thị mã đơn hàng, mã vận đơn, người nhận, địa chỉ, sản phẩm và tổng tiền.
- Lưu hộp thư riêng theo từng tài khoản để tài khoản khác không nhìn thấy hóa đơn của nhau.
- Cập nhật badge số lượng hóa đơn trên thanh điều hướng.

## 7. Tra cứu vận đơn GHN

- Cho phép tra cứu bằng mã đơn hàng hoặc mã vận đơn GHN.
- Hiển thị trạng thái vận chuyển hiện tại.
- Hiển thị các giai đoạn: đã đặt hàng, đã tạo vận đơn, đang giao hàng và hoàn thành.
- Hiển thị người nhận, địa chỉ giao hàng, mã đơn hàng và tổng tiền COD.
- Cho phép tra cứu công khai bằng mã mà không yêu cầu quyền quản trị.

## 8. Đăng ký, đăng nhập và phân quyền

- Đăng ký tài khoản khách hàng mới.
- Kiểm tra Email đã tồn tại trước khi đăng ký.
- Mã hóa mật khẩu bằng Bcrypt.
- Đăng nhập bằng Email và mật khẩu.
- Cấp JWT token với thời hạn sử dụng 24 giờ.
- Phân quyền hai vai trò: `customer` và `admin`.
- Cập nhật họ tên và số điện thoại trong hồ sơ người dùng.
- Đăng xuất và xóa token cùng thông tin phiên đăng nhập trên trình duyệt.
- Chặn truy cập API quản trị đối với người dùng không phải Admin bằng HTTP 403.
- Cung cấp tài khoản Admin và tài khoản khách hàng để kiểm thử nhanh.

## 9. Quản trị sản phẩm

- Hiển thị danh sách sản phẩm trong khu vực quản trị.
- Thêm sản phẩm mới kèm hình ảnh tải lên.
- Cập nhật thông tin sản phẩm: tên, danh mục, mô tả, giá gốc, giá bán và kích thước đóng gói.
- Xóa sản phẩm khỏi cửa hàng.
- Quản lý biến thể theo size EU, màu sắc và số lượng tồn kho.
- Cập nhật tồn kho cho từng biến thể.
- Xem trước hình ảnh sản phẩm trước khi lưu.

## 10. Quản trị slider và banner

- Tải danh sách slider đang hoạt động.
- Thêm banner mới kèm tiêu đề, mô tả và hình ảnh.
- Xóa slider/banner khỏi hệ thống.
- Hiển thị banner đã kích hoạt trong slider trang chủ.

## 11. Quản trị đơn hàng

- Chỉ tài khoản Admin mới được xem danh sách tất cả đơn hàng.
- Hiển thị mã đơn hàng, mã GHN, thông tin khách hàng, địa chỉ, tổng tiền và trạng thái.
- Hiển thị chi tiết sản phẩm trong từng đơn hàng.
- Cập nhật trạng thái giao vận từ giao diện quản trị.
- Đồng bộ trạng thái đơn hàng nội bộ khi trạng thái GHN chuyển sang `Delivered`.
- Gửi lại Email hóa đơn cho khách hàng.
- Hiển thị trạng thái gửi Email mới nhất cho từng đơn.
- Mở tem nhãn vận chuyển và xem thông tin vận đơn.

## 12. Quản trị tài khoản

- Admin xem danh sách tài khoản đã đăng ký.
- Hiển thị họ tên, Email, số điện thoại, vai trò và ngày tạo tài khoản.
- Tự động khởi tạo tài khoản Admin và tài khoản khách hàng mẫu nếu bảng người dùng trống.

## 13. Thống kê và xuất báo cáo

- Hiển thị tổng doanh thu từ đơn hàng.
- Hiển thị tổng số đơn hàng.
- Tổng hợp dữ liệu đơn hàng theo trạng thái hoặc trạng thái vận chuyển.
- Tải dữ liệu đơn hàng từ MySQL để đối soát.
- Xuất danh sách đơn hàng ra file CSV để mở bằng Excel.
- Ghi nhận mã vận đơn GHN, thông tin người nhận, địa chỉ, chi phí và ngày tạo trong báo cáo.

## 14. Cơ chế bảo vệ và an toàn dữ liệu

- Mã hóa mật khẩu người dùng bằng Bcrypt.
- Xác thực API quản trị bằng JWT.
- Kiểm tra role `admin` trước khi thực hiện tác vụ quản trị.
- Sử dụng tham số truy vấn SQL để hạn chế SQL injection.
- Sử dụng transaction khi tạo đơn hàng để trừ kho và lưu dữ liệu nhất quán.
- Bảo toàn lịch sử giá, tên sản phẩm, size và màu trong chi tiết đơn hàng.
- Tách dữ liệu giỏ hàng và hộp thư theo tài khoản người dùng trong trình duyệt.
