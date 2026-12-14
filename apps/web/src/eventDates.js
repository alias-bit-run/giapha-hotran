import { isValidSolarDate, leapMonthOfYear, lunarToSolar, solarToLunar } from "./lunar.js";

// Ngày sự kiện lưu dạng "dd/mm/yyyy".
//  - Sự kiện dương lịch: đó là ngày dương lịch.
//  - Sự kiện âm lịch (event.lunar): đó là ngày-tháng-năm ÂM lịch; event.lunarLeap = tháng nhuận.
//  - event.repeat === "yearly": lặp lại mỗi năm vào cùng ngày-tháng (dương hoặc âm).

export function parseDmy(value) {
  const match = String(value ?? "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return match ? { day: Number(match[1]), month: Number(match[2]), year: Number(match[3]) } : null;
}

export function formatDmy({ day, month, year }) {
  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

export function formatLunar(lunar, { withYear = false } = {}) {
  const base = `${lunar.day}/${lunar.month}${lunar.leap ? " (nhuận)" : ""}`;
  return withYear ? `${base}/${lunar.year}` : base;
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function toDate({ day, month, year }) {
  return new Date(year, month - 1, day);
}

// Quy ngày âm lịch về dương lịch, có xử lý hai tình huống thực tế của ngày giỗ:
//  - Năm không có tháng nhuận đó: tính theo tháng thường cùng số.
//  - Tháng thiếu (29 ngày) không có ngày 30: tính vào ngày 29.
function resolveLunar(day, month, year, leap) {
  const attempts = [[day, leap, null]];
  if (leap) attempts.push([day, false, "Năm này không có tháng nhuận nên tính theo tháng thường."]);
  if (day === 30) {
    attempts.push([29, leap, "Tháng âm lịch này thiếu (29 ngày) nên tính vào ngày 29."]);
    if (leap) attempts.push([29, false, "Tháng âm lịch này thiếu (29 ngày) nên tính vào ngày 29."]);
  }
  for (const [d, l, note] of attempts) {
    const solar = lunarToSolar(d, month, year, l);
    if (solar) return { solar, lunar: { day: d, month, year, leap: l }, note };
  }
  return null;
}

function occurrenceFrom(solar, lunar, note, today) {
  const date = toDate(solar);
  return {
    date,
    solar,
    lunar: lunar || solarToLunar(solar.day, solar.month, solar.year),
    note: note || null,
    isPast: date < startOfDay(today),
    daysUntil: Math.round((date - startOfDay(today)) / 86400000)
  };
}

// Lần diễn ra kế tiếp (từ hôm nay trở đi) của sự kiện. Sự kiện một lần đã qua trả về lần duy nhất đó với isPast = true.
export function nextOccurrence(event, today = new Date()) {
  const parts = parseDmy(event.date);
  if (!parts) return null;
  const todayStart = startOfDay(today);
  const yearly = event.repeat === "yearly";

  if (event.lunar) {
    if (!yearly) {
      const resolved = resolveLunar(parts.day, parts.month, parts.year, Boolean(event.lunarLeap));
      return resolved ? occurrenceFrom(resolved.solar, resolved.lunar, resolved.note, today) : null;
    }
    const currentLunarYear = solarToLunar(todayStart.getDate(), todayStart.getMonth() + 1, todayStart.getFullYear())?.year ?? todayStart.getFullYear();
    for (let year = currentLunarYear - 1; year <= currentLunarYear + 2; year += 1) {
      const resolved = resolveLunar(parts.day, parts.month, year, Boolean(event.lunarLeap));
      if (resolved && toDate(resolved.solar) >= todayStart) return occurrenceFrom(resolved.solar, resolved.lunar, resolved.note, today);
    }
    return null;
  }

  if (!isValidSolarDate(parts.day, parts.month, parts.year)) return null;
  if (!yearly) return occurrenceFrom(parts, null, null, today);
  for (let year = todayStart.getFullYear(); year <= todayStart.getFullYear() + 1; year += 1) {
    // 29/2 ở năm không nhuận: tính vào 28/2.
    const lastDay = new Date(year, parts.month, 0).getDate();
    const day = Math.min(parts.day, lastDay);
    const note = day !== parts.day ? "Năm này không có ngày 29/2 nên tính vào 28/2." : null;
    if (toDate({ day, month: parts.month, year }) >= todayStart) return occurrenceFrom({ day, month: parts.month, year }, null, note, today);
  }
  return null;
}

// Gắn lần diễn ra kế tiếp vào từng sự kiện và sắp xếp: sắp tới (gần nhất trước), rồi đã qua (mới nhất trước).
export function withOccurrences(events, today = new Date()) {
  const items = events.map((event) => ({ event, occurrence: nextOccurrence(event, today) }));
  const upcoming = items.filter((item) => item.occurrence && !item.occurrence.isPast).sort((a, b) => a.occurrence.date - b.occurrence.date);
  const past = items.filter((item) => item.occurrence && item.occurrence.isPast).sort((a, b) => b.occurrence.date - a.occurrence.date);
  const undated = items.filter((item) => !item.occurrence);
  return [...upcoming, ...past, ...undated];
}

export function countdownLabel(occurrence) {
  if (!occurrence) return "";
  if (occurrence.isPast) return "Đã diễn ra";
  if (occurrence.daysUntil === 0) return "Hôm nay";
  if (occurrence.daysUntil === 1) return "Ngày mai";
  return `Còn ${occurrence.daysUntil} ngày`;
}

// Số tháng nhuận của một năm âm lịch (để form gợi ý đúng).
export { leapMonthOfYear };
