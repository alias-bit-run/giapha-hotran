import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createTwoFactorWorker} from './twofactor-worker.mjs';

const origin='https://mfa.test',sqlite=new DatabaseSync(':memory:');
sqlite.exec(readFileSync(new URL('./demo-d1.sql',import.meta.url),'utf8'));
sqlite.exec('PRAGMA foreign_keys=ON');
function statement(sql,params=[]){
 const execute=()=>({meta:sqlite.prepare(sql).run(...params),success:true,results:[]});
 return {bind(...values){return statement(sql,values);},async first(){
  return sqlite.prepare(sql).get(...params)||null;
 },async all(){return {results:sqlite.prepare(sql).all(...params)};},
 async run(){return execute();},execute};
}
const DB={prepare:sql=>statement(sql),async batch(ops){
 sqlite.exec('BEGIN');try{const values=ops.map(op=>op.execute());sqlite.exec('COMMIT');return values;}
 catch(e){sqlite.exec('ROLLBACK');throw e;}
}};
const key=Buffer.alloc(32,29).toString('base64');
const env={DB,MFA_ENCRYPTION_KEY:key,ADMIN_BOOTSTRAP_TOKEN:'mfa-bootstrap-123456789012345678901234'};
const worker=createTwoFactorWorker();
let ip=1;
async function api(path,{method='GET',data,cookie='',source=origin,config=env}={}){
 const headers={Origin:source,'CF-Connecting-IP':'192.0.2.'+((ip++%230)+1),
  ...(cookie?{Cookie:cookie}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})};
 return worker.fetch(new Request(origin+path,{method,headers,
  ...(data!==undefined?{body:JSON.stringify(data)}:{})}),config);
}
const cookieOf=r=>(r.headers.get('Set-Cookie')||'').match(/family_session=[a-f0-9]{64}/)?.[0]||'';
const r=await api('/api/auth/bootstrap',{method:'POST',data:{name:'Kiểm thử',email:'admin@example.org',password:crypto.randomUUID(),bootstrapToken:env.ADMIN_BOOTSTRAP_TOKEN}});
assert.equal(r.status,200);
const cookie=cookieOf(r);
const call=(path,method,data)=>api('/api/admin/users'+path,{method,data,cookie});

test('Only eligible accounts can be unlocked and self-management stays blocked', async () => {
 const users = await (await call('', 'GET')).json();
 assert.ok(users.every(user => !('password_hash' in user)));
 const disabled = users.filter(user => user.status === 'disabled');
 assert.ok(disabled.length >= 2);
 for (const user of disabled) {
  assert.equal(user.hasLocalPassword, false);
  assert.equal((await call('/'+user.id+'/unlock','POST')).status, 409);
 }
 const self = users.find(user => user.email === 'admin@example.org');
 assert.equal((await call('/'+self.id,'DELETE')).status, 409);
 assert.equal((await call('/'+self.id+'/role','PATCH',{role:'member'})).status, 409);
 const data = {name:'Thành viên thử', email:'member-test@example.org', role:'member'};
 const created = await call('', 'POST', data);
 assert.equal(created.status, 201);
 const user = await created.json();
 assert.ok(user.hasLocalPassword && user.mustChangePassword && user.temporaryPassword);
 assert.equal((await call('', 'POST', data)).status, 409);
 const path = '/'+user.id;
 assert.equal((await call(path+'/role','PATCH',{role:'admin'})).status, 200);
 assert.equal((await call(path+'/reset-password','POST')).status, 200);
 assert.equal((await call(path,'DELETE')).status, 204);
 const locked = (await (await call('', 'GET')).json()).find(item => item.id === user.id);
 assert.equal(locked.status, 'disabled');
 assert.equal(locked.hasLocalPassword, true);
 const restored = await call(path+'/unlock','POST');
 assert.equal(restored.status, 200);
 assert.equal((await restored.json()).status, 'active');
 assert.equal((await call(path+'/unlock','POST')).status, 409);
});

