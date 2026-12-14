import React from "react";
const iconShapes = {
  kinship: <><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/><circle cx="10" cy="8" r="2"/><path d="M6.5 13a3.5 3.5 0 0 1 7 0"/></>,
  roots: <><path d="M12 21V9m0 7-5 5m5-5 5 5M12 13l-5-4m5 4 5-4"/><path d="M5 10a4 4 0 0 1 1-7 4 4 0 0 1 6 0 4 4 0 0 1 6 0 4 4 0 0 1 1 7"/></>,
  dashboard: <><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 16v-4m5 4V7m5 9v-7"/></>,
  book: <><path d="M12 6C9 3 5 3 3 4v15c4-1 7 0 9 2 2-2 5-3 9-2V4c-2-1-6-1-9 2v15"/></>,
  home: <><path d="m2.5 9.5 9.5-5.8 9.5 5.8-2.5 1.4-7-4.1-7 4.1z" /><path d="M4 11h16M6 12v6m4-6v6m4-6v6m4-6v6M3.5 19.5h17M2 22h20" /></>,
  lineage: <><circle cx="12" cy="4.5" r="2" /><circle cx="6" cy="13" r="2" /><circle cx="18" cy="13" r="2" /><path d="M12 6.5v3m-6 1.5V10h12v1m-12 4v3h12v-3" /><circle cx="6" cy="20" r="1.5" /><circle cx="12" cy="20" r="1.5" /><circle cx="18" cy="20" r="1.5" /></>,
  members: <><circle cx="9" cy="8" r="3" /><path d="M3.5 20v-1.5a5.5 5.5 0 0 1 11 0V20z" /><path d="M16 5.5a3 3 0 0 1 0 5.8M17 14a4.5 4.5 0 0 1 3.5 4.4V20h-4" /></>,
  archive: <><path d="M4 5h16v15H4zM3 3h18v2H3z" /><path d="M8 9h8m-4 0v7m-2-2 2 2 2-2" /></>,
  calendar: <><rect x="4" y="5.5" width="16" height="15" rx="2" /><path d="M8 3.5v4m8-4v4M4 10h16m-12 4h2m4 0h2m-8 3h2" /></>,
  scroll: <><path d="M6 4h12v16H6a2.5 2.5 0 0 1 0-5h12" /><path d="M8.5 8h7m-7 3h7M5 15V5a2 2 0 0 1 2-2h10" /></>,
  gallery: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="9" r="1.5" /><path d="m5 17 4-4 3 3 3-4 4 5" /></>,
  mail: <><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="m4.5 7 7.5 6 7.5-6" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18m0-18a15 15 0 0 0 0 18M5.5 6.5c4 2.4 9 2.4 13 0m-13 11c4-2.4 9-2.4 13 0" /></>,
  pin: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.2" /></>,
  stewards: <><circle cx="8" cy="8" r="2.5" /><circle cx="16.5" cy="9" r="2" /><path d="M3 19v-1.2a5 5 0 0 1 10 0V19zm12-5.5a4 4 0 0 1 5 3.8V19h-4" /></>,
  history: <><path d="M4 8V4m0 4h4" /><path d="M5 8a8 8 0 1 1-1 6" /><path d="M12 8v4l3 2" /></>,
  quill: <><path d="M20 4c-6 0-11 3-13 8l5 5c5-2 8-7 8-13Z" /><path d="m5 19 7-8m-4 3-3-3m7 6-2 2" /></>,
  forum: <><path d="M4 5.5h15a2 2 0 0 1 2 2v9H9l-5 3v-14Z" /><path d="M8 10h9m-9 3h6" /></>,
  palace: <><path d="m2 8 10-5 10 5H2Zm2 2h16M6 10v7m4-7v7m4-7v7m4-7v7M3 19h18m-20 3h22" /></>,
  seal: <><path d="m12 3 2.4 1.2 2.7-.1 1.1 2.4 2.3 1.4-.5 2.6L21 13l-1.7 2.2.5 2.6-2.3 1.4-1.1 2.4-2.7-.1L12 23l-2.4-1.5-2.7.1-1.1-2.4-2.3-1.4.5-2.6L2 13l1.7-2.2-.5-2.6 2.3-1.4 1.1-2.4 2.7.1L12 3Z" /><path d="m8.5 13 2.3 2.3 4.8-5" /></>,
  key: <><circle cx="8" cy="8" r="4"/><path d="m11 11 9 9m-4-4 3-3m-6 0 3-3"/></>,
  external: <><path d="M13 4h7v7m0-7L10 14M10 4H4v16h16v-6"/></>,
  activity: <><path d="M3 12h4l2.2-5 4.3 10 2.2-5H21" /><path d="M5 4h14M5 20h14" /></>
};


export function Icon({ children, className = "", small = false }) {
  return <span className={`icon heritage-icon ${small ? "heritage-action" : "heritage-tile"} heritage-symbol ${className}`.trim()} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{iconShapes[children] || iconShapes.activity}</svg></span>;
}
