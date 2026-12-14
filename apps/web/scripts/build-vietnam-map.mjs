// Gộp dữ liệu ranh giới 34 tỉnh/thành phố thành MỘT tệp GeoJSON nhẹ cho website.
//
// Cách dùng (từ thư mục gốc dự án):
//   npm run build:map -w apps/web -- "C:\duong-dan\toi\thu-muc-geojson" [dung-sai]
//
// - Tham số 1: thư mục chứa các tệp .geojson của từng tỉnh (có thể lồng nhau; thư mục
//   "wards" bị bỏ qua), HOẶC một tệp GeoJSON FeatureCollection duy nhất.
// - Tham số 2 (tùy chọn): dung sai giản lược theo độ, mặc định 0.01 (~1 km). Số lớn hơn
//   => tệp nhỏ hơn, hình thô hơn.
//
// Kết quả: apps/web/public/data/vietnam-provinces.geojson

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const outputFile = path.resolve(here, "../public/data/vietnam-provinces.geojson");

const [inputArg, toleranceArg] = process.argv.slice(2);
if (!inputArg) {
  console.error("Thiếu đường dẫn dữ liệu. Ví dụ: npm run build:map -w apps/web -- \"C:\\du-lieu\\geojson\"");
  process.exit(1);
}
const tolerance = Number(toleranceArg ?? 0.01);
if (!Number.isFinite(tolerance) || tolerance < 0) {
  console.error("Dung sai không hợp lệ.");
  process.exit(1);
}

function collectFiles(target) {
  const stat = fs.statSync(target);
  if (stat.isFile()) return [target];
  return fs.readdirSync(target, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) return entry.name.toLowerCase() === "wards" ? [] : collectFiles(full);
    return /\.(geo)?json$/i.test(entry.name) ? [full] : [];
  });
}

function readFeatures(file) {
  const data = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  if (data.type === "FeatureCollection") return data.features || [];
  if (data.type === "Feature") return [data];
  return [];
}

function perpendicularDistanceSquared(point, start, end) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  if (dx === 0 && dy === 0) return (point[0] - start[0]) ** 2 + (point[1] - start[1]) ** 2;
  const t = Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / (dx * dx + dy * dy)));
  return (point[0] - (start[0] + t * dx)) ** 2 + (point[1] - (start[1] + t * dy)) ** 2;
}

// Douglas-Peucker không đệ quy (tránh tràn ngăn xếp với đường bờ biển dài).
function simplifyLine(points, tol) {
  if (points.length <= 2 || tol === 0) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  const tolSquared = tol * tol;
  while (stack.length) {
    const [first, last] = stack.pop();
    let maxDistance = 0;
    let index = -1;
    for (let i = first + 1; i < last; i += 1) {
      const distance = perpendicularDistanceSquared(points[i], points[first], points[last]);
      if (distance > maxDistance) { maxDistance = distance; index = i; }
    }
    if (index !== -1 && maxDistance > tolSquared) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function round(position) {
  return [Math.round(position[0] * 10000) / 10000, Math.round(position[1] * 10000) / 10000];
}

function boundingRing(ring) {
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = Math.max(tolerance / 2, 0.002);
  return [[x1 - pad, y1 - pad], [x2 + pad, y1 - pad], [x2 + pad, y2 + pad], [x1 - pad, y2 + pad], [x1 - pad, y1 - pad]];
}

function simplifyRing(ring) {
  const open = ring.slice(0, -1);
  const simplified = simplifyLine(open, tolerance);
  // Đảo nhỏ bị giản lược quá tay: thay bằng hình chữ nhật nhỏ để vẫn còn dấu trên bản đồ.
  if (simplified.length < 3) return boundingRing(ring).map(round);
  return [...simplified, simplified[0]].map(round);
}

function simplifyGeometry(geometry) {
  if (!geometry) return null;
  if (geometry.type === "Polygon") return { type: "Polygon", coordinates: geometry.coordinates.map(simplifyRing) };
  if (geometry.type === "MultiPolygon") return { type: "MultiPolygon", coordinates: geometry.coordinates.map((polygon) => polygon.map(simplifyRing)) };
  return null;
}

const keepProperties = ["code", "name", "nameEn", "fullName", "codeName"];

function slimProperties(properties = {}) {
  const picked = Object.fromEntries(keepProperties.filter((key) => properties[key] != null).map((key) => [key, properties[key]]));
  // Nguồn khác tên trường: giữ mọi thuộc tính dạng chuỗi/số ngắn.
  if (Object.keys(picked).length === 0) {
    return Object.fromEntries(Object.entries(properties).filter(([, value]) => (typeof value === "string" && value.length < 80) || typeof value === "number"));
  }
  return picked;
}

const files = collectFiles(path.resolve(inputArg));
if (files.length === 0) {
  console.error("Không tìm thấy tệp .geojson nào trong đường dẫn đã cho.");
  process.exit(1);
}

const features = files.flatMap(readFeatures)
  .map((feature) => ({ type: "Feature", properties: slimProperties(feature.properties), geometry: simplifyGeometry(feature.geometry) }))
  .filter((feature) => feature.geometry);

if (features.length === 0) {
  console.error("Các tệp không chứa hình học Polygon/MultiPolygon.");
  process.exit(1);
}

fs.mkdirSync(path.dirname(outputFile), { recursive: true });
fs.writeFileSync(outputFile, JSON.stringify({ type: "FeatureCollection", features }));

const size = fs.statSync(outputFile).size;
console.log(`Đã ghi ${features.length} đơn vị từ ${files.length} tệp -> ${outputFile}`);
console.log(`Dung lượng: ${(size / 1024).toFixed(0)} KB (dung sai ${tolerance}).`);
if (features.length !== 34) console.warn(`Lưu ý: có ${features.length} đơn vị, trong khi mong đợi 34 tỉnh/thành phố.`);
if (size > 3 * 1024 * 1024) console.warn("Tệp còn lớn: chạy lại với dung sai cao hơn, ví dụ 0.02 hoặc 0.03.");
