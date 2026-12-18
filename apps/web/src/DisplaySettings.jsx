import React, { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import './toolbar-controls.css';

const KEY = 'giapha.display.v1';
const defaults = { size: 18, senior: false, contrast: false, background: true, drum: false };
const Context = createContext(null);
const clampSize = value => Math.max(14, Math.min(32, Math.round(Number(value) || 18)));
function normalize(value) {
  const p = value && typeof value === 'object' ? value : {};
  const before=p.senior && p.before ? {size:clampSize(p.before.size),contrast:p.before.contrast===true,background:p.before.background!==false,drum:p.before.drum===true} : undefined;
  return { before, size: clampSize(p.size), senior: p.senior === true, contrast: p.contrast === true, background: p.background !== false, drum: p.drum === true };
}
function loadPreferences() {
  try { return normalize(JSON.parse(localStorage.getItem(KEY) || '{}')); }
  catch { return { ...defaults }; }
}

export function DisplayProvider({ children }) {
  const [prefs, setPrefs] = useState(loadPreferences);
  const current = useRef(prefs);
  current.current = prefs;
  const update = useCallback(change => setPrefs(old => {
    const next = normalize(typeof change === 'function' ? change(old) : change);
    return Object.keys(defaults).every(key => old[key] === next[key]) ? old : next;
  }), []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--reading-size', `${prefs.size}px`);
    root.dataset.senior = String(prefs.senior);
    root.dataset.contrast = String(prefs.contrast);
    root.dataset.decor = String(prefs.background);
    root.dataset.themeDecor = !prefs.background ? 'none' : prefs.drum ? 'drum' : 'dragon';
  }, [prefs]);

  // Persist committed preferences, never on each pointer-move event.
  useEffect(() => {
    const timer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {} }, 250);
    return () => clearTimeout(timer);
  }, [prefs]);
  useEffect(() => {
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(current.current)); } catch {} };
    const sync = event => { if (event.key === KEY) { try { update(normalize(JSON.parse(event.newValue || '{}'))); } catch {} } };
    window.addEventListener('pagehide', save);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener('pagehide', save); window.removeEventListener('storage', sync); };
  }, [update]);
  const value = useMemo(() => [prefs, update], [prefs, update]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

function FontSizeControl({ size, onCommit }) {
  const [draft, setDraft] = useState(size);
  const input = useRef(null);
  const dragging = useRef(false);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  const id = useId();

  useEffect(() => { if (!dragging.current) setDraft(size); }, [size]);
  useEffect(() => {
    const finish = () => {
      if (!dragging.current) return;
      dragging.current = false;
      commit.current(clampSize(input.current?.value));
    };
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', finish, true);
    window.addEventListener('blur', finish);
    return () => {
      window.removeEventListener('pointerup', finish, true);
      window.removeEventListener('pointercancel', finish, true);
      window.removeEventListener('blur', finish);
    };
  }, []);

  function change(event) {
    const next = clampSize(event.currentTarget.value);
    setDraft(next);
    // Keyboard and assistive input take effect immediately. During dragging,
    // only the small control changes; the whole page reflows once on release.
    if (!dragging.current) onCommit(next);
  }
  function step(delta) {
    const next = clampSize(draft + delta);
    setDraft(next);
    onCommit(next);
  }
  return <div className="font-slider reading-slider" role="group" aria-label="Điều chỉnh cỡ chữ">
    <button type="button" className="reading-step" aria-label="Giảm cỡ chữ" title="Giảm cỡ chữ" disabled={draft <= 14} onClick={() => step(-1)}>A−</button>
    <input ref={input} id={id} type="range" min="14" max="32" step="1" value={draft} aria-label="Cỡ chữ" aria-valuetext={`${draft} pixel`} aria-describedby={`${id}-help`} onChange={change} onPointerDown={event => { if (event.button === 0) dragging.current = true; }} onBlur={() => { dragging.current = false; onCommit(clampSize(input.current?.value)); }} title="Kéo để chọn; thả tay để áp dụng cỡ chữ" />
    <button type="button" className="reading-step" aria-label="Tăng cỡ chữ" title="Tăng cỡ chữ" disabled={draft >= 32} onClick={() => step(1)}>A+</button>
    <output htmlFor={id}>{draft}px</output>
    <span id={`${id}-help`} className="visually-hidden">Kéo để chọn rồi thả tay để áp dụng. Có thể dùng phím mũi tên hoặc nút tăng, giảm.</span>
  </div>;
}

export function DisplaySettings({ compactOnMobile = false }) {
  const [p, set] = useContext(Context);
  const details = useRef(null);
  const themeGroup = useId();
  const update = values => set(old => ({ ...old, ...values }));
  useEffect(() => {
    const outside = event => { if (details.current?.open && !details.current.contains(event.target)) details.current.open = false; };
    const escape = event => { if (event.key === 'Escape' && details.current?.open) { details.current.open = false; details.current.querySelector('summary')?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, []);
  return <div className={`display-tools reading-controls ${compactOnMobile ? 'public-display-settings' : ''}`} role="group" aria-label="Cài đặt hiển thị">
    <div className="desktop-reading-slider"><FontSizeControl size={p.size} onCommit={size => update({ size })} /></div>
    <details ref={details} className="display-options">
      <summary aria-label="Cài đặt hiển thị" title="Cài đặt hiển thị">
        <svg className="display-settings-gear" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3a2 2 0 0 0-2 2v.1a7.9 7.9 0 0 0-2.1.9l-.1-.1a2 2 0 0 0-2.8 2.8l.1.1a7.9 7.9 0 0 0-.9 2.1H4a2 2 0 0 0 0 4h.2a7.9 7.9 0 0 0 .9 2.1l-.1.1a2 2 0 0 0 2.8 2.8l.1-.1a7.9 7.9 0 0 0 2.1.9v.1a2 2 0 0 0 4 0v-.1a7.9 7.9 0 0 0 2.1-.9l.1.1a2 2 0 0 0 2.8-2.8l-.1-.1a7.9 7.9 0 0 0 .9-2.1h.2a2 2 0 0 0 0-4h-.2a7.9 7.9 0 0 0-.9-2.1l.1-.1a2 2 0 0 0-2.8-2.8l-.1.1a7.9 7.9 0 0 0-2.1-.9V5a2 2 0 0 0-2-2Z"/><circle cx="12" cy="13" r="2.5"/></svg>
        <span>Aa</span>
      </summary>
      <div className="display-options-panel">
        <div className="mobile-reading-slider"><strong>Cỡ chữ</strong><FontSizeControl size={p.size} onCommit={size => update({ size })}/></div>
        <div className="size-presets">{[15,17,19,22,24].map(n=><button key={n} type="button" aria-pressed={p.size===n} onClick={()=>update({size:n})}>{n}</button>)}</div>
        <label><input type="checkbox" checked={p.senior} onChange={event => update(event.target.checked ? { before:{size:p.size,contrast:p.contrast,background:p.background,drum:p.drum},senior:true,size:Math.max(24,p.size),contrast:true,background:false } : { ...(p.before||defaults),senior:false })} /> Giao diện dễ đọc</label>
        <label><input type="checkbox" checked={p.contrast} onChange={event => update({ contrast: event.target.checked })} /> Tương phản cao</label>
        <fieldset className="decor-options">
          <legend>Chủ đề nền</legend>
          {[['dragon', 'Long – Phượng'], ['drum', 'Trống Đồng'], ['none', 'Không nền']].map(([id,label]) =>
            <label key={id}>
              <input type="radio" name={themeGroup} value={id}
                checked={id === (!p.background ? 'none' : p.drum ? 'drum' : 'dragon')}
                onChange={() => update({background:id !== 'none', drum:id === 'drum'})} />
              {label}
            </label>
          )}
        </fieldset>
        <button type="button" onClick={() => set({ ...defaults })}>Khôi phục mặc định</button>
      </div>
    </details>
  </div>;
}
