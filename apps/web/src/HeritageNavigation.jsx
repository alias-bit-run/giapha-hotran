import React, { useEffect, useId, useRef, useState } from 'react';
import { FloatingActions } from './FloatingActions.jsx';
import { Icon } from './HeritageIcon.jsx';
import './heritage-menu.css';

// Disclosure navigation, not an ARIA application menu: native Tab/Enter works.
// This component never invents routes, fetches data or changes permissions.
function useDisclosure(root, trigger, open, close, panelId, boundarySelector = '') {
  const currentClose = useRef(close);
  currentClose.current = close;
  useEffect(() => {
    const panel = panelId ? document.getElementById(panelId) : null;
    if (!open) {
      // A selected extra link becomes hidden on mobile. Do not leave keyboard
      // focus in that hidden panel, or move it away from an outside target.
      if (panel?.contains(document.activeElement) && trigger.current?.getClientRects().length && window.matchMedia('(max-width: 800px)').matches) trigger.current.focus();
      return;
    }
    const outside = event => {
      const boundary = boundarySelector ? root.current?.closest(boundarySelector) : root.current;
      if (!boundary?.contains(event.target) && !panel?.contains(event.target)) currentClose.current();
    };
    const key = event => {
      if (event.key !== 'Escape') return;
      event.preventDefault(); currentClose.current(); trigger.current?.focus();
    };
    const query = window.matchMedia('(max-width: 800px)');
    // Use the event's value, not a later query value, on rapid viewport changes.
    const resize = event => { if (!event.matches) currentClose.current(); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', key);
    query.addEventListener('change', resize);
    if (!query.matches) currentClose.current();
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', key);
      query.removeEventListener('change', resize);
    };
  }, [open, panelId, root, trigger, boundarySelector]);
}

export function PublicNavigation({ sections, icons, section, onSelect }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null), trigger = useRef(null), panelId = useId();
  const primary = sections.slice(0, 4), extra = sections.slice(4);
  const extraSelected = extra.includes(section);
  useDisclosure(root, trigger, open, () => setOpen(false), panelId);
  useEffect(() => { setOpen(false); }, [section]);
  // Keep the account buttons together with the navigation when the title scrolls away.
  React.useLayoutEffect(() => {
    const nav = root.current;
    const header = nav.closest('.public-nav');
    if (!header) return;
    const accounts = header.querySelector('.public-account-actions');
    const measure = () => {
      const accountTop = accounts
        ? accounts.getBoundingClientRect().top - header.getBoundingClientRect().top
        : nav.offsetTop;
      const offset = window.matchMedia('(max-width:800px)').matches
        ? Math.max(0, Math.min(accountTop, nav.offsetTop) - 8)
        : 0;
      header.style.setProperty('--menu-offset', offset + 'px');
      document.documentElement.style.setProperty('--public-menu-height', (header.offsetHeight - offset) + 'px');
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    observer.observe(nav);
    if (accounts) observer.observe(accounts);
    return () => {
      observer.disconnect();
      header.style.removeProperty('--menu-offset');
      document.documentElement.style.removeProperty('--public-menu-height');
    };
  }, []);
  React.useLayoutEffect(() => {
    if (section === 'Đăng nhập' || section === 'Yêu cầu gia nhập') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [section]);
  const choose = item => {
    setOpen(false);
    onSelect(item);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const item = value => <button type="button" key={value} className={`hm-item ${section === value ? 'selected' : ''}`} aria-current={section === value ? 'page' : undefined} onClick={() => choose(value)}>
    <Icon className="public-menu-icon">{icons[value]}</Icon><span className="hm-caption">{value==='Về dòng họ' ? <><span className="hm-full-caption">Về dòng họ</span><span className="hm-short-caption">Dòng họ</span></> : value}</span>
  </button>;
  return <>
    <FloatingActions hidden={open || ['Đăng nhập', 'Yêu cầu gia nhập', 'Thiết lập quản trị'].includes(section)} />
    <nav ref={root} className={`hm-public ${open ? 'hm-expanded' : ''}`} aria-label="Điều hướng website">
    <div className="hm-primary">{primary.map(item)}{extra.length > 0 && <button ref={trigger} type="button" className={`hm-item hm-more ${extraSelected ? 'hm-contains-current' : ''}`} aria-label={extraSelected ? `Khác, đang xem ${section}` : 'Khác'} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
      <Icon>{open ? 'close' : 'more'}</Icon><span className="hm-caption"><span className="hm-full-caption">Khác</span><span className="hm-short-caption">Thêm</span></span>
    </button>}</div>
    <div id={panelId} className="hm-extra">{extra.map(item)}</div>
  </nav></>;
}

export function MemberQuickNavigation({ items, active, open, onToggle, onClose, onNavigate, panelId }) {
  const root = useRef(null), trigger = useRef(null);
  // Sidebar password/logout controls are inside the disclosure's boundary too.
  // Closing on their pointerdown would hide them before their click can fire.
  useDisclosure(root, trigger, open, onClose, panelId, '.sidebar');
  const primary = ['overview', 'tree', 'members', 'events'].map(id => items.find(item => item.id === id)).filter(Boolean);
  const extraSelected = !primary.some(item => item.id === active);
  return <nav ref={root} className="hm-member-quick" aria-label="Điều hướng nhanh dòng họ">
    <div className="hm-primary">{primary.map(item => <button type="button" key={item.id} className={`hm-item ${active === item.id ? 'selected' : ''}`} aria-current={active === item.id ? 'page' : undefined} onClick={() => onNavigate(item.id)}>
      <Icon>{item.icon}</Icon><span className="hm-caption">{item.label}</span>
    </button>)}<button ref={trigger} type="button" className={`mobile-menu-toggle hm-item hm-more ${extraSelected ? 'hm-contains-current' : ''}`} aria-label="Khác — Menu dòng họ" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
      <Icon>{open ? 'close' : 'more'}</Icon><span className="hm-caption">Khác</span>
    </button></div>
  </nav>;
}
