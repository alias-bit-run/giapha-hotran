import { randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import express from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createStore, defaultDbPath, summarizeText } from "./db.js";
import { isProvinceKey, matchProvince } from "./provinces.js";

const SESSION_COOKIE = "family_session";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_PASSWORD_LENGTH = 200;
const trustedOrigins = new Set((process.env.APP_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173").split(",").map((origin) => origin.trim()).filter(Boolean));

function isTrustedOrigin(origin) {
  if (!origin) return false;
  if (trustedOrigins.has(origin)) return true;
  if (process.env.NODE_ENV !== "production") {
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
    try {
      const { protocol, hostname } = new URL(origin);
      if (protocol !== "http:") return false;
      const octets = hostname.split(".").map(Number);
      if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) return false;
      const [first, second] = octets;
      return first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168);
    } catch {
      return false;
    }
  }
  return false;
}

function getCookie(req, name) {
  const cookies = String(req.headers.cookie || "").split(";").map((part) => part.trim());
  const cookie = cookies.find((part) => part.startsWith(`${name}=`));
  try {
    return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : "";
  } catch {
    return "";
  }
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role, mustChangePassword: Boolean(user.mustChangePassword) };
}

// Header bảo mật cho mọi phản hồi của API (API chỉ trả JSON/tệp tải về nên CSP đặt ở mức chặt nhất).
function securityHeaders(_req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  res.setHeader("Content-Security-Policy", "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  if (process.env.NODE_ENV === "production") res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  next();
}

// Mật khẩu tạm dễ đọc: bỏ các ký tự dễ nhầm (0/O, 1/l/I).
const TEMP_PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
function generateTemporaryPassword(length = 16) {
  return Array.from({ length }, () => TEMP_PASSWORD_ALPHABET[randomInt(TEMP_PASSWORD_ALPHABET.length)]).join("");
}

// Dùng khi email không tồn tại để thời gian phản hồi không lộ email nào có tài khoản.
const DUMMY_PASSWORD_HASH = hashPassword("mat-khau-gia-de-doi-thoi-gian");

function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

function verifyPassword(password, savedHash) {
  const [salt, hash] = String(savedHash || "").split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function validCredentials(name, email, password) {
  return typeof name === "string" && name.trim().length >= 2 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email)) &&
    typeof password === "string" && password.length >= 12;
}

function sanitizePersonPatch(body = {}) {
  const patch = {};
  if (body.name !== undefined) patch.name = String(body.name).trim();
  if (body.gender !== undefined) patch.gender = body.gender === "female" ? "female" : "male";
  if (body.generation !== undefined) patch.generation = Math.max(1, Number(body.generation) || 1);
  if (body.relation !== undefined) patch.relation = String(body.relation || "").trim();
  if (body.birth !== undefined) patch.birth = String(body.birth || "").trim();
  if (body.death !== undefined) patch.death = String(body.death || "").trim();
  if (body.spouseId !== undefined) patch.spouseId = String(body.spouseId || "").trim();
  if (body.parentIds !== undefined) {
    patch.parentIds = Array.isArray(body.parentIds) ? body.parentIds.map((id) => String(id).trim()).filter(Boolean) : [];
  }
  if (body.branch !== undefined) patch.branch = String(body.branch || "").trim();
  if (body.address !== undefined) patch.address = String(body.address || "").trim();
  if (body.bio !== undefined) patch.bio = String(body.bio || "").trim();
  if (body.photo !== undefined) patch.photo = String(body.photo || "");
  // Tỉnh/thành lưu dưới dạng mã (ví dụ "da-nang"); mã lạ bị bỏ thành rỗng ở bước làm sạch, các route ghi trả lỗi 400 trước đó.
  if (body.province !== undefined) patch.province = isProvinceKey(String(body.province || "")) ? String(body.province) : "";
  return patch;
}

function provinceError(body) {
  if (body?.province === undefined || body.province === "" || body.province === null) return null;
  return isProvinceKey(String(body.province)) ? null : "Tỉnh/thành không hợp lệ.";
}

// Hồ sơ chưa có tỉnh/thành thì suy ra từ địa chỉ (nếu nhận ra được).
function withDerivedProvince(person) {
  if (person.province || !person.address) return person;
  const match = matchProvince(person.address);
  return match ? { ...person, province: match.key } : person;
}

const EVENT_DATE_PATTERN = /^(\d{2})\/(\d{2})\/(\d{4})$/;

// Chấp nhận "yyyy-mm-dd" (ô chọn ngày của trình duyệt) và chuẩn hóa về "dd/mm/yyyy".
function normalizeEventDate(value) {
  const text = String(value || "").trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : text;
}

function eventDateError(date, lunar) {
  const match = EVENT_DATE_PATTERN.exec(date || "");
  if (!match) return "Ngày sự kiện phải có dạng dd/mm/yyyy.";
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 1900 || year > 2199) return "Năm của sự kiện phải nằm trong khoảng 1900–2199.";
  if (lunar) return day < 1 || day > 30 || month < 1 || month > 12 ? "Ngày âm lịch phải từ 1 đến 30 và tháng từ 1 đến 12." : null;
  return day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate() && month >= 1 && month <= 12 ? null : "Ngày dương lịch này không tồn tại.";
}

function sanitizeEventPatch(body = {}) {
  const patch = {};
  if (body.title !== undefined) patch.title = String(body.title).trim();
  if (body.date !== undefined) patch.date = normalizeEventDate(body.date);
  if (body.lunar !== undefined) patch.lunar = Boolean(body.lunar);
  if (body.lunarLeap !== undefined) patch.lunarLeap = Boolean(body.lunarLeap);
  if (body.repeat !== undefined) patch.repeat = body.repeat === "yearly" ? "yearly" : "none";
  if (patch.lunar === false) patch.lunarLeap = false;
  if (body.location !== undefined) patch.location = String(body.location || "").trim();
  if (body.description !== undefined) patch.description = String(body.description || "").trim();
  if (body.reminder !== undefined) patch.reminder = Boolean(body.reminder);
  if (body.public !== undefined) patch.public = Boolean(body.public);
  return patch;
}

