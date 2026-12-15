import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createTwoFactorWorker} from './twofactor-worker.mjs';
import {totpAt,digest} from './twofactor-core.mjs';
import {siteSnapshot,initializeSafety} from './safety-store.mjs';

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
const responseJSON=async(r,status=200)=>{const d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;};
const cookieOf=r=>(r.headers.get('Set-Cookie')||'').match(/family_session=[a-f0-9]{64}/)?.[0]||'';
const pwd='isolation-twofactor-admin-password-12345';
test('TOTP 2FA gates both password and OAuth-created sessions without breaking old accounts',async t=>{
 let adminCookie,adminId,secret,codes;
 await t.test('no enrolment means legacy login and public family health work',async()=>{
  const r=await api('/api/auth/bootstrap',{method:'POST',data:{
   name:'MFA Test Admin',email:'mfa-admin@example.org',password:pwd,bootstrapToken:env.ADMIN_BOOTSTRAP_TOKEN
  }});
  const d=await responseJSON(r);adminId=d.user.id;adminCookie=cookieOf(r);assert.ok(adminCookie);
  assert.equal((await responseJSON(await api('/api/auth/status',{cookie:adminCookie}))).user.role,'admin');
  assert.equal((await responseJSON(await api('/api/auth/2fa/status',{cookie:adminCookie}))).enabled,false);
  assert.equal((await api('/api/auth/2fa/status')).status,401);
  assert.equal((await api('/api/health')).status,200);
 });
 await t.test('setup needs current password and a correct TOTP from the configured authenticator',async()=>{
  assert.equal((await api('/api/auth/2fa/setup',{method:'POST',cookie:adminCookie,
   data:{password:'wrong-password'}})).status,401);
  assert.equal((await api('/api/auth/2fa/setup',{method:'POST',cookie:adminCookie,
   source:'https://attacker.test',data:{password:pwd}})).status,403);
  const s=await responseJSON(await api('/api/auth/2fa/setup',{method:'POST',cookie:adminCookie,
   data:{password:pwd}}));
  secret=s.manualKey;assert.match(secret,/^[A-Z2-7]{32}$/);
  assert.ok(s.otpauthUri.startsWith('otpauth://totp/'));
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM auth_mfa_accounts').get().n,0);
  assert.equal((await api('/api/auth/2fa/enable',{method:'POST',cookie:adminCookie,
   data:{code:'000000'}})).status,401);
  const previous=Math.floor(Date.now()/30000)-1;
  const enrolled=await responseJSON(await api('/api/auth/2fa/enable',{method:'POST',
   cookie:adminCookie,data:{code:await totpAt(secret,previous)}}));
  assert.equal(enrolled.enabled,true);codes=enrolled.recoveryCodes;
  assert.equal(codes.length,8);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM auth_mfa_accounts').get().n,1);
  const record=sqlite.prepare('SELECT * FROM auth_mfa_accounts').get();
  assert.ok(!JSON.stringify(record).includes(secret),'MFA secret encrypted at rest');
  const state=await responseJSON(await api('/api/auth/2fa/status',{cookie:adminCookie}));
  assert.equal(state.enabled,true);assert.equal(state.verified,true);
  assert.equal((await api('/api/family',{cookie:adminCookie})).status,200);
 });
 let pendingCookie;
 await t.test('fresh password login is pending; all protected GET and write routes fail closed',async()=>{
  const r=await api('/api/auth/login',{method:'POST',data:{email:'mfa-admin@example.org',password:pwd}});
  const d=await responseJSON(r);pendingCookie=cookieOf(r);
  assert.equal(d.user,null);assert.equal(d.twoFactorRequired,true);assert.ok(pendingCookie);
  const state=await responseJSON(await api('/api/auth/status',{cookie:pendingCookie}));
  assert.equal(state.twoFactorRequired,true);assert.equal(state.user,null);
  for(const [path,method,data] of [
   ['/api/family','GET'],['/api/family/relationships','GET'],
   ['/api/admin/safety/status','GET'],
   ['/api/people','POST',{name:'Unauthorized',gender:'male',generation:1}]
  ])assert.equal((await api(path,{method,cookie:pendingCookie,data})).status,428,path);
  assert.equal((await api('/api/auth/2fa/verify',{method:'POST',cookie:pendingCookie,
   data:{code:'1234'}})).status,401);
  assert.equal((await api('/api/auth/2fa/verify',{method:'POST',cookie:pendingCookie,
   data:{code:'invalid'}})).status,401);
  assert.equal((await api('/api/family',{cookie:pendingCookie})).status,428);
 });
 await t.test('correct TOTP completes session, and a previously used time step cannot replay',async()=>{
  const nowStep=Math.floor(Date.now()/30000);
  const proof=await responseJSON(await api('/api/auth/2fa/verify',{method:'POST',cookie:pendingCookie,
   data:{code:await totpAt(secret,nowStep)}}));
  assert.equal(proof.verified,true);assert.equal(proof.user.role,'admin');
  assert.equal((await api('/api/family',{cookie:pendingCookie})).status,200);
  const fresh=await api('/api/auth/login',{method:'POST',
   data:{email:'mfa-admin@example.org',password:pwd}});
  const another=cookieOf(fresh);
  assert.equal((await api('/api/auth/2fa/verify',{method:'POST',cookie:another,
   data:{code:await totpAt(secret,nowStep)}})).status,401);
 });
 await t.test('OAuth-created user session uses the same MFA gate, recovery codes are one-time',async()=>{
  // Simulates the exact sessions row written by Google OAuth callback.
  const random=[...crypto.getRandomValues(new Uint8Array(32))]
   .map(v=>v.toString(16).padStart(2,'0')).join('');
  const oauthCookie='family_session='+random;
  sqlite.prepare('INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,?)')
   .run(await digest(random),adminId,Date.now()+28800000);
  assert.equal((await responseJSON(await api('/api/auth/status',{cookie:oauthCookie}))).twoFactorRequired,true);
  assert.equal((await api('/api/family',{cookie:oauthCookie})).status,428);
  assert.equal((await responseJSON(await api('/api/auth/2fa/verify',{method:'POST',
   cookie:oauthCookie,data:{code:codes[0]}}))).verified,true);
  assert.equal((await api('/api/family',{cookie:oauthCookie})).status,200);
  const badSession=await api('/api/auth/login',{method:'POST',
   data:{email:'mfa-admin@example.org',password:pwd}});
  assert.equal((await api('/api/auth/2fa/verify',{method:'POST',
   cookie:cookieOf(badSession),data:{code:codes[0]}})).status,401);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM auth_mfa_recovery').get().n,7);
 });
 await t.test('missing encryption key fails closed for enabled account',async()=>{
  const without={...env,MFA_ENCRYPTION_KEY:undefined};
  assert.equal((await api('/api/family',{cookie:pendingCookie,config:without})).status,200,
   'already verified session does not require decrypt');
  const unverified=await api('/api/auth/login',{method:'POST',
   data:{email:'mfa-admin@example.org',password:pwd},config:without});
  assert.equal((await api('/api/auth/2fa/verify',{method:'POST',cookie:cookieOf(unverified),
   data:{code:codes[2]},config:without})).status,503);
  assert.equal((await api('/api/family',{cookie:cookieOf(unverified),config:without})).status,428);
 });
 await t.test('full archive preserves encrypted MFA records, content restore excludes auth secrets',async()=>{
  for(let i=0;i<10;i++){if((await initializeSafety(DB)).ready)break;}
  const full=await siteSnapshot(DB,{origin});
  assert.equal(full.backup.data.auth_mfa_accounts.length,1);
  assert.equal(full.backup.data.auth_mfa_recovery.length,7);
  const only=await siteSnapshot(DB,{origin,contentOnly:true});
  assert.equal(only.backup.data.auth_mfa_accounts,undefined);
  assert.equal(only.backup.data.auth_mfa_recovery,undefined);
 });
 await t.test('turning off 2FA requires password and an unused authenticator/recovery code',async()=>{
  assert.equal((await api('/api/auth/2fa/disable',{method:'POST',
   cookie:pendingCookie,data:{password:'wrong',code:codes[1]}})).status,401);
  assert.equal((await api('/api/auth/2fa/disable',{method:'POST',
   cookie:pendingCookie,data:{password:pwd,code:'wrong'}})).status,401);
  const disabled=await responseJSON(await api('/api/auth/2fa/disable',{method:'POST',
   cookie:pendingCookie,data:{password:pwd,code:codes[1]}}));
  assert.equal(disabled.disabled,true);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM auth_mfa_accounts').get().n,0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM auth_mfa_recovery').get().n,0);
  const newLogin=await api('/api/auth/login',{method:'POST',
   data:{email:'mfa-admin@example.org',password:pwd}});
  assert.equal((await responseJSON(newLogin)).user.role,'admin');
 });
 sqlite.close();
});
