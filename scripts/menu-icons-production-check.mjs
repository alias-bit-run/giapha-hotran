import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium,expect} from '@playwright/test';
const base='https://giapha-hotran.hotran.workers.dev',dir='menu-artifacts';
mkdirSync(dir,{recursive:true});let last='';
const get=path=>fetch(base+path,{headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(10000)});
for(let i=0;i<30;i++){
 try{
  const home=await get('/');assert.equal(home.status,200);const html=await home.text();const path=html.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];assert.ok(path);
  const script=await get(path);const bundle=await script.text();assert.ok(bundle.includes('hm-member-quick')&&bundle.includes('hm-public'),'New navigation is not deployed yet');last='';break;
 }catch(e){last=e.message;if(i<29)await new Promise(r=>setTimeout(r,5000));}
}
if(last)throw Error(last);
const health=await get('/api/health');assert.equal(health.status,200);assert.equal((await health.json()).status,'ok');
for(const path of ['/api/family','/api/admin/contact-messages'])assert.equal((await get(path)).status,401);
const browser=await chromium.launch(),errors=[],blocked=[];
try{
 const context=await browser.newContext({viewport:{width:390,height:900},hasTouch:true});
 await context.addInitScript(()=>localStorage.setItem('giapha.display.v1',JSON.stringify({size:22,senior:false,contrast:false,background:true})));
 await context.route('**/*',route=>{
  const r=route.request();if(!['GET','HEAD'].includes(r.method())){blocked.push(r.method()+' '+new URL(r.url()).pathname);return route.abort();}return route.continue();
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);await page.goto(base);await page.locator('.hm-public').waitFor();await page.evaluate(()=>document.fonts.ready);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const more=page.locator('.hm-public .hm-more');await expect(more).toHaveAttribute('aria-expanded','false');
 await page.locator('.public-nav').screenshot({path:dir+'/production-mobile-menu.png',animations:'disabled'});
 await more.tap();await expect(more).toHaveAttribute('aria-expanded','true');await page.locator('.hm-extra button').filter({hasText:'Liên hệ'}).tap();await page.locator('.public-content h1').filter({hasText:/^Liên hệ$/}).waitFor();await expect(more).toHaveAttribute('aria-expanded','false');
 await page.locator('.public-brand').tap();await more.focus();await page.keyboard.press('Enter');await page.keyboard.press('Escape');await expect(more).toBeFocused();
 await page.setViewportSize({width:1440,height:1000});await expect(more).not.toBeVisible();assert.equal(await page.locator('.hm-public button:visible').count(),6);await page.locator('.public-nav').screenshot({path:dir+'/production-desktop-menu.png',animations:'disabled'});
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
 writeFileSync(dir+'/production-readonly.json',JSON.stringify({passed:true,commit:process.env.GITHUB_SHA,checkedAt:new Date().toISOString(),health:200,guestFamily:401,guestInbox:401,mobileMenu:'5 shortcuts and working More disclosure',desktopMenu:'6 public routes',productionWrites:false,errors,blocked},null,2));
}finally{await browser.close();}
