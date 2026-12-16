import React,{useEffect,useRef,useState} from 'react';
import {TemporaryPasswordPanel} from './AccountSecurity.jsx';
import {foldName} from './data-quality.mjs';
import './admin-users.css';

const roles={member:'Thành viên',admin:'Quản trị viên'};
const statuses={active:'Đang hoạt động',disabled:'Đã khóa',trashed:'Thùng rác'};
const labels={create:'Thêm tài khoản',edit:'Sửa',trash:'Xóa',restore:'Khôi phục',
  lock:'Khóa',unlock:'Mở khóa','reset-password':'Cấp mật khẩu tạm'};
const icons={
 create:'M12 5v14M5 12h14',edit:'M4 16 16 4l4 4L8 20H4zM13 7l4 4',
 trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
 restore:'M4 4v6h6M4 10a9 9 0 1 1 1 7',lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
 unlock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0',
 'reset-password':'M14 10a5 5 0 1 1 1 1L6 20H3v-4l6-6'
};
function Action({action,open,disabled}){
 return <button type="button" className={'button '+(action==='create'?'primary':action==='trash'?'danger':'subtle')}
  title={labels[action]} disabled={disabled} onClick={()=>open(action)}>
  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[action]}/></svg>
  {labels[action]}
 </button>;
}
const options=items=>Object.entries(items).map(([id,label])=><option key={id} value={id}>{label}</option>);
const expired=[401,428];