const POST_LIMITS = { title: 200, category: 60, excerpt: 600, content: 50000 };
const COVER_PATTERN = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
const MAX_COVER_BYTES = 1.5 * 1024 * 1024;

// Làm sạch dữ liệu bài viết. partial = true (PATCH): chỉ xét trường được gửi. Không cho SVG làm ảnh bìa (có thể chứa script).
function readPostFields(body = {}, { partial = false } = {}) {
  const fields = {};
  if (body.title !== undefined || !partial) {
    const title = String(body.title ?? "").trim();
    if (!title) return { error: "Tiêu đề bài viết là bắt buộc." };
    if (title.length > POST_LIMITS.title) return { error: `Tiêu đề tối đa ${POST_LIMITS.title} ký tự.` };
    fields.title = title;
  }
  if (body.category !== undefined) {
    const category = String(body.category || "").trim() || "Tin tức";
    if (category.length > POST_LIMITS.category) return { error: `Chuyên mục tối đa ${POST_LIMITS.category} ký tự.` };
    fields.category = category;
  }
  if (body.excerpt !== undefined) {
    const excerpt = String(body.excerpt || "").trim();
    if (excerpt.length > POST_LIMITS.excerpt) return { error: `Tóm tắt tối đa ${POST_LIMITS.excerpt} ký tự.` };
    fields.excerpt = excerpt;
  }
  if (body.content !== undefined) {
    const content = String(body.content || "").replace(/\r\n?/g, "\n").trim();
    if (content.length > POST_LIMITS.content) return { error: `Nội dung tối đa ${POST_LIMITS.content} ký tự.` };
    fields.content = content;
  }
  if (body.status !== undefined) {
    if (body.status !== "Bản nháp" && body.status !== "Đã đăng") return { error: "Trạng thái bài viết không hợp lệ." };
    fields.status = body.status;
  }
  if (body.coverImage !== undefined) {
    const cover = String(body.coverImage || "");
    if (cover) {
      const match = COVER_PATTERN.exec(cover);
      if (!match) return { error: "Ảnh bìa phải là JPEG, PNG hoặc WebP." };
      if (Buffer.from(match[2], "base64").length > MAX_COVER_BYTES) return { error: "Ảnh bìa tối đa 1,5 MB." };
    }
    fields.coverImage = cover;
  }
  return { fields };
}

function withCoverUrl(post) {
  return { ...post, coverUrl: post.hasCover ? `/api/posts/${post.id}/cover?v=${encodeURIComponent(post.updatedAt || "")}` : "" };
}

function getSpouseValidationError(people, person, changes) {
  const spouseId = changes.spouseId !== undefined
    ? changes.spouseId
    : (person.spouseId || people.find((member) => member.id !== person.id && member.spouseId === person.id)?.id);
  if (!spouseId) return null;
  const spouse = people.find((member) => member.id === spouseId);
  if (!spouse) return "Không tìm thấy người phối ngẫu.";
  if (spouse.id === person.id || spouse.gender === (changes.gender || person.gender || "male")) {
    return "Phối ngẫu phải gồm một nam và một nữ.";
  }
  return null;
}

