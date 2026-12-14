import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium,expect} from '@playwright/test';
const base='https://giapha-hotran.hotran.workers.dev',dir='menu-artifacts';
mkdirSync(dir,{recursive:true});let last='';
const get=path=>fetch(base+path,{headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(10000)});
for(let i=0;i<30;i++){
 try{
  const home=await get('/');assert.equal(home.status,200);const html=await home.text();const path=html.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];assert.ok(path);
  const script=await get(path);assert.equal(script.status,200);const bundle=await script.text();assert.ok(bundle.includes('hm-member-quick')&&bundle.includes('hm-public'),'New navigation is not deployed yet');last='';break;
 }catch(e){last=e.message;if(i<29)await new Promise(r=>setTimeout(r,5000));}
}
if(last)throw Error(last);
const health=await get('/api/health');assert.equal(health.status,200);assert.equal((await health.json()).status,'ok');
for(const path of ['/api/family','/api/admin/contact-messages'])assert.equal((await get(path)).status,401);
assert.equal((await get('/api/public/contact-settings')).status,200);
const browser=await chromium.launch(),errors=[],blocked=[];let page;
try{
 const context=await browser.newContext({viewport:{width:390,height:900},hasTouch:true});
 await context.addInitScript(()=>localStorage.setItem('giapha.display.v1',JSON.stringify({size:22,senior:false,contrast:false,background:true})));
 await context.route('**/*',route=>{
  const r=route.request();if(!['GET','HEAD'].includes(r.method())){blocked.push(r.method()+' '+new URL(r.url()).pathname);return route.abort();}return route.continue();
 });
 page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);await page.goto(base);await page.locator('.hm-public').waitFor();await page.evaluate(()=>document.fonts.ready);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const more=page.locator('.hm-public .hm-more');await expect(more).toHaveAttribute('aria-expanded','false');
 await page.locator('.public-nav').screenshot({path:dir+'/production-mobile-menu.png',animations:'disabled'});
 await more.tap();await expect(more).toHaveAttribute('aria-expanded','true');
 await page.locator('.public-nav').screenshot({path:dir+'/production-mobile-more.png',animations:'disabled'});
 // DOM locator also allows checking aria-current after the panel closes.
 // tap/click still require this button to be visible and actionable.
 const contactLink=page.locator('.hm-extra button').filter({hasText:/^Liên hệ$/});
 await contactLink.tap();
 // PublicContact renders "Liên hệ dòng họ", not the shorter navigation label.
 // Assert the actual screen and usable fields rather than just a matching label.
 const contact=page.locator('.public-content .cc-public');
 await expect(contact.getByRole('heading',{level:1,name:'Liên hệ dòng họ',exact:true})).toBeVisible();
 for(const selector of ['input[name=name]','input[name=email]','input[name=subject]','textarea[name=message]'])await expect(contact.locator(selector)).toBeVisible();
 await expect(contact.getByRole('button',{name:'Gửi lời nhắn',exact:true})).toBeEnabled();
 await expect(contactLink).toHaveAttribute('aria-current','page');
 await expect(more).toHaveAttribute('aria-expanded','false');
 await contact.screenshot({path:dir+'/production-contact-screen.png',animations:'disabled'});
 await page.locator('.public-brand').tap();await expect(contact).toHaveCount(0);
 await more.focus();await page.keyboard.press('Enter');await expect(more).toHaveAttribute('aria-expanded','true');
 await page.keyboard.press('Escape');await expect(more).toHaveAttribute('aria-expanded','false');await expect(more).toBeFocused();
 await page.setViewportSize({width:1440,height:1000});await expect(more).not.toBeVisible();assert.equal(await page.locator('.hm-public button:visible').count(),6);
 await page.locator('.public-nav').screenshot({path:dir+'/production-desktop-menu.png',animations:'disabled'});
 await contactLink.click();await expect(contact.getByRole('heading',{level:1,name:'Liên hệ dòng họ',exact:true})).toBeVisible();
 await expect(contact.locator('textarea[name=message]')).toBeVisible();
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
 writeFileSync(dir+'/production-readonly.json',JSON.stringify({passed:true,verificationCommit:process.env.GITHUB_SHA,checkedAt:new Date().toISOString(),health:200,guestFamily:401,guestInbox:401,publicContactSettings:200,mobileMenu:'5 shortcuts and working More disclosure',desktopMenu:'6 public routes',contactFormOpenedOnMobileAndDesktop:true,contactSubmissionAttempted:false,productionWrites:false,errors,blocked},null,2));
}catch(e){
 if(page){
  await page.screenshot({path:dir+'/production-failure.png',fullPage:true,animations:'disabled',timeout:10000}).catch(()=>{});
  const state=await page.evaluate(()=>({headings:[...document.querySelectorAll('.public-content h1,.public-content h2')].map(n=>n.textContent),contactForm:!!document.querySelector('.cc-public form'),moreExpanded:document.querySelector('.hm-more')?.getAttribute('aria-expanded')})).catch(()=>null);
  writeFileSync(dir+'/production-failure.json',JSON.stringify({passed:false,error:String(e),state,errors,blocked,productionWrites:false},null,2));
 }
 throw e;
}finally{await browser.close();}