async function request(suffix='',method='GET',data){
 const res=await fetch('/api/admin/users'+suffix,{method,credentials:'same-origin',cache:'no-store',
  ...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
 const result=res.status===204?null:await res.json().catch(()=>null);
 if(!res.ok)throw Object.assign(new Error(result?.error||'Không thể thực hiện thao tác.'),{status:res.status});
 if(res.status!==204&&!result)throw Error('Máy chủ chưa trả về dữ liệu. Hãy tải lại trang để kiểm tra.');
 return result;
}

export function AdminsPage({currentUserId,onNotice}){
 const [rows,setRows]=useState(null),[problem,setProblem]=useState(null);
 const [query,setQuery]=useState(''),[role,setRole]=useState(''),[status,setStatus]=useState('');
 const [modal,setModal]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [feedback,setFeedback]=useState(null);
 const dialog=useRef(null),sending=useRef(false);
 useEffect(()=>{
  let live=true;
  request().then(users=>{if(live)setRows(users)}).catch(e=>{if(live)setProblem(e)});
  return ()=>{live=false};
 },[]);
 useEffect(()=>{
  if(!modal)return;
  const el=dialog.current;
  el.showModal();
  return ()=>el.close();
 },[modal]);
 const close=()=>{if(!sending.current)setModal(null)};
 const show=(action,user)=>{setError('');setFeedback(null);setModal({action,user})};
 const {action,user}=modal||{};
 const creating=action==='create',editing=action==='edit',fields=creating||editing;
 const fixedEmail=editing&&(user.hasIdentity||!user.hasLocalPassword);
 const showProblem=e=>{setProblem(e);setRows(null);setModal(null)};
 const resetFilters=()=>{setStatus('');setRole('');setQuery('')};
 async function submit(event){
  event.preventDefault();
  if(sending.current)return;
  const values=Object.fromEntries(new FormData(event.currentTarget));
  if(fields){
   if(values.name.trim().length<2)return setError('Họ tên cần ít nhất 2 ký tự.');
   if(values.role==='admin'&&user?.role!=='admin'&&!window.confirm('Cấp quyền quản trị viên cho '+values.email+'?'))return;
   if(editing){
    const {name,email,role,status}=user;
    values.previous={name,email,role,status};
    if(name===values.name.trim()&&email===values.email.trim()&&role===values.role)return close();
   }
  }
  sending.current=true;setBusy(true);setError('');
  try{
   const suffix=creating?'':'/'+encodeURIComponent(user.id)+(editing||action==='lock'?'':'/'+action);
   const result=await request(suffix,editing?'PATCH':action==='lock'?'DELETE':'POST',fields?values:undefined);
   const {temporaryPassword,...saved}=result||{};
   if(creating){
    setRows(old=>[saved,...old]);resetFilters();
   }else{
    setRows(old=>old.map(item=>item.id!==user.id?item:action==='lock'?
     {...item,status:'disabled',canUnlock:item.hasLocalPassword||item.hasIdentity}:
     action==='reset-password'?{...item,mustChangePassword:true}:saved));
   }
   const message={create:'Đã tạo tài khoản.',edit:'Đã lưu thay đổi.',trash:'Đã chuyển tài khoản vào thùng rác.',
    restore:'Đã khôi phục. Tài khoản vẫn đang khóa.',lock:'Đã khóa tài khoản.',unlock:'Đã mở khóa.',
    'reset-password':'Đã cấp mật khẩu tạm.'}[action];
   if(action==='restore'){resetFilters();setStatus('disabled')}
   setFeedback({id:result?.id||user?.id,message});
   setModal(temporaryPassword?{action:'password',result}:null);
   if(!temporaryPassword)onNotice(message);
  }catch(e){
   if(expired.includes(e.status)||e.status===403)showProblem(e);
   else setError(e.message||'Không thể kết nối. Kiểm tra lại trước khi thử tiếp.');
  }finally{sending.current=false;setBusy(false)}
 }
 if(problem){
  const login=expired.includes(problem.status);
  return <section className="card admins-card" role="alert"><h2>{login?'Cần đăng nhập lại':'Không tải được tài khoản'}</h2>
   <p>{login?'Phiên đăng nhập không còn hợp lệ. Sau khi đăng nhập, hãy kiểm tra trạng thái trước khi thao tác lại.':problem.message}</p>
   <button className="button primary" onClick={()=>{
    if(login)history.replaceState(null,'',location.pathname+'#dang-nhap');
    location.reload();
   }}>{login?'Đăng nhập lại':'Tải lại trang'}</button></section>;
 }
 if(!rows)return <p role="status">Đang tải tài khoản…</p>;
 const terms=foldName(query).split(' ');
 const filtered=rows.filter(item=>(status?item.status===status:item.status!=='trashed')&&(!role||role===item.role)&&
  terms.every(term=>foldName(item.name+' '+item.email).includes(term)));
 const trash=rows.filter(item=>item.status==='trashed').length;
 return <section className="card admins-card">
  <div className="au-head">
   <div><strong>{filtered.length} tài khoản</strong>
    <button className="button subtle" aria-pressed={status==='trashed'} onClick={()=>{resetFilters();setStatus(status==='trashed'?'':'trashed')}}>
     {status==='trashed'?'Về danh sách':'Thùng rác ('+trash+')'}
    </button>
   </div>
   <Action action="create" open={show}/>
  </div>
  <div className="au-filters">
   <label>Tìm tài khoản<input type="search" placeholder="Họ tên hoặc email" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <label>Vai trò<select value={role} onChange={e=>setRole(e.target.value)}><option value="">Tất cả vai trò</option>{options(roles)}</select></label>
   <label>Trạng thái<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">Ngoài thùng rác</option>{options(statuses)}</select></label>
  </div>
  {status==='trashed'&&<p>Tài khoản trong thùng rác không thể đăng nhập. Khôi phục sẽ đưa tài khoản về trạng thái đã khóa.</p>}
  {!filtered.length?<p role="status">Không có tài khoản phù hợp. <button className="button subtle" onClick={resetFilters}>Xem danh sách</button></p>:
  <div className="responsive-table"><table><thead><tr><th>Tài khoản</th><th>Vai trò</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
   <tbody>{filtered.map(item=>{
    const active=item.status==='active',locked=item.status==='disabled';
    const actions=item.status==='trashed'?['restore']:['edit',...(active&&item.hasLocalPassword?['reset-password']:[]),
     ...(active?['lock']:item.canUnlock?['unlock']:[]),'trash'];
    return <tr key={item.id}>
     <td><strong>{item.name}</strong><small>{item.email}</small></td>
     <td><span className="account-caption">Vai trò</span>{roles[item.role]}</td>
     <td><span className={active?'account-active':''}>{statuses[item.status]}</span>
      <small>{item.lastLoginAt?'Đăng nhập gần nhất '+new Date(item.lastLoginAt).toLocaleString('vi-VN'):'Chưa ghi nhận đăng nhập'}</small>
      {locked&&!item.canUnlock&&<small>Chưa có phương thức đăng nhập hợp lệ để mở khóa.</small>}</td>
     <td>{item.id===currentUserId?<strong>Bạn đang đăng nhập</strong>:
      <div className="table-actions" role="group" aria-label={'Thao tác với '+item.email}>
       {actions.map(key=><Action key={key} action={key} open={value=>show(value,item)}/>)}
      </div>}
      {feedback?.id===item.id&&<small role="status">{feedback.message}</small>}</td>
    </tr>;
   })}</tbody>
  </table></div>}
  <details className="au-help"><summary>Quyền hạn và cách khôi phục</summary>
   <p>Quản trị viên quản lý hồ sơ, nội dung, tài khoản và xét duyệt. Thành viên có thể xem phả đồ và gửi bài chờ duyệt.</p>
   <p>Xóa chỉ đưa tài khoản đăng nhập vào thùng rác. Hồ sơ gia phả vẫn được giữ. Để cấp lại quyền truy cập, hãy khôi phục rồi mở khóa.</p>
  </details>
  {modal&&<dialog ref={dialog} className="au-dialog" aria-labelledby="au-title" onCancel={e=>{e.preventDefault();if(action!=='password')close()}}>
   {action==='password'?<><h2 id="au-title">Mật khẩu tạm</h2><TemporaryPasswordPanel result={modal.result} onClose={close}/></>:
   <form onSubmit={submit}>
    <h2 id="au-title">{editing?'Sửa tài khoản':labels[action]}</h2>
    {user&&<p className="au-target">{user.name} · {user.email}</p>}
    {fields?<><label>Họ tên<input name="name" required minLength={2} maxLength={120} defaultValue={user?.name}/></label>
     <label>Email<input name="email" required type={fixedEmail?'text':'email'} readOnly={fixedEmail} maxLength={254} defaultValue={user?.email}/></label>
     {fixedEmail&&<small>Email này được giữ nguyên để bảo vệ tài khoản liên kết hoặc chưa có mật khẩu nội bộ.</small>}
     <label>Vai trò<select name="role" defaultValue={user?.role||'member'}>{options(roles)}</select></label>
     <p>{creating?'Hệ thống sẽ cấp mật khẩu tạm, chỉ hiển thị một lần.':'Lưu thay đổi sẽ đăng xuất tài khoản này khỏi các thiết bị.'}</p>
    </>:<p>{{
     trash:'Chuyển tài khoản này vào thùng rác và ngừng quyền truy cập? Hồ sơ gia phả vẫn được giữ nguyên.',
     restore:'Khôi phục về danh sách đã khóa? Tài khoản chưa thể đăng nhập cho đến khi được mở khóa.',
     lock:'Khóa tài khoản và đăng xuất khỏi mọi thiết bị?',
     unlock:'Cho phép tài khoản đăng nhập lại với vai trò '+roles[user?.role]+'?',
     'reset-password':'Cấp mật khẩu tạm mới và đăng xuất tài khoản khỏi mọi thiết bị? Người dùng phải đổi mật khẩu khi đăng nhập.'
    }[action]}</p>}
    {error&&<div className="inline-error" role="alert">{error}</div>}
    <footer><button className="button subtle" type="button" onClick={close} disabled={busy}>Hủy</button>
     <button className={'button '+(action==='trash'?'danger':'primary')} disabled={busy} type="submit">
      {busy?'Đang lưu…':creating?'Tạo tài khoản':editing?'Lưu thay đổi':action==='trash'?'Chuyển vào thùng rác':labels[action]}
     </button></footer>
   </form>}
  </dialog>}
 </section>;
}
