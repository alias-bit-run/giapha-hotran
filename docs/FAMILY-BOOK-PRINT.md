# Sách gia phả khổ A4 – xuất HTML để in hoặc lưu PDF

Trong khu vực quản trị, mở **Phả đồ → Tải sách gia phả**. Website tạo tệp **HTML tự chứa**, có bìa, mục lục, các chương theo đời, hồ sơ thành viên và quan hệ cha mẹ ruột/nuôi/giám hộ, nhiều phối ngẫu và con theo từng nhóm. Mở tệp HTML bằng trình duyệt và sử dụng **In → Lưu thành PDF** để in khổ A4 hoặc lưu sách PDF. Tệp HTML **không chứa JavaScript, liên kết ngoài, ảnh hoặc tải font trực tuyến**; có thể in offline.

## Bảo vệ dữ liệu

- **Chỉ quản trị viên đã đăng nhập** nhìn thấy nút tải sách. Quy trình còn yêu cầu API quan hệ gia phả của thành viên đã xác thực.
- Mặc định **chỉ xuất hồ sơ được ghi rõ đã khuất**; tình trạng còn sống hoặc chưa rõ được loại trừ. Khi chọn **Bao gồm người còn sống/chưa rõ**, quản trị viên phải xác nhận cảnh báo trước khi tải. Thông tin người bị loại trừ cũng không được nhắc trong các quan hệ của người đã mất.
- **Tiểu sử mặc định không xuất**. Muốn đưa vào sách phải tích thêm **Bao gồm tiểu sử** rồi xác nhận. Lưu ý: tiểu sử của người đã khuất vẫn có thể nhắc tới đời sống riêng tư của người còn sống, nên cần đọc lại trước khi chia sẻ.
- Không bao gồm địa chỉ, số liên hệ, ảnh, tư liệu nội bộ, nguồn xác minh riêng tư hay thông tin tài khoản. Tên và tiểu sử được escape HTML để chống chèn mã độc.
- Quan hệ v2 đã xác minh được chú thích riêng; quan hệ cũ có nhãn **chưa xác minh**. Pending/disputed không được trình bày như sự thật; cùng có con không đồng nghĩa là có hôn phối.
- Nếu API báo dữ liệu quan hệ thiếu do giới hạn kích thước thì **từ chối tạo sách**. Tối đa 2.000 hồ sơ trong một bản xuất.

## Kiểm thử và giới hạn

- `node --test apps/web/src/family-book.test.mjs`
- `node --test apps/web/src/family-focus.test.mjs`
- `npm run build`
- `node scripts/focused-tree-browser-test.mjs` (Chromium/WebKit với D1 cục bộ; kiểm tra tải sách và không đưa người sống vào bản in mặc định).

Bản sách phản ánh dữ liệu hiện có, không tự biên soạn lịch sử dòng họ hoặc suy luận danh xưng; không thể thay thế bản sao lưu D1. Đây là tệp in HTML với chức năng lưu PDF của trình duyệt, **không phải bộ tạo PDF server-side**. Người dùng có thể chỉnh sửa nội dung chỉ sau khi tải file, nhưng việc sửa tệp không ghi ngược về D1.

Chưa hoàn thành: nhập GEDCOM, sao lưu độc lập ngoài D1, 2FA, quyền riêng tư theo chi/trường và gộp hồ sơ trùng. Theo dõi tại Issue #7.
