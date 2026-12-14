/* Read-only production evidence: never begin OAuth, submit forms, or create test accounts. */
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium,expect} from '@playwright/test';
const base='https://giapha-hotran.hotran.workers.dev',dir='social-artifacts';mkdirSync(dir,{recursive:true});
const get=path=>fetch(base+path,{redirect:'error',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(12000)});
let ready=false;for(let n=0;n<24;n++){
 const r=await get('/api/auth/providers');if(r.ok){const data=await r.json();if(typeof data.google?.enabled==='boolean'&&typeof data.apple?.enabled==='boolean'){ready=true;break;}}
 await new Promise(r=>setTimeout(r,5000));
}
assert.ok(ready,'Social registration API is not deployed');
const state=await (await get('/api/auth/providers')).json();
assert.equal((await get('/api/health')).status,200);
assert.equal((await get('/api/family')).status,401);
assert.equal((await get('/api/admin/membership-requests')).status,401);
const browser=await chromium.launch(),errors=[],blocked=[],checks=[];let page;
try{
 const context=await browser.newContext({viewport:{width:390,height:1000}});
 await context.route('**/*',route=>{const r=route.request();if(!['GET','HEAD'].includes(r.method())){blocked.push(r.method()+' '+new URL(r.url()).pathname);return route.abort();}return route.continue();});
 page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 for(const width of [390,1440]){
  await page.setViewportSize({width,height:1000});await page.goto(base);await page.locator('.public-auth-actions .button.primary').click();
  await expect(page.locator('.social-button')).toHaveCount(2);
  for(const provider of ['google','apple']){if(state[provider].enabled)await expect(page.locator('.social-'+provider)).toBeEnabled();else await expect(page.locator('.social-'+provider)).toBeDisabled();}
  await expect(page.locator('input[name="password"]')).toBeVisible();await expect(page.locator('.public-form-section h1')).toHaveText('Yêu cầu gia nhập');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.locator('.public-form-section').screenshot({path:dir+'/production-registration-'+width+'.png',animations:'disabled'});
  checks.push({width,emailFallback:true,providerButtons:true});
 }
 await page.locator('.public-login').click();await expect(page.locator('.social-button')).toHaveCount(2);await expect(page.locator('input[name="password"]')).toBeVisible();
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
 writeFileSync(dir+'/production-readonly.json',JSON.stringify({passed:true,commit:process.env.GITHUB_SHA,checkedAt:new Date().toISOString(),providers:state,checks,health:200,guestFamily:401,guestMembership:401,liveProviderLoginTested:false,productionWrites:false,errors,blocked},null,2));
}catch(e){writeFileSync(dir+'/production-failure.json',JSON.stringify({passed:false,error:String(e),errors,blocked,productionWrites:false},null,2));throw e;}
finally{await browser.close();}
