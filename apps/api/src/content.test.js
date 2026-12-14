import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createApp } from "./index.js";

const origin = "http://localhost:5173";
const ADMIN_PASSWORD = "mat-khau-quan-tri-1";
const MEMBER_PASSWORD = "mat-khau-thanh-vien-1";
// Ảnh PNG 1x1 hợp lệ.
const PNG_COVER = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function withServer(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "family-archive-content-"));
  const app = createApp({ dbPath: path.join(dir, "test.sqlite") });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function request(urlPath, { method = "GET", body, cookie } = {}) {
    const headers = { Origin: origin };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (cookie) headers.Cookie = cookie;
    const response = await fetch(`${baseUrl}${urlPath}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const buffer = Buffer.from(await response.arrayBuffer());
    let json = null;
    try { json = buffer.length ? JSON.parse(buffer.toString("utf8")) : null; } catch { /* phản hồi nhị phân (ảnh) */ }
    return { status: response.status, body: json, buffer, headers: response.headers, cookie: response.headers.get("set-cookie")?.split(";")[0] };
  }

  try {
    const admin = await request("/api/auth/bootstrap", { method: "POST", body: { name: "Quản trị", email: "admin@example.com", password: ADMIN_PASSWORD } });
    assert.equal(admin.status, 201);
    await run(request, admin.cookie);
  } finally {
    server.close();
    await once(server, "close");
    app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function memberCookie(request, adminCookie) {
  await request("/api/auth/membership-requests", { method: "POST", body: { name: "Thành viên", email: "member@example.com", password: MEMBER_PASSWORD, reason: "Kết nối chi họ." } });
  const pending = await request("/api/admin/membership-requests", { cookie: adminCookie });
  await request(`/api/admin/membership-requests/${pending.body[0].id}/approve`, { method: "POST", cookie: adminCookie });
  const login = await request("/api/auth/login", { method: "POST", body: { email: "member@example.com", password: MEMBER_PASSWORD } });
  return login.cookie;
}

test("posts have full content, cover image, edit, delete and a public reading page", async () => {
  await withServer(async (request, admin) => {
    const member = await memberCookie(request, admin);
    const longContent = Array.from({ length: 30 }, (_, i) => `Đoạn văn số ${i + 1} của bài phả ký.`).join("\n\n");

    assert.equal((await request("/api/posts", { method: "POST", cookie: member, body: { title: "Không được phép" } })).status, 403);
    assert.equal((await request("/api/posts", { method: "POST", cookie: admin, body: { title: "   " } })).status, 400);
    assert.equal((await request("/api/posts", { method: "POST", cookie: admin, body: { title: "x".repeat(201) } })).status, 400);
    assert.equal((await request("/api/posts", { method: "POST", cookie: admin, body: { title: "Bìa lỗi", coverImage: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" } })).status, 400, "không nhận SVG làm ảnh bìa");
    assert.equal((await request("/api/posts", { method: "POST", cookie: admin, body: { title: "Bìa lỗi", coverImage: "https://example.com/a.png" } })).status, 400);
    assert.equal((await request("/api/posts", { method: "POST", cookie: admin, body: { title: "Quá dài", content: "a".repeat(50001) } })).status, 400);

    const created = await request("/api/posts", { method: "POST", cookie: admin, body: { title: "Phả ký dòng họ", category: "Phả ký", content: longContent, coverImage: PNG_COVER } });
    assert.equal(created.status, 201);
    const id = created.body.id;
    assert.equal(created.body.status, "Bản nháp");
    assert.equal(created.body.content, longContent);
    assert.ok(created.body.excerpt.length > 0 && created.body.excerpt.length < 260, "tự tạo tóm tắt từ nội dung");
    assert.match(created.body.coverUrl, new RegExp(`^/api/posts/${id}/cover\\?v=`));

    // Bản nháp: công khai không thấy, ảnh bìa chỉ quản trị viên
    assert.equal((await request(`/api/public/posts/${id}`)).status, 404);
    assert.equal((await request("/api/public")).body.posts.some((post) => post.id === id), false);
    assert.equal((await request(`/api/posts/${id}/cover`)).status, 404);
    assert.equal((await request(`/api/posts/${id}/cover`, { cookie: member })).status, 404);
    const draftCover = await request(`/api/posts/${id}/cover`, { cookie: admin });
    assert.equal(draftCover.status, 200);
    assert.equal(draftCover.headers.get("content-type"), "image/png");
    assert.equal(draftCover.headers.get("cache-control"), "private, no-store");
    assert.equal(draftCover.buffer.subarray(1, 4).toString("latin1"), "PNG");
    assert.equal((await request(`/api/posts/${id}`, { cookie: member })).status, 404, "thành viên không đọc được bản nháp");

    // Đăng bài
    const published = await request(`/api/posts/${id}`, { method: "PATCH", cookie: admin, body: { status: "Đã đăng" } });
    assert.equal(published.status, 200);
    assert.equal(published.body.content, longContent, "đổi trạng thái không làm mất nội dung");
    const detail = await request(`/api/public/posts/${id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.content, longContent);
    const listed = (await request("/api/public")).body.posts.find((post) => post.id === id);
    assert.ok(listed && !("content" in listed), "danh sách công khai không mang nội dung dài");
    const publicCover = await request(`/api/posts/${id}/cover`);
    assert.equal(publicCover.status, 200);
    assert.equal(publicCover.headers.get("cache-control"), "public, max-age=300");
    assert.equal((await request(`/api/posts/${id}`, { cookie: member })).body.content, longContent, "thành viên đọc được bài đã đăng");

    // Sửa nội dung, tiêu đề; xóa ảnh bìa
    const edited = await request(`/api/posts/${id}`, { method: "PATCH", cookie: admin, body: { title: "Phả ký (đã sửa)", content: "Nội dung ngắn đã sửa.", excerpt: "", coverImage: "" } });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.title, "Phả ký (đã sửa)");
    assert.equal(edited.body.content, "Nội dung ngắn đã sửa.");
    assert.equal(edited.body.excerpt, "Nội dung ngắn đã sửa.", "tóm tắt trống thì tự lấy từ nội dung");
    assert.equal(edited.body.coverUrl, "");
    assert.equal((await request(`/api/posts/${id}/cover`)).status, 404);
    assert.equal((await request(`/api/posts/${id}`, { method: "PATCH", cookie: admin, body: {} })).status, 400);
    assert.equal((await request(`/api/posts/${id}`, { method: "PATCH", cookie: admin, body: { status: "Linh tinh" } })).status, 400);
    assert.equal((await request("/api/posts/khong-co", { method: "PATCH", cookie: admin, body: { title: "x" } })).status, 404);
    assert.equal((await request(`/api/posts/${id}`, { method: "PATCH", cookie: member, body: { title: "x" } })).status, 403);

    // Xóa
    assert.equal((await request(`/api/posts/${id}`, { method: "DELETE", cookie: member })).status, 403);
    assert.equal((await request(`/api/posts/${id}`, { method: "DELETE", cookie: admin })).status, 204);
    assert.equal((await request(`/api/public/posts/${id}`)).status, 404);
    assert.equal((await request(`/api/posts/${id}`, { method: "DELETE", cookie: admin })).status, 404);

    const log = await request("/api/activity", { cookie: admin });
    assert.ok(log.body.some((entry) => entry.action.includes("đã xóa bài viết")));
  });
});

