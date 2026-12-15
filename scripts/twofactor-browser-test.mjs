import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,createWriteStream} from 'node:fs';
import {spawn,execFileSync} from 'node:child_process';
import {chromium,webkit} from '@playwright/test';
import {totpAt} from '../cloudflare/twofactor-core.mjs';

const origin='http://127.0.0.1:8814';
const pwd='ci-mfa-browser-admin-password-12345';
const bootstrap='ci-mfa-browser-bootstrap-12345678901234567890';
const mfaKey=Buffer.alloc(32,97).toString('base64');
const evidence='mfa-browser-artifacts';mkdirSync(evidence,{recursive:true});
const persist=evidence+'/isolated-d1';mkdirSync(persist,{recursive:true});
let server,log;const results=[],errors=[];
const kill=()=>{
 if(!server)return;
 try{process.kill(-server.pid,'SIGTERM');}catch{server.kill('SIGTERM');}
 server.stdout?.destroy();server.stderr?.destroy();
};
const timeout=setTimeout(()=>{kill();process.exit(1);},230000);
try{
 writeFileSync('.dev.vars','ADMIN_BOOTSTRAP_TOKEN='+bootstrap+'\nMFA_ENCRYPTION_KEY='+mfaKey+'\n');
 execFileSync('npx',['--yes','wrangler@4','d1','execute','giapha-hotran-db',
  '--local','--persist-to='+persist,'--file=cloudflare/demo-d1.sql'],{
  stdio:'pipe',timeout:90000,maxBuffer:10000000,env:{...process.env,CI:'true'}});
 server=spawn('npx',['--yes','wrangler@4','dev','--local','--ip','127.0.0.1','--port','8814','--persist-to='+persist],{
  detached:true,env:{...process.env,CI:'true'},stdio:['ignore','pipe','pipe']});
 log=createWriteStream(evidence+'/worker.log');server.stdout.pipe(log);server.stderr.pipe(log);
 let ready=false;
 for(let n=0;n<150;n++){
  try{if((await fetch(origin+'/api/health',{signal:AbortSignal.timeout(2000)})).ok){ready=true;break;}}
  catch{}
  await new Promise(resolve=>setTimeout(resolve,300));
 }
 assert.equal(ready,true,'local MFA worker failed startup');
 const boot=await fetch(origin+'/api/auth/bootstrap',{method:'POST',
  headers:{Origin:origin,'Content-Type':'application/json'},
  body:JSON.stringify({name:'Browser MFA Admin',email:'mfa-browser@example.org',
   password:pwd,bootstrapToken:bootstrap})});
 assert.equal(boot.status,200,await boot.clone().text());
 const session=/family_session=([^;]+)/.exec(boot.headers.get('Set-Cookie'))?.[1];
 assert.ok(session);
 let manualSecret,recoveryCodes;
 for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await engine.launch();
  try{
   const context=await browser.newContext({viewport:{width:name==='chromium'?1200:390,height:850}});
   await context.addCookies([{name:'family_session',value:session,
    domain:'127.0.0.1',path:'/',httpOnly:true,secure:false,sameSite:'Strict'}]);
   const page=await context.newPage();
   page.on('pageerror',e=>errors.push(name+': '+e.message));
   await page.goto(origin);
   await page.locator('.sidebar').waitFor();
   if(name==='chromium'){
    await page.locator('#family-navigation').getByRole('button',{name:/Bảo mật 2FA/}).click();
    await page.getByRole('heading',{name:'Bảo mật tài khoản bằng 2FA'}).waitFor();
    await page.getByLabel('Mật khẩu hiện tại').fill(pwd);
    await page.getByRole('button',{name:'Bắt đầu bật 2FA'}).click();
    const token=page.locator('.tfa-secret').first();
    await token.waitFor();manualSecret=(await token.innerText()).trim();
    assert.match(manualSecret,/^[A-Z2-7]{32}$/);
    const step=Math.floor(Date.now()/30000)-1;
    await page.getByPlaceholder('000000').fill(await totpAt(manualSecret,step));
    await page.getByRole('button',{name:'Xác nhận và kích hoạt 2FA'}).click();
    await page.getByRole('heading',{name:/Mã khôi phục/}).waitFor();
    recoveryCodes=await page.locator('.tfa-code-grid code').allTextContents();
    assert.equal(recoveryCodes.length,8);
   }
   // The current authenticated bootstrap session was verified by setup.
   // Simulate HTTPS Set-Cookie on the loopback HTTP test origin explicitly.
   // Browser Secure cookies differ across engines for http://127.0.0.1;
   // always replace the verified session with the new pending login cookie.
   const login=await fetch(origin+'/api/auth/login',{method:'POST',
    headers:{Origin:origin,'Content-Type':'application/json'},
    body:JSON.stringify({email:'mfa-browser@example.org',password:pwd})});
   const loginData=await login.json();
   assert.equal(login.status,200);assert.equal(loginData.twoFactorRequired,true);
   assert.equal(loginData.user,null);
   const newSession=/family_session=([a-f0-9]{64})/.exec(login.headers.get('Set-Cookie'))?.[1];
   assert.ok(newSession,'new pending session was not issued');
   await context.addCookies([{name:'family_session',value:newSession,
    domain:'127.0.0.1',path:'/',httpOnly:true,secure:false,sameSite:'Strict'}]);
   const blocked=await page.evaluate(async()=>fetch('/api/family').then(r=>r.status));
   assert.equal(blocked,428,'private API must be blocked before second factor');
   await page.reload();
   await page.getByRole('heading',{name:'Xác thực hai bước'}).waitFor();
   if(name==='chromium'){
    await page.getByRole('textbox',{name:'Mã xác thực hai bước'}).fill(
     await totpAt(manualSecret,Math.floor(Date.now()/30000)));
   }else{
    await page.getByRole('textbox',{name:'Mã xác thực hai bước'}).fill(recoveryCodes[0]);
   }
   await page.getByRole('button',{name:'Xác minh và tiếp tục'}).click();
   await page.locator('.sidebar').waitFor();
   assert.equal(await page.evaluate(async()=>fetch('/api/family').then(r=>r.status)),200);
   results.push({browser:name,mfaLogin:true,protectedAPIGated:true,
    recoveryUsed:name==='webkit',viewport:await page.evaluate(()=>window.innerWidth)});
   await context.close();
  }finally{await browser.close();}
 }
 assert.deepEqual(errors,[]);
 writeFileSync(evidence+'/result.json',JSON.stringify({passed:true,results},null,2));
 console.log(JSON.stringify({passed:true,results}));
}catch(e){
 writeFileSync(evidence+'/result.json',JSON.stringify({
  passed:false,error:String(e.stack||e),results,errors},null,2));
 throw e;
}finally{clearTimeout(timeout);kill();log?.end();}
