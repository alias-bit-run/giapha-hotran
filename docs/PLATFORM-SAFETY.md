# Nền tảng an toàn dữ liệu — đợt 1

## Phạm vi của bản nâng cấp

Mục **An toàn dữ liệu** dành cho quản trị viên gồm sao lưu mã hóa, khôi phục có xem trước và mật khẩu xác nhận, thùng rác hồ sơ, lịch sử sửa/hoàn tác, và danh sách cần rà soát. Đây là đợt đầu của lộ trình đã được duyệt, không phải tuyên bố hoàn thành toàn bộ dự án.

Giữ thiết kế Long–Phượng, tài khoản và dữ liệu hiện có. Worker `safety-worker.mjs` bao ngoài `contact-worker.mjs`; các API không thuộc phạm vi nâng cấp vẫn dùng triển khai trước. Không nhập lại dữ liệu demo lên production.

## Dùng giao diện

**Quản trị → An toàn dữ liệu**. Nút sao lưu cũ trong cấu hình website cũng mở màn hình này.

### Sao lưu

Nhập mật khẩu quản trị hiện tại, chọn mật khẩu bảo vệ bản sao riêng (ít nhất 16 ký tự) và nhập lại. Máy chủ xác thực quản trị, tạo ảnh chụp dữ liệu nhất quán. Trình duyệt mã hóa bằng AES-256-GCM, khóa dẫn xuất PBKDF2-SHA256 với muối ngẫu nhiên; mật khẩu bảo vệ không gửi lên máy chủ. Tệp tải về có đuôi `.gpbackup`.

Bản hiện tại bao gồm các bảng đã hỗ trợ: cấu hình, hồ sơ, sự kiện, bài viết, album/ảnh, diễn đàn, câu chuyện gửi duyệt, hòm thư/tệp/ghi chú/Ban liên lạc, tài khoản, yêu cầu gia nhập, nhật ký và lịch sử hồ sơ. Không chứa phiên đăng nhập, bộ đếm chống lạm dụng hoặc các bản dự phòng nội bộ. Không phải bản xuất SQL toàn bộ D1. Nếu gặp bảng mới chưa hỗ trợ, hệ thống từ chối thay vì lặng lẽ bỏ sót.

Mật khẩu tài khoản trong bản sao là mã băm đang lưu, không phải mật khẩu đọc được. Tuy vậy bản sao vẫn chứa dữ liệu nhạy cảm: không đưa lên GitHub công khai hoặc gửi kèm mật khẩu trong cùng kênh. Mất mật khẩu bảo vệ thì không thể mở tệp. Người dùng phải kiểm tra tệp tải về; thông báo tạo tệp thành công không chứng minh đã lưu ở thiết bị hay ngoài hệ thống.

Giới hạn **8 MB dữ liệu gốc / 50.000 dòng**, tệp mã hóa tối đa khoảng 11 MB. Dữ liệu lớn hơn cần quy trình xuất D1 SQL riêng. Hệ thống không xuất một bản thiếu dữ liệu để vừa giới hạn.

### Khôi phục nội dung

Chọn `.gpbackup`, nhập mật khẩu mở tệp, nhấn **Kiểm tra bản sao**. Đọc số lượng/phạm vi, nhập lại mật khẩu quản trị, gõ `KHOI PHUC` và đánh dấu xác nhận.

Khôi phục trực tuyến chỉ thay thế các bảng nội dung có trong tệp. **Giữ nguyên users, membership_requests, sessions, rate_limits, activity_logs, safety_person_history và safety_events.** Tài khoản trong bản sao phục vụ lưu trữ độc lập; chưa có quy trình khôi phục tài khoản sang một hệ thống mới trong giao diện này.

Bản JSON gia phả cũ `giapha-d1-v1` vẫn đọc được. Nó chỉ phục hồi bảy bảng gia phả/ảnh và đặt lại danh sách thùng rác theo phạm vi tệp cũ, không xóa hòm thư hoặc diễn đàn. Xem trước hiển thị rõ phạm vi; không coi tệp cũ là bản toàn bộ hệ thống.

