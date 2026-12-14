/* Native workerd/D1 regression with a cryptographically signed simulated provider. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,rmSync,createWriteStream} from 'node:fs';
import {spawn,execFileSync} from 'node:child_process';
const dir='social-artifacts',persist='.wrangler/social-native-test',configPath='.social-native-config.json',entry='.social-native-worker.mjs';
const base='http://127.0.0.1:8819',origin='https://social-d1.test';let server,log;const checks=[];
mkdirSync(dir,{recursive:true});
const fixture=`import {createSocialWorker} from './cloudflare/social-worker.mjs';
let bundle;
async function keys(){if(!bundle)bundle=crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']).then(async pair=>({pair,jwk:{...await crypto.subtle.exportKey('jwk',pair.publicKey),kid:'native-local-key',alg:'RS256',use:'sig'}}));return bundle;}
const encode=value=>btoa(String.fromCharCode(...new Uint8Array(value))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const enc=new TextEncoder();
const app=createSocialWorker(async(url,options={})=>{
 const k=await keys();if(url==='https://www.googleapis.com/oauth2/v3/certs')return Response.json({keys:[k.jwk]});
 if(url!=='https://oauth2.googleapis.com/token')throw Error('Unexpected provider request');
 const form=new URLSearchParams(options.body),nonce=form.get('code');if(!/^[a-f0-9]{64}$/.test(nonce))return Response.json({error:'bad code'},{status:400});
 const now=Math.floor(Date.now()/1000),claims={iss:'https://accounts.google.com',aud:'native-local-client',nonce,sub:'native-local-subject',email:'native-local@example.org',email_verified:true,name:'Native Local Member',iat:now,exp:now+120};
 const value=encode(enc.encode(JSON.stringify({alg:'RS256',kid:k.jwk.kid})))+'.'+encode(enc.encode(JSON.stringify(claims)));
 return Response.json({id_token:value+'.'+encode(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',k.pair.privateKey,enc.encode(value)))});
});
export default {async fetch(req,env,ctx){const url=new URL(req.url);return app.fetch(new Request('https://social-d1.test'+url.pathname+url.search,req),{...env,SOCIAL_AUTH_ORIGIN:'https://social-d1.test',GOOGLE_CLIENT_ID:'native-local-client',GOOGLE_CLIENT_SECRET:'isolated-local-secret',ADMIN_BOOTSTRAP_TOKEN:'native-local-bootstrap-12345678901234567890'},ctx);}};
`;
function stop(){if(!server)return;try{process.kill(-server.pid,'SIGTERM');}catch{server.kill('SIGTERM');}server.stdout?.destroy();server.stderr?.destroy();}
const deadline=setTimeout(()=>{stop();process.exit(1);},150000);
async function request(path,method='GET',body,cookie='') {return fetch(base+path,{method,redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},...(body===undefined?{}:{body:JSON.stringify(body)})});}
async function data(response,status=200){const value=await response.json();assert.equal(response.status,status,JSON.stringify(value));return value;}
const cookie=(response,name)=>response.headers.getSetCookie().map(s=>s.split(';')[0]).find(s=>s.startsWith(name+'='))||'';
async function signin(){const r=await request('/api/auth/social/google/start','POST',{}),target=new URL((await data(r)).url);const params=new URLSearchParams({state:target.searchParams.get('state'),code:target.searchParams.get('nonce')});return request('/api/auth/social/google/callback?'+params,'GET',undefined,cookie(r,'__Host-family_oauth_google'));}
try{
 rmSync(persist,{recursive:true,force:true});writeFileSync(entry,fixture);const config=JSON.parse(readFileSync('wrangler.jsonc','utf8'));config.main=entry;writeFileSync(configPath,JSON.stringify(config));
 execFileSync('npx',['--yes','wrangler@4','d1','execute','giapha-hotran-db','--local','--persist-to',persist,'--file=cloudflare/demo-d1.sql'],{stdio:'pipe',timeout:90000,maxBuffer:10000000,env:{...process.env,CI:'true'}});
 server=spawn('npx',['--yes','wrangler@4','dev','--local','--config',configPath,'--persist-to',persist,'--ip','127.0.0.1','--port','8819'],{detached:true,env:{...process.env,CI:'true'},stdio:['ignore','pipe','pipe']});log=createWriteStream('.social-native-worker.log');server.stdout.pipe(log);server.stderr.pipe(log);
 let ready=false;for(let i=0;i<160;i++){try{if((await request('/api/health')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}assert.ok(ready,'Native Worker did not start');
 const bootstrap=await request('/api/auth/bootstrap','POST',{name:'Native Local Admin',email:'native-admin@example.org',password:'native-admin-password-123',bootstrapToken:'native-local-bootstrap-12345678901234567890'});await data(bootstrap);const admin=cookie(bootstrap,'family_session');assert.ok(admin);
 const baseline=JSON.stringify((await data(await request('/api/family','GET',undefined,admin))).people);
 const verified=await signin();assert.equal(verified.status,303);assert.equal(verified.headers.get('Location'),'/?social=join');const grant=cookie(verified,'__Host-family_join');assert.ok(grant);checks.push('native RSA validation and atomic state consumption');
 assert.equal((await request('/api/family','GET',undefined,grant)).status,401);await data(await request('/api/auth/social/complete','POST',{name:'Native Local Member',reason:'Isolated D1 test'},grant),201);checks.push('native draft consumption and pending membership transaction');
 const list=await data(await request('/api/admin/membership-requests','GET',undefined,admin)),pending=list.find(r=>r.email==='native-local@example.org');assert.equal(pending.authProvider,'google');
 const approved=await data(await request('/api/admin/membership-requests/'+pending.id+'/approve','POST',{},admin),201);assert.equal(approved.user.role,'member');checks.push('native D1 approval and identity binding');
 const signed=await signin();assert.equal(signed.headers.get('Location'),'/?social=success');const member=cookie(signed,'family_session');assert.ok(member);const status=await data(await request('/api/auth/status','GET',undefined,member));assert.equal(status.user.id,approved.user.id);assert.equal(status.user.passwordEnabled,false);assert.equal((await request('/api/admin/contact-messages','GET',undefined,member)).status,403);checks.push('native session creation and unchanged member permissions');
 assert.equal(JSON.stringify((await data(await request('/api/family','GET',undefined,admin))).people),baseline);checks.push('existing family data unchanged');
 writeFileSync(dir+'/native-d1.json',JSON.stringify({passed:true,checks,providerMode:'simulated',productionWrites:false},null,2));console.log('PASS native workerd/D1 social authentication',checks.length,'checks');
}catch(error){writeFileSync(dir+'/native-d1.json',JSON.stringify({passed:false,checks,error:String(error),productionWrites:false},null,2));throw error;}
finally{clearTimeout(deadline);stop();log?.end();rmSync(entry,{force:true});rmSync(configPath,{force:true});}
