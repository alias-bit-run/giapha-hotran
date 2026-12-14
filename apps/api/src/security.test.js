import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "./index.js";

const origin = "http://localhost:5173";
const ADMIN_PASSWORD = "mat-khau-quan-tri-1";
const MEMBER_PASSWORD = "mat-khau-thanh-vien-1";

async function withServer(dbPath, run) {
  const app = createApp({ dbPath });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function request(urlPath, { method = "GET", body, cookie } = {}) {
    const headers = { Origin: origin };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (cookie) headers.Cookie = cookie;
    const response = await fetch(`${baseUrl}${urlPath}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = response.status === 204 ? "" : await response.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* phản hồi không phải JSON (ví dụ tệp tải về) */ }
    return { status: response.status, body: json, raw: text, headers: response.headers, cookie: response.headers.get("set-cookie")?.split(";")[0] };
  }

  try {
    await run(request, baseUrl);
  } finally {
    server.close();
    await once(server, "close");
    app.close();
  }
}

function tempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "family-archive-security-"));
  return { dir, dbPath: path.join(dir, "test.sqlite"), cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

async function bootstrapAdmin(request) {
  const result = await request("/api/auth/bootstrap", { method: "POST", body: { name: "Quản trị", email: "admin@example.com", password: ADMIN_PASSWORD } });
  assert.equal(result.status, 201);
  return result;
}

async function createMember(request, adminCookie) {
  const registration = await request("/api/auth/membership-requests", {
    method: "POST",
    body: { name: "Thành viên", email: "member@example.com", password: MEMBER_PASSWORD, reason: "Kết nối chi họ." }
  });
  assert.equal(registration.status, 201);
  const pending = await request("/api/admin/membership-requests", { cookie: adminCookie });
  const approved = await request(`/api/admin/membership-requests/${pending.body[0].id}/approve`, { method: "POST", cookie: adminCookie });
  assert.equal(approved.status, 201);
  const login = await request("/api/auth/login", { method: "POST", body: { email: "member@example.com", password: MEMBER_PASSWORD } });
  assert.equal(login.status, 200);
  return { cookie: login.cookie, id: login.body.user.id };
}

test("API responses carry security headers", async () => {
  const { dbPath, cleanup } = tempDb();
  try {
    await withServer(dbPath, async (request) => {
      const response = await request("/api/health");
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      assert.equal(response.headers.get("x-frame-options"), "DENY");
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      assert.match(response.headers.get("content-security-policy"), /frame-ancestors 'none'/);
      assert.equal(response.headers.get("x-powered-by"), null);
    });
  } finally { cleanup(); }
});

test("users change their own password and other sessions are signed out", async () => {
  const { dbPath, cleanup } = tempDb();
  try {
    await withServer(dbPath, async (request) => {
      const admin = await bootstrapAdmin(request);
      const secondLogin = await request("/api/auth/login", { method: "POST", body: { email: "admin@example.com", password: ADMIN_PASSWORD } });
      assert.equal(secondLogin.status, 200);

      assert.equal((await request("/api/auth/change-password", { method: "POST", body: { currentPassword: "x", newPassword: "mat-khau-moi-12345" } })).status, 401, "cần đăng nhập");
      assert.equal((await request("/api/auth/change-password", { method: "POST", cookie: admin.cookie, body: { currentPassword: "sai-mat-khau-roi", newPassword: "mat-khau-moi-12345" } })).status, 401);
      assert.equal((await request("/api/auth/change-password", { method: "POST", cookie: admin.cookie, body: { currentPassword: ADMIN_PASSWORD, newPassword: "ngan" } })).status, 400);
      assert.equal((await request("/api/auth/change-password", { method: "POST", cookie: admin.cookie, body: { currentPassword: ADMIN_PASSWORD, newPassword: ADMIN_PASSWORD } })).status, 400);

      const changed = await request("/api/auth/change-password", { method: "POST", cookie: admin.cookie, body: { currentPassword: ADMIN_PASSWORD, newPassword: "mat-khau-moi-12345" } });
      assert.equal(changed.status, 200);
      assert.equal(changed.body.user.mustChangePassword, false);

      assert.equal((await request("/api/family", { cookie: admin.cookie })).status, 200, "phiên hiện tại được giữ");
      assert.equal((await request("/api/family", { cookie: secondLogin.cookie })).status, 401, "phiên khác bị đăng xuất");
      assert.equal((await request("/api/auth/login", { method: "POST", body: { email: "admin@example.com", password: ADMIN_PASSWORD } })).status, 401, "mật khẩu cũ hết hiệu lực");
      assert.equal((await request("/api/auth/login", { method: "POST", body: { email: "admin@example.com", password: "mat-khau-moi-12345" } })).status, 200);
    });
  } finally { cleanup(); }
});

test("administrators issue a temporary password that must be changed before anything else", async () => {
  const { dbPath, cleanup } = tempDb();
  try {
    await withServer(dbPath, async (request) => {
      const admin = await bootstrapAdmin(request);
      const member = await createMember(request, admin.cookie);

      assert.equal((await request(`/api/admin/users/${member.id}/reset-password`, { method: "POST", cookie: member.cookie })).status, 403, "thành viên không được cấp");
      assert.equal((await request(`/api/admin/users/${admin.body.user.id}/reset-password`, { method: "POST", cookie: admin.cookie })).status, 409, "không tự cấp cho mình");
      assert.equal((await request("/api/admin/users/khong-ton-tai/reset-password", { method: "POST", cookie: admin.cookie })).status, 404);

      const reset = await request(`/api/admin/users/${member.id}/reset-password`, { method: "POST", cookie: admin.cookie });
      assert.equal(reset.status, 200);
      assert.equal(reset.body.temporaryPassword.length, 16);
      assert.equal(reset.headers.get("cache-control"), "no-store");

      assert.equal((await request("/api/family", { cookie: member.cookie })).status, 401, "phiên cũ của thành viên bị hủy");
      assert.equal((await request("/api/auth/login", { method: "POST", body: { email: "member@example.com", password: MEMBER_PASSWORD } })).status, 401);

      const tempLogin = await request("/api/auth/login", { method: "POST", body: { email: "member@example.com", password: reset.body.temporaryPassword } });
      assert.equal(tempLogin.status, 200);
      assert.equal(tempLogin.body.user.mustChangePassword, true);

      const blocked = await request("/api/family", { cookie: tempLogin.cookie });
      assert.equal(blocked.status, 403);
      assert.equal(blocked.body.code, "PASSWORD_CHANGE_REQUIRED");
      const statusWhileBlocked = await request("/api/auth/status", { cookie: tempLogin.cookie });
      assert.equal(statusWhileBlocked.body.user.mustChangePassword, true);

      const changed = await request("/api/auth/change-password", { method: "POST", cookie: tempLogin.cookie, body: { currentPassword: reset.body.temporaryPassword, newPassword: "mat-khau-rieng-cua-toi-1" } });
      assert.equal(changed.status, 200);
      assert.equal((await request("/api/family", { cookie: tempLogin.cookie })).status, 200);

      const log = await request("/api/activity", { cookie: admin.cookie });
      assert.ok(log.body.some((entry) => entry.action.includes("mật khẩu tạm")));
      assert.ok(!log.raw.includes(reset.body.temporaryPassword), "nhật ký không được chứa mật khẩu tạm");
    });
  } finally { cleanup(); }
});

test("rate limits persist across restarts and apply to login and public forms", async () => {
  const { dbPath, cleanup } = tempDb();
  try {
    await withServer(dbPath, async (request) => {
      await bootstrapAdmin(request);
      for (let attempt = 0; attempt < 10; attempt += 1) {
        assert.equal((await request("/api/auth/login", { method: "POST", body: { email: "admin@example.com", password: "sai-mat-khau-so-" + attempt } })).status, 401);
      }
      const locked = await request("/api/auth/login", { method: "POST", body: { email: "admin@example.com", password: ADMIN_PASSWORD } });
      assert.equal(locked.status, 429, "đúng mật khẩu vẫn bị khóa khi đang bị giới hạn");
      assert.ok(Number(locked.headers.get("retry-after")) > 0);

      for (let sent = 0; sent < 8; sent += 1) {
        assert.equal((await request("/api/public/contact", { method: "POST", body: { name: "Khách", email: "khach@example.com", message: `Lời nhắn ${sent}` } })).status, 201);
      }
      assert.equal((await request("/api/public/contact", { method: "POST", body: { name: "Khách", email: "khach@example.com", message: "Lời nhắn thừa" } })).status, 429);
    });

    // Khởi động lại máy chủ: giới hạn vẫn còn hiệu lực vì lưu trong SQLite.
    await withServer(dbPath, async (request) => {
      assert.equal((await request("/api/auth/login", { method: "POST", body: { email: "admin@example.com", password: ADMIN_PASSWORD } })).status, 429);
      assert.equal((await request("/api/public/contact", { method: "POST", body: { name: "Khách", email: "khach@example.com", message: "Sau khi khởi động lại" } })).status, 429);
    });
  } finally { cleanup(); }
});

test("administrators download a consistent database backup without live sessions", async () => {
  const { dir, dbPath, cleanup } = tempDb();
  try {
    await withServer(dbPath, async (request, baseUrl) => {
      const admin = await bootstrapAdmin(request);
      const member = await createMember(request, admin.cookie);

      assert.equal((await request("/api/admin/backup")).status, 401);
      assert.equal((await request("/api/admin/backup", { cookie: member.cookie })).status, 403);

      const response = await fetch(`${baseUrl}/api/admin/backup`, { headers: { Cookie: admin.cookie } });
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-disposition"), /attachment; filename="family-archive-\d{8}-\d{6}\.sqlite"/);
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.equal(bytes.subarray(0, 15).toString("latin1"), "SQLite format 3");

      const backupFile = path.join(dir, "downloaded.sqlite");
      fs.writeFileSync(backupFile, bytes);
      const copy = new DatabaseSync(backupFile);
      try {
        assert.equal(copy.prepare("SELECT COUNT(*) AS total FROM users").get().total, 2);
        assert.equal(copy.prepare("SELECT COUNT(*) AS total FROM sessions").get().total, 0, "bản sao lưu không chứa phiên đăng nhập");
        assert.equal(copy.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
      } finally { copy.close(); }

      const log = await request("/api/activity", { cookie: admin.cookie });
      assert.ok(log.body.some((entry) => entry.action.includes("bản sao lưu")));
      // Tệp tạm được xóa ngay sau khi gửi xong; chờ tối đa 2 giây để việc xóa bất đồng bộ hoàn tất.
      const leftovers = () => fs.readdirSync(os.tmpdir()).filter((name) => /^family-archive-[0-9a-f-]{36}\.sqlite$/.test(name));
      for (let waited = 0; waited < 40 && leftovers().length > 0; waited += 1) await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(leftovers().length, 0, "tệp tạm phải được dọn sau khi tải");
    });
  } finally { cleanup(); }
});

test('admin creates, locks and unlocks accounts and exports activity', async () => {
 const {dbPath,cleanup}=tempDb();
 try { await withServer(dbPath, async request => {
  const admin=await bootstrapAdmin(request); const cookie=admin.cookie;
  const created=await request('/api/admin/users',{method:'POST',cookie,body:{name:'New member',email:'new@example.com'}});
  assert.equal(created.status,201); assert.ok(created.body.mustChangePassword);
  const login=await request('/api/auth/login',{method:'POST',body:{email:'new@example.com',password:created.body.temporaryPassword}});
  assert.equal(login.status,200);
  const id=created.body.id;
  assert.equal((await request(`/api/admin/users/${id}`,{method:'DELETE',cookie})).status,204);
  assert.equal((await request('/api/auth/login',{method:'POST',body:{email:'new@example.com',password:created.body.temporaryPassword}})).status,401);
  assert.equal((await request(`/api/admin/users/${id}/unlock`,{method:'POST',cookie})).status,200);
  const list=await request('/api/admin/users',{cookie}); assert.ok(list.body.find(u=>u.id===id).lastLoginAt);
  const logs=await request('/api/admin/activity?action='+encodeURIComponent('mở khóa'),{cookie}); assert.equal(logs.body.total,1);
  const csv=await request('/api/admin/activity?format=csv',{cookie}); assert.equal(csv.status,200); assert.match(csv.raw,/new@example.com/);
 }); } finally {cleanup();}
});
