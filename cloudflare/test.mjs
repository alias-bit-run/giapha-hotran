import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from './worker.mjs';
const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(process.argv[2],'utf8'));
const DB={async batch(ops){sqlite.exec("BEGIN");try{const out=[];for(const op of ops)out.push(await op.run());sqlite.exec("COMMIT");return out;}catch(e){sqlite.exec("ROLLBACK");throw e;}},prepare(s){return {bind(...a){const q=sqlite.prepare(s);return {first:async()=>q.get(...a),all:async()=>({results:q.all(...a)}),run:async()=>({meta:q.run(...a.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v))})};}};}};
const env={DB,ADMIN_BOOTSTRAP_TOKEN:'test-only-token-12345678901234567890'};
const origin='https://test.example';let cookie='';
async function call(p,method='GET',b,auth=true,source=origin){return worker.fetch(new Request(origin+p,{method,headers:{Origin:source,...(auth?{Cookie:cookie}:{}), 'CF-Connecting-IP':'192.0.2.1'},...(b?{body:JSON.stringify(b)}:{})}),env);}
assert.equal((await call('/api/health')).status,200);
assert.equal((await call('/api/family')).status,401);
const publicData=await (await call('/api/public')).json();assert.ok(publicData.posts.length);assert.equal(publicData.people,undefined);
const b={name:'Test Admin',email:'test@example.org',password:'test-password-123',bootstrapToken:env.ADMIN_BOOTSTRAP_TOKEN};
assert.equal((await call('/api/auth/bootstrap','POST',b,true,'https://other.example')).status,403);
assert.equal((await call('/api/auth/bootstrap','POST',{...b,bootstrapToken:'wrong'})).status,403);
let r=await call('/api/auth/bootstrap','POST',b);assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0];assert.ok(r.headers.get('set-cookie').includes('HttpOnly; Secure'));
assert.equal((await call('/api/auth/bootstrap','POST',{...b,email:'second@example.org'})).status,409);
assert.equal((await (await call('/api/family')).json()).people.length,200);
assert.equal((await call('/api/people','POST',{})).status,400);
assert.equal((await call('/api/auth/logout','POST')).status,204);assert.equal((await call('/api/family')).status,401);
assert.equal((await call('/api/auth/login','POST',{email:b.email,password:'wrong'})).status,401);
r=await call('/api/auth/login','POST',b);assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0];assert.equal((await call('/api/family')).status,200);
console.log('PASS: health, public privacy, auth guard, CSRF, bootstrap secret, single admin, secure cookie, 200 people, write blocked, logout, wrong password, login');

for(const path of ['/api/admin/contact-messages','/api/admin/membership-requests','/api/admin/contributions','/api/member/contributions','/api/member/discussions','/api/albums/a1/media']){const r=await call(path);assert.equal(r.status,200,path);assert.ok(Array.isArray(await r.json()));}
assert.equal((await call('/api/admin/contact-messages','GET',null,false)).status,401);
assert.equal((await call('/api/admin/contact-messages/m1/read','PATCH',{read:true})).status,200);
assert.equal(sqlite.prepare("SELECT read FROM public_messages WHERE id='m1'").get().read,1);
assert.equal((await call('/api/admin/contact-messages/m1/read','PATCH',{read:false},true,'https://other.example')).status,403);
assert.equal((await call('/api/admin/activity')).status,200);
assert.ok((await (await call('/api/admin/activity?format=csv')).text()).includes('actor,action,createdAt'));
console.log('PASS: inbox, pending requests, contributions, discussions, album metadata, activity CSV, read status, auth and CSRF');
for(const [path,data] of [['posts',{title:'Test post',content:'Demo',status:'Bản nháp'}],['events',{title:'Test event',date:'2027-02-28',public:false}]]){
 const base='/api/'+path;assert.equal((await call(base,'POST',data,false)).status,401);assert.equal((await call(base,'POST',data,true,'https://other.example')).status,403);
 const r=await call(base,'POST',data);assert.equal(r.status,201);const x=await r.json();assert.equal(x.title,data.title);
 assert.equal((await call(base+'/'+x.id,'PATCH',{title:'Updated'})).status,200);
 assert.equal(sqlite.prepare(`SELECT title FROM ${path} WHERE id=?`).get(x.id).title,'Updated');
 assert.equal((await call(base+'/'+x.id,'DELETE')).status,204);assert.equal((await call(base+'/'+x.id,'DELETE')).status,404);
}
assert.equal((await call('/api/events','POST',{title:'Invalid',date:'2027-02-30'})).status,400);
assert.equal((await call('/api/posts','POST',{title:'Invalid',status:'bad'})).status,400);
console.log('PASS: post and event CRUD, auth, CSRF, validation');

