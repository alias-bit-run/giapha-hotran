# Phả đồ toàn họ – mạng quan hệ v2

## Đã bổ sung

Đăng nhập website gia phả và mở **Phả đồ → Toàn họ (v2)**. Đây là cách xem toàn họ theo thế hệ, cùng tồn tại với **Theo dòng dõi** (cây di sản cũ), **Quanh một người**, **Theo thế hệ** và **Danh sách**.

- Mỗi `person.id` chỉ có **một thẻ duy nhất**, dù người đó có nhiều vợ/chồng, nhiều lần kết hôn, con với nhiều người hoặc vừa có cha mẹ ruột/nuôi/giám hộ.
- Đường nối **phối ngẫu** độc lập với đường nối **cha mẹ → con**; không suy đoán hai người kết hôn chỉ vì cùng có con.
- Quan hệ v2 **confirmed** và liên kết dữ liệu cũ được vẽ riêng. Liên kết cũ có nét đứt và nhãn **chưa xác minh**, không được nâng thành quan hệ chắc chắn. Quản trị viên có thể tùy chọn hiển thị các liên kết `proposed` hoặc `disputed` bằng nét đứt khác; thành viên không nhận các bản ghi này từ API.
- Các nhóm ruột/nuôi/giám hộ có kiểu đường riêng; không biến người giám hộ thành cha mẹ ruột.
- Bố trí theo từng đời, toàn bộ thẻ có thể vuốt/cuộn hai chiều; có ô tìm thành viên để căn giữa, nút mở hồ sơ và quay lại đúng chế độ/đúng người đang xem.
- Giới hạn mặc định **750 hồ sơ** để giữ khả năng đáp ứng trình duyệt. Nếu vượt, màn hình thông báo chính xác còn bao nhiêu hồ sơ chưa hiển thị, có nút tải tiếp từng 250 hồ sơ (tối đa 2.000). Danh sách thành viên vẫn có thể xem đầy đủ.
- Chế độ xem chỉ **đọc**, không sửa quan hệ, không thay dữ liệu D1 và không ghi đè hồ sơ. Nếu bảng quan hệ v2 chưa kích hoạt, chế độ này sử dụng liên kết cũ có đánh dấu chưa xác minh.

## Nghiệm thu

Bộ kiểm thử `apps/web/src/family-network.test.mjs` bao gồm: một người hai phối ngẫu, con với từng người, con nuôi và giám hộ, cha/mẹ còn lại không rõ, quan hệ chờ xác minh, không lặp hồ sơ, bố trí ổn định khi xáo trộn dữ liệu, dữ liệu cũ và vòng lặp sai sót. CI còn kiểm tra API thành viên/quản trị, backup, build và ảnh giao diện Chromium/WebKit ở kích thước desktop/mobile.

## Giới hạn hiện có

Mạng toàn họ bố trí **theo thế hệ với các đường nối cong**, không phải thuật toán cây chuẩn cho gia đình đa hôn phối; các đường có thể cắt nhau ở bộ dữ liệu rất phức tạp. Cần kiểm chứng hình ảnh trên dữ liệu thực tế trước khi thay cây cũ làm chế độ mặc định.

Không tự thực hiện di chuyển dữ liệu D1 thật. Phần quyền riêng tư theo trường thông tin/người còn sống, xác thực hai bước, sao lưu offsite, nhập GEDCOM và gộp hồ sơ trùng vẫn chưa hoàn thiện và tiếp tục theo dõi ở Issue #7.
