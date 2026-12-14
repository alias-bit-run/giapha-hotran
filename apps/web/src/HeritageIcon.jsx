import React from "react";

// Original vector artwork: one coordinate grid and stroke weight, no image fonts,
// external image requests, duplicate SVG IDs, or inaccessible icon-only names.
const iconShapes = {
  home: <><path d="m2.5 8.5 9.5-5 9.5 5-1.5 2H4zM5 12v6m4-6v6m6-6v6m4-6v6M4 19h16M2.5 21h19"/><path d="m9.5 8 2.5-1.5L14.5 8"/></>,
  roots: <><path d="M12 21V8m0 8-6-4m6 1 6-4M8 21l4-4 4 4"/><path d="M12 8c-3-1-4-3-3-5 3 0 4 2 3 5Zm-6 4c-3 0-4-2-4-4 3 0 5 1 4 4Zm12-3c-1-3 1-5 4-5 0 3-1 5-4 5ZM8 7C5 7 3 5 4 2c3 1 4 2 4 5Zm8-2c-1-2 0-4 2-4 1 2 0 4-2 4Zm-1 12c0-3 2-4 5-4-1 3-3 4-5 4Z"/></>,
  lineage: <><circle cx="12" cy="4" r="2.5"/><path d="M12 6.5V11M4 16v-5h16v5m-8-5v5"/><circle cx="4" cy="19" r="2.5"/><circle cx="12" cy="19" r="2.5"/><circle cx="20" cy="19" r="2.5"/></>,
  dashboard: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6m10-6v6M3 11h18m-13 4h1m6 0h1m-8 3h1m6 0h1"/></>,
  scroll: <><path d="M6 3h14v15a3 3 0 0 1-3 3H4a2 2 0 0 1 0-4h2V3Zm0 14h11v1a3 3 0 0 0 3 3M9 7h8m-8 4h8"/></>,
  book: <><path d="M12 6C9 3 5 3 2.5 4v15c4-1 7 0 9.5 2 2.5-2 5.5-3 9.5-2V4C19 3 15 3 12 6v15"/></>,
  mail: <><rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="m3.5 6.5 8.5 7 8.5-7"/></>,
  inbox: <><path d="M5 11H3l-1 5v5h20v-5l-1-5h-2M2 16h6l1.5 2h5l1.5-2h6M6 14V3h12v11M9 7h6m-6 4h6"/></>,
  user: <><circle cx="12" cy="7" r="4"/><path d="M3 21v-1a9 7 0 0 1 18 0v1H3Z"/></>,
  members: <><circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2H3ZM17 5a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 4.5V21h-3"/></>,
  shield: <><path d="m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6l9-4Z"/><circle cx="12" cy="12" r="3"/><path d="M12 7v2m0 6v2m-5-5h2m6 0h2M8.5 8.5 10 10m4 4 1.5 1.5m-7 0L10 14m4-4 1.5-1.5"/></>,
  safety: <><path d="m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6l9-4Z"/><path d="m7 12 3.5 3.5L17 9"/></>,
  settings: <><path d="M3 5h10m4 0h4M3 12h4m4 0h10M3 19h12m4 0h2"/><circle cx="15" cy="5" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="19" r="2"/></>,
  search: <><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 6 6"/></>,
  kinship: <><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/><circle cx="10" cy="8" r="2"/><path d="M6.5 13a3.5 3.5 0 0 1 7 0"/></>,
  archive: <><rect x="3" y="3" width="18" height="4" rx="1"/><path d="M4 7v14h16V7M9 11h6m-3 0v6m-2-2 2 2 2-2"/></>,
  gallery: <><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 18 5-5 3 3 4-5 4 7"/></>,
  globe: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18m0-18a15 15 0 0 0 0 18M5.5 6.5c4 2.4 9 2.4 13 0m-13 11c4-2.4 9-2.4 13 0"/></>,
  pin: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.2"/></>,
  stewards: <><circle cx="8" cy="8" r="2.5"/><circle cx="16.5" cy="9" r="2"/><path d="M3 19v-1.2a5 5 0 0 1 10 0V19Zm12-5.5a4 4 0 0 1 5 3.8V19h-4"/></>,
  history: <><path d="M4 8V4m0 4h4"/><path d="M5 8a8 8 0 1 1-1 6"/><path d="M12 8v4l3 2"/></>,
  quill: <><path d="M20 4c-6 0-11 3-13 8l5 5c5-2 8-7 8-13Z"/><path d="m5 19 7-8m-4 3-3-3m7 6-2 2"/></>,
  forum: <><path d="M3 4h18v13H9l-6 4V4Z"/><path d="M7 8h10m-10 5h7"/></>,
  palace: <><path d="m2 8 10-5 10 5H2Zm2 2h16M6 10v7m4-7v7m4-7v7m4-7v7M3 19h18M1 22h22"/></>,
  seal: <><path d="m12 2 3 2 4 1 1 4 2 3-2 3-1 4-4 1-3 2-3-2-4-1-1-4-2-3 2-3 1-4 4-1 3-2Z"/><path d="m8 12 3 3 5-6"/></>,
  key: <><circle cx="8" cy="8" r="4"/><path d="m11 11 9 9m-4-4 3-3m-6 0 3-3"/></>,
  external: <><path d="M13 4h7v7m0-7L10 14M10 4H4v16h16v-6"/></>,
  activity: <><path d="M3 12h4l2.2-5 4.3 10 2.2-5H21M5 4h14M5 20h14"/></>,
  more: <><circle cx="4" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="20" cy="12" r="1.5"/></>,
  close: <path d="m6 6 12 12M6 18 18 6"/>,
  menu: <path d="M3 5h18M3 12h18M3 19h18"/>,
  logout: <><path d="M10 3H4v18h6M9 12h13m-4-4 4 4-4 4"/></>
};

export const heritageIconNames = Object.freeze(Object.keys(iconShapes));
export function Icon({ children, className = "", small = false }) {
  const name = typeof children === "string" && Object.hasOwn(iconShapes, children) ? children : "activity";
  return <span className={`icon heritage-icon ${small ? "heritage-action" : "heritage-tile"} heritage-symbol ${className}`.trim()} data-icon={name} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" focusable="false">{iconShapes[name]}</svg></span>;
}
