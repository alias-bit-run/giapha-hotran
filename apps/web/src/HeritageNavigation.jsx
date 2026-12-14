import React, { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './HeritageIcon.jsx';
import './heritage-menu.css';

// Disclosure navigation, not an ARIA application menu: native Tab/Enter works.
// This component never invents routes, fetches data or changes permissions.
function useDisclosure(root, trigger, open, close, panelId) {
  const currentClose = useRef(close);
  currentClose.current = close;
  useEffect(() => {
    if (!open) return;
    const outside = event => {
      const panel = panelId ? document.getElementById(panelId) : null;
      if (!root.current?.contains(event.target) && !panel?.contains(event.target)) currentClose.current();
    };
    const key = event => {
      if (event.key !== 'Escape') return;
      event.preventDefault(); currentClose.current(); trigger.current?.focus();
    };
    const query = window.matchMedia('(max-width: 800px)');
    // Use the event's value, not a later query value, on rapid viewport changes.
    const resize = event => { if (!event.matches) currentClose.current(); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    query.addEventListener('change', resize);
    if (!query.matches) currentClose.current();
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
      query.removeEventListener('change', resize);
    };
  }, [open, panelId, root, trigger]);
}

export function PublicNavigation({ sections, icons, section, onSelect }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null), trigger = useRef(null), panelId = useId();
  const primary = sections.slice(0, 4), extra = sections.slice(4);
  const extraSelected = extra.includes(section);
  useDisclosure(root, trigger, open, () => setOpen(false), panelId);
  useEffect(() => { setOpen(false); }, [section]);
  const choose = item => { setOpen(false); onSelect(item); };
  const item = value => <button type="button" key={value} className={`hm-item ${section === value ? 'selected' : ''}`} aria-current={section === value ? 'page' : undefined} onClick={() => choose(value)}>
    <Icon className="public-menu-icon">{icons[value]}</Icon><span className="hm-caption">{value}</span>
  </button>;
  return <nav ref={root} className={`hm-public ${open ? 'hm-expanded' : ''}`} aria-label="Điều hướng website">
    <div className="hm-primary">{primary.map(item)}{extra.length > 0 && <button ref={trigger} type="button" className={`hm-item hm-more ${extraSelected ? 'hm-contains-current' : ''}`} aria-label={extraSelected ? `Khác, đang xem ${section}` : 'Khác'} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
      <Icon>{open ? 'close' : 'more'}</Icon><span className="hm-caption">Khác</span>
    </button>}</div>
    <div id={panelId} className="hm-extra">{extra.map(item)}</div>
  </nav>;
}

export function MemberQuickNavigation({ items, active, open, onToggle, onClose, onNavigate, panelId }) {
  const root = useRef(null), trigger = useRef(null);
  useDisclosure(root, trigger, open, onClose, panelId);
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
