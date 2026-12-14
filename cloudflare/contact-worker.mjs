/* Contact center overlay. Legacy routes and accounts are preserved. */
import legacy from './worker.mjs';
const encoder = new TextEncoder();
const LIMIT = { file:250000, count:3, request:1100000, storage:20000000, backup:1600000 };
const statuses = ['new','processing','resolved'];
const categories = ['general','family_update','find_relative','feedback','documents'];
const security = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'};
const response = (data,status=200,extra={}) => new Response(JSON.stringify(data),{status,headers:{...security,...extra}});
class ContactError extends Error { constructor(message,status=400){super(message);this.status=status;} }
const fail = (message,status=400) => {throw new ContactError(message,status);};
const vi = {invalid:'Dữ liệu không hợp lệ.',permission:'Không có quyền quản trị.',missing:'Không tìm thấy lời nhắn.',conflict:'Dữ liệu đã thay đổi. Hãy tải lại trước khi lưu.',tooBig:'Tệp hoặc yêu cầu vượt giới hạn dung lượng.'};
const text = (v,max,min=0) => {if(typeof v!=='string'||v.trim().length<min||v.trim().length>max||/[\u0000]/.test(v))fail(vi.invalid);return v.trim();};
const identifier = v => text(v,128,1);
const email = v => {v=text(v,254,3).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)||/[\r\n]/.test(v))fail('Email không hợp lệ.');return v;};
const optionalEmail = v => v ? email(v) : '';
const phone = v => {v=text(v||'',40);if(v&&!/^[+\d\s().-]{5,40}$/.test(v))fail('Số điện thoại không hợp lệ.');return v;};
const hex = bytes => Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
const digest = async value => hex(await crypto.subtle.digest('SHA-256',typeof value==='string'?encoder.encode(value):value));
async function readJson(req,max=LIMIT.request){
 if(!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))fail('Cần gửi dữ liệu JSON.',415);
 if(Number(req.headers.get('Content-Length'))>max)fail(vi.tooBig,413);
 const reader=req.body?.getReader();if(!reader)fail(vi.invalid);let size=0,parts=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();fail(vi.tooBig,413);}parts.push(value);}}finally{reader.releaseLock();}
 const data=new Uint8Array(size);let offset=0;for(const p of parts){data.set(p,offset);offset+=p.length;}
 try{const result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));if(!result||Array.isArray(result)||typeof result!=='object')fail(vi.invalid);return result;}catch{fail('JSON không hợp lệ.');}
}
const prepared = new WeakMap();
export async function ensureContactSchema(db){
 if(!prepared.has(db))prepared.set(db,(async()=>{
  const sql=[
   `CREATE TABLE IF NOT EXISTS contact_revision(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL CHECK(revision>=0))`,
   `INSERT OR IGNORE INTO contact_revision(id,revision) VALUES(1,0)`,
   `CREATE TABLE IF NOT EXISTS contact_meta(message_id TEXT PRIMARY KEY REFERENCES public_messages(id) ON DELETE CASCADE,phone TEXT NOT NULL DEFAULT '',category TEXT NOT NULL DEFAULT 'general',status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','processing','resolved')),note TEXT NOT NULL DEFAULT '',version INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT '')`,
   `CREATE TABLE IF NOT EXISTS contact_files(id TEXT PRIMARY KEY,message_id TEXT NOT NULL REFERENCES public_messages(id) ON DELETE CASCADE,name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 250000),data TEXT NOT NULL,sha256 TEXT NOT NULL)`,
   `CREATE INDEX IF NOT EXISTS contact_files_message ON contact_files(message_id)`,
   `CREATE TABLE IF NOT EXISTS contact_directory(id TEXT PRIMARY KEY CHECK(id='main'),name TEXT NOT NULL,email TEXT NOT NULL,phone TEXT NOT NULL,address TEXT NOT NULL,hours TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1)`,
   `CREATE TABLE IF NOT EXISTS contact_restore_points(id TEXT PRIMARY KEY,created_at TEXT NOT NULL,payload TEXT NOT NULL)`
  ];
  for(const table of ['public_messages','contact_meta','contact_files','contact_directory'])for(const action of ['INSERT','UPDATE','DELETE'])sql.push(`CREATE TRIGGER IF NOT EXISTS contact_revision_${table}_${action.toLowerCase()} AFTER ${action} ON ${table} BEGIN UPDATE contact_revision SET revision=revision+1 WHERE id=1; END`);
  await db.batch(sql.map(s=>db.prepare(s).bind()));
 })().catch(e=>{prepared.delete(db);throw e;}));
 return prepared.get(db);
}
function detectMime(b){
 if(b.length>=8&&[137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n))return 'image/png';
 if(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
 const head=String.fromCharCode(...b.slice(0,12));
 if(head.startsWith('RIFF')&&head.slice(8)==='WEBP')return 'image/webp';
 if(head.startsWith('%PDF-'))return 'application/pdf';
 fail('Chỉ nhận ảnh JPG, PNG, WebP và tệp PDF.',415);
}
async function validateFile(f,restore=false){
 if(!f||typeof f!=='object')fail(vi.invalid);
 const name=text(f.name,120,1);if(/[\\/\r\n\u0000-\u001f]/.test(name))fail('Tên tệp không hợp lệ.');
 if(typeof f.data!=='string'||f.data.length>Math.ceil(LIMIT.file/3)*4||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(f.data))fail(vi.tooBig,413);
 let b;try{b=Uint8Array.from(atob(f.data),c=>c.charCodeAt(0));}catch{fail(vi.invalid);}
 if(!b.length||b.length>LIMIT.file)fail(vi.tooBig,413);
 const mime=detectMime(b),sha256=await digest(b);
 if(f.mime!==mime)fail('Loại tệp không khớp nội dung.',415);
 if(restore&&(f.size!==b.length||f.sha256!==sha256))fail('Tệp trong bản sao lưu bị thay đổi.');
 return {id:restore?identifier(f.id):crypto.randomUUID(),name,mime,size:b.length,data:f.data,sha256};
}
const tableColumns={public_messages:['id','name','email','subject','message','created_at','read'],contact_meta:['message_id','phone','category','status','note','version','updated_at'],contact_files:['id','message_id','name','mime','size','data','sha256'],contact_directory:['id','name','email','phone','address','hours','version']};
async function snapshot(db){
 const names=Object.keys(tableColumns),ops=names.map(t=>db.prepare('SELECT '+tableColumns[t].join(',')+' FROM '+t+' ORDER BY 1').bind());
 ops.push(db.prepare('SELECT revision FROM contact_revision WHERE id=1').bind());
 const result=await db.batch(ops),data=Object.fromEntries(names.map((t,i)=>[t,result[i].results]));
 return {backup:{format:'giapha-contacts-v1',createdAt:new Date().toISOString(),data},revision:result.at(-1).results[0].revision};
}
const countsOf = data => Object.fromEntries(Object.entries(data).map(([name,rows])=>[name,rows.length]));
function validateDirectory(x){return {id:'main',name:text(x.name||'',120),email:optionalEmail(x.email),phone:phone(x.phone),address:text(x.address||'',500),hours:text(x.hours||'',200),version:Number.isInteger(x.version)&&x.version>=0?x.version:0};}
async function validateBackup(backup){
 if(backup?.format!=='giapha-contacts-v1'||!backup.data||Object.keys(backup.data).sort().join()!=Object.keys(tableColumns).sort().join())fail('Không phải bản sao lưu hòm thư.');
 const d=backup.data,ids=new Set(),metaIds=new Set(),fileIds=new Set(),fileCount=new Map();let total=0;
 for(const t of Object.keys(tableColumns))if(!Array.isArray(d[t])||d[t].length>2000)fail(vi.invalid);
 for(const r of d.public_messages){identifier(r.id);if(ids.has(r.id))fail(vi.invalid);ids.add(r.id);text(r.name,120,2);email(r.email);text(r.subject,160);text(r.message,3000,1);if(!Number.isFinite(Date.parse(r.created_at))||![0,1].includes(r.read))fail(vi.invalid);}
 for(const r of d.contact_meta){if(!ids.has(r.message_id)||metaIds.has(r.message_id)||!statuses.includes(r.status)||!categories.includes(r.category)||!Number.isSafeInteger(r.version)||r.version<0)fail(vi.invalid);metaIds.add(r.message_id);phone(r.phone);text(r.note,4000);text(r.updated_at,40);}
 for(const r of d.contact_files){if(!ids.has(r.message_id)||fileIds.has(r.id))fail(vi.invalid);fileIds.add(r.id);fileCount.set(r.message_id,(fileCount.get(r.message_id)||0)+1);if(fileCount.get(r.message_id)>LIMIT.count)fail(vi.invalid);total+=(await validateFile(r,true)).size;}
 if(total>LIMIT.storage||d.contact_directory.length>1)fail(vi.tooBig,413);
 for(const r of d.contact_directory){if(r.id!=='main'||!Number.isInteger(r.version)||r.version<0)fail(vi.invalid);validateDirectory(r);}
 return d;
}
async function verifyPassword(password,saved){
 if(typeof password!=='string'||password.length>200)return false;
 const [type,salt,expected]=String(saved).split(':');if(type!=='pbkdf2'||!salt||!expected)return false;
 const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
 const actual=hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:encoder.encode(salt),iterations:100000,hash:'SHA-256'},key,256));
 let diff=actual.length^expected.length;for(let i=0;i<actual.length;i++)diff|=actual.charCodeAt(i)^(expected.charCodeAt(i)||0);return diff===0;
}
export default {async fetch(req,env,ctx){
 const url=new URL(req.url),p=url.pathname,m=req.method;
 const publicRoute=p==='/api/public/contact'||p==='/api/public/contact-settings';
 const adminRoute=p==='/api/admin/contact-settings'||p==='/api/admin/contact-backup'||p==='/api/admin/contact-restore'||p.startsWith('/api/admin/contact-restore-points')||p.startsWith('/api/admin/contact-messages');
 if(!publicRoute&&!adminRoute)return legacy.fetch(req,env,ctx);
 try{
  if(!['GET','HEAD'].includes(m)&&req.headers.get('Origin')!==url.origin)fail('Yêu cầu khác nguồn.',403);
  const db=env.DB,stmt=(s,...v)=>db.prepare(s).bind(...v),one=(s,...v)=>stmt(s,...v).first(),all=async(s,...v)=>(await stmt(s,...v).all()).results;
  let user=null;
  if(adminRoute){const auth=await legacy.fetch(new Request(url.origin+'/api/auth/status',{headers:{Cookie:req.headers.get('Cookie')||''}}),env,ctx);if(auth.status!==200)return auth;user=(await auth.json()).user;if(!user)fail('Vui lòng đăng nhập.',401);if(user.role!=='admin'||user.mustChangePassword)fail(vi.permission,403);}
  await ensureContactSchema(db);
  const audit=action=>stmt('INSERT INTO activity_logs(id,actor,action,created_at) VALUES(?,?,?,?)',crypto.randomUUID(),user?.name||'Contact form',action,new Date().toISOString());
  const auditIfChanged=action=>stmt('INSERT INTO activity_logs(id,actor,action,created_at) SELECT ?,?,?,? WHERE changes()>0',crypto.randomUUID(),user?.name||'Contact form',action,new Date().toISOString());
  const rate=async(bucket,key,max)=>{const now=Date.now(),r=await one('INSERT INTO rate_limits(bucket,key,count,expires_at) VALUES(?,?,1,?) ON CONFLICT(bucket,key) DO UPDATE SET count=CASE WHEN expires_at<=? THEN 1 ELSE count+1 END,expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING count',bucket,key,now+900000,now,now);if(r.count>max)fail('Thử lại sau 15 phút.',429);};
  if(p.endsWith('contact-settings')){
   if(m==='GET'){const r=await one("SELECT * FROM contact_directory WHERE id='main'")||validateDirectory({});return response(adminRoute?r:{name:r.name,email:r.email,phone:r.phone,address:r.address,hours:r.hours});}
   if(adminRoute&&m==='PATCH'){
    const b=await readJson(req,8000);if(!Number.isInteger(b.version)||b.version<0)fail(vi.invalid);const d=validateDirectory(b);
    const r=await db.batch([stmt("INSERT INTO contact_directory(id,name,email,phone,address,hours,version) SELECT 'main',?,?,?,?,?,1 WHERE COALESCE((SELECT version FROM contact_directory WHERE id='main'),0)=? ON CONFLICT(id) DO UPDATE SET name=excluded.name,email=excluded.email,phone=excluded.phone,address=excluded.address,hours=excluded.hours,version=contact_directory.version+1",d.name,d.email,d.phone,d.address,d.hours,b.version),auditIfChanged('Updated contact directory')]);
    if(!r[0].meta.changes)fail(vi.conflict,409);return response(await one("SELECT * FROM contact_directory WHERE id='main'"));
   }
  }
  if(p==='/api/public/contact'&&m==='POST'){
   await rate('contact',req.headers.get('CF-Connecting-IP')||'unknown',8);
   const b=await readJson(req);if(b.website)return response({message:'Đã gửi lời nhắn.'},201);
   const name=text(b.name,120,2),mail=email(b.email),subject=text(b.subject||'Lời nhắn từ website',160,1),message=text(b.message,3000,1),tel=phone(b.phone),category=b.category||'general';
   if(!categories.includes(category)||b.attachments!=null&&!Array.isArray(b.attachments))fail(vi.invalid);
   if((b.attachments?.length||0)>LIMIT.count)fail('Tối đa 3 tệp đính kèm.');
   const files=[];for(const f of b.attachments||[])files.push(await validateFile(f));
   const id=crypto.randomUUID(),now=new Date().toISOString(),size=files.reduce((s,f)=>s+f.size,0);
   const ops=[stmt('INSERT INTO public_messages(id,name,email,subject,message,created_at) SELECT ?,?,?,?,?,? WHERE (SELECT COALESCE(SUM(size),0) FROM contact_files)+?<=?',id,name,mail,subject,message,now,size,LIMIT.storage),stmt("INSERT INTO contact_meta(message_id,phone,category,status,note,version,updated_at) SELECT ?,?,?,'new','',0,? WHERE EXISTS(SELECT 1 FROM public_messages WHERE id=?)",id,tel,category,now,id)];
   for(const f of files)ops.push(stmt('INSERT INTO contact_files(id,message_id,name,mime,size,data,sha256) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM public_messages WHERE id=?)',f.id,id,f.name,f.mime,f.size,f.data,f.sha256,id));
   const result=await db.batch(ops);if(!result[0].meta.changes)fail('Kho tệp liên hệ đã đầy. Hãy gửi lời nhắn không kèm tệp.',507);
   return response({id,message:'Đã gửi lời nhắn đến Ban liên lạc.'},201);
  }
  const summary=async()=>one("SELECT COUNT(*) AS total,COALESCE(SUM(read=0),0) AS unread,COALESCE(SUM(COALESCE(c.status,'new')='new'),0) AS new,COALESCE(SUM(c.status='processing'),0) AS processing,COALESCE(SUM(c.status='resolved'),0) AS resolved FROM public_messages m LEFT JOIN contact_meta c ON c.message_id=m.id");
  const columns="m.id,m.name,m.email,m.subject,m.message,m.created_at AS createdAt,m.read,COALESCE(c.phone,'') AS phone,COALESCE(c.category,'general') AS category,COALESCE(c.status,'new') AS status,COALESCE(c.note,'') AS note,COALESCE(c.version,0) AS version,(SELECT COUNT(*) FROM contact_files f WHERE f.message_id=m.id) AS attachmentCount";
  if(p==='/api/admin/contact-messages/summary'&&m==='GET')return response(await summary());
  if(p==='/api/admin/contact-messages'&&m==='GET'){
   const q=url.searchParams,filters=[],args=[];
   if(q.get('q')){const search=text(q.get('q'),80);filters.push("instr(lower(m.name||' '||m.email||' '||m.subject||' '||m.message),lower(?))>0");args.push(search);}
   if(['read','unread'].includes(q.get('read'))){filters.push('m.read=?');args.push(q.get('read')==='read'?1:0);}
   if(statuses.includes(q.get('status'))){filters.push("COALESCE(c.status,'new')=?");args.push(q.get('status'));}
   if(categories.includes(q.get('category'))){filters.push("COALESCE(c.category,'general')=?");args.push(q.get('category'));}
   const from=' FROM public_messages m LEFT JOIN contact_meta c ON c.message_id=m.id'+(filters.length?' WHERE '+filters.join(' AND '):'');
   const paged=q.has('page'),page=Math.max(1,Math.min(10000,Number(q.get('page'))||1)),size=25;
   const rows=await all('SELECT '+columns+from+' ORDER BY m.created_at '+(q.get('order')==='old'?'ASC':'DESC')+',m.id LIMIT ? OFFSET ?',...args,paged?size:2000,paged?(page-1)*size:0);
   const items=rows.map(r=>({...r,read:!!r.read}));
   return response(paged?{items,total:(await one('SELECT COUNT(*) n'+from,...args)).n,page,pageSize:size,summary:await summary()}:items);
  }
  const fileMatch=p.match(/^\/api\/admin\/contact-messages\/([^/]+)\/files\/([^/]+)$/);
  if(fileMatch&&m==='GET'){
   const f=await one('SELECT * FROM contact_files WHERE message_id=? AND id=?',decodeURIComponent(fileMatch[1]),decodeURIComponent(fileMatch[2]));if(!f)fail(vi.missing,404);
   return new Response(Uint8Array.from(atob(f.data),c=>c.charCodeAt(0)),{headers:{...security,'Content-Type':f.mime,'Content-Disposition':`attachment; filename="attachment"; filename*=UTF-8''${encodeURIComponent(f.name)}`,'Content-Security-Policy':"sandbox; default-src 'none'"}});
  }
  const detail=p.match(/^\/api\/admin\/contact-messages\/([^/]+)(\/read)?$/);
  if(detail&&!['bulk-delete','summary'].includes(detail[1])){
   const id=identifier(decodeURIComponent(detail[1])),old=await one('SELECT '+columns+' FROM public_messages m LEFT JOIN contact_meta c ON c.message_id=m.id WHERE m.id=?',id);if(!old)fail(vi.missing,404);
   if(m==='GET'&&!detail[2])return response({...old,read:!!old.read,attachments:await all('SELECT id,name,mime,size,sha256 FROM contact_files WHERE message_id=? ORDER BY id',id)});
   if(m==='PATCH'&&detail[2]){const b=await readJson(req,2000);if(typeof b.read!=='boolean')fail(vi.invalid);await stmt('UPDATE public_messages SET read=? WHERE id=?',Number(b.read),id).run();return response({id,read:b.read});}
   if(m==='PATCH'&&!detail[2]){
    const b=await readJson(req,20000);if(!statuses.includes(b.status)||!Number.isInteger(b.version)||b.version<0)fail(vi.invalid);const note=text(b.note||'',4000);
    const r=await db.batch([stmt("INSERT INTO contact_meta(message_id,phone,category,status,note,version,updated_at) SELECT ?,?,?,?, ?,1,? WHERE EXISTS(SELECT 1 FROM public_messages WHERE id=?) AND COALESCE((SELECT version FROM contact_meta WHERE message_id=?),0)=? ON CONFLICT(message_id) DO UPDATE SET status=excluded.status,note=excluded.note,version=contact_meta.version+1,updated_at=excluded.updated_at",id,old.phone,old.category,b.status,note,new Date().toISOString(),id,id,b.version),auditIfChanged('Updated contact '+id+' status '+b.status)]);
    if(!r[0].meta.changes)fail(vi.conflict,409);return response({id,status:b.status,note,version:old.version+1});
   }
   if(m==='DELETE'&&!detail[2]){await db.batch([stmt('DELETE FROM public_messages WHERE id=?',id),audit('Deleted contact '+id)]);return response({id,deleted:true});}
  }
  if(p==='/api/admin/contact-messages/bulk-delete'&&m==='POST'){
   const b=await readJson(req,20000);if(!Array.isArray(b.ids)||b.ids.length<1||b.ids.length>100)fail(vi.invalid);const ids=[...new Set(b.ids.map(identifier))];
   const r=await db.batch([stmt('DELETE FROM public_messages WHERE id IN ('+ids.map(()=>'?').join(',')+')',...ids),audit('Deleted contact selection ('+ids.length+')')]);return response({deleted:true,count:r[0].meta.changes});
  }
  if(p==='/api/admin/contact-backup'&&m==='GET'){
   const {backup}=await snapshot(db);if(encoder.encode(JSON.stringify(backup)).length>LIMIT.backup)fail('Hòm thư quá lớn cho JSON. Hãy xuất bản sao D1 SQL.',413);
   return response(backup,200,{'Content-Disposition':'attachment; filename="contact-backup.json"'});
  }
  if(p==='/api/admin/contact-restore'&&m==='POST'){
   const b=await readJson(req,LIMIT.backup+2000),d=await validateBackup(b.backup),serialized=JSON.stringify(b.backup);
   if(encoder.encode(serialized).length>LIMIT.backup)fail(vi.tooBig,413);
   const fingerprint=await digest(serialized),current=await snapshot(db);
   if(b.preview===true)return response({counts:countsOf(d),fingerprint,revision:current.revision,scope:'contacts-only'});
   if(b.confirm!=='RESTORE CONTACTS'||b.fingerprint!==fingerprint||b.revision!==current.revision)fail(vi.conflict,409);
   await rate('contact-restore',user.id,5);
   const account=await one('SELECT password_hash FROM users WHERE id=?',user.id);if(!await verifyPassword(b.password,account?.password_hash))fail('Mật khẩu xác nhận không đúng.',401);
   const before=JSON.stringify(current.backup);if(encoder.encode(before).length>LIMIT.backup)fail('Bản dự phòng quá lớn. Hãy sao lưu D1 SQL trước.',413);
   const checkpoint=crypto.randomUUID();const ops=[stmt('UPDATE contact_revision SET revision=CASE WHEN revision=? THEN revision ELSE -1 END WHERE id=1',current.revision),stmt('INSERT INTO contact_restore_points(id,created_at,payload) VALUES(?,?,?)',checkpoint,new Date().toISOString(),before),stmt('DELETE FROM public_messages'),stmt('DELETE FROM contact_directory')];
   for(const t of Object.keys(tableColumns)){const keys=tableColumns[t];ops.push(stmt('INSERT INTO '+t+'('+keys.join(',')+') SELECT '+keys.map(k=>"json_extract(value,'$."+k+"')").join(',')+' FROM json_each(?)',JSON.stringify(d[t])));}
   ops.push(stmt('DELETE FROM contact_restore_points WHERE id NOT IN (SELECT id FROM contact_restore_points ORDER BY created_at DESC LIMIT 3)'),audit('Restored contact backup; checkpoint '+checkpoint));
   try{await db.batch(ops);}catch(e){if(String(e.message).includes('CHECK constraint'))fail(vi.conflict,409);throw e;}
   return response({restored:true,counts:countsOf(d),checkpoint});
  }
  if(p==='/api/admin/contact-restore-points'&&m==='GET')return response(await all('SELECT id,created_at AS createdAt,length(payload) AS size FROM contact_restore_points ORDER BY created_at DESC'));
  const point=p.match(/^\/api\/admin\/contact-restore-points\/([^/]+)$/);
  if(point&&m==='GET'){const r=await one('SELECT payload FROM contact_restore_points WHERE id=?',decodeURIComponent(point[1]));if(!r)fail(vi.missing,404);return new Response(r.payload,{headers:{...security,'Content-Disposition':'attachment; filename="contact-recovery.json"'}});}
  return response({error:'Không tìm thấy API.'},404);
 }catch(e){if(e instanceof ContactError)return response({error:e.message},e.status);console.error('Contact request failed',e.name);return response({error:'Không xử lý được yêu cầu liên hệ.'},500);}
}};
