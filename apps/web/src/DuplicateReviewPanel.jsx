import React,{useEffect,useMemo,useState} from 'react';
import {findDuplicateProfiles} from './duplicates.mjs';
import './duplicate-review.css';
import {previewDuplicateImpact} from './duplicate-impact.mjs';
import {DuplicateBackupPanel} from './DuplicateBackupPanel.jsx';

const fieldNames={name:'Họ tên',gender:'Giới tính',generation:'Đời',relation:'Vai trò',birth:'Ngày sinh',death:'Ngày mất',branch:'Chi họ',address:'Địa chỉ',province:'Tỉnh/thành',bio:'Tiểu sử',photo:'Ảnh đại diện'};
const statusNames={not_duplicate:'Đã xác nhận là hai người khác nhau',needs_evidence:'Đang cần chứng cứ',reopen:'Chưa kết luận'};
const graphWarnings={
 graph_limit:'Vượt giới hạn kiểm tra; chưa thể đánh giá toàn bộ cây.',
 invalid_graph_reference:'Phả đồ có tham chiếu lỗi hoặc mã người không tồn tại.',
 missing_pair:'Không tìm thấy đủ hai hồ sơ trong phả đồ.',
 ancestor_descendant:'Hai hồ sơ có quan hệ tổ tiên/hậu duệ; nếu gộp sẽ gây vòng lặp.',
 pair_are_partners:'Hai hồ sơ có liên kết phối ngẫu với nhau.',
 legacy_multiple_spouses:'Gộp có thể làm mất phối ngẫu trong cấu trúc cũ.',
 different_parent_groups:'Hai hồ sơ có nhóm cha mẹ khác nhau, cần đối chiếu nguồn.'
};
const grades={high:'Cao',medium:'Trung bình',low:'Cần đối chiếu'};
const asText=(p)=>'Đời '+(p.generation||'?')+(p.branch?' · '+p.branch:'')+
 (p.birth?' · Sinh '+p.birth:' · Chưa rõ năm sinh');