test("approving a member story keeps the whole story as the post content", async () => {
  await withServer(async (request, admin) => {
    const member = await memberCookie(request, admin);
    const story = `${"Câu chuyện về cụ tổ rất dài. ".repeat(40)}Hết.`;
    const sent = await request("/api/member/contributions", { method: "POST", cookie: member, body: { title: "Chuyện cụ tổ", story } });
    assert.equal(sent.status, 201);
    const pending = await request("/api/admin/contributions", { cookie: admin });
    const approved = await request(`/api/admin/contributions/${pending.body[0].id}/approve`, { method: "POST", cookie: admin });
    assert.ok([200, 201].includes(approved.status));
    const posts = (await request("/api/public")).body.posts;
    const post = posts.find((item) => item.title === "Chuyện cụ tổ");
    assert.ok(post && post.excerpt.length < story.length, "danh sách chỉ có phần tóm tắt");
    const detail = await request(`/api/public/posts/${post.id}`);
    assert.ok(detail.body.content.trim().startsWith("Câu chuyện về cụ tổ") && detail.body.content.endsWith("Hết."), "trang đọc có đủ câu chuyện");
  });
});

test("people carry a province, derived from the address and assignable in bulk", async () => {
  await withServer(async (request, admin) => {
    assert.equal((await request("/api/people", { method: "POST", cookie: admin, body: { name: "Sai tỉnh", province: "atlantis" } })).status, 400);
    const explicit = await request("/api/people", { method: "POST", cookie: admin, body: { name: "Chọn tay", province: "hue" } });
    assert.equal(explicit.status, 201);
    assert.equal(explicit.body.province, "hue");

    const derived = await request("/api/people", { method: "POST", cookie: admin, body: { name: "Ở Hội An", address: "12 Lê Lợi, Hội An, Quảng Nam" } });
    assert.equal(derived.body.province, "da-nang", "Quảng Nam cũ thuộc Đà Nẵng mới");
    const unknown = await request("/api/people", { method: "POST", cookie: admin, body: { name: "Nước ngoài", address: "Paris, Pháp" } });
    assert.equal(unknown.body.province, undefined);

    // Cập nhật địa chỉ: hồ sơ chưa có tỉnh thì tự suy ra, hồ sơ đã chọn tay thì giữ nguyên
    const moved = await request(`/api/people/${unknown.body.id}`, { method: "PATCH", cookie: admin, body: { address: "Thủ Dầu Một, Bình Dương" } });
    assert.equal(moved.body.province, "tp-ho-chi-minh");
    const keep = await request(`/api/people/${explicit.body.id}`, { method: "PATCH", cookie: admin, body: { address: "Cần Thơ" } });
    assert.equal(keep.body.province, "hue", "không ghi đè lựa chọn của quản trị viên");
    const cleared = await request(`/api/people/${explicit.body.id}`, { method: "PATCH", cookie: admin, body: { province: "" } });
    assert.equal(cleared.body.province, undefined);
    assert.equal((await request(`/api/people/${explicit.body.id}`, { method: "PATCH", cookie: admin, body: { province: "xyz" } })).status, 400);

    // Nhập CSV: nhận mã, tự suy ra từ địa chỉ, bỏ qua mã lạ
    const imported = await request("/api/people/import", { method: "POST", cookie: admin, body: { people: [{ name: "A", province: "can-tho" }, { name: "B", address: "Nha Trang, Khánh Hòa" }, { name: "C", province: "khong-co" }] } });
    assert.equal(imported.status, 201);
    assert.deepEqual(imported.body.people.map((person) => person.province || ""), ["can-tho", "khanh-hoa", ""]);

    // Gán hàng loạt
    const family = (await request("/api/family", { cookie: admin })).body.people;
    const ids = family.filter((person) => !person.province).slice(0, 5).map((person) => person.id);
    assert.equal(ids.length, 5);
    const member = await memberCookie(request, admin);
    assert.equal((await request("/api/people/bulk-province", { method: "POST", cookie: member, body: { ids, province: "hai-phong" } })).status, 403);
    assert.equal((await request("/api/people/bulk-province", { method: "POST", cookie: admin, body: { ids: [], province: "hai-phong" } })).status, 400);
    assert.equal((await request("/api/people/bulk-province", { method: "POST", cookie: admin, body: { ids, province: "" } })).status, 400);
    assert.equal((await request("/api/people/bulk-province", { method: "POST", cookie: admin, body: { ids: Array.from({ length: 501 }, (_, i) => `id${i}`), province: "hai-phong" } })).status, 400);
    const bulk = await request("/api/people/bulk-province", { method: "POST", cookie: admin, body: { ids: [...ids, "khong-ton-tai"], province: "hai-phong" } });
    assert.equal(bulk.status, 200);
    assert.equal(bulk.body.updated, 5, "chỉ đếm hồ sơ có thật");
    const after = (await request("/api/family", { cookie: admin })).body.people;
    assert.ok(ids.every((id) => after.find((person) => person.id === id).province === "hai-phong"));
  });
});

