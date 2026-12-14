import React, { useEffect, useRef, useState } from 'react';
import './contact-center.css';

const statusLabels={new:'Chưa xử lý',processing:'Đang xử lý',resolved:'Đã xử lý'};
const categoryLabels={general:'Liên hệ chung',family_update:'Bổ sung gia phả',find_relative:'Tìm người thân',feedback:'Góp ý',documents:'Tư liệu dòng họ'};
const BASE='/api/admin/contact-messages';
const SIZE=250000;
function time(value){const d=new Date(value);return Number.isNaN(d.getTime())?'':d.toLocaleString('vi-VN');}
async function api(url,options={}){
 const r=await fetch(url,{credentials:'same-origin',cache:'no-store',...options,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}});
 let data;try{data=await r.json();}catch{throw Error('Máy chủ trả về dữ liệu không hợp lệ.');}
 if(!r.ok)throw Error(data.error||'Không thể thực hiện yêu cầu.');return data;
}
// Toolbar notification sync v1
const post=async(url,data,method='POST')=>{const result=await api(url,{method,body:JSON.stringify(data)});if(url.startsWith('/api/admin/contact-'))window.dispatchEvent(new Event('giapha:contact-changed'));return result;};
async function download(url,name){
 const r=await fetch(url,{credentials:'same-origin',cache:'no-store'});
 if(!r.ok){let b={};try{b=await r.json();}catch{}throw Error(b.error||'Không tải được tệp.');}
 const u=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
}
function Notice({error,success}){return <>{error&&<p className="cc-error" role="alert">{error}</p>}{success&&<p className="cc-success" role="status">{success}</p>}</>;}
function Dialog({title,onClose,children,footer}){
 const ref=useRef(null),closeRef=useRef(onClose);closeRef.current=onClose;
 useEffect(()=>{const previous=document.activeElement;ref.current?.focus();const key=e=>{
  if(e.key==='Escape'){e.preventDefault();closeRef.current();}
  if(e.key==='Tab'){const items=[...ref.current.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"]')];const first=items[0],last=items.at(-1);if(!first){e.preventDefault();return;}if(e.shiftKey&&(document.activeElement===first||document.activeElement===ref.current)){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
 };document.addEventListener('keydown',key);return()=>{document.removeEventListener('keydown',key);previous?.focus();};},[]);
 return <div className="cc-backdrop"><section className="contact-center cc-dialog" role="dialog" aria-modal="true" aria-labelledby="cc-dialog-title" tabIndex={-1} ref={ref}><header><h2 id="cc-dialog-title">{title}</h2><button type="button" className="cc-icon" onClick={onClose} aria-label="Đóng cửa sổ">×</button></header><div className="cc-dialog-body">{children}</div><footer>{footer}</footer></section></div>;
}
async function encodeFile(file){
 const allowed=['image/jpeg','image/png','image/webp','application/pdf'];if(!allowed.includes(file.type))throw Error('Chỉ nhận JPG, PNG, WebP và PDF.');
 if(file.size>15000000)throw Error('Tệp gốc phải nhỏ hơn 15 MB.');
 let blob=file,name=file.name;
 if(file.type.startsWith('image/')&&file.size>SIZE){
  const image=await createImageBitmap(file);try{let width=Math.min(1400,image.width),height=Math.max(1,Math.round(image.height*width/image.width));
   for(let attempt=0;attempt<5;attempt++){const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const context=canvas.getContext('2d');context.fillStyle='#ffffff';context.fillRect(0,0,width,height);context.drawImage(image,0,0,width,height);blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.82-attempt*0.07));if(blob&&blob.size<=SIZE)break;width=Math.round(width*0.75);height=Math.round(height*0.75);}
  }finally{image.close();}name=name.replace(/\.[^.]+$/,'')+'.jpg';
 }
 if(!blob||blob.size>SIZE)throw Error('Tệp '+name+' vượt 250 KB. PDF cần được thu nhỏ trước khi gửi.');
 const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('Không đọc được tệp.'));reader.readAsDataURL(blob);});
 return {name,mime:blob.type,data};
}
export function PublicContact({templeAddress=''}){
 const [directory,setDirectory]=useState(null),[files,setFiles]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
 useEffect(()=>{const ctrl=new AbortController();api('/api/public/contact-settings',{signal:ctrl.signal}).then(setDirectory).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>ctrl.abort();},[]);
 async function send(e){e.preventDefault();if(busy)return;const form=e.currentTarget;setBusy(true);setError('');setSuccess('');try{
  if(files.length>3)throw Error('Mỗi lời nhắn tối đa 3 tệp.');
  const values=Object.fromEntries(new FormData(form).entries());delete values.files;values.attachments=[];for(const f of files)values.attachments.push(await encodeFile(f));
  const result=await post('/api/public/contact',values);form.reset();setFiles([]);setSuccess(result.message);
 }catch(cause){setError(cause.message);}finally{setBusy(false);}}
 return <section className="public-section contact-center cc-public"><span className="eyebrow">BAN LIÊN LẠC</span><h1>Liên hệ dòng họ</h1><p>Gửi lời nhắn, góp ý hoặc tư liệu. Chỉ quản trị viên xem được nội dung và tệp bạn gửi.</p>
  <div className="cc-public-grid"><form onSubmit={send} className="cc-form"><Notice error={error} success={success}/><fieldset disabled={busy}>
   <div className="cc-grid"><label>Họ và tên *<input name="name" autoComplete="name" required minLength={2} maxLength={120}/></label><label>Email *<input name="email" type="email" autoComplete="email" required maxLength={254}/></label><label>Số điện thoại<input name="phone" type="tel" autoComplete="tel" maxLength={40}/></label><label>Nội dung liên hệ<select name="category">{Object.entries(categoryLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
   <label>Tiêu đề *<input name="subject" required maxLength={160}/></label><label>Lời nhắn *<textarea name="message" rows={6} required maxLength={3000}/></label>
   <label>Đính kèm ảnh hoặc PDF<input name="files" type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>{setFiles([...e.target.files]);setError(e.target.files.length>3?'Chỉ chọn tối đa 3 tệp.':'');}}/></label>
   <small>Tối đa 3 tệp, 250 KB/tệp. Ảnh lớn được tự thu nhỏ; không nhận video. Tệp chưa được quét virus.</small>
   {files.length>0&&<p className="cc-file-list">{files.map(f=>f.name).join(' · ')}</p>}
   <label className="cc-honeypot" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>
   <button className="button primary" type="submit">{busy?'Đang xử lý và gửi…':'Gửi lời nhắn'}</button></fieldset></form>
   <aside className="cc-directory"><h2>{directory?.name||'Ban liên lạc'}</h2>{directory?.email&&<p><a href={'mailto:'+directory.email}>{directory.email}</a></p>}{directory?.phone&&<p><a href={'tel:'+directory.phone.replace(/[^+\d]/g,'')}>{directory.phone}</a></p>}{(directory?.address||templeAddress)&&<p>{directory?.address||templeAddress}</p>}{directory?.hours&&<p>{directory.hours}</p>}<small>Không gửi mật khẩu, giấy tờ định danh hay thông tin nhạy cảm. Lời nhắn được lưu tại website, không tự động gửi Gmail.</small></aside></div></section>;
}
function MessageDialog({id,onClose,onChanged}){
 const [message,setMessage]=useState(null),[status,setStatus]=useState('new'),[note,setNote]=useState(''),[reply,setReply]=useState(''),[error,setError]=useState(''),[success,setSuccess]=useState(''),[busy,setBusy]=useState(false),[image,setImage]=useState('');
 useEffect(()=>{let alive=true;api(BASE+'/'+encodeURIComponent(id)).then(async m=>{if(!alive)return;setMessage(m);setStatus(m.status);setNote(m.note);if(!m.read){await post(BASE+'/'+encodeURIComponent(id)+'/read',{read:true},'PATCH');onChanged();}}).catch(e=>{if(alive)setError(e.message);});return()=>{alive=false;};},[id]);
 useEffect(()=>()=>{if(image)URL.revokeObjectURL(image);},[image]);
 const dirty=message&&(status!==message.status||note!==message.note);
 function close(){if(!busy&&(!dirty||window.confirm('Bỏ thay đổi chưa lưu?')))onClose();}
 async function save(){if(!message||busy)return;setBusy(true);setError('');setSuccess('');try{const r=await post(BASE+'/'+encodeURIComponent(id),{status,note,version:message.version},'PATCH');setMessage(m=>({...m,...r}));setSuccess('Đã lưu trạng thái và ghi chú.');onChanged();}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function preview(file){setError('');try{const r=await fetch(BASE+'/'+encodeURIComponent(id)+'/files/'+encodeURIComponent(file.id),{credentials:'same-origin'});if(!r.ok)throw Error('Không mở được ảnh.');setImage(URL.createObjectURL(await r.blob()));}catch(e){setError(e.message);}}
 return <Dialog title={message?.subject||'Chi tiết lời nhắn'} onClose={close} footer={<><button type="button" className="button subtle" disabled={busy} onClick={close}>Đóng</button><button type="button" className="button primary" disabled={busy||!message||!dirty} onClick={save}>{busy?'Đang lưu…':'Lưu xử lý'}</button></>}>
  <Notice error={error} success={success}/>{!message?<p>Đang tải lời nhắn…</p>:<>
   <div className="cc-sender"><strong>{message.name}</strong><span>{message.email}</span>{message.phone&&<span>{message.phone}</span>}<time>{time(message.createdAt)}</time><span className="cc-badge">{categoryLabels[message.category]}</span></div><p className="cc-message-text">{message.message}</p>
   {message.attachments.length>0&&<section><h3>Tệp đính kèm</h3><p><small>Chỉ mở tệp từ nguồn tin cậy. PDF được tải xuống, không nhúng vào trang.</small></p>{message.attachments.map(f=><div className="cc-attachment" key={f.id}><span>{f.name} ({Math.ceil(f.size/1000)} KB)</span>{f.mime.startsWith('image/')&&<button className="button subtle" onClick={()=>preview(f)}>Xem ảnh</button>}<a className="button subtle" href={BASE+'/'+encodeURIComponent(id)+'/files/'+encodeURIComponent(f.id)} download>Tải xuống</a></div>)}{image&&<img className="cc-preview" src={image} alt="Ảnh đính kèm"/>}</section>}
   <div className="cc-grid"><label>Trạng thái xử lý<select value={status} onChange={e=>setStatus(e.target.value)} disabled={busy}>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div><label>Ghi chú nội bộ (chỉ quản trị viên)<textarea rows={4} maxLength={4000} value={note} onChange={e=>setNote(e.target.value)} disabled={busy}/></label>
   <details className="cc-reply"><summary>Soạn phản hồi email</summary><label>Nội dung phản hồi<textarea rows={4} value={reply} maxLength={1500} onChange={e=>setReply(e.target.value)}/></label><a className="button subtle" href={'mailto:'+encodeURIComponent(message.email)+'?subject='+encodeURIComponent('Re: '+message.subject)+'&body='+encodeURIComponent(reply)}>Mở ứng dụng email</a><small>Bạn cần nhấn Gửi trong ứng dụng email. Website không tự gửi thư.</small></details>
  </>}
 </Dialog>;
}
export function ContactInbox(){
 const [data,setData]=useState({items:[],total:0,summary:{}}),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[read,setRead]=useState('all'),[status,setStatus]=useState('all'),[category,setCategory]=useState('all'),[order,setOrder]=useState('new'),[page,setPage]=useState(1),[selected,setSelected]=useState([]),[detail,setDetail]=useState(''),[error,setError]=useState(''),[success,setSuccess]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[refresh,setRefresh]=useState(0),[settings,setSettings]=useState(false),[last,setLast]=useState('');
 const reload=()=>setRefresh(n=>n+1);
 useEffect(()=>{const openInbox=()=>{setSettings(false);setRefresh(n=>n+1);};window.addEventListener('giapha:inbox-refresh',openInbox);return()=>window.removeEventListener('giapha:inbox-refresh',openInbox);},[]);
 useEffect(()=>{const timer=setTimeout(()=>{setQuery(search);setPage(1);},300);return()=>clearTimeout(timer);},[search]);
 useEffect(()=>{setSelected([]);},[page,query,read,status,category,order]);
 useEffect(()=>{let active=true,running=false;const ctrl=new AbortController();async function load(){if(running||document.hidden)return;running=true;setLoading(true);try{const q=new URLSearchParams({page:String(page),q:query,read,status,category,order});const result=await api(BASE+'?'+q,{signal:ctrl.signal});if(active){window.dispatchEvent(new CustomEvent('giapha:contact-summary',{detail:result.summary}));setData(result);setSelected(ids=>ids.filter(id=>result.items.some(m=>m.id===id)));setLast(new Date().toLocaleTimeString('vi-VN'));setError('');if(!result.items.length&&page>1&&result.total<=(page-1)*25)setPage(Math.max(1,Math.ceil(result.total/25)));}}catch(e){if(active&&e.name!=='AbortError')setError(e.message);}finally{running=false;if(active)setLoading(false);}}
 load();const timer=setInterval(load,30000);document.addEventListener('visibilitychange',load);return()=>{active=false;ctrl.abort();clearInterval(timer);document.removeEventListener('visibilitychange',load);};},[query,read,status,category,order,page,refresh]);
 async function remove(ids){if(!ids.length||busy||!window.confirm('Xóa vĩnh viễn '+ids.length+' lời nhắn và tệp đính kèm?'))return;setBusy(true);setError('');try{await post(BASE+'/bulk-delete',{ids});setSelected([]);setSuccess('Đã xóa lời nhắn.');reload();}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function toggle(m){if(busy)return;setBusy(true);setError('');try{await post(BASE+'/'+encodeURIComponent(m.id)+'/read',{read:!m.read},'PATCH');reload();}catch(e){setError(e.message);}finally{setBusy(false);}}
 const filters=(setter)=>(e)=>{setter(e.target.value);setPage(1);};
 return <section className="card contact-center cc-inbox"><header className="cc-heading"><div><h2>Hòm thư liên lạc</h2><small>Tự làm mới mỗi 30 giây khi mở trang{last?' · '+last:''}</small></div><div className="cc-actions"><button className="button subtle" disabled={loading} onClick={reload}>Làm mới</button><button className="button subtle" onClick={()=>setSettings(!settings)}>{settings?'Quay lại hòm thư':'Thông tin & sao lưu'}</button></div></header>
 {settings?<ContactSettings onRestored={reload}/>:<><div className="cc-stats">{[['total','Tổng số'],['unread','Chưa đọc'],['new','Chưa xử lý'],['resolved','Đã xử lý']].map(([k,l])=><div key={k}><strong>{data.summary[k]||0}</strong><span>{l}</span></div>)}</div><Notice error={error} success={success}/>
 <div className="cc-filters"><label>Tìm kiếm<input value={search} maxLength={80} onChange={e=>setSearch(e.target.value)} placeholder="Tên, email, tiêu đề, nội dung…"/></label><label>Đọc thư<select value={read} onChange={filters(setRead)}><option value="all">Tất cả</option><option value="unread">Chưa đọc</option><option value="read">Đã đọc</option></select></label><label>Xử lý<select value={status} onChange={filters(setStatus)}><option value="all">Tất cả</option>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Phân loại<select value={category} onChange={filters(setCategory)}><option value="all">Tất cả</option>{Object.entries(categoryLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Sắp xếp<select value={order} onChange={filters(setOrder)}><option value="new">Mới nhất</option><option value="old">Cũ nhất</option></select></label></div>
 <div className="cc-selection"><label className="cc-check"><input type="checkbox" checked={data.items.length>0&&data.items.every(m=>selected.includes(m.id))} onChange={e=>setSelected(e.target.checked?data.items.map(m=>m.id):[])} disabled={busy}/>Chọn trang này</label><button className="button danger" disabled={busy||!selected.length} onClick={()=>remove(selected)}>Xóa đã chọn ({selected.length})</button><span aria-live="polite">{loading?'Đang tải…':data.total+' lời nhắn'}</span></div>
 <div className="cc-list">{data.items.map(m=><article className={'cc-row '+(!m.read?'cc-unread':'')} key={m.id}><label className="cc-check"><input type="checkbox" aria-label={'Chọn thư của '+m.name} checked={selected.includes(m.id)} onChange={e=>setSelected(ids=>e.target.checked?[...ids,m.id]:ids.filter(x=>x!==m.id))} disabled={busy}/></label><button className="cc-open" onClick={()=>setDetail(m.id)}><span className="cc-initial">{(m.name||'?').charAt(0)}</span><span className="cc-excerpt"><strong>{m.name}</strong><b>{m.subject}</b><span>{m.message}</span><small>{m.email}{m.phone?' · '+m.phone:''}</small></span></button><div className="cc-row-meta"><time>{time(m.createdAt)}</time><span className={'cc-badge cc-'+m.status}>{statusLabels[m.status]}</span><small>{categoryLabels[m.category]}{m.attachmentCount?' · '+m.attachmentCount+' tệp':''}</small></div><div className="cc-row-actions"><button className="button subtle" disabled={busy} onClick={()=>toggle(m)}>{m.read?'Đánh dấu chưa đọc':'Đánh dấu đã đọc'}</button><button className="button subtle" onClick={()=>setDetail(m.id)}>Xử lý / Trả lời</button><button className="button danger" disabled={busy} onClick={()=>remove([m.id])}>Xóa</button></div></article>)}</div>
 {!loading&&!data.items.length&&<p className="cc-empty">Không có lời nhắn phù hợp.</p>}<nav className="cc-pagination" aria-label="Phân trang hòm thư"><button className="button subtle" disabled={page<=1||loading} onClick={()=>setPage(p=>p-1)}>Trang trước</button><span>{'Trang '+page+' / '+Math.max(1,Math.ceil(data.total/25))}</span><button className="button subtle" disabled={page*25>=data.total||loading} onClick={()=>setPage(p=>p+1)}>Trang sau</button></nav></>}
 {detail&&<MessageDialog id={detail} onClose={()=>setDetail('')} onChanged={reload}/>}</section>;
}
export function ContactSettings({onRestored=()=>{}}){
 const [settings,setSettings]=useState(null),[error,setError]=useState(''),[success,setSuccess]=useState(''),[busy,setBusy]=useState(false),[backup,setBackup]=useState(null),[preview,setPreview]=useState(null),[password,setPassword]=useState(''),[confirmed,setConfirmed]=useState(false),[points,setPoints]=useState([]);
 async function load(){try{setSettings(await api('/api/admin/contact-settings'));setPoints(await api('/api/admin/contact-restore-points'));}catch(e){setError(e.message);}}
 useEffect(()=>{load();},[]);
 async function save(e){e.preventDefault();setBusy(true);setError('');try{setSettings(await post('/api/admin/contact-settings',settings,'PATCH'));setSuccess('Đã lưu thông tin Ban liên lạc.');}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function exportBackup(){setBusy(true);setError('');try{await download('/api/admin/contact-backup','contact-backup-'+new Date().toISOString().slice(0,10)+'.json');}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function inspect(file){setPreview(null);setBackup(null);setConfirmed(false);setPassword('');setError('');if(!file)return;setBusy(true);try{if(file.size>1600000)throw Error('Bản sao lưu phải nhỏ hơn 1,6 MB.');const b=JSON.parse(await file.text());const p=await post('/api/admin/contact-restore',{backup:b,preview:true});setBackup(b);setPreview(p);}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function restore(){if(!preview||!confirmed||busy)return;setBusy(true);setError('');setSuccess('');try{
  await download('/api/admin/contact-backup','contact-before-restore-'+Date.now()+'.json');
  await post('/api/admin/contact-restore',{backup,preview:false,fingerprint:preview.fingerprint,revision:preview.revision,confirm:'RESTORE CONTACTS',password});setPassword('');setPreview(null);setBackup(null);setConfirmed(false);setSuccess('Đã khôi phục hòm thư. Tài khoản và gia phả giữ nguyên.');onRestored();await load();
 }catch(e){setError(e.message);setPassword('');}finally{setBusy(false);}}
 return <div className="cc-settings"><Notice error={error} success={success}/><form onSubmit={save}><h3>Thông tin Ban liên lạc</h3>{settings?<><fieldset disabled={busy}><div className="cc-grid">{[['name','Tên Ban liên lạc',120],['email','Email công khai',254],['phone','Điện thoại',40],['hours','Thời gian liên hệ',200],['address','Địa chỉ',500]].map(([key,label,max])=><label key={key}>{label}<input type={key==='email'?'email':key==='phone'?'tel':'text'} maxLength={max} value={settings[key]||''} onChange={e=>setSettings(s=>({...s,[key]:e.target.value}))}/></label>)}</div><p><small>Các thông tin này hiển thị công khai trên trang Liên hệ.</small></p><button type="submit" className="button primary">Lưu thông tin</button></fieldset></>:<p>Đang tải…</p>}</form>
 <section><h3>Sao lưu và khôi phục hòm thư</h3><p>Bản JSON riêng gồm lời nhắn, trạng thái, ghi chú, tệp đính kèm và thông tin Ban liên lạc. Không chứa tài khoản hay dữ liệu gia phả.</p><button className="button subtle" disabled={busy} onClick={exportBackup}>Tải bản sao lưu hòm thư</button>
 <label>Chọn bản sao hòm thư để kiểm tra<input type="file" accept="application/json,.json" disabled={busy} onChange={e=>inspect(e.target.files[0])}/></label><small>Giới hạn JSON 1,6 MB. Hòm thư lớn hơn cần sao lưu D1 SQL; không cắt bớt dữ liệu.</small>
 {preview&&<div className="cc-restore"><h4>Xem trước khôi phục</h4><p>{preview.counts.public_messages+' lời nhắn · '+preview.counts.contact_files+' tệp đính kèm'}</p><p>Thay thế toàn bộ hòm thư hiện tại, không hợp nhất. Hệ thống tự lưu bản dự phòng trước khi thực hiện.</p><label>Mật khẩu quản trị để xác nhận<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label><label className="cc-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy}/>Tôi hiểu hòm thư hiện tại sẽ bị thay thế.</label><button className="button danger" disabled={busy||!confirmed||!password} onClick={restore}>Khôi phục hòm thư</button><button className="button subtle" disabled={busy} onClick={async()=>{try{setPreview(await post('/api/admin/contact-restore',{backup,preview:true}));setError('');}catch(e){setError(e.message);}}}>Kiểm tra lại</button></div>}
 <h4>Bản dự phòng trước khôi phục (giữ 3 bản)</h4>{points.map(p=><p key={p.id}><button className="button subtle" disabled={busy} onClick={()=>download('/api/admin/contact-restore-points/'+encodeURIComponent(p.id),'contact-recovery.json').catch(e=>setError(e.message))}>{'Tải bản '+time(p.createdAt)}</button></p>)}{!points.length&&<p>Chưa có bản dự phòng.</p>}</section></div>;
}
