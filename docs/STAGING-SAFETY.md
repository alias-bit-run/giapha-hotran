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
