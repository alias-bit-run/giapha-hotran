# Kích hoạt đăng ký Google trên website gia phả

Mục tiêu: nút "Đăng ký với Google" trên https://giapha-hotran.hotran.workers.dev hoạt động khi cả Google OAuth Client và Cloudflare Worker đã được kết nối.

Mã nguồn đã có SOCIAL_AUTH_ORIGIN trong wrangler.jsonc; giao diện **An toàn dữ liệu → Đăng nhập Google** hiển thị trạng thái và tên biến còn thiếu (không hiển thị giá trị khóa bí mật).

## 1. Hai Cloudflare Worker secrets bắt buộc

Vào Cloudflare Dashboard → Workers & Pages → giapha-hotran → Settings → Variables and Secrets. Bảo đảm hai biến sau được thêm với loại **Secret**:

- GOOGLE_CLIENT_ID: mã OAuth Client loại Web application trên Google Cloud.
- GOOGLE_CLIENT_SECRET: khóa bí mật tương ứng với Client ID.

Bấm **Deploy** để áp dụng. Không đưa khóa bí mật vào GitHub, mã nguồn hoặc chat. GitHub Actions Secret **không tự động trở thành** Cloudflare Worker Secret. Wrangler giữ các Worker secrets khi deploy; nhưng có thể ghi đè các biến thông thường tạo trên Dashboard. Vì vậy SOCIAL_AUTH_ORIGIN công khai đã được lưu vào wrangler.jsonc.

## 2. Cấu hình Google Cloud

Google Cloud Console → Google Auth Platform → Clients → OAuth 2.0 Client (Web application). Authorized redirect URI phải khớp **chính xác**, bao gồm HTTPS và đường dẫn:

https://giapha-hotran.hotran.workers.dev/api/auth/social/google/callback

Authorized JavaScript origin (nếu Google yêu cầu):

https://giapha-hotran.hotran.workers.dev

Kiểm tra mục Audience (External/Internal, Publishing status và Test users). Nếu ứng dụng đang Testing, người thử nghiệm cần nằm trong danh sách được phép.

## 3. Kiểm tra sau khi website triển khai mã mới

1. Mở https://giapha-hotran.hotran.workers.dev/api/auth/providers. Nút Google chỉ sẵn sàng khi phản hồi chứa "google":{"enabled":true}.
2. Nếu vẫn là false, đăng nhập quản trị → An toàn dữ liệu → Đăng nhập Google. Bảng chẩn đoán sẽ nêu biến nào chưa có hoặc chưa đúng; chỉ quản trị viên truy cập được /api/admin/auth/providers/status.
3. Nếu Google báo redirect_uri_mismatch, kiểm tra lại URI chuyển hướng ở Google Cloud. Nếu báo ứng dụng còn Testing hoặc tài khoản chưa được cho phép, kiểm tra Audience và Test users.
4. Thử một tài khoản Google hợp lệ để đăng ký, hoàn tất chuyển hướng và gửi yêu cầu gia nhập; vẫn cần Ban quản trị phê duyệt như trước. Hệ thống cố ý không tự ghép tài khoản Google với tài khoản cũ chỉ vì trùng email.

**Giới hạn:** Merge lên GitHub không chứng minh Worker đã có Client ID/Client Secret hay callback Google đã hoạt động. Phải kiểm tra phản hồi thật từ website và thử đăng nhập. Không gửi Client Secret qua chat.
