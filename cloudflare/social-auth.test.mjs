import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createSocialWorker,configuration,appleSecret} from './social-worker.mjs';
import {siteSnapshot,validateArchive,initializeSafety,PRESERVED} from './safety-store.mjs';
const origin='https://social.test', enc=new TextEncoder();
const b64=data=>Buffer.from(data).toString('base64url');
const rsa=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const publicKey={...await crypto.subtle.exportKey('jwk',rsa.publicKey),kid:'isolated-key',alg:'RS256',use:'sig'};
const appleKey=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const pem='-----BEGIN PRIVATE KEY-----\n'+Buffer.from(await crypto.subtle.exportKey('pkcs8',appleKey.privateKey)).toString('base64')+'\n-----END PRIVATE KEY-----';
const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('./demo-d1.sql',import.meta.url),'utf8'));sqlite.exec('PRAGMA foreign_keys=ON');
let injectFailure=false;
function statement(sql,args=[]) {
 const execute=()=>{if(injectFailure&&sql.startsWith('INSERT INTO auth_identities'))throw Error('injected atomic failure');return {meta:sqlite.prepare(sql).run(...args),success:true,results:[]};};
 return {bind(...values){return statement(sql,values);},async first(){return sqlite.prepare(sql).get(...args)||null;},async all(){return {results:sqlite.prepare(sql).all(...args)};},async run(){return execute();},execute};
}
const DB={prepare:sql=>statement(sql),async batch(ops){sqlite.exec('BEGIN');try{const result=ops.map(op=>op.execute());sqlite.exec('COMMIT');return result;}catch(error){sqlite.exec('ROLLBACK');throw error;}}};
const env={DB,SOCIAL_AUTH_ORIGIN:origin,GOOGLE_CLIENT_ID:'isolated-google.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'isolated-google-secret',APPLE_CLIENT_ID:'test.family.web',APPLE_TEAM_ID:'TESTTEAM00',APPLE_KEY_ID:'TESTKEY000',APPLE_PRIVATE_KEY:pem,ADMIN_BOOTSTRAP_TOKEN:'isolated-social-bootstrap-12345678901234567890'};
const issued=new Map(), exchanges=[];let network=0,ip=1,adminCookie='', memberCookie='';
const count=table=>sqlite.prepare('SELECT COUNT(*) n FROM '+table).get().n;
const baselinePeople=JSON.stringify(sqlite.prepare('SELECT * FROM people ORDER BY id').all());
const worker=createSocialWorker(async(url,options={})=>{
 network++;
 if(['https://www.googleapis.com/oauth2/v3/certs','https://appleid.apple.com/auth/keys'].includes(url))return Response.json({keys:[publicKey]});
 assert.ok(['https://oauth2.googleapis.com/token','https://appleid.apple.com/auth/token'].includes(url),'Only fixed provider endpoints');
 const form=new URLSearchParams(options.body);exchanges.push({url,form});assert.equal(options.redirect,'error');
 const entry=issued.get(form.get('code'));if(!entry)return Response.json({error:'invalid_grant'},{status:400});
 issued.delete(form.get('code'));
 if(entry.transportFail)throw Error('private provider response must never be echoed');
 const provider=url.includes('appleid')?'apple':'google';
 assert.equal(form.get('redirect_uri'),origin+'/api/auth/social/'+provider+'/callback');
 if(provider==='google')assert.ok(form.get('code_verifier'));else assert.ok(form.get('client_secret').split('.').length===3);
 return Response.json({id_token:entry.token,access_token:'discard-this-access-token',refresh_token:'discard-this-refresh-token'});
});
async function api(path,{method='GET',body,cookie='',source=origin,extra={},environment=env}={}) {
 const headers={Origin:source,'CF-Connecting-IP':'192.0.2.'+((ip++%230)+1),...extra};if(cookie)headers.Cookie=cookie;
 if(body!==undefined&&!headers['Content-Type'])headers['Content-Type']='application/json';
 return worker.fetch(new Request(origin+path,{method,headers,...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})}),environment);
}
async function ok(response,status=200){const data=await response.json();assert.equal(response.status,status,JSON.stringify(data));return data;}
function cookies(response){return response.headers.getSetCookie().map(value=>value.split(';')[0]).filter(value=>!value.endsWith('='));}
function namedCookie(response,name){return cookies(response).find(value=>value.startsWith(name+'='))||'';}
async function start(provider='google'){
 const r=await api('/api/auth/social/'+provider+'/start',{method:'POST',body:{intent:'join'}});const data=await ok(r);const target=new URL(data.url);
 return {provider,target,nonce:target.searchParams.get('nonce'),state:target.searchParams.get('state'),cookie:namedCookie(r,'__Host-family_oauth_'+provider),response:r};
}
async function sign(claims,header={alg:'RS256',kid:'isolated-key'}) {
 const content=b64(JSON.stringify(header))+'.'+b64(JSON.stringify(claims));
 return content+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',rsa.privateKey,enc.encode(content)));
}
async function callback(flow,{sub='google-user-1',email='google-user@example.org',claims={},token,user,code,flowCookie=flow.cookie}={}) {
 const now=Math.floor(Date.now()/1000),data={iss:flow.provider==='google'?'https://accounts.google.com':'https://appleid.apple.com',aud:flow.provider==='google'?env.GOOGLE_CLIENT_ID:env.APPLE_CLIENT_ID,sub,email,email_verified:true,name:'Verified Test Member',nonce:flow.nonce,iat:now,exp:now+3600,...claims};
 code=code||crypto.randomUUID();issued.set(code,{token:token??await sign(data)});
 const params=new URLSearchParams({code,state:flow.state});if(user)params.set('user',JSON.stringify(user));
 const r=await api('/api/auth/social/'+flow.provider+'/callback'+(flow.provider==='google'?'?'+params:''),{method:flow.provider==='google'?'GET':'POST',...(flow.provider==='apple'?{body:params.toString(),extra:{'Content-Type':'application/x-www-form-urlencoded'},source:'https://appleid.apple.com'}:{}),cookie:flowCookie});
 return {response:r,code,grant:namedCookie(r,'__Host-family_join'),session:namedCookie(r,'family_session')};
}
async function enroll(provider,sub,email) {
 const flow=await start(provider);const result=await callback(flow,{sub,email,claims:provider==='apple'?{email_verified:'true'}:{}});assert.equal(result.response.headers.get('Location'),'/?social=join');
 await ok(await api('/api/auth/social/complete',{method:'POST',cookie:result.grant,body:{name:'Member '+sub,reason:'Isolated approval test'}}),201);
 return sqlite.prepare("SELECT id FROM membership_requests WHERE email=? AND status='pending'").get(email).id;
}
async function approve(id){return api('/api/admin/membership-requests/'+id+'/approve',{method:'POST',cookie:adminCookie,body:{}});}
let requestId, socialId;
test('social registration security and preservation',async t=>{
 await t.test('missing configuration is disabled and creates no new schema',async()=>{
  const before=sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
  const result=await ok(await api('/api/auth/providers',{environment:{DB}}));assert.deepEqual(result,{google:{enabled:false},apple:{enabled:false}});
  const denied=await api('/api/auth/social/google/start',{method:'POST',body:{},environment:{DB}});assert.equal(denied.status,503);assert.equal(network,0);
  assert.deepEqual(sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all(),before);
  assert.deepEqual(configuration({...env,SOCIAL_AUTH_ORIGIN:'http://social.test'},origin),{google:false,apple:false});
  assert.deepEqual(configuration(env,'https://evil.test'),{google:false,apple:false});
 });
 await t.test('bootstrap and legacy password login are untouched',async()=>{
  const r=await api('/api/auth/bootstrap',{method:'POST',body:{name:'Isolated Admin',email:'social-admin@example.org',password:'isolated-admin-password-123',bootstrapToken:env.ADMIN_BOOTSTRAP_TOKEN}});await ok(r);adminCookie=namedCookie(r,'family_session');assert.ok(adminCookie);
  const data=await ok(await api('/api/auth/status',{cookie:adminCookie}));assert.equal(data.user.role,'admin');
 });
 await t.test('admin-only diagnostics identify missing Google OAuth bindings without revealing secrets',async()=>{
  assert.equal((await api('/api/admin/auth/providers/status')).status,401);
  assert.equal((await api('/api/admin/auth/providers/status',{method:'POST',cookie:adminCookie,body:{}})).status,405);
  const healthy=await ok(await api('/api/admin/auth/providers/status',{cookie:adminCookie}));
  assert.equal(healthy.google.enabled,true);
  assert.deepEqual(healthy.google.missing,[]);
  assert.equal(healthy.callbackUrl,origin+'/api/auth/social/google/callback');
  assert.equal(healthy.googleCloudOAuthVerified,false);
  assert.ok(!JSON.stringify(healthy).includes(env.GOOGLE_CLIENT_ID));
  assert.ok(!JSON.stringify(healthy).includes(env.GOOGLE_CLIENT_SECRET));
  const unavailable=await ok(await api('/api/admin/auth/providers/status',{
   cookie:adminCookie,environment:{...env,SOCIAL_AUTH_ORIGIN:undefined,GOOGLE_CLIENT_ID:undefined,GOOGLE_CLIENT_SECRET:undefined}
  }));
  assert.equal(unavailable.google.enabled,false);
  assert.deepEqual(unavailable.google.missing,['SOCIAL_AUTH_ORIGIN','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET']);
  const wrongHost=await ok(await api('/api/admin/auth/providers/status',{
   cookie:adminCookie,environment:{...env,SOCIAL_AUTH_ORIGIN:'https://other.test'}
  }));
  assert.equal(wrongHost.google.enabled,false);
  assert.deepEqual(wrongHost.google.missing,['SOCIAL_AUTH_ORIGIN']);
  const noSecret=await ok(await api('/api/admin/auth/providers/status',{
   cookie:adminCookie,environment:{...env,GOOGLE_CLIENT_SECRET:undefined}
  }));
  assert.deepEqual(noSecret.google.missing,['GOOGLE_CLIENT_SECRET']);
  assert.deepEqual(await ok(await api('/api/auth/providers',{
   environment:{...env,GOOGLE_CLIENT_SECRET:undefined}
  })),{google:{enabled:false},apple:{enabled:true}});
 });
 await t.test('starts require same-origin POST and valid JSON',async()=>{
  assert.equal((await api('/api/auth/social/google/start')).status,405);
  assert.equal((await api('/api/auth/social/google/start',{method:'POST',body:{},source:'https://evil.test'})).status,403);
  assert.equal((await api('/api/auth/social/google/start',{method:'POST',body:'{bad'})).status,400);
 });
 await t.test('Google requests minimal identity scopes with state, nonce and PKCE',async()=>{
  const flow=await start();assert.equal(flow.target.origin,'https://accounts.google.com');assert.equal(flow.target.searchParams.get('scope'),'openid email profile');assert.equal(flow.target.searchParams.get('code_challenge_method'),'S256');assert.equal(flow.target.searchParams.get('access_type'),null);
  assert.match(flow.response.headers.getSetCookie()[0],/HttpOnly; Secure; SameSite=Lax/);
  assert.ok(flow.nonce.length===64&&flow.state.length===64);assert.notEqual(flow.nonce,flow.state);
 });
 await t.test('callback is browser-bound; forged cookie does not consume a legitimate flow',async()=>{
  const flow=await start(),n=network;
  const forged=await callback(flow,{flowCookie:'__Host-family_oauth_google='+'0'.repeat(64)});assert.equal(forged.response.headers.get('Location'),'/?social=failed');assert.equal(network,n);
  const real=await callback(flow);assert.ok(real.grant);assert.equal(real.session,'');
 });
 await t.test('state replay and expired state fail before token exchange',async()=>{
  const flow=await start();await callback(flow);const n=network;await callback(flow);assert.equal(network,n);
  const expired=await start();sqlite.prepare('UPDATE auth_flows SET expires_at=0').run();await callback(expired);assert.equal(network,n);
 });
 await t.test('provider cancellation creates neither account nor membership request',async()=>{
  const flow=await start(),n=count('membership_requests'),users=count('users');const params=new URLSearchParams({state:flow.state,error:'access_denied'});
  const r=await api('/api/auth/social/google/callback?'+params,{cookie:flow.cookie});assert.equal(r.headers.get('Location'),'/?social=cancelled');assert.equal(count('membership_requests'),n);assert.equal(count('users'),users);
 });
 for(const [name,claims] of Object.entries({issuer:{iss:'https://evil.test'},audience:{aud:'other-client'},nonce:{nonce:'replayed'},expiry:{exp:1},future:{iat:Math.floor(Date.now()/1000)+900},authorizedParty:{azp:'other-client'},subject:{sub:''}}))await t.test('reject signed token with invalid '+name,async()=>{
  const flow=await start(),result=await callback(flow,{claims});assert.equal(result.response.headers.get('Location'),'/?social=failed');assert.equal(result.grant,'');assert.equal(result.session,'');
 });
 await t.test('forged signatures and alg=none tokens are rejected',async()=>{
  for(const token of ['eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.eA','e30.e30.'+'A'.repeat(342)]){const result=await callback(await start(),{token});assert.equal(result.response.headers.get('Location'),'/?social=failed');}
  const flow=await start(),now=Math.floor(Date.now()/1000),claims={iss:'https://accounts.google.com',aud:env.GOOGLE_CLIENT_ID,nonce:flow.nonce,sub:'forged',email:'forged@example.org',email_verified:true,iat:now,exp:now+3600};
  const valid=await sign(claims),parts=valid.split('.');parts[2]=(parts[2][0]==='A'?'B':'A')+parts[2].slice(1);const result=await callback(flow,{token:parts.join('.')});assert.equal(result.grant,'');
 });
 await t.test('unverified email cannot create a new social registration',async()=>{
  const result=await callback(await start(),{claims:{email_verified:false}});assert.equal(result.response.headers.get('Location'),'/?social=email_unverified');assert.equal(result.grant,'');
 });
 await t.test('existing admin email is never automatically linked by provider claims',async()=>{
  const result=await callback(await start(),{sub:'unlinked-admin',email:'social-admin@example.org'});assert.equal(result.response.headers.get('Location'),'/?social=existing_account');assert.equal(result.session,'');assert.equal(count('auth_identities'),0);
 });
 await t.test('pending grant cannot access private family data or be completed cross-origin',async()=>{
  const result=await callback(await start(),{sub:'pending-1',email:'pending-1@example.org'});
  assert.equal((await api('/api/family',{cookie:result.grant})).status,401);
  assert.equal((await api('/api/auth/social/complete',{method:'POST',source:'https://evil.test',cookie:result.grant,body:{name:'Not allowed'}})).status,403);
  const pending=await ok(await api('/api/auth/social/pending',{cookie:result.grant}));assert.equal(pending.pending.email,'pending-1@example.org');assert.equal('subject' in pending.pending,false);
 });
 await t.test('signup uses verified email, ignores injected role and requires explicit completion',async()=>{
  const n=count('membership_requests'),u=count('users'),result=await callback(await start(),{sub:'approved-1',email:'approved-1@example.org'});assert.equal(count('membership_requests'),n);
  await ok(await api('/api/auth/social/complete',{method:'POST',cookie:result.grant,body:{name:'Approved Test Member',email:'victim@example.org',role:'admin',reason:'Local verification'}}),201);
  const row=sqlite.prepare("SELECT * FROM membership_requests WHERE email='approved-1@example.org' AND status='pending'").get();assert.ok(row);requestId=row.id;assert.equal(row.password_hash,'');assert.equal(count('users'),u);
  assert.equal((await api('/api/auth/social/complete',{method:'POST',cookie:result.grant,body:{name:'Replay request'}})).status,400);
 });
 await t.test('pending provider identities remain blocked and duplicate email requests cannot overwrite them',async()=>{
  const result=await callback(await start(),{sub:'approved-1',email:'approved-1@example.org'});assert.equal(result.response.headers.get('Location'),'/?social=pending');assert.equal(result.session,'');
  const duplicate=await callback(await start('apple'),{sub:'other-provider',email:'approved-1@example.org'});assert.ok(duplicate.grant);
  assert.equal((await api('/api/auth/social/complete',{method:'POST',cookie:duplicate.grant,body:{name:'Duplicate member'}})).status,409);
 });
 await t.test('only an unrestricted administrator can approve and approval failures roll back atomically',async()=>{
  assert.equal((await api('/api/admin/membership-requests/'+requestId+'/approve',{method:'POST',body:{}})).status,401);
  injectFailure=true;assert.equal((await approve(requestId)).status,409);injectFailure=false;
  assert.equal(sqlite.prepare('SELECT status FROM membership_requests WHERE id=?').get(requestId).status,'pending');assert.equal(sqlite.prepare("SELECT id FROM users WHERE email='approved-1@example.org'").get(),undefined);
 });
 await t.test('approval creates a member with provider identity but no usable generated password',async()=>{
  const result=await ok(await approve(requestId),201);socialId=result.user.id;assert.equal(result.user.role,'member');
  assert.match(sqlite.prepare('SELECT password_hash FROM users WHERE id=?').get(socialId).password_hash,/^social-only:/);
  assert.equal((await approve(requestId)).status,409);assert.equal(count('auth_identities'),1);
 });
 await t.test('approved subject signs in without rebinding email, with secure existing session cookie',async()=>{
  const result=await callback(await start(),{sub:'approved-1',email:'changed@example.org'});assert.equal(result.response.headers.get('Location'),'/?social=success');memberCookie=result.session;assert.ok(memberCookie);
  assert.match(result.response.headers.getSetCookie().find(c=>c.startsWith('family_session=')),/HttpOnly; Secure; SameSite=Strict; Max-Age=28800/);
  const status=await ok(await api('/api/auth/status',{cookie:memberCookie}));assert.equal(status.user.id,socialId);assert.equal(status.user.email,'approved-1@example.org');assert.equal(status.user.role,'member');assert.equal(status.user.passwordEnabled,false);
  assert.equal((await api('/api/admin/membership-requests/'+requestId+'/approve',{method:'POST',cookie:memberCookie,body:{}})).status,403);
  assert.equal((await api('/api/admin/contact-messages',{cookie:memberCookie})).status,403);
 });
 await t.test('disabled accounts and forced password resets cannot be bypassed with OAuth',async()=>{
  sqlite.prepare("UPDATE users SET status='disabled' WHERE id=?").run(socialId);
  assert.equal((await callback(await start(),{sub:'approved-1'})).response.headers.get('Location'),'/?social=locked');
  sqlite.prepare("UPDATE users SET status='active',must_change_password=1 WHERE id=?").run(socialId);
  assert.equal((await callback(await start(),{sub:'approved-1'})).response.headers.get('Location'),'/?social=password_required');
  sqlite.prepare('UPDATE users SET must_change_password=0 WHERE id=?').run(socialId);
 });
 await t.test('Apple uses form_post and a separate SameSite=None flow cookie; relay email is accepted',async()=>{
  const flow=await start('apple');assert.equal(flow.target.searchParams.get('response_mode'),'form_post');assert.equal(flow.target.searchParams.get('scope'),'name email');assert.match(flow.response.headers.getSetCookie()[0],/SameSite=None/);
  const result=await callback(flow,{sub:'apple-relay-1',email:'relay@privaterelay.appleid.com',claims:{email_verified:'true'},user:{name:{firstName:'Apple',lastName:'Member'},email:'do-not-trust@example.org'}});
  const draft=await ok(await api('/api/auth/social/pending',{cookie:result.grant}));assert.equal(draft.pending.email,'relay@privaterelay.appleid.com');assert.equal(draft.pending.name,'Apple Member');
  await ok(await api('/api/auth/social/complete',{method:'POST',cookie:result.grant,body:{name:'Apple Member'}}),201);
  const id=sqlite.prepare("SELECT id FROM membership_requests WHERE email='relay@privaterelay.appleid.com' AND status='pending'").get().id;await ok(await approve(id),201);
  const logged=await callback(await start('apple'),{sub:'apple-relay-1',email:'relay@privaterelay.appleid.com',claims:{email_verified:'true'}});assert.ok(logged.session);
 });
 await t.test('Apple client secret has verifiable ES256 signature and bounded lifetime',async()=>{
  const secret=await appleSecret(env),[header,payload,signature]=secret.split('.'),data=JSON.parse(Buffer.from(payload,'base64url'));assert.equal(data.iss,env.APPLE_TEAM_ID);assert.equal(data.sub,env.APPLE_CLIENT_ID);assert.equal(data.exp-data.iat,300);
  assert.ok(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},appleKey.publicKey,Buffer.from(signature,'base64url'),enc.encode(header+'.'+payload)));
 });
 await t.test('rejected membership cannot log in but may explicitly submit a new request',async()=>{
  const id=await enroll('google','rejected-1','rejected-1@example.org');await ok(await api('/api/admin/membership-requests/'+id+'/reject',{method:'POST',cookie:adminCookie,body:{}}));
  const result=await callback(await start(),{sub:'rejected-1',email:'rejected-1@example.org'});assert.equal(result.session,'');assert.ok(result.grant);
  await ok(await api('/api/auth/social/complete',{method:'POST',cookie:result.grant,body:{name:'Resubmitted member'}}),201);
 });
 await t.test('pending grant expiration and cancel work without creating an account',async()=>{
  const result=await callback(await start(),{sub:'cancel-1',email:'cancel-1@example.org'});await ok(await api('/api/auth/social/cancel',{method:'POST',cookie:result.grant,body:{}}));
  assert.equal((await ok(await api('/api/auth/social/pending',{cookie:result.grant}))).pending,null);
  const expired=await callback(await start(),{sub:'expire-1',email:'expire-1@example.org'});sqlite.prepare('UPDATE auth_join_grants SET expires_at=0').run();assert.equal((await api('/api/auth/social/complete',{method:'POST',cookie:expired.grant,body:{name:'Expired member'}})).status,400);
 });
 await t.test('admin pending list labels providers but never exposes subjects or credentials',async()=>{
  const data=await ok(await api('/api/admin/membership-requests',{cookie:adminCookie}));assert.ok(data.some(r=>r.authProvider==='google'));assert.ok(data.every(r=>!('subject' in r)&&!('password_hash' in r)));
 });
 await t.test('full backup includes identities; content recovery preserves them and excludes transient secrets',async()=>{
  let ready=false;for(let i=0;i<10;i++){if((await initializeSafety(DB)).ready){ready=true;break;}}assert.ok(ready);
  const archive=await siteSnapshot(DB,{origin});assert.ok(archive.backup.data.auth_identities.length>=2);assert.ok(archive.backup.data.auth_membership_links.length>=2);
  assert.equal(archive.backup.data.auth_flows,undefined);assert.equal(archive.backup.data.auth_join_grants,undefined);
  assert.ok(PRESERVED.includes('auth_identities'));const parsed=await validateArchive(archive.backup);assert.equal(parsed.data.auth_identities,undefined);assert.equal(parsed.data.auth_membership_links,undefined);
  const content=await siteSnapshot(DB,{origin,contentOnly:true});assert.equal(content.backup.data.auth_identities,undefined);
  const identities=JSON.stringify(sqlite.prepare('SELECT * FROM auth_identities ORDER BY id').all());
  const preview=await ok(await api('/api/admin/safety/restore',{method:'POST',cookie:adminCookie,body:{backup:archive.backup,preview:true}}));
  assert.ok(Number.isSafeInteger(preview.revision));await ok(await api('/api/admin/safety/restore',{method:'POST',cookie:adminCookie,body:{backup:archive.backup,confirm:'RESTORE CONTENT',fingerprint:preview.fingerprint,revision:preview.revision,password:'isolated-admin-password-123'}}));
  assert.equal(JSON.stringify(sqlite.prepare('SELECT * FROM auth_identities ORDER BY id').all()),identities);
 });
 await t.test('legacy email request and approval still work through the new entry point',async()=>{
  await ok(await api('/api/auth/membership-requests',{method:'POST',body:{name:'Legacy Member',email:'legacy-new@example.org',password:'legacy-password-12345'}}),201);
  const id=sqlite.prepare("SELECT id FROM membership_requests WHERE email='legacy-new@example.org'").get().id;await ok(await approve(id),201);
  const r=await api('/api/auth/login',{method:'POST',body:{email:'legacy-new@example.org',password:'legacy-password-12345'}});await ok(r);assert.ok(namedCookie(r,'family_session'));
 });
 await t.test('unchanged people, relationships and foreign keys; no provider secrets in public status',async()=>{
  assert.equal(JSON.stringify(sqlite.prepare('SELECT * FROM people ORDER BY id').all()),baselinePeople);assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
  const publicStatus=JSON.stringify(await ok(await api('/api/auth/providers')));assert.ok(!publicStatus.includes('secret')&&!publicStatus.includes('CLIENT')&&!publicStatus.includes('PRIVATE'));
 });
});
