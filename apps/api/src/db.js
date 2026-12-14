import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { matchProvince } from "./provinces.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
export const defaultDbPath = path.resolve(currentDir, "../data/family-archive.sqlite");

const generationTotals = [2, 4, 8, 16, 30, 40, 40, 32, 20, 8];
const middleNames = ["Văn", "Thị", "Minh", "Ngọc", "Quốc", "Thanh", "Hữu", "Thu", "Đức", "Phương", "Gia", "Bảo", "Tuấn", "Kim", "Xuân", "Hoàng"];
const givenNames = ["Phúc", "Mai", "Khánh", "Linh", "Duy", "Thảo", "Quân", "Vy", "Long", "Anh", "Huy", "Trang", "Nam", "Chi", "Bình", "My"];
const femaleGivenNames = ["Mai", "Linh", "Thảo", "Vy", "Anh", "Trang", "Chi", "My"];
const maleGivenNames = ["Phúc", "Khánh", "Duy", "Quân", "Long", "Nam", "Bình", "Huy"];

function buildInitialPeople() {
  const people = [
    { id: "1", name: "Nguyễn Văn An", gender: "male", generation: 1, relation: "Thủy tổ", birth: "1888", death: "1965", spouseId: "2", branch: "Chi trưởng", address: "Hà Nội", bio: "Người khai lập chi họ tại quê nhà." },
    { id: "2", name: "Trần Thị Bình", gender: "female", generation: 1, relation: "Chính thất", birth: "1892", death: "1972", spouseId: "1", branch: "Chi trưởng" },
    { id: "3", name: "Nguyễn Văn Cường", gender: "male", generation: 2, relation: "Trưởng nam", birth: "1918", death: "2001", parentIds: ["1", "2"], branch: "Chi trưởng" },
    { id: "4", name: "Nguyễn Thị Dung", gender: "female", generation: 2, relation: "Con thứ", birth: "1921", death: "1998", parentIds: ["1", "2"], branch: "Chi thứ" },
    { id: "5", name: "Nguyễn Văn Minh", gender: "male", generation: 3, relation: "Trưởng nam", birth: "1950", parentIds: ["3"], branch: "Chi trưởng", address: "Đà Nẵng" },
    { id: "6", name: "Nguyễn Thị Hạnh", gender: "female", generation: 3, relation: "Con gái", birth: "1954", parentIds: ["3"], branch: "Chi trưởng" },
    { id: "7", name: "Nguyễn Văn Khoa", gender: "male", generation: 4, relation: "Cháu", birth: "1982", parentIds: ["5"], branch: "Chi trưởng", address: "TP. Hồ Chí Minh" },
    { id: "8", name: "Nguyễn Thị Lan", gender: "female", generation: 4, relation: "Cháu", birth: "1985", parentIds: ["6"], branch: "Chi trưởng" }
  ];

  const demoNames = new Set(people.map((person) => person.name));
  let demoSequence = people.length + 1;

  function createDemoPerson(generation, { parentIds = [], spouseId, branch = "Chi trưởng" } = {}) {
    const spouse = spouseId ? people.find((person) => person.id === spouseId) : null;
    const gender = spouse ? (spouse.gender === "male" ? "female" : "male") : undefined;
    const sequence = demoSequence++;
    function makeName(value) {
      if (gender) {
        const spouseGivenNames = gender === "female" ? femaleGivenNames : maleGivenNames;
        const middleName = gender === "female" ? "Thị" : "Văn";
        return `Trần ${middleName} ${spouseGivenNames[(value - 9) % spouseGivenNames.length]}`;
      }
      const middleName = middleNames[Math.floor((value - 9) / givenNames.length) % middleNames.length];
      return `Trần ${middleName} ${givenNames[(value - 9) % givenNames.length]}`;
    }
    let name = makeName(sequence);
    let nameOffset = 0;
    while (demoNames.has(name)) {
      nameOffset++;
      name = makeName(sequence + nameOffset);
    }
    demoNames.add(name);
    const year = generation <= 5 ? String(1888 + (generation - 1) * 31 + (sequence % 6)) : undefined;
    return {
      id: `demo-${String(sequence).padStart(3, "0")}`,
      name,
      gender: gender || (sequence % 2 ? "male" : "female"),
      generation,
      relation: spouseId ? "Phối ngẫu" : "Hậu duệ",
      ...(year ? { birth: year } : {}),
      ...(parentIds.length ? { parentIds } : {}),
      ...(spouseId ? { spouseId } : {}),
      branch
    };
  }

  function getParentUnits(generation) {
    const byId = new Map(generation.map((person) => [person.id, person]));
    const visited = new Set();
    const units = [];
    for (const person of generation) {
      if (visited.has(person.id)) continue;
      const spouse = byId.get(person.spouseId) || generation.find((member) => member.spouseId === person.id);
      if (spouse && !visited.has(spouse.id)) {
        units.push([person, spouse]);
        visited.add(spouse.id);
      } else {
        units.push([person]);
      }
      visited.add(person.id);
    }
    return units;
  }

  for (let generation = 2; generation <= generationTotals.length; generation++) {
    const currentGeneration = people.filter((person) => person.generation === generation);
    const missing = generationTotals[generation - 1] - currentGeneration.length;
    if (missing <= 0) continue;

    if (generation === 2) {
      people.push(
        createDemoPerson(generation, { spouseId: "3", branch: "Chi trưởng" }),
        createDemoPerson(generation, { spouseId: "4", branch: "Chi thứ" })
      );
      continue;
    }

    let remaining = missing;
    if (generation === 3 || generation === 4) {
      const spouseTargets = generation === 3 ? ["5", "6"] : ["7", "8"];
      for (const spouseId of spouseTargets) {
        people.push(createDemoPerson(generation, {
          spouseId,
          branch: people.find((person) => person.id === spouseId)?.branch || "Chi trưởng"
        }));
        remaining--;
      }
    }

    const parentGeneration = people.filter((person) => person.generation === generation - 1);
    const parentUnits = getParentUnits(parentGeneration);
    for (let index = 0; index < remaining; index++) {
      const parents = parentUnits[index % parentUnits.length];
      people.push(createDemoPerson(generation, {
        parentIds: parents.map((parent) => parent.id),
        branch: parents[0].branch || (index % 2 ? "Chi thứ" : "Chi trưởng")
      }));
    }
  }

  return people;
}

