# Google OAuth on the family genealogy Cloudflare Worker

Muc tieu: website https://giapha-hotran.hotran.workers.dev cho phep dang ky bang tai khoan Google sau khi Google OAuth Client va Cloudflare Worker co du cau hinh. Ma nguon hien da co SOCIAL_AUTH_ORIGIN trong wrangler.jsonc va trang quan tri An toan du lieu > Dang nhap Google chi hien ten cac bien thieu, khong hien gia tri secret.

## Cloudflare Worker secrets (bat buoc)

Cloudflare Dashboard > Workers & Pages > giapha-hotran > Settings > Variables and Secrets:
- GOOGLE_CLIENT_ID: Client ID cua Google OAuth Web application.
- GOOGLE_CLIENT_SECRET: secret tuong ung voi Client ID tren.

Ca hai nen duoc tao voi kieu Secret, khong luu trong GitHub, Wrangler hay chat. Bam Deploy de ap dung Worker secret. Secret GitHub Actions KHONG tu dong tro thanh secret cua Cloudflare Worker. Wrangler giu secret da cai, nhung co the ghi de cac plaintext vars duoc dat trong Dashboard.

## Google Cloud OAuth client

Google Cloud Console > Google Auth Platform > Clients > Web application. Authorized redirect URI phai khop CHINH XAC:

https://giapha-hotran.hotran.workers.dev/api/auth/social/google/callback

Authorized JavaScript origin (neu Google yeu cau):
https://giapha-hotran.hotran.workers.dev

Kiem tra Audience: External/Internal, publishing status va danh sach Test users neu OAuth app dang Testing.

## Kiem tra sau trien khai

1. Mo https://giapha-hotran.hotran.workers.dev/api/auth/providers; Google san sang khi response co "google":{"enabled":true}.
2. Neu google.enabled la false, dang nhap admin > An toan du lieu > Dang nhap Google, xem ten bien thieu va callback URI. GET /api/admin/auth/providers/status chi danh cho admin, khong cong khai du lieu secret.
3. Neu Google bao redirect_uri_mismatch, kiem tra exact redirect URI tren Google Cloud. Neu Google bao app Testing hoac user khong duoc cho phep, kiem tra OAuth consent Audience va Test users.
4. Thu dang ky bang tai khoan Google hop le, hoan tat callback va gui yeu cau de Ban quan tri duyet. Khong tu dong lien ket tai khoan da co chi vi email trung nhau.

**Gioi han:** Merge GitHub khong co nghia secret da duoc cai hay OAuth callback da thanh cong. Can kiem tra env cua Worker va luong dang nhap that. Khong gui Client Secret cho ChatGPT qua chat.