test("events validate solar and lunar dates and keep repeat and leap-month flags", async () => {
  await withServer(async (request, admin) => {
    const bad = (body) => request("/api/events", { method: "POST", cookie: admin, body: { title: "Giỗ", ...body } });
    assert.equal((await bad({ date: "không phải ngày" })).status, 400);
    assert.equal((await bad({ date: "31/04/2026" })).status, 400, "dương lịch: 31/4 không có");
    assert.equal((await bad({ date: "29/02/2027" })).status, 400);
    assert.equal((await bad({ date: "31/01/2026", lunar: true })).status, 400, "âm lịch: không có ngày 31");
    assert.equal((await bad({ date: "10/13/2026", lunar: true })).status, 400);
    assert.equal((await bad({ date: "10/10/1800" })).status, 400);

    const lunar = await bad({ date: "15/08/2026", lunar: true, lunarLeap: true, repeat: "yearly" });
    assert.equal(lunar.status, 201);
    assert.deepEqual([lunar.body.lunar, lunar.body.lunarLeap, lunar.body.repeat], [true, true, "yearly"]);

    const fromBrowserInput = await bad({ date: "2026-12-31" });
    assert.equal(fromBrowserInput.status, 201);
    assert.equal(fromBrowserInput.body.date, "31/12/2026", "ô chọn ngày yyyy-mm-dd được chuẩn hóa");
    assert.deepEqual([fromBrowserInput.body.lunarLeap, fromBrowserInput.body.repeat], [false, "none"]);

    // Chuyển về dương lịch thì bỏ cờ tháng nhuận
    const toSolar = await request(`/api/events/${lunar.body.id}`, { method: "PATCH", cookie: admin, body: { title: "Giỗ", date: "20/09/2026", lunar: false } });
    assert.equal(toSolar.status, 200);
    assert.deepEqual([toSolar.body.lunar, toSolar.body.lunarLeap, toSolar.body.repeat], [false, false, "yearly"]);
    assert.equal((await request(`/api/events/${lunar.body.id}`, { method: "PATCH", cookie: admin, body: { title: "Giỗ", date: "31/02/2026" } })).status, 400);

    const publicEvents = (await request("/api/public")).body.events;
    const found = publicEvents.find((event) => event.id === lunar.body.id);
    assert.ok(found && found.repeat === "yearly" && "lunarLeap" in found, "trang công khai nhận đủ thông tin lặp lại");
  });
});

test("the API and web copies of the province list stay identical", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const webCopy = path.resolve(here, "../../web/src/vietnamProvinces.js");
  if (!fs.existsSync(webCopy)) return; // máy chủ được triển khai riêng, không có thư mục web
  const normalize = (file) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  assert.equal(normalize(path.join(here, "provinces.js")), normalize(webCopy), "sửa danh sách tỉnh thì phải sửa CẢ HAI tệp (apps/api/src/provinces.js và apps/web/src/vietnamProvinces.js)");
});
