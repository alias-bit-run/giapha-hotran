# Phân quyền chỉnh sửa theo chi họ (giai đoạn 1)

Chỉ quản trị viên được cấp/thu hồi quyền tại **An toàn dữ liệu → Phân quyền chi họ**. Quyền trao cho một **tài khoản thành viên đang hoạt động** và đúng tên chi đã xuất hiện trong hồ sơ. Không thay đổi quyền admin/member toàn cục. Thành viên vào **Danh sách thành viên → Hồ sơ chi họ được ủy quyền** để sửa một số thông tin.

**Trường được sửa:** họ tên, vai trò, năm sinh, năm mất, địa chỉ, tỉnh/thành, tiểu sử và ảnh qua API. Thành viên **không thể** sửa đời, giới tính, chi họ, quan hệ cha mẹ, hôn phối, thêm/xóa hồ sơ hoặc nhập hàng loạt. Người dùng không thể tự cấp quyền bằng cách gửi trực tiếp HTTP vì API kiểm tra phiên admin. Khi chỉnh sửa, API kiểm tra chính xác chi được cấp và phiên bản hồ sơ, đồng thời kiểm tra lại quyền trong **cùng giao dịch D1** để chặn quyền bị thu hồi ở giữa.

**Giới hạn quan trọng:** đây là **quyền cập nhật theo chi**, **chưa phải quyền xem riêng tư theo chi họ hoặc từng trường**. Thành viên hiện vẫn xem gia phả theo phạm vi đọc trước đây. Chưa sử dụng cơ chế này để bảo vệ địa chỉ, thông tin trẻ em hoặc thông tin nhạy cảm. Chưa có vai trò trưởng chi với duyệt/giao quyền phụ. Chỉ admin mới cấp/thu hồi.

API: GET/POST `/api/admin/safety/branch-editors` (admin); GET `/api/branch-editor/access` (đã đăng nhập); PATCH `/api/people/:id` kiểm tra quyền trực tiếp. Bảng D1 bổ sung `safety_branch_editors` được tạo theo nhu cầu khi API này được gọi; không thay tài khoản, hồ sơ hay liên kết cũ. Dùng đường dẫn API có Origin same-site và session.

Kiểm thử `node --test cloudflare/safety.test.mjs` gồm từ chối guest/member ngoài quyền, cố đổi chi, đời, hôn phối, cha mẹ, thêm/xóa, quyền bị thu hồi và stale version; kiểm tra tài khoản không đổi. `npm run build` kiểm tra giao diện.

**Việc tiếp theo:** chặn đọc theo chi và trường dữ liệu tại tất cả đường API, bao gồm `/api/family`, quan hệ v2, thống kê, tìm kiếm, ảnh/tài liệu và xuất GEDCOM/CSV; áp dụng vai trò người giám hộ và riêng tư người sống/trẻ em. Các hạn chế này cần được triển khai cùng một lớp chính sách chung để tránh rò rỉ qua đường phụ.
