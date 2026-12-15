/* Isolated HTTPS browser test. Provider pages and signatures are simulated, not live OAuth. */
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync,mkdirSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,extname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import https from 'node:https';
import {chromium,webkit,expect} from '@playwright/test';
import {createSocialWorker} from '../cloudflare/social-worker.mjs';
const dir='social-artifacts';mkdirSync(dir,{recursive:true});
const certdir=mkdtempSync(join(tmpdir(),'social-https-'));let server,browser,page;
const checks=[],errors=[],external=[];let origin,ip=0;
const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync('cloudflare/demo-d1.sql','utf8'));sqlite.exec('PRAGMA foreign_keys=ON');
function statement(sql,args=[]){const execute=()=>({meta:sqlite.prepare(sql).run(...args),results:[],success:true});return {bind(...values){return statement(sql,values);},async first(){return sqlite.prepare(sql).get(...args)||null;},async all(){return {results:sqlite.prepare(sql).all(...args)};},async run(){return execute();},execute};}
const DB={prepare:sql=>statement(sql),async batch(ops){sqlite.exec('BEGIN');try{const result=ops.map(op=>op.execute());sqlite.exec('COMMIT');return result;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
const originalPeople=JSON.stringify(sqlite.prepare('SELECT * FROM people ORDER BY id').all());
const rsa=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk={...await crypto.subtle.exportKey('jwk',rsa.publicKey),kid:'browser-isolated-key',alg:'RS256',use:'sig'};
const ec=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const privateKey='-----BEGIN PRIVATE KEY-----\n'+Buffer.from(await crypto.subtle.exportKey('pkcs8',ec.privateKey)).toString('base64')+'\n-----END PRIVATE KEY-----';
const issued=new Map();
const worker=createSocialWorker(async(url,options={})=>{
 if(url.endsWith('/certs')||url.endsWith('/keys'))return Response.json({keys:[jwk]});
 assert.ok(['https://oauth2.googleapis.com/token','https://appleid.apple.com/auth/token'].includes(url));
 const form=new URLSearchParams(options.body),claims=issued.get(form.get('code'));if(!claims)return Response.json({error:'invalid_grant'},{status:400});issued.delete(form.get('code'));
 const parts=Buffer.from(JSON.stringify({alg:'RS256',kid:jwk.kid})).toString('base64url')+'.'+Buffer.from(JSON.stringify(claims)).toString('base64url');
 const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',rsa.privateKey,new TextEncoder().encode(parts));
 return Response.json({id_token:parts+'.'+Buffer.from(signature).toString('base64url')});
});
const env={DB,GOOGLE_CLIENT_ID:'isolated-browser.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'isolated-test-only-secret',APPLE_CLIENT_ID:'isolated.browser.web',APPLE_TEAM_ID:'TESTTEAM00',APPLE_KEY_ID:'TESTKEY000',APPLE_PRIVATE_KEY:privateKey,ADMIN_BOOTSTRAP_TOKEN:'isolated-browser-bootstrap-12345678901234567890'};
const dist=resolve('apps/web/dist');
env.ASSETS={async fetch(req){const path=decodeURIComponent(new URL(req.url).pathname),candidate=resolve(dist,'.'+path);if(!candidate.startsWith(dist+'/'))return new Response(readFileSync(join(dist,'index.html')),{headers:{'Content-Type':'text/html'}});const file=existsSync(candidate)&&extname(candidate)?candidate:join(dist,'index.html');const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.woff':'font/woff','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'}[extname(file)]||'application/octet-stream';return new Response(readFileSync(file),{headers:{'Content-Type':mime}});}};
async function direct(path,method='GET',body,cookie='') {return worker.fetch(new Request(origin+path,{method,headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.'+(++ip%230+1)},...(body===undefined?{}:{body:JSON.stringify(body)})}),env);}
async function contextFor(engine,subject){
 const context=await engine.newContext({viewport:{width:390,height:900},hasTouch:true,ignoreHTTPSErrors:true});
 await context.addInitScript(()=>{const n=Number(new URL(location.href).searchParams.get('size'))||18;localStorage.setItem('giapha.display.v1',JSON.stringify({size:n,senior:false,contrast:false,background:true}));});
 await context.route('**/*',async route=>{
  try {
   const request=route.request(),url=new URL(request.url());if(url.origin===origin)return await route.continue();
   const provider=url.host==='accounts.google.com'?'google':url.host==='appleid.apple.com'?'apple':'';
   if(!provider){external.push(url.origin);return await route.abort();}
   assert.equal(request.method(),'GET');assert.equal(url.searchParams.get('redirect_uri'),origin+'/api/auth/social/'+provider+'/callback');
   const code=crypto.randomUUID(),now=Math.floor(Date.now()/1000),email=provider==='apple'?subject+'@privaterelay.appleid.com':subject+'@example.org';
   issued.set(code,{iss:provider==='apple'?'https://appleid.apple.com':'https://accounts.google.com',aud:provider==='apple'?env.APPLE_CLIENT_ID:env.GOOGLE_CLIENT_ID,nonce:url.searchParams.get('nonce'),sub:subject+'-'+provider,email,email_verified:provider==='apple'?'true':true,name:'Browser Test Member',iat:now,exp:now+300});
   const params=new URLSearchParams({state:url.searchParams.get('state'),code});
   // WebKit cannot route.fulfill a synthetic 302. Keep a real cross-site GET
   // navigation from a provider document, so cookie and callback checks still run.
   if(provider==='google')return await route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Isolated Google simulator</title><script>location.replace('+JSON.stringify(origin+'/api/auth/social/google/callback?'+params)+')</script>'});
   const user=JSON.stringify({name:{firstName:'Apple',lastName:'Test Member'}});
   const html=`<!doctype html><title>Isolated Apple simulator</title><form method="post" action="${origin}/api/auth/social/apple/callback"><input name="state" value="${url.searchParams.get('state')}"><input name="code" value="${code}"><input name="user" value="${user.replaceAll('"','&quot;')}"></form><script>document.forms[0].submit()</script>`;
   return await route.fulfill({status:200,contentType:'text/html',body:html});
  } catch(error) {errors.push('Provider fixture: '+error.message);await route.abort().catch(()=>{});}
 });
 return context;
}
try{
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(certdir,'key.pem'),'-out',join(certdir,'cert.pem'),'-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1'],{stdio:'pipe'});
 server=https.createServer({key:readFileSync(join(certdir,'key.pem')),cert:readFileSync(join(certdir,'cert.pem'))},async(req,res)=>{
  try{const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=Buffer.concat(chunks);const response=await worker.fetch(new Request(origin+req.url,{method:req.method,headers:{...req.headers,'CF-Connecting-IP':'192.0.2.'+(++ip%230+1)},...(['GET','HEAD'].includes(req.method)?{}:{body})}),env);
   res.statusCode=response.status;for(const [key,value] of response.headers)if(key!=='set-cookie')res.setHeader(key,value);const cookies=response.headers.getSetCookie();if(cookies.length)res.setHeader('Set-Cookie',cookies);res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.statusCode=500;res.end('Isolated test request failed');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='https://127.0.0.1:'+server.address().port;
 const bootstrap=await direct('/api/auth/bootstrap','POST',{name:'Browser Test Admin',email:'browser-social-admin@example.org',password:'isolated-browser-admin-12345',bootstrapToken:env.ADMIN_BOOTSTRAP_TOKEN});assert.equal(bootstrap.status,200);const adminCookie=bootstrap.headers.getSetCookie()[0].split(';')[0];
 for(const [engine,type] of Object.entries({chromium,webkit})){
  browser=await type.launch();
  const disabled=await contextFor(browser,engine+'-disabled');page=await disabled.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
  delete env.SOCIAL_AUTH_ORIGIN;
  for(const width of [320,390,1440])for(const size of [18,32]){
   await page.setViewportSize({width,height:1000});await page.goto(origin+'?size='+size);await page.locator('.public-auth-actions .button.primary').click();
   const controls=page.locator('.social-button');await expect(controls).toHaveCount(2);for(const c of await controls.all())await expect(c).toBeDisabled();
   await expect(page.locator('.social-provider small').first()).toHaveText('Chưa kết nối OAuth trên máy chủ');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   const g=await controls.evaluateAll(items=>items.map(el=>{const r=el.getBoundingClientRect();return {w:r.width,h:r.height,clipped:el.scrollWidth>el.clientWidth+1};}));assert.ok(g.every(b=>b.w>=44&&b.h>=44&&!b.clipped));
   await expect(page.locator('input[name="password"]')).toBeVisible();checks.push({engine,width,size,disabledLayout:true});
   if(engine==='chromium'&&width===390&&size===18)await page.locator('.public-form-section').screenshot({path:dir+'/registration-not-configured.png'});
  }
  await disabled.close();env.SOCIAL_AUTH_ORIGIN=origin;
  for(const provider of ['google','apple']){
   const subject=engine+'-'+provider;const context=await contextFor(browser,subject);page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin);await page.locator('.public-auth-actions .button.primary').click();
   await expect(page.locator('.social-'+provider)).toBeEnabled();await page.locator('.social-'+provider).click();
   await page.locator('.social-enrollment').waitFor();await expect(page.locator('.social-enrollment input[type="email"]')).toHaveValue(subject+(provider==='apple'?'@privaterelay.appleid.com':'@example.org'));
   await expect(page.locator('input[name="password"]')).toHaveCount(0);await page.locator('.social-enrollment input[name="name"]').fill('Member '+engine+' '+provider);await page.locator('.social-enrollment textarea').fill('Isolated family membership verification');
   if(engine==='chromium')await page.locator('.public-form-section').screenshot({path:dir+'/registration-'+provider+'-verified-simulation.png'});
   await page.locator('.social-enrollment button[type="submit"]').click();await page.locator('.social-success').waitFor();assert.equal((await context.request.get(origin+'/api/family')).status(),401);
   const email=subject+(provider==='apple'?'@privaterelay.appleid.com':'@example.org');const pending=sqlite.prepare("SELECT id FROM membership_requests WHERE email=? AND status='pending'").get(email);assert.ok(pending);
   if(provider==='google'){
    const adminContext=await contextFor(browser,engine+'-admin');await adminContext.addCookies([{name:'family_session',value:adminCookie.split('=')[1],url:origin,httpOnly:true,secure:true,sameSite:'Strict'}]);const admin=await adminContext.newPage();admin.on('dialog',dialog=>dialog.accept());await admin.setViewportSize({width:1440,height:1000});await admin.goto(origin);
    await admin.locator('.side-nav button').filter({hasText:'Xét duyệt nội dung'}).click();const row=admin.locator('.approval-row').filter({hasText:email});await expect(row).toContainText('Xác thực Google');await row.getByRole('button',{name:'Duyệt',exact:true}).click();await expect(row).toHaveCount(0);await adminContext.close();
   }else assert.equal((await direct('/api/admin/membership-requests/'+pending.id+'/approve','POST',{},adminCookie)).status,201);
   await page.locator('.public-login').click();await page.locator('.social-'+provider).click();await page.locator('.app-shell').waitFor();
   await expect(page.locator('.sidebar-password')).toHaveCount(0);await expect(page.locator('.toolbar-mailbox')).toHaveCount(0);
   await page.locator('.toolbar-avatar').click();await expect(page.getByRole('region',{name:'Tài khoản của tôi'})).toContainText('Google / Apple');await page.locator('.toolbar-sign-out').click();await page.locator('.public-site').waitFor();
   assert.equal((await context.request.get(origin+'/api/family')).status(),401);checks.push({engine,provider,verifiedSignup:true,approvalRequired:true,loginAfterApproval:true,logout:true});await context.close();
  }
  await browser.close();browser=null;
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.equal(JSON.stringify(sqlite.prepare('SELECT * FROM people ORDER BY id').all()),originalPeople);assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
 writeFileSync(dir+'/browser-results.json',JSON.stringify({passed:true,checks,providerMode:'isolated cryptographic simulation; no live provider login',productionWrites:false,errors,external},null,2));console.log('PASS',checks.length,'social browser cases; simulated providers only');
}catch(error){writeFileSync(dir+'/browser-results.json',JSON.stringify({passed:false,checks,error:String(error),errors,productionWrites:false},null,2));if(page&&!page.isClosed())await page.screenshot({path:dir+'/browser-failure.png',fullPage:true}).catch(()=>{});throw error;}
finally{await browser?.close();await new Promise(r=>server?server.close(r):r());sqlite.close();rmSync(certdir,{recursive:true,force:true});}
