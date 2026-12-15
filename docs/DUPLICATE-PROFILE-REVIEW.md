# Rà soát hồ sơ nghi trùng – không tự gộp

Đăng nhập tài khoản quản trị, mở **An toàn dữ liệu → Hồ sơ nghi trùng**.

## Chức năng

- Quét các hồ sơ hoạt động mà tài khoản quản trị được phép xem; chuẩn hóa dấu tiếng Việt, họ tên và năm sinh để tạo **danh sách nghi trùng cần kiểm chứng**.
- Ưu tiên cao khi trùng họ tên + năm sinh; khi thiếu năm sinh hoặc có chung cha/mẹ, đưa vào danh sách xem xét với lý do rõ ràng. Người cùng tên nhưng khác năm sinh và không có liên kết cha/mẹ được giữ riêng để tránh nhập nhằng nhiều đời.
- Mỗi cặp có nút **Mở hồ sơ** ở từng người, lịch sử kết luận, ô ghi chứng cứ và các quyết định: *Cần chứng cứ*, *Xác nhận không trùng*, *Mở rà soát lại*. Có bộ lọc và tải CSV để đối chiếu nội bộ.
- Các quyết định được lưu vào nhật ký an toàn hiện có, có người thực hiện, thời gian, ghi chú và phiên bản của cả hai hồ sơ. Dữ liệu thay đổi trong lúc xem xét sẽ bị máy chủ từ chối; lần rà soát cũ hiển thị cảnh báo nếu một hồ sơ đã đổi.
- **Không tự sửa, xóa, gộp hồ sơ, chuyển quan hệ, đổi mã người, thay người dùng hoặc cập nhật ảnh.** Không có hành động gộp thiếu bản sao và kế hoạch hoàn tác.
- Chỉ quản trị viên đã đăng nhập được xem/ghi các quyết định. API: GET /api/admin/safety/duplicates/reviews và POST /api/admin/safety/duplicates/review. Có kiểm tra Origin, quyền, phiên bản và audit.
- Để giữ ứng dụng phản hồi nhanh, tối đa 500 cặp được đề xuất mỗi lần. Nếu vượt, giao diện báo giới hạn thay vì coi như đã quét đủ. Danh sách hồ sơ trong thùng rác không nằm trong bản quét giao diện.

## Nghiệm thu

- node --test apps/web/src/duplicates.test.mjs: độ ưu tiên, phân biệt hai người khác đời, dấu tiếng Việt, giới hạn 500, không chỉnh sửa hồ sơ.
- node --test cloudflare/safety.test.mjs: guest/member bị chặn, CSRF, lưu ghi chú theo phiên bản, không sửa nội dung/tài khoản, từ chối bản xem trước lỗi thời và lưu nhật ký.
- node scripts/focused-tree-browser-test.mjs: giao diện Chromium/WebKit, phản hồi desktop/mobile, tab An toàn dữ liệu và danh sách nghi trùng.

## Hợp nhất có xác nhận

1. Chọn hồ sơ giữ lại và kiểm tra tham chiếu. Nếu đã đánh dấu cần chứng cứ hoặc khác người, chỉ mở rà soát lại sau khi xác minh.
2. Tải bản sao mã hóa, cất riêng ở nơi độc lập, chọn lại tệp và kiểm tra kết quả. Đối chiếu cả tài liệu ngoài hệ thống. Việc lưu độc lập do quản trị viên xác nhận.
3. Trong 30 phút, xác nhận cùng người, nhập lại mật khẩu quản trị và kiểm tra chiều gộp trong hộp thoại. Chỉ cho phép cùng họ tên, chi, giới tính, đời, vai trò và không mâu thuẫn ngày tháng. Chặn các cặp có quan hệ v2, xung đột hoặc liên kết không thể chuyển an toàn. Giới hạn 100 dòng thay đổi và nhật ký liên kết 60.000 ký tự.
4. Hệ thống giữ các trường của hồ sơ đích, chuyển tham chiếu tương thích, đưa nguồn vào Thùng rác và giữ nguyên bản ghi nguồn. Không tự chuyển ảnh, tiểu sử hay sửa nội dung bài viết. Nhật ký lưu hai chiều liên kết. Cập nhật và ghi nhật ký cùng một giao dịch D1, không đổi cấu trúc bảng.
5. Muốn đảo lại, vào **Thùng rác → Hoàn tác hợp nhất** và xác nhận mật khẩu. Thao tác dừng nếu phả đồ hoặc phiên bản các hồ sơ liên quan đã đổi. Không dùng khôi phục toàn bộ để ghi đè những sửa đổi sau đó.

## Xem trước ảnh hưởng sơ bộ

Chọn hồ sơ dự kiến giữ lại trong phần rà soát. Bản xem trước chỉ đọc danh sách đã tải, đếm trường khác nhau và các hồ sơ có liên kết cha mẹ/phối ngẫu cũ tới hồ sơ nguồn. Không phải kiểm kê đầy đủ; chưa có quyền ghi, chưa hợp nhất, chưa kiểm tra quan hệ v2, tài khoản, tài liệu hoặc khả năng hoàn tác. Kiểm thử: `node --test apps/web/src/duplicate-impact.test.mjs`.

