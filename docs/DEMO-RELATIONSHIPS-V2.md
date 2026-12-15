# Nâng cấp quan hệ v2 trên dữ liệu thử đã được chủ dự án cho phép

**Phạm vi được phép:** dữ liệu của website hiện tại `https://giapha-hotran.hotran.workers.dev` được chủ dự án xác nhận là **dữ liệu chạy thử, được phép ghi đè**. Quyền này không có nghĩa được vô hiệu hóa quyền quản trị, xóa tài khoản, chia sẻ dữ liệu hoặc tự chạy migration chưa kiểm tra.

## Trạng thái

- Có mã nguồn cho luồng nâng cấp tại **An toàn dữ liệu → Quan hệ v2 (dữ liệu thử)**.
- Worker chỉ hiển thị chức năng nếu ba biến trong `wrangler.jsonc` khớp `APP_ENV=demo`, `RELATIONSHIP_V2_DEMO_MODE=enabled` và **đúng** `RELATIONSHIP_V2_DEMO_ORIGIN=https://giapha-hotran.hotran.workers.dev`.
- Chỉ quản trị viên đã đăng nhập, đã đổi mật khẩu bắt buộc và xác nhận lại mật khẩu mới có thể thực hiện. Bảo vệ Origin khác nguồn vẫn hoạt động.
- **Không tự nâng cấp khi deploy hoặc xem trang.** Khi quản trị viên chọn nâng cấp, máy chủ kiểm tra phiên bản dữ liệu và mã kiểm tra snapshot trước khi ghi.
- Lần nâng cấp đầu tiên ghi checkpoint **nội dung** trong D1 cùng giao dịch với việc tạo bảng mới, rồi tạo liên kết đề xuất từ dữ liệu cũ theo lô. Giữ nguyên `people`, `users`, `sessions`; không tự xác định cha mẹ ruột/nuôi, không tạo hồ sơ giả. Lần gọi tiếp theo có thể nhập bổ sung mà không tạo liên kết trùng.
- Sau khi bảng v2 có mặt và revision triggers được cài, biểu mẫu quản trị cho phép khai báo nhiều phối ngẫu và nhiều nhóm cha/mẹ có nguồn, xét duyệt trạng thái và xem sơ đồ theo người được chọn.

## Thao tác trên website đang chạy thử

1. Kiểm tra trong GitHub rằng mã phiên bản mới đã merge và website Cloudflare đã nhận bản deploy mới.
2. Đăng nhập bằng tài khoản **quản trị** hiện tại.
3. Vào **An toàn dữ liệu**, xuất một bản sao **mã hóa** và giữ ở thiết bị độc lập. Bản checkpoint tự tạo bên trong D1 không thay thế bản sao ngoài D1.
4. Mở tab **Quan hệ v2 (dữ liệu thử)**, xem số hồ sơ, cặp phối ngẫu, nhóm cha/mẹ và cảnh báo cần kiểm chứng.
5. Nhập mật khẩu quản trị và xác nhận đúng `NANG CAP DU LIEU THU`, nhấn **Tạo bản khôi phục và nâng cấp D1 chạy thử**.
6. Kiểm tra kết quả, xem các liên kết cũ ở trạng thái đề xuất; chỉ xác minh theo tư liệu và kiểm tra các chức năng gia phả khác.

Nếu quyền quản trị Cloudflare chưa được kết nối với phiên ChatGPT này, ChatGPT **không thể khẳng định đã chạy bước 5 trên website thực tế**. Code/PR/CI đạt không đồng nghĩa D1 đã được nâng cấp.

## Điều kiện bảo vệ

- Khi mã kiểm tra dữ liệu thay đổi giữa xem trước và ghi, hệ thống từ chối; quản trị viên phải xem lại.
- Khi bản sao trình duyệt vượt giới hạn an toàn 8 MB, hệ thống từ chối nâng cấp: phải có phương án xuất/khôi phục D1 lớn hơn.
- Migration chỉ **bổ sung** bảng, liên kết và nhật ký. Chức năng xóa/ghi đè toàn bộ hồ sơ thử và chức năng ghép phả đồ v2 vào phả đồ chính là việc riêng; không tự xóa hồ sơ chỉ vì chủ dự án cho phép ghi đè.
- Không chạy `cloudflare/demo-d1.sql` trên D1 website hiện tại để tránh xóa cấu hình đăng nhập và các bản chỉnh sửa.
- Chưa có backup tự động ngoài D1 hoặc Cloudflare staging được xác nhận; giữ ghi chú này cho đến khi hoàn thành thực tế.

Theo dõi: Issue #7 của repository `alias-bit-run/giapha-hotran`.
