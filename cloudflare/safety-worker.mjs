/* Safety overlay: existing authentication, contact, posts and event routes remain intact. */
import previous from './contact-worker.mjs';
import { mapPerson } from './maps.mjs';
import { stagingV2Enabled, relationshipSchemaReady, listRelationshipV2, planStagingImport, proposeStagingRelationshipV2, reviewRelationshipV2, confirmRelationshipBatch, personRelationshipsV2 } from './experimental/relationships-v2-api.mjs';
import { demoV2Enabled, demoV2Preview, upgradeDemoV2 } from './experimental/relationships-v2-demo.mjs';
import { familyRelationsV2 } from './experimental/relationships-v2-view.mjs';
// Bulk safety integration v1
import { bulkPeople } from './safety-bulk.mjs';
import { gedcomOperation } from './gedcom-import.mjs';
import {mergeDuplicate,undoDuplicate} from './duplicate-merge.mjs';
import { duplicateMergeImpact } from './duplicate-merge-impact.mjs';
import { prepareDuplicateBackup } from './duplicate-merge-backup.mjs';
import { listDuplicateReviews, reviewDuplicatePair } from './duplicates-review.mjs';
import { branchAccess,branchGrants,updateBranchGrant,assertBranchCanEdit,branchGrantGuard } from './branch-permissions.mjs';
import { isProvinceKey } from '../apps/api/src/provinces.js';
import { reviewGenealogy, parentIdsOf } from '../apps/web/src/data-quality.mjs';
import { SafetyError, fail, sha256, ensureSafetyBase, initializeSafety, monitoringReady, siteSnapshot, validateArchive, restoreStatements, checkpointStatements, contextOps, endContext, audit, revisionGuard, personGuard, CONTENT, PRESERVED, MAX_ARCHIVE, columns, assertV2RestoreCompatibility } from './safety-store.mjs';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY','X-Robots-Tag':'noindex'};
const json=(data,status=200)=>Response.json(data,{status,headers});
const encoder=new TextEncoder();
async function body(req,max=20000){
 if(!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))fail('Cần gửi dữ liệu JSON.',415);
 if(Number(req.headers.get('Content-Length'))>max)fail('Yêu cầu quá lớn.',413);
 const reader=req.body?.getReader();if(!reader)fail('Thiếu dữ liệu.');let size=0,parts=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();fail('Yêu cầu quá lớn.',413);}parts.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
 try{const b=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(!b||typeof b!=='object'||Array.isArray(b))fail('JSON không hợp lệ.');return b;}catch(e){if(e instanceof SafetyError)throw e;fail('JSON không hợp lệ.');}
}
const text=(v,max,min=0)=>{if(typeof v!=='string'||v.trim().length<min||v.length>max||v.includes('\u0000'))fail('Trường dữ liệu không hợp lệ.');return v.trim();};
const idOf=v=>text(v,128,1);
async function reauthenticate(db,user,password){
 if(typeof password!=='string'||!password||password.length>200)fail('Cần nhập lại mật khẩu quản trị để xác nhận.',428);
 const now=Date.now();const rate=await db.prepare("INSERT INTO rate_limits(bucket,key,count,expires_at) VALUES('safety-reauth',?,1,?) ON CONFLICT(bucket,key) DO UPDATE SET count=CASE WHEN expires_at<=? THEN 1 ELSE count+1 END,expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING count").bind(user.id,now+900000,now,now).first();
 if(rate.count>20)fail('Quá nhiều lần xác nhận. Hãy thử lại sau 15 phút.',429);
 const row=await db.prepare('SELECT password_hash FROM users WHERE id=? AND status=\'active\' AND role=\'admin\'').bind(user.id).first();
 const [format,salt,expected]=String(row?.password_hash||'').split(':');if(format!=='pbkdf2'||!salt||!expected)fail('Không xác minh được tài khoản.',403);
 const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
 const hash=[...new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:encoder.encode(salt),iterations:100000,hash:'SHA-256'},key,256))].map(n=>n.toString(16).padStart(2,'0')).join('');
 let diff=hash.length^expected.length;for(let i=0;i<hash.length;i++)diff|=hash.charCodeAt(i)^(expected.charCodeAt(i)||0);if(diff)fail('Mật khẩu xác nhận không đúng.',401);
}
const rawPerson=r=>Object.fromEntries(columns.people.map(k=>[k,r[k]]));
const mapped=r=>({...mapPerson(r),recordVersion:Number(r.record_version)||0});
const rowsOf=async db=>(await db.prepare('SELECT p.*,COALESCE(v.version,0) record_version,(t.person_id IS NOT NULL) is_trashed FROM people p LEFT JOIN safety_person_versions v ON v.person_id=p.id LEFT JOIN safety_trash t ON t.person_id=p.id ORDER BY p.seq').all()).results;
const validPhoto=s=>{
 if(s==='')return true;const m=typeof s==='string'&&s.length<=700000&&/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(s);if(!m)return false;
 try{const b=Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0));return b.length>12&&(m[1]==='png'?[137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x):m[1]==='jpeg'?b[0]===255&&b[1]===216&&b[2]===255:String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP');}catch{return false;}
};
async function writePerson(db,user,id,b,creating=false,branchScope=null){
 const rows=await rowsOf(db),byId=new Map(rows.map(r=>[r.id,r])),old=byId.get(id);
 if(!creating&&(!old||old.is_trashed))fail('Hồ sơ không tồn tại hoặc đang ở thùng rác.',404);
 if(!creating&&(!Number.isSafeInteger(b.recordVersion)||b.recordVersion!==old.record_version))fail('Hồ sơ đã thay đổi hoặc trang đang dùng phiên bản cũ. Hãy tải lại hồ sơ trước khi lưu.',409);
 const f={};for(const k of ['name','gender','relation','birth','death','branch','address','province','bio'])if(k in b)f[k]=text(b[k],k==='bio'?10000:500);
 if(!(f.name??old?.name)||('gender' in f&&!['male','female'].includes(f.gender)))fail('Họ tên hoặc giới tính không hợp lệ.');
 if('generation' in b){if(!Number.isInteger(Number(b.generation))||Number(b.generation)<1||Number(b.generation)>100)fail('Số đời không hợp lệ.');f.generation=Number(b.generation);}
 if('province' in f&&f.province&&!isProvinceKey(f.province))fail('Tỉnh/thành không hợp lệ.');
 if('photo' in b&&b.photo!==(old?.photo||'')){if(!validPhoto(b.photo))fail('Ảnh phải là JPG, PNG hoặc WebP và dữ liệu ảnh không vượt 700 KB.');f.photo=b.photo;}
 if('parentIds' in b){
  if(!Array.isArray(b.parentIds)||b.parentIds.some(x=>typeof x!=='string')||new Set(b.parentIds).size!==b.parentIds.length)fail('Danh sách cha/mẹ không hợp lệ.');
  // Keep links hidden by the recycle bin; editing a biography must not erase them.
  const retained=parentIdsOf(old).filter(pid=>byId.get(pid)?.is_trashed),parents=[...new Set([...b.parentIds,...retained])];
  if(parents.length>2||parents.some(pid=>!byId.has(pid)||(byId.get(pid).is_trashed&&!retained.includes(pid))))fail('Cha/mẹ không hợp lệ hoặc đang được lưu trữ.');
  f.parent_ids=JSON.stringify(parents);
 }
 const parents=parentIdsOf({parent_ids:f.parent_ids??old?.parent_ids??'[]'}),queue=[...parents],seen=new Set();
 while(queue.length){const pid=queue.pop();if(pid===id)fail('Quan hệ cha/mẹ tạo vòng lặp.');if(seen.has(pid))continue;seen.add(pid);queue.push(...parentIdsOf(byId.get(pid)));}
 let spouse=b.spouseId??old?.spouse_id??'';
 if(!spouse&&old?.spouse_id&&byId.get(old.spouse_id)?.is_trashed)spouse=old.spouse_id;
 if(typeof spouse!=='string'||spouse===id||(spouse&&(!byId.has(spouse)||(byId.get(spouse).is_trashed&&spouse!==old?.spouse_id)||(byId.get(spouse).spouse_id&&byId.get(spouse).spouse_id!==id))))fail('Liên kết phối ngẫu cần được kiểm tra trước khi thay đổi.');
 f.spouse_id=spouse;
 const guardId=crypto.randomUUID(),expected=JSON.stringify(rows.map(r=>({id:r.id,version:r.record_version}))),keys=Object.keys(f);
 const guard=db.prepare("INSERT INTO safety_guards(id,ok) SELECT ?,CASE WHEN NOT EXISTS(SELECT 1 FROM json_each(?) e LEFT JOIN safety_person_versions v ON v.person_id=json_extract(e.value,'$.id') WHERE COALESCE(v.version,-1)<>json_extract(e.value,'$.version')) THEN 1 ELSE 0 END").bind(guardId,expected);
 const permissionGuardId=branchScope?crypto.randomUUID():null;
 const ops=[...contextOps(db,user),guard,...(branchScope?[branchGrantGuard(db,user,id,branchScope,permissionGuardId)]:[])];
 if(creating)ops.push(db.prepare('INSERT INTO people(id,'+keys.join(',')+') VALUES(?,'+keys.map(()=>'?').join(',')+')').bind(id,...Object.values(f)));
 else ops.push(db.prepare('UPDATE people SET '+keys.map(k=>k+'=?').join(',')+' WHERE id=?').bind(...Object.values(f),id));
 if(old?.spouse_id&&old.spouse_id!==spouse)ops.push(db.prepare("UPDATE people SET spouse_id='' WHERE id=? AND spouse_id=?").bind(old.spouse_id,id));
 if(!branchScope&&spouse&&byId.get(spouse).spouse_id!==id)ops.push(db.prepare('UPDATE people SET spouse_id=? WHERE id=?').bind(id,spouse));
 ops.push(db.prepare('INSERT INTO activity_logs(id,actor,action,created_at) VALUES(?,?,?,?)').bind(crypto.randomUUID(),user.name,(creating?'Thêm hồ sơ ':'Cập nhật hồ sơ ')+id,new Date().toISOString()),db.prepare('DELETE FROM safety_guards WHERE id=?').bind(guardId),...(permissionGuardId?[db.prepare('DELETE FROM safety_guards WHERE id=?').bind(permissionGuardId)]:[]),endContext(db));
 try{await db.batch(ops);}catch(e){if(String(e.message).includes('safety_guards')||String(e.message).includes('CHECK'))fail('Dữ liệu đã thay đổi đồng thời. Chưa ghi đè; hãy tải lại hồ sơ.',409);throw e;}
 return mapped(await db.prepare('SELECT p.*,v.version record_version FROM people p JOIN safety_person_versions v ON v.person_id=p.id WHERE p.id=?').bind(id).first());
}
async function restoreArchive(db,user,b,origin){
 if(!await monitoringReady(db))fail('Cần mở An toàn dữ liệu để hoàn tất kiểm tra cấu trúc trước khi khôi phục.',503);
 const result=await validateArchive(b.backup),before=await siteSnapshot(db,{origin,contentOnly:true});
 assertV2RestoreCompatibility(result.data,before.backup.data);
 before.backup.scope='content-only';before.backup.excluded=PRESERVED;
 if(b.preview===true)return {...result,data:undefined,revision:before.revision,currentCounts:Object.fromEntries(Object.entries(before.backup.data).map(([t,r])=>[t,r.length])),scope:'content-only',preservedTables:Object.keys(columns).filter(t=>!Object.hasOwn(result.data,t)),accountsUnchanged:true};
 if(b.confirm!=='RESTORE CONTENT'||b.fingerprint!==result.fingerprint||!Number.isSafeInteger(b.revision)||b.revision!==before.revision)fail('Bản xem trước đã cũ hoặc chưa xác nhận đầy đủ. Hãy kiểm tra tệp lại.',409);
 await reauthenticate(db,user,b.password);
 const id=crypto.randomUUID(),ops=[...contextOps(db,user,'restore'),revisionGuard(db,b.revision,id),...checkpointStatements(db,before.backup,user,id),...restoreStatements(db,result.data)];
 ops.push(db.prepare('INSERT INTO safety_guards(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM pragma_foreign_key_check) THEN 0 ELSE 1 END').bind(id+'-fk'));
 ops.push(audit(db,user,'content-restored',{counts:result.counts,checkpoint:id,accountsUnchanged:true}),db.prepare('INSERT INTO activity_logs(id,actor,action,created_at) VALUES(?,?,?,?)').bind(crypto.randomUUID(),user.name,'Khôi phục nội dung; giữ nguyên tài khoản và phiên đăng nhập',new Date().toISOString()),db.prepare('DELETE FROM safety_guards WHERE id IN (?,?)').bind(id,id+'-fk'),endContext(db),db.prepare('DELETE FROM safety_restore_points WHERE id NOT IN (SELECT id FROM safety_restore_points ORDER BY created_at DESC,id DESC LIMIT 3)'));
 // Includes the authentication/validation reads before this single atomic batch.
 if(ops.length>38)fail('Bản sao cần quá nhiều thao tác cho khôi phục trình duyệt an toàn. Hãy dùng quy trình D1 SQL; chưa có dữ liệu nào bị thay đổi.',413);
 try{await db.batch(ops);}catch(e){console.error('Safe restore rolled back',e.name);fail('Khôi phục chưa thực hiện: dữ liệu thay đổi, liên kết không hợp lệ hoặc lỗi ghi. Toàn bộ giao dịch đã được hoàn tác.',409);}
 return {restored:true,counts:result.counts,checkpoint:id,accountsUnchanged:true};
}
export default {async fetch(req,env,ctx){
 const url=new URL(req.url),p=url.pathname,m=req.method,personRoute=p.match(/^\/api\/people(?:\/([^/]+))?$/);
 const admin=p.startsWith('/api/admin/safety')||p==='/api/admin/restore',branchAccessRoute=p==='/api/branch-editor/access'&&m==='GET',bulk=m==='POST'&&['/api/people/import','/api/people/bulk-province'].includes(p);
 const family=p==='/api/family'&&m==='GET',familyLinks=p==='/api/family/relationships'&&m==='GET',personWrite=personRoute&&['POST','PATCH','DELETE'].includes(m)&&!['import','bulk-province'].includes(personRoute[1]),province=p==='/api/stats/provinces'&&m==='GET';
 if(p==='/api/health'&&m==='GET'){const r=await previous.fetch(req,env,ctx);if(!r.ok)return r;return json({...await r.json(),safetyEdition:'safety-v1',duplicateMergeEdition:'guarded-v1'});}
 if(!admin&&!branchAccessRoute&&!family&&!familyLinks&&!personWrite&&!province&&!bulk)return previous.fetch(req,env,ctx);
 try{
  if(!['GET','HEAD'].includes(m)&&req.headers.get('Origin')!==url.origin)fail('Yêu cầu khác nguồn.',403);
  const status=await previous.fetch(new Request(url.origin+'/api/auth/status',{headers:{Cookie:req.headers.get('Cookie')||''}}),env,ctx);
  if(!status.ok)fail('Không xác minh được phiên đăng nhập.',503);
  const user=(await status.json()).user;if(!user)fail('Vui lòng đăng nhập.',401);if(user.mustChangePassword)fail('Cần đổi mật khẩu trước khi tiếp tục.',403);
  if((admin||bulk||personWrite&&m!=='PATCH')&&user.role!=='admin')fail('Chỉ quản trị viên được thực hiện thao tác này.',403);
  const db=env.DB;await ensureSafetyBase(db);
  const v2Demo=demoV2Enabled(env,url.origin),v2Stage=stagingV2Enabled(env,url.origin),v2Allowed=v2Demo||v2Stage;
   if(branchAccessRoute)return json(await branchAccess(db,user));
   if(p==='/api/admin/safety/branch-editors'){
    if(m==='GET')return json(await branchGrants(db));
    if(m==='POST')return json(await updateBranchGrant(db,user,await body(req,2500)));
    fail('Phương thức không hỗ trợ.',405);
   }
  if(p==='/api/admin/safety/gedcom/preview'||p==='/api/admin/safety/gedcom/import'){
    if(m!=='POST')fail('Chỉ hỗ trợ POST.',405);
    return json(await gedcomOperation(db,user,await body(req,500000),{
      preview:p.endsWith('/preview'),allowV2:v2Allowed
    }),p.endsWith('/preview')?200:201);
  }
  if(p==='/api/admin/safety/duplicates/merge'||p==='/api/admin/safety/duplicates/unmerge'){
   if(m!=='POST')fail('Chỉ hỗ trợ POST.',405);
   const input=await body(req,4000);
   await reauthenticate(db,user,input.password);
   return json(await (p.endsWith('/unmerge')?undoDuplicate:mergeDuplicate)(db,user,input));
  }
  if(p==='/api/admin/safety/duplicates/backup'){
    if(m!=='POST')fail('Chỉ hỗ trợ POST.',405);
    const b=await body(req,4000);
    await reauthenticate(db,user,b.password);
    return json(await prepareDuplicateBackup(db,user,b,url.origin));
  }
  if(p==='/api/admin/safety/duplicates/impact'){
    if(m!=='POST')fail('Chỉ hỗ trợ POST.',405);
    return json(await duplicateMergeImpact(db,await body(req,2400)));
  }
  if(p==='/api/admin/safety/duplicates/reviews'){
    if(m!=='GET')fail('Chỉ hỗ trợ GET.',405);
    return json(await listDuplicateReviews(db));
  }
  if(p==='/api/admin/safety/duplicates/review'){
    if(m!=='POST')fail('Chỉ hỗ trợ POST.',405);
    return json(await reviewDuplicatePair(db,user,await body(req,2400)));
  }
  if(familyLinks)return json(await familyRelationsV2(db,{isAdmin:user.role==='admin',canReview:user.role==='admin'&&v2Allowed&&await relationshipSchemaReady(db)&&await monitoringReady(db)}));
  if(family){const original=await previous.fetch(req,env,ctx);if(!original.ok)return original;const data=await original.json(),rows=await rowsOf(db),meta=new Map(rows.map(r=>[r.id,r]));return json({...data,people:data.people.filter(p=>!meta.get(p.id)?.is_trashed).map(p=>({...p,recordVersion:meta.get(p.id)?.record_version||0})),archivedCount:rows.filter(r=>r.is_trashed).length});}
  if(province)return json((await db.prepare("SELECT address AS province,COUNT(*) memberCount FROM people p WHERE address<>'' AND NOT EXISTS(SELECT 1 FROM safety_trash t WHERE t.person_id=p.id) GROUP BY address ORDER BY memberCount DESC").all()).results);
  if(bulk)return json(await bulkPeople(db,user,p,await body(req,500000)),p.endsWith("/import")?201:200);
  if(personWrite){
   const id=personRoute[1]?idOf(decodeURIComponent(personRoute[1])):crypto.randomUUID();if((m==='POST')===!!personRoute[1])fail('Đường dẫn không hợp lệ.');
   const b=await body(req,850000);
   if(m!=='DELETE'){
     const scope=user.role==='admin'?null:await assertBranchCanEdit(db,user,id,b);
     return json(await writePerson(db,user,id,b,m==='POST',scope),m==='POST'?201:200);
    }
   const old=(await rowsOf(db)).find(r=>r.id===id);if(!old||old.is_trashed)fail('Không tìm thấy hồ sơ đang hoạt động.',404);
   if(!Number.isSafeInteger(b.recordVersion)||b.recordVersion!==old.record_version)fail('Hồ sơ đã thay đổi. Hãy tải lại trước khi chuyển vào thùng rác.',409);
   const key=crypto.randomUUID(),now=new Date().toISOString();
   try{await db.batch([personGuard(db,id,b.recordVersion,key),db.prepare('INSERT INTO safety_trash(person_id,deleted_at,actor_id,actor_name,reason) VALUES(?,?,?,?,?)').bind(id,now,user.id,user.name,''),db.prepare('UPDATE safety_person_versions SET version=version+1 WHERE person_id=?').bind(id),db.prepare('INSERT INTO safety_person_history(id,person_id,actor_id,actor_name,action,before_json,after_json,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(key,id,user.id,user.name,'trash',JSON.stringify(rawPerson(old)),JSON.stringify(rawPerson(old)),now),audit(db,user,'person-trashed',{id}),db.prepare('DELETE FROM safety_guards WHERE id=?').bind(key)]);}catch{fail('Hồ sơ đã thay đổi; chưa chuyển vào thùng rác.',409);}
   return new Response(null,{status:204,headers});
  }
  if(p==='/api/admin/safety/init'&&m==='POST')return json(await initializeSafety(db));
  if(p==='/api/admin/safety/status'&&m==='GET'){
   const rows=await rowsOf(db),events=(await db.prepare('SELECT id,kind,created_at,actor_name,details FROM safety_events ORDER BY created_at DESC,id DESC LIMIT 20').all()).results,points=(await db.prepare('SELECT * FROM safety_restore_points ORDER BY created_at DESC,id DESC LIMIT 3').all()).results;
   return json({ready:await monitoringReady(db),edition:'safety-v1',activePeople:rows.filter(r=>!r.is_trashed).length,archivedPeople:rows.filter(r=>r.is_trashed).length,events,restorePoints:points,automaticOffsiteBackup:false,externalStaging:false,twoFactorEnabled:false,relationshipV2Stage:v2Allowed,relationshipV2Mode:v2Demo?'demo':v2Stage?'staging':'disabled',relationshipV2Ready:v2Allowed&&await relationshipSchemaReady(db)&&await monitoringReady(db),archiveLimit:MAX_ARCHIVE,restorePreserves:PRESERVED});
  }
  if(p==='/api/admin/safety/relationships/demo-setup'){
   if(!v2Demo)fail('Chỉ có thể nâng cấp dữ liệu trên website chạy thử đã được cho phép.',404);
   if(m==='GET'){
    try{return json(await demoV2Preview(db,url.origin));}
    catch(e){if(e.message==='SAFETY_NOT_READY')fail('Chưa khởi tạo An toàn dữ liệu.',503);throw e;}
   }
   if(m==='POST'){
    const b=await body(req,6000);
    await reauthenticate(db,user,b.password);
    try{return json(await upgradeDemoV2(db,user,b,url.origin));}
    catch(e){
     if(e.message==='CONFIRMATION_REQUIRED')fail('Cần nhập đúng câu xác nhận và kiểm tra bản xem trước.',400);
     if(e.message==='SNAPSHOT_CHANGED')fail('Dữ liệu thử đã thay đổi. Hãy xem trước lại trước khi nâng cấp.',409);
     if(e.message==='SAFETY_NOT_READY')fail('Chưa hoàn tất cấu trúc và sao lưu an toàn.',503);
     if(e.message==='BACKFILL_INCOMPLETE')fail('Nâng cấp chưa đồng bộ đủ liên kết; hãy chạy đối chiếu lại.',409);
     throw e;
    }
   }
   fail('Phương thức nâng cấp không được hỗ trợ.',405);
  }
  const v2Person=p.match(/^\/api\/admin\/safety\/relationships\/person\/([^/]+)$/);
  if(p==='/api/admin/safety/relationships'||p==='/api/admin/safety/relationships/preview'||p==='/api/admin/safety/relationships/review'||p==='/api/admin/safety/relationships/confirm-batch'||v2Person){
   // This endpoint must never accept production traffic, even if an attacker
   // guesses the path or experimental D1 tables were accidentally created.
   if(!v2Allowed)fail('Chức năng quan hệ v2 chỉ mở trên staging hoặc dữ liệu chạy thử được cho phép.',404);
   if(!await relationshipSchemaReady(db)||!await monitoringReady(db))
    fail('Staging chưa hoàn tất cấu trúc quan hệ và kiểm tra sao lưu.',503);
   if(v2Person&&m==='GET'){
    try{return json(await personRelationshipsV2(db,idOf(decodeURIComponent(v2Person[1]))));}
    catch(e){if(e.message==='NOT_FOUND')fail('Không tìm thấy thành viên.',404);if(e.message==='INVALID_PERSON')fail('Mã thành viên không hợp lệ.',400);throw e;}
   }
   if(p==='/api/admin/safety/relationships'&&m==='GET')
    return json(await listRelationshipV2(db,{page:url.searchParams.get('page')}));
   if(p==='/api/admin/safety/relationships/preview'&&m==='GET')
    return json(await planStagingImport(db));
   if(p==='/api/admin/safety/relationships'&&m==='POST'){
    try{return json(await proposeStagingRelationshipV2(db,user,await body(req,5000),{authorizedDemo:v2Demo}),201);}
    catch(e){if(e.message==='DUPLICATE_RELATIONSHIP')fail('Quan hệ này đã có trong dữ liệu.',409);
     if(e.message==='INVALID_PROPOSAL')fail('Đề xuất quan hệ chưa hợp lệ; cần kiểm tra hồ sơ, nguồn xác minh và liên kết.',400);
     throw e;}
   }
   if(p==='/api/admin/safety/relationships/confirm-batch'&&m==='POST'){
    try{return json(await confirmRelationshipBatch(db,user,await body(req,60000)));}
    catch(e){
     if(e.message==='INVALID_REVIEW')fail('Chọn từ 1 đến 100 quan hệ và nhập căn cứ hợp lệ.',400);
     if(e.message==='STALE_REVIEW')fail('Có quan hệ đã thay đổi hoặc hồ sơ đã lưu trữ. Chưa lưu quan hệ nào trong lượt này. Hãy tải lại danh sách.',409);
     throw e;
    }
   }
   if(p==='/api/admin/safety/relationships/review'&&m==='POST'){
    try{return json(await reviewRelationshipV2(db,user,await body(req,5000)));}
    catch(e){if(e.message==='INVALID_REVIEW')fail('Thông tin xét duyệt hoặc nguồn xác minh không hợp lệ.',400);
     if(e.message==='NOT_FOUND')fail('Không tìm thấy quan hệ.',404);
     if(e.message==='STALE_REVIEW')fail('Quan hệ đã thay đổi. Hãy tải lại và xét duyệt từ phiên bản mới.',409);
     throw e;}
   }
   fail('Phương thức quan hệ không được hỗ trợ.',405);
  }
  if(p==='/api/admin/safety/quality'&&m==='GET'){const rows=await rowsOf(db);return json(reviewGenealogy(rows,{deletedIds:rows.filter(r=>r.is_trashed).map(r=>r.id)}));}
  if(p==='/api/admin/safety/export'&&m==='POST'){
   if(!await monitoringReady(db))fail('Cần hoàn tất khởi tạo An toàn dữ liệu.',503);const b=await body(req);await reauthenticate(db,user,b.password);
   let backup;
   if(b.checkpointId){const chunks=(await db.prepare('SELECT payload FROM safety_restore_chunks WHERE point_id=? ORDER BY part').bind(idOf(b.checkpointId)).all()).results;if(!chunks.length)fail('Không tìm thấy bản dự phòng.',404);backup=JSON.parse(chunks.map(r=>r.payload).join(''));}
   else {backup=(await siteSnapshot(db,{origin:url.origin})).backup;backup.scope='site-with-accounts';}const id=crypto.randomUUID();await audit(db,user,'archive-generated',{id,sha256:backup.sha256,counts:Object.fromEntries(Object.entries(backup.data).map(([t,r])=>[t,r.length])),encryptedOnServer:false}).run();return json({backup,exportId:id});
  }
  if((p==='/api/admin/safety/restore'||p==='/api/admin/restore')&&m==='POST')return json(await restoreArchive(db,user,await body(req,MAX_ARCHIVE+20000),url.origin));
  const checkpoint=p.match(/^\/api\/admin\/safety\/checkpoints\/([^/]+)$/);
  if(checkpoint&&m==='GET'){const rows=(await db.prepare('SELECT payload FROM safety_restore_chunks WHERE point_id=? ORDER BY part').bind(idOf(decodeURIComponent(checkpoint[1]))).all()).results;if(!rows.length)fail('Không tìm thấy bản dự phòng.',404);return json(JSON.parse(rows.map(r=>r.payload).join('')));}
  if(p==='/api/admin/safety/trash'&&m==='GET')return json((await db.prepare('SELECT t.*,p.name,COALESCE(v.version,0) recordVersion FROM safety_trash t JOIN people p ON p.id=t.person_id LEFT JOIN safety_person_versions v ON v.person_id=p.id ORDER BY t.deleted_at DESC LIMIT 1000').all()).results);
  const untrash=p.match(/^\/api\/admin\/safety\/trash\/([^/]+)\/restore$/);
  if(untrash&&m==='POST'){
   const id=idOf(decodeURIComponent(untrash[1])),b=await body(req),old=(await rowsOf(db)).find(r=>r.id===id);if(!old?.is_trashed)fail('Hồ sơ không ở thùng rác.',404);if(b.recordVersion!==old.record_version)fail('Hồ sơ đã thay đổi. Hãy tải lại.',409);
   if(await db.prepare("SELECT 1 FROM safety_trash WHERE person_id=? AND reason LIKE 'merge:%'").bind(id).first())fail('Hãy dùng Hoàn tác hợp nhất để khôi phục cả liên kết.',409);
   const key=crypto.randomUUID();try{await db.batch([personGuard(db,id,b.recordVersion,key),db.prepare('DELETE FROM safety_trash WHERE person_id=?').bind(id),db.prepare('UPDATE safety_person_versions SET version=version+1 WHERE person_id=?').bind(id),audit(db,user,'person-restored',{id}),db.prepare('DELETE FROM safety_guards WHERE id=?').bind(key)]);}catch{fail('Dữ liệu đã thay đổi. Chưa khôi phục hồ sơ.',409);}return json({restored:true,id});
  }
  if(p==='/api/admin/safety/history'&&m==='GET'){
   const page=Math.max(1,Math.min(10000,Math.floor(Number(url.searchParams.get('page'))||1))),person=url.searchParams.get('person')||'';
   const list=(await db.prepare("SELECT h.*,p.name FROM safety_person_history h LEFT JOIN people p ON p.id=h.person_id WHERE (?='' OR h.person_id=?) ORDER BY h.created_at DESC,h.id DESC LIMIT 25 OFFSET ?").bind(person,person,(page-1)*25).all()).results;
   return json({page,items:list.map(r=>{const before=r.before_json?JSON.parse(r.before_json):{},after=r.after_json?JSON.parse(r.after_json):{};return {id:r.id,personId:r.person_id,name:r.name||before.name||after.name,action:r.action,actor:r.actor_name,createdAt:r.created_at,fields:columns.people.filter(k=>JSON.stringify(before[k])!==JSON.stringify(after[k]))};})});
  }
  const undo=p.match(/^\/api\/admin\/safety\/history\/([^/]+)\/undo$/);
  if(undo&&m==='POST'){
   const b=await body(req),entry=await db.prepare('SELECT * FROM safety_person_history WHERE id=?').bind(idOf(decodeURIComponent(undo[1]))).first();if(!entry||entry.action!=='update'||!entry.before_json)fail('Chỉ hoàn tác được một lần sửa hồ sơ.',400);
   const current=(await rowsOf(db)).find(r=>r.id===entry.person_id);if(!current||current.is_trashed||JSON.stringify(rawPerson(current))!==entry.after_json)fail('Hồ sơ đã có thay đổi khác sau lần sửa này; không ghi đè lịch sử mới.',409);
   if(b.confirm!=='UNDO')fail('Cần xác nhận hoàn tác.');const old=JSON.parse(entry.before_json);const result=await writePerson(db,user,current.id,{...mapPerson(old),parentIds:parentIdsOf(old),spouseId:old.spouse_id||'',birth:old.birth,death:old.death,branch:old.branch,address:old.address,province:old.province,bio:old.bio,photo:old.photo,recordVersion:current.record_version});return json({restored:true,person:result});
  }
  fail('Không tìm thấy chức năng an toàn dữ liệu.',404);
 }catch(e){if(e instanceof SafetyError)return json({error:e.message},e.status);if(e instanceof URIError)return json({error:'Đường dẫn không hợp lệ.'},400);console.error('Safety request failed',e.name);return json({error:'Không xử lý được yêu cầu an toàn dữ liệu. Chưa xác nhận thay đổi thành công.'},500);}
}};
