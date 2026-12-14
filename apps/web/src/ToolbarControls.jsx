import React, { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './HeritageIcon.jsx';
import './toolbar-controls.css';

export function ToolbarMailbox({ unreadCount = 0, onOpen, active = false }) {
  const count = Math.max(0, Number(unreadCount) || 0);
  const label = count ? `Mở hòm thư, ${count} thư chưa đọc` : 'Mở hòm thư, không có thư chưa đọc';
  return <button type="button" className="notification-button toolbar-mailbox" onClick={onOpen} aria-label={label} title="Hòm thư" aria-current={active ? 'page' : undefined}>
    <Icon small>inbox</Icon>
    {count > 0 && <span className="toolbar-mail-count" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
  </button>;
}

export function ToolbarAccount({ user, onChangePassword, onLogout }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const root = useRef(null);
  const trigger = useRef(null);
  const firstAction = useRef(null);
  const alive = useRef(true);
  const id = useId();
  const name = String(user?.name || 'Thành viên');
  const email = String(user?.email || '');
  const role = user?.role === 'admin' ? 'Quản trị viên' : 'Thành viên';
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!open) return;
    firstAction.current?.focus();
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    const key = event => { if (event.key === 'Escape') { event.preventDefault(); setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key); };
  }, [open]);
  function changePassword() { setOpen(false); trigger.current?.focus(); onChangePassword(); }
  async function signOut() {
    if (busy) return;
    setBusy(true); setError('');
    try { await onLogout(); if (alive.current) setOpen(false); }
    catch (cause) { if (alive.current) setError(cause?.message || 'Không thể đăng xuất. Hãy thử lại.'); }
    finally { if (alive.current) setBusy(false); }
  }
  return <div ref={root} className="toolbar-account" onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button ref={trigger} type="button" className="toolbar-avatar" aria-label={`Tài khoản: ${name}`} aria-expanded={open} aria-controls={id} title="Thông tin tài khoản, đổi mật khẩu, đăng xuất" onClick={() => { setError(''); setOpen(value => !value); }}>
      <Icon small>user</Icon><small aria-hidden="true">▾</small>
    </button>
    {open && <section id={id} className="toolbar-account-panel" role="region" aria-label="Tài khoản của tôi">
      <strong>{name}</strong><span>{email}</span><small>{role}</small>
      {user?.passwordEnabled !== false ? <button ref={firstAction} type="button" disabled={busy} onClick={changePassword}>Đổi mật khẩu</button> : <small>Đăng nhập bằng Google / Apple; không dùng mật khẩu website.</small>}
      <button ref={user?.passwordEnabled === false ? firstAction : undefined} type="button" className="toolbar-sign-out" disabled={busy} onClick={signOut}>{busy ? 'Đang đăng xuất…' : 'Đăng xuất'}</button>
      {error && <p role="alert">{error}</p>}
    </section>}
  </div>;
}
