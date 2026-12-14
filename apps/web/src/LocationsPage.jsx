import React, { useEffect, useMemo, useRef, useState } from "react";
import { PROVINCES, matchProvince, normalizeText, provinceFromProperties, provinceMatchesQuery } from "./vietnamProvinces.js";
import "./locations.css";

const MAP_URL = "/data/vietnam-provinces.geojson";
const MAP_SIZE = 1000;

function forEachPosition(geometry, visit) {
  if (!geometry) return;
  const walk = (node) => {
    if (typeof node[0] === "number") visit(node);
    else node.forEach(walk);
  };
  if (geometry.type === "GeometryCollection") geometry.geometries?.forEach((item) => forEachPosition(item, visit));
  else if (geometry.coordinates) walk(geometry.coordinates);
}

function geometryToPath(geometry, project) {
  if (!geometry) return "";
  if (geometry.type === "GeometryCollection") return (geometry.geometries || []).map((item) => geometryToPath(item, project)).join("");
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
  return polygons
    .map((polygon) => polygon
      .map((ring) => ring.map((position, index) => {
        const [x, y] = project(position);
        return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
      }).join("") + "Z")
      .join(""))
    .join("");
}

// Chuyển GeoJSON (kinh độ/vĩ độ) thành các đường SVG, gắn mỗi feature với một tỉnh trong PROVINCES.
function buildMap(geojson) {
  const features = Array.isArray(geojson?.features) ? geojson.features : [];
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  features.forEach((feature) => forEachPosition(feature.geometry, ([lon, lat]) => {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }));
  if (!Number.isFinite(minLon)) return { shapes: [], width: MAP_SIZE, height: MAP_SIZE, matched: 0, total: 0 };
  const widthFactor = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
  const spanX = (maxLon - minLon) * widthFactor;
  const spanY = maxLat - minLat;
  const scale = MAP_SIZE / Math.max(spanX, spanY);
  const project = ([lon, lat]) => [(lon - minLon) * widthFactor * scale, (maxLat - lat) * scale];
  const byKey = new Map();
  features.forEach((feature) => {
    const province = provinceFromProperties(feature.properties);
    if (!province) return;
    const d = geometryToPath(feature.geometry, project);
    byKey.set(province.key, `${byKey.get(province.key) || ""}${d}`);
  });
  return {
    shapes: [...byKey.entries()].map(([key, d]) => ({ key, d })),
    width: Math.ceil(spanX * scale),
    height: Math.ceil(spanY * scale),
    matched: byKey.size,
    total: features.length
  };
}

function personMeta(person) {
  const parts = [`Đời ${person.generation ?? "?"}`, person.branch || "Chưa phân chi"];
  if (person.relation) parts.push(person.relation);
  return parts.join(" · ");
}

function personYears(person) {
  if (person.death) return `${person.birth || "?"} – ${person.death}`;
  return person.birth ? `Sinh ${person.birth}` : "";
}