let personResponse=await call('/api/people','POST',{name:'Test Person',generation:2,parentIds:['d41-001']});assert.equal(personResponse.status,201);let person=await personResponse.json();assert.equal((await call('/api/people/'+person.id,'PATCH',{name:'Updated'})).status,200);assert.equal((await call('/api/people/d41-001','PATCH',{parentIds:[person.id]})).status,400);assert.equal((await call('/api/people/d41-001','DELETE')).status,409);assert.equal((await call('/api/people/'+person.id,'DELETE')).status,204);assert.equal((await (await call('/api/family')).json()).people.length,200);console.log('PASS: person CRUD, cycle guard, referenced deletion guard');
const created=await call('/api/admin/users','POST',{name:'Test Member',email:'new@example.org',role:'member'});assert.equal(created.status,201);const member=await created.json();const adminCookie=cookie;
let mr=await call('/api/auth/login','POST',{email:member.email,password:member.temporaryPassword});assert.equal(mr.status,200);cookie=mr.headers.get('set-cookie').split(';')[0];assert.equal((await call('/api/family')).status,403);assert.equal((await call('/api/auth/change-password','POST',{currentPassword:member.temporaryPassword,newPassword:'new-password-123456'})).status,200);assert.equal((await call('/api/family')).status,200);assert.equal((await call('/api/admin/users')).status,403);cookie=adminCookie;assert.equal((await call('/api/admin/users/'+member.id,'DELETE')).status,204);assert.equal((await call('/api/admin/users/'+member.id+'/unlock','POST')).status,200);assert.equal((await call('/api/admin/users/'+member.id+'/reset-password','POST')).status,200);console.log('PASS: account creation, forced password change, member access guard, disable, unlock, reset');
const join={name:'New Relative',email:'relative@example.org',password:'relative-password-123',reason:'Family'};
assert.equal((await call('/api/auth/membership-requests','POST',join,false)).status,201);
assert.equal((await call('/api/auth/membership-requests','POST',join,false)).status,409);
const requestId=sqlite.prepare('SELECT id FROM membership_requests WHERE email=?').get(join.email).id;
assert.equal((await call('/api/admin/membership-requests/'+requestId+'/approve','POST',null,false)).status,401);
assert.equal((await call('/api/admin/membership-requests/'+requestId+'/approve','POST')).status,201);
assert.equal((await call('/api/admin/membership-requests/'+requestId+'/approve','POST')).status,404);
assert.equal((await call('/api/public/contact','POST',{name:'Guest Test',email:'guest@example.org',message:'Hello'},false)).status,201);
assert.equal((await call('/api/public/contact','POST',{name:'Guest Test',email:'guest@example.org',message:'Hello'},false,'https://other.example')).status,403);
let jr=await call('/api/auth/login','POST',join,false);assert.equal(jr.status,200);cookie=jr.headers.get('set-cookie').split(';')[0];
let cr=await call('/api/member/contributions','POST',{title:'Family story',story:'Test story'});assert.equal(cr.status,201);const cid=(await cr.json()).id;
assert.equal((await call('/api/admin/contributions/'+cid+'/approve','POST')).status,403);
let dr=await call('/api/member/discussions','POST',{title:'Discussion',body:'Hello family'});assert.equal(dr.status,201);const did=(await dr.json()).id;
assert.equal((await call('/api/member/discussions/'+did+'/replies','POST',{body:'Reply'})).status,201);
assert.equal((await call('/api/member/discussions/missing/replies','POST',{body:'Reply'})).status,404);
cookie=adminCookie;assert.equal((await call('/api/admin/contributions/'+cid+'/approve','POST')).status,201);assert.equal((await call('/api/admin/contributions/'+cid+'/approve','POST')).status,404);
assert.equal(sqlite.prepare("SELECT count(*) n FROM posts WHERE title='Family story'").get().n,1);
assert.equal((await call('/api/admin/contributions/c2/reject','POST')).status,200);
assert.equal((await call('/api/auth/membership-requests','POST',{...join,email:'reject@example.org'},false)).status,201);
const rejectId=sqlite.prepare("SELECT id FROM membership_requests WHERE email='reject@example.org'").get().id;
assert.equal((await call('/api/admin/membership-requests/'+rejectId+'/reject','POST')).status,200);
assert.equal(sqlite.prepare('SELECT password_hash FROM membership_requests WHERE id=?').get(rejectId).password_hash,'');
assert.equal(sqlite.prepare('SELECT count(*) n FROM people').get().n,200);
assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
console.log('PASS: membership submission, approval/rejection, contact, contributions, discussion/replies, duplicate approval guard, permissions, 200 people, foreign keys');
const album=await (await call('/api/albums','POST',{title:'Test album'})).json();assert.ok(album.id);
const image=Uint8Array.from([255,216,255,1,2,3,4,5,6,7,8,9,10,11]);
const up=await worker.fetch(new Request(origin+'/api/albums/'+album.id+'/media?name=test.jpg',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'image/jpeg'},body:image}),env);assert.equal(up.status,201);const media=await up.json();assert.deepEqual(new Uint8Array(await (await call('/api/media/'+media.id)).arrayBuffer()),image);assert.equal((await call('/api/media/'+media.id,'GET',null,false)).status,401);
assert.equal((await call('/api/albums/'+album.id,'DELETE')).status,204);assert.equal((await call('/api/media/'+media.id)).status,404);
const imported=await call('/api/people/import','POST',{people:[{name:'Import test',gender:'male',generation:2}]});assert.equal(imported.status,201);assert.equal((await imported.json()).imported,1);
assert.equal((await call('/api/people/import','POST',{people:[{name:'Bad',gender:'male',generation:0}]})).status,400);
const backup=await call('/api/admin/backup');assert.equal(backup.status,200);assert.equal((await backup.json()).data.people.length,201);assert.equal((await call('/api/admin/backup','GET',null,false)).status,401);
assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);console.log('PASS: album creation, image upload/read/delete, import validation, JSON backup, auth, foreign keys');
assert.equal((await call('/api/people/bulk-province','POST',{ids:['d41-001','d41-002'],province:'ha-noi'})).status,200);
assert.equal((await call('/api/people/bulk-province','POST',{ids:['d41-001'],province:'invalid'})).status,400);
assert.equal((await call('/api/admin/settings','PATCH',{siteName:'Test settings'})).status,200);
assert.equal((await (await call('/api/admin/settings')).json()).siteName,'Test settings');
assert.equal((await call('/api/admin/settings','PATCH',{menuItems:[1]})).status,400);
assert.equal((await call('/api/admin/settings','PATCH',{siteName:'Bad'},false)).status,401);
console.log('PASS: bulk province, settings, validation and authentication');
const snap=await (await call('/api/admin/backup')).json();
assert.equal((await call('/api/admin/restore','POST',{backup:snap,preview:true})).status,200);
assert.equal((await call('/api/admin/restore','POST',{backup:snap,confirm:'RESTORE'},false)).status,401);
const invalid=structuredClone(snap);invalid.data.people[0].parent_ids=JSON.stringify([invalid.data.people[0].id]);assert.equal((await call('/api/admin/restore','POST',{backup:invalid,confirm:'RESTORE'})).status,400);
await call('/api/admin/settings','PATCH',{siteName:'Changed'});
assert.equal((await call('/api/admin/restore','POST',{backup:snap,confirm:'RESTORE'})).status,200);
assert.equal((await (await call('/api/admin/settings')).json()).siteName,'Test settings');
assert.equal((await call('/api/family')).status,200);
console.log('PASS: restore preview, auth, cycle rejection, restore and retained session');

