import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from './contact-worker.mjs';
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync(new URL('./demo-d1.sql', import.meta.url),'utf8'));
sqlite.exec('PRAGMA foreign_keys=ON');
let injectFailure = false;
function statement(sql,values=[]){
 const args=()=>values.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v);
 return {bind(...next){return statement(sql,next);},async first(){return sqlite.prepare(sql).get(...args())||null;},async all(){return {results:sqlite.prepare(sql).all(...args())};},async run(){
  if(injectFailure && sql.startsWith('INSERT INTO contact_directory'))throw Error('injected restore failure');
  if(/^SELECT/i.test(sql))return {results:sqlite.prepare(sql).all(...args()),meta:{changes:0},success:true};
  return {results:[],meta:sqlite.prepare(sql).run(...args()),success:true};
 }};
}
const DB={prepare:sql=>statement(sql),async batch(ops){sqlite.exec('BEGIN');try{const r=[];for(const op of ops)r.push(await op.run());sqlite.exec('COMMIT');return r;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
const password='test-admin-password-123';
const env={DB,ADMIN_BOOTSTRAP_TOKEN:'test-only-contact-bootstrap-1234567890'};
const origin='https://contact.test';let cookie='',ip=0;
async function api(path,method='GET',body,auth=true,source=origin,extra={}){
 return worker.fetch(new Request(origin+path,{method,headers:{Origin:source,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.'+(++ip%240),...(auth?{Cookie:cookie}:{}),...extra},...(body!==undefined?{body:JSON.stringify(body)}:{})}),env);
}
async function ok(res,status=200){const data=await res.json();assert.equal(res.status,status,JSON.stringify(data));return data;}
const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,1,0,0,0,1]).toString('base64');
const contact={name:'Test Guest',email:'guest@example.org',phone:'+84 912 345 678',subject:'Family update',category:'family_update',message:'Please correct my hometown.',attachments:[{name:'photo.png',mime:'image/png',data:png}]};
const count=t=>sqlite.prepare('SELECT COUNT(*) n FROM '+t).get().n;
const beforeUsers=count('users'),beforePeople=count('people');
let id,backup,preview;
test('contact center integration and safety', async t=>{
 await t.test('existing bootstrap/login remain usable',async()=>{
  const r=await api('/api/auth/bootstrap','POST',{name:'Contact Admin',email:'contact-admin@example.org',password,bootstrapToken:env.ADMIN_BOOTSTRAP_TOKEN},false);
  assert.equal(r.status,200);cookie=r.headers.get('Set-Cookie').split(';')[0];assert.equal((await api('/api/family')).status,200);
 });
 await t.test('unauthenticated and cross-origin requests cannot manage inbox',async()=>{
  assert.equal((await api('/api/admin/contact-messages','GET',undefined,false)).status,401);
  assert.equal((await api('/api/admin/contact-backup','GET',undefined,false)).status,401);
  assert.equal((await api('/api/admin/contact-settings','PATCH',{},true,'https://evil.test')).status,403);
  assert.equal((await api('/api/public/contact','POST',contact,false,'https://evil.test')).status,403);
 });
 await t.test('additive schema preserves messages and family data',async()=>{
  const n=count('public_messages');const list=await ok(await api('/api/admin/contact-messages'));
  assert.equal(list.length,n);assert.equal(count('people'),beforePeople);assert.equal(count('users'),beforeUsers+1);assert.equal(list[0].status,'new');assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
 });
 await t.test('new public form persists metadata and validated attachment atomically',async()=>{
  const n=count('public_messages');const result=await ok(await api('/api/public/contact','POST',contact,false),201);id=result.id;
  assert.equal(count('public_messages'),n+1);const detail=await ok(await api('/api/admin/contact-messages/'+id));
  assert.equal(detail.phone,contact.phone);assert.equal(detail.category,contact.category);assert.equal(detail.subject,contact.subject);assert.equal(detail.attachments.length,1);assert.equal('data' in detail.attachments[0],false);
 });
 await t.test('reject spoofed, active, oversized files and bad metadata without partial insert',async()=>{
  const n=count('public_messages');
  for(const data of [
   {...contact,attachments:[{name:'x.svg',mime:'image/svg+xml',data:Buffer.from('<svg><script>hi</script></svg>').toString('base64')}]},
   {...contact,attachments:[{name:'../x.png',mime:'image/png',data:png}]},
   {...contact,attachments:[{name:'x.pdf',mime:'application/pdf',data:png}]},
   {...contact,attachments:Array(4).fill(contact.attachments[0])},
   {...contact,category:'evil'}, {...contact,phone:'<script>'}, {...contact,email:'a\r\nb@example.org'},
   {...contact,attachments:[{name:'x.png',mime:'image/png',data:Buffer.alloc(250001).toString('base64')}]}
  ])assert.ok((await api('/api/public/contact','POST',data,false)).status>=400);
  assert.equal(count('public_messages'),n);
 });
 await t.test('attachments are admin-only with download and sandbox headers',async()=>{
  const detail=await ok(await api('/api/admin/contact-messages/'+id));const path='/api/admin/contact-messages/'+id+'/files/'+detail.attachments[0].id;
  assert.equal((await api(path,'GET',undefined,false)).status,401);
  const r=await api(path);assert.equal(r.status,200);assert.match(r.headers.get('Content-Disposition'),/^attachment/);assert.match(r.headers.get('Content-Security-Policy'),/sandbox/);assert.equal(r.headers.get('X-Content-Type-Options'),'nosniff');assert.equal(Buffer.from(await r.arrayBuffer()).toString('base64'),png);
 });
 await t.test('status/note save uses optimistic version and does not leak publicly',async()=>{
  const r=await ok(await api('/api/admin/contact-messages/'+id,'PATCH',{status:'processing',note:'Private note',version:0}));assert.equal(r.version,1);
  assert.equal((await api('/api/admin/contact-messages/'+id,'PATCH',{status:'resolved',note:'overwrite',version:0})).status,409);
  assert.equal((await ok(await api('/api/admin/contact-messages/'+id))).note,'Private note');
  assert.equal((await api('/api/admin/contact-messages/'+id,'PATCH',{status:'invalid',note:'',version:1})).status,400);
  const pub=await ok(await api('/api/public'));assert.equal(JSON.stringify(pub).includes('Private note'),false);
 });
 await t.test('search, filter, pagination, unread toggles work',async()=>{
  await ok(await api('/api/admin/contact-messages/'+id+'/read','PATCH',{read:true}));
  const r=await ok(await api('/api/admin/contact-messages?page=1&q=Test&status=processing&read=read&category=family_update'));assert.equal(r.total,1);assert.equal(r.items[0].id,id);
  assert.equal((await ok(await api('/api/admin/contact-messages/summary'))).processing,1);await ok(await api('/api/admin/contact-messages/'+id+'/read','PATCH',{read:false}));
 });
 await t.test('contact directory validates and detects concurrent edit',async()=>{
  const current=await ok(await api('/api/admin/contact-settings'));
  const d=await ok(await api('/api/admin/contact-settings','PATCH',{name:'Contact Board',email:'board@example.org',phone:'0912345678',address:'Sample address',hours:'08:00 - 17:00',version:current.version}));assert.equal(d.version,1);
  assert.equal((await api('/api/admin/contact-settings','PATCH',{...d,version:0})).status,409);
  const pub=await ok(await api('/api/public/contact-settings','GET',undefined,false));assert.equal(pub.email,d.email);assert.equal(pub.version,undefined);
 });
 await t.test('contact backup includes messages, notes, settings, attachments; excludes accounts',async()=>{
  backup=await ok(await api('/api/admin/contact-backup'));assert.equal(backup.format,'giapha-contacts-v1');assert.equal(backup.data.users,undefined);assert.equal(backup.data.people,undefined);assert.equal(backup.data.contact_files.length,1);assert.ok(backup.data.contact_meta.find(m=>m.note==='Private note'));
  preview=await ok(await api('/api/admin/contact-restore','POST',{backup,preview:true}));assert.equal(preview.counts.contact_files,1);
 });
 await t.test('restore rejects corrupt files and stale preview',async()=>{
  const corrupt=structuredClone(backup);corrupt.data.contact_files[0].sha256='bad';assert.equal((await api('/api/admin/contact-restore','POST',{backup:corrupt,preview:true})).status,400);
  await ok(await api('/api/admin/contact-messages/'+id+'/read','PATCH',{read:true}));assert.equal((await api('/api/admin/contact-restore','POST',{backup,...preview,confirm:'RESTORE CONTACTS',password})).status,409);
 });
 await t.test('restore rollback leaves data intact on injected database failure',async()=>{
  preview=await ok(await api('/api/admin/contact-restore','POST',{backup,preview:true}));const n=count('public_messages');injectFailure=true;
  const r=await api('/api/admin/contact-restore','POST',{backup,...preview,confirm:'RESTORE CONTACTS',password});injectFailure=false;
  assert.equal(r.status,500);assert.equal(count('public_messages'),n);assert.equal(count('contact_restore_points'),0);
 });
 await t.test('confirmed restore creates recovery snapshot and preserves admin and family',async()=>{
  const extra=await ok(await api('/api/public/contact','POST',{...contact,attachments:[],subject:'After backup'},false),201);
  preview=await ok(await api('/api/admin/contact-restore','POST',{backup,preview:true}));
  assert.equal((await api('/api/admin/contact-restore','POST',{backup,...preview,confirm:'RESTORE CONTACTS',password:'wrong'})).status,401);
  const result=await ok(await api('/api/admin/contact-restore','POST',{backup,...preview,confirm:'RESTORE CONTACTS',password}));assert.equal(result.restored,true);
  assert.equal((await api('/api/admin/contact-messages/'+extra.id)).status,404);assert.equal(count('people'),beforePeople);assert.equal(count('users'),beforeUsers+1);assert.equal((await api('/api/family')).status,200);
  const checkpoints=await ok(await api('/api/admin/contact-restore-points'));assert.equal(checkpoints.length,1);
  const prior=await ok(await api('/api/admin/contact-restore-points/'+checkpoints[0].id));assert.ok(prior.data.public_messages.some(m=>m.id===extra.id));
 });
 await t.test('bulk deletion cascades files and notes; empty/oversized selection rejected',async()=>{
  assert.equal((await api('/api/admin/contact-messages/bulk-delete','POST',{ids:[]})).status,400);
  assert.equal((await api('/api/admin/contact-messages/bulk-delete','POST',{ids:Array(101).fill(id)})).status,400);
  const r=await ok(await api('/api/admin/contact-messages/bulk-delete','POST',{ids:[id]}));assert.equal(r.count,1);assert.equal(count('contact_files'),0);assert.equal(sqlite.prepare('SELECT * FROM contact_meta WHERE message_id=?').get(id),undefined);assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
 });
 await t.test('legacy family/content endpoints remain available',async()=>{
  assert.equal((await api('/api/family')).status,200);assert.equal((await api('/api/posts')).status,200);assert.equal((await api('/api/admin/backup')).status,200);
 });
 sqlite.close();
});
