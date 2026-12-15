import {fileDigest,checkSavedBackup} from './duplicate-impact-recovery.mjs';
import React,{useState} from 'react';
import {encryptArchive,decryptArchive} from './backup-crypto.mjs';

export function DuplicateBackupPanel({inventory,recordVersions,onChanged}){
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
   const blob=new Blob([JSON.stringify(envelope)],{type:'application/json'});
   const digest=await fileDigest(await blob.arrayBuffer());
   const url=URL.createObjectURL(blob);
   const a=document.createElement('a');a.href=url;a.download='gia-pha-truoc-hop-nhat-'+result.receipt.id+'.gpbackup';
   document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
   setReceipt({...result.receipt,digest});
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
  {receipt&&<p role="status">Đã chuẩn bị bản sao tại phiên bản {receipt.revision}, mã {receipt.id}. Kiểm tra tệp tải về và cất riêng mật khẩu; chưa xác nhận lưu ngoài thiết bị hoặc khôi phục thử. Chọn lại tệp để tiếp tục.</p>}
  {receipt&&<VerifyBackup onChanged={onChanged} eligible={inventory.mergeBlock===null} receipt={receipt} graph={inventory.graph}/>}
 </section>;
}

function VerifyBackup({receipt,graph,onChanged,eligible}){
 const [busy,setBusy]=useState(false),[report,setReport]=useState(null),[error,setError]=useState('');
 async function verify(e){
  e.preventDefault();
  const form=e.currentTarget;
  setBusy(true);setError('');setReport(null);
  try{
   setReport(await checkSavedBackup(form.elements.archive.files[0],form.elements.passphrase.value,receipt,graph));
  }catch(err){setError(err.message);}
  finally{form.reset();setBusy(false);}
 }
 return <section aria-label="Kiểm tra bản sao đã lưu">
  <h4>Kiểm tra bản sao đã lưu</h4>
  <p>Chọn lại tệp vừa tải để kiểm tra ảnh, tài liệu và thử hoàn tác liên kết. Tệp và mật khẩu giải mã chỉ được xử lý trên thiết bị này.</p>
  <form onSubmit={verify}>
   <fieldset disabled={busy}>
    <label>Tệp .gpbackup<input required type="file" name="archive" accept=".gpbackup" onChange={()=>{setReport(null);setError('');}}/></label>
    <label>Mật khẩu mã hóa<input required type="password" name="passphrase" autoComplete="off" minLength={16} maxLength={200}/></label>
    <button className="button subtle" type="submit">{busy?'Đang đối chiếu…':'Kiểm tra tệp và thử hoàn tác'}</button>
   </fieldset>
  </form>
  {error&&<p role="alert" className="dupes-error">{error}</p>}
  {report&&<div role="status">
   <p>Tệp khớp với bản đã tải và giải mã thành công.</p>
   {report.records.map((r,i)=><div key={i}>
    <strong>{i?'Hồ sơ nguồn':'Hồ sơ giữ lại'}</strong>
    <p>Có tên hoặc mã hồ sơ trong {r.posts} bài viết, {r.contributions} bài đóng góp, {r.albums} album, {r.filenames} tên tệp ảnh và {r.attachments} tên tệp đính kèm.</p>
    <p>{r.portraits===null?'Không có ảnh đại diện để so sánh.':<React.Fragment>Trùng dữ liệu ảnh đại diện trong {r.portraits} ảnh album, {r.covers} ảnh bìa và {r.attachedPhotos} ảnh đính kèm.</React.Fragment>}</p>
   </div>)}
   <p>Tên hoặc mã trùng chỉ là gợi ý. Chưa đọc nội dung PDF hay nhận diện khuôn mặt.</p>
   <p>{!report.rollback?.verified?'Đã dừng thử hoàn tác do xung đột hoặc chưa kiểm tra đủ quan hệ.':report.rollback.changed?
    'Đã thử chuyển và hoàn tác '+report.rollback.changed+' dòng liên kết trong bộ nhớ. Kết quả khớp dữ liệu ban đầu.':'Không có liên kết cần chuyển để thử hoàn tác.'}</p>
   <p>Chưa gộp hồ sơ hoặc khôi phục cơ sở dữ liệu. Hãy lưu một bản sao ở nơi độc lập.</p>
  </div>}
  {eligible&&report?.rollback?.verified&&report.proof&&<MergeAction receipt={receipt} proof={report.proof} onChanged={onChanged}/>}
 </section>;
}

function MergeAction({receipt,proof,onChanged}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false);
 const [keepId,otherId]=receipt.ids;
 async function merge(e){
  e.preventDefault();
  const form=e.currentTarget;
  if(busy||done||!window.confirm('Gộp hồ sơ '+otherId+' vào '+keepId+' và chuyển các liên kết đã đối chiếu?'))return;
  setBusy(true);setError('');
  try{
   const response=await fetch('/api/admin/safety/duplicates/merge',{
    method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({keepId,otherId,receiptId:receipt.id,proof,password:form.elements.admin.value,
     independentCopy:form.elements.saved.checked,confirm:'MERGE '+otherId+' INTO '+keepId})
   });
   const result=await response.json();
   if(!response.ok)throw Error(result.error||'Chưa xác nhận gộp thành công.');
   setDone(true);
   window.alert('Đã hợp nhất. Đã chuyển '+result.updated+' dòng liên kết. Có thể hoàn tác trong Thùng rác trước khi phả đồ hoặc hồ sơ liên quan thay đổi.');
   await onChanged();
  }catch(err){setError(err.message+' Hãy làm mới dữ liệu nếu trạng thái chưa rõ.');}
  finally{form.reset();setBusy(false);}
 }
 return <form onSubmit={merge}>
  <fieldset disabled={busy||done}>
   <legend>Hợp nhất hồ sơ</legend>
   <p style={{overflowWrap:'anywhere'}}>Giữ nguyên thông tin và ảnh của <b>{keepId}</b>. Chuyển liên kết đến hồ sơ này và lưu <b>{otherId}</b> trong Thùng rác. Không tự chép tiểu sử, ảnh hay sửa tài liệu.</p>
   <p>Chỉ hoàn tác được khi phả đồ và các hồ sơ liên quan chưa thay đổi. Bản sao có hiệu lực xác nhận trong 30 phút.</p>
   <label><input type="checkbox" name="saved" required/> Tôi đã lưu bản sao ở nơi độc lập, đối chiếu tài liệu và xác nhận hai hồ sơ là cùng một người.</label>
   <label>Nhập lại mật khẩu quản trị để gộp<input type="password" name="admin" required maxLength={200} autoComplete="current-password"/></label>
   <button className="button" type="submit">{busy?'Đang hợp nhất…':'Hợp nhất hai hồ sơ'}</button>
  </fieldset>
  {error&&<p role="alert" className="dupes-error">{error}</p>}
 </form>;
}
