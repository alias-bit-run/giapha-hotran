import { ListSearch } from "./ListSearch.jsx";
import React, { useMemo, useState } from "react";
import { countdownLabel, formatDmy, formatLunar, withOccurrences } from "./eventDates.js";
import "./content.css";

const MONTH_LABEL = (month) => `THÁNG ${month}`;

function EventBadges({ event, occurrence }) {
  return <div className="event-badges">
    <span className="event-badge">{event.lunar ? "Nhập theo âm lịch" : "Nhập theo dương lịch"}</span>
    {event.repeat === "yearly" && <span className="event-badge">Lặp hằng năm</span>}
    {occurrence && !occurrence.isPast && occurrence.daysUntil <= 7 && <span className="event-badge is-soon">{countdownLabel(occurrence)}</span>}
  </div>;
}

export function EventsPage({ onCreate, events, onDetails }) {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const items = useMemo(() => withOccurrences(events, new Date()), [events]);
  const filtered = items.filter(({ event, occurrence }) => {
    const text = `${event.title} ${event.location || ""}`.toLowerCase();
    const upcoming = Boolean(occurrence) && !occurrence.isPast;
    return text.includes(query.trim().toLowerCase()) && (filter === "all" || (filter === "upcoming" ? upcoming : !upcoming));
  });

  return <section className="card events-card">
    <ListSearch label="Tìm sự kiện" value={query} update={setQuery} action="Tạo" actionLabel="Tạo sự kiện" create={onCreate}/>
    <div className="event-filters">{[["all", "Tất cả sự kiện"], ["upcoming", "Sắp tới"], ["past", "Đã qua"]].map(([key, label]) => <button key={key} aria-pressed={filter===key} className={`filter-pill ${filter === key ? "selected" : ""}`} onClick={() => setFilter(key)}>{key==="all"?<>Tất cả<span className="event-long"> sự kiện</span></>:label}{key === "all" && <span>{events.length}</span>}</button>)}<label className="search-field"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm sự kiện…" /></label></div>
    <div className="media-note">Lịch nhắc chưa gửi qua email, Zalo hoặc SMS.</div>
    {filtered.length ? <div className="event-list">{filtered.map(({ event, occurrence }) => <article className="event-card" key={event.id}>
      <div className="event-date-block">{occurrence ? <><strong>{occurrence.solar.day}</strong><span>{MONTH_LABEL(occurrence.solar.month)}</span><small>{occurrence.solar.year}</small></> : <><strong>—</strong><span>—</span><small>CHƯA RÕ</small></>}</div>
      <div className="event-details">
        <div className="event-label">{occurrence ? (occurrence.isPast ? "ĐÃ DIỄN RA" : countdownLabel(occurrence).toUpperCase()) : "NGÀY KHÔNG HỢP LỆ"}</div>
        <h2>{event.title}</h2>
        <EventBadges event={event} occurrence={occurrence} />
        <p>{event.description || "Sự kiện của dòng họ, thân mời con cháu thu xếp thời gian tham dự."}</p>
        <div className="event-meta">
          {occurrence && <span>☾ {formatLunar(occurrence.lunar)} âm lịch</span>}
          <span>⌖ {event.location || "Chưa cập nhật địa điểm"}</span>
          <span>◷ {event.reminder === false ? "Không đặt nhắc lịch" : "Cài đặt nhắc 7 ngày"}</span>
        </div>
        {occurrence?.note && <p className="event-note">{occurrence.note}</p>}
      </div>
      <button className="button subtle" onClick={() => onDetails(event)}>Chi tiết</button>
    </article>)}</div> : <div className="empty-state"><span>◷</span><h3>Không tìm thấy sự kiện</h3><p>Thử đổi bộ lọc hoặc từ khóa tìm kiếm.</p></div>}
  </section>;
}

// Khối "Sắp diễn ra" ở trang tổng quan và trang chủ công khai.
export function UpcomingEventsList({ events, limit = 3, variant = "member", emptyText = "Chưa có sự kiện sắp tới." }) {
  const upcoming = useMemo(() => withOccurrences(events, new Date()).filter((item) => item.occurrence && !item.occurrence.isPast).slice(0, limit), [events, limit]);
  if (!upcoming.length) return <p>{emptyText}</p>;
  return upcoming.map(({ event, occurrence }) => variant === "public"
    ? <div className="public-list-row" key={event.id}><strong>{event.title}</strong><span>{formatDmy(occurrence.solar)} · {formatLunar(occurrence.lunar)} âm lịch · {countdownLabel(occurrence)}</span></div>
    : <div className="mini-event" key={event.id}><span className="date-tile"><b>{occurrence.solar.day}</b><small>{MONTH_LABEL(occurrence.solar.month)}</small></span><span><strong>{event.title}</strong><small>{formatDmy(occurrence.solar)} · {formatLunar(occurrence.lunar)} âm lịch · {countdownLabel(occurrence)}</small></span></div>);
}

// Danh sách đầy đủ trên trang công khai: sắp tới trước, rồi đã qua.
export function PublicEventRows({ events }) {
  const items = useMemo(() => withOccurrences(events, new Date()), [events]);
  if (!items.length) return <p>Chưa có sự kiện công khai.</p>;
  return items.map(({ event, occurrence }) => <article className="public-list-row" key={event.id}>
    <strong>{event.title}</strong>
    <span>{occurrence ? `${formatDmy(occurrence.solar)} dương lịch · ${formatLunar(occurrence.lunar)} âm lịch${occurrence.isPast ? " · đã diễn ra" : ` · ${countdownLabel(occurrence)}`}` : event.date}{event.repeat === "yearly" ? " · hằng năm" : ""}{event.location ? ` · ${event.location}` : ""}</span>
    <p>{event.description}</p>
  </article>);
}

// Hai dòng thông tin ngày cho hộp thoại chi tiết sự kiện.
export function EventWhenFacts({ event }) {
  const occurrence = useMemo(() => withOccurrences([event], new Date())[0]?.occurrence, [event]);
  if (!occurrence) return <div><dt>Ngày tổ chức</dt><dd>{event.date}</dd></div>;
  return <>
    <div><dt>{event.repeat === "yearly" && !occurrence.isPast ? "Lần diễn ra kế tiếp" : "Ngày tổ chức"}</dt><dd>{formatDmy(occurrence.solar)} dương lịch<br />{formatLunar(occurrence.lunar, { withYear: true })} âm lịch{occurrence.note ? <><br /><small>{occurrence.note}</small></> : null}</dd></div>
    <div><dt>Lặp lại</dt><dd>{event.repeat === "yearly" ? `Hằng năm theo ${event.lunar ? "âm lịch" : "dương lịch"}` : "Không lặp (một lần)"}</dd></div>
  </>;
}
