# Sao lưu D1 tự động, mã hóa và lưu ngoài hệ thống

**Trạng thái mặc định: TẮT cho đến khi cấu hình kho độc lập.**
Workflow GitHub chỉ cung cấp quy trình; chưa có quyền Cloudflare/S3.

## Cách hoạt động

GitHub Actions chạy theo lịch hằng ngày lúc 20:17 UTC (03:17 giờ Việt Nam hôm sau) hoặc theo yêu cầu. Quy trình dùng Wrangler export **đầy đủ D1**, tạo file SQL trên runner tạm, mã hóa AES-256-GCM bằng scrypt và mật khẩu riêng, **xóa SQL trước khi tải lên**, tải bản mã hóa lên bucket S3-compatible ngoài D1, rồi tải xuống để xác minh GCM tag và SHA-256.

Tệp .d1backup này **khác** định dạng .gpbackup trong giao diện An toàn dữ liệu. Không tải file .d1backup lên trang khôi phục của website.

## Các bước kích hoạt, cần chủ dự án cấu hình

1. Tạo bucket có bật versioning/lifecycle, nên đặt tại nhà cung cấp **độc lập với Cloudflare** như S3 hoặc Backblaze B2. Thiết lập key hạn chế quyền vào một bucket/prefix.
2. Tạo GitHub Environment tên 'offsite-backups'.
3. Trong GitHub Actions Secrets (Repository hoặc Environment) đặt các tên:
   - CLOUDFLARE_ACCOUNT_ID — ID tài khoản Cloudflare.
   - CLOUDFLARE_API_TOKEN — token chỉ đủ quyền cần thiết để xuất D1.
   - OFFSITE_ACCESS_KEY_ID — khóa truy cập bucket.
   - OFFSITE_SECRET_ACCESS_KEY — khóa bí mật bucket.
   - OFFSITE_BACKUP_PASSPHRASE — mật khẩu bảo vệ file, dài ít nhất 24 ký tự, lưu riêng trong trình quản lý mật khẩu để còn phục hồi khi GitHub bị mất.
4. Trong GitHub Repository Variables đặt:
   - OFFSITE_S3_ENDPOINT — URL endpoint HTTPS của kho S3-compatible.
   - OFFSITE_S3_BUCKET — tên bucket.
   - OFFSITE_S3_REGION — khu vực của bucket, ví dụ us-east-1.
5. Chạy thử từ GitHub Actions → Encrypted independent D1 offsite backup → Run workflow. Xác nhận bản sao đã có trên kho và quy trình tải lại và giải mã xác minh thành công.
6. **Sau khi đã thử thành công**, đặt biến Repository Variable OFFSITE_BACKUP_ENABLED thành true. Mặc định nếu chưa có biến hoặc khác true, lịch sẽ bỏ qua công việc sao lưu một cách an toàn.

**Không đăng mã bí mật, khóa truy cập, passphrase hoặc tệp SQL gia phả lên GitHub/chat.**

## Kiểm tra khôi phục

Tải tệp .d1backup vào máy kiểm thử an toàn. Cung cấp OFFSITE_BACKUP_PASSPHRASE qua biến môi trường bí mật, không in vào lịch sử lệnh. Chạy:

    node scripts/offsite-backup.mjs verify backup.d1backup
    node scripts/offsite-backup.mjs decrypt backup.d1backup staging-restore.sql

Tệp SQL giải mã chứa **toàn bộ D1**, có thể gồm tài khoản, mật khẩu băm, thư riêng, ảnh và nhật ký. Không khôi phục đè lên D1 production. Tạo D1 staging tách biệt, kiểm tra bảng, bản ghi, foreign key, phả đồ, tài khoản và tính toàn vẹn trên staging trước. Sau đó xóa SQL giải mã khỏi máy và lưu kết quả diễn tập.

Có giới hạn 200 MB SQL gốc: nếu lớn hơn thì báo lỗi, không xuất thiếu dữ liệu. Một lần export D1 có thể tạm khóa request khác, nên đặt giờ vắng. Đặt lifecycle/retention giữ nhiều phiên bản và cảnh báo GitHub Actions nếu thất bại; diễn tập khôi phục định kỳ.

## Kiểm thử

- node --test scripts/offsite-backup.test.mjs: kiểm tra Unicode, vòng mã hóa/giải mã, mật khẩu sai, tamper, salt/IV ngẫu nhiên, KDF giới hạn.
- bash -n scripts/run-offsite-backup.sh: kiểm tra shell.
- Workflow chạy trên PR chỉ kiểm thử đơn vị và không đọc Secret hay truy cập D1/S3.
- Kiểm thử kết nối D1 thật, upload/download, hồi phục staging vẫn **chưa được xác nhận** khi thiếu credentials. Không có tự động khôi phục production.

Không có dữ liệu người dùng nào bị thay đổi trong quá trình thêm mã nguồn này.
