import React from "react";

// Original vector artwork: one coordinate grid and stroke weight, no image fonts,
// external image requests, duplicate SVG IDs, or inaccessible icon-only names.
const iconShapes = {
  home: <><path d="M2 11 12 2l10 9M5 9v12h5v-7h4v7h5V9"/></>,
  roots: <><path d="M12 20V9m-4 3 4 3 5-5M6 16a5 5 0 0 1-1-9 7 7 0 0 1 14 0 5 5 0 0 1-1 9M7 22l5-3 5 3"/></>,
  lineage: <><path d="M12 8v4M4 16v-4h16v4M12 12v4"/><rect x="9" y="2" width="6" height="6" rx="1"/><rect x="1.5" y="16" width="5" height="5" rx="1"/><rect x="9.5" y="16" width="5" height="5" rx="1"/><rect x="17.5" y="16" width="5" height="5" rx="1"/></>,
  dashboard: <><rect x="2" y="2" width="8" height="8" rx="2"/><rect x="2" y="14" width="8" height="8" rx="2"/><rect x="14" y="2" width="8" height="8" rx="2"/><rect x="14" y="14" width="8" height="8" rx="2"/></>,
  calendar: <><path d="M7 2v5m10-5v5M3 10h18M7 14h1m4 0h1m4 0h.1M7 18h1m4 0h1"/><rect x="3" y="4" width="18" height="17" rx="2"/></>,
  scroll: <><path d="M6 5H2v14q0 2 2 2h15q2 0 2-2V3H6v16q0 2-2 2M10 8h7m-7 5h7m-7 4h4"/></>,
  book: <><path d="M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15M5 9l4 1m6 0 4-1"/></>,
  mail: <><path d="M2 9 12 2l10 7v12H2ZM2 9l10 6 10-6"/></>,
  inbox: <><path d="M2 13l4-9h12l4 9v7H2ZM2 13h6l2 3h4l2-3h6M12 7v5m-2-2 2 2 2-2"/></>,
  user: <><circle cx="12" cy="7" r="4"/><path d="M3 21v-1a9 7 0 0 1 18 0v1H3Z"/></>,
  members: <><path d="M2 21a7 7 0 0 1 14 0M16 3a4 4 0 0 1 0 8m2 4q4 1 4 6"/><circle cx="9" cy="7" r="4"/></>,
  shield: <><path d="M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6"/></>,
  safety: <><path d="M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3M12 15v2"/></>,
  settings: <><path d="M2 12h20M12 2q-8 10 0 20 8-10 0-20"/><circle cx="12" cy="12" r="10"/></>,
  search: <><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 6 6"/></>,
  kinship: <><path d="M2 21a8 8 0 0 1 10-8m7 6 3 3"/><circle cx="9" cy="6" r="4"/><circle cx="16" cy="16" r="4"/></>,
  archive: <><path d="M4 9V3h16v6M8 14l4 4 4-4M12 7v11M3 16v5h18v-5"/></>,
  gallery: <><path d="M2 16V3h16M6 7h16v14H6ZM7 20l6-6 3 3 3-3 3 3"/><circle cx="10" cy="11" r="0.8"/></>,
  globe: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18m0-18a15 15 0 0 0 0 18M5.5 6.5c4 2.4 9 2.4 13 0m-13 11c4-2.4 9-2.4 13 0"/></>,
  pin: <><path d="M2 7l6-3 4 2M2 7v14l6-3 8 3 6-3v-5M8 4v14m8-2v5M18 13s-4-4-4-7a4 4 0 0 1 8 0c0 3-4 7-4 7Z"/><circle cx="18" cy="6" r="0.6"/></>,
  stewards: <><circle cx="8" cy="8" r="2.5"/><circle cx="16.5" cy="9" r="2"/><path d="M3 19v-1.2a5 5 0 0 1 10 0V19Zm12-5.5a4 4 0 0 1 5 3.8V19h-4"/></>,
  history: <><path d="M3 4v6h6M3 10a9 9 0 1 1 2 8M12 7v6l4 2"/></>,
  quill: <><path d="M4 17 17 4q3-3 5 2L9 19l-6 2ZM14 7l5 5M14 21h7"/></>,
  forum: <><path d="M2 3h16v12H8l-5 4V3M7 8h6m9 0v14l-5-3h-6"/></>,
  palace: <><path d="m2 8 10-5 10 5H2Zm2 2h16M6 10v7m4-7v7m4-7v7m4-7v7M3 19h18M1 22h22"/></>,
  seal: <><path d="M3 12l5 5L20 5M3 21h18"/></>,
  key: <><circle cx="8" cy="8" r="4"/><path d="m11 11 9 9m-4-4 3-3m-6 0 3-3"/></>,
  external: <><path d="M13 4h7v7m0-7L10 14M10 4H4v16h16v-6"/></>,
  activity: <><path d="M2 13h5l3-10 4 18 3-10 2 2h3"/></>,
  more: <><circle cx="4" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="20" cy="12" r="1"/></>,
  close: <path d="m6 6 12 12M6 18 18 6"/>,
  menu: <path d="M3 5h18M3 12h18M3 19h18"/>,
  logout: <><path d="M10 3H4v18h6M9 12h13m-4-4 4 4-4 4"/></>
};

export const heritageIconNames = Object.freeze(Object.keys(iconShapes));
export function Icon({ children, className = "", small = false }) {
  const name = typeof children === "string" && Object.hasOwn(iconShapes, children) ? children : "activity";
  return <span className={`icon heritage-icon ${small ? "heritage-action" : "heritage-tile"} heritage-symbol ${className}`.trim()} data-icon={name} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" focusable="false">{iconShapes[name]}</svg></span>;
}
