import React,{useEffect,useState} from 'react';
import './twofactor.css';

async function api(endpoint,method='GET',data){
 const response=await fetch('/api/auth/2fa/'+endpoint,{
  method,credentials:'same-origin',cache:'no-store',
  ...(data===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
 });
 const body=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(body.error||'Không thể kiểm tra mã xác thực.');
 return body;
}
export function TwoFactorChallenge({onVerified,onLogout}){
 const [code,setCode]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(event){
  event.preventDefault();if(busy)return;setBusy(true);setError('');
  try{const result=await api('verify','POST',{code:code.trim()});
   if(!result.verified||!result.user)throw Error('Không thể hoàn tất xác thực.');
   setCode('');onVerified(result.user);
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 return <main className="tfa-entry" aria-label="Xác thực hai bước">
  <section className="tfa-card">
   <div className="tfa-seal" aria-hidden="true">GP</div>
   <h1>Xác thực hai bước</h1>
   <p>Tài khoản này đã bật bảo vệ bằng ứng dụng xác thực. Nhập mã 6 chữ số hoặc một mã khôi phục chưa sử dụng trước khi mở dữ liệu gia phả.</p>
   {error&&<p className="tfa-error" role="alert">{error}</p>}
   <form onSubmit={submit}>
    <label>Mã xác thực hoặc mã khôi phục
     <input value={code} onChange={e=>setCode(e.target.value.trim().slice(0,50))}
      autoComplete="one-time-code" inputMode="text" maxLength={50} required autoFocus
      placeholder="6 chữ số hoặc mã khôi phục" aria-label="Mã xác thực hai bước"/>
    </label>
    <button className="button primary" type="submit" disabled={busy||code.length<6}>
     {busy?'Đang xác minh…':'Xác minh và tiếp tục'}
    </button>
   </form>
   <button type="button" className="button subtle" onClick={onLogout}>
    Hủy đăng nhập
   </button>
   <small>Mã từ ứng dụng đổi sau mỗi 30 giây. Mã khôi phục chỉ sử dụng một lần. Không chia sẻ mã với người khác.</small>
  </section>
 </main>;
}
export function TwoFactorSettings({onChanged}){
 const [status,setStatus]=useState(null),[busy,setBusy]=useState(false),
  [error,setError]=useState(''),[notice,setNotice]=useState(''),
  [password,setPassword]=useState(''),[code,setCode]=useState(''),
  [setup,setSetup]=useState(null),[codes,setCodes]=useState(null),
  [reload,setReload]=useState(0);
 useEffect(()=>{
  const ac=new AbortController();setError('');
  fetch('/api/auth/2fa/status',{credentials:'same-origin',cache:'no-store',signal:ac.signal})
   .then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error||'Không lấy được trạng thái 2FA.');return data;})
   .then(setStatus).catch(e=>{if(e.name!=='AbortError')setError(e.message);});
  return()=>ac.abort();
 },[reload]);
 async function perform(endpoint,data){
  setBusy(true);setError('');setNotice('');
  try{return await api(endpoint,'POST',data);}
  catch(e){setError(e.message);return null;}
  finally{setBusy(false);}
 }
 async function begin(event){
  event.preventDefault();
  const result=await perform('setup',{password});
  if(result){setSetup(result);setPassword('');setCode('');
   setNotice('Đã tạo khóa mới. Chỉ kích hoạt khi bạn nhập đúng mã từ ứng dụng xác thực.');}
 }
 async function enable(event){
  event.preventDefault();
  const result=await perform('enable',{code:code.trim()});
  if(result){setSetup(null);setCodes(result.recoveryCodes);setCode('');setReload(n=>n+1);
   onChanged?.(true);setNotice('2FA đã được bật. Hãy lưu các mã khôi phục ở nơi an toàn trước khi rời trang.');}
 }
 async function disable(event){
  event.preventDefault();
  if(!window.confirm('Bạn thực sự muốn TẮT xác thực hai bước? Các mã khôi phục hiện tại sẽ bị hủy.'))return;
  const result=await perform('disable',{password,code:code.trim()});
  if(result){setCode('');setPassword('');setCodes(null);setSetup(null);
   setReload(n=>n+1);onChanged?.(false);setNotice('Đã tắt 2FA cho tài khoản.');}
 }
 function copyCodes(){if(codes)navigator.clipboard?.writeText(codes.join('\n')).catch(()=>setError('Không thể sao chép. Hãy ghi lại các mã thủ công.'));}
 return <section className="card tfa-settings" aria-label="Cài đặt xác thực hai bước">
  <h2>Bảo mật tài khoản bằng 2FA</h2>
  <p>Hỗ trợ mã 6 chữ số từ Google Authenticator, Microsoft Authenticator, 1Password hoặc ứng dụng TOTP tương thích. Sau khi bật, cả đăng nhập bằng mật khẩu và Google OAuth đều phải xác thực bước hai.</p>
  {error&&<p className="tfa-error" role="alert">{error}</p>}
  {notice&&<p className="tfa-success" role="status">{notice}</p>}
  {!status&&<p>Đang kiểm tra trạng thái bảo mật…</p>}
  {status&&<>
   <p className={status.enabled?'tfa-success':'tfa-muted'}>
    {status.enabled?'Đã bật xác thực hai bước cho tài khoản này.':'Tài khoản này chưa bật xác thực hai bước.'}
   </p>
   {!status.encryptionConfigured&&<p className="tfa-warning">
    Máy chủ chưa có MFA_ENCRYPTION_KEY trong Cloudflare Secret. Quản trị viên phải cấu hình khóa 32 byte Base64 trước khi kích hoạt 2FA. Không gửi khóa qua chat hoặc đưa vào GitHub.
   </p>}
   {!status.passwordEnabled&&<p className="tfa-warning">
    Tài khoản đăng nhập chỉ bằng Google/Apple chưa thể thiết lập hoặc tắt 2FA tại đây vì chưa có bước xác nhận mật khẩu độc lập. Phiên OAuth đã bật 2FA từ trước vẫn được yêu cầu mã khi đăng nhập.
   </p>}
   {!status.enabled&&!setup&&!codes&&status.encryptionConfigured&&status.passwordEnabled&&
    <form className="tfa-form" onSubmit={begin}>
     <h3>Bước 1. Xác nhận mật khẩu tài khoản</h3>
     <label>Mật khẩu hiện tại<input type="password" value={password}
      autoComplete="current-password" required onChange={e=>setPassword(e.target.value)} maxLength={200}/></label>
     <button className="button primary" disabled={busy} type="submit">Bắt đầu bật 2FA</button>
    </form>}
   {setup&&<form className="tfa-form" onSubmit={enable}>
    <h3>Bước 2. Thêm khóa vào ứng dụng xác thực</h3>
    <p>Trong ứng dụng, chọn thêm tài khoản bằng cách nhập khóa thiết lập thủ công. Không chụp ảnh hoặc gửi khóa qua tin nhắn.</p>
    <label>Khóa bí mật thiết lập (chỉ hiển thị lúc này)
     <code className="tfa-secret">{setup.manualKey}</code>
    </label>
    <details><summary>URI cấu hình cho ứng dụng hỗ trợ otpauth</summary>
     <code className="tfa-secret">{setup.otpauthUri}</code>
    </details>
    <label>Mã 6 chữ số từ ứng dụng<input inputMode="numeric" autoComplete="one-time-code"
     pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))}
     required placeholder="000000"/></label>
    <button type="submit" disabled={busy||code.length!==6} className="button primary">Xác nhận và kích hoạt 2FA</button>
   </form>}
   {codes&&<section className="tfa-recovery">
    <h3>Mã khôi phục — chỉ hiển thị một lần</h3>
    <p>Hãy cất các mã này trong trình quản lý mật khẩu hoặc in và lưu kín. Mỗi mã chỉ dùng được một lần, thay cho mã TOTP khi bạn mất điện thoại.</p>
    <div className="tfa-code-grid">{codes.map(c=><code key={c}>{c}</code>)}</div>
    <button className="button subtle" type="button" onClick={copyCodes}>Sao chép các mã</button>
    <button className="button subtle" type="button" onClick={()=>setCodes(null)}>Tôi đã lưu mã an toàn</button>
   </section>}
   {status.enabled&&!codes&&<form className="tfa-form" onSubmit={disable}>
    <h3>Tắt 2FA</h3>
    <p>Chỉ thực hiện khi thật sự cần thiết. Phải có mật khẩu và mã xác thực hoặc mã khôi phục chưa sử dụng.</p>
    <label>Mật khẩu tài khoản<input type="password" autoComplete="current-password" required
     value={password} onChange={e=>setPassword(e.target.value)} maxLength={200}/></label>
    <label>Mã xác thực mới hoặc mã khôi phục<input value={code} required maxLength={50}
     autoComplete="one-time-code" onChange={e=>setCode(e.target.value.trim())}/></label>
    <button className="button danger" type="submit" disabled={busy||!code||!password}>Tắt xác thực hai bước</button>
   </form>}
  </>}
 </section>;
}