test('Edit, trash and restore preserve people, refuse stale changes and revoke sessions',async()=>{
 const before=sqlite.prepare('SELECT * FROM people ORDER BY id').all();
 const me=(await (await call('','GET')).json()).find(u=>u.email==='admin@example.org');
 for(const suffix of ['/trash','/restore',''])assert.equal((await call('/'+me.id+suffix,suffix?'POST':'PATCH',{})).status,409);
 const created=await (await call('','POST',{name:'Người thử',email:'test-new@example.org'})).json();
 const path='/'+created.id;
 const previous={name:created.name,email:created.email,role:created.role,status:created.status};
 const edit={previous,name:'Tên mới',email:'NEW@example.org',role:'member'};
 const login=await api('/api/auth/login',{method:'POST',data:{email:created.email,password:created.temporaryPassword}});
 assert.equal(login.status,200);
 const memberCookie=cookieOf(login);
 assert.ok(memberCookie);
 assert.equal((await api('/api/admin/users'+path+'/trash',{method:'POST',cookie:memberCookie})).status,403);
 assert.equal((await call(path,'PATCH',{...edit,email:'ADMIN@example.org'})).status,409);
 assert.equal((await call(path,'PATCH',{...edit,role:'owner'})).status,400);
 assert.equal((await call(path,'PATCH',edit)).status,200);
 assert.equal((await call(path,'PATCH',edit)).status,409);
 assert.equal((await api('/api/family',{cookie:memberCookie})).status,401);
 assert.equal((await call(path+'/trash','POST')).status,200);
 assert.equal((await call(path+'/unlock','POST')).status,409);
 assert.equal((await call(path+'/reset-password','POST')).status,409);
 assert.equal((await call('','POST',{name:'Trùng',email:edit.email})).status,409);
 const restored=await (await call(path+'/restore','POST')).json();
 assert.equal(restored.status,'disabled');
 assert.equal(restored.name,edit.name);
 assert.equal(restored.email,'new@example.org');
 assert.equal((await call(path+'/unlock','POST')).status,200);
 assert.equal((await api('/api/family',{cookie:memberCookie})).status,401);
 assert.deepEqual(sqlite.prepare('SELECT * FROM people ORDER BY id').all(),before);
 assert.equal((await api('/api/admin/users'+path+'/trash',{method:'POST'})).status,401);
});
test('Social identity stays attached to the original account',async()=>{
 sqlite.exec("CREATE TABLE IF NOT EXISTS auth_identities(id TEXT PRIMARY KEY,provider TEXT,subject TEXT,user_id TEXT,created_at TEXT)");
 sqlite.exec("INSERT INTO users(id,name,email,role,password_hash,status,created_at) VALUES('linked','Tài khoản liên kết','linked@example.org','member','social-only:fixture','active','2026-01-01')");
 sqlite.exec("INSERT INTO auth_identities VALUES('fixture','apple','subject','linked','2026-01-01')");
 const previous=(await (await call('','GET')).json()).find(u=>u.id==='linked');
 assert.equal(previous.hasIdentity,true);
 assert.equal((await call('/linked','PATCH',{...previous,previous,email:'another@example.org'})).status,409);
 assert.equal((await call('/linked/reset-password','POST')).status,409);
 assert.equal((await call('/linked','DELETE')).status,204);
 assert.equal((await call('/linked/unlock','POST')).status,200);
 assert.equal(sqlite.prepare("SELECT user_id FROM auth_identities WHERE id='fixture'").get().user_id,'linked');
});

test('Temporary password, reissue, copy from chat and forced change',async()=>{
 const email='temp-test@example.org';
 const user=await (await call('','POST',{name:'Mật khẩu thử',email,role:'member'})).json();
 const login=password=>api('/api/auth/login',{method:'POST',data:{email,password}});
 const first=await login(user.temporaryPassword);
 assert.equal(first.status,200);
 const reset=await call('/'+user.id+'/reset-password','POST');
 assert.equal(reset.status,200);
 const {temporaryPassword}=await reset.json();
 assert.equal((await login(user.temporaryPassword)).status,401);
 assert.equal((await (await api('/api/auth/status',{cookie:cookieOf(first)})).json()).user,null);
 const pasted=' '+temporaryPassword+' ';
 const second=await login(pasted);
 assert.equal(second.status,200);
 assert.equal((await second.json()).user.mustChangePassword,true);
 assert.equal((await api('/api/family',{cookie:cookieOf(second)})).status,403);
 const newPassword=' '+crypto.randomUUID()+' ';
 const changed=await api('/api/auth/change-password',{method:'POST',cookie:cookieOf(second),data:{currentPassword:pasted,newPassword}});
 assert.equal(changed.status,200);
 assert.equal((await changed.json()).user.mustChangePassword,false);
 assert.equal((await login(temporaryPassword)).status,401);
 assert.equal((await login(newPassword.trim())).status,401);
 assert.equal((await login(newPassword)).status,200);
});

test('Successful logins do not exhaust shared IP or email limits, failures still count',async()=>{
 const email='shared@example.org';
 const {temporaryPassword:password}=await (await call('','POST',{name:'Mạng chung',email,role:'member'})).json();
 const signIn=value=>{ip=220;return api('/api/auth/login',{method:'POST',data:{email,password:value}})};
 for(let i=0;i<21;i++)assert.equal((await signIn(password)).status,200);
 for(let i=0;i<10;i++)assert.equal((await signIn('invalid')).status,401);
 assert.equal((await signIn(password)).status,429);
});
