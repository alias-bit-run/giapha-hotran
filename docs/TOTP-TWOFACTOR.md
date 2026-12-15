# Xác thực hai bước (2FA) TOTP cho gia phả

## Cơ chế bảo vệ

Trang **Bảo mật 2FA** nằm trong menu tài khoản đã đăng nhập. Người dùng có mật khẩu hợp lệ có thể nhập mật khẩu hiện tại, quét/nhập khóa TOTP vào ứng dụng (Google Authenticator, Microsoft Authenticator, 1Password…) rồi xác nhận mã 6 chữ số. Khi kích hoạt, trang **chỉ hiển thị 8 mã khôi phục dùng một lần**; người dùng phải lưu ngoại tuyến hoặc trong trình quản lý mật khẩu.

2FA áp dụng cho **cả mật khẩu và tài khoản có liên kết Google/Apple OAuth** sau khi tài khoản đã kích hoạt. Worker chạy lớp kiểm soát ngoài cùng của tất cả API. Phiên đăng nhập vẫn được tạo sau khi xác minh mật khẩu/OAuth, nhưng **mọi API nội bộ bị chặn với HTTP 428 cho đến khi mã TOTP/mã khôi phục hợp lệ được kiểm tra**. Danh sách và dữ liệu gia phả, ảnh, bài viết, thông tin quản trị không truy cập được từ phiên chưa hoàn tất bước hai. Sau xác minh, phiên được ghi nhận là đã xác thực bước hai. Hệ thống từ chối tái sử dụng bước TOTP cũ, áp giới hạn số lần thử và tiêu thụ mã khôi phục chỉ một lần.

TOTP chuẩn RFC 6238: SHA-1, 30 giây, 6 chữ số, chấp nhận lệch ±1 chu kỳ thời gian, có phòng chống replay. Bí mật được **mã hóa AES-256-GCM trước khi lưu D1**. Mã khôi phục 96-bit được băm riêng bằng SHA-256 và khóa bí mật của máy chủ. Các phiên đăng nhập khác bị hủy khi bật hoặc tắt 2FA. Nội dung không tự thay đổi khi bật 2FA.

**Điều kiện bắt buộc:** Cloudflare Workers phải có Secret MFA_ENCRYPTION_KEY chứa đúng **32 byte ngẫu nhiên mã hóa Base64**; không thêm vào file wrangler.jsonc, repository, log hoặc chat. Ví dụ tạo bằng terminal cục bộ: `openssl rand -base64 32`. Chỉ tài khoản có mật khẩu được hỗ trợ **tự bật/tắt** 2FA ở phiên bản này; tài khoản chỉ dùng Google/Apple chưa có quy trình tái xác thực độc lập để đăng ký hoặc tắt 2FA. Nếu tài khoản đã bật TOTP trước khi liên kết OAuth thì đăng nhập OAuth vẫn phải xác minh bước hai.

## Quy trình kích hoạt an toàn

1. Tạo Secret MFA_ENCRYPTION_KEY cho Worker đúng môi trường production; lưu lại khóa này trong trình quản lý khóa ngoại tuyến, bảo vệ như khóa giải mã dữ liệu.
2. Triển khai mã mới từ main rồi đăng nhập bằng tài khoản kiểm thử có mật khẩu. Mở **Bảo mật 2FA**.
3. Nhập mật khẩu, mở ứng dụng xác thực và nhập khóa TOTP vào ứng dụng, rồi nhập mã để kích hoạt. Kiểm tra đã lưu tất cả mã khôi phục.
4. Đăng xuất, đăng nhập lại bằng mật khẩu và xác nhận **không thể mở /api/family hoặc /api/admin/safety/status trước mã TOTP**, nhưng hoạt động bình thường sau xác minh.
5. Với tài khoản có liên kết Google OAuth, kiểm tra cùng quy trình qua Google trên môi trường đã cấu hình OAuth. **Kiểm thử CI chỉ mô phỏng phiên OAuth**, không dùng tài khoản Google thật.
6. Thử một mã khôi phục từ một phiên mới, xác nhận mã bị từ chối khi sử dụng lần hai; dùng một mã mới để kiểm tra khôi phục.
7. Không bật 2FA trên tài khoản quản trị duy nhất khi chưa lưu khóa mã hóa môi trường và mã khôi phục ngoại tuyến.

## Lưu trữ và phục hồi

- Bảng D1 thêm: auth_mfa_accounts (khóa được mã hóa), auth_mfa_recovery (mã đã băm), auth_mfa_setup (đăng ký ngắn hạn), auth_mfa_verified_sessions (phiên đã xác minh).
- Bản **sao lưu đầy đủ** bao gồm auth_mfa_accounts và auth_mfa_recovery đã mã hóa/băm; sao lưu/khôi phục **chỉ nội dung** không ghi đè 2FA, tài khoản hoặc phiên.
- Chưa có quy trình xoay khóa mã hóa 2FA tự động. Nếu thay MFA_ENCRYPTION_KEY mà không chuyển mã hóa khóa cũ, người dùng đã bật 2FA có thể không giải mã được khóa xác thực. Luôn giữ bản khóa cũ tại nơi an toàn trước khi đổi.
- Nếu mất điện thoại và tất cả mã khôi phục, cần quy trình khôi phục tài khoản do quản trị hệ thống có thẩm quyền thực hiện, **không có cơ chế bỏ qua 2FA bằng liên hệ công khai**.

## Kiểm thử

- `node --test cloudflare/twofactor-core.test.mjs`
- `node --test cloudflare/twofactor-worker.test.mjs`
- `node --test cloudflare/social-auth.test.mjs`
- `npm run build`
- `node scripts/twofactor-browser-test.mjs` (Chromium/WebKit, D1 và Worker local)

Không bật 2FA bắt buộc cho toàn bộ thành viên trong đợt này. Từng tài khoản phải tự kích hoạt theo quy trình an toàn. Đây là một tính năng bảo mật tài khoản độc lập với quyền xem theo chi/trường riêng tư.
