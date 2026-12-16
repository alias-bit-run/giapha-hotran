import {isProvinceKey} from '../apps/api/src/provinces.js';
import {mapPerson,mapEvent,mapPostSummary,mapSettings} from './maps.mjs';
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const rand=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const enc=new TextEncoder();
async function digest(s){return hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));}
async function hash(p,s=rand()){const k=await crypto.subtle.importKey('raw',enc.encode(p),'PBKDF2',false,['deriveBits']);return `pbkdf2:${s}:${hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(s),iterations:100000,hash:'SHA-256'},k,256))}`;}
function equal(a,b){if(a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;}
const validImage=v=>{if(v==='')return true;if(typeof v!=='string'||v.length>700000)return false;const m=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(v);if(!m)return false;try{return validBytes(m[1],Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0)));}catch{return false;}};
const validBytes=(mime,b)=>b.length>12&&({jpeg:()=>b[0]===255&&b[1]===216&&b[2]===255,png:()=>[137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x),webp:()=>String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP'}[mime]?.()||false);
class RequestError extends Error { constructor(message,status){super(message);this.status=status;} }
const headers={'Permissions-Policy':'camera=(), microphone=(), geolocation=()', 'Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'};
const json=(v,status=200,h={})=>Response.json(v,{status,headers:{...headers,...h}});
const error=(s,status)=>json({error:s},status);
const cookie=t=>`family_session=${t}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${t?28800:0}`;
// Only generated temporary passwords may be padded by clipboard whitespace.
const enteredPassword=(user,value)=>user?.must_change_password && typeof value==='string' && /^[a-f0-9]{24}$/.test(value.trim()) ? value.trim() : value;
const pub=u=>({id:u.id,name:u.name,email:u.email,role:u.role,mustChangePassword:!!u.must_change_password});
const post=r=>({...mapPostSummary(r),coverUrl:r.has_cover?`/api/posts/${encodeURIComponent(r.id)}/cover`:''});
const postCols="id,title,category,date,status,excerpt,updated_at,(cover_image <> '') AS has_cover";
export default {async fetch(req,env){try{
 const url=new URL(req.url), p=url.pathname, method=req.method;
 if(!p.startsWith('/api/')){const asset=await env.ASSETS.fetch(req);const h=new Headers(asset.headers);for(const [k,v] of Object.entries(headers))if(k!=='Cache-Control')h.set(k,v);return new Response(asset.body,{status:asset.status,statusText:asset.statusText,headers:h});}
 const db=env.DB, stmt=(s,...a)=>db.prepare(s).bind(...a), one=(s,...a)=>stmt(s,...a).first(), all=async(s,...a)=>(await stmt(s,...a).all()).results, run=(s,...a)=>stmt(s,...a).run();
 if(!['GET','HEAD'].includes(method)&&req.headers.get('Origin')!==url.origin)return error('Yêu cầu khác nguồn.',403);
 const raw=(req.headers.get('Cookie')||'').match(/(?:^|;\s*)family_session=([a-f0-9]{64})(?:;|$)/)?.[1];
 const token=raw?await digest(raw):'';
 const user=token?await one("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires_at>? AND u.status='active'",token,Date.now()):null;
 const active=async()=>!!(await one("SELECT id FROM users WHERE role='admin' AND status='active' LIMIT 1"));
 const settings=async()=>mapSettings(await one('SELECT * FROM family_settings LIMIT 1'));
 const posts=async(draft=false)=>(await all(`SELECT ${postCols} FROM posts ${draft?'':"WHERE status='Đã đăng'"} ORDER BY seq DESC`)).map(post);
 const events=async()=>(await all('SELECT * FROM events ORDER BY seq')).map(mapEvent);
 const body=async(max=16000)=>{if(Number(req.headers.get('Content-Length'))>max)throw new RequestError('Yêu cầu quá lớn.',413);const reader=req.body?.getReader();if(!reader)throw new RequestError('Thiếu dữ liệu JSON.',400);let size=0,t='';const decoder=new TextDecoder('utf-8',{fatal:true});try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw new RequestError('Yêu cầu quá lớn.',413);}t+=decoder.decode(value,{stream:true});}t+=decoder.decode();const b=JSON.parse(t);if(!b||typeof b!=='object'||Array.isArray(b))throw new Error('invalid object');return b;}catch(e){if(e instanceof RequestError)throw e;throw new RequestError('JSON không hợp lệ.',400);}finally{reader.releaseLock();}};
 const limit=async(bucket,key,max)=>{const now=Date.now();const r=await one('INSERT INTO rate_limits(bucket,key,count,expires_at) VALUES(?,?,1,?) ON CONFLICT(bucket,key) DO UPDATE SET count=CASE WHEN expires_at<=? THEN 1 ELSE count+1 END, expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING count,expires_at',bucket,key,now+900000,now,now);return r.count<=max?r.expires_at:null;};
 const login=async(u)=>{const t=rand();await run('DELETE FROM sessions WHERE expires_at<=?',Date.now());await run('INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,?)',await digest(t),u.id,Date.now()+28800000);await run('UPDATE users SET last_login_at=? WHERE id=?',new Date().toISOString(),u.id);return json({user:pub(u)},200,{'Set-Cookie':cookie(t)});};
 if(method==='GET'&&p==='/api/health'){const required=['family_settings','people','events','posts','users','sessions','membership_requests','contributions','public_messages','discussions','discussion_replies','albums','activity_logs','rate_limits','album_media','media_payload'];const present=new Set((await all("SELECT name FROM sqlite_master WHERE type='table'")).map(r=>r.name));if(required.some(t=>!present.has(t)))return json({status:'not_ready',storage:'d1',edition:'phase-6.0'},503);return json({status:'ok',storage:'d1',edition:'phase-6.0'});}
 if(method==='GET'&&p==='/api/auth/status')return json({bootstrapRequired:!(await active()),bootstrapEnabled:!!env.ADMIN_BOOTSTRAP_TOKEN,bootstrapTokenRequired:true,user:user?pub(user):null});
 if(method==='POST'&&['/api/auth/bootstrap','/api/auth/login'].includes(p)){
  const ip=req.headers.get('CF-Connecting-IP')||'unknown';const ipWindow=await limit('cloud-auth-ip',ip,10);if(!ipWindow)return error('Thử lại sau 15 phút.',429);
  const b=await body(), email=String(b.email||'').trim().toLowerCase(), password=String(b.password||'');
  if(password.length>200||email.length>254)return error('Thông tin không hợp lệ.',400);
  if(p.endsWith('/bootstrap')){if(!env.ADMIN_BOOTSTRAP_TOKEN||env.ADMIN_BOOTSTRAP_TOKEN.length<32||!equal(String(b.bootstrapToken||''),env.ADMIN_BOOTSTRAP_TOKEN))return error('Mã khởi tạo không đúng.',403);
   if(password.length<12||!/^\S+@\S+\.\S+$/.test(email)||String(b.name||'').trim().length<2)return error('Email hợp lệ và mật khẩu ít nhất 12 ký tự.',400);
   const id=crypto.randomUUID(), name=String(b.name).trim().slice(0,120), ph=await hash(password);
   const r=await run("INSERT INTO users(id,name,email,password_hash,role,status,created_at) SELECT ?,?,?,?,'admin','active',? WHERE NOT EXISTS(SELECT 1 FROM users WHERE role='admin' AND status='active') AND NOT EXISTS(SELECT 1 FROM users WHERE email=?)",id,name,email,ph,new Date().toISOString(),email);
   if(!r.meta.changes)return error('Đã có quản trị viên hoặc email đã tồn tại.',409);return login(await one('SELECT * FROM users WHERE id=?',id));
  }
  const emailWindow=await limit('cloud-auth-email',email,20);if(!emailWindow)return error('Thử lại sau 15 phút.',429);
  const u=await one('SELECT * FROM users WHERE email=?',email), saved=u?.password_hash||'', parts=saved.split(':');
  const computed=await hash(enteredPassword(u,password),parts[0]==='pbkdf2'?parts[1]:'dummy');
  if(!u||u.status!=='active'||!equal(saved,computed))return error('Email hoặc mật khẩu không đúng.',401);
  // Return only this successful attempt, preserving concurrent failures.
  const release=(bucket,key,expiry)=>stmt('UPDATE rate_limits SET count=count-1 WHERE bucket=? AND key=? AND expires_at=? AND count>0',bucket,key,expiry);
  await db.batch([release('cloud-auth-ip',ip,ipWindow),release('cloud-auth-email',email,emailWindow)]);
  return login(u);
 }
 if(method==='POST'&&p==='/api/auth/logout'){if(token)await run('DELETE FROM sessions WHERE token=?',token);return new Response(null,{status:204,headers:{...headers,'Set-Cookie':cookie('')}});}
 if(method==='GET'&&p==='/api/public'){const {id,customDomain,...s}=await settings();return json({...s,posts:await posts(),events:(await events()).filter(e=>e.public)});}
 const pm=p.match(/^\/api\/(public\/)?posts\/([^/]+)(\/cover)?$/);
 if(method==='GET'&&pm){const r=await one(`SELECT ${postCols},content,cover_image FROM posts WHERE id=?`,decodeURIComponent(pm[2]));if(!r||(r.status!=='Đã đăng'&&(!user||user.role!=='admin'||pm[1])))return error('Không tìm thấy.',404);if(pm[3]){const m=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(r.cover_image||'');if(!m)return error('Không có ảnh.',404);return new Response(Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0)),{headers:{...headers,'Content-Type':`image/${m[1]}`}});}if(!pm[1]&&!user)return error('Vui lòng đăng nhập.',401);return json({...post(r),content:r.content});}
 const text=(v,max,min=1)=>typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max?v.trim():null;
 const auditStmt=(actor,action)=>stmt('INSERT INTO activity_logs(id,actor,action,created_at) VALUES(?,?,?,?)',crypto.randomUUID(),actor,action,new Date().toISOString());
 if(method==='POST'&&['/api/auth/membership-requests','/api/public/contact'].includes(p)){
  const join=p.includes('membership'), ip=req.headers.get('CF-Connecting-IP')||'unknown';
  if(!await limit(join?'membership':'contact',ip,join?5:8))return error('Thử lại sau.',429);
  const b=await body(),name=text(b.name,120,2),email=text(b.email,254)?.toLowerCase(),id=crypto.randomUUID(),now=new Date().toISOString();
  if(!name||!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return error('Thông tin không hợp lệ.',400);
  if(join){
   if(typeof b.password!=='string'||b.password.length<12||b.password.length>200)return error('Mật khẩu không hợp lệ.',400);
   const reason=b.reason==null?'':text(b.reason,1000,0);if(reason===null)return error('Lý do không hợp lệ.',400);
   const r=await run("INSERT INTO membership_requests(id,name,email,password_hash,reason,status,created_at) SELECT ?,?,?,?,?,'pending',? WHERE NOT EXISTS(SELECT 1 FROM users WHERE email=?) AND NOT EXISTS(SELECT 1 FROM membership_requests WHERE email=? AND status='pending')",id,name,email,await hash(b.password),reason,now,email,email);
   if(!r.meta.changes)return error('Email đã tồn tại hoặc đang chờ duyệt.',409);
   return json({status:'pending',message:'Yêu cầu đã được gửi.'},201);
  }
  const message=text(b.message,3000);if(!message)return error('Lời nhắn không hợp lệ.',400);
  await run('INSERT INTO public_messages(id,name,email,message,created_at) VALUES(?,?,?,?,?)',id,name,email,message,now);return json({message:'Đã gửi lời nhắn.'},201);
 }
 if(!user)return error('Vui lòng đăng nhập.',401);
 if(method==='POST'&&p==='/api/auth/change-password'){
  if(!await limit('change-password',user.id,5))return error('Thử lại sau 15 phút.',429);
  const b=await body(), old=enteredPassword(user,b.currentPassword), next=b.newPassword;
  if(typeof old!=='string'||old.length>200||!equal(user.password_hash,await hash(old,user.password_hash.split(':')[1])))return error('Mật khẩu hiện tại không đúng.',401);
  if(typeof next!=='string'||next.length<12||next.length>200||next===old)return error('Mật khẩu mới không hợp lệ.',400);
  await db.batch([stmt('UPDATE users SET password_hash=?,must_change_password=0 WHERE id=?',await hash(next),user.id),stmt('DELETE FROM sessions WHERE user_id=? AND token<>?',user.id,token)]);
  return json({user:pub(await one('SELECT * FROM users WHERE id=?',user.id)),message:'Đã đổi mật khẩu.'});
 }
 if(user.must_change_password)return error('Cần đổi mật khẩu.',403);
 if(p.startsWith('/api/admin/')&&user.role!=='admin')return error('Không có quyền.',403);
 const moderation=p.match(/^\/api\/admin\/(membership-requests|contributions)\/([^/]+)\/(approve|reject)$/);
 if(method==='POST'&&moderation){
  const [,tableName,rawId,action]=moderation,id=decodeURIComponent(rawId),join=tableName==='membership-requests',table=join?'membership_requests':'contributions',now=new Date().toISOString();
  const row=await one(`SELECT * FROM ${table} WHERE id=? AND status='pending'`,id);if(!row)return error('Không tìm thấy yêu cầu chờ duyệt.',404);
  if(action==='reject'){const r=await run(`UPDATE ${table} SET status='rejected'${join?",password_hash=''":''} WHERE id=? AND status='pending'`,id);return r.meta.changes?json({status:'rejected'}):error('Đã xử lý.',409);}
  const newId=crypto.randomUUID();
  if(join){
   if(!row.password_hash.startsWith('pbkdf2:')||await one('SELECT id FROM users WHERE email=?',row.email))return error('Không thể duyệt tài khoản này.',409);
   const results=await db.batch([stmt("INSERT INTO users(id,name,email,password_hash,role,status,created_at) SELECT ?,name,email,password_hash,'member','active',? FROM membership_requests WHERE id=? AND status='pending' ON CONFLICT(email) DO NOTHING",newId,now,id),stmt("UPDATE membership_requests SET status='approved',password_hash='' WHERE id=? AND status='pending' AND EXISTS(SELECT 1 FROM users WHERE id=?)",id,newId)]);
   if(!results[0].meta.changes)return error('Đã xử lý hoặc email trùng.',409);
   return json({user:pub(await one('SELECT * FROM users WHERE id=?',newId))},201);
  }
  const date=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date());
  const results=await db.batch([stmt("INSERT INTO posts(id,title,category,date,status,excerpt,content,updated_at) SELECT ?,title,'Phả ký',?,'Đã đăng',substr(story,1,220),story,? FROM contributions WHERE id=? AND status='pending'",newId,date,now,id),stmt("UPDATE contributions SET status='approved' WHERE id=? AND status='pending' AND EXISTS(SELECT 1 FROM posts WHERE id=?)",id,newId)]);
  if(!results[0].meta.changes)return error('Đã xử lý.',409);
  return json({post:post(await one(`SELECT ${postCols} FROM posts WHERE id=?`,newId))},201);
 }
 const replyMatch=p.match(/^\/api\/member\/discussions\/([^/]+)\/replies$/);
 if(method==='POST'&&(p==='/api/member/contributions'||p==='/api/member/discussions'||replyMatch)){
  const contribution=p.endsWith('/contributions'),kind=contribution?'contribution':replyMatch?'reply':'discussion';
  if(!await limit(kind,user.id,contribution?10:replyMatch?60:20))return error('Thử lại sau.',429);
  const b=await body(),id=crypto.randomUUID(),createdAt=new Date().toISOString(),title=replyMatch?null:text(b.title,180),content=text(contribution?b.story:b.body,contribution?10000:replyMatch?3000:5000);
  if(!content||(!replyMatch&&!title))return error('Nội dung không hợp lệ.',400);
  if(contribution){await db.batch([stmt("INSERT INTO contributions(id,user_id,name,title,story,status,created_at) VALUES(?,?,?,?,?,'pending',?)",id,user.id,user.name,title,content,createdAt),auditStmt(user.name,'đã gửi câu chuyện chờ duyệt')]);return json({id,status:'pending'},201);}
  if(replyMatch){const discussionId=decodeURIComponent(replyMatch[1]);const r=await run('INSERT INTO discussion_replies(id,discussion_id,author,body,created_at) SELECT ?,id,?,?,? FROM discussions WHERE id=?',id,user.name,content,createdAt,discussionId);if(!r.meta.changes)return error('Không tìm thấy chủ đề.',404);return json({id,author:user.name,body:content,createdAt},201);}
  await db.batch([stmt('INSERT INTO discussions(id,title,body,author,created_at) VALUES(?,?,?,?,?)',id,title,content,user.name,createdAt),auditStmt(user.name,'đã mở chủ đề trao đổi')]);return json({id,title,body:content,author:user.name,createdAt,replies:[]},201);
 }
 const um=p.match(/^\/api\/admin\/users\/([^/]+)(?:\/(role|unlock|reset-password|trash|restore))?$/);
 if(p==='/api/admin/users'||um){
  const identities=await one("SELECT name FROM sqlite_master WHERE type='table' AND name='auth_identities'");
  const linked=identities?"EXISTS(SELECT 1 FROM auth_identities i WHERE i.user_id=u.id AND i.provider IN ('google','apple'))":"0";
  const columns="SELECT u.id,u.name,u.email,u.role,u.status,u.last_login_at,u.must_change_password,substr(u.password_hash,1,7)='pbkdf2:' AS local_password,"+linked+" AS linked FROM users u";
  const managed=u=>({...pub(u),status:u.status,lastLoginAt:u.last_login_at,hasLocalPassword:!!u.local_password,
   hasIdentity:!!u.linked,canUnlock:u.status==='disabled'&&!!(u.local_password||u.linked)});
  const find=id=>one(columns+" WHERE u.id=?",id);
  if(!um&&method==='GET')return json((await all(columns+" ORDER BY u.created_at")).map(managed));
  const validRole=role=>['admin','member'].includes(role);
  const validName=name=>name.length>=2&&name.length<=120;
  const validEmail=email=>email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const conflict="NOT EXISTS(SELECT 1 FROM membership_requests WHERE email=? COLLATE NOCASE AND status='pending')";
  const duplicate=()=>error('Email đã được sử dụng hoặc đang chờ duyệt.',409);
  if(!um&&method==='POST'){
   const b=await body(),name=String(b.name||'').trim(),email=String(b.email||'').trim().toLowerCase(),role=b.role||'member';
   if(!validName(name)||!validEmail(email)||!validRole(role))return error('Thông tin không hợp lệ.',400);
   const id=crypto.randomUUID(),temporaryPassword=rand().slice(0,24),ph=await hash(temporaryPassword);
   const r=await run("INSERT INTO users(id,name,email,password_hash,role,status,created_at,must_change_password) SELECT ?,?,?,?,?,'active',?,1 WHERE "+conflict+
    " AND NOT EXISTS(SELECT 1 FROM users WHERE email=? COLLATE NOCASE) AND EXISTS(SELECT 1 FROM users WHERE id=? AND status='active' AND role='admin') ON CONFLICT(email) DO NOTHING",
    id,name,email,ph,role,new Date().toISOString(),email,email,user.id);
   if(!r.meta.changes)return duplicate();
   return json({...managed(await find(id)),temporaryPassword},201);
  }
  if(!um)return error('Thao tác không hợp lệ.',405);
  const id=decodeURIComponent(um[1]),action=um[2],u=await find(id);
  if(!u)return error('Không tìm thấy tài khoản.',404);
  if(id===user.id)return error('Không thể thay đổi tài khoản đang đăng nhập tại đây.',409);
  // A distinct, still signed-in administrator must exist at the instant of the update.
  const guard=" WHERE id=? AND status=? AND role=? AND name=? AND email=? AND EXISTS("+
   "SELECT 1 FROM users a JOIN sessions s ON s.user_id=a.id WHERE a.id=? AND a.id<>? AND a.status='active' AND a.role='admin' AND s.token=? AND s.expires_at>?)";
  const change=async(fields,values,extra='',params=[])=>{
   const op=stmt('UPDATE OR IGNORE users SET '+fields+guard+extra,...values,id,u.status,u.role,u.name,u.email,user.id,id,token,Date.now(),...params);
   const results=await db.batch([op,stmt('DELETE FROM sessions WHERE user_id=? AND changes()>0',id)]);
   return !!results[0].meta.changes;
  };
  const stale=()=>error('Tài khoản hoặc quyền truy cập đã thay đổi. Vui lòng tải lại trang.',409);
  if(method==='POST'&&action==='restore'&&u.status==='trashed'){
   if(!await change("status='disabled'",[]))return stale();
  }else if(method==='POST'&&action==='trash'&&['active','disabled'].includes(u.status)){
   if(!await change("status='trashed'",[]))return stale();
  }else if(method==='POST'&&action==='unlock'){
   if(!managed(u).canUnlock)return error('Tài khoản chưa có phương thức đăng nhập hợp lệ.',409);
   if(!await change("status='active'",[]))return stale();
  }else if(method==='PATCH'&&!action&&['active','disabled'].includes(u.status)){
   const b=await body(),name=String(b.name||'').trim(),email=String(b.email||'').trim(),role=b.role;
   const nextEmail=email===u.email?email:email.toLowerCase();
   if(!validName(name)||!validRole(role))return error('Họ tên hoặc vai trò không hợp lệ.',400);
   if(b.previous?.email!==u.email||b.previous?.role!==u.role||b.previous?.name!==u.name||b.previous?.status!==u.status)return stale();
   if(nextEmail!==u.email){
    if(u.linked||!u.local_password)return error('Không thể đổi email liên kết hoặc tài khoản chưa có mật khẩu nội bộ.',409);
    if(!validEmail(nextEmail))return error('Email không hợp lệ.',400);
    const unique=" AND "+conflict+" AND NOT EXISTS(SELECT 1 FROM users WHERE email=? COLLATE NOCASE AND id<>?)";
    if(!await change('name=?,email=?,role=?',[name,nextEmail,role],unique,[nextEmail,nextEmail,id]))return duplicate();
   }else if(name!==u.name||role!==u.role){
    if(!await change('name=?,role=?',[name,role]))return stale();
   }
  }else if(u.status!=='active')return error('Thao tác không phù hợp với trạng thái hiện tại.',409);
  else if(method==='POST'&&action==='reset-password'){
   if(!u.local_password)return error('Tài khoản này không dùng mật khẩu nội bộ.',409);
   if(!await limit('reset-password',user.id,20))return error('Thử lại sau.',429);
   const temporaryPassword=rand().slice(0,24);
   if(!await change('password_hash=?,must_change_password=1',[await hash(temporaryPassword)]))return stale();
   return json({id,name:u.name,email:u.email,temporaryPassword});
  }else if(method==='DELETE'&&!action){
   if(!await change("status='disabled'",[]))return stale();
   return new Response(null,{status:204,headers});
  }else if(method==='PATCH'&&action==='role'){
   const role=(await body()).role;
   if(!validRole(role))return error('Vai trò không hợp lệ.',400);
   if(!await change('role=?',[role]))return stale();
  }else return error('Thao tác không hợp lệ.',400);
  return json(managed(await find(id)));
 }
 if(method==='DELETE'&&/^\/api\/admin\/contact-messages\/[^/]+$/.test(p)){
  const id=decodeURIComponent(p.split('/')[4]);
  const result=await run('DELETE FROM public_messages WHERE id=?',id);
  return result.meta.changes?json({id,deleted:true}):error('Không tìm thấy lời nhắn.',404);
 }
 if(method==='POST'&&p==='/api/admin/contact-messages/bulk-delete'){
  const b=await body(), ids=b.ids;
  if(!Array.isArray(ids)||!ids.length||ids.length>100||ids.some(id=>typeof id!=='string'||!id.length||id.length>128))return error('Danh sách thư không hợp lệ.',400);
  await db.batch([...new Set(ids)].map(id=>stmt('DELETE FROM public_messages WHERE id=?',id)));
  return json({deleted:true});
 }
 if(method==='PATCH'&&/^\/api\/admin\/contact-messages\/[^/]+\/read$/.test(p)){
  const id=decodeURIComponent(p.split('/')[4]), b=await body(), read=b.read!==false;
  const r=await run('UPDATE public_messages SET read=? WHERE id=?',Number(read),id);
  return r.meta.changes?json({id,read}):error('Không tìm thấy lời nhắn.',404);
 }
 if(method==='GET'){
  if(p==='/api/admin/contact-messages')return json((await all('SELECT id,name,email,subject,message,created_at AS createdAt,read FROM public_messages ORDER BY created_at DESC')).map(r=>({...r,read:!!r.read})));
  if(p==='/api/admin/membership-requests')return json(await all("SELECT id,name,email,reason,created_at AS createdAt,status FROM membership_requests WHERE status='pending' ORDER BY created_at DESC"));
  if(p==='/api/admin/contributions')return json(await all("SELECT id,user_id AS userId,name,title,story,status,created_at AS createdAt FROM contributions WHERE status='pending' ORDER BY created_at DESC"));
  if(p==='/api/member/contributions')return json(await all('SELECT id,title,story,status,created_at AS createdAt FROM contributions WHERE user_id=? ORDER BY created_at DESC',user.id));
  if(p==='/api/member/discussions'){
   const rows=await all('SELECT id,title,body,author,created_at AS createdAt FROM discussions ORDER BY created_at DESC');
   const replies=await all('SELECT id,discussion_id,author,body,created_at AS createdAt FROM discussion_replies ORDER BY created_at');
   return json(rows.map(r=>({...r,replies:replies.filter(x=>x.discussion_id===r.id).map(({discussion_id,...x})=>x)})));
  }
  if(/^\/api\/albums\/[^/]+\/media$/.test(p))return json(await all('SELECT id,name,mime,size FROM album_media WHERE album_id=?',decodeURIComponent(p.split('/')[3])));
  if(p==='/api/admin/activity'){
   const q=url.searchParams, day=v=>v&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))?v:'';
   const from=day(q.get('from')), end=day(q.get('to')), to=end?new Date(Date.parse(end)+86400000).toISOString():'';
   const args=[(q.get('actor')||'').slice(0,200),(q.get('action')||'').slice(0,200),from,from,to,to];
   const where="WHERE instr(lower(actor),lower(?))>0 AND instr(lower(action),lower(?))>0 AND (?='' OR created_at>=?) AND (?='' OR created_at<?)";
   const {total}=await one(`SELECT count(*) AS total FROM activity_logs ${where}`,...args);
   const page=Math.min(1000000,Math.max(1,Math.floor(Number(q.get('page'))||1)));
   const csv=q.get('format')==='csv';if(csv&&total>5000)return error('Hãy thu hẹp bộ lọc trước khi xuất.',400);
   const rows=await all(`SELECT id,actor,action,created_at AS createdAt FROM activity_logs ${where} ORDER BY seq DESC LIMIT ? OFFSET ?`,...args,csv?5000:50,csv?0:(page-1)*50);
   if(csv){const cell=v=>'"'+String(v).replace(/^[\s]*[=+@-]|^[\t\r\n]/,m=>"'"+m).replaceAll('"','""')+'"';return new Response('\uFEFF'+['actor,action,createdAt',...rows.map(r=>[r.actor,r.action,r.createdAt].map(cell).join(','))].join('\r\n'),{headers:{...headers,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="activity.csv"'}});}
   return json({total,rows,page});
  }
 }
 const edit=p.match(/^\/api\/(posts|events)(?:\/([^/]+))?$/);
 if(edit&&['POST','PATCH','DELETE'].includes(method)){
  if(user.role!=='admin')return error('Không có quyền.',403);
  const table=edit[1], id=edit[2]?decodeURIComponent(edit[2]):crypto.randomUUID();
  if((method==='POST')===!!edit[2])return error('Đường dẫn không hợp lệ.',400);
  const old=method==='POST'?null:await one(`SELECT * FROM ${table} WHERE id=?`,id);
  if(method!=='POST'&&!old)return error('Không tìm thấy.',404);
  const audit=async(action)=>run('INSERT INTO activity_logs(id,actor,action,created_at) VALUES(?,?,?,?)',crypto.randomUUID(),user.name,action,new Date().toISOString());
  if(method==='DELETE'){await run(`DELETE FROM ${table} WHERE id=?`,id);await audit('đã xóa '+old.title);return new Response(null,{status:204,headers});}
  let b;try{b=await body(850000);}catch{return error('Dữ liệu không hợp lệ hoặc quá dài.',400);}
  if(!b||typeof b!=='object'||Array.isArray(b))return error('Dữ liệu không hợp lệ.',400);
  const f={}; const fields=table==='posts'?{title:200,category:60,excerpt:600,content:12000}:{title:200,location:500,description:10000};
  for(const [k,max] of Object.entries(fields)){if(k in b){if(typeof b[k]!=='string'||b[k].length>max)return error('Trường không hợp lệ: '+k,400);f[k]=b[k].trim();}}
  if(!(f.title??old?.title))return error('Tiêu đề là bắt buộc.',400);
  if(table==='posts'){
   if('coverImage' in b){if(!validImage(b.coverImage))return error('Ảnh không hợp lệ hoặc quá lớn.',400);f.cover_image=b.coverImage;}
   if('status' in b){if(!['Bản nháp','Đã đăng'].includes(b.status))return error('Trạng thái không hợp lệ.',400);f.status=b.status;}
   if(method==='POST'){f.date=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date());f.category=f.category||'Tin tức';}
   if(!(f.excerpt??old?.excerpt))f.excerpt=(f.content??old?.content??'').slice(0,220);
   f.updated_at=new Date().toISOString();
  }else{
   const d=String(b.date??old?.date??'').replace(/^(\d{4})-(\d{2})-(\d{2})$/,'$3/$2/$1');const m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(d);
   const lunar=b.lunar??!!old?.lunar;
   if(!m||+m[3]<1900||+m[3]>2199||+m[2]<1||+m[2]>12||+m[1]<1||+m[1]>(lunar?30:new Date(Date.UTC(+m[3],+m[2],0)).getUTCDate()))return error('Ngày sự kiện không hợp lệ.',400);
   f.date=d;
   for(const [k,col] of Object.entries({lunar:'lunar',lunarLeap:'lunar_leap',reminder:'reminder',public:'is_public'})){if(k in b){if(typeof b[k]!=='boolean')return error('Trường không hợp lệ: '+k,400);f[col]=Number(b[k]);}}
   if(!lunar)f.lunar_leap=0;
   if('repeat' in b){if(!['none','yearly'].includes(b.repeat))return error('Chu kỳ không hợp lệ.',400);f.repeat=b.repeat;}
  }
  const keys=Object.keys(f);if(method==='POST')await run(`INSERT INTO ${table}(id,${keys.join(',')}) VALUES(?,${keys.map(()=>'?').join(',')})`,id,...Object.values(f));else await run(`UPDATE ${table} SET ${keys.map(k=>k+'=?').join(',')} WHERE id=?`,...Object.values(f),id);
  await audit((method==='POST'?'đã tạo ':'đã cập nhật ')+(f.title??old.title));
  const row=await one(table==='posts'?`SELECT ${postCols} FROM posts WHERE id=?`:'SELECT * FROM events WHERE id=?',id);
  return json(table==='posts'?post(row):mapEvent(row),method==='POST'?201:200);
 }
 if(p==='/api/people/bulk-province'&&method==='POST'){
  if(user.role!=='admin')return error('Không có quyền.',403);
  const b=await body(100000);if(!Array.isArray(b.ids)||!b.ids.length||b.ids.length>500||b.ids.some(x=>typeof x!=='string'||x.length>100)||typeof b.province!=='string'||!isProvinceKey(b.province))return error('Danh sách hoặc tỉnh thành không hợp lệ.',400);
  const ids=[...new Set(b.ids)],ops=ids.map(id=>stmt('UPDATE people SET province=? WHERE id=?',b.province,id));
  const results=await db.batch([...ops,auditStmt(user.name,'Cập nhật tỉnh thành hàng loạt')]);return json({updated:results.slice(0,-1).reduce((n,r)=>n+r.meta.changes,0)});
 }
 if(p==='/api/admin/settings'&&method==='PATCH'){
  const b=await body(),old=await settings(),f={};
  for(const [k,c] of Object.entries({name:'name',description:'description',siteName:'site_name',siteIntro:'site_intro',theme:'theme',templeAddress:'temple_address',customDomain:'custom_domain'})){if(k in b){if(typeof b[k]!=='string'||b[k].length>2000)return error('Cấu hình không hợp lệ.',400);f[c]=b[k].trim();}}
  if('menuItems' in b){if(!Array.isArray(b.menuItems)||b.menuItems.length>20||b.menuItems.some(x=>typeof x!=='string'||x.length>80))return error('Menu không hợp lệ.',400);f.menu_items=JSON.stringify(b.menuItems);}
  const keys=Object.keys(f);if(keys.length)await db.batch([stmt('UPDATE family_settings SET '+keys.map(k=>k+'=?').join(',')+' WHERE id=?',...Object.values(f),old.id),auditStmt(user.name,'Cập nhật cấu hình website')]);return json(await settings());
 }
 if(p==='/api/admin/restore'&&method==='POST'){
  let b;try{b=await body(8000000);}catch{return error('Invalid backup or size exceeds 8 MB.',400);}
  const cols={family_settings:'id name description site_name site_intro theme temple_address menu_items custom_domain',people:'seq id name gender generation relation birth death spouse_id parent_ids branch address bio photo province',events:'seq id title date lunar location description reminder is_public repeat lunar_leap',posts:'seq id title category date status excerpt content cover_image updated_at',albums:'seq id title description count date color',album_media:'id album_id name mime size',media_payload:'id payload_hex'};
  const tables=Object.keys(cols),d=b.backup?.data,counts={},ops=[];
  try{
   if(b.backup?.format!=='giapha-d1-v1'||!d||d.family_settings?.length!==1)throw Error();
   for(const t of tables){const keys=cols[t].split(' '),rows=d[t];if(!Array.isArray(rows)||rows.length>2000)throw Error();counts[t]=rows.length;const ids=new Set();for(const r of rows){if(!r||typeof r.id!=='string'||!r.id||ids.has(r.id)||keys.some(k=>!Object.hasOwn(r,k)||!['string','number'].includes(typeof r[k])))throw Error();ids.add(r.id);let vals=keys.map(k=>r[k]);let sqlkeys=keys;if(t==='media_payload'){if(typeof r.payload_hex!=='string'||!/^(?:[0-9a-fA-F]{2})+$/.test(r.payload_hex)||r.payload_hex.length>1000000)throw Error();vals=[r.id,Uint8Array.from(r.payload_hex.match(/../g),x=>parseInt(x,16)).buffer];sqlkeys=['id','payload'];}ops.push(stmt('INSERT INTO '+t+'('+sqlkeys.join(',')+') VALUES('+sqlkeys.map(()=>'?').join(',')+')',...vals));}}
   const people=new Map(d.people.map(r=>[r.id,r])),done=new Set(),visiting=new Set();function visit(id){if(done.has(id))return;if(visiting.has(id)||!people.has(id))throw Error();visiting.add(id);const r=people.get(id),parents=JSON.parse(r.parent_ids);if(!Array.isArray(parents)||parents.length>2||new Set(parents).size!==parents.length||!['male','female'].includes(r.gender)||!Number.isInteger(r.generation)||r.generation<1||r.generation>100||!r.name.trim()||(r.spouse_id&&(r.spouse_id===id||!people.has(r.spouse_id))))throw Error();parents.forEach(visit);visiting.delete(id);done.add(id);}for(const id of people.keys())visit(id);
   for(const r of people.values()){if(r.spouse_id&&people.get(r.spouse_id)?.spouse_id!==r.id)throw Error();}
   const albums=new Set(d.albums.map(r=>r.id)),media=new Set(d.album_media.map(r=>r.id));if(d.album_media.some(r=>!albums.has(r.album_id))||d.media_payload.some(r=>!media.has(r.id)))throw Error();
  }catch{return error('Invalid backup structure or relationships.',400);}
  if(b.preview===true)return json({counts,scope:'family-content-only'});
  if(b.confirm!=='RESTORE')return error('Confirmation required.',400);
  try{await db.batch([...tables.slice().reverse().map(t=>stmt('DELETE FROM '+t)),...ops,auditStmt(user.name,'Restore family content')]);}catch{return error('Restore failed; transaction rolled back.',409);}
  return json({restored:true,counts});
 }
 if(p==='/api/admin/backup'&&method==='GET'){
  const tables=['family_settings','people','events','posts','albums','album_media','media_payload'];
  const data={};for(const t of tables)data[t]=await all(t==='media_payload'?'SELECT id,hex(payload) AS payload_hex FROM media_payload':'SELECT * FROM '+t);
  return json({format:'giapha-d1-v1',createdAt:new Date().toISOString(),data},200,{'Content-Disposition':'attachment; filename="family-archive.json"'});
 }
 if(p==='/api/people/import'&&method==='POST'){
  if(user.role!=='admin')return error('Không có quyền.',403);
  let b;try{b=await body(500000);}catch{return error('Dữ liệu không hợp lệ.',400);}
  if(!Array.isArray(b.people)||!b.people.length||b.people.length>200)return error('Mỗi lần nhập từ 1 đến 200 hồ sơ.',400);
  const ops=[],ids=[];for(const x of b.people){if(!x||!text(x.name,500)||!['male','female'].includes(x.gender)||!Number.isInteger(x.generation)||x.generation<1||x.generation>100)return error('Hồ sơ không hợp lệ.',400);
   const fields=['relation','birth','death','branch','address','province'];if(fields.some(k=>x[k]!=null&&(typeof x[k]!=='string'||x[k].length>500)))return error('Trường không hợp lệ.',400);
   const id=crypto.randomUUID();ids.push(id);ops.push(stmt('INSERT INTO people(id,name,gender,generation,relation,birth,death,branch,address,province) VALUES(?,?,?,?,?,?,?,?,?,?)',id,x.name.trim(),x.gender,x.generation,...fields.map(k=>x[k]||'')));}
  await db.batch([...ops,auditStmt(user.name,'Nhập '+ids.length+' hồ sơ')]);const people=[];for(const id of ids)people.push(mapPerson(await one('SELECT * FROM people WHERE id=?',id)));return json({imported:ids.length,people},201);
 }
 const upload=p.match(/^\/api\/albums\/([^/]+)\/media$/), media=p.match(/^\/api\/media\/([^/]+)$/);
 if(upload&&method==='POST'){
  if(user.role!=='admin')return error('Không có quyền.',403);
  const aid=decodeURIComponent(upload[1]),mime=req.headers.get('Content-Type')||'';if(!['image/jpeg','image/png','image/webp'].includes(mime))return error('Chỉ hỗ trợ ảnh JPEG, PNG, WebP.',415);
  if(!await one('SELECT id FROM albums WHERE id=?',aid))return error('Không tìm thấy album.',404);
  if(Number(req.headers.get('Content-Length'))>500000)return error('Ảnh vượt 500 KB.',413); const reader=req.body?.getReader();if(!reader)return error('Thiếu ảnh.',400);const chunks=[];let size=0;try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>500000){await reader.cancel();return error('Ảnh vượt 500 KB.',413);}chunks.push(value);}}finally{reader.releaseLock();}const b=new Uint8Array(size);let offset=0;for(const chunk of chunks){b.set(chunk,offset);offset+=chunk.length;}if(!validBytes(mime.slice(6),b))return error('Ảnh không hợp lệ hoặc vượt 500 KB.',400);
  const id=crypto.randomUUID(),name=(url.searchParams.get('name')||'Image').slice(0,180);await db.batch([stmt('INSERT INTO album_media(id,album_id,name,mime,size) VALUES(?,?,?,?,?)',id,aid,name,mime,b.length),stmt('INSERT INTO media_payload(id,payload) VALUES(?,?)',id,b.buffer)]);return json({id,name,mime,size:b.length},201);
 }
 if(media&&['GET','DELETE'].includes(method)){
  const id=decodeURIComponent(media[1]);if(method==='DELETE'){if(user.role!=='admin')return error('Không có quyền.',403);await db.batch([stmt('DELETE FROM media_payload WHERE id=?',id),stmt('DELETE FROM album_media WHERE id=?',id)]);return new Response(null,{status:204,headers});}
  const r=await one('SELECT m.mime,p.payload FROM album_media m JOIN media_payload p ON p.id=m.id WHERE m.id=?',id);if(!r)return error('Không tìm thấy ảnh.',404);return new Response(Uint8Array.from(r.payload),{headers:{...headers,'Content-Type':r.mime}});
 }
 const ar=p.match(/^\/api\/albums(?:\/([^/]+))?$/);
 if(ar&&['POST','DELETE'].includes(method)){
  if(user.role!=='admin')return error('Không có quyền.',403);
  if(method==='POST'&&!ar[1]){const b=await body(),title=text(b.title,160);if(!title)return error('Tên album không hợp lệ.',400);const id=crypto.randomUUID();await db.batch([stmt('INSERT INTO albums(id,title,description,date) VALUES(?,?,?,?)',id,title,String(b.description||'').slice(0,1000),new Date().toISOString().slice(0,10)),auditStmt(user.name,'Tạo album '+title)]);return json({...await one('SELECT * FROM albums WHERE id=?',id),count:0},201);}
  if(method==='DELETE'&&ar[1]){const id=decodeURIComponent(ar[1]);if(!await one('SELECT id FROM albums WHERE id=?',id))return error('Không tìm thấy.',404);await db.batch([stmt('DELETE FROM media_payload WHERE id IN (SELECT id FROM album_media WHERE album_id=?)',id),stmt('DELETE FROM album_media WHERE album_id=?',id),stmt('DELETE FROM albums WHERE id=?',id),auditStmt(user.name,'Xóa album '+id)]);return new Response(null,{status:204,headers});}
 }
 const personRoute=p.match(/^\/api\/people(?:\/([^/]+))?$/);
 if(personRoute&&['POST','PATCH','DELETE'].includes(method)){
  if(user.role!=='admin')return error('Không có quyền.',403);
  const id=personRoute[1]?decodeURIComponent(personRoute[1]):crypto.randomUUID();
  if((method==='POST')===!!personRoute[1])return error('Đường dẫn không hợp lệ.',400);
  const rows=await all('SELECT * FROM people'), old=rows.find(x=>x.id===id);
  if(method!=='POST'&&!old)return error('Không tìm thấy thành viên.',404);
  const audit=stmt('INSERT INTO activity_logs(id,actor,action,created_at) VALUES(?,?,?,?)',crypto.randomUUID(),user.name,'Cập nhật hồ sơ '+id,new Date().toISOString());
  if(method==='DELETE'){
   if(rows.some(x=>x.spouse_id===id||JSON.parse(x.parent_ids).includes(id)))return error('Cần gỡ quan hệ trước khi xóa.',409);
   await db.batch([stmt('DELETE FROM people WHERE id=?',id),audit]);return new Response(null,{status:204,headers});
  }
  let b;try{b=await body(850000);}catch{return error('Dữ liệu không hợp lệ.',400);}
  if(!b||typeof b!=='object'||Array.isArray(b))return error('Dữ liệu không hợp lệ.',400);
  const f={};for(const k of ['name','gender','relation','birth','death','branch','address','province','bio'])if(k in b){if(typeof b[k]!=='string'||b[k].length>(k==='bio'?10000:500))return error('Trường không hợp lệ: '+k,400);f[k]=b[k].trim();}
  if(!(f.name??old?.name)||('gender' in f&&!['male','female'].includes(f.gender)))return error('Họ tên hoặc giới tính không hợp lệ.',400);
  if('generation' in b){if(!Number.isInteger(Number(b.generation))||Number(b.generation)<1||Number(b.generation)>100)return error('Đời không hợp lệ.',400);f.generation=Number(b.generation);}
  if('photo' in b&&b.photo!==(old?.photo||'')){if(!validImage(b.photo))return error('Ảnh không hợp lệ hoặc quá lớn.',400);f.photo=b.photo;}
  if('parentIds' in b){if(!Array.isArray(b.parentIds)||b.parentIds.length>2||new Set(b.parentIds).size!==b.parentIds.length||b.parentIds.some(x=>typeof x!=='string'||!rows.some(y=>y.id===x)))return error('Cha mẹ không hợp lệ.',400);f.parent_ids=JSON.stringify(b.parentIds);}
  const parents=JSON.parse(f.parent_ids??old?.parent_ids??'[]'), seen=new Set();const visit=x=>{if(x===id)return true;if(seen.has(x))return false;seen.add(x);return JSON.parse(rows.find(y=>y.id===x)?.parent_ids||'[]').some(visit);};if(parents.some(visit))return error('Quan hệ tạo vòng lặp.',400);
  const spouse=b.spouseId??old?.spouse_id??'';if(typeof spouse!=='string'||spouse===id||(spouse&&!rows.some(x=>x.id===spouse&&(!x.spouse_id||x.spouse_id===id))))return error('Phối ngẫu không hợp lệ.',400);
  f.spouse_id=spouse;const keys=Object.keys(f), ops=[];
  if(method==='POST')ops.push(stmt(`INSERT INTO people(id,${keys.join(',')}) VALUES(?,${keys.map(()=>'?').join(',')})`,id,...Object.values(f)));else ops.push(stmt(`UPDATE people SET ${keys.map(k=>k+'=?').join(',')} WHERE id=?`,...Object.values(f),id));
  if(old?.spouse_id&&old.spouse_id!==spouse)ops.push(stmt("UPDATE people SET spouse_id='' WHERE id=? AND spouse_id=?",old.spouse_id,id));if(spouse)ops.push(stmt('UPDATE people SET spouse_id=? WHERE id=?',id,spouse));
  await db.batch([...ops,audit]);return json(mapPerson(await one('SELECT * FROM people WHERE id=?',id)),method==='POST'?201:200);
 }
 if(method!=='GET')return error('Không tìm thấy API hoặc phương thức không được hỗ trợ.',404);
 if(p==='/api/family'){const s=await settings();return json({id:s.id,name:s.name,description:s.description,settings:s,people:(await all('SELECT * FROM people ORDER BY seq')).map(mapPerson),events:await events()});}
 if(p==='/api/posts')return json(await posts(user.role==='admin'));
 if(p==='/api/albums')return json(await all('SELECT a.id,a.title,a.description,a.date,a.color,(SELECT COUNT(*) FROM album_media m WHERE m.album_id=a.id) AS count FROM albums a ORDER BY seq DESC'));
 if(p==='/api/activity')return json(await all('SELECT id,actor,action,created_at AS createdAt FROM activity_logs ORDER BY seq DESC LIMIT 50'));
 if(p==='/api/stats/provinces')return json(await all("SELECT address AS province,COUNT(*) AS memberCount FROM people WHERE address<>'' GROUP BY address ORDER BY memberCount DESC"));
 if(p==='/api/admin/settings')return json(await settings());
 return error('Không tìm thấy API.',404);
 }catch(e){if(e instanceof RequestError)return error(e.message,e.status);if(e instanceof URIError)return error('Đường dẫn không hợp lệ.',400);console.error('Worker request failed',e.name);return error('Máy chủ không xử lý được yêu cầu.',500);}}};