const initialPosts = [
  { id: "p1", title: "Lời ngỏ của Ban liên lạc dòng họ", category: "Phả ký", date: "02/12/2026", status: "Đã đăng", excerpt: "Kính gửi con cháu gần xa, cùng nhau gìn giữ nếp nhà và nguồn cội." },
  { id: "p2", title: "Thông báo họp mặt cuối năm", category: "Thông báo", date: "28/11/2026", status: "Bản nháp", excerpt: "Thân mời các gia đình thu xếp thời gian về dự ngày họp mặt." },
  { id: "p3", title: "Quỹ khuyến học dòng họ năm 2026", category: "Công đức", date: "15/10/2026", status: "Đã đăng", excerpt: "Ghi nhận đóng góp khuyến học và khuyến tài của con cháu." }
];

const initialEvents = [
  { id: "e1", title: "Lễ giỗ Thủy tổ", date: "15/09/2026", lunar: true, repeat: "yearly", location: "Từ đường dòng họ", description: "Con cháu các chi cùng về dự lễ giỗ.", reminder: true, public: true },
  { id: "e2", title: "Họp mặt đại gia đình", date: "31/12/2026", lunar: false, location: "Nhà văn hóa", description: "Tổng kết hoạt động và gặp mặt cuối năm.", reminder: true, public: true }
];

const initialAlbums = [
  { id: "a1", title: "Ngày hội dòng họ", description: "Khoảnh khắc hội tụ của con cháu các chi.", count: 12, date: "Tháng 10, 2026", color: "gold" },
  { id: "a2", title: "Từ đường và quê hương", description: "Tư liệu hình ảnh nhà thờ họ và quê tổ.", count: 8, date: "Tháng 6, 2026", color: "green" },
  { id: "a3", title: "Ảnh gia đình xưa", description: "Những bức ảnh kỷ niệm qua các thế hệ.", count: 6, date: "Tháng 3, 2026", color: "rose" }
];

const initialMenuItems = ["Trang chủ", "Phả ký", "Phả đồ", "Tin tức", "Sự kiện", "Liên hệ"];

function parseJsonArray(raw, fallback = []) {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function mapPerson(row) {
  const person = {
    id: row.id,
    name: row.name,
    gender: row.gender || "male",
    generation: Number(row.generation) || 1,
    relation: row.relation || ""
  };
  if (row.birth) person.birth = row.birth;
  if (row.death) person.death = row.death;
  const parentIds = parseJsonArray(row.parent_ids);
  if (parentIds.length) person.parentIds = parentIds;
  if (row.spouse_id) person.spouseId = row.spouse_id;
  if (row.branch) person.branch = row.branch;
  if (row.address) person.address = row.address;
  if (row.province) person.province = row.province;
  if (row.bio) person.bio = row.bio;
  if (row.photo) person.photo = row.photo;
  return person;
}

function mapEvent(row) {
  return {
    id: row.id,
    title: row.title,
    date: row.date,
    lunar: Boolean(row.lunar),
    lunarLeap: Boolean(row.lunar_leap),
    repeat: row.repeat === "yearly" ? "yearly" : "none",
    location: row.location || "",
    description: row.description || "",
    reminder: Boolean(row.reminder),
    public: Boolean(row.is_public)
  };
}

function mapPostSummary(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    date: row.date,
    status: row.status,
    excerpt: row.excerpt || "",
    hasCover: Boolean(row.has_cover),
    updatedAt: row.updated_at || ""
  };
}

