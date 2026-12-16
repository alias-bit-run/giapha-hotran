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