Máy chủ so sánh phiên bản nội dung lúc xem trước và lúc xác nhận. Trước khi thay thế, lưu bản nội dung hiện tại trong **cùng giao dịch** với khôi phục. Mọi lỗi SQL/khóa ngoại/xung đột làm giao dịch hoàn tác toàn bộ. Giữ ba bản dự phòng gần nhất, có thể tải lại dưới dạng mã hóa qua lựa chọn Nguồn sao lưu. Đây là dự phòng cùng D1, không phải sao lưu ngoài hệ thống.

Giới hạn số câu lệnh được kiểm tra trước khi khôi phục để không vượt ngân sách D1 Free. Tệp quá lớn/phức tạp sẽ bị từ chối rõ ràng, chưa ghi dữ liệu.

### Thùng rác và lịch sử

**Đưa vào thùng rác** thay cho xóa hồ sơ vĩnh viễn. Hồ sơ ẩn khỏi dữ liệu gia phả hoạt động; bản ghi, cha mẹ, phối ngẫu và các liên kết gốc vẫn giữ nguyên. Khi sửa hồ sơ người thân, liên kết tới hồ sơ đang lưu trữ không bị tự xóa vì không xuất hiện trong ô chọn.

Khôi phục từ Thùng rác. Chưa có xóa vĩnh viễn hoặc tự dọn theo thời gian.

Lịch sử ghi các lần thêm/sửa kể từ khi triển khai, gồm người thực hiện và các trường thay đổi. Không dựng lại lịch sử trước bản nâng cấp. Hoàn tác chỉ áp dụng cho lần sửa khi nội dung hiện tại còn khớp trạng thái sau lần sửa đó; nếu đã khác thì từ chối để không ghi đè thông tin mới. Trạng thái sửa dùng `recordVersion`, vì vậy trang cũ phải tải lại trước khi ghi.

### Cần rà soát

Phát hiện vòng lặp tổ tiên, tự gán cha/mẹ hoặc phối ngẫu, liên kết hỏng, dữ liệu cha mẹ sai cấu trúc, họ tên trống, số đời đáng nghi, năm sinh/mất cần xác minh, gợi ý trùng họ tên và năm sinh. Chỉ cảnh báo chênh tuổi bất thường; không tự suy đoán quan hệ nuôi dưỡng hoặc sửa tư liệu lịch sử. Không tự gộp hồ sơ.

## Kiểm thử và triển khai

Các kiểm thử ghi dữ liệu chỉ chạy trên SQLite/workerd/D1 local với dữ liệu mô phỏng. Có kiểm tra phân quyền khách/thành viên/quản trị cần đổi mật khẩu, CSRF, phiên bản cũ, mã hóa sai mật khẩu/tệp bị sửa, tệp lớn, Unicode, lỗi SQL cưỡng bức và bảo toàn tài khoản/phiên.

CI còn kiểm tra API cũ, hòm thư, âm lịch, build và thao tác trình duyệt. Production chỉ kiểm tra GET/HEAD, không tạo tài khoản hay gửi/xóa/khôi phục dữ liệu thật để thử nghiệm.

Các script `integrate-safety.mjs` và `harden-safety.mjs` là công cụ tích hợp một lần trên nhánh phát triển. Sau tích hợp, CI chỉ đọc/kiểm thử và không tự sửa mã nguồn. Cơ sở dữ liệu bổ sung bảng/trigger theo từng bước nhỏ; không DROP bảng hiện có hoặc đổi mật khẩu.

## Những phần chưa được bật trong đợt 1

- Mô hình nhiều vợ/chồng, phân loại cha mẹ ruột/nuôi/giám hộ và đồng bộ toàn bộ sơ đồ/tra cứu: chưa thay thế mô hình cũ. Không quảng cáo là đã hoàn thành.
- Quyền theo chi, đề nghị chỉnh sửa có duyệt, riêng tư theo từng trường và xác thực hai bước: chưa triển khai.
- Sao lưu tự động ngoài hệ thống và website staging với D1 độc lập: chưa cấu hình. Cần quyền Cloudflare thích hợp và nơi lưu độc lập; không dùng repository công khai làm kho dữ liệu gia đình.
- Chuẩn hóa toàn bộ CSS cũ, sơ đồ quanh một người, nhắc sự kiện, GEDCOM, xuất sách gia phả: các bước tiếp theo.

Màn hình trạng thái hiển thị các giới hạn còn thiếu thay vì đánh dấu hoàn thành giả. Tất cả mục còn lại phải có kiểm thử riêng trước khi chuyển lên website chính.
