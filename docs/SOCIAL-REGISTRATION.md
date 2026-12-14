# Đăng ký gia nhập bằng Google và Apple

## Trạng thái và phạm vi

Mã nguồn hỗ trợ xác thực Google / Apple bằng authorization code phía máy chủ. Chỉ bật nhà cung cấp khi đã có cấu hình tương ứng trên Cloudflare. Khi thiếu cấu hình, hiển thị nút vô hiệu hóa và nhãn **Chưa kích hoạt**, vẫn giữ đăng ký email/mật khẩu. Không dùng nút giả báo thành công.

Xác thực danh tính không đồng nghĩa được gia nhập dòng họ: người mới xác thực, bổ sung họ tên/lời nhắn, bấm gửi yêu cầu và chờ quản trị viên duyệt. Chỉ khi duyệt mới tạo tài khoản **member**. Sau đó đăng nhập bằng cùng Google/Apple. Không công khai phả đồ và không suy ra tư cách dòng họ từ email hoặc họ tên. Chỉ xin thông tin danh tính, tên và email; không xin quyền đọc Gmail/iCloud.

Không tự ghép tài khoản khi trùng email, kể cả email quản trị viên. Tài khoản đã có phải tiếp tục phương thức cũ hoặc xử lý riêng với quản trị viên. Ghép/gỡ nhà cung cấp cho tài khoản cũ và tự phục hồi tài khoản không thuộc bản này. Người dùng Apple có thể dùng địa chỉ private relay. Tên Apple chỉ là gợi ý hiển thị có thể sửa; email lấy từ token đã kiểm chứng.

## Cấu hình Cloudflare

Chọn Worker `giapha-hotran`, Settings / Variables and Secrets. Không gửi bí mật vào chat, commit GitHub, ảnh chụp hay artifact CI.

| Biến | Giá trị |
|---|---|
| `SOCIAL_AUTH_ORIGIN` | `https://giapha-hotran.hotran.workers.dev` (không có dấu `/` cuối) |
| `GOOGLE_CLIENT_ID` | OAuth Client ID loại Web application |
| `GOOGLE_CLIENT_SECRET` | Secret của OAuth client Google, lưu dạng Secret |
| `APPLE_CLIENT_ID` | Apple Services ID cho website |
| `APPLE_TEAM_ID` | Team ID |
| `APPLE_KEY_ID` | Key ID của khóa Sign in with Apple |
| `APPLE_PRIVATE_KEY` | Nội dung khóa `.p8` PKCS#8 P-256, lưu dạng Secret |

Hai nhà cung cấp độc lập: có thể bật Google trước khi Apple sẵn sàng. Mọi yêu cầu bắt đầu xác thực chỉ được chấp nhận trên origin HTTPS đã cấu hình. Không dùng origin do người gửi chỉ định để sinh callback. Đổi tên miền phải đăng ký lại callback và cập nhật origin, không đổi Client ID/Services ID tùy tiện vì danh tính gắn với nhà cung cấp và ứng dụng.

### Google

Tạo OAuth Web application trong Google Cloud, cấu hình màn hình đồng ý / đối tượng được phép theo tài khoản của chủ sở hữu. Đăng ký chính xác redirect URI:

```
https://giapha-hotran.hotran.workers.dev/api/auth/social/google/callback
```

Scope dùng: `openid email profile`. Không yêu cầu quyền Gmail và không lưu access token / refresh token. Môi trường Testing của Google cần tài khoản thử được cấp phép; việc công bố ứng dụng thực hiện trong Google Cloud của chủ sở hữu.

### Apple

Theo yêu cầu Apple, cấu hình Services ID liên kết với primary App ID đã bật Sign in with Apple. Cần tài khoản Apple Developer phù hợp, Team ID, Key ID và khóa riêng. Đăng ký website domain `giapha-hotran.hotran.workers.dev` cùng Return URL:

```
https://giapha-hotran.hotran.workers.dev/api/auth/social/apple/callback
```

