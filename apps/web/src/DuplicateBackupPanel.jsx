import React,{useState} from 'react';
import {encryptArchive,decryptArchive} from './backup-crypto.mjs';

export function DuplicateBackupPanel({inventory,recordVersions}){
 const [password,setPassword]=useState(''),[key,setKey]=useState(''),[repeat,setRepeat]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[receipt,setReceipt]=useState(null);
 async function prepare(e){
  e.preventDefault();if(busy)return;
  setError('');setReceipt(null);
  if(key.length<16||key!==repeat||key===password){setError('Mật khẩu mã hóa phải trùng khớp, ít nhất 16 ký tự và khác mật khẩu quản trị.');return;}
  setBusy(true);
  try{
   const response=await fetch('/api/admin/safety/duplicates/backup',{
    method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({keepId:inventory.records[0].id,otherId:inventory.records[1].id,
     revision:inventory.revision,recordVersions,password,confirm:'PREPARE DUPLICATE BACKUP'})
   });
   const result=await response.json();
   if(!response.ok)throw Error(result.error||'Không chuẩn bị được bản sao.');
   const expected=inventory.records.map(p=>p.id);
   if(result.receipt?.revision!==inventory.revision||JSON.stringify(result.receipt.ids)!==JSON.stringify(expected)||
    result.receipt.sha256!==result.backup?.sha256||!result.receipt.restorePreviewValidated)
    throw Error('Bản sao không khớp bản xem trước.');
   const envelope=await encryptArchive(result.backup,key);
   const decoded=await decryptArchive(envelope,key);
   if(JSON.stringify(decoded)!==JSON.stringify(result.backup))throw Error('Không kiểm tra lại được bản sao mã hóa.');
   const url=URL.createObjectURL(new Blob([JSON.stringify(envelope)],{type:'application/json'}));
   const a=document.createElement('a');a.href=url;a.download='gia-pha-truoc-hop-nhat-'+result.receipt.id+'.gpbackup';
   document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
   setReceipt(result.receipt);
  }catch(e){setError(e.message);}finally{setBusy(false);setPassword('');setKey('');setRepeat('');}
 }
 return <section className="dupes-actions" aria-label="Bản dự phòng trước hợp nhất">
  <h4>Chuẩn bị bản dự phòng độc lập</h4>
  <p>Tải bản sao toàn bộ được mã hóa bằng mật khẩu riêng. Máy chủ kiểm tra cấu trúc khôi phục và phiên bản dữ liệu; trình duyệt kiểm tra giải mã trước khi tải. Không thực hiện hợp nhất.</p>
  <form onSubmit={prepare}>
   <fieldset disabled={busy}>
    <label>Mật khẩu quản trị<input type="password" autoComplete="current-password" required maxLength={200} value={password} onChange={e=>setPassword(e.target.value)}/></label>
    <label>Mật khẩu mã hóa bản sao<input type="password" autoComplete="new-password" required minLength={16} maxLength={200} value={key} onChange={e=>setKey(e.target.value)}/></label>
    <label>Nhập lại mật khẩu mã hóa<input type="password" autoComplete="new-password" required minLength={16} maxLength={200} value={repeat} onChange={e=>setRepeat(e.target.value)}/></label>
    <button className="button subtle" type="submit">{busy?'Đang chuẩn bị…':'Tải bản dự phòng mã hóa'}</button>
   </fieldset>
  </form>
  {error&&<p className="dupes-error" role="alert">{error}</p>}
  {receipt&&<p role="status">Đã chuẩn bị bản sao tại phiên bản {receipt.revision}, mã {receipt.id}. Kiểm tra tệp tải về và cất riêng mật khẩu; chưa xác nhận lưu ngoài thiết bị hoặc khôi phục thử. Chưa được phép hợp nhất.</p>}
 </section>;
}
