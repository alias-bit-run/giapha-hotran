// 34 tỉnh/thành phố của Việt Nam sau sắp xếp đơn vị hành chính (hiệu lực 01/07/2025).
// `former` là tên các tỉnh/thành cũ đã sáp nhập vào đơn vị này: địa chỉ ghi tên cũ
// (ví dụ "Bình Dương") vẫn được quy về đơn vị mới (TP. Hồ Chí Minh).
// `aka` là cách viết tắt hoặc tên gọi khác thường gặp.

export const PROVINCES = [
  { key: "ha-noi", name: "Hà Nội", former: [], aka: ["Hanoi"] },
  { key: "tp-ho-chi-minh", name: "TP. Hồ Chí Minh", names: ["Hồ Chí Minh"], former: ["Bình Dương", "Bà Rịa - Vũng Tàu"], aka: ["Sài Gòn", "Saigon", "TPHCM", "TP HCM", "HCM", "Bà Rịa", "Vũng Tàu"] },
  { key: "hai-phong", name: "Hải Phòng", former: ["Hải Dương"], aka: [] },
  { key: "da-nang", name: "Đà Nẵng", former: ["Quảng Nam"], aka: [] },
  { key: "can-tho", name: "Cần Thơ", former: ["Sóc Trăng", "Hậu Giang"], aka: [] },
  { key: "hue", name: "Huế", former: [], aka: ["Thừa Thiên Huế"] },
  { key: "tuyen-quang", name: "Tuyên Quang", former: ["Hà Giang"], aka: [] },
  { key: "lao-cai", name: "Lào Cai", former: ["Yên Bái"], aka: [] },
  { key: "thai-nguyen", name: "Thái Nguyên", former: ["Bắc Kạn"], aka: ["Bắc Cạn"] },
  { key: "phu-tho", name: "Phú Thọ", former: ["Vĩnh Phúc", "Hòa Bình"], aka: [] },
  { key: "bac-ninh", name: "Bắc Ninh", former: ["Bắc Giang"], aka: [] },
  { key: "hung-yen", name: "Hưng Yên", former: ["Thái Bình"], aka: [] },
  { key: "ninh-binh", name: "Ninh Bình", former: ["Hà Nam", "Nam Định"], aka: [] },
  { key: "quang-tri", name: "Quảng Trị", former: ["Quảng Bình"], aka: [] },
  { key: "quang-ngai", name: "Quảng Ngãi", former: ["Kon Tum"], aka: [] },
  { key: "gia-lai", name: "Gia Lai", former: ["Bình Định"], aka: [] },
  { key: "khanh-hoa", name: "Khánh Hòa", former: ["Ninh Thuận"], aka: [] },
  { key: "lam-dong", name: "Lâm Đồng", former: ["Đắk Nông", "Bình Thuận"], aka: ["Đăk Nông"] },
  { key: "dak-lak", name: "Đắk Lắk", former: ["Phú Yên"], aka: ["Đăk Lăk", "Dak Lak"] },
  { key: "dong-nai", name: "Đồng Nai", former: ["Bình Phước"], aka: [] },
  { key: "tay-ninh", name: "Tây Ninh", former: ["Long An"], aka: [] },
  { key: "vinh-long", name: "Vĩnh Long", former: ["Bến Tre", "Trà Vinh"], aka: [] },
  { key: "dong-thap", name: "Đồng Tháp", former: ["Tiền Giang"], aka: [] },
  { key: "ca-mau", name: "Cà Mau", former: ["Bạc Liêu"], aka: [] },
  { key: "an-giang", name: "An Giang", former: ["Kiên Giang"], aka: [] },
  { key: "cao-bang", name: "Cao Bằng", former: [], aka: [] },
  { key: "lang-son", name: "Lạng Sơn", former: [], aka: [] },
  { key: "lai-chau", name: "Lai Châu", former: [], aka: [] },
  { key: "dien-bien", name: "Điện Biên", former: [], aka: [] },
  { key: "son-la", name: "Sơn La", former: [], aka: [] },
  { key: "quang-ninh", name: "Quảng Ninh", former: [], aka: [] },
  { key: "thanh-hoa", name: "Thanh Hóa", former: [], aka: [] },
  { key: "nghe-an", name: "Nghệ An", former: [], aka: [] },
  { key: "ha-tinh", name: "Hà Tĩnh", former: [], aka: [] }
];

// Bỏ dấu, chữ thường, chỉ giữ chữ-số, gộp khoảng trắng.
export function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function aliasList(province) {
  return [province.name, ...(province.names || []), ...province.former, ...province.aka]
    .map(normalizeText)
    .filter(Boolean);
}

const provinceAliases = PROVINCES.map((province) => ({ province, aliases: aliasList(province) }));

// Quy một địa chỉ tự do (ví dụ "12 Lê Lợi, Hội An, Quảng Nam") về đơn vị hành chính mới.
// Nếu địa chỉ nhắc nhiều tỉnh, lấy tỉnh xuất hiện cuối cùng (thường là cấp cao nhất).
export function matchProvince(address) {
  const text = ` ${normalizeText(address)} `;
  if (text.trim() === "") return null;
  let best = null;
  for (const { province, aliases } of provinceAliases) {
    for (const alias of aliases) {
      const index = text.lastIndexOf(` ${alias} `);
      if (index !== -1 && (!best || index > best.index)) best = { province, index };
    }
  }
  return best ? best.province : null;
}

// Từ khóa tìm kiếm: khớp tên mới, tên cũ và tên gọi khác (không phân biệt dấu).
export function provinceMatchesQuery(province, query) {
  const needle = normalizeText(query);
  if (!needle) return true;
  return aliasList(province).some((alias) => alias.includes(needle));
}

const prefixPattern = /^(thanh pho|tinh|tp)\s+/;

// Nhận ra tỉnh của một feature GeoJSON bằng mọi thuộc tính dạng chuỗi
// (name, fullName, NAME_1, ten_tinh...), nên không phụ thuộc tên trường của nguồn dữ liệu.
export function provinceFromProperties(properties) {
  const candidates = Object.values(properties || {})
    .filter((value) => typeof value === "string")
    .map(normalizeText)
    .map((text) => text.replace(prefixPattern, ""))
    .filter(Boolean);
  for (const province of PROVINCES) {
    const names = [province.name, ...(province.names || []), ...province.aka].map(normalizeText);
    if (candidates.some((candidate) => names.includes(candidate))) return province;
  }
  return null;
}

export function isProvinceKey(value) {
  return PROVINCES.some((province) => province.key === value);
}
