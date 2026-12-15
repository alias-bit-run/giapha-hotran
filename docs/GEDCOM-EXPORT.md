# Xuất GEDCOM 5.5.1 – bảo vệ quyền riêng tư

Chức năng **Xuất GEDCOM** được bổ sung vào thanh công cụ **Phả đồ** cho quản trị viên đã đăng nhập. Thành viên thông thường và trang công khai không nhìn thấy chức năng này. Tệp được tạo ngay tại trình duyệt từ API quan hệ đã xác thực, không ghi vào Cloudflare D1 và không tải lên GitHub.

## Cách dùng

1. Đăng nhập tài khoản quản trị rồi mở **Phả đồ**.
2. Nhấn **Xuất GEDCOM** để tải tệp .ged UTF-8.
3. **Mặc định chỉ xuất hồ sơ được xác nhận đã khuất**. Người còn sống hoặc tình trạng chưa rõ không được xuất, nên có thể thiếu mắt xích còn sống.
4. Nếu cần xuất đầy đủ dữ liệu thử, tích **Bao gồm người còn sống/chưa rõ** rồi nhấn Xuất GEDCOM. Trình duyệt hỏi xác nhận riêng. Không chia sẻ bản đầy đủ công khai.

## Quy tắc dữ liệu

- Xuất theo GEDCOM 5.5.1 (UTF-8), có HEAD/INDI/FAM/TRLR, FAMS/FAMC, sự kiện sinh/mất và giới tính đã khai báo.
- Chỉ xuất liên kết v2 **confirmed**; không coi proposed hoặc disputed là đã xác minh. Nếu trạng thái v2 chưa xác minh trùng một liên kết legacy, không dùng legacy để lách trạng thái.
- Các liên kết spouseId và parentIds từ dữ liệu cũ có thể xuất khi chưa có thay thế v2; luôn có NOTE nói rõ **chưa xác minh**. Không tự tạo quan hệ hôn nhân từ việc có con chung.
- Với cha mẹ ruột, dùng PEDI birth; với cha mẹ nuôi dùng PEDI adopted. Giám hộ dùng ASSO/RELA guardian và **không** tạo huyết thống giả.
- Với giới tính chưa rõ, hoặc cấu trúc gia đình không khớp HUSB/WIFE trong GEDCOM cổ điển, dùng tag mở rộng _PARENT thay vì khai sai giới tính. Phần mềm GEDCOM cũ có thể bỏ qua tag này, cần đối chiếu khi nhập.
- Không tạo hồ sơ giả cho người chưa có dữ liệu và không đoán danh xưng họ hàng.
- Không xuất thông tin liên hệ, địa chỉ, tiểu sử, ảnh, nguồn nội bộ hoặc tài khoản đăng nhập. Chuỗi tên được xử lý để không thể chèn dòng GEDCOM giả.
- Nếu API báo dữ liệu quan hệ bị cắt do quá lớn, **từ chối xuất** để tránh tạo tệp thiếu liên kết.
- Chỉ coi là đã khuất khi có ngày/năm mất hợp lệ hoặc khai báo rõ "đã mất"/"đã khuất"/"qua đời"; tình trạng mơ hồ không được xuất mặc định.

## Kiểm thử

Node 24:
- node --test apps/web/src/gedcom-export.test.mjs
- node --test apps/web/src/family-focus.test.mjs
- npm run build

Bộ test kiểm tra định dạng, ẩn người sống theo mặc định, xuất nhiều phối ngẫu và từng nhóm con, cha mẹ nuôi/giám hộ, quan hệ chưa xác minh, không suy đoán hôn nhân, chống chèn bản ghi giả, và sự ổn định ID. Trình duyệt Chromium/WebKit kiểm tra tải tệp ở chế độ riêng tư.

## Giới hạn

GEDCOM 5.5.1 không biểu diễn đầy đủ mô hình quan hệ đa dạng; cần kiểm tra các tag mở rộng khi nhập phần mềm khác. Chức năng này **chỉ xuất**, chưa nhập GEDCOM hoặc xuất sách gia phả PDF. Không dùng GEDCOM thay cho sao lưu D1 có kiểm soát. Theo dõi lộ trình còn thiếu tại Issue #7.
