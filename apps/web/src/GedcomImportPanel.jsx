import React,{useRef,useState} from 'react';
import {inspectGedcom} from './gedcom-import.mjs';
import './gedcom-import.css';

const bytes=1024*1024;
export function GedcomImportPanel({existingPeople=[],onImported}){
 const fileRef=useRef(null);
 const [plan,setPlan]=useState(null),[review,setReview]=useState(null),
  [error,setError]=useState(''),[busy,setBusy]=useState(false),
  [accepted,setAccepted]=useState(false),[complete,setComplete]=useState(null);
 async function fetchPlan(url,payload){
  const response=await fetch(url,{method:'POST',credentials:'same-origin',
   headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(result.error||'Máy chủ không thể kiểm tra GEDCOM.');
  return result;
 }
 async function pick(event){
  const file=event.target.files?.[0];
  setPlan(null);setReview(null);setComplete(null);setAccepted(false);setError('');
  if(!file)return;
  setBusy(true);
  try{
   if(file.size>bytes)throw Error('GEDCOM vượt 1 MB; vui lòng chia thành nhiều tệp.');
   const parsed=inspectGedcom((await file.text()).replace(/^\uFEFF/,''),existingPeople);
   const payload={people:parsed.people,relationships:parsed.relationships};
   const preview=await fetchPlan('/api/admin/safety/gedcom/preview',{plan:payload});
   setPlan(parsed);setReview(preview);
  }catch(e){setError(e.message);}
  finally{setBusy(false);event.target.value='';}
 }
 async function commit(){
  if(!plan||!review||!review.canImport||!accepted)return;
  if(!window.confirm('Bạn xác nhận NHẬP '+plan.people.length+
    ' hồ sơ mới từ GEDCOM? Các hồ sơ đang có sẽ không bị sửa, xóa hoặc gộp.'))return;
  setBusy(true);setError('');
  try{
   const result=await fetchPlan('/api/admin/safety/gedcom/import',{
    plan:{people:plan.people,relationships:plan.relationships},
    revision:review.revision,fingerprint:review.fingerprint,confirm:'IMPORT GEDCOM'
   });
   setComplete(result);setPlan(null);setReview(null);setAccepted(false);
   await onImported?.(result);
  }catch(e){
   setError(e.message);
   // Any stale revision requires a new server-side review, never re-submit.
   setReview(null);setAccepted(false);
  }finally{setBusy(false);}
 }
 const matches=review?.duplicates||plan?.duplicateMatches||[];
 return <section className="gedimport card" aria-label="Nhập GEDCOM có đối chiếu hồ sơ trùng">
  <div className="gedimport-intro">
   <span className="eyebrow">NHẬP DỮ LIỆU PHẢ HỆ</span>
   <h2>GEDCOM – xem trước, đối chiếu và xác nhận</h2>
   <p>Đọc tệp .ged theo chuẩn GEDCOM 5.5/5.5.1, kiểm tra người và quan hệ trước khi ghi. Không sửa hoặc gộp hồ sơ đang tồn tại. Tối đa 150 người, 250 gia đình và 1 MB mỗi lần.</p>
  </div>
  <label className="gedimport-file">Chọn tệp GEDCOM (.ged)
   <input ref={fileRef} type="file" accept=".ged,.gedcom,text/plain" onChange={pick}
    disabled={busy} aria-label="Chọn tệp GEDCOM"/>
  </label>
  {busy&&<p role="status" className="gedimport-info">Đang kiểm tra dữ liệu GEDCOM…</p>}
  {error&&<p className="gedimport-danger" role="alert">{error}</p>}
  {complete&&<p className="gedimport-success" role="status">Đã nhập {complete.imported} hồ sơ mới, {complete.relationships} liên kết. Không thay đổi hồ sơ cũ hoặc tài khoản. {complete.proposedV2?'Quan hệ mới đã chuyển vào hàng chờ xác minh v2.':'Quan hệ cha mẹ/phối ngẫu đơn giản được lưu vào liên kết cũ và cần đối chiếu.'}</p>}
  {plan&&review&&<div className="gedimport-preview">
   <h3>Xem trước kế hoạch nhập</h3>
   <div className="gedimport-stats">
    <span><strong>{review.counts.people}</strong> người</span>
    <span><strong>{plan.summary.families}</strong> gia đình</span>
    <span><strong>{plan.summary.partnerships}</strong> cặp phối ngẫu</span>
    <span><strong>{plan.summary.parentSets}</strong> nhóm cha mẹ/con</span>
   </div>
   <p className={review.canImport?'gedimport-info':'gedimport-danger'} role="status">{review.rationale}</p>
   {review.requiresV2&&<p className="gedimport-info">Tệp này có quan hệ phức tạp. Trạng thái mô hình v2: <strong>{review.v2Ready?'Có thể lưu dưới dạng đề xuất chờ xét duyệt':'Chưa sẵn sàng, không được phép nhập thiếu quan hệ'}</strong>.</p>}
   {matches.length>0&&<section className="gedimport-matches">
    <h4><span aria-hidden="true">⚠</span> {matches.length} trường hợp có khả năng trùng</h4>
    <p>Hệ thống không tự coi hai hồ sơ cùng tên là cùng một người; các kết quả này phải đối chiếu thủ công. Không có thao tác tự gộp.</p>
    <div className="gedimport-match-list">
     {matches.slice(0,30).map((m,i)=><div key={m.ref+'-'+i}>
      <strong>{m.name}</strong> <span>↔ {m.matchName}</span>
      <small>{m.reason==='same-name-birth'?'Trùng tên và năm sinh':m.reason==='duplicated-in-file'?'Có hồ sơ tương tự trong tệp':'Tên trùng, thiếu năm sinh để phân biệt'}</small>
     </div>)}
    </div>
   </section>}
   {plan.warnings.length>0&&<section className="gedimport-warnings">
    <h4>Cần kiểm tra thêm</h4>
    <ul>{plan.warnings.slice(0,15).map((w,i)=><li key={i}>{w}</li>)}</ul>
   </section>}
   <div className="gedimport-table-wrap"><table><thead><tr><th>Mã GEDCOM</th><th>Họ tên</th><th>Đời dự kiến</th><th>Năm sinh</th><th>Năm mất</th></tr></thead>
    <tbody>{plan.people.slice(0,30).map(p=><tr key={p.ref}><td>{p.ref}</td><td>{p.name}</td><td>{p.generation}</td><td>{p.birth||'—'}</td><td>{p.death||'—'}</td></tr>)}</tbody>
   </table></div>
   {plan.people.length>30&&<small>Đang hiển thị 30 hồ sơ đầu trong bản xem trước.</small>}
   <label className="gedimport-confirm">
    <input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}
      disabled={!review.canImport||busy}/>
    Tôi đã kiểm tra danh sách, dữ liệu trùng và các quan hệ. Tôi đồng ý chỉ thêm hồ sơ mới, không ghi đè dữ liệu hiện tại.
   </label>
   <button className="button primary" type="button" disabled={!accepted||!review.canImport||busy}
    onClick={commit}>{busy?'Đang nhập…':'Xác nhận nhập '+plan.people.length+' hồ sơ'}</button>
  </div>}
  <p className="gedimport-footnote">Tệp có giới tính chưa rõ, vòng lặp phả hệ hoặc cấu trúc GEDCOM chưa hỗ trợ sẽ bị từ chối, không đoán dữ liệu. Các hồ sơ có khả năng trùng phải được giải quyết bằng công cụ rà soát riêng trước khi nhập.</p>
 </section>;
}
