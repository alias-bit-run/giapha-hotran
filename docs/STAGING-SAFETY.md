# Chuẩn bị staging tách biệt dữ liệu chính

Trạng thái: **chưa cấu hình staging hoặc D1 riêng**. Đây chỉ là cấu hình mẫu và công cụ kiểm tra an toàn, không phải thông báo hệ thống thử nghiệm đang hoạt động.

## Nguyên tắc bắt buộc
- D1 đang phục vụ website chính là nguồn dữ liệu có thẩm quyền. Không chạy seed demo, migration thử hoặc thao tác ghi thử vào D1 đó.
- D1 staging phải được tạo độc lập, dùng database_id, database_name và tên Worker riêng. Không nhập dữ liệu người thật lên GitHub hoặc artifact CI.
- Chỉ dùng dữ liệu tổng hợp/giả lập trong staging, trừ khi có phương án sao chép ẩn danh được phê duyệt riêng.
- Trước khi áp dụng migration quan hệ v2 vào production phải bảo đảm sao lưu/khôi phục tương thích với bảng mới, kiểm thử bản phục hồi và có phương án quay lui.

## Thiết lập khi đã có quyền Cloudflare
1. Tạo một D1 hoàn toàn mới tên giapha-hotran-staging-db trong Cloudflare.
2. Sao chép wrangler.staging.example.jsonc thành wrangler.staging.jsonc. Điền UUID của D1 **mới**, không chép UUID production.
3. Chạy: node scripts/staging-preflight.mjs wrangler.jsonc wrangler.staging.jsonc. Nếu thấy BLOCK, dừng ngay, không deploy hoặc migrate.
4. Chỉ sau khi preflight đạt mới chạy kiểm thử bằng D1 staging. Xác minh bản triển khai ở hostname staging trước khi triển khai migration lên thử nghiệm.
5. Không gọi bất kỳ lệnh D1 --remote, deploy hoặc tải dữ liệu production cho đến khi có quy trình kiểm tra quyền, sao lưu độc lập và phát hành được kiểm thử đầy đủ.

Mẫu cố ý chứa REPLACE_WITH_STAGING_D1_UUID để không thể được coi là đã cấu hình. Công cụ chỉ đọc hai file JSON và so sánh tên Worker, binding D1, UUID, tên DB, route và tệp Worker; không gọi Cloudflare, không kết nối database, không ghi bản ghi.

## Chưa hoàn thành
- Tạo D1 staging bằng quyền Cloudflare và bảo đảm cô lập.
- Cấu hình website staging và miền staging.
- Sao lưu tự động ngoài D1, mã hóa và thử phục hồi định kỳ.
- Migration/backup quan hệ v2 và kiểm thử trên staging an toàn.

Theo dõi tại Issue #7. Không đánh dấu các mục này hoàn thành chỉ vì preflight đã được merge.


## Triển khai staging có kiểm tra bằng GitHub Actions (chưa chạy)

Workflow manual-only: .github/workflows/staging-manual-deploy.yml. Không tự chạy khi merge lên main. Chỉ mở sau khi có D1 staging độc lập và quyền Cloudflare hạn chế theo Worker/D1 staging.

Cấu hình GitHub Environment tên staging cần các secrets sau, đặt trực tiếp trên GitHub (không gửi vào chat hoặc commit):
- CF_STAGING_D1_ID: UUID của D1 staging mới, hoàn toàn khác UUID production.
- CF_STAGING_API_TOKEN: Cloudflare token chỉ đủ quyền triển khai Worker staging, không cấp quyền cập nhật D1 production.
- CF_STAGING_ACCOUNT_ID: Account ID Cloudflare triển khai staging.

Khi có cấu hình, chủ sở hữu mở GitHub Actions → Deploy isolated genealogy staging (manual only) → Run workflow; nhập staging_origin là HTTPS origin chính xác chứa chữ staging trong hostname. Trước khi deploy workflow kiểm tra cờ môi trường, tên Worker, database_name, UUID D1, route riêng; test mô hình và backup, build website, tạo tệp wrangler.staging.generated.jsonc (được gitignore, không commit). Nếu thiếu hoặc nhầm D1 sẽ dừng. Không có thao tác migration hay ghi D1 trong workflow này.

Lệnh triển khai chỉ tạo/cập nhật Worker staging và assets; **không tự tạo D1**, không sao chép dữ liệu thực hay cài schema v2. Mã quản trị quan hệ v2 sẽ từ chối ghi nếu D1 staging chưa được khởi tạo an toàn. Không nhập dữ liệu production vào môi trường kiểm thử.

Không được coi workflow tồn tại là bằng chứng staging đã chạy thành công. Cần xác nhận trong Cloudflare Dashboard, website staging, sơ đồ dữ liệu và thử sao lưu phục hồi trước khi mở chức năng cho người dùng.
