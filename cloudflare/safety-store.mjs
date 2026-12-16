// Social identity backup preservation v1
// D1 compound select compatibility v3
// Safety storage hardening v2
import { ensureContactSchema } from './contact-worker.mjs';
import { snapshotQuery } from './snapshot-query.mjs';
import { mediaProblem, validBase64 } from './safety-media.mjs';
import { reviewGenealogy } from '../apps/web/src/data-quality.mjs';
export const MAX_ARCHIVE = 8000000;
export const FORMAT = 'giapha-site-v1';
export const columns = Object.fromEntries(Object.entries({
 family_settings:'id name description site_name site_intro theme temple_address menu_items custom_domain',
 people:'seq id name gender generation relation birth death spouse_id parent_ids branch address bio photo province',
 events:'seq id title date lunar location description reminder is_public repeat lunar_leap',
 posts:'seq id title category date status excerpt content cover_image updated_at',
 albums:'seq id title description count date color', album_media:'id album_id name mime size', media_payload:'id payload_hex',
 discussions:'id title body author created_at', discussion_replies:'id discussion_id author body created_at',
 contributions:'id user_id name title story status created_at',
 public_messages:'id name email subject message created_at read',
 contact_meta:'message_id phone category status note version updated_at', contact_files:'id message_id name mime size data sha256', contact_directory:'id name email phone address hours version',
 users:'id name email password_hash role status created_at must_change_password last_login_at', membership_requests:'id name email password_hash reason status created_at',
 auth_identities:'id provider subject user_id created_at', auth_membership_links:'id provider subject request_id created_at',
 safety_branch_editors:'id user_id branch granted_by created_at',
 auth_mfa_accounts:'user_id secret_iv secret_cipher last_step enabled_at',
 auth_mfa_recovery:'id user_id code_hash created_at',
 activity_logs:'seq id actor action created_at',
 safety_trash:'person_id deleted_at actor_id actor_name reason',
 safety_person_history:'id person_id actor_id actor_name action before_json after_json created_at',
 safety_events:'id kind created_at actor_id actor_name details',
 genealogy_v2_partnerships:'id person_a person_b kind verification source began ended legacy_reference revision created_at created_by',
 genealogy_v2_parent_sets:'id child_id parent_a parent_b kind verification source began ended legacy_reference revision created_at created_by',
 genealogy_v2_change_log:'id entity_kind entity_id action actor_id created_at before_json after_json'
}).map(([t,c])=>[t,c.split(' ')]));
export const V2_CONTENT = Object.freeze(['genealogy_v2_partnerships','genealogy_v2_parent_sets']);
export const V2_TABLES = Object.freeze([...V2_CONTENT,'genealogy_v2_change_log']);
export const CONTENT = ['family_settings','people','events','posts','albums','album_media','media_payload','discussions','discussion_replies','contributions','public_messages','contact_meta','contact_files','contact_directory','safety_trash',...V2_CONTENT];
export const PRESERVED = ['auth_mfa_accounts','auth_mfa_recovery','safety_branch_editors','auth_identities','auth_membership_links','users','membership_requests','sessions','rate_limits','activity_logs','safety_person_history','safety_events','genealogy_v2_change_log'];
const INTERNAL = new Set(['auth_mfa_setup','auth_mfa_verified_sessions','auth_flows','auth_join_grants','sessions','rate_limits','contact_revision','contact_restore_points','safety_control','safety_context','safety_guards','safety_person_versions','safety_restore_points','safety_restore_chunks','d1_migrations']);
const numeric = new Set('seq generation lunar reminder is_public lunar_leap count size read version revision must_change_password'.split(' '));
export const q = s => '"' + s.replaceAll('"','""') + '"';
export const sha256 = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(n=>n.toString(16).padStart(2,'0')).join('');
export class SafetyError extends Error { constructor(message,status=400){super(message);this.status=status;} }
export const fail = (message,status=400)=>{throw new SafetyError(message,status);};
const rowJSON=(table,prefix='')=>'json_object('+columns[table].flatMap(c=>["'"+c+"'", c==='payload_hex'?'hex('+prefix+'payload)':prefix+q(c)]).join(',')+')';
const prepared = new WeakMap();
export async function ensureSafetyBase(db) {
 if (!prepared.has(db)) prepared.set(db,(async()=>{
  const baseTables=['safety_control','safety_context','safety_guards','safety_person_versions','safety_trash','safety_person_history','safety_events','safety_restore_points','safety_restore_chunks'];
  const existing=await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE (type='table' AND name IN ("+baseTables.map(t=>"'"+t+"'").join(',')+")) OR (type='trigger' AND name IN ('safety_person_insert','safety_person_update','safety_person_delete'))").first();
  if(existing.n===12)return;
  const sql=[
   "CREATE TABLE IF NOT EXISTS safety_control(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL DEFAULT 0)",
   "INSERT OR IGNORE INTO safety_control(id,revision) VALUES(1,0)",
   "CREATE TABLE IF NOT EXISTS safety_context(id INTEGER PRIMARY KEY CHECK(id=1),actor_id TEXT NOT NULL,actor_name TEXT NOT NULL,mode TEXT NOT NULL)",
   "CREATE TABLE IF NOT EXISTS safety_guards(id TEXT PRIMARY KEY,ok INTEGER NOT NULL CHECK(ok=1))",
   "CREATE TABLE IF NOT EXISTS safety_person_versions(person_id TEXT PRIMARY KEY,version INTEGER NOT NULL DEFAULT 0)",
   "INSERT OR IGNORE INTO safety_person_versions(person_id,version) SELECT id,0 FROM people",
   "CREATE TABLE IF NOT EXISTS safety_trash(person_id TEXT PRIMARY KEY,deleted_at TEXT NOT NULL,actor_id TEXT NOT NULL,actor_name TEXT NOT NULL,reason TEXT NOT NULL DEFAULT '')",
   "CREATE TABLE IF NOT EXISTS safety_person_history(id TEXT PRIMARY KEY,person_id TEXT NOT NULL,actor_id TEXT NOT NULL,actor_name TEXT NOT NULL,action TEXT NOT NULL,before_json TEXT NOT NULL,after_json TEXT NOT NULL,created_at TEXT NOT NULL)",
   "CREATE INDEX IF NOT EXISTS safety_history_person_time ON safety_person_history(person_id,created_at)",
   "CREATE TABLE IF NOT EXISTS safety_events(id TEXT PRIMARY KEY,kind TEXT NOT NULL,created_at TEXT NOT NULL,actor_id TEXT NOT NULL,actor_name TEXT NOT NULL,details TEXT NOT NULL)",
   "CREATE TABLE IF NOT EXISTS safety_restore_points(id TEXT PRIMARY KEY,created_at TEXT NOT NULL,actor_name TEXT NOT NULL,scope TEXT NOT NULL,sha256 TEXT NOT NULL,bytes INTEGER NOT NULL)",
   "CREATE TABLE IF NOT EXISTS safety_restore_chunks(point_id TEXT NOT NULL REFERENCES safety_restore_points(id) ON DELETE CASCADE,part INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(point_id,part))"
  ];
  const actor="COALESCE((SELECT actor_id FROM safety_context WHERE id=1),'system')", name="COALESCE((SELECT actor_name FROM safety_context WHERE id=1),'Hệ thống / thao tác tương thích')";
  for (const action of ['INSERT','UPDATE','DELETE']) {
   const id=action==='DELETE'?'OLD.id':'NEW.id',before=action==='INSERT'?"''":rowJSON('people','OLD.'),after=action==='DELETE'?"''":rowJSON('people','NEW.');
   sql.push(`CREATE TRIGGER IF NOT EXISTS safety_person_${action.toLowerCase()} AFTER ${action} ON people BEGIN INSERT INTO safety_person_versions(person_id,version) VALUES(${id},1) ON CONFLICT(person_id) DO UPDATE SET version=version+1; INSERT INTO safety_person_history(id,person_id,actor_id,actor_name,action,before_json,after_json,created_at) SELECT lower(hex(randomblob(16))),${id},${actor},${name},'${action.toLowerCase()}',${before},${after},strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE COALESCE((SELECT mode FROM safety_context WHERE id=1),'')<>'restore'; END`);
  }
  await db.batch(sql.map(s=>db.prepare(s)));
 })().catch(e=>{prepared.delete(db);throw e;}));
 return prepared.get(db);
}
export async function initializeSafety(db) {
 await ensureSafetyBase(db);
 const names=new Set((await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results.map(r=>r.name));
 if (!names.has('contact_directory')) { await ensureContactSchema(db); return {ready:false,remaining:45}; }
 const installed=new Set((await db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'safety_rev_%'").all()).results.map(r=>r.name));
 const missing=[];
 // V2 tables are opt-in; do not install triggers for absent tables.
 for(const t of CONTENT.filter(t=>names.has(t)))for(const a of ['INSERT','UPDATE','DELETE']){
  const name='safety_rev_'+t+'_'+a.toLowerCase();if(!installed.has(name))missing.push(`CREATE TRIGGER IF NOT EXISTS ${name} AFTER ${a} ON ${q(t)} BEGIN UPDATE safety_control SET revision=revision+1 WHERE id=1; END`);
 }
 if(missing.length)await db.batch([...missing.slice(0,10).map(s=>db.prepare(s)),db.prepare('UPDATE safety_control SET revision=revision+1 WHERE id=1')]);
 return {ready:missing.length<=10,remaining:Math.max(0,missing.length-10)};
}
export async function monitoringReady(db) {
 const existing=new Set((await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results.map(r=>r.name));
 const installed=new Set((await db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'safety_rev_%'").all()).results.map(r=>r.name));
 return CONTENT.filter(t=>existing.has(t)).every(t=>['INSERT','UPDATE','DELETE'].every(a=>installed.has('safety_rev_'+t+'_'+a.toLowerCase())));
}
export function contextOps(db,user,mode='edit') { return [db.prepare("INSERT INTO safety_context(id,actor_id,actor_name,mode) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET actor_id=excluded.actor_id,actor_name=excluded.actor_name,mode=excluded.mode").bind(user.id,user.name,mode)]; }
export const endContext=db=>db.prepare('DELETE FROM safety_context WHERE id=1');
export const audit=(db,user,kind,details={})=>db.prepare('INSERT INTO safety_events(id,kind,created_at,actor_id,actor_name,details) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),kind,new Date().toISOString(),user.id,user.name,JSON.stringify(details));
export const revisionGuard=(db,revision,id)=>db.prepare('INSERT INTO safety_guards(id,ok) SELECT ?,CASE WHEN revision=? THEN 1 ELSE 0 END FROM safety_control WHERE id=1').bind(id,revision);
export const personGuard=(db,id,version,key)=>db.prepare('INSERT INTO safety_guards(id,ok) SELECT ?,CASE WHEN COALESCE((SELECT version FROM safety_person_versions WHERE person_id=?),0)=? THEN 1 ELSE 0 END').bind(key,id,version);
export async function siteSnapshot(db,{origin='',contentOnly=false}={}) {
 const existing=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND substr(name,1,7)<>'sqlite_' AND substr(name,1,4)<>'_cf_'").all()).results.map(r=>r.name);
 const presentV2=V2_TABLES.filter(t=>existing.includes(t));
  if(presentV2.length&&presentV2.length!==V2_TABLES.length)fail('Thiếu bảng quan hệ v2 trong cơ sở dữ liệu. Không xuất bản sao thiếu dữ liệu.',409);
  const unknown=existing.filter(t=>!Object.hasOwn(columns,t)&&!INTERNAL.has(t));
 if(unknown.length)fail('Có bảng dữ liệu chưa được hỗ trợ trong bản sao an toàn: '+unknown.join(', ')+'. Không xuất bản sao thiếu dữ liệu.',409);
 const names=Object.keys(columns).filter(t=>existing.includes(t)&&(!contentOnly||CONTENT.includes(t)));
 // D1 denies the table-valued pragma_table_info join. Compile a zero-row
 // projection for each allowlisted table in one read. Qualified identifiers
 // require every expected column to exist. UNION also requires equal column
 // counts, so an extra column fails even for empty tables. Order is irrelevant.
 const checks=names.map(t=>{
  const cols=columns[t].map(c=>'src.'+q(c==='payload_hex'?'payload':c));
  return '(SELECT count(*) FROM (SELECT * FROM '+q(t)+
   ' UNION ALL SELECT '+cols.join(',')+' FROM '+q(t)+' AS src LIMIT 0)) AS '+q(t);
 });
 if(!checks.length)fail('Không có bảng dữ liệu để sao lưu.',409);
 try{
  const verified=await db.prepare('SELECT '+checks.join(',')).first();
  if(!verified||names.some(t=>verified[t]!==0))throw Error('SCHEMA_CHECK_FAILED');
 }catch{
  // Only diagnose the offending table on the failure path.
  for(const t of names){
   const info=await db.prepare('PRAGMA table_info('+q(t)+')').all();
   const actual=info.results.map(r=>r.name).sort().join('|');
   const expected=columns[t].map(c=>c==='payload_hex'?'payload':c).sort().join('|');
   if(actual!==expected)fail('Cấu trúc bảng '+t+' đã thay đổi. Cần cập nhật công cụ sao lưu; không bỏ sót cột dữ liệu.',409);
  }
  fail('Không xác minh được cấu trúc các bảng. Đã dừng để tránh sao lưu thiếu dữ liệu.',409);
 }
 const parts=names.map(t=>`SELECT '${t}' t,CAST(${q(columns[t][0]==='seq'?'id':columns[t][0])} AS TEXT) k,${rowJSON(t)} r FROM ${q(t)}`);
 parts.push("SELECT '__revision__','1',json_object('revision',revision) FROM safety_control WHERE id=1");
 const sql=snapshotQuery(parts,MAX_ARCHIVE);
 const rows=(await db.prepare(sql).all()).results,budget=JSON.parse(rows.find(x=>x.t==='__budget__')?.r||'{}');
 if(budget.bytes>MAX_ARCHIVE||budget.n>50000)fail('Dữ liệu vượt giới hạn bản sao trình duyệt (8 MB / 50.000 dòng). Cần xuất D1 SQL; không xuất thiếu dữ liệu.',413);
 const data=Object.fromEntries(names.map(t=>[t,[]]));let revision=0;
 for(const r of rows){if(r.t==='__revision__')revision=JSON.parse(r.r).revision;else if(Object.hasOwn(data,r.t))data[r.t].push(JSON.parse(r.r));}
 const serialized=JSON.stringify(data),backup={format:FORMAT,createdAt:new Date().toISOString(),origin,excluded:['sessions','rate_limits','internal restore checkpoints'],data,sha256:await sha256(serialized)};
 if(new TextEncoder().encode(JSON.stringify(backup)).length>MAX_ARCHIVE)fail('Bản sao vượt 8 MB. Cần xuất D1 SQL; dữ liệu chưa bị thay đổi.',413);
 return {backup,revision};
}
export async function validateArchive(backup) {
 const legacy=backup?.format==='giapha-d1-v1';
 if(!legacy&&backup?.format!==FORMAT)fail('Không nhận dạng được bản sao gia phả.');
 const data=backup?.data;if(!data||Array.isArray(data)||typeof data!=='object')fail('Thiếu dữ liệu sao lưu.');
 const keys=Object.keys(data);if(keys.some(t=>!Object.hasOwn(columns,t)))fail('Bản sao có bảng dữ liệu không được phép.');
  if(V2_CONTENT.some(t=>keys.includes(t))&&!V2_CONTENT.every(t=>keys.includes(t)))fail('Bản sao thiếu một phần quan hệ gia phả v2.');
 const required=['family_settings','people','events','posts','albums','album_media','media_payload'];
 if(required.some(t=>!Array.isArray(data[t]))||data.family_settings.length!==1)fail('Bản sao thiếu phần dữ liệu bắt buộc.');
 if(!legacy&&(!Array.isArray(data.safety_trash)||backup.sha256!==await sha256(JSON.stringify(data))))fail('Mã kiểm tra toàn vẹn không khớp hoặc thiếu thùng rác.');
 const ids={};let total=0;
 for(const t of keys){const rows=data[t],cols=columns[t];if(!Array.isArray(rows)||(total+=rows.length)>50000)fail('Quá nhiều dòng trong bản sao.');ids[t]=new Set();const seq=new Set();
  for(const r of rows){if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).sort().join('|')!==cols.slice().sort().join('|'))fail('Cấu trúc bảng không hợp lệ: '+t);
   const key=r[cols[0]==='seq'?'id':cols[0]];if(typeof key!=='string'||!key||key.length>200||ids[t].has(key))fail('Khóa dữ liệu trùng hoặc không hợp lệ: '+t);ids[t].add(key);
   for(const c of cols){const v=r[c];if(v===null&&((t==='users'&&c==='last_login_at')||(t==='genealogy_v2_parent_sets'&&c==='parent_b')))continue;if(numeric.has(c)){if(!Number.isSafeInteger(v)||v<0)fail('Giá trị số không hợp lệ: '+t+'.'+c);}else if(typeof v!=='string'||v.includes('\u0000')||new TextEncoder().encode(v).length>1500000)fail('Giá trị không hợp lệ: '+t+'.'+c);}
   if('seq' in r){if(r.seq<1||seq.has(r.seq))fail('Số thứ tự bị trùng.');seq.add(r.seq);}
  }
 }
 const report=reviewGenealogy(data.people,{limit:1000});
 if(report.totals.error)fail('Bản sao có lỗi quan hệ gia phả: '+report.issues.filter(x=>x.severity==='error').slice(0,3).map(x=>x.message).join(' '));
 if(data.people.some(p=>!['male','female'].includes(p.gender)||p.generation<1||p.generation>100))fail('Giới tính hoặc số đời không hợp lệ.');
 const links=[['album_media','album_id','albums'],['media_payload','id','album_media'],['discussion_replies','discussion_id','discussions'],['contact_meta','message_id','public_messages'],['contact_files','message_id','public_messages'],['safety_trash','person_id','people']];
 for(const [t,c,parent] of links)for(const r of data[t]||[])if(!ids[parent]?.has(r[c]))fail('Liên kết bị thiếu: '+t+'.'+c);
 // V2 archives are strictly checked before any destructive restore statements.
  const spouseKeys=new Set(),parentKeys=new Set();
  for(const r of data.genealogy_v2_partnerships||[]){
   if(r.kind!=='spouse'||!['proposed','confirmed','disputed'].includes(r.verification)||r.revision<1||
      r.person_a>=r.person_b||!ids.people?.has(r.person_a)||!ids.people?.has(r.person_b))
    fail('Quan hệ phối ngẫu v2 trong bản sao không hợp lệ.');
   const key=JSON.stringify([r.person_a,r.person_b]);
   if(spouseKeys.has(key))fail('Cặp phối ngẫu v2 bị trùng.');spouseKeys.add(key);
  }
  for(const r of data.genealogy_v2_parent_sets||[]){
   if(!['biological','adoptive','guardian','unspecified'].includes(r.kind)||
      !['proposed','confirmed','disputed'].includes(r.verification)||r.revision<1||
      !ids.people?.has(r.child_id)||!ids.people?.has(r.parent_a)||
      r.child_id===r.parent_a||(r.parent_b!==null&&(!ids.people?.has(r.parent_b)||r.parent_a>=r.parent_b||r.child_id===r.parent_b)))
    fail('Nhóm cha mẹ v2 trong bản sao không hợp lệ.');
   const key=JSON.stringify([r.child_id,r.parent_a,r.parent_b,r.kind]);
   if(parentKeys.has(key))fail('Nhóm cha mẹ v2 bị trùng.');parentKeys.add(key);
  }
  for(const r of data.genealogy_v2_change_log||[]){
   if(!['partnership','parent_set'].includes(r.entity_kind)||
      !['propose','confirm','dispute','correct'].includes(r.action))
    fail('Nhật ký quan hệ v2 trong bản sao không hợp lệ.');
  }
  // Graph ancestry is directional child -> known parents. Guardianship alone
  // does not imply ancestry and is excluded from this cycle check.
  const parentGraph=new Map();
  for(const r of data.genealogy_v2_parent_sets||[])if(r.kind!=='guardian'){
   if(!parentGraph.has(r.child_id))parentGraph.set(r.child_id,[]);
   parentGraph.get(r.child_id).push(r.parent_a,...(r.parent_b?[r.parent_b]:[]));
  }
  const done=new Set(),active=new Set();
  for(const root of parentGraph.keys()){
   if(done.has(root))continue;
   active.add(root);
   const stack=[{id:root,index:0}];
   while(stack.length){
    const frame=stack[stack.length-1],parents=parentGraph.get(frame.id)||[];
    if(frame.index>=parents.length){done.add(frame.id);active.delete(frame.id);stack.pop();continue;}
    const next=parents[frame.index++];
    if(active.has(next))fail('Bản sao v2 có vòng lặp cha mẹ.');
    if(!done.has(next)){active.add(next);stack.push({id:next,index:0});}
   }
  }
  const mediaError=mediaProblem(data);if(mediaError)fail(mediaError);
 for(const r of data.contact_files||[]){
  if(/[\\/\r\n]/.test(r.name)||!validBase64(r.data,250000))fail('Tên hoặc dữ liệu tệp đính kèm không hợp lệ.');
  const bytes=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0));
  const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');if(digest!==r.sha256)fail('Tệp đính kèm đã bị thay đổi.');
 }
 if((data.contact_directory||[]).some(r=>r.id!=='main')||(data.contact_directory||[]).length>1)fail('Cấu hình liên lạc không hợp lệ.');
 if((data.contact_meta||[]).some(r=>!['new','processing','resolved'].includes(r.status)||!['general','family_update','find_relative','feedback','documents'].includes(r.category)))fail('Trạng thái hòm thư không hợp lệ.');
 if((data.public_messages||[]).some(r=>![0,1].includes(r.read)))fail('Trạng thái đọc thư không hợp lệ.');
 const restoreData=Object.fromEntries(CONTENT.filter(t=>Object.hasOwn(data,t)).map(t=>[t,data[t]]));
 if(legacy)restoreData.safety_trash=[];
 return {legacy,data:restoreData,counts:Object.fromEntries(Object.entries(restoreData).map(([t,r])=>[t,r.length])),warnings:report.totals.warning,preserved:PRESERVED,fingerprint:await sha256(JSON.stringify(backup))};
}
export function assertV2RestoreCompatibility(incoming,current) {
 const sourceV2=V2_CONTENT.every(t=>Array.isArray(incoming?.[t]));
 const destinationV2=V2_CONTENT.every(t=>Array.isArray(current?.[t]));
 if(sourceV2&&!destinationV2)fail('Bản sao có quan hệ v2 nhưng cơ sở dữ liệu chưa được chuẩn bị an toàn. Chưa có dữ liệu nào thay đổi.',409);
 if(destinationV2&&!sourceV2&&V2_CONTENT.some(t=>current[t].length))
  fail('Bản sao cũ thiếu quan hệ v2 đang được lưu. Không được khôi phục thiếu liên kết; hãy sử dụng bản sao tương thích.',409);
 return {sourceV2,destinationV2};
}
export function restoreStatements(db,data) {
 const names=CONTENT.filter(t=>Object.hasOwn(data,t)),ops=names.slice().reverse().map(t=>db.prepare('DELETE FROM '+q(t)));
 for(const t of names){let chunk=[],size=2;const flush=()=>{if(!chunk.length)return;const cols=columns[t];ops.push(db.prepare('INSERT INTO '+q(t)+'('+cols.map(c=>q(c==='payload_hex'?'payload':c)).join(',')+') SELECT '+cols.map(c=>c==='payload_hex'?"unhex(json_extract(value,'$.payload_hex'))":"json_extract(value,'$."+c+"')").join(',')+' FROM json_each(?)').bind('['+chunk.join(',')+']'));chunk=[];size=2;};
  for(const row of data[t]){const s=JSON.stringify(row),n=new TextEncoder().encode(s).length;if(n>1400000)fail('Một dòng quá lớn để khôi phục an toàn.',413);if(size+n+1>1400000)flush();chunk.push(s);size+=n+1;}flush();
 }
 return ops;
}
export function checkpointStatements(db,snapshot,user,id) {
 const raw=JSON.stringify(snapshot),chunks=[];let start=0,size=0;
 for(let i=0;i<raw.length;){const cp=raw.codePointAt(i),width=cp>65535?2:1,bytes=cp<128?1:cp<2048?2:cp<65536?3:4;if(size+bytes>1200000){chunks.push(raw.slice(start,i));start=i;size=0;}size+=bytes;i+=width;}
 chunks.push(raw.slice(start));
 const ops=[db.prepare('INSERT INTO safety_restore_points(id,created_at,actor_name,scope,sha256,bytes) VALUES(?,?,?,?,?,?)').bind(id,new Date().toISOString(),user.name,'content-only',snapshot.sha256,new TextEncoder().encode(raw).length)];
 chunks.forEach((text,i)=>ops.push(db.prepare('INSERT INTO safety_restore_chunks(point_id,part,payload) VALUES(?,?,?)').bind(id,i,text)));
 return ops;
}
