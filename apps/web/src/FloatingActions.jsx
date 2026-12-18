import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import './floating-actions.css';

const zaloUrl = 'https://zalo.me/0966953686';

function returnToTop() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelector('.public-site .public-brand')?.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' });
}

export function FloatingActions({ hidden }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 160);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  if (hidden) return null;
  return createPortal(
    <div className="public-shortcuts" role="group" aria-label="Liên hệ nhanh và điều hướng">
      <a className="shortcut-zalo" href={zaloUrl} target="_blank" rel="noopener noreferrer"
         title="Nhắn tin qua Zalo" aria-label="Nhắn tin Zalo 0966953686 (mở tab mới)">
        <span>Zalo</span>
      </a>
      {scrolled && <button className="shortcut-top" type="button" title="Về đầu trang"
        aria-label="Về đầu trang" onClick={returnToTop}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="m5 15 7-7 7 7" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>}
    </div>,
    document.body
  );
}
