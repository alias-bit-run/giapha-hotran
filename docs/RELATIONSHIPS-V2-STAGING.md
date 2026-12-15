# Quan hệ gia phả v2 - thử nghiệm tách biệt, chưa bật production

**Trạng thái:** Đã có schema thử nghiệm, API quản trị và giao diện quản lý quan hệ **chỉ bật được trên staging cách ly**, kèm bộ kiểm thử. Website production vẫn sử dụng các trường spouse_id và parent_ids cũ. Không có migration tự động, không nhập dữ liệu hoặc ghi D1 production từ các tệp mới.

## Vì sao chưa bật ngay?

Mã sao lưu thử nghiệm đã bổ sung cách nhận biết bảng quan hệ v2 khi chúng thực sự tồn tại: xuất bản sao đầy đủ gồm nhật ký, bản khôi phục nội dung giữ nhật ký, kiểm tra khóa ngoại và từ chối bản sao cũ nếu có nguy cơ làm mất quan hệ. Với D1 production chưa có bảng v2, bộ sao lưu vẫn dùng cấu trúc cũ. **Chưa kiểm chứng với D1 staging thực và chưa kích hoạt API hay phả đồ v2. Tuyệt đối không chạy schema thử nghiệm trên D1 production.**

Trước khi kích hoạt:
1. Tạo staging Worker và D1 riêng, xác nhận bằng scripts/staging-preflight.mjs (PR #21).
2. Kiểm tra cơ chế full backup, content-only restore, lịch sử, khóa ngoại và tính toàn vẹn của ba bảng v2 trên D1 staging thực, gồm cả bản sao cũ và bản rollback; code tương thích đã có bài kiểm thử bộ nhớ nhưng chưa nghiệm thu staging.
3. Chuyển dữ liệu theo cách cộng thêm, có đối chiếu và cảnh báo; chỉ đặt trạng thái proposed cho liên kết chưa xác minh, giữ nguyên spouse_id và parent_ids.
4. API quản trị staging đã có kiểm tra phiên/role/Origin, xét duyệt có phiên bản và nguồn, sơ đồ theo thành viên trong An toàn dữ liệu. Còn phải kiểm thử trên Cloudflare thực, đồng bộ hồ sơ, tra cứu, phả đồ chính và bổ sung quyền riêng tư theo từng chi.
5. Nghiệm thu hai phối ngẫu; con với từng người; con nuôi/giám hộ; một cha mẹ chưa biết; bản ghi bất nhất; bản sao cũ và mobile.
6. Thử sao lưu, khôi phục và quay lui trên staging trước khi đề xuất rollout production. Không ghi thử trên dữ liệu người thật.

## Cấu trúc cơ sở dữ liệu

- genealogy_v2_partnerships: quan hệ một cặp người đã tồn tại, mã cặp sắp xếp chuẩn; một thành viên có thể có nhiều phối ngẫu; nguồn, thời gian, trạng thái, revision và người tạo.
- genealogy_v2_parent_sets: một người con với một hoặc hai cha mẹ đã có hồ sơ, loại biological/adoptive/guardian/unspecified. parent_b=NULL nghĩa là chưa rõ cha mẹ thứ hai, không tạo người giả. Nhóm theo cặp hỗ trợ phân biệt con chung và con riêng theo dữ liệu được khai báo.
- genealogy_v2_change_log: nhật ký tự sinh qua trigger khi thêm dữ liệu; retry idempotent không tạo nhật ký trùng.
- Khóa ngoại đến people dùng ON DELETE RESTRICT, không xóa dữ liệu gia phả đang sử dụng.

Thư viện cloudflare/experimental/relationships-v2-store.mjs chỉ phục vụ staging được tách biệt. planLegacyV2 tính toán dữ liệu và cảnh báo không ghi; stageLegacyV2 sao chép các liên kết hợp lệ nhưng chưa phân loại theo loại cha mẹ, yêu cầu environment=isolated-staging và actorId. proposeV2 ghi một đề xuất mới sau khi kiểm tra nguồn tài liệu, người có thật, thùng rác, trùng lặp và vòng lặp huyết thống. API quản trị staging có thể ghi đề xuất và xác nhận/tranh chấp có nhật ký; không có phương thức xóa và chưa có API chỉnh sửa quan hệ v2 trên production.

Nhiều batch có thể hoàn thành một phần trước khi xảy ra lỗi, nên trước khi sử dụng phải có sao lưu staging và kiểm thử chạy lại. Mã ID deterministic và ràng buộc unique giúp không thêm trùng bản ghi khi retry.

## Kiểm thử

Node 24: node --test cloudflare/experimental/relationships-v2.test.mjs

Node 24: node --test cloudflare/experimental/relationships-v2-backup.test.mjs

Bộ kiểm thử chỉ sử dụng SQLite trong bộ nhớ, dữ liệu tổng hợp và tệp demo dành riêng cho test; đối chiếu nguyên bản bảng people trước/sau, khóa ngoại, cặp phối ngẫu, cha mẹ ruột/nuôi/giám hộ, không rõ cha mẹ, sao chép lặp và audit. Không gọi Cloudflare hay ghi production.

Tiến độ tại Issue #7. Không đánh dấu lộ trình lớn đã hoàn tất cho đến khi có migration, backup/restore, API, UI và triển khai an toàn thực tế.


## Cổng quản trị staging (đã có mã nguồn, chưa kích hoạt trên Cloudflare)

Sau khi có D1 và hostname staging riêng, kiểm tra cấu hình bằng node scripts/staging-preflight.mjs với cấu hình production và staging thật. Chỉ chạy schema experimental trên D1 staging sau khi đã sao lưu thử nghiệm và xác nhận D1 độc lập.

Ba biến cấu hình bắt buộc, chỉ khai báo trong staging Worker:
- APP_ENV = staging
- RELATIONSHIP_V2_STAGE = enabled
- RELATIONSHIP_V2_STAGING_ORIGIN = https://<hostname-staging-thật>

Origin phải dùng HTTPS, khớp tuyệt đối với URL staging và hostname phải có nhãn chứa staging. Không đưa các biến này vào wrangler.jsonc production, không sao chép UUID D1 production sang cấu hình staging. Biến cấu hình chỉ là một lớp bảo vệ bổ sung, không thay thế việc xác minh D1 thực tế và sao lưu độc lập. **Không được cấu hình origin production giả làm staging.**

Sau khi đã tạo ba bảng thử nghiệm và hoàn thành khởi tạo An toàn dữ liệu, tài khoản quản trị có một tab Quan hệ v2 (staging) với tính năng:
- Xem/kiểm tra số lượng quan hệ cũ trước khi nhập chuyển đổi; không tự chuyển dữ liệu hàng loạt qua trình duyệt.
- Thêm đề xuất phối ngẫu hoặc nhóm cha mẹ với một hoặc hai người, loại ruột/nuôi/giám hộ/chưa xác định, nguồn và thời gian.
- Xem sơ đồ quan hệ theo người được chọn, không phụ thuộc phân trang danh sách; nhãn chưa xác minh vẫn được hiển thị.
- Xác minh hoặc đánh dấu tranh chấp một đề xuất đang chờ, kiểm tra phiên bản chống ghi đè đồng thời, lưu lịch sử.
- Không xóa, sửa dữ liệu people nguồn và không tự tạo hồ sơ cha mẹ chưa rõ.

Đường dẫn dưới /api/admin/safety/relationships đều phải xác thực admin, chặn tài khoản chưa đổi mật khẩu và chặn Origin khác nguồn. API không tồn tại khi staging chưa được kích hoạt. Bật code v2 trên main **không đồng nghĩa đã bật quan hệ mới cho website chính thức**.

Test: node --test cloudflare/experimental/relationships-v2-admin.test.mjs; node --test cloudflare/safety.test.mjs; npm run build.

Còn phải làm trước khi sử dụng production: D1 staging thật, diễn tập migration và restore trên Cloudflare, kiểm thử quyền riêng tư, ghép các quan hệ v2 vào phả đồ và hồ sơ chính thức, thiết lập phương án rollback.