// Phase 5.2: malformed and oversized input, security headers.
for(const [payload,status] of [['{',400],['null',400],['[]',400],[JSON.stringify({x:'a'.repeat(17000)}),413]]){
 const res=await worker.fetch(new Request(origin+'/api/auth/login',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.52'},body:payload}),env);assert.equal(res.status,status);
}
const health=await call('/api/health');assert.equal(health.headers.get('Cross-Origin-Resource-Policy'),'same-origin');assert.ok(health.headers.get('Permissions-Policy').includes('camera=()'));assert.equal((await health.json()).edition,'phase-6.0');
const asset=await worker.fetch(new Request(origin+'/'),{...env,ASSETS:{fetch:async()=>new Response('test',{headers:{'Cache-Control':'public, max-age=60'}})}});assert.equal(asset.headers.get('X-Frame-Options'),'DENY');assert.equal(asset.headers.get('Cache-Control'),'public, max-age=60');
console.log('PASS: bounded JSON input, malformed input, API and asset security headers');

// Phase 5.3: content-only backup and unknown routes.
const cleanBackup=await (await call('/api/admin/backup')).json();
for(const t of ['users','membership_requests','sessions','rate_limits','public_messages','activity_logs'])assert.equal(cleanBackup.data[t],undefined,t);
assert.equal((await call('/api/unknown')).status,404);
assert.equal((await call('/api/unknown','POST',{})).status,404);
assert.equal((await call('/api/unknown','POST',{},false)).status,401);
console.log('PASS: content-only backup excludes credentials, unknown route handling and auth');

const oversized=await worker.fetch(new Request(origin+'/api/albums/a1/media',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'image/png'},body:new Uint8Array(500001)}),env);assert.equal(oversized.status,413);
console.log('PASS: bounded binary upload');