// Tóm tắt ngắn từ nội dung dài, cắt ở ranh giới từ.
export function summarizeText(text, max = 220) {
  const flat = String(text || "").replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), Math.floor(max * 0.6))).trimEnd()}…`;
}

function mapSettings(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    siteName: row.site_name,
    siteIntro: row.site_intro,
    theme: row.theme,
    templeAddress: row.temple_address || "",
    menuItems: parseJsonArray(row.menu_items, initialMenuItems),
    customDomain: row.custom_domain || ""
  };
}

function columnExists(db, table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((row) => row.name === column);
}

// Các bước nâng cấp cấu trúc CSDL, chạy theo thứ tự và chỉ chạy một lần (ghi vào PRAGMA user_version).
// Mỗi bước phải an toàn khi chạy lại: CSDL cũ có user_version = 0 dù đã có sẵn cấu trúc.
// Muốn thêm cột/bảng mới: thêm một mục MỚI ở cuối danh sách, không sửa mục cũ.
const MIGRATIONS = [
  {
    version: 1,
    name: "users.must_change_password",
    up(db) {
      if (!columnExists(db, "users", "must_change_password")) {
        db.exec("ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0");
      }
    }
  },
  {
    version: 2,
    name: "rate_limits",
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS rate_limits (
          bucket TEXT NOT NULL,
          key TEXT NOT NULL,
          count INTEGER NOT NULL,
          expires_at INTEGER NOT NULL,
          PRIMARY KEY (bucket, key)
        );
      `);
    }
  },
  {
    version: 3,
    name: "people.province",
    up(db) {
      if (!columnExists(db, "people", "province")) db.exec("ALTER TABLE people ADD COLUMN province TEXT NOT NULL DEFAULT ''");
    }
  },
  {
    // Gán tỉnh/thành (đơn vị 34 tỉnh sau sáp nhập) cho hồ sơ hiện có từ địa chỉ tự do. Hồ sơ không nhận ra được để trống cho quản trị viên chọn tay.
    version: 4,
    name: "people.province backfill from address",
    up(db) {
      const rows = db.prepare("SELECT id, address FROM people WHERE province = '' AND address <> ''").all();
      const update = db.prepare("UPDATE people SET province = ? WHERE id = ?");
      for (const row of rows) {
        const match = matchProvince(row.address);
        if (match) update.run(match.key, row.id);
      }
    }
  },
  {
    version: 5,
    name: "posts.content, cover_image, updated_at",
    up(db) {
      if (!columnExists(db, "posts", "content")) db.exec("ALTER TABLE posts ADD COLUMN content TEXT NOT NULL DEFAULT ''");
      if (!columnExists(db, "posts", "cover_image")) db.exec("ALTER TABLE posts ADD COLUMN cover_image TEXT NOT NULL DEFAULT ''");
      if (!columnExists(db, "posts", "updated_at")) db.exec("ALTER TABLE posts ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''");
    }
  },
  {
    version: 6,
    name: "events.repeat, lunar_leap",
    up(db) {
      if (!columnExists(db, "events", "repeat")) db.exec("ALTER TABLE events ADD COLUMN repeat TEXT NOT NULL DEFAULT 'none'");
      if (!columnExists(db, "events", "lunar_leap")) db.exec("ALTER TABLE events ADD COLUMN lunar_leap INTEGER NOT NULL DEFAULT 0");
    }
  } ,
  { version: 7, name: "users.last_login_at", up(db) {
    if (!columnExists(db, "users", "last_login_at")) db.exec("ALTER TABLE users ADD COLUMN last_login_at TEXT");
  }}
];

