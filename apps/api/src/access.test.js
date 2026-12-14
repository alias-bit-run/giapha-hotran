import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "./index.js";

const origin = "http://localhost:5173";
let tempDir;
let dbPath;
let app;
let server;
let baseUrl;

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "family-archive-test-"));
  dbPath = path.join(tempDir, "test.sqlite");
  app = createApp({ dbPath });
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server?.listening) {
    server.close();
    await once(server, "close");
  }
  app?.close();
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
});

async function request(urlPath, { method = "GET", body, cookie, withOrigin = true, originHeader = origin, targetBaseUrl = baseUrl } = {}) {
  const headers = {};
  if (withOrigin) headers.Origin = originHeader;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;
  const response = await fetch(`${targetBaseUrl}${urlPath}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = response.status === 204 ? "" : await response.text();
  return {
    status: response.status,
    body: text ? JSON.parse(text) : null,
    cookie: response.headers.get("set-cookie")?.split(";")[0],
    cacheControl: response.headers.get("cache-control")
  };
}

test("public, member, and administrator routes enforce server-side roles", async () => {
  const status = await request("/api/auth/status");
  assert.equal(status.body.bootstrapRequired, true);

  const publicData = await request("/api/public");
  assert.equal(publicData.status, 200);
  assert.equal("people" in publicData.body, false);
  const contact = await request("/api/public/contact", {
    method: "POST",
    body: { name: "Khách liên hệ", email: "guest@example.com", message: "Xin thông tin liên lạc." }
  });
  assert.equal(contact.status, 201);
  assert.equal((await request("/api/family")).status, 401);
  assert.equal((await request("/api/admin/membership-requests")).status, 401);
  assert.equal((await request("/api/member/discussions")).status, 401);

  const bootstrap = await request("/api/auth/bootstrap", {
    method: "POST",
    body: { name: "Gia phả Admin", email: "admin@example.com", password: "a-secure-demo-password" }
  });
  assert.equal(bootstrap.status, 201);
  const adminCookie = bootstrap.cookie;
  assert.ok(adminCookie?.startsWith("family_session="));
  const memberData = await request("/api/family", { cookie: adminCookie });
  assert.equal(memberData.body.people.length, 200);
  assert.equal(memberData.cacheControl, "no-store");
  assert.equal((await request(`/api/admin/users/${bootstrap.body.user.id}/role`, {
    method: "PATCH",
    cookie: adminCookie,
    body: { role: "member" }
  })).status, 409);
  assert.equal((await request(`/api/admin/users/${bootstrap.body.user.id}`, {
    method: "DELETE",
    cookie: adminCookie
  })).status, 409);
  const privateMessages = await request("/api/admin/contact-messages", { cookie: adminCookie });
  assert.equal(privateMessages.status, 200);
  assert.equal(privateMessages.body[0].email, "guest@example.com");
  assert.equal((await request("/api/people", { method: "POST", cookie: adminCookie, body: { name: "Người mới" } })).status, 201);
  assert.equal((await request("/api/auth/bootstrap", {
    method: "POST",
    body: { name: "Khác", email: "other@example.com", password: "another-secure-password" }
  })).status, 409);

  const registration = await request("/api/auth/membership-requests", {
    method: "POST",
    body: { name: "Thành viên", email: "member@example.com", password: "a-member-secure-password", reason: "Xin kết nối chi họ." }
  });
  assert.equal(registration.status, 201);
  assert.equal((await request("/api/auth/login", {
    method: "POST",
    body: { email: "member@example.com", password: "a-member-secure-password" }
  })).status, 401);

  const pending = await request("/api/admin/membership-requests", { cookie: adminCookie });
  assert.equal(pending.status, 200);
  assert.equal(pending.body.length, 1);
  assert.equal("passwordHash" in pending.body[0], false);
  const approved = await request(`/api/admin/membership-requests/${pending.body[0].id}/approve`, {
    method: "POST",
    cookie: adminCookie
  });
  assert.equal(approved.status, 201);
  const memberLogin = await request("/api/auth/login", {
    method: "POST",
    body: { email: "member@example.com", password: "a-member-secure-password" }
  });
  assert.equal(memberLogin.status, 200);
  const memberCookie = memberLogin.cookie;

  assert.equal((await request("/api/family", { cookie: memberCookie })).status, 200);
  assert.equal((await request("/api/admin/contact-messages", { cookie: memberCookie })).status, 403);
  assert.equal((await request("/api/admin/settings", { method: "PATCH", cookie: memberCookie, body: { theme: "indigo" } })).status, 403);
  assert.equal((await request("/api/people", { method: "POST", cookie: memberCookie, body: { name: "Không được phép" } })).status, 403);
  assert.equal((await request("/api/admin/membership-requests", { cookie: memberCookie })).status, 403);
  const discussion = await request("/api/member/discussions", {
    method: "POST",
    cookie: memberCookie,
    body: { title: "Xác minh chi họ", body: "Có tư liệu gia đình cần đối chiếu." }
  });
  assert.equal(discussion.status, 201);
  const reply = await request(`/api/member/discussions/${discussion.body.id}/replies`, {
    method: "POST",
    cookie: memberCookie,
    body: { body: "Tôi có bản gia phả để tham khảo." }
  });
  assert.equal(reply.status, 201);
  assert.equal((await request("/api/member/discussions", { cookie: memberCookie })).body[0].replies.length, 1);
  const contribution = await request("/api/member/contributions", {
    method: "POST",
    cookie: memberCookie,
    body: { title: "Ký ức ngày giỗ", story: "Câu chuyện gia đình được gửi để duyệt." }
  });
  assert.equal(contribution.status, 201);
  assert.equal((await request(`/api/admin/contributions/${contribution.body.id}/approve`, {
    method: "POST",
    cookie: memberCookie
  })).status, 403);
  const publish = await request(`/api/admin/contributions/${contribution.body.id}/approve`, {
    method: "POST",
    cookie: adminCookie
  });
  assert.equal(publish.status, 201);
  assert.ok((await request("/api/public")).body.posts.some((post) => post.title === "Ký ức ngày giỗ"));

  assert.equal((await request(`/api/admin/users/${memberLogin.body.user.id}`, { method: "DELETE", cookie: adminCookie })).status, 204);
  assert.equal((await request("/api/family", { cookie: memberCookie })).status, 401);
  assert.equal((await request("/api/auth/logout", { method: "POST", withOrigin: false })).status, 403);
  assert.equal((await request("/api/auth/logout", { method: "POST", originHeader: "https://evil.example" })).status, 403);
  assert.equal((await request("/api/auth/logout", { method: "POST", originHeader: "http://localhost:5175", cookie: memberCookie })).status, 204);
  assert.equal((await request("/api/auth/logout", { method: "POST", originHeader: "http://192.168.28.150:5174", cookie: memberCookie })).status, 204);
});

test("persists sessions, family records, settings, messages, albums, and activity across restarts", async () => {
  const persistDbPath = path.join(tempDir, "persist.sqlite");
  let app1 = createApp({ dbPath: persistDbPath });
  let srv1 = app1.listen(0, "127.0.0.1");
  await once(srv1, "listening");
  const url1 = `http://127.0.0.1:${srv1.address().port}`;

  const bootstrap = await request("/api/auth/bootstrap", {
    method: "POST",
    targetBaseUrl: url1,
    body: { name: "Admin Bền Vững", email: "persist@example.com", password: "a-very-secure-password" }
  });
  assert.equal(bootstrap.status, 201);
  const adminCookie = bootstrap.cookie;

  const settingsRes = await request("/api/admin/settings", {
    method: "PATCH",
    targetBaseUrl: url1,
    cookie: adminCookie,
    body: { siteName: "Gia phả Họ Trần - Chi Bắc", theme: "indigo", templeAddress: "Số 10, Từ đường" }
  });
  assert.equal(settingsRes.status, 200);
  assert.equal(settingsRes.body.theme, "indigo");

  const albumRes = await request("/api/albums", {
    method: "POST",
    targetBaseUrl: url1,
    cookie: adminCookie,
    body: { title: "Lễ khánh thành từ đường", description: "Ảnh tư liệu" }
  });
  assert.equal(albumRes.status, 201);

  const spouseRes = await request("/api/people", {
    method: "POST",
    targetBaseUrl: url1,
    cookie: adminCookie,
    body: { name: "Trần Thị Bền", gender: "female", generation: 1 }
  });
  assert.equal(spouseRes.status, 201);

  const personRes = await request("/api/people", {
    method: "POST",
    targetBaseUrl: url1,
    cookie: adminCookie,
    body: { name: "Trần Văn Bền", gender: "male", generation: 1, spouseId: spouseRes.body.id }
  });
  assert.equal(personRes.status, 201);

  await request("/api/public/contact", {
    method: "POST",
    targetBaseUrl: url1,
    body: { name: "Người gửi", email: "sender@example.com", message: "Xin chào Ban liên lạc" }
  });
  const msgs1 = await request("/api/admin/contact-messages", { targetBaseUrl: url1, cookie: adminCookie });
  assert.equal(msgs1.body[0].read, false);
  const markRead = await request(`/api/admin/contact-messages/${msgs1.body[0].id}/read`, {
    method: "PATCH",
    targetBaseUrl: url1,
    cookie: adminCookie,
    body: { read: true }
  });
  assert.equal(markRead.status, 200);

  srv1.close();
  await once(srv1, "close");
  app1.close();

  const app2 = createApp({ dbPath: persistDbPath });
  const srv2 = app2.listen(0, "127.0.0.1");
  await once(srv2, "listening");
  const url2 = `http://127.0.0.1:${srv2.address().port}`;

  try {
    const statusAfter = await request("/api/auth/status", { targetBaseUrl: url2, cookie: adminCookie });
    assert.equal(statusAfter.body.bootstrapRequired, false);
    assert.equal(statusAfter.body.user?.email, "persist@example.com");

    const publicAfter = await request("/api/public", { targetBaseUrl: url2 });
    assert.equal(publicAfter.body.siteName, "Gia phả Họ Trần - Chi Bắc");
    assert.equal(publicAfter.body.theme, "indigo");
    assert.equal(publicAfter.body.templeAddress, "Số 10, Từ đường");

    const familyAfter = await request("/api/family", { targetBaseUrl: url2, cookie: adminCookie });
    assert.ok(familyAfter.body.people.some((p) => p.id === personRes.body.id));

    const albumsAfter = await request("/api/albums", { targetBaseUrl: url2, cookie: adminCookie });
    assert.ok(albumsAfter.body.some((a) => a.title === "Lễ khánh thành từ đường"));

    const msgsAfter = await request("/api/admin/contact-messages", { targetBaseUrl: url2, cookie: adminCookie });
    assert.equal(msgsAfter.body[0].read, true);

    const activityAfter = await request("/api/activity", { targetBaseUrl: url2, cookie: adminCookie });
    assert.ok(activityAfter.body.some((entry) => entry.action.includes("cấu hình website")));

    const deleteSpouse = await request(`/api/people/${spouseRes.body.id}`, {
      method: "DELETE",
      targetBaseUrl: url2,
      cookie: adminCookie
    });
    assert.equal(deleteSpouse.status, 204);
    const familyAfterDelete = await request("/api/family", { targetBaseUrl: url2, cookie: adminCookie });
    const updatedPerson = familyAfterDelete.body.people.find((p) => p.id === personRes.body.id);
    assert.equal(updatedPerson.spouseId, undefined);
  } finally {
    srv2.close();
    await once(srv2, "close");
    app2.close();
  }
});
