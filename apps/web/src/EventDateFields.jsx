import React, { useEffect, useMemo, useRef, useState } from "react";
import { formatDmy, formatLunar, nextOccurrence, parseDmy } from "./eventDates.js";
import { isValidSolarDate, leapMonthOfYear, solarToLunar } from "./lunar.js";
import "./content.css";

const pad = (value) => String(value).padStart(2, "0");

function todayLunarYear() {
  const now = new Date();
  return solarToLunar(now.getDate(), now.getMonth() + 1, now.getFullYear())?.year ?? now.getFullYear();
}

function dmyToIso(value) {
  const parts = parseDmy(value);
  return parts ? `${parts.year}-${pad(parts.month)}-${pad(parts.day)}` : "";
}

function isoToDmy(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

// Các trường ngày của biểu mẫu sự kiện: chọn lịch dương/âm, lặp hằng năm, tháng nhuận, kèm dòng xem trước ngày quy đổi.
// Xuất ra các ô ẩn name="date" (dd/mm/yyyy), "lunar" ("on"/"off"), "lunarLeap" ("on"/"off") và "repeat" để biểu mẫu cha đọc bằng FormData.
export function EventDateFields({ event }) {
  const initialParts = parseDmy(event?.date);
  const [calendar, setCalendar] = useState(event?.lunar ? "lunar" : "solar");
  const [repeat, setRepeat] = useState(event?.repeat === "yearly" ? "yearly" : "none");
  const [solarIso, setSolarIso] = useState(event && !event.lunar ? dmyToIso(event.date) : "");
  const [lunarDay, setLunarDay] = useState(event?.lunar && initialParts ? initialParts.day : "");
  const [lunarMonth, setLunarMonth] = useState(event?.lunar && initialParts ? initialParts.month : "");
  const [lunarYear, setLunarYear] = useState(event?.lunar && initialParts ? initialParts.year : todayLunarYear());
  const [leap, setLeap] = useState(Boolean(event?.lunar && event?.lunarLeap));
  const lunarInput = useRef(null);

  const lunarNumbers = { day: Number(lunarDay), month: Number(lunarMonth), year: Number(lunarYear) };
  const leapAvailable = calendar === "lunar" && Number.isInteger(lunarNumbers.year) && leapMonthOfYear(lunarNumbers.year) === lunarNumbers.month && lunarNumbers.month > 0;
  const effectiveLeap = leapAvailable && leap;

  const dateValue = calendar === "solar" ? isoToDmy(solarIso) : lunarDay && lunarMonth && lunarYear ? formatDmy(lunarNumbers) : "";

  const analysis = useMemo(() => {
    if (!dateValue) return { error: "", text: "" };
    const draft = { date: dateValue, lunar: calendar === "lunar", lunarLeap: effectiveLeap, repeat };
    if (calendar === "lunar") {
      if (lunarNumbers.year < 1900 || lunarNumbers.year > 2199) return { error: "Năm âm lịch phải nằm trong khoảng 1900–2199.", text: "" };
      if (lunarNumbers.day < 1 || lunarNumbers.day > 30 || lunarNumbers.month < 1 || lunarNumbers.month > 12) return { error: "Ngày âm lịch phải từ 1–30 và tháng từ 1–12.", text: "" };
    } else {
      const parts = parseDmy(dateValue);
      if (!parts || !isValidSolarDate(parts.day, parts.month, parts.year)) return { error: "Ngày dương lịch này không hợp lệ.", text: "" };
    }
    const occurrence = nextOccurrence(draft, new Date());
    if (!occurrence) return { error: "Ngày âm lịch này không tồn tại (ví dụ ngày 30 của tháng thiếu). Hãy chọn ngày khác.", text: "" };
    const solar = formatDmy(occurrence.solar);
    const when = repeat === "yearly" && !occurrence.isPast ? "Lần tới" : "Tương ứng";
    const text = calendar === "lunar"
      ? `${when}: ${solar} dương lịch.`
      : `Tương ứng ${formatLunar(occurrence.lunar)} âm lịch${repeat === "yearly" ? " (năm nay)" : ""}.`;
    return { error: "", text: occurrence.note ? `${text} ${occurrence.note}` : text };
  }, [dateValue, calendar, repeat, effectiveLeap, lunarNumbers.day, lunarNumbers.month, lunarNumbers.year]);

  // Cho phép trình duyệt chặn nút Lưu và hiện thông báo khi ngày âm lịch không tồn tại.
  useEffect(() => {
    lunarInput.current?.setCustomValidity(calendar === "lunar" ? analysis.error : "");
  }, [analysis.error, calendar]);

  return <div className="event-date-fields">
    <input type="hidden" name="date" value={dateValue} />
    <input type="hidden" name="lunar" value={calendar === "lunar" ? "on" : "off"} />
    <input type="hidden" name="lunarLeap" value={effectiveLeap ? "on" : "off"} />
    <input type="hidden" name="repeat" value={repeat} />
    <div className="event-calendar-switch" role="group" aria-label="Loại lịch">
      <button type="button" className={calendar === "solar" ? "selected" : ""} aria-pressed={calendar === "solar"} onClick={() => setCalendar("solar")}>Dương lịch</button>
      <button type="button" className={calendar === "lunar" ? "selected" : ""} aria-pressed={calendar === "lunar"} onClick={() => setCalendar("lunar")}>Âm lịch</button>
    </div>
    {calendar === "solar"
      ? <label className="form-label">Ngày tổ chức *<input type="date" required value={solarIso} onChange={(e) => setSolarIso(e.target.value)} /></label>
      : <>
        <div className="lunar-inputs">
          <label className="form-label">Ngày âm *<input ref={lunarInput} type="number" min="1" max="30" required value={lunarDay} onChange={(e) => setLunarDay(e.target.value)} placeholder="15" /></label>
          <label className="form-label">Tháng âm *<input type="number" min="1" max="12" required value={lunarMonth} onChange={(e) => setLunarMonth(e.target.value)} placeholder="8" /></label>
          <label className="form-label">Năm âm *<input type="number" min="1900" max="2199" required value={lunarYear} onChange={(e) => setLunarYear(e.target.value)} /></label>
        </div>
        <label className="checkbox-label"><input type="checkbox" checked={effectiveLeap} disabled={!leapAvailable} onChange={(e) => setLeap(e.target.checked)} /> Tháng nhuận{leapAvailable ? "" : " (năm này không có tháng nhuận " + (lunarMonth || "này") + ")"}</label>
      </>}
    <label className="form-label">Lặp lại<select value={repeat} onChange={(e) => setRepeat(e.target.value)}><option value="none">Không lặp (một lần)</option><option value="yearly">Hằng năm (giỗ, kỵ nhật, lễ…)</option></select></label>
    {(analysis.text || analysis.error) && <p className={`event-date-preview${analysis.error ? " is-error" : ""}`} role="status">{analysis.error || analysis.text}</p>}
  </div>;
}