Scope `name email`, phản hồi `form_post`. Khóa riêng chỉ nằm phía máy chủ; client secret ES256 được ký ngắn hạn khi đổi code. Website không cần đọc hộp thư iCloud. Apple chỉ cung cấp tên ở một số lần cấp quyền, nên biểu mẫu cho nhập họ tên khi không có tên trả về. Tính năng này không tự gửi email qua Apple private relay; nếu sau này gửi thư cần cấu hình email source theo Apple riêng.

## An toàn và dữ liệu

State ngẫu nhiên và ràng buộc cookie trình duyệt; nonce; Google PKCE S256; kiểm tra chữ ký RS256 với JWKS cố định, issuer, audience, thời hạn và nonce. Không chấp nhận token chỉ do trình duyệt đưa thẳng vào. Code/state/draft hết hạn nhanh và dùng một lần. Cookie phiên thành viên vẫn HttpOnly/Secure/SameSite=Strict; chỉ cookie luồng Apple tạm thời dùng SameSite=None để nhận POST liên miền. Bắt đầu/gửi yêu cầu phải cùng origin, có giới hạn tần suất. Không ghi log mã, token hoặc khóa bí mật.

Schema cộng thêm, chỉ khởi tạo khi bắt đầu nhà cung cấp đã cấu hình: `auth_identities`, `auth_membership_links`, `auth_flows`, `auth_join_grants`. Không chạy seed/reset/migration phá hủy trên dữ liệu chính. Tài khoản social-only không có mật khẩu website khả dụng. Khi quản trị khóa hoặc yêu cầu đặt lại mật khẩu, OAuth không được bỏ qua trạng thái đó.

Bản sao đầy đủ hỗ trợ danh tính và liên kết yêu cầu; phục hồi nội dung giữ nguyên các bảng tài khoản/danh tính/duyệt hiện tại. Các luồng/draft tạm và phiên đăng nhập không được xuất. Không nhập đè tài khoản từ archive cũ. Trước khi bật provider trên production, chủ sở hữu cần tải bản sao mã hóa bằng trung tâm An toàn dữ liệu và giữ khóa khôi phục riêng.

Để dừng đăng nhập qua provider, bỏ cấu hình provider hoặc `SOCIAL_AUTH_ORIGIN`; không xóa bảng danh tính. Không quay lui công cụ sao lưu sang phiên bản chưa biết các bảng mới sau khi đã khởi tạo. Các tài khoản/mật khẩu cũ vẫn sử dụng được.

## Kiểm thử và nghiệm thu

`node --test cloudflare/social-auth.test.mjs` dùng SQLite riêng và chữ ký RSA/ECDSA thực với nhà cung cấp mô phỏng. Kiểm tra giả mạo/replay/state/cookie/nonce/issuer/audience, email đã xác minh, không ghép admin theo email, duyệt/khóa/phân quyền, rollback, private relay, phương thức email cũ và sao lưu/khôi phục bảo toàn danh tính.

`node scripts/social-browser-test.mjs` chạy Chromium/WebKit trên HTTPS local, nhà cung cấp và tài khoản hoàn toàn mô phỏng. Bao gồm form_post Apple, thiếu cấu hình, chữ lớn/màn hình nhỏ, gửi yêu cầu, duyệt, đăng nhập và đăng xuất. Không phải đăng nhập thật bằng Google/Apple, không phải kiểm thử iPhone vật lý. Không đưa test keys/DB/cookies vào artifact.

Chưa nghiệm thu tài khoản Google/Apple thật khi chưa có cấu hình của chủ sở hữu. Sau khi cấu hình cần kiểm tra cấp quyền/cancel, tài khoản test mới, Apple ẩn email, lần đăng nhập thứ hai, chờ duyệt và tài khoản bị khóa trong môi trường thử trước khi bật rộng rãi. Kiểm tra website production tự động chỉ GET/HEAD, không gửi biểu mẫu hoặc tạo tài khoản thử trong dữ liệu chính.

## Tài liệu nhà cung cấp

- Google OpenID Connect: https://developers.google.com/identity/openid-connect/openid-connect
- Google web-server OAuth: https://developers.google.com/identity/protocols/oauth2/web-server
- Apple web setup: https://developer.apple.com/help/account/capabilities/configure-sign-in-with-apple-for-the-web
- Apple token validation: https://developer.apple.com/documentation/signinwithapplerestapi/generate-and-validate-tokens
