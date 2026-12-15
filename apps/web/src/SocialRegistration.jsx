import React, { useEffect, useState } from 'react';
import './social-registration.css';

const messages = {
  pending: 'Yêu cầu của bạn đang chờ Ban quản trị xét duyệt. Chưa cấp quyền xem dữ liệu nội bộ.',
  cancelled: 'Bạn đã hủy xác thực. Có thể thử lại hoặc đăng ký bằng email.',
  unavailable: 'Google/Apple chưa được kích hoạt trên website. Bạn vẫn có thể dùng email và mật khẩu.',
  failed: 'Phiên xác thực không hợp lệ hoặc đã hết hạn. Vui lòng bắt đầu lại.',
  email_unverified: 'Nhà cung cấp chưa xác nhận email cho lần đăng ký này. Hãy dùng email hoặc liên hệ Ban quản trị.',
  existing_account: 'Email này đã có tài khoản. Hãy đăng nhập bằng cách đang dùng hoặc liên hệ Ban quản trị; website không tự ghép tài khoản theo email.',
  locked: 'Tài khoản đang bị khóa. Vui lòng liên hệ Ban quản trị.',
  password_required: 'Tài khoản cần đổi mật khẩu theo yêu cầu quản trị. Hãy đăng nhập bằng mật khẩu tạm để hoàn tất.'
};
const errors = {
  provider_unavailable: messages.unavailable,
  registration_unavailable: messages.unavailable,
  expired_registration: messages.failed,
  account_conflict: 'Email hoặc tài khoản này đã tồn tại / đang chờ duyệt. Hãy kiểm tra với Ban quản trị.',
  rate_limited: 'Bạn đã thử nhiều lần. Vui lòng thử lại sau 15 phút.',
  invalid_fields: 'Họ tên cần từ 2 đến 120 ký tự; lời nhắn tối đa 1.000 ký tự.'
};
async function api(path, data, signal) {
  const response = await fetch(path, {method:data===undefined?'GET':'POST', credentials:'same-origin', cache:'no-store', signal, ...(data===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})});
  let value; try { value=await response.json(); } catch { throw Error('Không đọc được phản hồi máy chủ.'); }
  if (!response.ok) throw Error(errors[value.code] || value.error || messages.failed);
  return value;
}
export function socialInitialSection() {
  const code=new URLSearchParams(window.location.search).get('social');
  if (code==='join'||code==='pending') return 'Yêu cầu gia nhập';
  return Object.hasOwn(messages,code||'') ? 'Đăng nhập' : 'Trang chủ';
}
export function SocialReturnNotice() {
  const [code,setCode]=useState(()=>new URLSearchParams(window.location.search).get('social')||'');
  useEffect(()=>{const url=new URL(window.location.href);if(url.searchParams.has('social')){url.searchParams.delete('social');window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);}},[]);
  if (!Object.hasOwn(messages,code)) return null;
  return <div className="social-return" role="status"><p>{messages[code]}</p><button type="button" onClick={()=>setCode('')} aria-label="Đóng thông báo">×</button></div>;
}
function ProviderLogo({provider}) {
  return provider==='google' ? <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.9-1.75 2.98-4.33 2.98-7.36Z"/><path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.41l-3.24-2.51c-.9.6-2.04.96-3.38.96-2.6 0-4.8-1.76-5.58-4.12H3.08v2.59A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.42 13.92A6 6 0 0 1 6.1 12c0-.67.12-1.32.32-1.92V7.49H3.08A10 10 0 0 0 2 12c0 1.61.39 3.14 1.08 4.51l3.34-2.59Z"/><path fill="#EA4335" d="M12 5.96c1.47 0 2.79.5 3.83 1.5l2.87-2.87A9.63 9.63 0 0 0 12 2a10 10 0 0 0-8.92 5.49l3.34 2.59C7.2 7.72 9.4 5.96 12 5.96Z"/></svg> : <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M17.05 12.54c.03 3.11 2.73 4.14 2.76 4.15-.02.07-.43 1.48-1.42 2.94-.86 1.26-1.76 2.52-3.16 2.55-1.38.03-1.83-.82-3.41-.82-1.58 0-2.08.8-3.38.85-1.35.05-2.38-1.37-3.25-2.63-1.77-2.57-3.12-7.25-1.3-10.42a5.04 5.04 0 0 1 4.27-2.58c1.33-.03 2.6.9 3.42.9.82 0 2.36-1.11 3.98-.95.68.03 2.58.28 3.8 2.07-.1.06-2.27 1.32-2.24 3.94ZM14.45 4.84c.72-.88 1.2-2.1 1.07-3.32-1.04.04-2.3.69-3.05 1.57-.67.77-1.26 2-1.1 3.18 1.15.09 2.33-.59 3.08-1.43Z"/></svg>;
}
export function SocialAuthButtons({intent='join',preview=false}) {
  const [config,setConfig]=useState(null),[busy,setBusy]=useState(''),[error,setError]=useState('');
  useEffect(()=>{const ctrl=new AbortController();api('/api/auth/providers',undefined,ctrl.signal).then(setConfig).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>ctrl.abort();},[]);
  async function start(provider) {
    if (busy||preview||!config?.[provider]?.enabled) return;
    setBusy(provider);setError('');
    try {
      const result=await api('/api/auth/social/'+provider+'/start',{intent});
      const target=new URL(result.url);
      if (target.protocol!=='https:'||target.host!==(provider==='google'?'accounts.google.com':'appleid.apple.com')) throw Error(messages.failed);
      window.location.assign(target.href);
    } catch(e){setError(e.message);setBusy('');}
  }
  return <div className="social-auth">
    <div className="social-providers">{['google','apple'].map(provider=><div className="social-provider" key={provider}>
      <button type="button" className={'social-button social-'+provider} disabled={preview||!!busy||!config?.[provider]?.enabled} aria-label={(intent==='join'?'Đăng ký':'Đăng nhập')+' với '+(provider==='google'?'Google':'Apple')} aria-describedby={'social-status-'+intent+'-'+provider} onClick={()=>start(provider)}>
        <ProviderLogo provider={provider}/><span>{busy===provider?'Đang kết nối...':(intent==='join'?'Đăng ký với ':'Đăng nhập với ')+(provider==='google'?'Google':'Apple')}</span>
      </button><small id={'social-status-'+intent+'-'+provider} role="status">{preview?'Chế độ xem trước':!config?(error?'Không tải được trạng thái':'Đang kiểm tra...'):config[provider]?.enabled?'': 'Chưa kết nối OAuth trên máy chủ'}</small>
    </div>)}</div>
    {config&&!config.google?.enabled&&!config.apple?.enabled&&<p className="social-help social-setup-hint" role="status">Google/Apple chưa sẵn sàng trên máy chủ. Ban quản trị có thể kiểm tra cấu hình OAuth tại mục An toàn dữ liệu → Đăng nhập Google. {intent==='join'?'Bạn vẫn có thể gửi yêu cầu gia nhập bằng email bên dưới.':'Bạn vẫn có thể đăng nhập bằng email và mật khẩu bên dưới.'}</p>}
    {error&&<p className="social-error" role="alert">{error}</p>}
    <p className="social-help">Website chỉ nhận thông tin xác thực, tên và email; không đọc hộp thư Gmail hay iCloud.</p>
    <div className="social-divider"><span>{intent==='join'?'Hoặc đăng ký bằng email':'Hoặc dùng email và mật khẩu'}</span></div>
  </div>;
}
export function SocialRegistration({children,preview=false}) {
  const [pending,setPending]=useState(null),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState('');
  useEffect(()=>{const ctrl=new AbortController();api('/api/auth/social/pending',undefined,ctrl.signal).then(data=>{setPending(data.pending);setLoaded(true);}).catch(e=>{if(e.name!=='AbortError'){setError(e.message);setLoaded(true);}});return()=>ctrl.abort();},[]);
  async function send(event) {
    event.preventDefault();if(busy)return;setBusy(true);setError('');
    const values=Object.fromEntries(new FormData(event.currentTarget));
    try{const result=await api('/api/auth/social/complete',{name:values.name,reason:values.reason});setDone(result.message);}catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function cancel() {if(busy)return;setBusy(true);try{await api('/api/auth/social/cancel',{});setPending(null);setError('');}catch(e){setError(e.message);}finally{setBusy(false);}}
  if(done)return <div className="social-success" role="status"><strong>{done}</strong><p>Sau khi được duyệt, chọn cùng tài khoản Google/Apple tại mục Đăng nhập.</p></div>;
  if(pending)return <div className="social-enrollment"><p className="social-verified">Đã xác thực với {pending.provider==='apple'?'Apple':'Google'}</p><p className="social-help">Bổ sung thông tin và gửi yêu cầu để Ban quản trị xét duyệt. Không cần tạo mật khẩu mới.</p>
    <form onSubmit={send}>
      <label className="form-label">Họ tên *<input name="name" defaultValue={pending.name} required minLength={2} maxLength={120} autoComplete="name" disabled={busy}/></label>
      <label className="form-label">Email đã xác thực<input value={pending.email} readOnly type="email" aria-readonly="true"/></label>
      {pending.provider==='apple'&&<p className="social-help">Apple có thể cung cấp email ẩn danh khi bạn chọn Ẩn địa chỉ email. Website giữ nguyên địa chỉ này.</p>}
      <label className="form-label">Lời nhắn xác minh<textarea name="reason" rows={3} maxLength={1000} disabled={busy} placeholder="Chi họ hoặc thông tin giúp Ban quản trị nhận diện mối liên hệ."/></label>
      {error&&<p className="social-error" role="alert">{error}</p>}
      <button className="button primary" type="submit" disabled={busy||preview}>{busy?'Đang gửi...':'Gửi yêu cầu xét duyệt'}</button>
      <button className="text-button" type="button" disabled={busy} onClick={cancel}>Chọn cách đăng ký khác</button>
    </form></div>;
  return <><SocialAuthButtons preview={preview}/>{!loaded&&<p className="social-help" role="status">Đang kiểm tra phiên đăng ký...</p>}{error&&<p className="social-error" role="alert">{error}</p>}{children}</>;
}