Nút **Kiểm tra tham chiếu trên máy chủ** dùng API POST `/api/admin/safety/duplicates/impact`, giới hạn quản trị viên, kiểm tra Origin và phiên bản hai hồ sơ. Đếm tham chiếu cha mẹ/phối ngẫu (kể cả hồ sơ lưu trữ), lịch sử và các bảng quan hệ v2 nếu có; báo dữ liệu cha mẹ lỗi. Không trả nội dung lịch sử, không sửa dữ liệu. Kết quả chưa phải kế hoạch hợp nhất và không bảo đảm kiểm kê đầy đủ. Kiểm thử quyền và tính chỉ đọc nằm trong `cloudflare/safety.test.mjs`.

### Kiểm tra xung đột đồ thị

Kiểm tra chỉ đọc cả liên kết cũ và v2 (mọi trạng thái xác minh), phát hiện đường tổ tiên/hậu duệ trực tiếp hoặc gián tiếp, quan hệ phối ngẫu giữa hai hồ sơ, nhiều phối ngẫu cũ và nhóm cha mẹ khác nhau. Giới hạn 5.000 hồ sơ, 10.000 liên kết mỗi bảng v2; vượt giới hạn hoặc tham chiếu lỗi thì không coi đồ thị đã kiểm tra đầy đủ. Báo cờ khác chi và có ảnh đại diện, không đưa nội dung ảnh ra ngoài. Không suy luận danh tính hoặc tự lựa chọn dữ liệu. Chưa kiểm kê tài liệu/tài khoản và chưa có giao dịch gộp hay hoàn tác. Test: `node --test cloudflare/duplicate-merge-graph.test.mjs cloudflare/safety.test.mjs`.

### Bản dự phòng trước hợp nhất (không ghi hồ sơ)

Sau khi kiểm tra máy chủ, quản trị viên có thể chuẩn bị bản sao đầy đủ `.gpbackup` gắn với hai mã hồ sơ và phiên bản dữ liệu tại thời điểm kiểm tra. API POST `/api/admin/safety/duplicates/backup` yêu cầu mật khẩu quản trị, Origin đúng, phiên bản không đổi và xác nhận rõ ràng. Dùng snapshot hiện có, chạy bộ kiểm tra cấu trúc khôi phục, ghi nhật ký mã băm và phiên bản (không ghi mật khẩu). Trình duyệt mã hóa AES-GCM bằng mật khẩu riêng, giải mã thử và chỉ tải tệp mã hóa. Không lưu bản sao vào repository, không tạo checkpoint D1, không hợp nhất và không ghi đè nội dung. Việc chuẩn bị tệp không chứng minh rằng người dùng đã lưu tệp ngoài máy hoặc khôi phục thành công. Cần lưu độc lập và thử phục hồi trên môi trường tách biệt trước khi bật hợp nhất thật.

### Đối chiếu quyền sửa và ảnh đại diện

Bản xem trước đếm thành viên đang hoạt động được giao sửa theo chi ở cả hai hồ sơ hoặc chỉ một bên. Đổi hồ sơ giữ lại sẽ đảo hai nhóm riêng. Nếu thiếu bảng phân quyền, kết quả là chưa kiểm tra được. Phiên bản nội dung không bảo đảm quyền sửa còn nguyên, cần kiểm tra lại sau khi thay đổi phân quyền. Không suy ra chủ tài khoản từ họ tên.

Máy chủ so sánh giá trị ảnh đã lưu khi cả hai bên có ảnh. Hai giá trị khác nhau có thể là hai bản mã hóa của cùng một ảnh. API chỉ trả cờ so sánh và số lượng theo nhóm, không trả dữ liệu ảnh hay mã tài khoản. Chưa rà soát liên kết trong nội dung tự do, tài liệu hay album. Không cấp quyền, chuyển ảnh hoặc hợp nhất hồ sơ.

### Kiểm tra tệp đã lưu và diễn tập hoàn tác liên kết

Trong cùng lần xem trước, sau khi tải tệp, chọn lại tệp và nhập mật khẩu mã hóa. Trình duyệt so sánh SHA-256 của toàn tệp với bản vừa tạo, giải mã và kiểm tra lại SHA-256 phần dữ liệu với biên nhận. Không gửi tệp hoặc mật khẩu giải mã lên máy chủ. Sau khi tải lại trang cần chuẩn bị bản mới cho quy trình này. Việc chọn lại tệp chưa chứng minh đã lưu ở nơi độc lập.

Không có khóa người trực tiếp trong bài viết, album hay tệp liên hệ. Mỗi bên được đếm riêng theo tên hoặc mã trong tiêu đề, trích đoạn, nội dung bài, bài đóng góp, mô tả album và tên tệp. Các số này có thể trùng giữa hai người, không cộng để tính số tài liệu duy nhất. Không đọc văn bản trong PDF, không dò biệt danh hay nhận diện khuôn mặt. So sánh riêng từng byte ảnh đại diện với ảnh album, ảnh bìa và ảnh liên hệ. Kết quả chỉ gồm số lượng.

Nếu kiểm tra đồ thị đạt và không có cảnh báo, trình duyệt tạo bản sao các trường quan hệ, thử thay mã nguồn trong liên kết đến hồ sơ và quan hệ v2, từ chối trùng khóa hoặc tự liên kết. Trước khi đảo thay đổi, kiểm tra mọi dòng đã sửa với trạng thái dự kiến rồi so sánh toàn bộ tập liên kết sau hoàn tác. Không có dòng thay đổi được báo riêng. Không diễn tập chọn trường tiểu sử, chuyển quan hệ đi từ hồ sơ nguồn kiểu cũ, lưu trữ hồ sơ, sửa tài liệu hay ghi vào D1. Giao dịch ghi chỉ chạy sau bước xác nhận riêng.
