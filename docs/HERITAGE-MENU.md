# Menu Icon Long–Phượng

Triển khai từ bảng đề xuất được chủ sở hữu chấp thuận: icon nét vàng trên ô đỏ sẫm bo góc, viền vàng mảnh, mục đang chọn chuyển sang ô vàng với nét nâu đậm để dễ đọc. Dùng SVG nội tuyến, không dùng ảnh chụp hoặc font icon từ bên ngoài. Giữ chữ tiếng Việt bên cạnh/dưới biểu tượng, không bắt người dùng đoán nghĩa chỉ bằng hình.

## Vị trí sử dụng

- Menu trang công khai: Trang chủ (nhà thờ/từ đường), Về dòng họ (cây), Sự kiện (lịch), Tin tức (cuộn thư), Ký ức & Phả ký (sách), Liên hệ (phong bì).
- Menu nội bộ: bộ icon tương ứng cho các mục hiện có. Phả đồ dùng nút liên kết thế hệ; Hòm thư dùng khay thư để khác Liên hệ; An toàn dữ liệu dùng khiên đánh dấu; Quản trị viên dùng khiên bánh răng; Website dòng họ dùng thanh tùy chỉnh.
- Thanh công cụ: Hòm thư dùng khay thư, Tài khoản dùng hình người. Tên, email, quyền, số thư chưa đọc, đổi mật khẩu và đăng xuất vẫn dùng logic đã có.

## Điện thoại

Trang công khai: bốn mục đầu và **Khác**; Khác mở Phả ký và Liên hệ. Khu vực thành viên: Tổng quan, Phả đồ, Thành viên, Sự kiện, Khác. Khác mở menu đầy đủ đã lọc theo quyền tài khoản.

Cỡ chữ lớn hoặc màn hình rất hẹp tự xuống hàng, thay vì thu nhỏ chữ/vùng bấm hay đẩy nút Khác ra ngoài màn hình. Ô icon tối thiểu 44px. Nút Khác hỗ trợ Tab/Enter, Escape trả tiêu điểm về nút, đóng khi chọn mục/bấm ngoài/rời vùng điều hướng/chuyển sang desktop. Các thao tác đổi mật khẩu và đăng xuất trong sidebar vẫn bấm được. Đây là disclosure navigation, không dùng role=menu cho điều hướng trang thông thường.

Ảnh đề xuất có mục Cây phả hệ trong ví dụ chung; bản triển khai không vì vậy mà đưa sơ đồ nội bộ ra trang khách. Phả đồ chỉ có trong khu vực được đăng nhập và cấp quyền như trước.

## Bảo toàn

Không đổi API, cấu trúc D1, nội dung hồ sơ, tài khoản, liên kết gia phả, quy tắc hậu duệ họ Trần, sao lưu/phục hồi hoặc những mục chưa hoàn thành trong Issue #7. Không tạo mục bấm giả để đủ số lượng icon của hình minh họa.

`HeritageIcon.jsx` là nguồn SVG chung; `HeritageNavigation.jsx` xử lý điều hướng gọn và trạng thái; `heritage-menu.css` chứa kiểu dáng có phạm vi, ghi đè rõ các quy tắc !important cũ chỉ trong menu. `scripts/integrate-heritage-menu.mjs` là công cụ tích hợp một lần có kiểm tra anchor; sau tích hợp không cần chạy khi build/deploy.

## Kiểm thử

`node --test scripts/menu-icons.test.mjs` kiểm tra toàn bộ SVG, an toàn render và phạm vi.
`node scripts/menu-icons-browser-test.mjs` dùng Chromium/WebKit với Worker/D1 local riêng: khách, xem trước, quản trị, thành viên, 320–1440px, chữ 14/22/32px, trạng thái chọn, vùng bấm, dải menu, keyboard/touch/resize và phân quyền.
Chạy lại các bài liên lạc, thanh công cụ, an toàn dữ liệu, mobile công khai và nhãn phả đồ. Kiểm tra deployment chỉ GET/HEAD và điều hướng công khai, chặn yêu cầu ghi. Không thử CRUD trên dữ liệu chính. WebKit mô phỏng không thay thế nghiệm thu trên iPhone vật lý hoặc trình đọc màn hình thật.
