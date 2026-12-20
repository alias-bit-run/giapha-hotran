import React,{useEffect,useMemo,useState} from 'react';
import './relationship-manager.css';

const BASE='/api/admin/safety/relationships';
const TYPES={biological:'Cha/mẹ ruột',adoptive:'Cha/mẹ nuôi',guardian:'Người giám hộ',unspecified:'Chưa xác định'};
const STATES={proposed:'Chờ xác minh',confirmed:'Đã xác minh',disputed:'Có tranh chấp'};
const empty={type:'partnership',personA:'',personB:'',childId:'',parentA:'',parentB:'',
 kind:'biological',source:'',began:'',ended:''};
async function request(path='',options={}){
 const res=await fetch(BASE+path,{credentials:'same-origin',cache:'no-store',...options,
  headers:{...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}});
 const data=await res.json().catch(()=>({error:'Phản hồi máy chủ không hợp lệ.'}));
 if(!res.ok)throw Object.assign(Error(data.error||'Không thể thực hiện yêu cầu.'),{status:res.status});
 return data;
}
const post=(path,body)=>request(path,{method:'POST',body:JSON.stringify(body)});
const idName=(people,id)=>people.find(x=>x.id===id)?.name||id||'Chưa rõ';
function PersonSelect({people,value,onChange,label,required=false}){
 const [term,setTerm]=useState('');
 const available=useMemo(()=>{
  const needle=term.trim().toLocaleLowerCase('vi');
  const filtered=needle?people.filter(p=>(p.name+' '+(p.branch||'')).toLocaleLowerCase('vi').includes(needle)):people;
  return filtered.slice(0,100);
 },[people,term]);
 const selected=people.find(p=>p.id===value);
 return <div className="rm-person-select">
  <label>{label}
   <input aria-label={'Tìm '+label} value={term} onChange={e=>setTerm(e.target.value)} placeholder="Lọc họ tên hoặc chi họ"/>
  </label>
  <select aria-label={'Chọn '+label} value={value} required={required} onChange={e=>onChange(e.target.value)}>
   <option value="">— Chưa chọn —</option>
   {selected&&!available.some(p=>p.id===value)&&<option value={selected.id}>{selected.name}</option>}
   {available.map(p=><option value={p.id} key={p.id}>{p.name} · Đời {p.generation||'?'}{p.branch?' · '+p.branch:''}</option>)}
  </select>
  {term&&available.length===100&&<small>Hiển thị 100 kết quả đầu. Nhập thêm ký tự để thu hẹp.</small>}
 </div>;
}
function PersonCard({id,people,onOpen,caption}){
 return <div className="rm-person-card">
  <button type="button" onClick={()=>onOpen(id)}>{idName(people,id)}</button>
  {caption&&<small>{caption}</small>}
 </div>;
}
function Graph({people,onOpen,tick}){
 const [focus,setFocus]=useState(''),[links,setLinks]=useState(null),[graphError,setGraphError]=useState('');
 const home=focus||people[0]?.id||'';
 useEffect(()=>{
  if(!home){setLinks(null);return;}
  const controller=new AbortController();setLinks(null);setGraphError('');
  request('/person/'+encodeURIComponent(home),{signal:controller.signal}).then(setLinks)
    .catch(e=>{if(e.name!=='AbortError')setGraphError(e.message);});
  return()=>controller.abort();
 },[home,tick]);
 const partners=links?.partnerships||[];
 const parentSets=links?.parentSets||[];
 const parentLinks=parentSets.filter(x=>x.childId===home);
 const children=parentSets.filter(x=>x.parentA===home||x.parentB===home);
 return <section className="rm-family">
  <h3>Sơ đồ quan hệ theo một người</h3>
  <p className="rm-muted">Sơ đồ này phản ánh dữ liệu v2 trên staging, kể cả quan hệ đang chờ xác minh; chưa thay thế phả đồ chính thức.</p>
  <PersonSelect people={people} label="Thành viên trung tâm" value={home} onChange={setFocus}/>
  {graphError&&<p role="alert" className="sc-error">{graphError}</p>}
  {!links&&!graphError&&<p role="status" className="rm-muted">Đang tải các quan hệ của thành viên…</p>}
  {links?.truncated&&<p className="sc-warning">Thành viên có trên 200 liên kết; sơ đồ đang giới hạn danh sách. Không nên coi đây là toàn bộ phả hệ.</p>}
  <div className="rm-family-grid">
   <div className="rm-group"><h4>Cha/mẹ và người giám hộ</h4>
    {parentLinks.length?parentLinks.map(x=><div key={x.id} className="rm-set">
     <small>{TYPES[x.kind]} · {STATES[x.verification]}</small>
     <PersonCard id={x.parentA} people={people} onOpen={onOpen}/>
     {x.parentB&&<PersonCard id={x.parentB} people={people} onOpen={onOpen}/>}
    </div>):<p>Chưa có quan hệ v2 được khai báo.</p>}
   </div>
   <div className="rm-group rm-home"><h4>Thành viên đang xem</h4><PersonCard id={home} people={people} onOpen={onOpen}/></div>
   <div className="rm-group"><h4>Phối ngẫu</h4>
    {partners.length?partners.map(x=><div className="rm-set" key={x.id}><small>{STATES[x.verification]}</small>
     <PersonCard id={x.personA===home?x.personB:x.personA} people={people} onOpen={onOpen}/></div>)
    :<p>Chưa có quan hệ v2 được khai báo.</p>}
   </div>
   <div className="rm-group"><h4>Con và người được giám hộ</h4>
    {children.length?children.map(x=><div className="rm-set" key={x.id}><small>{TYPES[x.kind]} · {STATES[x.verification]}</small>
      <PersonCard id={x.childId} people={people} onOpen={onOpen}/></div>)
    :<p>Chưa có quan hệ v2 được khai báo.</p>}
   </div>
  </div>
 </section>;
}
function DemoUpgrade({onUpgraded}){
 const [preview,setPreview]=useState(null),[password,setPassword]=useState(''),
  [confirmation,setConfirmation]=useState(''),[error,setError]=useState(''),
  [busy,setBusy]=useState(false);
 useEffect(()=>{
  const ctrl=new AbortController();
  request('/demo-setup',{signal:ctrl.signal}).then(setPreview)
   .catch(e=>{if(e.name!=='AbortError')setError(e.message);});
  return()=>ctrl.abort();
 },[]);
 const upgrade=async e=>{
  e.preventDefault();if(!preview||busy)return;
  setBusy(true);setError('');
  try {
   await post('/demo-setup',{confirm:confirmation,password,revision:preview.revision,fingerprint:preview.fingerprint});
   setPassword('');setConfirmation('');
   onUpgraded?.();
  } catch(e) {
   setError(e.message);
   // Always force a fresh preview after any failed version/backup check.
   try{setPreview(await request('/demo-setup'));}catch{}
  } finally{setBusy(false);}
 };
 return <section className="rm-center" aria-label="Nâng cấp dữ liệu gia phả chạy thử">
  <div className="rm-intro"><span className="rm-stage">ĐÃ CHO PHÉP NÂNG CẤP DỮ LIỆU THỬ</span>
   <h3>Khởi tạo quan hệ gia phả v2</h3>
   <p>Dữ liệu hiện tại được xác nhận là dữ liệu chạy thử. Khi nâng cấp, hệ thống lưu điểm khôi phục nội dung cũ trước khi tạo các bảng quan hệ mới. Hồ sơ, tài khoản và phiên đăng nhập không bị xóa.</p>
   <p>Đây là bản sao dự phòng trong D1, <strong>chưa thay thế bản sao độc lập ngoài Cloudflare.</strong></p>
  </div>
  {error&&<p className="sc-error" role="alert">{error}</p>}
  {!preview?<p role="status">Đang kiểm tra dữ liệu thử và khả năng sao lưu…</p>:
   <><p>{preview.peopleCount} hồ sơ · {preview.summary.partnerships} cặp phối ngẫu · {preview.summary.parentSets} nhóm cha/mẹ dự kiến nhập · {preview.summary.reviewWarnings} cảnh báo cần xác minh.</p>
    <form className="rm-review" onSubmit={upgrade}><fieldset disabled={busy}>
     <p>Liên kết được nhập vào trạng thái <strong>Chờ xác minh</strong>. Hệ thống không tự xác định cha mẹ ruột/nuôi và không xóa hồ sơ cũ.</p>
     <label>Mật khẩu quản trị<input type="password" autoComplete="current-password" value={password} required maxLength={200} onChange={e=>setPassword(e.target.value)}/></label>
     <label>Gõ NANG CAP DU LIEU THU để xác nhận<input required autoComplete="off" value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label>
     <button className="button primary" disabled={!password||confirmation!=='NANG CAP DU LIEU THU'||busy} type="submit">Tạo bản khôi phục và nâng cấp D1 chạy thử</button>
    </fieldset></form>
   </>}
 </section>;
}
function RelationshipLabel({record:r,people}){
 const name=id=>idName(people,id);
 return <div><strong>{r.type==='partnership'?'Phối ngẫu':TYPES[r.kind]}</strong>
  <p>{r.type==='partnership'?name(r.personA)+' — '+name(r.personB):
   name(r.childId)+' ← '+name(r.parentA)+(r.parentB?' & '+name(r.parentB):' (cha/mẹ thứ hai chưa rõ)')}</p>
  <small>{STATES[r.verification]} · Nguồn: {r.source||'Chưa ghi'} · v{r.revision}</small>
 </div>;
}
function ReviewDialog({record,people,onCancel,onSaved}){
 const dialog=React.useRef(null);
 const [decision,setDecision]=useState('confirmed'),[source,setSource]=useState('');
 const [saving,setSaving]=useState(false),[failure,setFailure]=useState(null);
 const stale=failure?.status===409||failure?.status===404;
 React.useLayoutEffect(()=>{
  const node=dialog.current;
  node.showModal();
  return ()=>node.close();
 },[]);
 const submit=async event=>{
  event.preventDefault();
  if(saving||stale)return;
  const reviewSource=source.trim();
  if(reviewSource.length<3){
   setFailure(Error('Vui lòng nhập ít nhất 3 ký tự cho nguồn căn cứ.'));
   return;
  }
  const {id,type,revision}=record;
  setSaving(true);setFailure(null);
  try{
   const result=await post('/review',{id,type,revision,verification:decision,reviewSource});
   if(!result.saved||result.id!==id||result.type!==type||result.verification!==decision)
    throw Error('Chưa xác nhận được kết quả. Hãy tải lại danh sách để kiểm tra.');
   onSaved({...record,revision:result.revision,verification:decision,
    source:decision==='confirmed'?reviewSource:record.source});
  }catch(e){setFailure(e);setSaving(false);}
 };
 return <dialog className="rm-review-dialog" ref={dialog} aria-labelledby="rm-review-title"
   onCancel={e=>{e.preventDefault();if(!saving)onCancel(stale);}}>
  <form className="rm-review" onSubmit={submit}>
   <h3 id="rm-review-title" tabIndex={-1}>Xét duyệt quan hệ</h3>
   <RelationshipLabel record={record} people={people}/>
   <label>Quyết định<select disabled={saving||stale} value={decision} onChange={e=>setDecision(e.target.value)}>
    <option value="confirmed">Đã kiểm tra và xác minh</option>
    <option value="disputed">Có tranh chấp / chưa thống nhất</option>
   </select></label>
   <label>Nguồn căn cứ (tối thiểu 3 ký tự)
    <textarea rows={3} required maxLength={1500} disabled={saving||stale} value={source}
     placeholder="Ví dụ: Gia phả gốc, trang 12" onChange={e=>setSource(e.target.value)}/>
   </label>
   <small>Kiểm tra tư liệu trước khi ghi. Quyết định được lưu vào nhật ký và giữ nguyên hồ sơ cũ.</small>
   {failure&&<div className="sc-error" role="alert">{failure.message}</div>}
   <div className="sc-actions">
    {!stale&&<button className="button primary" type="submit" disabled={saving}>{saving?'Đang lưu…':'Ghi quyết định'}</button>}
    <button className="button subtle" type="button" disabled={saving} onClick={()=>onCancel(stale)}>{stale?'Tải lại danh sách':'Hủy'}</button>
   </div>
  </form>
 </dialog>;
}
export function RelationshipManager({people=[],ready,onOpenPerson,demoMode=false,onUpgraded}){
 const [state,setState]=useState(null),[preview,setPreview]=useState(null),[page,setPage]=useState(1);
 const [form,setForm]=useState(empty),[busy,setBusy]=useState(false),[review,setReview]=useState(null);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[tick,setTick]=useState(0);
 const openPerson=id=>onOpenPerson?.(id);
 useEffect(()=>{
  if(!ready)return;
  const controller=new AbortController();setError('');
  Promise.all([request('?page='+page,{signal:controller.signal}),request('/preview',{signal:controller.signal})])
   .then(([current,legacy])=>{setState(current);setPreview(legacy);})
   .catch(e=>{if(e.name!=='AbortError')setError(e.message);});
  return()=>controller.abort();
 },[ready,page,tick]);
 const set=(field,value)=>setForm(old=>({...old,[field]:value}));
 const save=async event=>{
  event.preventDefault();if(busy)return;
  setBusy(true);setError('');setNotice('');
  try{
   if(form.type==='partnership'&&form.personA===form.personB)throw Error('Hai người phối ngẫu phải khác nhau.');
   if(form.type==='parent_set'&&(form.childId===form.parentA||form.childId===form.parentB||form.parentA===form.parentB&&!!form.parentB))
    throw Error('Không thể khai báo chính mình hoặc hai cha/mẹ trùng nhau.');
   await post('',form);
   setNotice(demoMode?'Đã ghi đề xuất trên dữ liệu chạy thử, chờ xác minh nguồn.':'Đã ghi đề xuất trên staging, chờ xác minh nguồn.');
   setForm(empty);setTick(n=>n+1);
  }catch(e){setError(e.message);}finally{setBusy(false);}
 };
 const [lastSaved,setLastSaved]=useState(null);
 const reviewed=record=>{
  const field=record.type==='partnership'?'partnerships':'parentSets';
  const count=record.type==='partnership'?'pendingPartnerships':'pendingParentSets';
  setState(prev=>({...prev,[field]:prev[field].map(r=>r.id===record.id?record:r),
   summary:{...prev.summary,[count]:Math.max(0,prev.summary[count]-1)}}));
  setLastSaved(record);setNotice('');setReview(null);setTick(n=>n+1);
 };
 const all=useMemo(()=>[...(state?.partnerships||[]),...(state?.parentSets||[])], [state]);
 if(!ready&&demoMode)return <DemoUpgrade onUpgraded={onUpgraded}/>;
 if(!ready)return <section className="rm-center"><h3>Quản lý quan hệ v2</h3>
  <p role="status" className="sc-warning">Môi trường staging chưa có đầy đủ bảng quan hệ và bộ kiểm tra sao lưu. Chức năng ghi đang khóa, không có thao tác nào trên dữ liệu chính thức.</p></section>;
 return <section className="rm-center" aria-label="Quản lý quan hệ v2 trên staging">
  <div className="rm-intro"><span className="rm-stage">{demoMode?"DỮ LIỆU CHẠY THỬ ĐƯỢC PHÉP CẬP NHẬT":"CHỈ DÀNH CHO STAGING"}</span>
   <h3>Quan hệ gia phả thế hệ mới</h3><p className="rm-muted">Quản lý nhiều phối ngẫu, con chung/con riêng và cha mẹ ruột, nuôi, giám hộ. Chỉ lưu đề xuất vào bảng quan hệ v2; không xóa hồ sơ cũ hoặc cập nhật dữ liệu cha/mẹ chưa xác minh.</p></div>
  {error&&<p role="alert" className="sc-error">{error}</p>}{notice&&<p role="status" className="sc-success">{notice}</p>}
  {state&&<><dl className="rm-metrics">
   <div><dt>Cặp phối ngẫu</dt><dd>{state.summary.partnerships}</dd></div>
   <div><dt>Nhóm cha/mẹ</dt><dd>{state.summary.parentSets}</dd></div>
   <div><dt>Chờ xác minh</dt><dd>{state.summary.pendingPartnerships+state.summary.pendingParentSets}</dd></div>
  </dl>
  <section className="rm-section"><h3>Đề xuất quan hệ mới</h3>
   <form onSubmit={save} className="rm-form"><fieldset disabled={busy}>
    <label>Loại quan hệ<select value={form.type} onChange={e=>set('type',e.target.value)}>
      <option value="partnership">Phối ngẫu</option><option value="parent_set">Nhóm cha/mẹ và con</option>
    </select></label>
    {form.type==='partnership'?<div className="rm-grid">
     <PersonSelect people={people} value={form.personA} onChange={v=>set('personA',v)} label="Phối ngẫu thứ nhất" required/>
     <PersonSelect people={people} value={form.personB} onChange={v=>set('personB',v)} label="Phối ngẫu thứ hai" required/>
    </div>:<><PersonSelect people={people} value={form.childId} onChange={v=>set('childId',v)} label="Người con" required/>
     <div className="rm-grid"><PersonSelect people={people} value={form.parentA} onChange={v=>set('parentA',v)} label="Cha/mẹ đã xác định" required/>
      <PersonSelect people={people} value={form.parentB} onChange={v=>set('parentB',v)} label="Cha/mẹ thứ hai (có thể để trống)"/></div>
     <label>Loại quan hệ<select value={form.kind} onChange={e=>set('kind',e.target.value)}>
       {Object.entries(TYPES).map(([key,name])=><option key={key} value={key}>{name}</option>)}
      </select></label>
    </>}
    <label>Nguồn thông tin / tư liệu xác minh<textarea required maxLength={2000} rows={3}
      value={form.source} onChange={e=>set('source',e.target.value)}
      placeholder="Ghi tài liệu, người cung cấp hoặc ghi chú nguồn (chưa tự xác minh)"/></label>
    <div className="rm-grid">
     <label>Thời điểm bắt đầu (nếu biết)<input maxLength={120} value={form.began} onChange={e=>set('began',e.target.value)}/></label>
     <label>Thời điểm kết thúc (nếu biết)<input maxLength={120} value={form.ended} onChange={e=>set('ended',e.target.value)}/></label>
    </div>
    <button className="button primary" type="submit">Lưu đề xuất quan hệ</button>
   </fieldset></form>
  </section>
  <Graph people={people} onOpen={openPerson} tick={tick}/>
  <section className="rm-section"><h3>Danh sách và xét duyệt</h3>
   <p className="rm-muted">Các thay đổi được lưu vào nhật ký; chỉ xác minh hoặc đánh dấu tranh chấp cho đề xuất đang chờ. Không tự sửa quan hệ cũ.</p>
   {all.length?all.map(r=><article key={r.id} className="rm-record">
     <RelationshipLabel record={r} people={people}/>
     {r.verification==='proposed'&&<button type="button" className="button subtle" disabled={busy}
       onClick={()=>setReview(r)}>Xét duyệt</button>}
     {lastSaved?.id===r.id&&lastSaved.type===r.type&&lastSaved.revision===r.revision&&
      <span className="sc-success" role="status">Đã lưu · {STATES[r.verification]}</span>}
    </article>):<p>Chưa có quan hệ v2 được ghi trên staging.</p>}
   <div className="sc-pagination">
    <button type="button" className="button subtle" disabled={page===1} onClick={()=>setPage(n=>n-1)}>Trang trước</button>
    <span>Trang {page}</span>
    <button type="button" className="button subtle" disabled={!state.hasMorePartnerships&&!state.hasMoreParentSets} onClick={()=>setPage(n=>n+1)}>Trang sau</button>
   </div>
   {review&&<ReviewDialog record={review} people={people} onSaved={reviewed}
     onCancel={reload=>{setReview(null);if(reload)setTick(n=>n+1);}}/>}
  </section>
  <section className="rm-section"><h3>Đối chiếu dữ liệu cũ (chỉ đọc)</h3>
   {preview?<p>Đang có {preview.summary.partnerships} cặp phối ngẫu và {preview.summary.parentSets} nhóm cha/mẹ hợp lệ có thể đưa sang trạng thái đề xuất. {preview.summary.reviewWarnings} cảnh báo cần đối chiếu. Không tự suy diễn cha mẹ ruột, nuôi hoặc giám hộ.</p>:<p>Chưa lấy được báo cáo dữ liệu cũ.</p>}
   <p className="rm-muted">Việc chuyển hàng loạt phải đi qua quy trình sao lưu và đối chiếu D1 staging riêng; sau khi được xác nhận, dữ liệu thử có thể được nhập vào v2 từ bản sao phục hồi.</p>
  </section>
  </>}
 </section>;
}