const safeCsv=v=>{
 const s=String(v??'');
 const protectedValue=/^[\s]*[=+\-@]/.test(s)?"'"+s:s;
 return '"'+protectedValue.replace(/"/g,'""')+'"';
};
function DuplicateActions({pair,review,onSaved,people,onChanged}){
 const [keepId,setKeepId]=useState(pair.first.id);
 const [inventory,setInventory]=useState(null),[checking,setChecking]=useState(false),[inventoryError,setInventoryError]=useState('');
 async function checkInventory(){
  setChecking(true);setInventory(null);setInventoryError('');
  try{
   const response=await fetch('/api/admin/safety/duplicates/impact',{
    method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({keepId,otherId:keepId===pair.first.id?pair.second.id:pair.first.id,
     recordVersions:{[pair.first.id]:pair.first.recordVersion,[pair.second.id]:pair.second.recordVersion}})
   });
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'Không kiểm tra được dữ liệu máy chủ.');
   setInventory(data);
  }catch(e){setInventoryError(e.message);}finally{setChecking(false);}
 }
 const currentInventory=inventory?.records?.[0]?.id===keepId&&inventory.records.every(row=>
  row.version===(row.id===pair.first.id?pair.first.recordVersion:pair.second.recordVersion))?inventory:null;
 const impact=useMemo(()=>previewDuplicateImpact(people,keepId,keepId===pair.first.id?pair.second.id:pair.first.id),[people,keepId,pair]);
 const [note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const stale=review&&review.decision!=='reopen'&&
  (review.versions?.[pair.first.id]!==pair.first.recordVersion||
   review.versions?.[pair.second.id]!==pair.second.recordVersion);
 async function save(decision){
  if(note.trim().length<5)return setError('Cần ghi chú lý do ít nhất 5 ký tự.');
  setBusy(true);setError('');
  try{
   const response=await fetch('/api/admin/safety/duplicates/review',{
    method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({firstId:pair.first.id,secondId:pair.second.id,
     decision,note:note.trim(),recordVersions:{
      [pair.first.id]:pair.first.recordVersion,[pair.second.id]:pair.second.recordVersion
     }})
   });
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(data.error||'Không lưu được kết quả rà soát.');
   setNote('');await onSaved();
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 return <div className="dupes-actions">
  {review&&<p className={stale?'dupes-stale':'dupes-reviewed'}>
   <b>{statusNames[review.decision]}</b> · {review.actor} · {new Date(review.at).toLocaleDateString('vi-VN')}
   {review.note?' · '+review.note:''}{stale&&' · Hồ sơ đã thay đổi sau lần rà soát, cần kiểm tra lại.'}
  </p>}
  <details><summary>Xem trước ảnh hưởng nếu hợp nhất</summary>
   <label>Hồ sơ dự kiến giữ lại<select value={keepId} disabled={checking} onChange={e=>{setKeepId(e.target.value);setInventory(null);setInventoryError('');}}>
    {[pair.first,pair.second].map(p=><option key={p.id} value={p.id}>{p.name} · {p.id}</option>)}
   </select></label>
   <p>{impact.differences.length} trường thông tin khác nhau; {impact.refs.length} hồ sơ có liên kết cũ liên quan.</p>
   <p>Trường khác nhau: {impact.differences.map(k=>fieldNames[k]||k).join(", ")||"Không có"}.</p>
   {impact.refs.slice(0,30).map(p=><p key={p.id}>{p.name} · {p.links.join(", ")}</p>)}
   {impact.refs.length>30&&<p>Chỉ hiển thị 30 liên kết đầu.</p>}
   {impact.invalidParents>0&&<p role="alert">Có dữ liệu cha mẹ không đọc được.</p>}
   <button type="button" className="button subtle" disabled={checking} onClick={checkInventory}>{checking?'Đang kiểm tra…':'Kiểm tra tham chiếu trên máy chủ'}</button>
   {inventoryError&&<p role="alert" className="dupes-error">{inventoryError}</p>}
   {currentInventory&&<div role="status">
    {currentInventory.records.map((row,i)=><div key={row.id}>
     <strong>{i===0?'Hồ sơ giữ lại':'Hồ sơ nguồn'}</strong>
     <p>Tham chiếu phối ngẫu: {row.spouseReferences}; tham chiếu cha/mẹ: {row.parentReferences}; mục lịch sử: {row.historyEntries}.</p>
     <p>Phối ngẫu (liên kết mới): {row.v2Partnerships??'Chưa có bảng'}; nhóm cha/mẹ (liên kết mới): {row.v2ParentSets??'Chưa có bảng'}.</p>
     <p>Ảnh đại diện: {row.hasPhoto?'Có, cần bảo toàn':'Không có'}.</p>
    </div>)}
    {currentInventory.photoConflict&&<p className="dupes-warning">Dữ liệu hai ảnh đại diện khác nhau. Hãy lưu cả hai ảnh và đối chiếu trước khi chọn.</p>}
    <section aria-label="Quyền chỉnh sửa theo chi họ">
     <h4>Quyền chỉnh sửa theo chi họ</h4>
     {currentInventory.branchEditors?<React.Fragment>
      <p>Thành viên đang hoạt động được phân quyền ở cả hai hồ sơ: {currentInventory.branchEditors.shared}.</p>
      <p>Chỉ ở hồ sơ giữ lại: {currentInventory.branchEditors.keepOnly}. Chỉ ở hồ sơ nguồn: {currentInventory.branchEditors.sourceOnly}.</p>
      {(currentInventory.branchEditors.keepOnly>0||currentInventory.branchEditors.sourceOnly>0)&&
       <p className="dupes-warning">Nếu giữ chi của hồ sơ đích, người phụ trách chi này có thể sửa thông tin chuyển sang. Người chỉ phụ trách chi nguồn có thể mất quyền sửa.</p>}
      <small>Không tính quản trị viên. Hãy kiểm tra lại sau mỗi lần thay đổi phân quyền.</small>
     </React.Fragment>:<p>Chưa kiểm tra được quyền chỉnh sửa theo chi họ.</p>}
    </section>
    {currentInventory.differentBranch&&<p className="dupes-warning">Hai hồ sơ khác chi họ: cần kiểm tra quyền truy cập và nguồn gốc.</p>}
    {currentInventory.graph&&<section aria-label="Kiểm tra xung đột phả hệ">
     <h4>Kiểm tra xung đột phả hệ</h4>
     {currentInventory.graph.issues.length?<ul>{currentInventory.graph.issues.map(code=>
      <li key={code}>{graphWarnings[code]||code}</li>)}</ul>:
      <p>Không phát hiện các xung đột đã kiểm tra; không đồng nghĩa được phép gộp.</p>}
     <small>Kiểm tra thận trọng cả quan hệ chưa xác minh. {currentInventory.graph.checked?'Đã kiểm tra đồ thị trong giới hạn.':'Chưa kiểm tra đầy đủ đồ thị.'}</small>
    </section>}
    {currentInventory.invalidParentRecords>0&&<p role="alert">Có {currentInventory.invalidParentRecords} hồ sơ có dữ liệu cha mẹ lỗi.</p>}
    <small>Ảnh chụp kiểm tra tại phiên bản dữ liệu {currentInventory.revision??'chưa rõ'}; hãy kiểm tra lại nếu dữ liệu thay đổi.</small>
   </div>}
   {currentInventory?.mergeBlock&&<p className="dupes-warning">Chưa thể gộp. {currentInventory.mergeBlock}</p>}
   {currentInventory&&Number.isSafeInteger(currentInventory.revision)&&<DuplicateBackupPanel onChanged={onChanged}
    key={currentInventory.records.map(p=>p.id+':'+p.version).join('|')+':'+currentInventory.revision}
    inventory={currentInventory} recordVersions={{[pair.first.id]:pair.first.recordVersion,[pair.second.id]:pair.second.recordVersion}}/>}
   <p className="dupes-warning">Bản xem trước chỉ hỗ trợ đối chiếu. Chưa kiểm tra đầy đủ tài khoản, ảnh, tài liệu, quyền riêng tư và sao lưu. Chỉ gộp sau khi kiểm tra bản sao và xác nhận cùng một người.</p>
  </details>
  <label>Ghi chú căn cứ đối chiếu
   <textarea rows={2} maxLength={800} value={note}
    onChange={e=>setNote(e.target.value)}
    placeholder="Ví dụ: Hai người có cùng tên nhưng thuộc hai nhánh khác nhau, đối chiếu với sổ gia phả…"
    aria-label={'Ghi chú rà trùng '+pair.first.name}/>
  </label>
  {error&&<p className="dupes-error" role="alert">{error}</p>}
  <div className="dupes-action-row">
   <button type="button" className="button subtle" disabled={busy||note.trim().length<5}
    onClick={()=>save('needs_evidence')}>Đánh dấu cần chứng cứ</button>
   <button type="button" className="button subtle" disabled={busy||note.trim().length<5}
    onClick={()=>save('not_duplicate')}>Xác nhận không trùng</button>
   {review&&review.decision!=='reopen'&&<button type="button" className="button subtle"
    disabled={busy||note.trim().length<5} onClick={()=>save('reopen')}>Mở rà soát lại</button>}
  </div>
 </div>;
}
export function DuplicateReviewPanel({people=[],onOpen,onChanged}){
 const [reviews,setReviews]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [refresh,setRefresh]=useState(0),[filter,setFilter]=useState('unresolved'),[term,setTerm]=useState('');
 const [expanded,setExpanded]=useState(''),[page,setPage]=useState(1);
 const report=useMemo(()=>findDuplicateProfiles(people),[people]);
 useEffect(()=>{
  let alive=true;const ctl=new AbortController();setLoading(true);setError('');
  fetch('/api/admin/safety/duplicates/reviews',{credentials:'same-origin',cache:'no-store',signal:ctl.signal})
   .then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error||'Không đọc được nhật ký rà trùng.');return d;})
   .then(d=>{if(alive)setReviews(d.items||[]);})
   .catch(e=>{if(alive&&e.name!=='AbortError')setError(e.message);})
   .finally(()=>{if(alive)setLoading(false);});
  return()=>{alive=false;ctl.abort();};
 },[refresh]);
 const byId=useMemo(()=>new Map(reviews.map(r=>[r.id,r])),[reviews]);
 const pairs=useMemo(()=>report.pairs.filter(pair=>{
  const review=byId.get(pair.id);
  const stale=review&&review.decision!=='reopen'&&
   (review.versions?.[pair.first.id]!==pair.first.recordVersion||
    review.versions?.[pair.second.id]!==pair.second.recordVersion);
  const unresolved=!review||stale||review.decision==='reopen'||review.decision==='needs_evidence';
  if(filter==='unresolved'&&!unresolved)return false;
  if(filter==='not_duplicate'&&(!review||review.decision!=='not_duplicate'||stale))return false;
  if(term.trim()&&!String(pair.first.name+' '+pair.second.name+' '+
   pair.first.branch+' '+pair.second.branch).toLocaleLowerCase('vi')
    .includes(term.trim().toLocaleLowerCase('vi')))return false;
  return true;
 }),[report,byId,filter,term]);
 const display=pairs.slice((page-1)*30,page*30);
 function download(){
  const cols=[['Tên 1','Mã 1','Năm sinh 1','Tên 2','Mã 2','Năm sinh 2','Mức độ','Lý do','Quyết định']];
  for(const pair of pairs){
   const review=byId.get(pair.id);
   cols.push([pair.first.name,pair.first.id,pair.first.birth,pair.second.name,
    pair.second.id,pair.second.birth,grades[pair.grade],pair.reasons.join('; '),
    statusNames[review?.decision]||'Chưa rà soát']);
  }
  const content='\uFEFF'+cols.map(row=>row.map(safeCsv).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='ra-soat-ho-so-trung.csv';
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 return <section className="sc-panel dupes-panel" aria-label="Rà soát hồ sơ có thể trùng">
  <header className="dupes-header">
   <div><h3>Đối chiếu hồ sơ nghi trùng</h3>
    <p>Mỗi kết quả chỉ là <b>gợi ý để quản trị viên kiểm chứng</b>, không phải khẳng định hai người là một. Ghi chú và quyết định không sửa/xóa/gộp hồ sơ hoặc quan hệ.</p></div>
   <button className="button subtle" onClick={()=>setRefresh(n=>n+1)} disabled={loading}>Làm mới trạng thái</button>
  </header>
  {loading&&<p role="status">Đang đọc lịch sử rà soát…</p>}
  {error&&<p className="dupes-error" role="alert">{error}</p>}
  <p className="dupes-summary"><strong>{report.peopleScanned}</strong> người đã kiểm tra · <strong>{report.pairs.length}</strong> cặp cần đối chiếu trong bản quét.</p>
  {report.truncated&&<p className="dupes-warning" role="alert">Chỉ hiển thị tối đa 500 cặp để giữ trang ổn định; không coi đây là toàn bộ kết quả.</p>}
  <div className="dupes-toolbar">
   <label>Tìm theo tên hoặc chi họ<input type="search" value={term} onChange={e=>{setTerm(e.target.value);setPage(1);}}
    placeholder="Lọc tên hoặc chi họ" aria-label="Lọc hồ sơ trùng"/></label>
   <label>Trạng thái<select value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);}}>
    <option value="unresolved">Chưa kết luận / cần chứng cứ</option>
    <option value="not_duplicate">Đã xác nhận không trùng</option>
    <option value="all">Tất cả kết quả</option>
   </select></label>
   <button type="button" className="button subtle" onClick={download} disabled={!pairs.length}>Tải CSV đối chiếu</button>
  </div>
  {!display.length&&<p className="dupes-empty">Không có cặp hồ sơ phù hợp bộ lọc.</p>}
  <div className="dupes-list">{display.map(pair=>{
   const review=byId.get(pair.id);
   return <article key={pair.id} className="dupes-pair">
    <div className="dupes-pair-heading">
     <span className={'dupes-grade dupes-'+pair.grade}>Mức {grades[pair.grade]}</span>
     <div>{pair.reasons.map((reason,i)=><small key={i}>{reason}{i+1<pair.reasons.length?' · ':''}</small>)}</div>
    </div>
    <div className="dupes-people">{[pair.first,pair.second].map(p=>
     <div className="dupes-person" key={p.id}>
      <strong>{p.name}</strong><small>{asText(p)}</small>
      <button className="button subtle" type="button" onClick={()=>onOpen(p.id)}>Mở hồ sơ</button>
     </div>)}</div>
    <button type="button" className="button subtle" aria-expanded={expanded===pair.id}
     onClick={()=>setExpanded(current=>current===pair.id?'':pair.id)}>
      {expanded===pair.id?'Thu gọn phần đối chiếu':'Rà soát cặp hồ sơ'}
    </button>
    {expanded===pair.id&&<DuplicateActions onChanged={onChanged} key={pair.id+String(review?.at||'')} pair={pair}
     people={people} review={review} onSaved={async()=>setRefresh(n=>n+1)}/>}
   </article>;
  })}</div>
  {pairs.length>30&&<div className="dupes-pager">
   <button className="button subtle" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Trước</button>
   <span>Trang {page} / {Math.ceil(pairs.length/30)}</span>
   <button className="button subtle" disabled={page*30>=pairs.length}
    onClick={()=>setPage(p=>p+1)}>Sau</button>
  </div>}
  <p className="dupes-footnote">Để gộp, mở rà soát cặp hồ sơ, chọn hồ sơ giữ lại và kiểm tra tham chiếu. Nếu đã ghi quyết định, cần mở rà soát lại trước khi gộp.</p>
 </section>;
}