export function runMigrations(db) {
  const current = db.prepare("PRAGMA user_version").get().user_version;
  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue;
    db.exec("BEGIN");
    try {
      migration.up(db);
      db.exec(`PRAGMA user_version = ${migration.version}`);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}

// Tạo bản sao lưu nhất quán bằng VACUUM INTO (an toàn khi máy chủ đang chạy).
// Bản sao bị xóa phiên đăng nhập và bộ đếm giới hạn để khi khôi phục không "hồi sinh" phiên cũ.
export function backupDatabase(db, filePath, { stripSessions = true } = {}) {
  const target = path.resolve(filePath);
  if (fs.existsSync(target)) throw new Error(`Tệp sao lưu đã tồn tại: ${target}`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  db.prepare("VACUUM INTO ?").run(target);
  if (stripSessions) {
    const copy = new DatabaseSync(target);
    try {
      const tables = new Set(copy.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name));
      if (tables.has("sessions")) copy.exec("DELETE FROM sessions");
      if (tables.has("rate_limits")) copy.exec("DELETE FROM rate_limits");
    } finally {
      copy.close();
    }
  }
  return target;
}

export function createStore(dbPath = defaultDbPath) {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  if (dbPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS family_settings (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      site_name TEXT NOT NULL,
      site_intro TEXT NOT NULL,
      theme TEXT NOT NULL,
      temple_address TEXT NOT NULL DEFAULT '',
      menu_items TEXT NOT NULL DEFAULT '[]',
      custom_domain TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS people (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      gender TEXT NOT NULL DEFAULT 'male',
      generation INTEGER NOT NULL DEFAULT 1,
      relation TEXT NOT NULL DEFAULT '',
      birth TEXT NOT NULL DEFAULT '',
      death TEXT NOT NULL DEFAULT '',
      spouse_id TEXT NOT NULL DEFAULT '',
      parent_ids TEXT NOT NULL DEFAULT '[]',
      branch TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      photo TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      date TEXT NOT NULL,
      lunar INTEGER NOT NULL DEFAULT 0,
      location TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      reminder INTEGER NOT NULL DEFAULT 1,
      is_public INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS posts (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Tin tức',
      date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Bản nháp',
      excerpt TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS membership_requests (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contributions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      title TEXT NOT NULL,
      story TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS public_messages (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL DEFAULT 'Lời nhắn từ website',
      message TEXT NOT NULL,
      created_at TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS discussions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      author TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS discussion_replies (
      id TEXT PRIMARY KEY,
      discussion_id TEXT NOT NULL,
      author TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (discussion_id) REFERENCES discussions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS albums (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      count INTEGER NOT NULL DEFAULT 0,
      date TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT 'gold'
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT UNIQUE NOT NULL,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  runMigrations(db);

  function seedIfEmpty() {
    const existingSettings = db.prepare("SELECT id FROM family_settings LIMIT 1").get();
    if (existingSettings) return;

    db.exec("BEGIN");
    try {
      db.prepare(`
        INSERT INTO family_settings (id, name, description, site_name, site_intro, theme, temple_address, menu_items, custom_domain)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        "nguyen",
        "Dòng họ Trần",
        "Gìn giữ cội nguồn và kết nối các thế hệ.",
        "Gia phả dòng họ Trần",
        "Nơi lưu giữ gốc tích, phả hệ và những giá trị truyền thống của con cháu qua bao thế hệ.",
        "heritage",
        "",
        JSON.stringify(initialMenuItems),
        ""
      );

      const insertPerson = db.prepare(`
        INSERT INTO people (id, name, gender, generation, relation, birth, death, spouse_id, parent_ids, branch, address, bio, photo, province)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const person of buildInitialPeople()) {
        insertPerson.run(
          person.id,
          person.name,
          person.gender || "male",
          Number(person.generation) || 1,
          person.relation || "",
          person.birth || "",
          person.death || "",
          person.spouseId || "",
          JSON.stringify(person.parentIds || []),
          person.branch || "",
          person.address || "",
          person.bio || "",
          person.photo || "",
          person.province || matchProvince(person.address)?.key || ""
        );
      }

      const insertEvent = db.prepare(`
        INSERT INTO events (id, title, date, lunar, location, description, reminder, is_public, repeat)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const event of initialEvents) {
        insertEvent.run(
          event.id,
          event.title,
          event.date,
          event.lunar ? 1 : 0,
          event.location || "",
          event.description || "",
          event.reminder !== false ? 1 : 0,
          event.public !== false ? 1 : 0,
          event.repeat === "yearly" ? "yearly" : "none"
        );
      }

      const insertPost = db.prepare(`
        INSERT INTO posts (id, title, category, date, status, excerpt)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const post of initialPosts) {
        insertPost.run(post.id, post.title, post.category, post.date, post.status, post.excerpt);
      }

      const insertAlbum = db.prepare(`
        INSERT INTO albums (id, title, description, count, date, color)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const album of initialAlbums) {
        insertAlbum.run(album.id, album.title, album.description, album.count, album.date, album.color);
      }

      db.prepare(`
        INSERT INTO activity_logs (id, actor, action, created_at)
        VALUES (?, ?, ?, ?)
      `).run("l1", "Hệ thống gia phả", "khởi tạo cơ sở dữ liệu dòng họ", new Date().toISOString());

      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  seedIfEmpty();

  const insertPersonStmt = db.prepare(`
    INSERT INTO people (id, name, gender, generation, relation, birth, death, spouse_id, parent_ids, branch, address, bio, photo, province)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  return {
    db,
    close() {
      db.close();
    },

    getSettings() {
      const row = db.prepare("SELECT * FROM family_settings LIMIT 1").get();
      return mapSettings(row);
    },

    updateSettings(patch) {
      const current = this.getSettings();
      const next = {
        name: typeof patch.name === "string" && patch.name.trim() ? patch.name.trim().slice(0, 140) : current.name,
        description: typeof patch.description === "string" ? patch.description.trim().slice(0, 1000) : current.description,
        siteName: typeof patch.siteName === "string" && patch.siteName.trim() ? patch.siteName.trim().slice(0, 160) : current.siteName,
        siteIntro: typeof patch.siteIntro === "string" ? patch.siteIntro.trim().slice(0, 1500) : current.siteIntro,
        theme: typeof patch.theme === "string" && patch.theme.trim() ? patch.theme.trim().slice(0, 40) : current.theme,
        templeAddress: typeof patch.templeAddress === "string" ? patch.templeAddress.trim().slice(0, 300) : current.templeAddress,
        menuItems: Array.isArray(patch.menuItems) ? patch.menuItems.map((item) => String(item).trim()).filter(Boolean).slice(0, 20) : current.menuItems,
        customDomain: typeof patch.customDomain === "string" ? patch.customDomain.trim().slice(0, 200) : current.customDomain
      };
      db.prepare(`
        UPDATE family_settings
        SET name = ?, description = ?, site_name = ?, site_intro = ?, theme = ?, temple_address = ?, menu_items = ?, custom_domain = ?
        WHERE id = ?
      `).run(
        next.name,
        next.description,
        next.siteName,
        next.siteIntro,
        next.theme,
        next.templeAddress,
        JSON.stringify(next.menuItems),
        next.customDomain,
        current.id
      );
      return this.getSettings();
    },

    listPeople() {
      return db.prepare("SELECT * FROM people ORDER BY seq ASC").all().map(mapPerson);
    },

    getPerson(id) {
      const row = db.prepare("SELECT * FROM people WHERE id = ?").get(id);
      return row ? mapPerson(row) : null;
    },

    createPerson(person) {
      insertPersonStmt.run(
        person.id,
        person.name,
        person.gender || "male",
        Number(person.generation) || 1,
        person.relation || "",
        person.birth || "",
        person.death || "",
        person.spouseId || "",
        JSON.stringify(Array.isArray(person.parentIds) ? person.parentIds : []),
        person.branch || "",
        person.address || "",
        person.bio || "",
        person.photo || "",
        person.province || ""
      );
      return this.getPerson(person.id);
    },

    importPeople(people) {
      db.exec("BEGIN");
      try {
        for (const person of people) {
          insertPersonStmt.run(
            person.id,
            person.name,
            person.gender || "male",
            Number(person.generation) || 1,
            person.relation || "",
            person.birth || "",
            person.death || "",
            person.spouseId || "",
            JSON.stringify(Array.isArray(person.parentIds) ? person.parentIds : []),
            person.branch || "",
            person.address || "",
            person.bio || "",
            person.photo || "",
            person.province || ""
          );
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      return people;
    },

    // Gán cùng một tỉnh/thành cho nhiều hồ sơ (một giao dịch). Trả về số hồ sơ được cập nhật.
    setProvinceBulk(ids, province) {
      db.exec("BEGIN");
      try {
        const update = db.prepare("UPDATE people SET province = ? WHERE id = ?");
        let updated = 0;
        for (const id of ids) updated += Number(update.run(province, id).changes);
        db.exec("COMMIT");
        return updated;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    updatePerson(id, changes) {
      const current = this.getPerson(id);
      if (!current) return null;
      const merged = { ...current, ...changes, id: current.id };
      db.prepare(`
        UPDATE people
        SET name = ?, gender = ?, generation = ?, relation = ?, birth = ?, death = ?, spouse_id = ?, parent_ids = ?, branch = ?, address = ?, bio = ?, photo = ?, province = ?
        WHERE id = ?
      `).run(
        String(merged.name).trim(),
        merged.gender || "male",
        Number(merged.generation) || 1,
        merged.relation || "",
        merged.birth || "",
        merged.death || "",
        merged.spouseId || "",
        JSON.stringify(Array.isArray(merged.parentIds) ? merged.parentIds : []),
        merged.branch || "",
        merged.address || "",
        merged.bio || "",
        merged.photo || "",
        merged.province || "",
        id
      );
      return this.getPerson(id);
    },

    deletePerson(id) {
      db.exec("BEGIN");
      try {
        const result = db.prepare("DELETE FROM people WHERE id = ?").run(id);
        if (result.changes === 0) {
          db.exec("ROLLBACK");
          return false;
        }
        db.prepare("UPDATE people SET spouse_id = '' WHERE spouse_id = ?").run(id);
        const affectedChildren = db.prepare("SELECT id, parent_ids FROM people WHERE parent_ids LIKE ?").all(`%${id}%`);
        const updateParents = db.prepare("UPDATE people SET parent_ids = ? WHERE id = ?");
        for (const row of affectedChildren) {
          const parentIds = parseJsonArray(row.parent_ids).filter((parentId) => parentId !== id);
          updateParents.run(JSON.stringify(parentIds), row.id);
        }
        db.exec("COMMIT");
        return true;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    listEvents() {
      return db.prepare("SELECT * FROM events ORDER BY seq ASC").all().map(mapEvent);
    },

    getEvent(id) {
      const row = db.prepare("SELECT * FROM events WHERE id = ?").get(id);
      return row ? mapEvent(row) : null;
    },

    createEvent(event) {
      db.prepare(`
        INSERT INTO events (id, title, date, lunar, lunar_leap, repeat, location, description, reminder, is_public)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        event.id,
        event.title,
        event.date,
        event.lunar ? 1 : 0,
        event.lunar && event.lunarLeap ? 1 : 0,
        event.repeat === "yearly" ? "yearly" : "none",
        event.location || "",
        event.description || "",
        event.reminder !== false ? 1 : 0,
        event.public !== false ? 1 : 0
      );
      return this.getEvent(event.id);
    },

    updateEvent(id, changes) {
      const current = this.getEvent(id);
      if (!current) return null;
      const merged = { ...current, ...changes, id: current.id };
      db.prepare(`
        UPDATE events
        SET title = ?, date = ?, lunar = ?, lunar_leap = ?, repeat = ?, location = ?, description = ?, reminder = ?, is_public = ?
        WHERE id = ?
      `).run(
        String(merged.title).trim(),
        merged.date,
        merged.lunar ? 1 : 0,
        merged.lunar && merged.lunarLeap ? 1 : 0,
        merged.repeat === "yearly" ? "yearly" : "none",
        merged.location || "",
        merged.description || "",
        merged.reminder !== false ? 1 : 0,
        merged.public !== false ? 1 : 0,
        id
      );
      return this.getEvent(id);
    },

    deleteEvent(id) {
      return db.prepare("DELETE FROM events WHERE id = ?").run(id).changes > 0;
    },

    // Danh sách KHÔNG chứa nội dung/ảnh bìa để nhẹ; xem getPost / getPostCover.
    listPosts(includeDrafts) {
      const rows = db.prepare(`
        SELECT id, title, category, date, status, excerpt, updated_at, (cover_image <> '') AS has_cover
        FROM posts
        ${includeDrafts ? "" : "WHERE status = 'Đã đăng'"}
        ORDER BY seq DESC
      `).all();
      return rows.map(mapPostSummary);
    },

    getPost(id) {
      const row = db.prepare("SELECT id, title, category, date, status, excerpt, content, updated_at, (cover_image <> '') AS has_cover FROM posts WHERE id = ?").get(id);
      return row ? { ...mapPostSummary(row), content: row.content || "" } : null;
    },

    // Trả về chuỗi data URL của ảnh bìa (hoặc "" nếu không có) và trạng thái bài.
    getPostCover(id) {
      const row = db.prepare("SELECT status, cover_image FROM posts WHERE id = ?").get(id);
      return row ? { status: row.status, coverImage: row.cover_image || "" } : null;
    },

    createPost(post) {
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO posts (id, title, category, date, status, excerpt, content, cover_image, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(post.id, post.title, post.category, post.date, post.status, post.excerpt || "", post.content || "", post.coverImage || "", now);
      return this.getPost(post.id);
    },

    updatePost(id, changes) {
      const row = db.prepare("SELECT title, category, status, excerpt, content, cover_image FROM posts WHERE id = ?").get(id);
      if (!row) return null;
      const next = {
        title: changes.title ?? row.title,
        category: changes.category ?? row.category,
        status: changes.status ?? row.status,
        excerpt: changes.excerpt ?? row.excerpt,
        content: changes.content ?? row.content,
        coverImage: changes.coverImage ?? row.cover_image
      };
      db.prepare("UPDATE posts SET title = ?, category = ?, status = ?, excerpt = ?, content = ?, cover_image = ?, updated_at = ? WHERE id = ?")
        .run(next.title, next.category, next.status, next.excerpt, next.content, next.coverImage, new Date().toISOString(), id);
      return this.getPost(id);
    },

    updatePostStatus(id, status) {
      return this.updatePost(id, { status });
    },

    deletePost(id) {
      return db.prepare("DELETE FROM posts WHERE id = ?").run(id).changes > 0;
    },

    countUsers() {
      return db.prepare("SELECT COUNT(*) AS total FROM users").get().total;
    },

    listManagedUsers() {
      return db.prepare("SELECT id, name, email, role, status, last_login_at AS lastLoginAt, must_change_password AS mustChangePassword FROM users ORDER BY created_at ASC").all();
    },
    markLogin(id) {
      db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    },
    enableUser(id) {
      db.prepare("UPDATE users SET status = 'active' WHERE id = ? AND status = 'disabled'").run(id);
      return this.getUserById(id);
    },
    listActiveUsers() {
      return db.prepare("SELECT id, name, email, role, status FROM users WHERE status = 'active' ORDER BY created_at ASC").all();
    },

    getUserById(id) {
      const row = db.prepare("SELECT id, name, email, password_hash, role, status, created_at, must_change_password, last_login_at FROM users WHERE id = ?").get(id);
      if (!row) return null;
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        passwordHash: row.password_hash,
        role: row.role,
        status: row.status,
        createdAt: row.created_at,
        lastLoginAt: row.last_login_at,
        mustChangePassword: Boolean(row.must_change_password)
      };
    },

    getUserByEmail(email) {
      const row = db.prepare("SELECT id, name, email, password_hash, role, status, created_at, must_change_password, last_login_at FROM users WHERE email = ?").get(email);
      if (!row) return null;
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        passwordHash: row.password_hash,
        role: row.role,
        status: row.status,
        createdAt: row.created_at,
        lastLoginAt: row.last_login_at,
        mustChangePassword: Boolean(row.must_change_password)
      };
    },

    createUser(user) {
      db.prepare(`
        INSERT INTO users (id, name, email, password_hash, role, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(user.id, user.name, user.email, user.passwordHash, user.role, user.status, user.createdAt || new Date().toISOString());
      return this.getUserById(user.id);
    },

    updateUserRole(id, role) {
      db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, id);
      return this.getUserById(id);
    },

    disableUser(id) {
      db.exec("BEGIN");
      try {
        db.prepare("UPDATE users SET status = 'disabled' WHERE id = ?").run(id);
        db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    // Đặt mật khẩu mới; hủy mọi phiên của người dùng (trừ phiên keepToken nếu có).
    setUserPassword(id, passwordHash, { mustChange = false, keepToken = "" } = {}) {
      db.exec("BEGIN");
      try {
        const result = db.prepare("UPDATE users SET password_hash = ?, must_change_password = ? WHERE id = ?").run(passwordHash, mustChange ? 1 : 0, id);
        if (result.changes === 0) {
          db.exec("ROLLBACK");
          return null;
        }
        if (keepToken) db.prepare("DELETE FROM sessions WHERE user_id = ? AND token <> ?").run(id, keepToken);
        else db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
        db.exec("COMMIT");
        return this.getUserById(id);
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    // Giới hạn tần suất lưu bền trong SQLite (không mất khi khởi động lại máy chủ).
    rateLimitStatus(bucket, key, max) {
      const now = Date.now();
      const row = db.prepare("SELECT count, expires_at FROM rate_limits WHERE bucket = ? AND key = ?").get(bucket, key);
      if (!row || row.expires_at <= now || row.count < max) return { blocked: false, retryAfterMs: 0 };
      return { blocked: true, retryAfterMs: row.expires_at - now };
    },

    rateLimitRecord(bucket, key, windowMs) {
      const now = Date.now();
      db.prepare("DELETE FROM rate_limits WHERE expires_at <= ?").run(now);
      db.prepare(`
        INSERT INTO rate_limits (bucket, key, count, expires_at) VALUES (?, ?, 1, ?)
        ON CONFLICT(bucket, key) DO UPDATE SET count = count + 1
      `).run(bucket, key, now + windowMs);
    },

    rateLimitReset(bucket, key) {
      db.prepare("DELETE FROM rate_limits WHERE bucket = ? AND key = ?").run(bucket, key);
    },

    rateLimitConsume(bucket, key, max, windowMs) {
      const status = this.rateLimitStatus(bucket, key, max);
      if (status.blocked) return { allowed: false, retryAfterMs: status.retryAfterMs };
      this.rateLimitRecord(bucket, key, windowMs);
      return { allowed: true, retryAfterMs: 0 };
    },

    backupTo(filePath) {
      return backupDatabase(db, filePath);
    },

    createSession(token, userId, expiresAt) {
      db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
      db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)").run(token, userId, expiresAt);
    },

    getSessionUser(token) {
      if (!token) return null;
      const row = db.prepare(`
        SELECT s.expires_at, u.id, u.name, u.email, u.role, u.status, u.must_change_password
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token = ?
      `).get(token);
      if (!row) return null;
      if (row.expires_at <= Date.now()) {
        db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
        return null;
      }
      if (row.status !== "active") return null;
      return { id: row.id, name: row.name, email: row.email, role: row.role, status: row.status, mustChangePassword: Boolean(row.must_change_password) };
    },

    deleteSession(token) {
      if (token) db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    },

    hasPendingMembershipRequest(email) {
      return Boolean(db.prepare("SELECT 1 FROM membership_requests WHERE email = ? AND status = 'pending' LIMIT 1").get(email));
    },

    createMembershipRequest(request) {
      db.prepare(`
        INSERT INTO membership_requests (id, name, email, password_hash, reason, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(request.id, request.name, request.email, request.passwordHash, request.reason || "", request.status, request.createdAt);
    },

    listPendingMembershipRequests() {
      return db.prepare(`
        SELECT id, name, email, reason, created_at AS createdAt, status
        FROM membership_requests
        WHERE status = 'pending'
        ORDER BY created_at DESC
      `).all();
    },

    getMembershipRequest(id) {
      const row = db.prepare("SELECT * FROM membership_requests WHERE id = ?").get(id);
      if (!row) return null;
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        passwordHash: row.password_hash,
        reason: row.reason,
        status: row.status,
        createdAt: row.created_at
      };
    },

    approveMembershipRequest(id, newUser) {
      db.exec("BEGIN");
      try {
        const result = db.prepare("UPDATE membership_requests SET status = 'approved' WHERE id = ? AND status = 'pending'").run(id);
        if (result.changes === 0) {
          db.exec("ROLLBACK");
          return null;
        }
        db.prepare(`
          INSERT INTO users (id, name, email, password_hash, role, status, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(newUser.id, newUser.name, newUser.email, newUser.passwordHash, newUser.role, newUser.status, new Date().toISOString());
        db.exec("COMMIT");
        return this.getUserById(newUser.id);
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    rejectMembershipRequest(id) {
      return db.prepare("UPDATE membership_requests SET status = 'rejected', password_hash = '' WHERE id = ? AND status = 'pending'").run(id).changes > 0;
    },

    createContribution(contribution) {
      db.prepare(`
        INSERT INTO contributions (id, user_id, name, title, story, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(contribution.id, contribution.userId, contribution.name, contribution.title, contribution.story, contribution.status, contribution.createdAt);
    },

    listPendingContributions() {
      return db.prepare(`
        SELECT id, user_id AS userId, name, title, story, status, created_at AS createdAt
        FROM contributions
        WHERE status = 'pending'
        ORDER BY created_at DESC
      `).all();
    },

    approveContribution(id, post) {
      db.exec("BEGIN");
      try {
        const row = db.prepare("SELECT * FROM contributions WHERE id = ? AND status = 'pending'").get(id);
        if (!row) {
          db.exec("ROLLBACK");
          return null;
        }
        db.prepare("UPDATE contributions SET status = 'approved' WHERE id = ?").run(id);
        const createdPost = {
          id: post.id,
          title: row.title,
          category: "Phả ký",
          date: post.date,
          status: "Đã đăng",
          excerpt: summarizeText(row.story),
          content: row.story
        };
        db.prepare(`
          INSERT INTO posts (id, title, category, date, status, excerpt, content, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(createdPost.id, createdPost.title, createdPost.category, createdPost.date, createdPost.status, createdPost.excerpt, createdPost.content, new Date().toISOString());
        db.exec("COMMIT");
        return createdPost;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    rejectContribution(id) {
      return db.prepare("UPDATE contributions SET status = 'rejected' WHERE id = ? AND status = 'pending'").run(id).changes > 0;
    },

    createPublicMessage(item) {
      db.prepare(`
        INSERT INTO public_messages (id, name, email, subject, message, created_at, read)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(item.id, item.name, item.email, item.subject || "Lời nhắn từ website", item.message, item.createdAt, item.read ? 1 : 0);
    },

    listPublicMessages() {
      return db.prepare(`
        SELECT id, name, email, subject, message, created_at AS createdAt, read
        FROM public_messages
        ORDER BY created_at DESC
      `).all().map((row) => ({ ...row, read: Boolean(row.read) }));
    },

    markPublicMessageRead(id, read = true) {
      const result = db.prepare("UPDATE public_messages SET read = ? WHERE id = ?").run(read ? 1 : 0, id);
      return result.changes > 0;
    },

    listDiscussions() {
      const rows = db.prepare("SELECT id, title, body, author, created_at AS createdAt FROM discussions ORDER BY created_at DESC").all();
      const replies = db.prepare("SELECT id, discussion_id AS discussionId, author, body, created_at AS createdAt FROM discussion_replies ORDER BY created_at ASC").all();
      const repliesByDiscussion = new Map();
      for (const reply of replies) {
        const list = repliesByDiscussion.get(reply.discussionId) || [];
        list.push({ id: reply.id, author: reply.author, body: reply.body, createdAt: reply.createdAt });
        repliesByDiscussion.set(reply.discussionId, list);
      }
      return rows.map((row) => ({ ...row, replies: repliesByDiscussion.get(row.id) || [] }));
    },

    getDiscussion(id) {
      return db.prepare("SELECT id, title, body, author, created_at AS createdAt FROM discussions WHERE id = ?").get(id) || null;
    },

    createDiscussion(discussion) {
      db.prepare(`
        INSERT INTO discussions (id, title, body, author, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(discussion.id, discussion.title, discussion.body, discussion.author, discussion.createdAt);
      return { ...discussion, replies: [] };
    },

    createDiscussionReply(discussionId, reply) {
      db.prepare(`
        INSERT INTO discussion_replies (id, discussion_id, author, body, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(reply.id, discussionId, reply.author, reply.body, reply.createdAt);
      return reply;
    },

    countByProvince() {
      const rows = db.prepare(`
        SELECT address, COUNT(*) AS memberCount
        FROM people
        WHERE address <> ''
        GROUP BY address
        ORDER BY memberCount DESC
      `).all();
      return rows.map((row) => ({
        province: row.address,
        memberCount: Number(row.memberCount)
      }));
    },

    listAlbums() {
      return db.prepare("SELECT id, title, description, count, date, color FROM albums ORDER BY seq DESC").all();
    },

    createAlbum(album) {
      db.prepare(`
        INSERT INTO albums (id, title, description, count, date, color)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(album.id, album.title, album.description || "", album.count || 0, album.date, album.color || "gold");
      return album;
    },

    deleteAlbum(id) {
      return db.prepare("DELETE FROM albums WHERE id = ?").run(id).changes > 0;
    },

    recordActivity(actor, action) {
      const entry = {
        id: randomUUID(),
        actor: String(actor || "Hệ thống"),
        action: String(action || ""),
        createdAt: new Date().toISOString()
      };
      db.prepare(`
        INSERT INTO activity_logs (id, actor, action, created_at)
        VALUES (?, ?, ?, ?)
      `).run(entry.id, entry.actor, entry.action, entry.createdAt);
      return entry;
    },

    queryActivity({ actor = "", action = "", from = "", to = "", limit = 50, offset = 0 } = {}) {
      const where = "WHERE instr(lower(actor), lower(?)) > 0 AND instr(lower(action), lower(?)) > 0 AND (? = '' OR created_at >= ?) AND (? = '' OR created_at < ?)";
      const args = [actor, action, from, from, to, to];
      const total = db.prepare(`SELECT count(*) AS total FROM activity_logs ${where}`).get(...args).total;
      const rows = db.prepare(`SELECT id, actor, action, created_at AS createdAt FROM activity_logs ${where} ORDER BY seq DESC LIMIT ? OFFSET ?`).all(...args, limit, offset);
      return { total, rows };
    },
    listActivity(limit = 50) {
      return db.prepare(`
        SELECT id, actor, action, created_at AS createdAt
        FROM activity_logs
        ORDER BY seq DESC
        LIMIT ?
      `).all(limit);
    }
  };
}
