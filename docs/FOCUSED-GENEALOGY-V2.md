# Phả đồ quanh một người – quan hệ gia phả v2

Trạng thái: chức năng xem phả đồ nhiều quan hệ bằng dữ liệu nội bộ, áp dụng trên website cho thành viên **đã đăng nhập**, không đưa hồ sơ lên trang công khai. Đường dẫn giữa hai người chỉ mô tả các liên kết trong cơ sở dữ liệu, không tự đoán danh xưng bác/chú/cô/dì nếu thiếu dữ liệu lịch sử.

## Cách sử dụng

1. Đăng nhập tài khoản đã được xét duyệt và mở **Phả đồ → Quanh một người**.
2. Tìm thành viên trung tâm theo tên, chi họ hoặc đời. Sơ đồ hiển thị cha mẹ ruột/nuôi/giám hộ, nhiều phối ngẫu và con theo từng nhóm cha mẹ.
3. Bấm **Xem quanh người** để chuyển trung tâm, hoặc **Hồ sơ** để xem chi tiết rồi quay lại. Lựa chọn trung tâm và vị trí cuộn phả đồ cũ được bảo toàn khi quay lại trong phiên hiện tại.
4. Chọn người đích ở phần **Đường liên hệ giữa hai người** để đọc các bước kết nối, có nhãn cảnh báo nếu đi qua liên kết cũ chưa xác minh.
5. Trong **Hồ sơ** cũng hiển thị danh sách phối ngẫu, nhóm cha mẹ và con, không còn giới hạn vào một spouse_id. Công cụ chỉnh sửa hồ sơ cũ và phả đồ cũ vẫn được giữ nguyên.

## Nguồn dữ liệu và kiểm soát độ tin cậy

- GET /api/family/relationships: endpoint chỉ cho thành viên đã đăng nhập và đã đổi mật khẩu bắt buộc, dùng cùng bộ kiểm tra phiên với /api/family.
- Tài khoản thông thường chỉ nhận quan hệ v2 **đã xác minh**; không nhận nguồn tài liệu, quan hệ đang xét duyệt hoặc tranh chấp. Quản trị viên có thể xem cả liên kết đang chờ hoặc tranh chấp, được gắn nhãn riêng.
- Các hồ sơ đã chuyển vào thùng rác bị loại khỏi dữ liệu quan hệ trả về.
- Nếu D1 chưa có bảng v2 hoặc Worker chưa nâng cấp, hệ thống vẫn hiển thị liên kết từ parent_ids/spouse_id cũ, luôn gắn nhãn **chưa xác minh**. Không tự suy đoán cha mẹ ruột hoặc kết hôn dựa trên con chung.
- Một hồ sơ có thể nằm trong nhiều nhóm cha mẹ (ruột/nuôi/giám hộ) hoặc nhiều nhóm con nhưng dùng cùng person.id; không nhân bản hồ sơ.
- V2 pending/disputed không được dùng như quan hệ xác minh trong bộ tìm đường. Đường đi qua liên kết cũ có cảnh báo. Không tìm thấy đường trong 8 bước không có nghĩa hai người không liên quan.
- Với dữ liệu rất lớn, API giới hạn số quan hệ trả về để bảo vệ tài nguyên và phải hiển thị cảnh báo phần kết quả bị giới hạn. Không được suy diễn kết quả là toàn bộ phả hệ khi bị cắt.
- Danh sách phả đồ cũ theo dòng dõi/thế hệ và bảng thành viên vẫn là các chế độ cũ; **chưa chuyển toàn bộ thuật toán bố trí phả đồ đa hôn phối sang dạng cây toàn họ**. Chế độ Quanh một người là cách xem đầy đủ các quan hệ mới theo từng thành viên.

## Kiểm thử

Node 24:
- node --test apps/web/src/family-focus.test.mjs
- node --test cloudflare/experimental/relationships-v2-view.test.mjs
- node --test cloudflare/safety.test.mjs
- npm run build
- node scripts/focused-tree-browser-test.mjs (cần Chromium, WebKit, Wrangler cục bộ và bộ dữ liệu mẫu).

Kiểm thử nội dung: hai phối ngẫu, con với từng người, cha mẹ nuôi/giám hộ, cha mẹ chưa biết, dữ liệu cũ, không lặp hồ sơ, trạng thái chưa xác minh, kết nối giải thích, ẩn nguồn quan hệ chưa duyệt khỏi thành viên và tránh hiện hồ sơ thùng rác.

## Công việc còn mở trong Issue #7

Phân quyền theo từng chi và theo trường thông tin riêng tư (người còn sống/trẻ em), xác thực hai bước, sao lưu tự động độc lập ngoài D1, cấu trúc phả đồ tổng thể nhiều nhánh, hợp nhất hồ sơ trùng, GEDCOM, sách gia phả và bảo tàng di sản số.

Không coi toàn bộ lộ trình đã hoàn thành sau một PR; phải kiểm chứng bản deploy và dữ liệu trên website đang vận hành trước khi đánh dấu.
