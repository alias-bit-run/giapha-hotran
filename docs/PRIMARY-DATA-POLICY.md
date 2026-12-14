# Quy ước dữ liệu chính — dòng họ Trần

Chủ sở hữu xác nhận ngày 14/12/2026: **coi dữ liệu đang sử dụng là dữ liệu chính; tất cả hậu duệ là họ Trần, phối ngẫu có thể mang họ khác.**

## Nguồn dữ liệu chuẩn

Dữ liệu hiện có trong D1 đang phục vụ website là dữ liệu chính để tiếp tục phát triển. Giữ nguyên mã hồ sơ, họ tên, quan hệ, ảnh, bài viết, sự kiện, thư liên lạc, tài khoản và lịch sử. Không thay bằng dữ liệu được tạo lại từ tệp seed.

Các chữ `Demo`, `mô phỏng` hoặc `giả lập` còn lưu trong tên website, mô tả hay tiểu sử là nội dung cũ, không phải giấy phép để xóa, tạo lại hoặc ghi đè cơ sở dữ liệu. Việc coi đây là dữ liệu chính không tự xác nhận tính chính xác lịch sử của từng thông tin. Không tự xóa các ghi chú nguồn gốc, tự viết lại tiểu sử hoặc tự tuyên bố hồ sơ đã được xác minh.

Tệp `cloudflare/demo-d1.sql` và các script seed chỉ được dùng trong cơ sở dữ liệu kiểm thử tách biệt. Mọi lần nâng cấp phải bảo toàn dữ liệu hiện tại, ưu tiên migration cộng thêm, kiểm thử trước, sao lưu và có khả năng quay lui. Không thử thao tác tạo/xóa/khôi phục trên dữ liệu chính. Không đưa bản sao dữ liệu người dùng vào repository hoặc artifact công khai.

## Quy tắc họ tên và vai trò

- Hậu duệ thuộc dòng họ trong dự án dùng họ **Trần**, không phân biệt nam hay nữ.
- Phối ngẫu giữ họ tên của họ, có thể là Trần hoặc một họ khác. Không bắt phối ngẫu đổi sang họ Trần, cũng không cấm phối ngẫu mang họ Trần.
- Vai trò được xác định từ dữ liệu quan hệ đã khai báo, không suy ra chỉ từ họ tên, giới tính hay việc có liên kết cha/mẹ. Một người có thể đồng thời là con của cha/mẹ họ và là phối ngẫu trong dòng họ này.
- Hồ sơ chưa rõ vai trò phải được kiểm tra, không tự chuyển thành hậu duệ hoặc phối ngẫu để vượt qua quy tắc họ tên.
- Không suy đoán họ hoặc tự đổi tên con nuôi, con riêng hay người có vai trò chưa rõ. Khi xây dựng mô hình quan hệ mới, cần biểu diễn rõ tư cách hậu duệ và từng loại quan hệ theo dữ liệu đã xác nhận.

## Áp dụng trong bản cập nhật này

`apps/web/src/data-policy.mjs` lưu quy ước `tran-primary-v1`. Hàm rà soát `reviewGenealogy` bổ sung cảnh báo `descendant_surname` vào **An toàn dữ liệu → Cần rà soát** khi vai trò hậu duệ đã được khai báo nhưng họ không phải Trần.

Bộ kiểm tra nhận nhãn Hậu duệ và các nhãn con cụ thể: Con trai, Con gái, Trưởng nam, Trưởng nữ, Thứ nam, Thứ nữ, Con út. Nhãn Phối ngẫu, Hôn phối, Vợ, Chồng, Con dâu, Con rể không chịu ràng buộc họ Trần. Nhãn trống hoặc nhãn trộn nhiều vai trò không được tự diễn giải. Họ Trần được so sánh không phân biệt hoa/thường, Unicode tổ hợp và cách nhập không dấu `Tran`; dữ liệu gốc vẫn giữ nguyên cách viết.

Đây là **cảnh báo để kiểm tra**, không phải lệnh đổi tên hàng loạt, không chặn việc đọc hay khôi phục bản sao hiện có. Không bổ sung ràng buộc cơ sở dữ liệu có thể làm hỏng dữ liệu đang dùng. Chưa thay đổi biểu mẫu thêm/sửa hoặc bắt buộc họ tên ở API; bản này không được mô tả là đã chặn mọi trường hợp nhập sai họ.

Không có thay đổi schema hoặc lệnh ghi dữ liệu chính trong bản cập nhật này. Không tự đổi tên website/mô tả đang lưu. Những phần thiết kế và mô hình quan hệ trong lộ trình Issue #7 vẫn tiếp tục theo phạm vi đã duyệt, với dữ liệu hiện tại làm nguồn chuẩn.

## Nghiệm thu

Kiểm thử phải bao gồm hậu duệ nam/nữ họ Trần; hậu duệ khác họ có cảnh báo; phối ngẫu khác họ hoặc cùng họ không có cảnh báo; không đoán vai trò khi thiếu dữ liệu; giữ nguyên toàn bộ bản ghi và quan hệ sau khi kiểm tra; bản sao cũ vẫn hoạt động.
