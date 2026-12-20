import React,{useEffect,useMemo,useState} from 'react';
import './branch-editor.css';
async function request(path,options={}){
 const r=await fetch(path,{credentials:'same-origin',cache:'no-store',...options});
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(data.error||'Không thực hiện được thao tác.');
 return data;
}
const send=(path,body)=>request(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
export function BranchGrantPanel({onManageAccounts}){
 const [data,setData]=useState(null),[member,setMember]=useState(''),[branch,setBranch]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [reload,setReload]=useState(0),[loading,setLoading]=useState(true);
 useEffect(()=>{const ac=new AbortController();setError('');setLoading(true);
  request('/api/admin/safety/branch-editors',{signal:ac.signal}).then(next=>{
   if(ac.signal.aborted)return;
   if(!Array.isArray(next.members)||!Array.isArray(next.branches)||!Array.isArray(next.grants))throw Error('Máy chủ trả về danh sách không hợp lệ.');
   setData(next);
   setMember(current=>next.members.some(u=>u.id===current)?current:'');
   setBranch(current=>next.branches.includes(current)?current:'');
  }).catch(e=>{if(!ac.signal.aborted){setData(null);setError(e.message);}})
   .finally(()=>{if(!ac.signal.aborted)setLoading(false);});
  return()=>ac.abort();
 },[reload]);
 async function change(userId,name,enabled){
  if(!window.confirm((enabled?'Cấp':'Thu hồi')+' quyền sửa hồ sơ thuộc '+name+'?'))return;
  setBusy(true);setError('');setNotice('');
  try{await send('/api/admin/safety/branch-editors',{userId,branch:name,enabled});
   setNotice(enabled?'Đã cấp quyền chỉnh sửa chi họ.':'Đã thu hồi quyền chỉnh sửa chi họ.');
   setReload(x=>x+1);
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 return <section className="sc-panel branch-admin" aria-label="Phân quyền chỉnh sửa theo chi họ">
  <h3>Ủy quyền cập nhật theo chi họ</h3>
  <p>Quản trị viên có thể giao một thành viên cập nhật <b>thông tin tiểu sử và liên lạc</b> của người thuộc chi đã chọn. Thành viên đó không thể đổi đời, chi, giới tính, cha mẹ, hôn phối, xóa hoặc nhập hàng loạt. Các quyền này được kiểm tra trực tiếp trên máy chủ, kể cả khi người dùng tự gửi yêu cầu API.</p>
  <p className="branch-warning">Đây là <b>phân quyền chỉnh sửa theo chi</b>, chưa phải phân quyền bảo mật xem dữ liệu theo chi. Thành viên vẫn có thể xem danh sách gia phả theo quyền hiện hành. Không sử dụng để lưu dữ liệu nhạy cảm cần giới hạn người xem.</p>
  {error&&<p role="alert" className="branch-error">{error}</p>}
  {notice&&<p role="status" className="branch-success">{notice}</p>}
  <p>Chỉ tài khoản đăng nhập có vai trò <b>Thành viên</b> và trạng thái <b>Đang hoạt động</b> mới được ủy quyền. Hồ sơ trên phả đồ không tự tạo tài khoản đăng nhập; quản trị viên đã có quyền sửa mọi chi.</p>
  <div className="branch-grant">
   <span>{loading?'Đang cập nhật danh sách…':data?`${data.members.length} tài khoản đủ điều kiện · ${data.branches.length} chi họ`:'Chưa tải được danh sách tài khoản'}</span>
   {onManageAccounts&&<button type="button" className="button subtle" onClick={onManageAccounts} disabled={busy}>Quản lý tài khoản</button>}
   <button type="button" className="button subtle" onClick={()=>setReload(x=>x+1)} disabled={busy||loading}>Tải lại danh sách</button>
  </div>
  {!data?(loading?<p role="status">Đang đọc quyền theo chi họ…</p>:null):<>
   {!data.members.length&&<p className="branch-warning" role="status"><b>Chưa có tài khoản đủ điều kiện.</b> Vào Quản lý tài khoản, tạo hoặc kiểm tra tài khoản của người phụ trách chi, chọn vai trò Thành viên và bảo đảm tài khoản đang hoạt động. Sau đó quay lại đây để cấp quyền.</p>}
   {!data.branches.length&&<p className="branch-warning" role="status">Chưa có chi họ trong hồ sơ gia phả. Hãy cập nhật chi cho hồ sơ trước.</p>}
   <div className="branch-form">
    <label>Tài khoản thành viên
     <select aria-label="Tài khoản thành viên" value={member} disabled={loading||busy||!data.members.length} onChange={e=>setMember(e.target.value)}>
      <option value="">{data.members.length?'Chọn thành viên':'Không có tài khoản đủ điều kiện'}</option>
      {data.members.map(u=><option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
     </select>
    </label>
    <label>Chi được ủy quyền
     <select value={branch} disabled={loading||busy||!data.branches.length} onChange={e=>setBranch(e.target.value)}>
      <option value="">Chọn chi họ đang có</option>
      {data.branches.map(b=><option key={b} value={b}>{b}</option>)}
     </select>
    </label>
    <button type="button" className="button primary" disabled={loading||busy||!member||!branch}
     onClick={()=>change(member,branch,true)}>Cấp quyền theo chi</button>
   </div>
   <h4>Quyền đã cấp</h4>
   {!data.grants.length&&<p>Chưa có người được ủy quyền theo chi.</p>}
   <div className="branch-grant-list">{data.grants.map(g=>
    <div className="branch-grant" key={g.userId+g.branch}>
     <span><b>{g.userName}</b><small>Chi: {g.branch}</small></span>
     <button type="button" className="button subtle" disabled={busy||loading}
      onClick={()=>change(g.userId,g.branch,false)}>Thu hồi quyền</button>
    </div>)}</div>
   {data.truncated&&<p className="branch-warning">Danh sách vượt giới hạn 1.000 quyền; cần dùng công cụ quản trị đầy đủ.</p>}
  </>}
 </section>;
}
const editFields=[['name','Họ tên'],['birth','Năm sinh'],['death','Năm mất'],['relation','Vai trò'],['address','Địa chỉ'],['bio','Tiểu sử']];
export function BranchMemberPanel({people=[],onChanged}){
 const [access,setAccess]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [personId,setPersonId]=useState(''),[values,setValues]=useState(null),[busy,setBusy]=useState(false);
 useEffect(()=>{let active=true;
  request('/api/branch-editor/access').then(x=>{if(active)setAccess(x);})
   .catch(e=>{if(active)setError(e.message);});
  return()=>{active=false;};
 },[]);
 const allowed=useMemo(()=>people.filter(p=>access?.branches.includes(p.branch)),[people,access]);
 const selected=allowed.find(p=>p.id===personId);
 function select(id){
  setPersonId(id);setError('');setNotice('');
  const p=allowed.find(item=>item.id===id);
  setValues(p?Object.fromEntries(editFields.map(([key])=>[key,String(p[key]||'')])):null);
 }
 async function save(e){
  e.preventDefault();
  if(!selected||!values)return;
  setBusy(true);setError('');setNotice('');
  try{
   const result=await request('/api/people/'+encodeURIComponent(selected.id),{
    method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({...values,recordVersion:selected.recordVersion})
   });
   setNotice('Đã cập nhật hồ sơ '+result.name+' trong phạm vi được ủy quyền.');
   await onChanged?.();
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 if(!access?.canEdit)return null;
 return <section className="card branch-member" aria-label="Chỉnh sửa hồ sơ chi họ được ủy quyền">
  <h3>Hồ sơ chi họ được ủy quyền</h3>
  <p>Bạn được chỉnh sửa thông tin trong: <b>{access.branches.join(', ')}</b>. Quan hệ cha mẹ, hôn phối và quyền các chi khác do quản trị viên quản lý.</p>
  {error&&<p className="branch-error" role="alert">{error}</p>}
  {notice&&<p className="branch-success" role="status">{notice}</p>}
  <label>Chọn hồ sơ thuộc chi
   <select aria-label="Chọn hồ sơ được ủy quyền" value={personId} onChange={e=>select(e.target.value)}>
    <option value="">Chọn thành viên</option>
    {allowed.map(p=><option key={p.id} value={p.id}>{p.name} – {p.branch}</option>)}
   </select>
  </label>
  {selected&&values&&<form onSubmit={save}>
   {editFields.map(([key,label])=><label key={key}>{label}
    {key==='bio'?<textarea rows={3} value={values[key]} onChange={e=>setValues(v=>({...v,[key]:e.target.value}))} maxLength={10000}/>:
     <input value={values[key]} onChange={e=>setValues(v=>({...v,[key]:e.target.value}))} maxLength={500}/>}
   </label>)}
   <button className="button primary" disabled={busy} type="submit">
    {busy?'Đang lưu…':'Lưu hồ sơ trong chi được ủy quyền'}
   </button>
  </form>}
 </section>;
}