function UnassignedPanel({ people, onAssign, onBulkAssign }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [branch, setBranch] = useState("");
  const [limit, setLimit] = useState(30);
  const [bulkProvince, setBulkProvince] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const branches = useMemo(() => [...new Set(people.map((person) => person.branch || "Chưa phân chi"))].sort((a, b) => a.localeCompare(b, "vi")), [people]);
  const filtered = useMemo(() => people.filter((person) => (!branch || (person.branch || "Chưa phân chi") === branch) && normalizeText(`${person.name} ${person.address || ""}`).includes(normalizeText(query))), [people, branch, query]);

  async function assign(person, key) {
    if (!key) return;
    setError("");
    setMessage("");
    try {
      await onAssign(person, key);
    } catch (cause) {
      setError(cause.message);
    }
  }

  async function bulkAssign() {
    const target = PROVINCES.find((province) => province.key === bulkProvince);
    const ids = filtered.slice(0, 500).map((person) => person.id);
    if (!target || ids.length === 0) return;
    if (!window.confirm(`Gán "${target.name}" cho ${ids.length} hồ sơ đang lọc${filtered.length > 500 ? " (chỉ 500 hồ sơ đầu)" : ""}? Bạn vẫn sửa lại được từng hồ sơ sau đó.`)) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const updated = await onBulkAssign(ids, bulkProvince);
      setMessage(`Đã gán ${target.name} cho ${updated} hồ sơ.`);
      setBulkProvince("");
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="lv-unassigned">
    <button type="button" className="lv-unassigned-head" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span><strong>Hồ sơ chưa xác định tỉnh/thành</strong><small>{people.length} hồ sơ cần bổ sung để xuất hiện trên bản đồ</small></span>
      <span aria-hidden="true">{open ? "▴" : "▾"}</span>
    </button>
    {open && <div className="lv-unassigned-body">
      {people.length === 0 ? <p className="lv-empty">Tất cả hồ sơ đã có tỉnh/thành.</p> : <>
        <div className="lv-unassigned-filters">
          <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(30); }} placeholder="Lọc theo tên hoặc địa chỉ…" aria-label="Lọc hồ sơ" />
          <select value={branch} onChange={(event) => { setBranch(event.target.value); setLimit(30); }} aria-label="Lọc theo chi"><option value="">Tất cả các chi</option>{branches.map((name) => <option key={name} value={name}>{name}</option>)}</select>
        </div>
        <div className="lv-bulk">
          <select value={bulkProvince} onChange={(event) => setBulkProvince(event.target.value)} aria-label="Tỉnh/thành để gán hàng loạt"><option value="">Gán hàng loạt cho {filtered.length} hồ sơ đang lọc…</option>{PROVINCES.map((province) => <option key={province.key} value={province.key}>{province.name}</option>)}</select>
          <button type="button" className="button subtle" disabled={!bulkProvince || busy || filtered.length === 0} onClick={bulkAssign}>{busy ? "Đang gán…" : "Gán"}</button>
        </div>
        {error && <p className="inline-error" role="alert">{error}</p>}
        {message && <p className="lv-message" role="status">{message}</p>}
        <ul className="lv-unassigned-list">
          {filtered.slice(0, limit).map((person) => <li key={person.id}>
            <span><strong>{person.name}</strong><small>{person.branch || "Chưa phân chi"}{person.address ? ` · ${person.address}` : " · chưa có địa chỉ"}</small></span>
            <select value="" onChange={(event) => assign(person, event.target.value)} aria-label={`Chọn tỉnh/thành cho ${person.name}`}><option value="">Chọn tỉnh/thành…</option>{PROVINCES.map((province) => <option key={province.key} value={province.key}>{province.name}</option>)}</select>
          </li>)}
        </ul>
        {filtered.length > limit && <button type="button" className="button subtle" onClick={() => setLimit(limit + 30)}>Hiện thêm ({filtered.length - limit} hồ sơ nữa)</button>}
        {filtered.length === 0 && <p className="lv-empty">Không có hồ sơ khớp bộ lọc.</p>}
      </>}
    </div>}
  </section>;
}

