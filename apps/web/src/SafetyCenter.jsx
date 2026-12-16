import React, { useEffect, useMemo, useRef, useState } from 'react';
import { previewLegacyRelationships } from './relationships-preview.mjs';
import { RelationshipManager } from './RelationshipManager.jsx';
import { DuplicateReviewPanel } from './DuplicateReviewPanel.jsx';
import { BranchGrantPanel } from './BranchEditor.jsx';
import { encryptArchive, decryptArchive, ENCRYPTED_FORMAT } from './backup-crypto.mjs';
import './safety-center.css';
const BASE='/api/admin/safety';
const labels={family_settings:'Cấu hình dòng họ',people:'Hồ sơ',events:'Sự kiện',posts:'Bài viết',albums:'Album',album_media:'Thông tin ảnh',media_payload:'Dữ liệu ảnh',discussions:'Chủ đề nội bộ',discussion_replies:'Phản hồi',contributions:'Câu chuyện gửi duyệt',public_messages:'Lời nhắn',contact_meta:'Xử lý lời nhắn',contact_files:'Tệp liên hệ',contact_directory:'Ban liên lạc',safety_trash:'Hồ sơ trong thùng rác'};
const fields={name:'Họ tên',gender:'Giới tính',generation:'Đời',relation:'Vai trò',birth:'Năm sinh',death:'Năm mất',spouse_id:'Phối ngẫu',parent_ids:'Cha/mẹ',branch:'Chi/nhánh',address:'Địa chỉ',province:'Tỉnh/thành',bio:'Tiểu sử',photo:'Ảnh'};
const date=s=>{const d=new Date(s);return Number.isNaN(d.getTime())?'Chưa ghi nhận':d.toLocaleString('vi-VN');};
async function api(path,options={}){const r=await fetch(BASE+path,{credentials:'same-origin',cache:'no-store',...options,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}});let data;try{data=await r.json();}catch{throw Error('Máy chủ trả về dữ liệu không hợp lệ.');}if(!r.ok)throw Error(data.error||'Không thực hiện được yêu cầu.');return data;}
const post=(path,data)=>api(path,{method:'POST',body:JSON.stringify(data)});
function saveFile(data,name){const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function Notices({error,success}){return <>{error&&<p className="sc-error" role="alert">{error}</p>}{success&&<p className="sc-success" role="status">{success}</p>}</>;}
function Counts({counts}){return <dl className="sc-counts">{Object.entries(counts||{}).map(([key,count])=><div key={key}><dt>{labels[key]||key}</dt><dd>{count}</dd></div>)}</dl>;}
function GoogleOAuthPanel(){
 const [status,setStatus]=useState(null),[error,setError]=useState(''),[reload,setReload]=useState(0);
 useEffect(()=>{
  const ctrl=new AbortController();setError('');
  fetch('/api/admin/auth/providers/status',{credentials:'same-origin',cache:'no-store',signal:ctrl.signal})
   .then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error||'Không kiểm tra được kết nối Google.');return data;})
   .then(setStatus).catch(e=>{if(e.name!=='AbortError')setError(e.message);});
  return()=>ctrl.abort();
 },[reload]);
 return <section className="sc-panel" aria-label="Trạng thái đăng ký bằng Google">
  <h3>Đăng ký và đăng nhập bằng Google</h3>
  <p>Trang công khai chỉ bật nút Google khi Worker có đủ cấu hình OAuth. Đây là thông tin kiểm tra dành riêng cho quản trị viên; không hiển thị mã ứng dụng hoặc khóa bí mật.</p>
  {error&&<p role="alert" className="sc-error">{error}</p>}
  {!status&&!error&&<p role="status">Đang kiểm tra cấu hình OAuth…</p>}
  {status&&<>
   <p role="status" className={status.google?.enabled?'sc-success':'sc-warning'}>
    {status.google?.enabled?'Google OAuth đã sẵn sàng trên Worker.':'Google OAuth chưa đủ cấu hình trên Worker.'}
   </p>
   {status.google?.missing?.length>0&&<>
    <p><strong>Các biến còn thiếu hoặc không khớp:</strong></p>
    <ul>{status.google.missing.map(key=><li key={key}><code>{key}</code></li>)}</ul>
   </>}
   <p><strong>Địa chỉ chuyển hướng cần khai báo tại Google Cloud:</strong></p>
   <p><code style={{overflowWrap:'anywhere'}}>{status.callbackUrl}</code></p>
   <p className="sc-note">Báo cáo chỉ xác nhận biến môi trường. Để hoạt động thực tế, OAuth client trong Google Cloud phải cho phép chính xác URI trên. Chỉ lưu GOOGLE_CLIENT_SECRET bằng Cloudflare Secret, không đưa vào GitHub.</p>
  </>}
  <button type="button" className="button subtle" onClick={()=>setReload(n=>n+1)}>Kiểm tra lại Google OAuth</button>
 </section>;
}
export function SafetyCenter({initial,onFamilyChanged,onOpenPerson,people=[]}){
 const [tab,setTab]=useState(initial?.tab||'backup'),[status,setStatus]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[tick,setTick]=useState(0);
 const refresh=()=>setTick(n=>n+1);
 useEffect(()=>{let alive=true;const controller=new AbortController();setLoading(true);setError('');(async()=>{for(let i=0;i<10;i++){const ready=await api('/init',{method:'POST',body:'{}',signal:controller.signal});if(ready.ready)break;if(i===9)throw Error('Chưa hoàn tất kiểm tra cấu trúc. Hãy nhấn Làm mới.');}const result=await api('/status',{signal:controller.signal});if(alive)setStatus(result);})().catch(e=>{if(alive&&e.name!=='AbortError')setError(e.message);}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;controller.abort();};},[tick]);
 const changed=async()=>{refresh();if(onFamilyChanged)await onFamilyChanged();};
 const open=id=>{if(onOpenPerson)onOpenPerson(id);else{const url=new URL(location.href);url.searchParams.set('member',id);location.assign(url);}};
 return <section className="card safety-center" aria-label="An toàn dữ liệu gia phả">
  <header className="sc-heading"><div><span className="eyebrow">GÌN GIỮ TƯ LIỆU</span><h2>An toàn dữ liệu</h2><p>Sao lưu, khôi phục có kiểm soát và rà soát hồ sơ. Không tự sửa dữ liệu lịch sử.</p></div><button className="button subtle" onClick={refresh} disabled={loading}>Làm mới</button></header>
  <Notices error={error}/>{loading&&<p role="status">Đang kiểm tra cấu trúc và lớp bảo vệ dữ liệu…</p>}
  {status&&<><div className="sc-summary"><div><strong>{status.activePeople}</strong><span>Hồ sơ hoạt động</span></div><div><strong>{status.archivedPeople}</strong><span>Trong thùng rác</span></div><div><strong>{status.restorePoints.length}</strong><span>Bản dự phòng nội bộ</span></div></div>
   <nav className="sc-tabs" aria-label="Các công cụ an toàn">{[...([['backup','Sao lưu & phục hồi'],['quality','Cần rà soát'],['duplicates','Hồ sơ nghi trùng'],['branches','Phân quyền chi họ'],['trash','Thùng rác'],['history','Lịch sử hồ sơ'],['google-auth','Đăng nhập Google']]),...(status.relationshipV2Stage?[['relationships',status.relationshipV2Mode==='demo'?'Quan hệ v2 (dữ liệu thử)':'Quan hệ v2 (staging)']]:[])].map(([key,label])=><button key={key} className={tab===key?'selected':''} aria-pressed={tab===key} onClick={()=>setTab(key)}>{label}</button>)}</nav>
   {tab==='backup'&&<ArchivePanel status={status} onChanged={changed}/>}
   {tab==='quality'&&<QualityPanel people={people} onOpen={open}/>}
    {tab==='duplicates'&&<DuplicateReviewPanel onChanged={changed} people={people} onOpen={open}/>}
    {tab==='branches'&&<BranchGrantPanel/>}
   {tab==='trash'&&<TrashPanel onChanged={changed}/>}
   {tab==='history'&&<HistoryPanel initialId={initial?.id} people={people} onChanged={changed} onOpen={open}/>}
    {tab==='google-auth'&&<GoogleOAuthPanel/>}
   {tab==='relationships'&&!status.relationshipV2Stage&&<p role="status">Chức năng xét duyệt quan hệ chưa được bật trong môi trường này.</p>}
   {tab==='relationships'&&status.relationshipV2Stage&&<RelationshipManager ready={status.relationshipV2Ready} demoMode={status.relationshipV2Mode==='demo'} onUpgraded={changed} people={people} onOpenPerson={open}/>}
  </>}
 </section>;
}
function ArchivePanel({status,onChanged}){
 const [password,setPassword]=useState(''),[key,setKey]=useState(''),[repeat,setRepeat]=useState(''),[source,setSource]=useState('current'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
 const [file,setFile]=useState(null),[unlock,setUnlock]=useState(''),[backup,setBackup]=useState(null),[preview,setPreview]=useState(null),[confirm,setConfirm]=useState(''),[accepted,setAccepted]=useState(false),[restorePassword,setRestorePassword]=useState(''),[restored,setRestored]=useState(false);
 const last=status.events.find(e=>e.kind==='archive-generated');
 async function exportArchive(e){e.preventDefault();if(busy)return;setBusy(true);setError('');setSuccess('');try{if(key.length<16||key!==repeat)throw Error('Hai mật khẩu bảo vệ phải giống nhau và có ít nhất 16 ký tự.');const result=await post('/export',{password,...(source!=='current'?{checkpointId:source}:{})});const envelope=await encryptArchive(result.backup,key);saveFile(envelope,'gia-pha-'+(source==='current'?'toan-bo-':'du-phong-')+new Date().toISOString().slice(0,10)+'.gpbackup');setSuccess('Đã chuẩn bị tệp sao lưu mã hóa. Hãy kiểm tra tệp trong thư mục tải về và cất mật khẩu bảo vệ ở nơi an toàn.');setPassword('');setKey('');setRepeat('');await onChanged();}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function inspect(e){e.preventDefault();if(busy||!file)return;setBusy(true);setError('');setSuccess('');setPreview(null);setBackup(null);setConfirm('');setAccepted(false);try{if(file.size>11000000)throw Error('Tệp vượt 11 MB mã hóa (8 MB dữ liệu gốc).');const value=JSON.parse(await file.text()),raw=value.format===ENCRYPTED_FORMAT?await decryptArchive(value,unlock):value;if(value.format!==ENCRYPTED_FORMAT&&value.format!=='giapha-d1-v1')throw Error('Chọn bản sao .gpbackup hoặc JSON gia phả cũ.');const p=await post('/restore',{backup:raw,preview:true});setBackup(raw);setPreview(p);setUnlock('');}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function restore(e){e.preventDefault();if(busy||!backup||!preview||!accepted||confirm!=='KHOI PHUC')return;setBusy(true);setError('');setSuccess('');try{await post('/restore',{backup,fingerprint:preview.fingerprint,revision:preview.revision,confirm:'RESTORE CONTENT',password:restorePassword});setSuccess('Đã khôi phục nội dung. Tài khoản, mật khẩu và phiên đăng nhập hiện có được giữ nguyên. Bản trước khi khôi phục đã được lưu dự phòng.');setPreview(null);setBackup(null);setRestorePassword('');setRestored(true);await onChanged();}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <div className="sc-panel"><Notices error={error} success={success}/>
  <p className="sc-muted">Lần tạo bản sao trên máy chủ: <strong>{last?date(last.created_at):'Chưa ghi nhận'}</strong>. Điều này không xác nhận tệp đã được lưu ở thiết bị của bạn.</p>
  <div className="sc-warning"><strong>Chưa bật sao lưu tự động ngoài hệ thống.</strong> Bản dự phòng nội bộ nằm cùng D1, không thay thế bản sao độc lập. Môi trường kiểm thử hiện dùng dữ liệu mô phỏng; chưa có website staging riêng. 2FA được quản lý theo từng tài khoản tại mục Bảo mật 2FA; quyền cập nhật theo chi có công cụ riêng, chưa phải quyền xem riêng tư.</div>
  <div className="sc-columns"><section><h3>Tạo bản sao mã hóa</h3><p>Bản toàn bộ gồm nội dung gia phả, ảnh, hòm thư, diễn đàn, tài khoản và lịch sử đang được hỗ trợ. Không sao lưu phiên đăng nhập và bộ đếm chống lạm dụng.</p><form onSubmit={exportArchive}><fieldset disabled={busy||!status.ready}>
   <label>Nguồn sao lưu<select aria-label="Nguồn sao lưu" value={source} onChange={e=>setSource(e.target.value)}><option value="current">Dữ liệu hiện tại</option>{status.restorePoints.map(p=><option key={p.id} value={p.id}>Dự phòng trước khôi phục · {date(p.created_at)}</option>)}</select></label>
   <label>Mật khẩu quản trị hiện tại<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required maxLength={200}/></label>
   <label>Mật khẩu bảo vệ bản sao<input type="password" autoComplete="new-password" value={key} onChange={e=>setKey(e.target.value)} required minLength={16} maxLength={200}/></label>
   <label>Nhập lại mật khẩu bảo vệ<input type="password" autoComplete="new-password" value={repeat} onChange={e=>setRepeat(e.target.value)} required minLength={16} maxLength={200}/></label>
   <small>Mật khẩu bảo vệ không gửi lên máy chủ. Mất mật khẩu này sẽ không mở được bản sao. Không đăng bản sao hoặc mật khẩu lên GitHub công khai.</small><button className="button primary" type="submit">{busy?'Đang xử lý…':'Tải bản sao mã hóa'}</button>
  </fieldset></form></section>
  <section><h3>Kiểm tra và khôi phục</h3><p>Tài khoản và mật khẩu trong tệp chỉ phục vụ lưu trữ độc lập; khôi phục trực tuyến <strong>không ghi đè tài khoản</strong>, yêu cầu gia nhập đang chờ hoặc nhật ký kiểm toán hiện có.</p><form onSubmit={inspect}><fieldset disabled={busy||!status.ready}>
   <label>Chọn bản sao<input type="file" accept=".gpbackup,.json,application/json" onChange={e=>{setFile(e.target.files?.[0]||null);setPreview(null);setBackup(null);setAccepted(false);setConfirm('');setRestored(false);}} required/></label>
   <label>Mật khẩu mở bản sao<input type="password" autoComplete="off" value={unlock} onChange={e=>setUnlock(e.target.value)} maxLength={200}/></label><small>Để trống khi nhập tệp JSON gia phả cũ. JSON cũ chỉ phục hồi phần gia phả, không ghi đè hòm thư.</small><button className="button subtle" type="submit" disabled={!file}>Kiểm tra bản sao</button>
  </fieldset></form>
  {preview&&<form className="sc-restore" onSubmit={restore}><h4>Phạm vi sắp thay thế</h4><Counts counts={preview.counts}/><p>{preview.warnings} cảnh báo cần rà soát; không tự sửa. Các phần không có trong bản sao được giữ nguyên, trừ trạng thái thùng rác khi nhập JSON gia phả cũ.</p><fieldset disabled={busy}>
   <label>Mật khẩu quản trị để khôi phục<input type="password" autoComplete="current-password" value={restorePassword} onChange={e=>setRestorePassword(e.target.value)} required maxLength={200}/></label>
   <label>Nhập KHOI PHUC để xác nhận<input value={confirm} onChange={e=>setConfirm(e.target.value)} autoComplete="off" required/></label>
   <label className="sc-check"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/> Tôi hiểu nội dung trong phạm vi trên sẽ bị thay thế và đã giữ một bản sao độc lập.</label>
   <p className="sc-muted">Máy chủ tự lưu bản nội dung hiện tại trong cùng giao dịch, giữ ba bản gần nhất. Nếu có lỗi hoặc dữ liệu thay đổi sau bước xem trước, thao tác bị hủy toàn bộ.</p>
   <button className="button danger" disabled={!accepted||confirm!=='KHOI PHUC'} type="submit">Khôi phục nội dung đã kiểm tra</button>
  </fieldset></form>}
  {restored&&<button className="button subtle" onClick={()=>location.reload()}>Tải lại dữ liệu sau khôi phục</button>}
  </section></div>
  <p className="sc-muted">Giới hạn bản sao trình duyệt: 8 MB dữ liệu gốc. Dữ liệu lớn hơn cần quy trình D1 SQL; hệ thống không xuất một tệp thiếu dữ liệu. Bản dự phòng nội bộ chỉ gồm nội dung, không có tài khoản.</p>
 </div>;
}
function QualityPanel({people,onOpen}){
 const relationships=useMemo(()=>previewLegacyRelationships(people),[people]);
 const [report,setReport]=useState(null),[error,setError]=useState(''),[filter,setFilter]=useState('all'),[search,setSearch]=useState(''),[tick,setTick]=useState(0);
 useEffect(()=>{const ctrl=new AbortController();api('/quality',{signal:ctrl.signal}).then(setReport).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>ctrl.abort();},[tick]);
 return <div className="sc-panel"><div className="sc-heading"><div><h3>Cần rà soát</h3><p>Chỉ đưa ra gợi ý; không tự gộp hồ sơ, sửa năm hoặc thay đổi cha mẹ.</p></div><button className="button subtle" onClick={()=>setTick(n=>n+1)}>Rà soát lại</button></div><Notices error={error}/>
  {report?<><p>{report.people} hồ sơ đã kiểm tra · <strong>{report.totals.error} lỗi cấu trúc</strong> · {report.totals.warning} cảnh báo · {report.totals.info} thông tin. Có {report.missingBirth} hồ sơ chưa ghi năm sinh.</p><section className="sc-warning" aria-label="Xem trước các quan hệ gia phả"><h4>Quan hệ gia phả — xem trước chỉ đọc</h4><p>Đang ghi nhận {relationships.summary.spousePairs} cặp phối ngẫu và {relationships.summary.parentLinks} liên kết cha/mẹ trong dữ liệu cũ. Tất cả liên kết cha/mẹ chưa được phân loại là ruột, nuôi hay giám hộ. Có {relationships.summary.warnings} cảnh báo cần xác minh; không tự thêm người, sửa quan hệ hoặc thay đổi cơ sở dữ liệu.</p>{relationships.warnings.slice(0,8).map((warning,index)=><div key={warning.code+index} className="sc-review sc-warning"><strong>{warning.message}</strong><div className="sc-actions">{warning.ids.filter(id=>people.some(person=>person.id===id)).map(id=><button key={id} className="button subtle" onClick={()=>onOpen(id)}>Mở hồ sơ {people.find(person=>person.id===id)?.name||id}</button>)}</div></div>)}{relationships.warnings.length>8&&<p>Hiển thị 8 cảnh báo quan hệ đầu tiên; {relationships.warnings.length-8} cảnh báo khác vẫn được giữ trong kết quả rà soát.</p>}</section><div className="sc-filters"><label>Mức độ<select aria-label="Mức độ" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Tất cả</option><option value="error">Lỗi cấu trúc</option><option value="warning">Cần xác minh</option><option value="info">Thông tin</option></select></label><label>Tìm hồ sơ<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Họ tên hoặc nội dung cảnh báo"/></label></div>
   {report.issues.filter(x=>(filter==='all'||x.severity===filter)&&[...x.names,x.message].join(' ').toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi'))).map(x=><article className={'sc-review sc-'+x.severity} key={x.key}><strong>{x.names.join(' · ')}</strong><p>{x.message}</p><div className="sc-actions">{x.ids.map((id,i)=><button className="button subtle" key={id} onClick={()=>onOpen(id)}>Mở {x.names[i]}</button>)}</div></article>)}
   {!report.total&&<p className="sc-success">Chưa phát hiện lỗi trong các quy tắc đang kiểm tra. Kết quả này không thay thế việc đối chiếu gia phả gốc.</p>}{report.truncated&&<p>Hiển thị 500 mục đầu. Tổng số vấn đề: {report.total}.</p>}
  </>:!error&&<p role="status">Đang rà soát…</p>}
 </div>;
}
function TrashPanel({onChanged}){
 const [rows,setRows]=useState([]),[error,setError]=useState(''),[success,setSuccess]=useState(''),[busy,setBusy]=useState(false),[tick,setTick]=useState(0);
 useEffect(()=>{const ctrl=new AbortController();api('/trash',{signal:ctrl.signal}).then(setRows).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>ctrl.abort();},[tick]);
 async function restore(r){if(busy||!window.confirm('Khôi phục hồ sơ '+r.name+' cùng các liên kết đã giữ?'))return;setBusy(true);setError('');try{await post('/trash/'+encodeURIComponent(r.person_id)+'/restore',{recordVersion:r.recordVersion});setSuccess('Đã khôi phục hồ sơ '+r.name+'.');setTick(n=>n+1);await onChanged();}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <div className="sc-panel"><h3>Thùng rác hồ sơ</h3><p>Hồ sơ chuyển vào đây được ẩn khỏi phả đồ, không xóa bản ghi hoặc liên kết gốc. Chưa bật xóa vĩnh viễn hay tự dọn thùng rác.</p><Notices error={error} success={success}/>{rows.map(r=><article className="sc-list-row" key={r.person_id}><div><strong>{r.name}</strong><small>{date(r.deleted_at)} · {r.actor_name}</small></div>{r.reason?.startsWith('merge:')?<UndoMerge row={r} onChanged={async()=>{setSuccess('Đã hoàn tác hợp nhất và khôi phục liên kết.');setTick(n=>n+1);await onChanged();}}/>:<button className="button subtle" disabled={busy} onClick={()=>restore(r)}>Khôi phục hồ sơ</button>}</article>)}{!rows.length&&!error&&<p>Thùng rác đang trống.</p>}</div>;
}
function HistoryPanel({initialId,people,onChanged,onOpen}){
 const [data,setData]=useState({items:[],page:1}),[person,setPerson]=useState(initialId||''),[page,setPage]=useState(1),[tick,setTick]=useState(0),[error,setError]=useState(''),[success,setSuccess]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{const ctrl=new AbortController();api('/history?'+new URLSearchParams({page:String(page),person}),{signal:ctrl.signal}).then(setData).catch(e=>{if(e.name!=='AbortError')setError(e.message);});return()=>ctrl.abort();},[page,person,tick]);
 async function undo(r){if(busy||!window.confirm('Hoàn tác lần sửa này của '+r.name+'? Hệ thống sẽ từ chối nếu hồ sơ đã có thay đổi khác.'))return;setBusy(true);setError('');try{await post('/history/'+encodeURIComponent(r.id)+'/undo',{confirm:'UNDO'});setSuccess('Đã hoàn tác lần sửa; lịch sử vẫn được giữ.');setTick(n=>n+1);await onChanged();}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <div className="sc-panel"><h3>Lịch sử hồ sơ</h3><p>Lưu các thay đổi từ khi bản nâng cấp này được đưa vào sử dụng. Không dựng lại hoặc giả định lịch sử trước đó.</p><label>Chọn hồ sơ<select aria-label="Chọn hồ sơ" value={person} onChange={e=>{setPerson(e.target.value);setPage(1);}}><option value="">Tất cả hồ sơ</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><Notices error={error} success={success}/>
  {data.items.map(r=><article className="sc-list-row" key={r.id}><div><strong>{r.name}</strong><small>{date(r.createdAt)} · {r.actor}</small><p>{({insert:'Thêm hồ sơ',update:'Sửa hồ sơ',delete:'Xóa bản ghi',trash:'Chuyển vào thùng rác'})[r.action]||r.action}: {r.fields.filter(k=>k!=='seq'&&k!=='id').map(k=>fields[k]||k).join(', ')||'Giữ nguyên nội dung gốc'}</p></div><div className="sc-actions"><button className="button subtle" onClick={()=>onOpen(r.personId)}>Mở hồ sơ</button>{r.action==='update'&&<button className="button subtle" disabled={busy} onClick={()=>undo(r)}>Hoàn tác lần sửa</button>}</div></article>)}
  {!data.items.length&&<p>Chưa có lịch sử ở trang này.</p>}<div className="sc-pagination"><button className="button subtle" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Trước</button><span>Trang {page}</span><button className="button subtle" disabled={data.items.length<25} onClick={()=>setPage(p=>p+1)}>Sau</button></div>
 </div>;
}

function UndoMerge({row,onChanged}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function undo(e){
  e.preventDefault();const form=e.currentTarget;
  if(busy||!window.confirm('Khôi phục hồ sơ '+row.name+' và trả lại các liên kết trước khi gộp?'))return;
  const mergeId=row.reason.slice(6);
  setBusy(true);setError('');
  try{
   await post('/duplicates/unmerge',{password:form.elements.admin.value,mergeId,confirm:'UNDO '+mergeId});
   await onChanged();
  }catch(e){setError(e.message);}finally{form.reset();setBusy(false);}
 }
 return <details><summary>Hoàn tác hợp nhất</summary>
  <form onSubmit={undo}>
   <label>Mật khẩu quản trị<input required type="password" name="admin" autoComplete="current-password" maxLength={200}/></label>
   <button className="button subtle" type="submit" disabled={busy}>Khôi phục hồ sơ và liên kết</button>
   <Notices error={error}/>
  </form>
 </details>;
}
