import assert from "node:assert/strict";
import { test } from "node:test";
import { isValidSolarDate, leapMonthOfYear, lunarToSolar, solarToLunar } from "./lunar.js";
import { countdownLabel, nextOccurrence, withOccurrences } from "./eventDates.js";

const dmy = (s) => s && `${String(s.day).padStart(2, "0")}/${String(s.month).padStart(2, "0")}/${s.year}`;
const lunarLabel = (l) => l && `${l.day}/${l.month}${l.leap ? "n" : ""}/${l.year}`;

test("đối chiếu các mốc âm lịch đã biết (Tết, Trung thu, Giỗ Tổ, tháng nhuận)", () => {
  const known = [
    // Mùng 1 Tết
    [1, 1, 2023, false, "22/01/2023"], [1, 1, 2024, false, "10/02/2024"], [1, 1, 2025, false, "29/01/2025"], [1, 1, 2026, false, "17/02/2026"], [1, 1, 2027, false, "06/02/2027"],
    // Rằm tháng 8 (Trung thu)
    [15, 8, 2024, false, "17/09/2024"], [15, 8, 2025, false, "06/10/2025"], [15, 8, 2026, false, "25/09/2026"],
    // Giỗ Tổ Hùng Vương 10/3
    [10, 3, 2024, false, "18/04/2024"], [10, 3, 2025, false, "07/04/2025"], [10, 3, 2026, false, "26/04/2026"],
    // Tháng nhuận: 2025 nhuận tháng 6 (1/6 nhuận = 25/07/2025), 2023 nhuận tháng 2, 2020 nhuận tháng 4
    [1, 6, 2025, true, "25/07/2025"], [1, 2, 2023, true, "22/03/2023"], [1, 4, 2020, true, "23/05/2020"]
  ];
  for (const [d, m, y, leap, expected] of known) assert.equal(dmy(lunarToSolar(d, m, y, leap)), expected, `âm ${d}/${m}${leap ? " nhuận" : ""}/${y}`);
  assert.equal(lunarLabel(solarToLunar(17, 2, 2026)), "1/1/2026");
  assert.equal(lunarLabel(solarToLunar(31, 12, 2026)), "23/11/2026");
  assert.equal(lunarLabel(solarToLunar(25, 7, 2025)), "1/6n/2025");
  assert.equal(leapMonthOfYear(2025), 6);
  assert.equal(leapMonthOfYear(2023), 2);
  assert.equal(leapMonthOfYear(2026), 0);
});

test("đổi hai chiều dương ↔ âm đúng cho mọi ngày 1900–2199", () => {
  for (let year = 1900; year <= 2199; year += 1) {
    for (let month = 1; month <= 12; month += 1) {
      const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
      for (let day = 1; day <= days; day += 1) {
        const lunar = solarToLunar(day, month, year);
        assert.ok(lunar && lunar.day >= 1 && lunar.day <= 30, `ngày âm hợp lệ cho ${day}/${month}/${year}`);
        assert.equal(dmy(lunarToSolar(lunar.day, lunar.month, lunar.year, lunar.leap)), dmy({ day, month, year }), `vòng đổi ${day}/${month}/${year}`);
      }
    }
  }
});

test("từ chối ngày không tồn tại", () => {
  assert.equal(lunarToSolar(31, 1, 2026), null);
  assert.equal(lunarToSolar(1, 13, 2026), null);
  assert.equal(lunarToSolar(1, 6, 2026, true), null, "2026 không có tháng nhuận 6");
  assert.equal(solarToLunar(31, 4, 2026), null);
  assert.equal(isValidSolarDate(29, 2, 2027), false);
  assert.equal(isValidSolarDate(29, 2, 2028), true);
});