export function createApp({ dbPath = defaultDbPath } = {}) {
  const store = createStore(dbPath);
  const adminBootstrapToken = process.env.ADMIN_BOOTSTRAP_TOKEN || "";
  const app = express();
  app.disable("x-powered-by");
  // Phía sau proxy/nginx: đặt TRUST_PROXY (ví dụ 1 hoặc "loopback") để req.ip là IP khách thật,
  // nếu không giới hạn tần suất sẽ coi mọi người là cùng một IP của proxy.
  if (process.env.TRUST_PROXY) {
    const value = process.env.TRUST_PROXY.trim();
    app.set("trust proxy", /^\d+$/.test(value) ? Number(value) : value === "true" ? true : value);
  }

  app.locals.store = store;
  app.close = () => store.close();

  app.use(securityHeaders);
  app.use(express.json({ limit: "3mb" }));

  app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    if (!isTrustedOrigin(req.get("origin"))) return res.status(403).json({ error: "Yêu cầu không cùng nguồn gốc được phép." });
    next();
  });

  function getSessionUser(req) {
    return store.getSessionUser(getCookie(req, SESSION_COOKIE));
  }

  function requireAuth(req, res, next) {
    const user = getSessionUser(req);
    if (!user) return res.status(401).json({ error: "Vui lòng đăng nhập để tiếp tục." });
    if (user.mustChangePassword && req.path !== "/api/auth/change-password") {
      return res.status(403).json({ error: "Bạn cần đổi mật khẩu tạm trước khi tiếp tục.", code: "PASSWORD_CHANGE_REQUIRED" });
    }
    req.user = user;
    next();
  }

  // Giới hạn số lần gọi theo khóa (mặc định theo IP), lưu bền trong SQLite.
  function rateLimit(bucket, max, windowMs, message, keyOf = (req) => req.ip || "unknown") {
    return (req, res, next) => {
      const result = store.rateLimitConsume(bucket, keyOf(req), max, windowMs);
      if (!result.allowed) {
        res.setHeader("Retry-After", String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
        return res.status(429).json({ error: message });
      }
      next();
    };
  }
  const byUser = (req) => `user:${req.user?.id || req.ip || "unknown"}`;

  function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== "admin") return res.status(403).json({ error: "Chỉ quản trị viên mới có quyền thực hiện thao tác này." });
    next();
  }

  function createSession(res, user) {
    const token = randomBytes(32).toString("base64url");
    store.createSession(token, user.id, Date.now() + SESSION_TTL_MS);
    store.markLogin(user.id);
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.setHeader("Set-Cookie", `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure}`);
  }

  function clearSession(req, res) {
    store.deleteSession(getCookie(req, SESSION_COOKIE));
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`);
  }

  app.get("/api/health", (_req, res) => res.json({ status: "ok", storage: "sqlite" }));

  app.get("/api/auth/status", (req, res) => {
    const user = getSessionUser(req);
    res.json({
      bootstrapRequired: store.countUsers() === 0,
      bootstrapEnabled: process.env.NODE_ENV !== "production" || Boolean(adminBootstrapToken),
      bootstrapTokenRequired: Boolean(adminBootstrapToken),
      user: user ? publicUser(user) : null
    });
  });

  app.post("/api/auth/bootstrap", rateLimit("bootstrap", 10, HOUR_MS, "Quá nhiều lần thử khởi tạo. Hãy thử lại sau."), (req, res) => {
    if (store.countUsers() > 0) return res.status(409).json({ error: "Không thể khởi tạo quản trị viên đầu tiên lần nữa." });
    if (process.env.NODE_ENV === "production" && !adminBootstrapToken) {
      return res.status(503).json({ error: "Chưa cấu hình ADMIN_BOOTSTRAP_TOKEN để khởi tạo quản trị viên an toàn." });
    }
    if (adminBootstrapToken && req.body?.bootstrapToken !== adminBootstrapToken) {
      return res.status(403).json({ error: "Mã khởi tạo quản trị viên không đúng." });
    }
    const { name, email, password } = req.body || {};
    if (!validCredentials(name, email, password)) return res.status(400).json({ error: "Họ tên, email hợp lệ và mật khẩu tối thiểu 12 ký tự là bắt buộc." });
    const user = store.createUser({
      id: randomUUID(),
      name: name.trim(),
      email: normalizeEmail(email),
      passwordHash: hashPassword(password),
      role: "admin",
      status: "active"
    });
    store.recordActivity(user.name, "đã khởi tạo tài khoản quản trị viên đầu tiên");
    createSession(res, user);
    res.status(201).json({ user: publicUser(user) });
  });

  app.post("/api/auth/membership-requests", rateLimit("membership", 5, HOUR_MS, "Bạn đã gửi quá nhiều yêu cầu. Hãy thử lại sau."), (req, res) => {
    const { name, email, password, reason = "" } = req.body || {};
    const normalizedEmail = normalizeEmail(email);
    if (!validCredentials(name, normalizedEmail, password)) return res.status(400).json({ error: "Họ tên, email hợp lệ và mật khẩu tối thiểu 12 ký tự là bắt buộc." });
    if (store.getUserByEmail(normalizedEmail) || store.hasPendingMembershipRequest(normalizedEmail)) {
      return res.status(409).json({ error: "Email này đã có tài khoản hoặc yêu cầu đang chờ duyệt." });
    }
    const request = {
      id: randomUUID(),
      name: name.trim(),
      email: normalizedEmail,
      passwordHash: hashPassword(password),
      reason: String(reason).trim().slice(0, 1000),
      status: "pending",
      createdAt: new Date().toISOString()
    };
    store.createMembershipRequest(request);
    store.recordActivity(request.name, "đã gửi yêu cầu gia nhập dòng họ");
    res.status(201).json({ status: request.status, message: "Yêu cầu đã được gửi đến Ban quản trị để xét duyệt." });
  });

  app.post("/api/public/contact", rateLimit("contact", 8, HOUR_MS, "Bạn đã gửi quá nhiều lời nhắn. Hãy thử lại sau."), (req, res) => {
    const { name, email, message } = req.body || {};
    if (typeof name !== "string" || name.trim().length < 2 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email)) ||
        typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ error: "Họ tên, email hợp lệ và nội dung lời nhắn là bắt buộc." });
    }
    store.createPublicMessage({
      id: randomUUID(),
      name: name.trim().slice(0, 120),
      email: normalizeEmail(email),
      subject: "Lời nhắn từ website",
      message: message.trim().slice(0, 3000),
      createdAt: new Date().toISOString(),
      read: false
    });
    res.status(201).json({ message: "Đã gửi lời nhắn đến Ban liên lạc." });
  });

  app.post("/api/auth/login", (req, res) => {
    const ipKey = req.ip || "unknown";
    const email = normalizeEmail(req.body?.email).slice(0, 254);
    const blocked = [store.rateLimitStatus("login-ip", ipKey, 10), store.rateLimitStatus("login-email", email || "-", 20)].find((status) => status.blocked);
    if (blocked) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil(blocked.retryAfterMs / 1000))));
      return res.status(429).json({ error: "Tạm khóa đăng nhập do thử sai nhiều lần. Hãy thử lại sau 15 phút." });
    }
    const user = store.getUserByEmail(email);
    const passwordOk = verifyPassword(String(req.body?.password || ""), user ? user.passwordHash : DUMMY_PASSWORD_HASH);
    if (!user || user.status !== "active" || !passwordOk) {
      store.rateLimitRecord("login-ip", ipKey, LOGIN_WINDOW_MS);
      if (email) store.rateLimitRecord("login-email", email, LOGIN_WINDOW_MS);
      return res.status(401).json({ error: "Email hoặc mật khẩu không đúng, hoặc tài khoản chưa được duyệt." });
    }
    // Chỉ xóa bộ đếm theo email; bộ đếm theo IP tự hết hạn để kẻ có một tài khoản hợp lệ không "làm mới" được lượt đoán.
    store.rateLimitReset("login-email", email);
    createSession(res, user);
    res.json({ user: publicUser(user) });
  });

  app.post("/api/auth/logout", (req, res) => {
    clearSession(req, res);
    res.status(204).end();
  });

  app.post("/api/auth/change-password", requireAuth, (req, res) => {
    const bucket = "change-password";
    const key = `user:${req.user.id}`;
    const blocked = store.rateLimitStatus(bucket, key, 5);
    if (blocked.blocked) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil(blocked.retryAfterMs / 1000))));
      return res.status(429).json({ error: "Nhập sai mật khẩu hiện tại quá nhiều lần. Hãy thử lại sau 15 phút." });
    }
    const { currentPassword, newPassword } = req.body || {};
    const account = store.getUserById(req.user.id);
    if (!account || typeof currentPassword !== "string" || !verifyPassword(currentPassword, account.passwordHash)) {
      store.rateLimitRecord(bucket, key, LOGIN_WINDOW_MS);
      return res.status(401).json({ error: "Mật khẩu hiện tại không đúng." });
    }
    if (typeof newPassword !== "string" || newPassword.length < 12 || newPassword.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `Mật khẩu mới phải có từ 12 đến ${MAX_PASSWORD_LENGTH} ký tự.` });
    }
    if (newPassword === currentPassword) return res.status(400).json({ error: "Mật khẩu mới phải khác mật khẩu hiện tại." });
    const updated = store.setUserPassword(account.id, hashPassword(newPassword), { mustChange: false, keepToken: getCookie(req, SESSION_COOKIE) });
    store.rateLimitReset(bucket, key);
    store.recordActivity(account.name, "đã đổi mật khẩu");
    res.json({ user: publicUser(updated), message: "Đã đổi mật khẩu. Các phiên đăng nhập khác đã bị đăng xuất." });
  });

  app.get("/api/public", (_req, res) => {
    const settings = store.getSettings();
    res.json({
      name: settings.name,
      description: settings.description,
      siteName: settings.siteName,
      siteIntro: settings.siteIntro,
      theme: settings.theme,
      templeAddress: settings.templeAddress,
      menuItems: settings.menuItems,
      posts: store.listPosts(false).map(withCoverUrl),
      events: store.listEvents()
        .filter((event) => event.public !== false)
        .map(({ id, title, date, lunar, lunarLeap, repeat, location, description }) => ({ id, title, date, lunar, lunarLeap, repeat, location, description }))
    });
  });

  app.get("/api/public/posts/:id", (req, res) => {
    const post = store.getPost(req.params.id);
    if (!post || post.status !== "Đã đăng") return res.status(404).json({ error: "Không tìm thấy bài viết." });
    res.json(withCoverUrl(post));
  });

  app.get("/api/family", requireAuth, (_req, res) => {
    const settings = store.getSettings();
    res.json({
      id: settings.id,
      name: settings.name,
      description: settings.description,
      settings,
      people: store.listPeople(),
      events: store.listEvents()
    });
  });

  app.get("/api/stats/provinces", requireAuth, (_req, res) => {
    res.json(store.countByProvince());
  });

  app.get("/api/admin/settings", requireAuth, requireAdmin, (_req, res) => {
    res.json(store.getSettings());
  });

  app.patch("/api/admin/settings", requireAuth, requireAdmin, (req, res) => {
    const updated = store.updateSettings(req.body || {});
    store.recordActivity(req.user.name, "đã cập nhật cấu hình website dòng họ");
    res.json(updated);
  });

  // Tải bản sao lưu toàn bộ cơ sở dữ liệu (đã bỏ phiên đăng nhập). Tệp chứa mật khẩu đã băm và dữ liệu gia đình: cất giữ cẩn thận.
  app.get("/api/admin/backup", requireAuth, requireAdmin, rateLimit("backup", 10, HOUR_MS, "Bạn tải sao lưu quá nhiều lần. Hãy thử lại sau.", byUser), (req, res) => {
    const stamp = new Date().toISOString().replace(/\.\d+Z$/, "").replace(/[-:]/g, "").replace("T", "-");
    const tempFile = path.join(os.tmpdir(), `family-archive-${randomUUID()}.sqlite`);
    try {
      store.backupTo(tempFile);
    } catch {
      fs.rmSync(tempFile, { force: true });
      return res.status(500).json({ error: "Không thể tạo bản sao lưu." });
    }
    store.recordActivity(req.user.name, "đã tải bản sao lưu cơ sở dữ liệu");
    res.download(tempFile, `family-archive-${stamp}.sqlite`, (error) => {
      fs.rm(tempFile, { force: true }, () => {});
      if (error && !res.headersSent) res.status(500).json({ error: "Không thể gửi bản sao lưu." });
    });
  });

  app.get("/api/posts", requireAuth, (req, res) => {
    res.json(store.listPosts(req.user.role === "admin").map(withCoverUrl));
  });

  app.get("/api/posts/:id", requireAuth, (req, res) => {
    const post = store.getPost(req.params.id);
    if (!post || (post.status !== "Đã đăng" && req.user.role !== "admin")) return res.status(404).json({ error: "Không tìm thấy bài viết." });
    res.json(withCoverUrl(post));
  });

  // Ảnh bìa: bài đã đăng ai cũng xem được (để trang công khai hiện ảnh); bản nháp chỉ quản trị viên.
  app.get("/api/posts/:id/cover", (req, res) => {
    const record = store.getPostCover(req.params.id);
    const published = record?.status === "Đã đăng";
    if (!record || !record.coverImage || (!published && getSessionUser(req)?.role !== "admin")) return res.status(404).json({ error: "Không có ảnh bìa." });
    const match = COVER_PATTERN.exec(record.coverImage);
    if (!match) return res.status(404).json({ error: "Không có ảnh bìa." });
    res.setHeader("Content-Type", `image/${match[1]}`);
    res.setHeader("Cache-Control", published ? "public, max-age=300" : "private, no-store");
    res.end(Buffer.from(match[2], "base64"));
  });

  app.post("/api/posts", requireAuth, requireAdmin, (req, res) => {
    const { fields, error } = readPostFields(req.body, { partial: false });
    if (error) return res.status(400).json({ error });
    const post = store.createPost({
      id: randomUUID(),
      category: "Tin tức",
      excerpt: "",
      content: "",
      status: "Bản nháp",
      ...fields,
      excerpt: fields.excerpt || summarizeText(fields.content),
      date: new Intl.DateTimeFormat("vi-VN").format(new Date())
    });
    store.recordActivity(req.user.name, `đã tạo bài viết ${post.title}`);
    res.status(201).json(withCoverUrl(post));
  });

  app.patch("/api/posts/:id", requireAuth, requireAdmin, (req, res) => {
    const existing = store.getPost(req.params.id);
    if (!existing) return res.status(404).json({ error: "Không tìm thấy bài viết." });
    const { fields, error } = readPostFields(req.body, { partial: true });
    if (error) return res.status(400).json({ error });
    if (Object.keys(fields).length === 0) return res.status(400).json({ error: "Không có thay đổi nào để lưu." });
    const mergedContent = fields.content ?? existing.content;
    const mergedExcerpt = fields.excerpt ?? existing.excerpt;
    if (!mergedExcerpt) fields.excerpt = summarizeText(mergedContent);
    const post = store.updatePost(existing.id, fields);
    const statusOnly = Object.keys(fields).every((key) => key === "status" || key === "excerpt");
    store.recordActivity(req.user.name, statusOnly && fields.status
      ? `${post.status === "Đã đăng" ? "đã đăng" : "đã chuyển về bản nháp"} bài viết ${post.title}`
      : `đã cập nhật bài viết ${post.title}`);
    res.json(withCoverUrl(post));
  });

  app.delete("/api/posts/:id", requireAuth, requireAdmin, (req, res) => {
    const existing = store.getPost(req.params.id);
    if (!existing) return res.status(404).json({ error: "Không tìm thấy bài viết." });
    store.deletePost(existing.id);
    store.recordActivity(req.user.name, `đã xóa bài viết ${existing.title}`);
    res.status(204).end();
  });

  app.get("/api/admin/membership-requests", requireAuth, requireAdmin, (_req, res) => {
    res.json(store.listPendingMembershipRequests());
  });

  app.post("/api/admin/membership-requests/:id/approve", requireAuth, requireAdmin, (req, res) => {
    const request = store.getMembershipRequest(req.params.id);
    if (!request || request.status !== "pending") return res.status(404).json({ error: "Không tìm thấy yêu cầu đang chờ duyệt." });
    const user = store.approveMembershipRequest(request.id, {
      id: randomUUID(),
      name: request.name,
      email: request.email,
      passwordHash: request.passwordHash,
      role: "member",
      status: "active"
    });
    if (!user) return res.status(404).json({ error: "Không tìm thấy yêu cầu đang chờ duyệt." });
    store.recordActivity(req.user.name, `đã duyệt tài khoản thành viên ${user.name}`);
    res.status(201).json({ user: publicUser(user) });
  });

  app.post("/api/admin/membership-requests/:id/reject", requireAuth, requireAdmin, (req, res) => {
    const rejected = store.rejectMembershipRequest(req.params.id);
    if (!rejected) return res.status(404).json({ error: "Không tìm thấy yêu cầu đang chờ duyệt." });
    store.recordActivity(req.user.name, "đã từ chối một yêu cầu gia nhập");
    res.status(200).json({ status: "rejected" });
  });

  app.post("/api/member/contributions", requireAuth, rateLimit("contribution", 10, HOUR_MS, "Bạn đã gửi quá nhiều câu chuyện. Hãy thử lại sau.", byUser), (req, res) => {
    if (req.user.role !== "member" && req.user.role !== "admin") return res.status(403).json({ error: "Tài khoản không có quyền gửi đóng góp." });
    const { title, story } = req.body || {};
    if (typeof title !== "string" || !title.trim() || typeof story !== "string" || !story.trim()) {
      return res.status(400).json({ error: "Tiêu đề và nội dung câu chuyện là bắt buộc." });
    }
    const contribution = {
      id: randomUUID(),
      userId: req.user.id,
      name: req.user.name,
      title: title.trim(),
      story: story.trim().slice(0, 10000),
      status: "pending",
      createdAt: new Date().toISOString()
    };
    store.createContribution(contribution);
    store.recordActivity(req.user.name, `đã gửi câu chuyện “${contribution.title}” chờ duyệt`);
    res.status(201).json({ id: contribution.id, status: contribution.status });
  });

  app.get("/api/member/discussions", requireAuth, (_req, res) => {
    res.json(store.listDiscussions());
  });

  app.post("/api/member/discussions", requireAuth, rateLimit("discussion", 20, HOUR_MS, "Bạn đã mở quá nhiều chủ đề. Hãy thử lại sau.", byUser), (req, res) => {
    const { title, body } = req.body || {};
    if (typeof title !== "string" || !title.trim() || typeof body !== "string" || !body.trim()) {
      return res.status(400).json({ error: "Tiêu đề và nội dung trao đổi là bắt buộc." });
    }
    const discussion = store.createDiscussion({
      id: randomUUID(),
      title: title.trim().slice(0, 180),
      body: body.trim().slice(0, 5000),
      author: req.user.name,
      createdAt: new Date().toISOString()
    });
    store.recordActivity(req.user.name, `đã mở chủ đề trao đổi “${discussion.title}”`);
    res.status(201).json(discussion);
  });

  app.post("/api/member/discussions/:id/replies", requireAuth, rateLimit("reply", 60, HOUR_MS, "Bạn đã phản hồi quá nhiều. Hãy thử lại sau.", byUser), (req, res) => {
    const discussion = store.getDiscussion(req.params.id);
    if (!discussion) return res.status(404).json({ error: "Không tìm thấy chủ đề trao đổi." });
    if (typeof req.body?.body !== "string" || !req.body.body.trim()) return res.status(400).json({ error: "Nội dung phản hồi là bắt buộc." });
    const reply = store.createDiscussionReply(discussion.id, {
      id: randomUUID(),
      author: req.user.name,
      body: req.body.body.trim().slice(0, 3000),
      createdAt: new Date().toISOString()
    });
    res.status(201).json(reply);
  });

  app.get("/api/admin/contributions", requireAuth, requireAdmin, (_req, res) => {
    res.json(store.listPendingContributions());
  });

  app.post("/api/admin/contributions/:id/approve", requireAuth, requireAdmin, (req, res) => {
    const post = store.approveContribution(req.params.id, {
      id: randomUUID(),
      date: new Intl.DateTimeFormat("vi-VN").format(new Date())
    });
    if (!post) return res.status(404).json({ error: "Không tìm thấy đóng góp đang chờ duyệt." });
    store.recordActivity(req.user.name, `đã duyệt và đăng câu chuyện “${post.title}”`);
    res.status(201).json({ post });
  });

  app.post("/api/admin/contributions/:id/reject", requireAuth, requireAdmin, (req, res) => {
    if (!store.rejectContribution(req.params.id)) return res.status(404).json({ error: "Không tìm thấy đóng góp đang chờ duyệt." });
    store.recordActivity(req.user.name, "đã từ chối một câu chuyện đóng góp");
    res.json({ status: "rejected" });
  });

  app.get("/api/admin/users", requireAuth, requireAdmin, (_req, res) => {
    res.json(store.listManagedUsers().map(user => ({ ...publicUser(user), status: user.status, lastLoginAt: user.lastLoginAt })));
  });

  app.post("/api/admin/users", requireAuth, requireAdmin, (req, res) => {
    const { name, email, role = "member" } = req.body || {};
    const temporaryPassword = generateTemporaryPassword();
    if (!validCredentials(name, email, temporaryPassword) || !["admin", "member"].includes(role)) return res.status(400).json({ error: "Thông tin tài khoản không hợp lệ." });
    if (store.getUserByEmail(normalizeEmail(email))) return res.status(409).json({ error: "Email đã tồn tại." });
    const user = store.createUser({ id: randomUUID(), name: name.trim(), email: normalizeEmail(email), passwordHash: hashPassword(temporaryPassword), role, status: "active" });
    const updated = store.setUserPassword(user.id, user.passwordHash, { mustChange: true });
    store.recordActivity(req.user.name, `đã tạo tài khoản ${user.email}`);
    res.status(201).json({ ...publicUser(updated), status: "active", lastLoginAt: null, temporaryPassword });
  });
  app.post("/api/admin/users/:id/unlock", requireAuth, requireAdmin, (req, res) => {
    const user = store.getUserById(req.params.id);
    if (!user || user.status !== "disabled") return res.status(404).json({ error: "Không tìm thấy tài khoản bị khóa." });
    const updated = store.enableUser(user.id);
    store.recordActivity(req.user.name, `đã mở khóa tài khoản ${user.email}`);
    res.json({ ...publicUser(updated), status: updated.status, lastLoginAt: updated.lastLoginAt });
  });
  app.get("/api/admin/activity", requireAuth, requireAdmin, (req, res) => {
    const q = req.query;
    const day = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) ? value : "";
    const from = day(q.from), end = day(q.to);
    const to = end ? new Date(Date.parse(end) + 86400000).toISOString() : "";
    const page = Math.min(1000000, Math.max(1, Math.floor(Number(q.page) || 1)));
    const filters = { actor: String(q.actor || "").slice(0,200), action: String(q.action || "").slice(0,200), from, to };
    if (q.format === "csv") {
      const result = store.queryActivity({ ...filters, limit: 50000 });
      if (result.total > 50000) return res.status(400).json({ error: "Hãy thu hẹp bộ lọc trước khi xuất." });
      const cell = value => '"' + String(value).replace(/^[\s]*[=+@-]|^[\t\r\n]/, match => "'" + match).replaceAll('"', '""') + '"';
      res.attachment("activity.csv").type("text/csv").send("\uFEFF" + ["actor,action,createdAt", ...result.rows.map(r => [r.actor,r.action,r.createdAt].map(cell).join(","))].join("\r\n"));
    } else res.json({ ...store.queryActivity({ ...filters, limit: 50, offset: (page-1)*50 }), page });
  });

  app.get("/api/admin/contact-messages", requireAuth, requireAdmin, (_req, res) => {
    res.json(store.listPublicMessages());
  });

  app.patch("/api/admin/contact-messages/:id/read", requireAuth, requireAdmin, (req, res) => {
    const read = req.body?.read !== false;
    if (!store.markPublicMessageRead(req.params.id, read)) return res.status(404).json({ error: "Không tìm thấy lời nhắn." });
    res.json({ id: req.params.id, read });
  });

  app.patch("/api/admin/users/:id/role", requireAuth, requireAdmin, (req, res) => {
    const user = store.getUserById(req.params.id);
    const role = req.body?.role;
    if (!user || user.status !== "active") return res.status(404).json({ error: "Không tìm thấy tài khoản đang hoạt động." });
    if (role !== "admin" && role !== "member") return res.status(400).json({ error: "Vai trò không hợp lệ." });
    if (user.id === req.user.id && role !== "admin") return res.status(409).json({ error: "Không thể tự hạ quyền tài khoản đang đăng nhập." });
    if (user.role === "admin" && role !== "admin" && store.listActiveUsers().filter((item) => item.role === "admin").length === 1) {
      return res.status(409).json({ error: "Không thể hạ quyền quản trị viên cuối cùng." });
    }
    const updated = store.updateUserRole(user.id, role);
    store.recordActivity(req.user.name, `đã đổi vai trò của ${updated.name} thành ${role === "admin" ? "Quản trị viên" : "Thành viên"}`);
    res.json({ ...publicUser(updated), status: updated.status, lastLoginAt: updated.lastLoginAt });
  });

  app.delete("/api/admin/users/:id", requireAuth, requireAdmin, (req, res) => {
    const user = store.getUserById(req.params.id);
    if (!user || user.status !== "active") return res.status(404).json({ error: "Không tìm thấy tài khoản đang hoạt động." });
    if (user.id === req.user.id) return res.status(409).json({ error: "Không thể vô hiệu hóa chính tài khoản đang đăng nhập." });
    if (user.role === "admin" && store.listActiveUsers().filter((item) => item.role === "admin").length === 1) {
      return res.status(409).json({ error: "Không thể vô hiệu hóa quản trị viên cuối cùng." });
    }
    store.disableUser(user.id);
    store.recordActivity(req.user.name, `đã vô hiệu hóa tài khoản ${user.email}`);
    res.status(204).end();
  });

  // Cấp mật khẩu tạm một lần: người dùng bị đăng xuất mọi nơi và phải đổi mật khẩu ngay lần đăng nhập sau.
  app.post("/api/admin/users/:id/reset-password", requireAuth, requireAdmin, rateLimit("reset-password", 20, HOUR_MS, "Bạn cấp mật khẩu tạm quá nhiều lần. Hãy thử lại sau.", byUser), (req, res) => {
    const user = store.getUserById(req.params.id);
    if (!user || user.status !== "active") return res.status(404).json({ error: "Không tìm thấy tài khoản đang hoạt động." });
    if (user.id === req.user.id) return res.status(409).json({ error: "Hãy dùng chức năng Đổi mật khẩu cho chính tài khoản của bạn." });
    const temporaryPassword = generateTemporaryPassword();
    store.setUserPassword(user.id, hashPassword(temporaryPassword), { mustChange: true });
    store.recordActivity(req.user.name, `đã cấp mật khẩu tạm cho ${user.email}`);
    res.json({ id: user.id, name: user.name, email: user.email, temporaryPassword });
  });

  app.post("/api/people", requireAuth, requireAdmin, (req, res) => {
    if (!req.body?.name?.trim()) return res.status(400).json({ error: "Họ tên là bắt buộc." });
    const invalidProvince = provinceError(req.body);
    if (invalidProvince) return res.status(400).json({ error: invalidProvince });
    const sanitized = sanitizePersonPatch(req.body);
    const person = withDerivedProvince({ id: randomUUID(), generation: 1, gender: "male", relation: "", ...sanitized, name: sanitized.name });
    const spouseError = getSpouseValidationError(store.listPeople(), person, sanitized);
    if (spouseError) return res.status(400).json({ error: spouseError });
    const created = store.createPerson(person);
    store.recordActivity(req.user.name, `đã thêm thành viên ${created.name}`);
    res.status(201).json(created);
  });

  app.post("/api/people/import", requireAuth, requireAdmin, (req, res) => {
    if (!Array.isArray(req.body?.people)) return res.status(400).json({ error: "Danh sách thành viên không hợp lệ." });
    const invalidRow = req.body.people.findIndex((person) => !person?.name?.trim());
    if (invalidRow !== -1) return res.status(400).json({ error: `Dòng ${invalidRow + 1}: thiếu họ tên.` });
    const people = req.body.people.map((person) => {
      const sanitized = sanitizePersonPatch(person);
      return withDerivedProvince({
        id: randomUUID(),
        generation: Number(sanitized.generation) || 1,
        gender: sanitized.gender === "female" ? "female" : "male",
        relation: sanitized.relation || "Thành viên",
        ...sanitized,
        name: sanitized.name
      });
    });
    store.importPeople(people);
    store.recordActivity(req.user.name, `đã nhập ${people.length} thành viên từ tệp CSV`);
    res.status(201).json({ imported: people.length, people });
  });

  // Gán cùng một tỉnh/thành cho nhiều hồ sơ (ví dụ cả một chi). Phải khai báo trước /api/people/:id.
  app.post("/api/people/bulk-province", requireAuth, requireAdmin, (req, res) => {
    const { ids, province } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 500 || ids.some((id) => typeof id !== "string")) return res.status(400).json({ error: "Danh sách hồ sơ không hợp lệ (tối đa 500)." });
    if (typeof province !== "string" || !isProvinceKey(province)) return res.status(400).json({ error: "Tỉnh/thành không hợp lệ." });
    const updated = store.setProvinceBulk(ids, province);
    store.recordActivity(req.user.name, `đã gán tỉnh/thành cho ${updated} hồ sơ`);
    res.json({ updated });
  });

  app.patch("/api/people/:id", requireAuth, requireAdmin, (req, res) => {
    const person = store.getPerson(req.params.id);
    if (!person) return res.status(404).json({ error: "Không tìm thấy thành viên." });
    if (req.body?.name !== undefined && !String(req.body.name).trim()) return res.status(400).json({ error: "Họ tên không được để trống." });
    const invalidProvince = provinceError(req.body);
    if (invalidProvince) return res.status(400).json({ error: invalidProvince });
    const sanitized = sanitizePersonPatch(req.body);
    // Đổi địa chỉ mà hồ sơ chưa có tỉnh/thành: tự suy ra tỉnh mới từ địa chỉ.
    if (sanitized.address !== undefined && sanitized.province === undefined && !person.province) {
      sanitized.province = matchProvince(sanitized.address)?.key || "";
    }
    const spouseError = getSpouseValidationError(store.listPeople(), person, sanitized);
    if (spouseError) return res.status(400).json({ error: spouseError });
    const updated = store.updatePerson(person.id, sanitized);
    store.recordActivity(req.user.name, `đã cập nhật hồ sơ ${updated.name}`);
    res.json(updated);
  });

  app.delete("/api/people/:id", requireAuth, requireAdmin, (req, res) => {
    const person = store.getPerson(req.params.id);
    if (!person) return res.status(404).json({ error: "Không tìm thấy thành viên." });
    store.deletePerson(person.id);
    store.recordActivity(req.user.name, `đã xóa hồ sơ ${person.name}`);
    res.status(204).end();
  });

  app.post("/api/events", requireAuth, requireAdmin, (req, res) => {
    if (!req.body?.title?.trim() || !req.body?.date) return res.status(400).json({ error: "Tên sự kiện và ngày tổ chức là bắt buộc." });
    const sanitized = sanitizeEventPatch(req.body);
    const dateError = eventDateError(sanitized.date, sanitized.lunar);
    if (dateError) return res.status(400).json({ error: dateError });
    const event = store.createEvent({ id: randomUUID(), lunar: false, repeat: "none", reminder: true, public: true, ...sanitized });
    store.recordActivity(req.user.name, `đã tạo sự kiện ${event.title}`);
    res.status(201).json(event);
  });

  app.patch("/api/events/:id", requireAuth, requireAdmin, (req, res) => {
    const existing = store.getEvent(req.params.id);
    if (!existing) return res.status(404).json({ error: "Không tìm thấy sự kiện." });
    if (!req.body?.title?.trim() || !req.body?.date) return res.status(400).json({ error: "Tên sự kiện và ngày tổ chức là bắt buộc." });
    const patch = sanitizeEventPatch(req.body);
    const dateError = eventDateError(patch.date, patch.lunar ?? existing.lunar);
    if (dateError) return res.status(400).json({ error: dateError });
    const updated = store.updateEvent(existing.id, patch);
    store.recordActivity(req.user.name, `đã cập nhật sự kiện ${updated.title}`);
    res.json(updated);
  });

  app.delete("/api/events/:id", requireAuth, requireAdmin, (req, res) => {
    const existing = store.getEvent(req.params.id);
    if (!existing) return res.status(404).json({ error: "Không tìm thấy sự kiện." });
    store.deleteEvent(existing.id);
    store.recordActivity(req.user.name, `đã xóa sự kiện ${existing.title}`);
    res.status(204).end();
  });

  // Private media stored alongside SQLite, never in the public web directory.
  const mediaRoot = dbPath === ":memory:" ? fs.mkdtempSync(path.join(os.tmpdir(), "family-media-")) : path.join(path.dirname(path.resolve(dbPath)), "media");
  fs.mkdirSync(mediaRoot, { recursive: true });
  store.db.exec(`CREATE TABLE IF NOT EXISTS album_media (id TEXT PRIMARY KEY, album_id TEXT NOT NULL REFERENCES albums(id) ON DELETE CASCADE, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL)`);
  const mediaTypes = { "image/jpeg": 20, "image/png": 20, "image/webp": 20, "video/mp4": 200, "video/webm": 200 };
  app.get("/api/albums/:id/media", requireAuth, (req,res) => res.json(store.db.prepare("SELECT id,name,mime,size FROM album_media WHERE album_id=?").all(req.params.id)));
  app.post("/api/albums/:id/media", requireAuth, requireAdmin, (req,res,next) => {
    const mime = req.get("content-type");
    if (!Object.hasOwn(mediaTypes,mime)) return res.status(415).json({error:"Định dạng tệp không hỗ trợ."});
    if (!store.db.prepare("SELECT id FROM albums WHERE id=?").get(req.params.id)) return res.status(404).json({error:"Không tìm thấy album."});
    express.raw({type:()=>true,limit:mediaTypes[mime]*1024*1024})(req,res,next);
  }, (req,res) => {
    const mime=req.get("content-type"), b=req.body;
    const valid=Buffer.isBuffer(b) && b.length>12 && ({"image/jpeg":()=>b[0]===255&&b[1]===216&&b[2]===255,"image/png":()=>b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),"image/webp":()=>b.toString("ascii",0,4)==="RIFF"&&b.toString("ascii",8,12)==="WEBP","video/mp4":()=>b.toString("ascii",4,8)==="ftyp","video/webm":()=>b.subarray(0,4).equals(Buffer.from([26,69,223,163]))}[mime])();
    if (!valid) return res.status(400).json({error:"Nội dung tệp không đúng định dạng."});
    const id=randomUUID(), name=String(req.query.name||"Tư liệu").slice(0,180), file=path.join(mediaRoot,id);
    fs.writeFileSync(file,b,{flag:"wx"});
    try { store.db.prepare("INSERT INTO album_media VALUES (?,?,?,?,?)").run(id,req.params.id,name,mime,b.length); } catch(e) { fs.unlinkSync(file); throw e; }
    res.status(201).json({id,name,mime,size:b.length});
  });
  app.get("/api/media/:id", requireAuth, (req,res) => {
    const item=store.db.prepare("SELECT * FROM album_media WHERE id=?").get(req.params.id);
    if (!item) return res.status(404).json({error:"Không tìm thấy tư liệu."});
    res.type(item.mime).sendFile(path.join(mediaRoot,item.id));
  });
  app.delete("/api/media/:id", requireAuth, requireAdmin, (req,res) => {
    const item=store.db.prepare("SELECT id FROM album_media WHERE id=?").get(req.params.id);
    if (!item) return res.status(404).json({error:"Không tìm thấy tư liệu."});
    store.db.prepare("DELETE FROM album_media WHERE id=?").run(item.id);
    fs.rmSync(path.join(mediaRoot,item.id),{force:true}); res.status(204).end();
  });
  app.get("/api/member/contributions", requireAuth, (req,res) => res.json(store.db.prepare("SELECT id,title,story,status,created_at AS createdAt FROM contributions WHERE user_id=? ORDER BY created_at DESC").all(req.user.id)));
  app.get("/api/albums", requireAuth, (_req, res) => {
    res.json(store.listAlbums().map(a=>({...a,count:store.db.prepare("SELECT count(*) AS n FROM album_media WHERE album_id=?").get(a.id).n})));
  });

  app.post("/api/albums", requireAuth, requireAdmin, (req, res) => {
    const title = String(req.body?.title || "").trim();
    if (!title) return res.status(400).json({ error: "Tên album là bắt buộc." });
    const palette = ["gold", "green", "rose"];
    const album = store.createAlbum({
      id: randomUUID(),
      title: title.slice(0, 160),
      description: String(req.body?.description || "").trim().slice(0, 1000),
      count: 0,
      date: new Intl.DateTimeFormat("vi-VN", { month: "long", year: "numeric" }).format(new Date()),
      color: palette[store.listAlbums().length % palette.length]
    });
    store.recordActivity(req.user.name, `đã tạo album ${album.title}`);
    res.status(201).json(album);
  });

  app.delete("/api/albums/:id", requireAuth, requireAdmin, (req, res) => {
    const files=store.db.prepare("SELECT id FROM album_media WHERE album_id=?").all(req.params.id);
    if (!store.deleteAlbum(req.params.id)) return res.status(404).json({ error: "Không tìm thấy album." });
    for (const file of files) fs.rmSync(path.join(mediaRoot,file.id),{force:true});
    store.recordActivity(req.user.name, "đã xóa một album ảnh");
    res.status(204).end();
  });

  app.get("/api/activity", requireAuth, (_req, res) => {
    res.json(store.listActivity(50));
  });

  app.use("/api", (_req,res)=>res.status(404).json({error:"Không tìm thấy API."}));
  app.use((err,req,res,next)=>{ if(res.headersSent) return next(err); console.error(err.message); res.status(err.status || 500).json({error:err.status===413?"Tệp quá lớn.":"Máy chủ không xử lý được yêu cầu."}); });
  return app;
}

const isMain = Boolean(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href);

if (isMain) {
  const port = process.env.PORT || 3001;
  const app = createApp({ dbPath: process.env.DB_PATH || defaultDbPath });
  app.listen(port, () => console.log(`API listening on http://localhost:${port} (SQLite)`));
}
