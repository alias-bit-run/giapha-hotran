# Hệ thống liên lạc dòng họ

## Sử dụng

- Khách mở **Liên hệ**: họ tên, email, điện thoại, tiêu đề, phân loại, lời nhắn và tối đa 3 tệp.
- Quản trị mở **Hòm thư**: tìm kiếm, lọc, phân trang 25 thư, chọn thư, xóa có xác nhận, đã đọc/chưa đọc. Tự làm mới 30 giây khi trang đang hiển thị.
- **Xử lý / Trả lời**: xem đầy đủ nội dung, tải tệp, xem trước ảnh, trạng thái Chưa xử lý / Đang xử lý / Đã xử lý và ghi chú nội bộ. Thay đổi đồng thời được kiểm tra bằng phiên bản; bản cũ không ghi đè bản mới.
- **Soạn phản hồi email** mở ứng dụng email với đúng người nhận, tiêu đề và nội dung đã soạn. Người quản trị nhấn gửi trong ứng dụng đó. Website không tự gửi email và chưa cấu hình dịch vụ gửi thư.
- **Thông tin & sao lưu**: tên Ban liên lạc, email, điện thoại, địa chỉ, thời gian liên hệ; các thông tin này công khai trên trang Liên hệ.

## Sao lưu và khôi phục

Sao lưu hòm thư là tệp JSON riêng `giapha-contacts-v1`, gồm `public_messages`, `contact_meta`, `contact_files`, `contact_directory`. Nó bao gồm dữ liệu cũ, tệp đính kèm và ghi chú. Không thay thế bản sao gia phả hoặc bản D1 SQL đầy đủ; không chứa tài khoản/mật khẩu.

Khôi phục: chọn tệp → kiểm tra và xem số lượng → nhập mật khẩu quản trị → xác nhận thay thế. Trước khi ghi đè, trình duyệt tải bản hiện tại và máy chủ lưu một bản dự phòng trong cùng giao dịch. Giữ 3 bản dự phòng gần nhất; có nút tải về. Nếu bất kỳ lệnh SQL thất bại, toàn bộ giao dịch quay lại trạng thái trước. Nếu hòm thư thay đổi sau khi xem trước, hệ thống yêu cầu kiểm tra lại thay vì ghi đè dữ liệu mới.

Giới hạn tệp sao lưu 1,6 MB. Khi lớn hơn, hệ thống từ chối rõ ràng, không xuất một bản thiếu dữ liệu; quản trị cần dùng bản xuất D1 SQL. Khôi phục hòm thư không chạm tới `users`, `sessions`, `people`, bài viết hoặc phả đồ. Bản sao gia phả JSON cũ vẫn dùng API cũ, không xóa hòm thư.

## Dữ liệu và triển khai

Worker mới `cloudflare/contact-worker.mjs` giữ nguyên Worker cũ cho mọi API không thuộc liên lạc. Nâng cấp cộng thêm 5 bảng phụ và trigger phiên bản khi tính năng được sử dụng lần đầu; không DROP bảng, không nhập lại demo, không đổi tài khoản. `public_messages` giữ nguyên cấu trúc và thư đã có. Chỉ các lệnh xóa/khôi phục mà quản trị xác nhận mới xóa thư.

`scripts/integrate-contact-center.mjs` là công cụ tích hợp một lần có kiểm tra; hai tệp `main.jsx` và `wrangler.jsonc` đã được tích hợp vào mã nguồn. Quản trị không cần chạy script này. Quy trình GitHub Actions hiện chỉ đọc mã nguồn, chạy kiểm thử, build và tạo bằng chứng kiểm thử; không tự sửa hoặc đẩy code. Cloudflare tiếp tục triển khai từ nhánh `main` theo cấu hình đang có.

## Bảo mật và giới hạn

- Xác thực phiên hiện tại và quyền admin cho dữ liệu hòm thư, ghi chú, tệp, cấu hình và sao lưu.
- Kiểm tra Origin cho thao tác ghi; kiểm tra loại/kích thước JSON theo luồng; tối đa 8 lần gửi/15 phút/IP và trường honeypot.
- JPG, PNG, WebP, PDF: kiểm tra dấu hiệu định dạng trong byte và MIME; chặn SVG/HTML/tên đường dẫn; 250 KB/tệp, tối đa 3 tệp/lời nhắn. Ảnh lớn được thu nhỏ trên trình duyệt; PDF cần sẵn dưới giới hạn. Không hỗ trợ video.
- Chưa có dịch vụ quét virus. Không coi việc kiểm tra định dạng là xác nhận tệp an toàn; chỉ mở tệp từ nguồn tin cậy. PDF tải xuống, không nhúng vào trang.
- Tệp chỉ tải qua API admin, `nosniff`, `no-store`, `attachment` và CSP sandbox. Không có URL tệp công khai.
- Dùng D1 đang có, không thêm R2 hay dịch vụ yêu cầu thanh toán. Giới hạn tổng tệp hoạt động 20 MB (dữ liệu thô), không hứa lưu trữ không giới hạn.
- Thao tác xóa/status/ghi chú/cấu hình/khôi phục ghi nhật ký; không ghi mật khẩu hoặc nội dung ghi chú vào log máy chủ.

## Kiểm thử

`node --test cloudflare/contact.test.mjs`: tính năng mới, dữ liệu cũ, phân quyền, CSRF, tệp giả mạo/quá lớn, xung đột ghi, xuất/nhập, bản dự phòng và rollback khi cố ý gây lỗi SQL.

CI còn chạy kiểm thử API cũ, âm lịch, build Vite, runtime workerd với D1 local và Playwright Chromium (desktop, 360/390/768px và chữ lớn). Các thao tác gửi, sửa, xóa và phục hồi chỉ dùng dữ liệu mô phỏng trong runner.

Sau cập nhật nhánh main, CI kiểm tra các URL công khai của production bằng GET và xác nhận người chưa đăng nhập không đọc được hòm thư/bản sao. Nó không tạo tài khoản, gửi lời nhắn hoặc phục hồi dữ liệu thật. Lần đọc tính năng mới đầu tiên có thể khởi tạo các bảng phụ như mô tả ở trên.

Kết quả và ảnh kiểm thử nằm trong artifact `contact-center-test-evidence` của GitHub Actions (giữ 7 ngày). Kiểm thử kích thước điện thoại bằng Chromium không thay thế nghiệm thu trên iPhone Safari thật.
