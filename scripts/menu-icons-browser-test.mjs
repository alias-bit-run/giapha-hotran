import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,createWriteStream,rmSync} from 'node:fs';
import {spawn,execFileSync} from 'node:child_process';
import {chromium,webkit,expect} from '@playwright/test';
const dir='menu-artifacts',persist='.wrangler/menu-test',origin='http://127.0.0.1:8808';
const password='isolated-menu-admin-12345',bootstrap='isolated-menu-bootstrap-12345678901234567890';
const checks=[],errors=[];let server,log,browser,page;
mkdirSync(dir,{recursive:true});
function stop(){if(!server)return;try{process.kill(-server.pid,'SIGTERM');}catch{server.kill('SIGTERM');}server.stdout?.destroy();server.stderr?.destroy();}
const deadline=setTimeout(()=>{stop();process.exit(1);},360000);
const tick=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
async function api(path,data,cookie=''){
 const r=await fetch(origin+path,{method:data?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:data?JSON.stringify(data):undefined});
 assert.ok(r.ok,path+' '+r.status+' '+(r.ok?'':await r.text()));return {data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};
}
async function geometry(selector){
 return page.locator(selector).evaluate(el=>{
  const visible=node=>node.getBoundingClientRect().width>0&&getComputedStyle(node).visibility!=='hidden';
  const controls=[...el.querySelectorAll('button')].filter(visible),strip=el.querySelector('.hm-primary');
  const rect=node=>{const r=node.getBoundingClientRect();return {x:r.x,right:r.right,w:r.width,h:r.height};};
  return {root:document.documentElement.scrollWidth,width:innerWidth,menu:rect(el),strip:strip?rect(strip):null,
   buttons:controls.map(b=>({...rect(b),name:b.textContent.trim(),clipped:b.scrollWidth>b.clientWidth+2})),
   icons:[...el.querySelectorAll('.heritage-icon')].filter(visible).map(i=>{const s=getComputedStyle(i.querySelector('svg')),c=getComputedStyle(i);return {icon:i.dataset.icon,stroke:s.strokeWidth,width:i.getBoundingClientRect().width,height:i.getBoundingClientRect().height,color:c.color,background:c.backgroundImage,active:!!i.parentElement.matches('.selected,.active,.hm-contains-current')};})};
 });
}
async function open(mode,size){
 await page.goto(origin+'?qa-size='+size);if(mode==='preview')await page.locator('.topbar button[title="Xem website công khai"]').click();
 await page.locator(mode==='guest'||mode==='preview'?'.hm-public':'.topbar').waitFor();await page.evaluate(()=>document.fonts.ready);await tick();
}
async function shot(name,selector){await page.locator(selector).screenshot({path:dir+'/'+name+'.png',animations:'disabled',timeout:12000});}
try{
 rmSync(persist,{recursive:true,force:true});writeFileSync('.dev.vars','ADMIN_BOOTSTRAP_TOKEN='+bootstrap+'\n');
 execFileSync('npx',['--yes','wrangler@4','d1','execute','giapha-hotran-db','--local','--persist-to',persist,'--file=cloudflare/demo-d1.sql'],{stdio:'pipe',timeout:90000,maxBuffer:10000000,env:{...process.env,CI:'true'}});
 server=spawn('npx',['--yes','wrangler@4','dev','--local','--persist-to',persist,'--ip','127.0.0.1','--port','8808'],{detached:true,env:{...process.env,CI:'true'},stdio:['ignore','pipe','pipe']});log=createWriteStream(dir+'/worker.log');server.stdout.pipe(log);server.stderr.pipe(log);
 let ready=false;for(let i=0;i<200;i++){try{if((await fetch(origin+'/api/health',{signal:AbortSignal.timeout(2000)})).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,300));}assert.ok(ready,'Local D1 did not start');
 const admin=await api('/api/auth/bootstrap',{name:'Menu Test Admin',email:'menu-admin@example.org',password,bootstrapToken:bootstrap});
 const memberPassword='isolated-menu-member-12345';await api('/api/auth/membership-requests',{name:'Menu Test Member',email:'menu-member@example.org',password:memberPassword,reason:'Local navigation permission test'});
 const requests=await api('/api/admin/membership-requests',null,admin.cookie);const pending=requests.data.find(x=>x.email==='menu-member@example.org');assert.ok(pending);
 await api('/api/admin/membership-requests/'+pending.id+'/approve',{},admin.cookie);
 const member=await api('/api/auth/login',{email:'menu-member@example.org',password:memberPassword});
 const source=await api('/api/family',null,admin.cookie);const originalPeople=JSON.stringify(source.data.people);
 for(const [engine,type] of Object.entries({chromium,webkit})){
  browser=await type.launch();
  for(const mode of ['guest','preview','admin','member']){
   const context=await browser.newContext({viewport:{width:1440,height:1000},hasTouch:true});
   const session=mode==='guest'?'':mode==='member'?member.cookie:admin.cookie;
   if(session)await context.addCookies([{name:'family_session',value:session.split('=')[1],domain:'127.0.0.1',path:'/',httpOnly:true,secure:false,sameSite:'Strict'}]);
   await context.addInitScript(()=>{const n=Number(new URL(location.href).searchParams.get('qa-size'))||18;localStorage.setItem('giapha.display.v1',JSON.stringify({size:n,senior:false,contrast:false,background:true}));});
   page=await context.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(engine+'/'+mode+': '+e.message));
   for(const width of [320,390,768,1000,1440])for(const size of [14,22,32]){
    await page.setViewportSize({width,height:1000});await open(mode,size);
    const publicMode=['guest','preview'].includes(mode),sel=publicMode?'.hm-public':width<=800?'.hm-member-quick':'.side-nav';
    const g=await geometry(sel);assert.ok(g.root<=width+1,'Page overflow '+engine+'/'+mode+'/'+width+'/'+size+' '+g.root);
    assert.ok(g.buttons.length>0);assert.ok(g.buttons.every(b=>b.w>=43.5&&b.h>=43.5&&!b.clipped),'Button geometry '+JSON.stringify(g));
    assert.ok(g.icons.every(i=>i.width>=(publicMode&&width<=800?39.5:43.5)&&i.height>=(publicMode&&width<=800?39.5:43.5)&&i.stroke==='1.7px'),'Icon geometry '+JSON.stringify(g));
    if(width<=800){assert.ok(Math.abs(g.strip.w-g.menu.w)<2,'Primary strip must span the menu, not one legacy grid column');if(width>=390&&size<=22)assert.ok(g.buttons.every(b=>b.x>=g.menu.x-1&&b.right<=g.menu.right+1),'Five shortcuts must be visible at common mobile size');}
    const selected=g.icons.find(i=>i.active),normal=g.icons.find(i=>!i.active);assert.ok(selected&&normal&&selected.background!==normal.background&&selected.color!==normal.color,'Active tile must use the gold design, not legacy brown');
    if(publicMode){assert.equal(g.buttons.length,width<=800?5:6);assert.equal(await page.locator('.hm-public [data-icon="lineage"]').count(),0);}
    if(mode==='member'){for(const name of ['Hòm thư','An toàn dữ liệu','Quản trị viên','Xét duyệt nội dung','Nhập / xuất dữ liệu'])assert.equal(await page.locator('.side-nav button').filter({hasText:name}).count(),0);}
    checks.push({engine,mode,width,size,layout:'pass',visibleButtons:g.buttons.length});
    if(engine==='chromium'&&((width===390&&size===22)||(width===1440&&size===14))&&mode!=='member')await shot(mode+'-'+width+'-'+size,publicMode?'.public-nav':'.sidebar');
   }
   await page.setViewportSize({width:390,height:900});await open(mode,22);
   if(['guest','preview'].includes(mode)){
    const more=page.locator('.hm-public .hm-more');await more.focus();await page.keyboard.press('Enter');await expect(more).toHaveAttribute('aria-expanded','true');await page.keyboard.press('Tab');await expect(page.locator('.hm-extra button').first()).toBeFocused();
    // Menu boundary regression
    await page.keyboard.press('Tab');await page.keyboard.press('Tab');await expect(more).toHaveAttribute('aria-expanded','false');await more.focus();await page.keyboard.press('Enter');await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');await expect(more).toBeFocused();await expect(more).toHaveAttribute('aria-expanded','false');
    await more.tap();await page.locator('.public-brand').tap();await expect(more).toHaveAttribute('aria-expanded','false');
    await more.tap();if(engine==='chromium'&&mode==='guest')await shot('mobile-more-open','.public-nav');await page.locator('.hm-extra button').filter({hasText:'Liên hệ'}).tap();await page.locator('.public-content h1').filter({hasText:'Liên hệ'}).waitFor();await expect(more).toHaveAttribute('aria-expanded','false');await expect(more).toHaveClass(/hm-contains-current/);
    await more.tap();await page.locator('.hm-extra button').filter({hasText:'Ký ức & Phả ký'}).tap();await expect(more).toHaveAttribute('aria-expanded','false');
    await page.locator('.public-brand').tap();await more.tap();await page.setViewportSize({width:1440,height:1000});await expect(more).not.toBeVisible();await expect(more).toHaveAttribute('aria-expanded','false');await expect(page.locator('.hm-extra button').first()).toBeVisible();await page.setViewportSize({width:390,height:900});await expect(more).toHaveAttribute('aria-expanded','false');
    await page.locator('.public-nav .display-options summary').tap();await page.getByLabel('Tương phản cao',{exact:true}).check();await page.keyboard.press('Escape');await page.locator('.public-brand').tap();
    const colors=await page.locator('.hm-item.selected .heritage-tile').evaluate(el=>({color:getComputedStyle(el).color,background:getComputedStyle(el).backgroundColor}));assert.notEqual(colors.color,colors.background);checks.push({engine,mode,actions:'More, keyboard, Escape, outside, contact/book routes, resize, contrast passed'});
   }else{
    const more=page.locator('.hm-member-quick .hm-more');await more.tap();await expect(page.locator('.side-nav')).toBeVisible();await page.keyboard.press('Escape');await expect(more).toBeFocused();await expect(page.locator('.side-nav')).not.toBeVisible();
    await page.locator('.hm-member-quick button').filter({hasText:/^Phả đồ$/}).tap();await page.locator('.tree-canvas').waitFor();await expect(page.locator('.hm-member-quick button[aria-current="page"]')).toHaveText('Phả đồ');
    await more.tap();await page.locator('.side-nav button').filter({hasText:'Tra cứu họ hàng'}).tap();await expect(more).toHaveAttribute('aria-expanded','false');await expect(more).toHaveClass(/hm-contains-current/);
    await more.tap();await page.locator('.side-nav button').filter({hasText:'Thành viên'}).tap();await expect(more).toHaveAttribute('aria-expanded','false');
    await page.locator('.toolbar-avatar').tap();await expect(page.getByRole('region',{name:'Tài khoản của tôi'})).toContainText(mode==='admin'?'Menu Test Admin':'Menu Test Member');await page.keyboard.press('Escape');
    if(mode==='admin'){await more.tap();await page.locator('.side-nav button').filter({hasText:'Hòm thư'}).tap();await page.locator('.cc-inbox').waitFor();assert.equal(await page.locator('.toolbar-mailbox [data-icon="inbox"]').count(),1);}else{assert.equal(await page.locator('.toolbar-mailbox').count(),0);const denied=await context.request.get(origin+'/api/admin/contact-messages');assert.equal(denied.status(),403);}
    await more.tap();if(engine==='chromium'&&mode==='admin')await shot('admin-mobile-expanded','.sidebar');await page.locator('.sidebar-password').tap();await page.getByRole('dialog',{name:'Đổi mật khẩu',exact:true}).waitFor();await page.getByRole('button',{name:'Hủy',exact:true}).click();await expect(more).toHaveAttribute('aria-expanded','false');
    checks.push({engine,mode,actions:'quick routes, More, dismissal, account and permission checks passed'});
   }
   await context.close();
  }
  await browser.close();browser=null;
 }
 assert.deepEqual(errors,[]);assert.equal(JSON.stringify((await api('/api/family',null,admin.cookie)).data.people),originalPeople,'Navigation must not mutate genealogy');
 writeFileSync(dir+'/results.json',JSON.stringify({passed:true,checks,errors,productionWrites:false,primaryDataUntouched:true},null,2));console.log('PASS',checks.length,'menu layout/action cases');
}catch(e){if(page&&!page.isClosed()){await page.screenshot({path:dir+'/failure.png',fullPage:true,timeout:10000}).catch(()=>{});writeFileSync(dir+'/failure.html',await page.content().catch(()=>''));}writeFileSync(dir+'/results.json',JSON.stringify({passed:false,checks,errors,error:String(e.stack),productionWrites:false},null,2));throw e;}
finally{clearTimeout(deadline);await browser?.close();stop();log?.end();}