export function LocationsPage({ people, onSelect, Avatar, canManage = false, onAssignProvince, onBulkAssignProvince }) {
  const [geo, setGeo] = useState({ status: "loading", data: null });
  const [query, setQuery] = useState("");
  const [hoverKey, setHoverKey] = useState("");
  const [selectedKey, setSelectedKey] = useState("");
  const [openKeys, setOpenKeys] = useState(() => new Set());
  const [tooltip, setTooltip] = useState(null);
  const mapRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetch(MAP_URL)
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json();
      })
      .then((data) => { if (!cancelled) setGeo({ status: "ready", data }); })
      .catch(() => { if (!cancelled) setGeo({ status: "missing", data: null }); });
    return () => { cancelled = true; };
  }, []);

  const map = useMemo(() => (geo.data ? buildMap(geo.data) : null), [geo.data]);

  const groups = useMemo(() => {
    const byKey = new Map(PROVINCES.map((province) => [province.key, { ...province, members: [] }]));
    let mapped = 0;
    const unassigned = [];
    people.forEach((person) => {
      // Ưu tiên tỉnh quản trị viên đã chọn; chưa có thì suy ra từ địa chỉ tự do.
      const key = byKey.has(person.province) ? person.province : matchProvince(person.address)?.key;
      if (key) {
        byKey.get(key).members.push(person);
        mapped += 1;
      } else {
        unassigned.push(person);
      }
    });
    return { list: [...byKey.values()], mapped, unassigned };
  }, [people]);

  const groupByKey = useMemo(() => new Map(groups.list.map((group) => [group.key, group])), [groups]);

  const visibleGroups = useMemo(() => {
    const searching = query.trim() !== "";
    return groups.list
      .filter((group) => (searching ? provinceMatchesQuery(group, query) : group.members.length > 0) || group.key === selectedKey)
      .sort((a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name, "vi"));
  }, [groups, query, selectedKey]);

  useEffect(() => {
    if (!selectedKey) return;
    document.getElementById(`loc-${selectedKey}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedKey]);

  function toggleOpen(key) {
    setOpenKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function selectProvince(key) {
    setSelectedKey((current) => (current === key ? "" : key));
    setOpenKeys((current) => new Set(current).add(key));
  }

  function moveTooltip(event, key) {
    const box = mapRef.current?.getBoundingClientRect();
    if (!box) return;
    setHoverKey(key);
    setTooltip({ key, x: event.clientX - box.left, y: event.clientY - box.top });
  }

  function clearHover() {
    setHoverKey("");
    setTooltip(null);
  }

  const tooltipGroup = tooltip ? groupByKey.get(tooltip.key) : null;

  return <section className="card locations-card">
    <div className="card-heading"><div><span className="eyebrow">QUÊ HƯƠNG & CHI NHÁNH</span><h2>Nơi định cư của thành viên</h2><p>Chỉ hiển thị theo tỉnh/thành phố đã khai báo, không công khai địa chỉ chi tiết.</p></div></div>
    <div className="lv-layout">
      <div className="lv-map-column">
        <div className="lv-map" ref={mapRef} onPointerLeave={clearHover}>
          {map && map.shapes.length > 0 ? <>
            <svg viewBox={`0 0 ${map.width} ${map.height}`} role="img" aria-label="Bản đồ Việt Nam theo 34 tỉnh, thành phố. Danh sách bên cạnh có cùng thông tin.">
              {map.shapes.map((shape) => {
                const count = groupByKey.get(shape.key)?.members.length || 0;
                const classes = ["lv-province", count > 0 ? (count >= 3 ? "has-many" : "has-members") : "", hoverKey === shape.key ? "is-hover" : "", selectedKey === shape.key ? "is-selected" : ""].filter(Boolean).join(" ");
                return <path key={shape.key} d={shape.d} className={classes} onPointerEnter={(event) => moveTooltip(event, shape.key)} onPointerMove={(event) => moveTooltip(event, shape.key)} onClick={() => selectProvince(shape.key)} />;
              })}
            </svg>
            {tooltipGroup && <div className="lv-tooltip" style={{ left: tooltip.x, top: tooltip.y }} role="status">
              <strong>{tooltipGroup.name}</strong>
              <span>{tooltipGroup.members.length ? `${tooltipGroup.members.length} người` : "Chưa có thành viên"}</span>
            </div>}
          </> : <div className="lv-map-empty">
            {geo.status === "loading" ? <p>Đang tải bản đồ…</p> : <>
              <strong>Chưa có dữ liệu ranh giới tỉnh</strong>
              <p>Chạy <code>npm run build:map -w apps/web -- &lt;thư-mục-dữ-liệu&gt;</code> để tạo tệp <code>public/data/vietnam-provinces.geojson</code>. Danh sách bên cạnh vẫn dùng được.</p>
            </>}
          </div>}
        </div>
        {map && map.shapes.length > 0 && <p className="lv-map-note">
          {map.matched < PROVINCES.length ? `Nhận diện ${map.matched}/${PROVINCES.length} tỉnh từ tệp bản đồ; kiểm tra tên tỉnh trong dữ liệu. ` : ""}
          Di chuột vào một tỉnh để xem số thành viên; bấm để mở danh sách.
        </p>}
      </div>

      <div className="lv-panel">
        <label className="lv-search">
          <span aria-hidden="true">⌕</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm theo tỉnh, thành phố (kể cả tên cũ như Bình Dương)…" aria-label="Tìm theo địa điểm" />
          {query && <button type="button" onClick={() => setQuery("")} aria-label="Xóa tìm kiếm">×</button>}
        </label>

        <div className="lv-list">
          {visibleGroups.map((group) => {
            const open = openKeys.has(group.key);
            const branches = [...new Set(group.members.map((person) => person.branch || "Chưa phân chi"))];
            return <section id={`loc-${group.key}`} key={group.key} className={`lv-group${open ? " is-open" : ""}${hoverKey === group.key || selectedKey === group.key ? " is-active" : ""}`} onMouseEnter={() => setHoverKey(group.key)} onMouseLeave={() => setHoverKey("")}>
              <button type="button" className="lv-group-head" aria-expanded={open} aria-controls={`loc-body-${group.key}`} onClick={() => { toggleOpen(group.key); setSelectedKey(group.key); }}>
                <span className="lv-group-title">
                  <strong>{group.name}</strong>
                  <small>{group.members.length ? branches.slice(0, 2).join(", ") + (branches.length > 2 ? ` +${branches.length - 2}` : "") : "Chưa có thành viên khai báo"}</small>
                </span>
                <span className="lv-count">{group.members.length} người</span>
                <span className="lv-chevron" aria-hidden="true">{open ? "▴" : "▾"}</span>
              </button>
              {open && <div className="lv-group-body" id={`loc-body-${group.key}`}>
                {group.former.length > 0 && <p className="lv-merged">Gồm các địa danh cũ: {group.former.join(", ")}.</p>}
                {group.members.length ? group.members.map((person) => <button type="button" className="lv-person" key={person.id} onClick={() => onSelect(person)}>
                  {Avatar && <Avatar person={person} />}
                  <span><strong>{person.name}</strong><small>{personMeta(person)}</small>{personYears(person) && <small>{personYears(person)}</small>}</span>
                  <b aria-hidden="true">↗</b>
                </button>) : <p className="lv-empty">Chưa có thành viên khai báo ở đây.</p>}
              </div>}
            </section>;
          })}
          {visibleGroups.length === 0 && <p className="lv-no-result">Không tìm thấy địa điểm phù hợp{query ? ` với “${query}”` : ""}.</p>}
        </div>

        <div className="lv-coverage">Đã xác định tỉnh/thành phố cho {groups.mapped} / {people.length} hồ sơ.{groups.unassigned.length > 0 ? " Hồ sơ còn lại chưa có tỉnh/thành nên chưa hiện trên bản đồ." : ""}</div>
        {canManage && groups.unassigned.length > 0 && onAssignProvince && <UnassignedPanel people={groups.unassigned} onAssign={onAssignProvince} onBulkAssign={onBulkAssignProvince} />}
      </div>
    </div>
    <p className="map-disclaimer">Ranh giới theo 34 tỉnh, thành phố từ ngày 01/07/2025, đã giản lược để tải nhanh. Vị trí thành viên được suy ra từ địa chỉ đã khai báo, không dùng dịch vụ định vị bên ngoài.</p>
  </section>;
}
