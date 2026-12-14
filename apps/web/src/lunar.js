// Đổi giữa dương lịch và âm lịch Việt Nam (múi giờ UTC+7), theo thuật toán của Hồ Ngọc Đức.
// Phạm vi tin cậy: các năm 1900–2199. Hàm không phụ thuộc thư viện nào và chạy cả ở trình duyệt lẫn Node.

const PI = Math.PI;
const TIME_ZONE = 7;

function intDiv(a, b) {
  return Math.floor(a / b);
}

// Số ngày Julian (nguyên) của một ngày dương lịch (lịch Gregory; trước 15/10/1582 dùng lịch Julius).
export function jdFromDate(dd, mm, yy) {
  const a = intDiv(14 - mm, 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd = dd + intDiv(153 * m + 2, 5) + 365 * y + intDiv(y, 4) - intDiv(y, 100) + intDiv(y, 400) - 32045;
  if (jd < 2299161) jd = dd + intDiv(153 * m + 2, 5) + 365 * y + intDiv(y, 4) - 32083;
  return jd;
}

export function jdToDate(jd) {
  let a;
  let b;
  let c;
  if (jd > 2299160) {
    a = jd + 32044;
    b = intDiv(4 * a + 3, 146097);
    c = a - intDiv(b * 146097, 4);
  } else {
    b = 0;
    c = jd + 32082;
  }
  const d = intDiv(4 * c + 3, 1461);
  const e = c - intDiv(1461 * d, 4);
  const m = intDiv(5 * e + 2, 153);
  return {
    day: e - intDiv(153 * m + 2, 5) + 1,
    month: m + 3 - 12 * intDiv(m, 10),
    year: b * 100 + d - 4800 + intDiv(m, 10)
  };
}

// Ngày (số Julian) của lần trăng non thứ k tính từ 1/1/1900.
function newMoon(k) {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = PI / 180;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 -= 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const deltat = T < -11
    ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
    : -0.000278 + 0.000265 * T + 0.000262 * T2;
  return Jd1 + C1 - deltat;
}

// Kinh độ Mặt Trời (0..2π) vào thời điểm jdn (số Julian, tính theo giờ UT).
function sunLongitude(jdn) {
  const T = (jdn - 2451545.0) / 36525;
  const T2 = T * T;
  const dr = PI / 180;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr;
  L -= PI * 2 * intDiv(L, PI * 2);
  return L;
}

const getSunLongitude = (dayNumber) => intDiv(sunLongitude(dayNumber - 0.5 - TIME_ZONE / 24) / PI * 6, 1);
const getNewMoonDay = (k) => intDiv(newMoon(k) + 0.5 + TIME_ZONE / 24, 1);

function getLunarMonth11(yy) {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = intDiv(off, 29.530588853);
  let nm = getNewMoonDay(k);
  if (getSunLongitude(nm) >= 9) nm = getNewMoonDay(k - 1);
  return nm;
}

function getLeapMonthOffset(a11) {
  const k = intDiv((a11 - 2415021.076998695) / 29.530588853 + 0.5, 1);
  let last = 0;
  let i = 1;
  let arc = getSunLongitude(getNewMoonDay(k + i));
  do {
    last = arc;
    i += 1;
    arc = getSunLongitude(getNewMoonDay(k + i));
  } while (arc !== last && i < 14);
  return i - 1;
}

// Dương lịch -> âm lịch. Trả về { day, month, year, leap } hoặc null nếu ngoài phạm vi.
export function solarToLunar(dd, mm, yy) {
  if (!isValidSolarDate(dd, mm, yy)) return null;
  const dayNumber = jdFromDate(dd, mm, yy);
  // Tìm lần trăng non k sao cho ngày mùng 1 của tháng chứa dayNumber nằm trong [getNewMoonDay(k), getNewMoonDay(k + 1)).
  // Phép ước lượng ban đầu có thể lệch một đơn vị ở vài ngày hiếm gặp nên luôn điều chỉnh lại.
  let k = intDiv(dayNumber - 2415021.076998695, 29.530588853);
  while (getNewMoonDay(k + 1) <= dayNumber) k += 1;
  while (getNewMoonDay(k) > dayNumber) k -= 1;
  const monthStart = getNewMoonDay(k);
  let a11 = getLunarMonth11(yy);
  let b11 = a11;
  let lunarYear;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = getLunarMonth11(yy - 1);
  } else {
    lunarYear = yy + 1;
    b11 = getLunarMonth11(yy + 1);
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = intDiv((monthStart - a11) / 29, 1);
  let lunarLeap = false;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) lunarLeap = true;
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;
  return { day: lunarDay, month: lunarMonth, year: lunarYear, leap: lunarLeap };
}

// Âm lịch -> dương lịch. Trả về { day, month, year } hoặc null nếu ngày âm lịch không tồn tại.
export function lunarToSolar(lunarDay, lunarMonth, lunarYear, lunarLeap = false) {
  if (![lunarDay, lunarMonth, lunarYear].every(Number.isInteger) || lunarDay < 1 || lunarDay > 30 || lunarMonth < 1 || lunarMonth > 12) return null;
  let a11;
  let b11;
  if (lunarMonth < 11) {
    a11 = getLunarMonth11(lunarYear - 1);
    b11 = getLunarMonth11(lunarYear);
  } else {
    a11 = getLunarMonth11(lunarYear);
    b11 = getLunarMonth11(lunarYear + 1);
  }
  let off = lunarMonth - 11;
  if (off < 0) off += 12;
  if (b11 - a11 > 365) {
    const leapOff = getLeapMonthOffset(a11);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) leapMonth += 12;
    if (lunarLeap && lunarMonth !== leapMonth) return null;
    if (lunarLeap || off >= leapOff) off += 1;
  } else if (lunarLeap) {
    return null;
  }
  const k = intDiv(0.5 + (a11 - 2415021.076998695) / 29.530588853, 1);
  const monthStart = getNewMoonDay(k + off);
  const result = jdToDate(monthStart + lunarDay - 1);
  // Từ chối ngày không có thật (ví dụ ngày 30 của tháng thiếu): quay ngược lại phải ra đúng ngày âm đã nhập.
  const back = solarToLunar(result.day, result.month, result.year);
  if (!back || back.day !== lunarDay || back.month !== lunarMonth || back.year !== lunarYear || back.leap !== Boolean(lunarLeap)) return null;
  return result;
}

export function isValidSolarDate(day, month, year) {
  if (![day, month, year].every(Number.isInteger) || year < 1900 || year > 2199 || month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// Tháng nhuận (nếu có) của năm âm lịch: trả về số tháng nhuận (1–12) hoặc 0.
export function leapMonthOfYear(lunarYear) {
  const a11 = getLunarMonth11(lunarYear - 1);
  const b11 = getLunarMonth11(lunarYear);
  if (b11 - a11 <= 365) return 0;
  let leapMonth = getLeapMonthOffset(a11) - 2;
  if (leapMonth < 0) leapMonth += 12;
  return leapMonth;
}
