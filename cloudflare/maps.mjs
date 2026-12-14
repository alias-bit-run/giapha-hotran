const initialMenuItems = [];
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


export {mapPerson,mapEvent,mapPostSummary,mapSettings};