test("giỗ âm lịch lặp hằng năm: lần kế tiếp và ngày hôm nay", () => {
  const giỗ = { date: "15/08/2026", lunar: true, repeat: "yearly" };
  const before = nextOccurrence(giỗ, new Date(2026, 8, 24));
  assert.equal(dmy(before.solar), "25/09/2026");
  assert.equal(before.daysUntil, 1);
  assert.equal(countdownLabel(before), "Ngày mai");
  const same = nextOccurrence(giỗ, new Date(2026, 8, 25));
  assert.equal(dmy(same.solar), "25/09/2026");
  assert.equal(countdownLabel(same), "Hôm nay");
  const after = nextOccurrence(giỗ, new Date(2026, 11, 8));
  assert.equal(after.solar.year, 2027, "sau Trung thu thì sang năm sau");
  assert.equal(lunarLabel(after.lunar), "15/8/2027");
  assert.equal(nextOccurrence(giỗ, new Date(2027, 8, 30)).solar.year, 2028);
});

test("giỗ ngày 30 gặp tháng thiếu thì lùi về 29; tháng nhuận không tồn tại thì tính tháng thường", () => {
  let found = null;
  for (let year = 2024; year <= 2040 && !found; year += 1) if (!lunarToSolar(30, 12, year) && lunarToSolar(29, 12, year)) found = year;
  assert.ok(found, "tìm được một năm tháng Chạp thiếu");
  const giỗ = { date: `30/12/${found}`, lunar: true, repeat: "yearly" };
  // Từ 1/3 (sau Tết) thì lần kế tiếp là 30/12 của chính năm âm đó, vốn không có ngày 30.
  const occurrence = nextOccurrence(giỗ, new Date(found, 2, 1));
  assert.equal(occurrence.lunar.year, found);
  assert.equal(occurrence.lunar.day, 29);
  assert.ok(occurrence.note && occurrence.note.includes("29"));

  const nhuận = { date: "10/06/2025", lunar: true, lunarLeap: true, repeat: "yearly" };
  const next = nextOccurrence(nhuận, new Date(2026, 0, 1));
  assert.ok(next.note && next.note.includes("không có tháng nhuận"));
  assert.equal(next.lunar.leap, false);
  const inLeapYear = nextOccurrence(nhuận, new Date(2025, 0, 1));
  assert.equal(inLeapYear.lunar.leap, true);
  assert.equal(inLeapYear.note, null);
});

test("sự kiện dương lịch: một lần, lặp hằng năm, 29/2 và sự kiện đã qua", () => {
  const once = { date: "31/12/2026", lunar: false, repeat: "none" };
  assert.equal(dmy(nextOccurrence(once, new Date(2026, 11, 8)).solar), "31/12/2026");
  const past = nextOccurrence(once, new Date(2027, 0, 5));
  assert.equal(past.isPast, true);
  assert.equal(countdownLabel(past), "Đã diễn ra");
  const yearly = { date: "02/09/2020", lunar: false, repeat: "yearly" };
  assert.equal(dmy(nextOccurrence(yearly, new Date(2026, 11, 8)).solar), "02/09/2027");
  const leapDay = { date: "29/02/2024", lunar: false, repeat: "yearly" };
  const occurrence = nextOccurrence(leapDay, new Date(2026, 11, 8));
  assert.equal(dmy(occurrence.solar), "28/02/2027");
  assert.ok(occurrence.note);
  assert.equal(nextOccurrence({ date: "không phải ngày", lunar: false }, new Date()), null);
  assert.equal(nextOccurrence({ date: "31/04/2026", lunar: false }, new Date()), null);
});

test("sắp xếp: sắp tới gần nhất trước, rồi đã qua", () => {
  const today = new Date(2026, 11, 8);
  const events = [
    { id: "a", date: "01/01/2026", lunar: false, repeat: "none" },
    { id: "b", date: "31/12/2026", lunar: false, repeat: "none" },
    { id: "c", date: "15/08/2026", lunar: true, repeat: "yearly" },
    { id: "d", date: "01/01/2025", lunar: true, repeat: "yearly" }
  ];
  assert.deepEqual(withOccurrences(events, today).map((item) => item.event.id), ["b", "d", "c", "a"]);
});
