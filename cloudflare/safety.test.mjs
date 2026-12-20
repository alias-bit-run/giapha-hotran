// Safety test adapter v2
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from './safety-worker.mjs';
import {sha256,validateArchive,checkpointStatements,initializeSafety} from './safety-store.mjs';
import {encryptArchive,decryptArchive} from '../apps/web/src/backup-crypto.mjs';
import {reviewGenealogy} from '../apps/web/src/data-quality.mjs';
const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('./demo-d1.sql',import.meta.url),'utf8'));sqlite.exec('PRAGMA foreign_keys=ON');
let queryCount=0,maxQueries=0,inject=false,ip=0,cookie='',adminId='';
const queries=[];
function statement(sql,values=[]){
 const run=(kind)=>{queryCount++;queries.push(sql.slice(0,100));assert.ok(queryCount<=50,'D1 Free request query budget exceeded: '+queryCount);assert.ok(Buffer.byteLength(sql)<=100000);assert.ok(values.length<=100);for(const v of values)if(typeof v==='string')assert.ok(Buffer.byteLength(v)<=2000000,'D1 bound string limit');
  if(inject&&sql.startsWith('INSERT INTO "posts"'))throw Error('intentional restore write failure');
  try{const s=sqlite.prepare(sql),args=values.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v);if(kind==='first')return s.get(...args)||null;if(kind==='all')return {results:s.all(...args),success:true};if(s.columns().length)return {results:s.all(...args),meta:{changes:0},success:true};return {results:[],meta:s.run(...args),success:true};}catch(e){console.error('TEST SQL:',sql.slice(0,250),e.message);throw e;}
 };
 return {bind(...args){return statement(sql,args);},async first(){return run('first');},async all(){return run('all');},async run(){return run('run');}};
}
const DB={prepare:sql=>statement(sql),async batch(ops){sqlite.exec('BEGIN');try{const results=[];for(const op of ops)results.push(await op.run());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
const password='ci-safety-admin-password-12345',archivePassword='ci-archive-password-only-12345';
const env={DB,ADMIN_BOOTSTRAP_TOKEN:'ci-only-safety-bootstrap-token-1234567890'};
const origin='https://safety.test';
async function request(path,method='GET',data,options={}){
 queryCount=0;queries.length=0;
 const r=await worker.fetch(new Request(origin+path,{method,headers:{Origin:options.origin??origin,'Content-Type':options.contentType??'application/json','CF-Connecting-IP':'192.0.2.'+(++ip%240),Cookie:options.cookie??cookie},...(data===undefined?{}:{body:JSON.stringify(data)})}),env);
 maxQueries=Math.max(maxQueries,queryCount);return r;
}
const okay=async(r,status=200)=>{const b=await r.json();assert.equal(r.status,status,JSON.stringify(b));return b;};
const rows=t=>sqlite.prepare('SELECT * FROM '+t+' ORDER BY 1').all().map(r=>({...r}));
const count=t=>sqlite.prepare('SELECT COUNT(*) n FROM '+t).get().n;
const person=async id=>(await okay(await request('/api/family'))).people.find(p=>p.id===id);
async function exportNow(){return (await okay(await request('/api/admin/safety/export','POST',{password}))).backup;}
async function preview(backup){return okay(await request('/api/admin/safety/restore','POST',{backup,preview:true}));}
async function restore(backup,p){return request('/api/admin/safety/restore','POST',{backup,fingerprint:p.fingerprint,revision:p.revision,confirm:'RESTORE CONTENT',password});}
async function syntheticCookie(id,role,forced=false){const template=sqlite.prepare('SELECT * FROM users WHERE id=?').get(adminId);sqlite.prepare('INSERT INTO users(id,name,email,password_hash,role,status,created_at,must_change_password) VALUES(?,?,?,?,?,?,?,?)').run(id,id,id+'@example.org',template.password_hash,role,'active',new Date().toISOString(),Number(forced));const raw=crypto.getRandomValues(new Uint8Array(32));const value=[...raw].map(x=>x.toString(16).padStart(2,'0')).join('');sqlite.prepare('INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,?)').run(await sha256(value),id,Date.now()+600000);return 'family_session='+value;}
let root,child,backup;
test('safety platform integration',async t=>{
 await t.test('bootstrap and additive initialization preserve current records',async()=>{
  const people=rows('people'),users=count('users'),messages=rows('public_messages');
  const r=await request('/api/auth/bootstrap','POST',{name:'Safety Admin',email:'safety-admin@example.org',password,bootstrapToken:env.ADMIN_BOOTSTRAP_TOKEN},{cookie:''});const auth=await okay(r);adminId=auth.user.id;cookie=r.headers.get('set-cookie').split(';')[0];
  let ready=false;for(let i=0;i<10;i++){const data=await okay(await request('/api/admin/safety/init','POST',{}));if(data.ready){ready=true;break;}}assert.ok(ready);
  assert.deepEqual(rows('people'),people);assert.deepEqual(rows('public_messages'),messages);assert.equal(count('users'),users+1);
  assert.equal((await okay(await request('/api/admin/safety/status'))).ready,true);assert.equal((await okay(await request('/api/health'))).safetyEdition,'safety-v1');
 });
 await t.test('guest, member and forced-password accounts cannot use privileged safety routes',async()=>{
  const member=await syntheticCookie('safety-member','member'),forced=await syntheticCookie('safety-forced','admin',true);
  for(const [path,method,data] of [['/api/admin/safety/status','GET'],['/api/admin/safety/quality','GET'],['/api/admin/safety/history','GET'],['/api/admin/safety/trash','GET'],['/api/admin/safety/relationships','GET'],['/api/admin/safety/relationships','POST',{}],['/api/admin/safety/relationships/review','POST',{}],['/api/admin/safety/export','POST',{password}],['/api/admin/safety/restore','POST',{}],['/api/admin/restore','POST',{}],['/api/people','POST',{name:'No',gender:'male',generation:1}],['/api/people/import','POST',{people:[]}],['/api/people/bulk-province','POST',{}]]){
   assert.equal((await request(path,method,data,{cookie:''})).status,401,path);
   assert.equal((await request(path,method,data,{cookie:member})).status,403,path);
   assert.equal((await request(path,method,data,{cookie:forced})).status,403,path);
  }
  assert.equal((await request('/api/family','GET',undefined,{cookie:member})).status,200);
   assert.equal((await request('/api/admin/safety/relationships','GET')).status,404,'production admin must not access staging-only v2 endpoints');
  assert.equal((await request('/api/admin/safety/export','POST',{password},{origin:'https://other.test'})).status,403);
  assert.equal((await request('/api/admin/safety/export','POST',{password},{contentType:'text/plain'})).status,415);
  assert.equal((await request('/api/admin/safety/export','POST',{})).status,428);
  assert.equal((await request('/api/admin/safety/export','POST',{password:'wrong'})).status,401);
 });
 await t.test('profile editing records the actor and rejects stale saves and ancestry cycles',async()=>{
  root=await okay(await request('/api/people','POST',{name:'Safety Parent',gender:'male',generation:1,birth:'1900',parentIds:[],spouseId:''}),201);
  child=await okay(await request('/api/people','POST',{name:'Safety Child',gender:'female',generation:2,birth:'1930',parentIds:[root.id],spouseId:''}),201);
  assert.equal(root.recordVersion,1);assert.equal(child.recordVersion,1);
  const edited=await okay(await request('/api/people/'+child.id,'PATCH',{bio:'First correction',recordVersion:child.recordVersion}));assert.equal(edited.recordVersion,2);
  assert.equal((await request('/api/people/'+child.id,'PATCH',{bio:'Stale overwrite',recordVersion:1})).status,409);
  assert.equal((await request('/api/people/'+root.id,'PATCH',{parentIds:[child.id],recordVersion:1})).status,400);
  assert.equal((await person(child.id)).bio,'First correction');
  const history=await okay(await request('/api/admin/safety/history?person='+child.id));assert.ok(history.items.some(h=>h.actor==='Safety Admin'&&h.action==='update'&&h.fields.includes('bio')));
 });
 await t.test('undo restores one change and never overwrites a newer edit',async()=>{
  let h=(await okay(await request('/api/admin/safety/history?person='+child.id))).items.find(h=>h.action==='update');
  await okay(await request('/api/admin/safety/history/'+h.id+'/undo','POST',{confirm:'UNDO'}));assert.equal((await person(child.id)).bio,undefined);
  const now=await person(child.id);await okay(await request('/api/people/'+child.id,'PATCH',{bio:'New approved fact',recordVersion:now.recordVersion}));
  assert.equal((await request('/api/admin/safety/history/'+h.id+'/undo','POST',{confirm:'UNDO'})).status,409);assert.equal((await person(child.id)).bio,'New approved fact');
 });
 await t.test('archive linked profiles without deleting their facts or relationship edges',async()=>{
  const initial=sqlite.prepare('SELECT * FROM people WHERE id=?').get(root.id),n=count('people');
  const r=await request('/api/people/'+root.id,'DELETE',{recordVersion:(await person(root.id)).recordVersion});assert.equal(r.status,204);assert.equal(count('people'),n);assert.deepEqual(sqlite.prepare('SELECT * FROM people WHERE id=?').get(root.id),initial);
  assert.equal(await person(root.id),undefined);
  const current=await person(child.id);await okay(await request('/api/people/'+child.id,'PATCH',{parentIds:[],bio:'Updated while parent archived',recordVersion:current.recordVersion}));
  assert.deepEqual(JSON.parse(sqlite.prepare('SELECT parent_ids FROM people WHERE id=?').get(child.id).parent_ids),[root.id]);
  const trash=await okay(await request('/api/admin/safety/trash')),entry=trash.find(x=>x.person_id===root.id);assert.ok(entry);
  await okay(await request('/api/admin/safety/trash/'+root.id+'/restore','POST',{recordVersion:entry.recordVersion}));assert.ok(await person(root.id));assert.deepEqual((await person(child.id)).parentIds,[root.id]);
 });
 await t.test('bulk import and province edit preserve revision checks and attribution',async()=>{
  const imported=await okay(await request('/api/people/import','POST',{people:[{name:'Imported Person',gender:'male',generation:1,province:'ha-noi'}]}),201);assert.equal(imported.imported,1);const p=imported.people[0];assert.ok(p.recordVersion>0);
  const good={ids:[p.id],province:'bac-ninh',recordVersions:{[p.id]:p.recordVersion}};
  await okay(await request('/api/people/bulk-province','POST',good));assert.equal((await person(p.id)).province,'bac-ninh');
  assert.equal((await request('/api/people/bulk-province','POST',good)).status,409);
  const h=await okay(await request('/api/admin/safety/history?person='+p.id));assert.ok(h.items.some(x=>x.actor==='Safety Admin'&&x.fields.includes('province')));
 });
 await t.test('quality inspection finds known hazards without changing any record',async()=>{
  const before=rows('people');const report=await okay(await request('/api/admin/safety/quality'));assert.equal(report.changedRecords,0);assert.deepEqual(rows('people'),before);
  const data=[{id:'a',name:'Same Name',birth:'1900',death:'1899',generation:2,parentIds:['b']},{id:'b',name:'Same Name',birth:'1900',generation:1,parentIds:['a']},{id:'c',name:'Orphan',parentIds:['missing']}];const snapshot=JSON.stringify(data),r=reviewGenealogy(data);assert.ok(r.issues.some(x=>x.code==='ancestry_cycle'));assert.ok(r.issues.some(x=>x.code==='possible_duplicate'));assert.ok(r.issues.some(x=>x.code==='death_before_birth'));assert.ok(r.issues.some(x=>x.code==='missing_parent'));assert.equal(JSON.stringify(data),snapshot);
  const deep=Array.from({length:15000},(_,i)=>({id:String(i),name:'Person '+i,generation:i+1,parentIds:i?[String(i-1)]:[]}));assert.equal(reviewGenealogy(deep).totals.error,0);
 });
 await t.test('full archive includes contact files, media, accounts and history, excludes live sessions',async()=>{
  const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,1,0,0,0,1]).toString('base64');
  await okay(await request('/api/public/contact','POST',{name:'Safety Guest',email:'archive@example.org',subject:'Archive attachment',category:'documents',message:'A private test file',attachments:[{name:'proof.png',mime:'image/png',data:png}]},{cookie:''}),201);
  const album=sqlite.prepare('SELECT id FROM albums LIMIT 1').get().id;sqlite.prepare('INSERT INTO album_media(id,album_id,name,mime,size) VALUES(?,?,?,?,?)').run('safety-photo',album,'test.png','image/png',16);sqlite.prepare('INSERT INTO media_payload(id,payload) VALUES(?,?)').run('safety-photo',Buffer.from(png,'base64'));
  backup=await exportNow();assert.equal(backup.format,'giapha-site-v1');assert.equal(backup.data.sessions,undefined);assert.equal(backup.data.rate_limits,undefined);assert.equal(backup.data.people.length,count('people'));assert.equal(backup.data.users.length,count('users'));assert.ok(backup.data.users.find(u=>u.id===adminId).password_hash.startsWith('pbkdf2:'));assert.equal(backup.data.contact_files.length,1);assert.ok(backup.data.safety_person_history.length>0);assert.equal(backup.data.media_payload.find(x=>x.id==='safety-photo').payload_hex,Buffer.from(png,'base64').toString('hex').toUpperCase());
  const full=structuredClone(backup);sqlite.exec('CREATE TABLE future_private_table(id TEXT PRIMARY KEY,secret TEXT)');assert.equal((await request('/api/admin/safety/export','POST',{password})).status,409);sqlite.exec('DROP TABLE future_private_table');backup=full;
 });
 await t.test('duplicate backup is version bound, admin-only and preserves all content',async()=>{
  const records=sqlite.prepare('SELECT p.id,v.version FROM people p JOIN safety_person_versions v ON p.id=v.person_id LEFT JOIN safety_trash t ON p.id=t.person_id WHERE t.person_id IS NULL ORDER BY p.id LIMIT 2').all();
  const recordVersions=Object.fromEntries(records.map(x=>[x.id,x.version]));
  const ids={keepId:records[0].id,otherId:records[1].id,recordVersions};
  const impact=await okay(await request('/api/admin/safety/duplicates/impact','POST',ids));
  const route='/api/admin/safety/duplicates/backup',payload={...ids,revision:impact.revision,password,confirm:'PREPARE DUPLICATE BACKUP'};
  const member=await syntheticCookie('duplicate-backup-member','member');
  assert.equal((await request(route,'POST',payload,{cookie:''})).status,401);
  assert.equal((await request(route,'POST',payload,{cookie:member})).status,403);
  assert.equal((await request(route,'POST',payload,{origin:'https://foreign.test'})).status,403);
  assert.equal((await request(route,'POST',{...payload,password:''})).status,428);
  assert.equal((await request(route,'POST',{...payload,revision:impact.revision+1})).status,409);
  const before=rows('people'),users=rows('users'),media=rows('album_media'),points=count('safety_restore_points');
  const result=await okay(await request(route,'POST',payload));
  assert.equal(result.receipt.revision,impact.revision);assert.equal(result.receipt.canMerge,false);
  const {checkSavedBackup,fileDigest}=await import('../apps/web/src/duplicate-impact-recovery.mjs');
  const file=new Blob([JSON.stringify(await encryptArchive(result.backup,archivePassword))]);
  const digest=await fileDigest(await file.arrayBuffer());
  const checked=await checkSavedBackup(file,archivePassword,{...result.receipt,digest},impact.graph);
  assert.equal(checked.records.length,2);
  assert.equal(checked.canMerge,false);
  assert.equal(result.receipt.downloadVerified,false);assert.equal(result.receipt.restorePreviewValidated,true);
  assert.equal(result.receipt.sha256,result.backup.sha256);
  assert.deepEqual(result.receipt.ids,[ids.keepId,ids.otherId]);
  assert.ok(result.backup.data.users.length>0);assert.ok(result.backup.data.contact_files.length>0);
  assert.deepEqual(rows('people'),before);assert.deepEqual(rows('users'),users);assert.deepEqual(rows('album_media'),media);
  assert.equal(count('safety_restore_points'),points);assert.equal(count('safety_guards'),0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM safety_events WHERE kind='duplicate-backup-prepared'").get().n,1);
 });
 await t.test('encrypted files reject wrong passwords, tampering and dangerous KDF parameters',async()=>{
  const encrypted=await encryptArchive(backup,archivePassword),text=JSON.stringify(encrypted);assert.equal(text.includes('Safety Admin'),false);assert.equal(text.includes('pbkdf2:'),false);assert.deepEqual(await decryptArchive(encrypted,archivePassword),backup);
  await assert.rejects(()=>decryptArchive(encrypted,'wrong-password-12345'));
  await assert.rejects(()=>decryptArchive({...encrypted,iterations:999999999},archivePassword));
  const bad=structuredClone(encrypted);bad.ciphertext=(bad.ciphertext[0]==='A'?'B':'A')+bad.ciphertext.slice(1);await assert.rejects(()=>decryptArchive(bad,archivePassword));
  const second=await encryptArchive(backup,archivePassword);assert.notEqual(second.iv,encrypted.iv);assert.notEqual(second.salt,encrypted.salt);
 });
 await t.test('restore preview does not mutate content and rejects corrupted structures',async()=>{
  const before=rows('people');const p=await preview(backup);assert.equal(p.scope,'content-only');assert.equal(p.accountsUnchanged,true);assert.deepEqual(rows('people'),before);
  const modified=structuredClone(backup);modified.data.people[0].name='tampered';assert.equal((await request('/api/admin/safety/restore','POST',{backup:modified,preview:true})).status,400);
  const cycle=structuredClone(backup);cycle.data.people[0].parent_ids=JSON.stringify([cycle.data.people[0].id]);cycle.sha256=await sha256(JSON.stringify(cycle.data));assert.equal((await request('/api/admin/safety/restore','POST',{backup:cycle,preview:true})).status,400);
  const malformed=structuredClone(backup);malformed.data.public_messages[0].read=5;malformed.sha256=await sha256(JSON.stringify(malformed.data));assert.equal((await request('/api/admin/safety/restore','POST',{backup:malformed,preview:true})).status,400);
  assert.equal((await request('/api/admin/safety/restore','POST',{backup,...p,confirm:'RESTORE CONTENT'})).status,428);
 });
 await t.test('changes after preview are detected before any restore writes',async()=>{
  const p=await preview(backup),current=await person(child.id);await okay(await request('/api/people/'+child.id,'PATCH',{bio:'Changed after preview',recordVersion:current.recordVersion}));
  assert.equal((await restore(backup,p)).status,409);assert.equal((await person(child.id)).bio,'Changed after preview');
 });
 await t.test('injected SQL failure rolls back content, checkpoints and revision guards',async()=>{
  const p=await preview(backup),before=rows('people'),points=count('safety_restore_points');inject=true;const r=await restore(backup,p);inject=false;assert.equal(r.status,409);assert.deepEqual(rows('people'),before);assert.equal(count('safety_restore_points'),points);assert.equal(count('safety_context'),0);assert.equal(count('safety_guards'),0);
 });
 await t.test('successful recovery preserves users/sessions and stores an intact previous checkpoint',async()=>{
  const users=rows('users'),sessions=rows('sessions'),requests=rows('membership_requests'),beforeBio=(await person(child.id)).bio;
  const p=await preview(backup),result=await okay(await restore(backup,p));assert.equal(result.accountsUnchanged,true);assert.deepEqual(rows('users'),users);assert.deepEqual(rows('sessions'),sessions);assert.deepEqual(rows('membership_requests'),requests);
  assert.equal((await person(child.id)).bio,backup.data.people.find(x=>x.id===child.id).bio);
  const prior=await okay(await request('/api/admin/safety/checkpoints/'+result.checkpoint));assert.equal(prior.data.people.find(x=>x.id===child.id).bio,beforeBio);assert.equal(prior.data.users,undefined);
  assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);assert.equal(count('safety_context'),0);assert.equal(count('safety_guards'),0);
  assert.equal(sqlite.prepare('SELECT hex(payload) h FROM media_payload WHERE id=?').get('safety-photo').h,backup.data.media_payload.find(x=>x.id==='safety-photo').payload_hex);
 });
 await t.test('legacy family archives preserve contact data and still require safe confirmation',async()=>{
  const legacy=await okay(await request('/api/admin/backup')),messages=rows('public_messages'),files=rows('contact_files');const p=await okay(await request('/api/admin/restore','POST',{backup:legacy,preview:true}));
  assert.equal(p.counts.public_messages,undefined);await okay(await request('/api/admin/restore','POST',{backup:legacy,revision:p.revision,fingerprint:p.fingerprint,confirm:'RESTORE CONTENT',password}));assert.deepEqual(rows('public_messages'),messages);assert.deepEqual(rows('contact_files'),files);
 });
 await t.test('checkpoint retention and checkpoint encrypted-export source work',async()=>{
  for(let i=0;i<3;i++){const p=await preview(backup);await okay(await restore(backup,p));}
  assert.equal(count('safety_restore_points'),3);assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM safety_restore_chunks WHERE point_id NOT IN (SELECT id FROM safety_restore_points)').get().n,0);
  const point=rows('safety_restore_points')[0];const result=await okay(await request('/api/admin/safety/export','POST',{password,checkpointId:point.id}));assert.equal(result.backup.data.users,undefined);assert.equal(result.backup.scope,'content-only');
 });
 await t.test('snapshot chunks preserve emoji and multibyte text',async()=>{
  queryCount=0;const sample={format:'test',sha256:'test',data:{text:'đ🌳'.repeat(450000)}};const id='unicode-checkpoint';await DB.batch(checkpointStatements(DB,sample,{name:'Test'},id));const joined=sqlite.prepare('SELECT payload FROM safety_restore_chunks WHERE point_id=? ORDER BY part').all(id).map(r=>r.payload).join('');assert.deepEqual(JSON.parse(joined),sample);
 });
 await t.test('GEDCOM privacy, duplicate blocks and atomic simple-family import',async()=>{
  const plan={people:[
   {ref:'@G1@',name:'GEDCOM Unique Father Test',gender:'male',birth:'1890',death:'1960',generation:1},
   {ref:'@G2@',name:'GEDCOM Unique Mother Test',gender:'female',birth:'1892',death:'1970',generation:1},
   {ref:'@G3@',name:'GEDCOM Unique Child Test',gender:'male',birth:'1920',death:'1990',generation:2}
  ],relationships:[
   {type:'partnership',personA:'@G1@',personB:'@G2@'},
   {type:'parent_set',childId:'@G3@',parentA:'@G1@',parentB:'@G2@',kind:'biological'}
  ]};
  const target='/api/admin/safety/gedcom/preview',submit='/api/admin/safety/gedcom/import';
  const member=await syntheticCookie('gedcom-member','member'),forced=await syntheticCookie('gedcom-forced','admin',true);
  for(const path of [target,submit]){
   assert.equal((await request(path,'POST',{plan},{cookie:''})).status,401);
   assert.equal((await request(path,'POST',{plan},{cookie:member})).status,403);
   assert.equal((await request(path,'POST',{plan},{cookie:forced})).status,403);
   assert.equal((await request(path,'POST',{plan},{origin:'https://wrong.test'})).status,403);
  }
  assert.equal((await request(target,'GET')).status,405);
  const initial=rows('people'),users=rows('users'),sessions=rows('sessions');
  const p=await okay(await request(target,'POST',{plan}));
  assert.equal(p.canImport,true);assert.equal(p.v2Ready,false);
  assert.deepEqual(rows('people'),initial,'preview must not write');
  const duplicateRow=sqlite.prepare('SELECT id,name,birth FROM people LIMIT 1').get();
  const dupe={people:[{...plan.people[0],name:duplicateRow.name,birth:duplicateRow.birth}],relationships:[]};
  const d=await okay(await request(target,'POST',{plan:dupe}));
  assert.equal(d.canImport,false);
  assert.ok(d.duplicates.length);
  assert.equal((await request(submit,'POST',{plan:dupe,revision:d.revision,
   fingerprint:d.fingerprint,confirm:'IMPORT GEDCOM'})).status,409);
  assert.equal((await request(submit,'POST',{plan,revision:p.revision,
   fingerprint:p.fingerprint,confirm:'WRONG'})).status,409);
  const external=await okay(await request('/api/people','POST',
   {name:'Intervening GEDCOM Revision',gender:'male',generation:1,spouseId:'',parentIds:[]}),201);
  assert.equal((await request(submit,'POST',{plan,revision:p.revision,
   fingerprint:p.fingerprint,confirm:'IMPORT GEDCOM'})).status,409,'stale preview blocked');
  const fresh=await okay(await request(target,'POST',{plan}));
  const imported=await okay(await request(submit,'POST',{plan,revision:fresh.revision,
   fingerprint:fresh.fingerprint,confirm:'IMPORT GEDCOM'}),201);
  assert.equal(imported.imported,3);assert.equal(imported.relationships,2);
  assert.equal(imported.accountsPreserved,true);
  const family=sqlite.prepare("SELECT * FROM people WHERE name LIKE 'GEDCOM Unique % Test'").all();
  assert.equal(family.length,3);
  const get=name=>family.find(p=>p.name===name);
  const dad=get(plan.people[0].name),mom=get(plan.people[1].name),child=get(plan.people[2].name);
  assert.equal(dad.spouse_id,mom.id);assert.equal(mom.spouse_id,dad.id);
  assert.deepEqual(new Set(JSON.parse(child.parent_ids)),new Set([dad.id,mom.id]));
  assert.deepEqual(rows('people').filter(p=>initial.some(x=>x.id===p.id)),initial);
  assert.deepEqual(rows('users'),users);assert.deepEqual(rows('sessions'),sessions);
  assert.equal((await okay(await request(target,'POST',{plan}))).canImport,false,'no blind retry');
  assert.equal(count('safety_context'),0);assert.equal(count('safety_guards'),0);
 });
 await t.test('duplicate review uses admin-only audited decisions without ever merging identities',async()=>{
  const a='/api/admin/safety/duplicates/reviews',b='/api/admin/safety/duplicates/review';
  const member=await syntheticCookie('duplicate-review-member','member');
  assert.equal((await request(a,'GET',undefined,{cookie:''})).status,401);
  assert.equal((await request(a,'GET',undefined,{cookie:member})).status,403);
  const records=sqlite.prepare("SELECT p.id,v.version FROM people p JOIN safety_person_versions v ON v.person_id=p.id LEFT JOIN safety_trash t ON t.person_id=p.id WHERE t.person_id IS NULL ORDER BY p.id LIMIT 2").all();
  assert.equal(records.length,2);
  const [first,second]=records;
  const impactRoute='/api/admin/safety/duplicates/impact';
  const impactBody={keepId:first.id,otherId:second.id,recordVersions:{
   [first.id]:first.version,[second.id]:second.version
  }};
  assert.equal((await request(impactRoute,'POST',impactBody,{cookie:''})).status,401);
  assert.equal((await request(impactRoute,'POST',impactBody,{cookie:member})).status,403);
  assert.equal((await request(impactRoute,'POST',impactBody,{origin:'https://foreign.test'})).status,403);
  const beforeImpact=rows('people'),beforeEvents=rows('safety_events');
  const impact=await okay(await request(impactRoute,'POST',impactBody));
  assert.equal(impact.canMerge,false);assert.equal(impact.complete,false);
  assert.equal(typeof impact.graph.checked,'boolean');assert.ok(Array.isArray(impact.graph.issues));
  assert.equal(typeof impact.records[0].hasPhoto,'boolean');
  assert.deepEqual(impact.records.map(p=>p.id),[first.id,second.id]);
  assert.equal(impact.records[1].spouseReferences,sqlite.prepare('SELECT COUNT(*) n FROM people WHERE spouse_id=?').get(second.id).n);
  assert.equal(impact.records[1].parentReferences,sqlite.prepare('SELECT COUNT(*) n FROM people p WHERE EXISTS(SELECT 1 FROM json_each(p.parent_ids) j WHERE j.value=?)').get(second.id).n);
  assert.deepEqual(rows('people'),beforeImpact);assert.deepEqual(rows('safety_events'),beforeEvents);
  assert.equal((await request(impactRoute,'POST',{...impactBody,recordVersions:{...impactBody.recordVersions,[first.id]:first.version+1}})).status,409);

  const body={firstId:first.id,secondId:second.id,recordVersions:{
   [first.id]:first.version,[second.id]:second.version
  },decision:'needs_evidence',note:'Need to compare verified ancestor sources'};
  assert.equal((await request(b,'POST',body,{cookie:''})).status,401);
  assert.equal((await request(b,'POST',body,{cookie:member})).status,403);
  assert.equal((await request(b,'POST',body,{origin:'https://foreign.test'})).status,403);
  assert.equal((await request(b,'POST',{...body,note:'bad'})).status,400);
  const users=rows('users'),people=rows('people'),sessions=rows('sessions');
  const result=await okay(await request(b,'POST',body));
  assert.equal(result.recorded,true);assert.equal(result.recordsUnchanged,true);
  assert.deepEqual(rows('people'),people);assert.deepEqual(rows('users'),users);
  assert.deepEqual(rows('sessions'),sessions);
  const list=await okay(await request(a));
  assert.equal(list.items.find(x=>x.id===result.id).decision,'needs_evidence');
  assert.equal((await request(b,'POST',{...body,recordVersions:{[first.id]:-1,
    [second.id]:second.version}})).status,409);
  const changed=await person(first.id);
  await okay(await request('/api/people/'+first.id,'PATCH',{
   bio:'Checked during duplicate review',recordVersion:changed.recordVersion}));
  assert.equal((await request(b,'POST',body)).status,409,'stale decision rejected');
  const updated=await person(first.id),current={...body,
   recordVersions:{[first.id]:updated.recordVersion,[second.id]:second.version},
   decision:'not_duplicate',note:'Different family archive citations and birth records'};
  await okay(await request(b,'POST',current));
  assert.equal((await okay(await request(a))).items.find(x=>x.id===result.id).decision,
   'not_duplicate');
  assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM safety_events WHERE kind='duplicate-review'").get().n,2);
  assert.equal(count('safety_context'),0);assert.equal(count('safety_guards'),0);
 });
 await t.test('scoped branch editor can PATCH own branch only, not genealogy, deletion or cross-branch',async()=>{
  const member=await syntheticCookie('branch-limited-member','member');
  const a=await okay(await request('/api/people','POST',{name:'Branch A Test',gender:'male',
   generation:1,branch:'Chi Alpha CI',parentIds:[],spouseId:''}),201);
  const b=await okay(await request('/api/people','POST',{name:'Branch B Test',gender:'female',
   generation:1,branch:'Chi Beta CI',parentIds:[],spouseId:''}),201);
  const route='/api/admin/safety/branch-editors';
  assert.equal((await request(route,'GET',undefined,{cookie:member})).status,403);
  assert.equal((await request(route,'POST',{userId:'branch-limited-member',branch:'Chi Alpha CI',enabled:true},{cookie:member})).status,403);
  assert.equal((await request(route,'POST',{userId:'branch-limited-member',branch:'Chi Alpha CI',enabled:true},{origin:'https://attacker.test'})).status,403);
  assert.equal((await request('/api/people/'+a.id,'PATCH',
   {bio:'Unauthorized',recordVersion:a.recordVersion},{cookie:member})).status,403);
  assert.equal((await request('/api/branch-editor/access','GET',undefined,{cookie:''})).status,401);
  assert.equal((await request('/api/branch-editor/access','GET',undefined,{cookie:member})).status,200);
  const snapshot=rows('users');
  const granted=await okay(await request(route,'POST',{
   userId:'branch-limited-member',branch:'Chi Alpha CI',enabled:true}));
  assert.equal(granted.updated,true);
  const scope=await okay(await request('/api/branch-editor/access','GET',undefined,{cookie:member}));
  assert.deepEqual(scope.branches,['Chi Alpha CI']);
  const listed=await okay(await request(route));
  assert.ok(listed.grants.some(g=>g.userId==='branch-limited-member'&&g.branch==='Chi Alpha CI'));
  assert.equal((await request('/api/people/'+b.id,'PATCH',
   {bio:'Forbidden other branch',recordVersion:b.recordVersion},{cookie:member})).status,403);
  for(const payload of [
   {branch:'Chi Beta CI',recordVersion:a.recordVersion},
   {generation:4,recordVersion:a.recordVersion},
   {spouseId:b.id,recordVersion:a.recordVersion},
   {parentIds:[b.id],recordVersion:a.recordVersion},
   {gender:'female',recordVersion:a.recordVersion},
   {bio:'OK',parentIds:[],recordVersion:a.recordVersion}
  ])assert.equal((await request('/api/people/'+a.id,'PATCH',payload,{cookie:member})).status,403);
  assert.equal((await request('/api/people/'+a.id,'DELETE',{recordVersion:a.recordVersion},{cookie:member})).status,403);
  assert.equal((await request('/api/people','POST',{name:'Other',gender:'male',generation:1,branch:'Chi Alpha CI'},{cookie:member})).status,403);
  const updated=await okay(await request('/api/people/'+a.id,'PATCH',{
   recordVersion:a.recordVersion,bio:'Edited within Alpha CI',birth:'1934'
  },{cookie:member}));
  assert.equal(updated.bio,'Edited within Alpha CI');assert.equal(updated.branch,'Chi Alpha CI');
  assert.equal(updated.recordVersion,a.recordVersion+1);
  assert.equal((await request('/api/people/'+a.id,'PATCH',{
   bio:'Stale overwrite',recordVersion:a.recordVersion},{cookie:member})).status,409);
  await okay(await request(route,'POST',{
   userId:'branch-limited-member',branch:'Chi Alpha CI',enabled:false}));
  assert.equal((await request('/api/people/'+a.id,'PATCH',{
   bio:'After revocation',recordVersion:updated.recordVersion},{cookie:member})).status,403);
  assert.equal((await okay(await request('/api/branch-editor/access','GET',undefined,{cookie:member}))).canEdit,false);
  assert.equal((await person(a.id)).bio,'Edited within Alpha CI');
  assert.equal((await person(b.id)).bio,undefined);
  assert.deepEqual(rows('users'),snapshot,'branch grants never change global account roles');
  assert.equal(count('safety_context'),0);assert.equal(count('safety_guards'),0);
 });
 await t.test('merge and targeted undo bind admin, backup, direction, versions and atomic graph changes',async()=>{
  sqlite.exec(`DELETE FROM rate_limits WHERE bucket='safety-reauth';
   INSERT INTO people(id,name,generation,parent_ids) VALUES
   ('test-target','Trần A',1,'[]'),('test-source','Trần A',1,'[]'),
   ('test-kid','Trần B',2,'[ "test-source" ]');`);
  const prefix='/api/admin/safety/duplicates/',keepId='test-target',otherId='test-source';
  const member=await syntheticCookie('merge-member','member');
  const prepare=async()=>{
   const recordVersions=Object.fromEntries(sqlite.prepare('SELECT person_id,version FROM safety_person_versions WHERE person_id IN (?,?)').all(keepId,otherId).map(r=>[r.person_id,r.version]));
   const ids={keepId,otherId,recordVersions};
   const impact=await okay(await request(prefix+'impact','POST',ids));
   const result=await okay(await request(prefix+'backup','POST',{...ids,revision:impact.revision,password,confirm:'PREPARE DUPLICATE BACKUP'}));
   return {keepId,otherId,password,confirm:'MERGE test-source INTO test-target',independentCopy:true,receiptId:result.receipt.id,proof:result.backup.mergeProof};
  };
  const merge=(body,options)=>request(prefix+'merge','POST',body,options);
  const b=await prepare();
  assert.equal((await merge(b,{cookie:member})).status,403);
  assert.equal((await merge(b,{origin:'https://foreign.test'})).status,403);
  assert.equal((await merge({...b,proof:'wrong'})).status,409);
  assert.equal((await merge({...b,independentCopy:false})).status,400);
  assert.equal((await merge({...b,password:'wrong'})).status,401);
  const before=rows('people'),users=rows('users');
  sqlite.exec("CREATE TRIGGER fail_merge BEFORE INSERT ON safety_events WHEN NEW.kind='duplicate-merged' BEGIN SELECT RAISE(ABORT,'test'); END");
  assert.equal((await merge(b)).status,409);
  sqlite.exec('DROP TRIGGER fail_merge');
  assert.deepEqual(rows('people'),before);
  assert.equal(count('safety_guards'),0);
  const result=await okay(await merge(b));
  assert.equal(result.updated,1);
  assert.equal((await person('test-kid')).parentIds[0],keepId);
  assert.equal(await person(otherId),undefined);
  assert.equal((await merge(b)).status,409);
  const trash=(await okay(await request('/api/admin/safety/trash'))).find(t=>t.person_id===otherId);
  assert.equal((await request('/api/admin/safety/trash/'+otherId+'/restore','POST',{recordVersion:trash.recordVersion})).status,409);
  const undo=()=>request(prefix+'unmerge','POST',{password,mergeId:result.id,confirm:'UNDO '+result.id});
  assert.equal((await okay(await undo())).undone,true);
  assert.deepEqual(rows('people'),before);
  assert.deepEqual(rows('users'),users);
  assert.equal((await undo()).status,409);
  const again=await prepare();
  sqlite.exec("UPDATE people SET bio='new' WHERE id='test-kid'");
  assert.equal((await merge(again)).status,409);
  const next=await okay(await merge(await prepare()));
  sqlite.exec("UPDATE people SET bio='edited' WHERE id='test-kid'");
  assert.equal((await request(prefix+'unmerge','POST',{password,mergeId:next.id,confirm:'UNDO '+next.id})).status,409);
  assert.equal((await person('test-kid')).bio,'edited');
  sqlite.exec("DELETE FROM rate_limits WHERE bucket='safety-reauth'");
 });
 await t.test('staging v2 routes keep admin, origin, audit and real records safe',async()=>{
  const original=rows('people'),stageOrigin='https://giapha-hotran-staging.example.test';
  const stageEnv={...env,APP_ENV:'staging',RELATIONSHIP_V2_STAGE:'enabled',RELATIONSHIP_V2_STAGING_ORIGIN:stageOrigin};
  const stage=async(path,method='GET',data,options={})=>{
   queryCount=0;queries.length=0;
   return worker.fetch(new Request(stageOrigin+path,{method,headers:{Origin:options.origin??stageOrigin,
    'Content-Type':'application/json',Cookie:options.cookie??cookie},...(data===undefined?{}:{body:JSON.stringify(data)})}),stageEnv);
  };
  assert.equal((await stage('/api/admin/safety/relationships')).status,503);
  sqlite.exec(readFileSync(new URL('./experimental/genealogy-v2-schema.sql',import.meta.url),'utf8'));
  for(let i=0;i<10;i++){if((await initializeSafety(DB)).ready)break;if(i===9)assert.fail('v2 revision triggers not ready');}
  assert.equal((await okay(await stage('/api/admin/safety/status'))).relationshipV2Ready,true);
  const member=await syntheticCookie('v2-stage-member','member');
  assert.equal((await stage('/api/admin/safety/relationships','GET',undefined,{cookie:''})).status,401);
  assert.equal((await stage('/api/admin/safety/relationships','GET',undefined,{cookie:member})).status,403);
  assert.equal((await stage('/api/admin/safety/relationships','POST',{}, {origin:'https://foreign.example.test'})).status,403);
  const ids=sqlite.prepare('SELECT id FROM people p WHERE NOT EXISTS (SELECT 1 FROM safety_trash t WHERE t.person_id=p.id) ORDER BY id LIMIT 2').all().map(r=>r.id);
  assert.equal(ids.length,2);
  const created=await okay(await stage('/api/admin/safety/relationships','POST',{type:'partnership',
   personA:ids[0],personB:ids[1],source:'Synthetic document'}),201);
  assert.equal(created.verification,'proposed');
  assert.ok((await okay(await stage('/api/admin/safety/relationships'))).partnerships.some(x=>x.id===created.id));
  assert.ok((await okay(await stage('/api/admin/safety/relationships/person/'+ids[0]))).partnerships.some(x=>x.id===created.id));
  const reviewed=await okay(await stage('/api/admin/safety/relationships/review','POST',
   {type:'partnership',id:created.id,revision:1,verification:'confirmed',reviewSource:'Reviewed synthetic source'}));
  assert.equal(reviewed.verification,'confirmed');
  const proposal=await okay(await stage('/api/admin/safety/relationships','POST',
   {type:'parent_set',childId:ids[1],parentA:ids[0],kind:'biological',source:'Proposal not yet checked'}),201);
  assert.equal(proposal.verification,'proposed');
  const versions=Object.fromEntries(sqlite.prepare('SELECT person_id,version FROM safety_person_versions WHERE person_id IN (?,?)').all(...ids).map(x=>[x.person_id,x.version]));
  const impact=await okay(await stage('/api/admin/safety/duplicates/impact','POST',{keepId:ids[0],otherId:ids[1],recordVersions:versions}));
  assert.ok(impact.graph.issues.includes('ancestor_descendant'));
  assert.ok(impact.graph.issues.includes('pair_are_partners'));
  assert.equal(impact.canMerge,false);
  const adminGraph=await okay(await stage('/api/family/relationships'));
  assert.equal(adminGraph.available,true);
  assert.equal(adminGraph.visibility,'admin-with-status');
  assert.ok(adminGraph.partnerships.some(x=>x.personA===ids[0]||x.personB===ids[0]));
  assert.ok(adminGraph.parentSets.some(x=>x.verification==='proposed'&&x.source==='Proposal not yet checked'));
  const memberGraph=await okay(await stage('/api/family/relationships','GET',undefined,{cookie:member}));
  assert.equal(memberGraph.visibility,'confirmed-only');
  assert.equal(memberGraph.parentSets.some(x=>x.verification==='proposed'),false);
  assert.ok(memberGraph.partnerships.some(x=>x.verification==='confirmed'));
  assert.ok(memberGraph.partnerships.every(x=>!Object.hasOwn(x,'source')));
  assert.equal((await stage('/api/family/relationships','GET',undefined,{cookie:''})).status,401);
  assert.equal((await stage('/api/admin/safety/relationships/review','POST',
   {type:'partnership',id:created.id,revision:1,verification:'disputed',reviewSource:'Stale'})).status,409);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM genealogy_v2_change_log WHERE entity_id=?').get(created.id).n,2);
  assert.deepEqual(rows('people'),original);
  const disabled=await worker.fetch(new Request(stageOrigin+'/api/admin/safety/relationships',{headers:{Cookie:cookie}}),
   {...stageEnv,APP_ENV:'production'});
  assert.equal(disabled.status,404);
 });
 await t.test('explicit demo mode upgrades legacy test links after password and snapshot confirmation',async t=>{
  const demoOrigin='https://giapha-hotran.hotran.workers.dev';
  const demoEnv={...env,APP_ENV:'demo',RELATIONSHIP_V2_DEMO_MODE:'enabled',RELATIONSHIP_V2_DEMO_ORIGIN:demoOrigin};
  const demoRequest=async(path,method='GET',data,options={})=>{
   queryCount=0;queries.length=0;
   return worker.fetch(new Request(demoOrigin+path,{method,
    headers:{Origin:options.origin??demoOrigin,'Content-Type':'application/json',Cookie:options.cookie??cookie},
    ...(data===undefined?{}:{body:JSON.stringify(data)})}),demoEnv);
  };
  const beforePeople=rows('people'),beforeUsers=rows('users'),beforeSessions=rows('sessions');
  const snapshot=await okay(await demoRequest('/api/admin/safety/relationships/demo-setup'));
  assert.equal(snapshot.demo,true);
  const payload={confirm:'NANG CAP DU LIEU THU',revision:snapshot.revision,fingerprint:snapshot.fingerprint,password};
  assert.equal((await demoRequest('/api/admin/safety/relationships/demo-setup','POST',{...payload,password:'incorrect'})).status,401);
  assert.equal((await demoRequest('/api/admin/safety/relationships/demo-setup','POST',{...payload,confirm:'WRONG'})).status,400);
  assert.equal((await demoRequest('/api/admin/safety/relationships/demo-setup','POST',payload,{origin:'https://attacker.test'})).status,403);
  const member=await syntheticCookie('demo-mode-member','member');
  assert.equal((await demoRequest('/api/admin/safety/relationships/demo-setup','POST',payload,{cookie:member})).status,403);
  // Calling a fresh preview avoids stale revision after failed password rate tracking.
  const fresh=await okay(await demoRequest('/api/admin/safety/relationships/demo-setup'));
  const result=await okay(await demoRequest('/api/admin/safety/relationships/demo-setup','POST',{
   ...payload,revision:fresh.revision,fingerprint:fresh.fingerprint}));
  assert.equal(result.upgraded,true);
  assert.equal(result.legacyPeopleChanged,0);
  assert.deepEqual(rows('people'),beforePeople);
  // One extra synthetic account was intentionally inserted by syntheticCookie.
  assert.deepEqual(rows('users').filter(x=>x.id!=='demo-mode-member'),beforeUsers);
  assert.deepEqual(rows('sessions').filter(x=>x.user_id!=='demo-mode-member'),beforeSessions);
  const status=await okay(await demoRequest('/api/admin/safety/status'));
  assert.equal(status.relationshipV2Mode,'demo');
  assert.equal(status.relationshipV2Ready,true);
  const forbidden=await worker.fetch(new Request(demoOrigin+'/api/admin/safety/relationships',{headers:{Cookie:cookie}}),
   {...demoEnv,APP_ENV:'production'});
  assert.equal(forbidden.status,404);
  await t.test('batch confirmation is admin-only, atomic across types and audited per relationship',async()=>{
   const endpoint='/api/admin/safety/relationships/confirm-batch';
   const graph=await okay(await demoRequest('/api/family/relationships'));
   const pair=graph.partnerships.find(r=>r.id),parent=graph.parentSets.find(r=>r.id);
   assert.equal(pair.type,'partnership');assert.equal(parent.type,'parent_set');
   const items=[pair,parent].map(({id,type,revision})=>({id,type,revision}));
   const submit=(items,options)=>demoRequest(endpoint,'POST',{items,reviewSource:'Test records'},options);
   assert.equal((await submit(items,{cookie:member})).status,403);
   assert.equal((await submit(items,{origin:'https://foreign.example.test'})).status,403);
   assert.equal((await submit([items[0],items[0]])).status,400);
   assert.equal((await submit(Array(101).fill(items[0]))).status,400);
   const logs=count('genealogy_v2_change_log');
   assert.equal((await submit([items[0],{...items[1],revision:999}])).status,409);
   assert.equal(count('genealogy_v2_change_log'),logs);
   assert.equal((await okay(await submit(items))).count,2);
   assert.equal(count('genealogy_v2_change_log'),logs+2);
   assert.equal((await submit(items)).status,409);
   for(const item of items){
    const event=sqlite.prepare("SELECT * FROM genealogy_v2_change_log WHERE action='confirm' AND entity_id=?").get(item.id);
    assert.equal(JSON.parse(event.before_json).verification,'proposed');
    assert.equal(JSON.parse(event.after_json).reviewSource,'Test records');
    assert.equal(JSON.parse(event.after_json).revision,item.revision+1);
   }
   const visible=await okay(await demoRequest('/api/family/relationships','GET',undefined,{cookie:member}));
   assert.ok([...visible.partnerships,...visible.parentSets].every(r=>!r.id&&!r.revision&&!r.source));
   assert.deepEqual(rows('people'),beforePeople);
   const hundred=[];
   for(let i=0;i<100;i++){
    const id='bulk-test-'+i,child='test-child-'+i;
    sqlite.prepare("INSERT INTO people(id,name,generation,parent_ids) VALUES(?,?,2,'[]')").run(child,child);
    sqlite.prepare("INSERT INTO genealogy_v2_parent_sets(id,child_id,parent_a,kind,created_at,created_by) VALUES(?,?,?,'biological',?,?)")
     .run(id,child,parent.parentA,new Date().toISOString(),adminId);
    hundred.push({type:'parent_set',id,revision:1});
   }
   const previous=count('genealogy_v2_change_log');
   assert.equal((await okay(await submit(hundred))).count,100);
   assert.equal(count('genealogy_v2_change_log'),previous+100);
   assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM genealogy_v2_parent_sets WHERE id LIKE 'bulk-test-%' AND verification='confirmed' AND revision=2").get().n,100);
  });
 });
 console.log('Largest observed D1 request:',maxQueries,'queries; production writes: none');sqlite.close();
});

test('duplicate preview compares scoped editors and photos without returning personal data',async()=>{
 const {duplicateMergeImpact}=await import('./duplicate-merge-impact.mjs');
 const local=new DatabaseSync(':memory:');
 try{
  local.exec(`
   CREATE TABLE people(id,branch,photo,parent_ids,spouse_id,name,gender,generation,relation,birth,death);
   INSERT INTO people(id,branch,photo,parent_ids,spouse_id) VALUES ('a','A','private-one','[]',''),('b','B','private-two','[]','');
   UPDATE people SET name='Trần A';
   CREATE TABLE safety_person_versions(person_id,version);
   INSERT INTO safety_person_versions VALUES ('a',1),('b',1);
   CREATE TABLE safety_person_history(person_id);
   CREATE TABLE safety_trash(person_id);
   CREATE TABLE safety_control(id,revision);
   INSERT INTO safety_control VALUES (1,10);
   CREATE TABLE users(id,status,role);
   INSERT INTO users VALUES ('private-a','active','member'),('private-b','active','member'),
    ('private-c','active','member'),('private-off','disabled','member'),('private-admin','active','admin');
  `);
  for(const table of ['people','safety_trash'])for(const op of ['insert','update','delete'])
   local.exec(`CREATE TRIGGER safety_rev_${table}_${op} AFTER ${op} ON ${table} BEGIN SELECT 1; END`);
  function prepare(sql,args=[]){
   assert.match(sql,/^SELECT\s/);
   return {bind:(...values)=>prepare(sql,values),all:()=>({results:local.prepare(sql).all(...args)})};
  }
  const db={prepare,batch:ops=>ops.map(op=>op.all())};
  const preview=(keepId='a',otherId='b')=>duplicateMergeImpact(db,{keepId,otherId,recordVersions:{a:1,b:1}});
  assert.equal((await preview()).branchEditors,null);
  local.exec(`CREATE TABLE safety_branch_editors(user_id,branch);
   INSERT INTO safety_branch_editors VALUES ('private-a','A'),('private-b','A'),
    ('private-c','A'),('private-c','B'),('private-off','B'),('private-admin','B');`);
  const result=await preview();
  assert.deepEqual({...result.branchEditors},{keepOnly:2,sourceOnly:0,shared:1});
  assert.equal(result.photoConflict,true);
  assert.doesNotMatch(JSON.stringify(result),/private-/);
  assert.deepEqual({... (await preview('b','a')).branchEditors},{keepOnly:0,sourceOnly:2,shared:1});
  local.exec("UPDATE people SET branch='A',photo='private-one' WHERE id='b'");
  const same=await preview();
  assert.equal(same.photoConflict,false);
  assert.deepEqual({...same.branchEditors},{keepOnly:0,sourceOnly:0,shared:3});
  local.exec("UPDATE people SET photo='' WHERE id='a'");
  assert.equal((await preview()).photoConflict,null);
 }finally{local.close();}
});

