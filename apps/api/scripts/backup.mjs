// Sao lưu cơ sở dữ liệu SQLite ra tệp có ngày giờ, giữ lại N bản gần nhất.
//
// Cách dùng (từ thư mục gốc dự án):
//   npm run backup -w apps/api
//   npm run backup -w apps/api -- --keep 30 --out "D:\\Sao-luu-gia-pha"
//
// Có thể chạy khi máy chủ đang bật. Đường dẫn CSDL lấy từ biến DB_PATH (nếu có) hoặc mặc định.
// Bản sao KHÔNG chứa phiên đăng nhập, nhưng vẫn chứa mật khẩu đã băm và toàn bộ dữ liệu gia đình:
// hãy cất ở nơi an toàn và nên chép thêm ra ổ đĩa/máy khác.

import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { backupDatabase, defaultDbPath } from "../src/db.js";

function readArgs(argv) {
  const args = { keep: 14, out: "" };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--keep") args.keep = Number(argv[(i += 1)]);
    else if (argv[i] === "--out") args.out = String(argv[(i += 1)] || "");
    else {
      console.error(`Tham số không hợp lệ: ${argv[i]}\nDùng: npm run backup -w apps/api -- [--keep 14] [--out thư-mục]`);
      process.exit(1);
    }
  }
  if (!Number.isInteger(args.keep) || args.keep < 1) {
    console.error("--keep phải là số nguyên từ 1 trở lên.");
    process.exit(1);
  }
  return args;
}

const { keep, out } = readArgs(process.argv.slice(2));
const dbPath = path.resolve(process.env.DB_PATH || defaultDbPath);
if (!fs.existsSync(dbPath)) {
  console.error(`Không tìm thấy cơ sở dữ liệu tại ${dbPath}. Hãy đặt biến DB_PATH nếu tệp nằm nơi khác.`);
  process.exit(1);
}

const outDir = path.resolve(out || path.join(path.dirname(dbPath), "backups"));
const pad = (value) => String(value).padStart(2, "0");
const now = new Date();
const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
const target = path.join(outDir, `family-archive-${stamp}.sqlite`);

const db = new DatabaseSync(dbPath);
try {
  backupDatabase(db, target);
} finally {
  db.close();
}
console.log(`Đã sao lưu: ${target} (${(fs.statSync(target).size / 1024).toFixed(0)} KB)`);

// Chỉ dọn các tệp do chính lệnh này tạo ra (đúng mẫu tên), không đụng tệp khác trong thư mục.
const pattern = /^family-archive-\d{8}-\d{6}\.sqlite$/;
const existing = fs.readdirSync(outDir).filter((name) => pattern.test(name)).sort();
const stale = existing.slice(0, Math.max(0, existing.length - keep));
for (const name of stale) fs.rmSync(path.join(outDir, name), { force: true });
if (stale.length) console.log(`Đã xóa ${stale.length} bản sao lưu cũ, giữ ${existing.length - stale.length} bản mới nhất.`);
