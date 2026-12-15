import assert from 'node:assert/strict';
import {writeFileSync, mkdirSync, createWriteStream, rmSync} from 'node:fs';
import {spawn, execFileSync} from 'node:child_process';
import {chromium, webkit} from '@playwright/test';

const baseline=process.argv.includes('--baseline');
const directory='public-mobile-artifacts';
const mode=baseline?'baseline':'fixed';
const origin='http://127.0.0.1:8796';
const state='.public-mobile-test-state';
const password='local-mobile-test-password-12345';
const bootstrap='local-mobile-test-bootstrap-123456789012345';
const checks=[],errors=[];let server,log,browser,lastPage;
mkdirSync(directory,{recursive:true});
function stop(){if(!server)return;try{process.kill(-server.pid,'SIGTERM');}catch{server.kill('SIGTERM');}server.stdout?.destroy();server.stderr?.destroy();}
const deadline=setTimeout(()=>{stop();process.exit(1);},300000);
const tick=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
async function shot(page,name){await page.screenshot({path:`${directory}/${mode}-${name}.png`,fullPage:true,animations:'disabled',timeout:12000});}
async function geometry(page){return page.evaluate(()=>{
 const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
 const controls=document.querySelector('.public-auth-actions .reading-controls');
 const slider=innerWidth<=800 ? controls.querySelector('.mobile-reading-slider .reading-slider') || controls.querySelector('.reading-slider') : controls.querySelector('.desktop-reading-slider .reading-slider') || controls.querySelector('.reading-slider');
 const summary=controls.querySelector('summary'), login=document.querySelector('.public-account-actions > .public-login'), join=document.querySelector('.public-account-actions > .button.primary');
 const button=document.querySelector('.public-join-banner > .button');
 const banner=button.parentElement,style=getComputedStyle(button);
 const rgb=v=>(v.match(/[\d.]+/g)||[]).map(Number);
 const lum=a=>a.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
 const fg=rgb(style.color),bg=rgb(style.backgroundColor);
 const a=lum(fg),b=lum(bg);
 return {viewport:innerWidth,rootWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,controls:rect(controls),slider:rect(slider),summary:rect(summary),summaryOverflow:summary.scrollWidth>summary.clientWidth+1,track:rect(slider.querySelector('input')),steps:[...slider.querySelectorAll('button')].map(rect),login:login?rect(login):null,join:join?rect(join):null,button:rect(button),banner:rect(banner),foreground:style.color,background:style.backgroundColor,backgroundImage:style.backgroundImage,opaque:bg.length<4||bg[3]===1,contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),buttonOverflow:button.scrollWidth>button.clientWidth+1,readingSize:getComputedStyle(document.documentElement).getPropertyValue('--reading-size').trim()};
 });}
async function checkUnifiedFonts(page){
 const result=await page.evaluate(async()=>{
  await document.fonts.ready;
  const selectors=['body','.public-nav .public-brand strong','.public-hero-home h1','.public-join-banner > .button'];
  const families=Object.fromEntries(selectors.map(selector=>{
   const element=document.querySelector(selector);
   return [selector,element?getComputedStyle(element).fontFamily:null];
  }));
  return {families,loaded400:document.fonts.check('400 16px "Noto Sans"','Gia phả Tiếng Việt'),
   loaded700:document.fonts.check('700 40px "Noto Sans"','Dòng họ Nguyễn')};
 });
 for(const [selector,family] of Object.entries(result.families))
  assert.ok(family&&/^["']?Noto Sans/.test(family),
   'Expected consistent Noto Sans for '+selector+': '+family);
 assert.ok(result.loaded400&&result.loaded700,'Vietnamese body and heading font faces must load');
 return result;
}
async function open(page,preview,size,contrast=false){
 // Seed on the NEW document: pagehide deliberately persists the old page's
 // committed preferences, so writing storage immediately before reload is wrong.
 if(!page.mobilePresetInstalled){
  await page.addInitScript(()=>{const q=new URL(location.href).searchParams;if(q.has('qa-font'))localStorage.setItem('giapha.display.v1',JSON.stringify({size:Number(q.get('qa-font')),senior:false,contrast:q.get('qa-contrast')==='1',background:true}));});
  page.mobilePresetInstalled=true;
 }
 await page.goto(origin+`?qa-font=${size}&qa-contrast=${Number(contrast)}`,{waitUntil:'domcontentloaded'});
 if(preview)await page.locator('.topbar button[title="Xem website công khai"]').click();
 await page.locator('.public-join-banner').waitFor();
 await page.evaluate(()=>document.fonts.ready);await tick(page);
 assert.equal((await geometry(page)).readingSize,`${size}px`,'Test must use the requested reading size');
}
try{
 rmSync(state,{recursive:true,force:true});
 writeFileSync('.dev.vars',`ADMIN_BOOTSTRAP_TOKEN=${bootstrap}\n`);
 execFileSync('npx',['--yes','wrangler@4','d1','execute','giapha-hotran-db','--local',`--persist-to=${state}`,'--file=cloudflare/demo-d1.sql'],{stdio:'pipe',timeout:90000,maxBuffer:10000000,env:{...process.env,CI:'true'}});
 server=spawn('npx',['--yes','wrangler@4','dev','--local',`--persist-to=${state}`,'--ip','127.0.0.1','--port','8796'],{detached:true,env:{...process.env,CI:'true'},stdio:['ignore','pipe','pipe']});
 log=createWriteStream(`${directory}/${mode}-worker.log`);server.stdout.pipe(log);server.stderr.pipe(log);
 let ready=false;for(let i=0;i<180;i++){try{if((await fetch(origin+'/api/health',{signal:AbortSignal.timeout(2000)})).status===200){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,300));}assert.ok(ready,'Local Worker not ready');
 const auth=await fetch(origin+'/api/auth/bootstrap',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({name:'Mobile QA Admin',email:'mobile-qa@example.org',password,bootstrapToken:bootstrap})});assert.equal(auth.status,200,await auth.clone().text());
 const cookie=/family_session=([^;]+)/.exec(auth.headers.get('set-cookie'))[1];
 const engines=baseline?{chromium}:{chromium,webkit};
 for(const [engine,type] of Object.entries(engines)){
  browser=await type.launch();
  for(const preview of [false,true]){
   const context=await browser.newContext({viewport:{width:390,height:844}});
   if(preview)await context.addCookies([{name:'family_session',value:cookie,domain:'127.0.0.1',path:'/',httpOnly:true,secure:false,sameSite:'Strict'}]);
   const page=await context.newPage();lastPage=page;page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(`${engine}: ${e.message}`));
   if(baseline){
    await open(page,preview,22);const g=await geometry(page);checks.push({engine,preview,size:22,...g});
    assert.ok(g.controls.height>70,'Expected original mobile controls to wrap');
    assert.ok(!g.opaque||g.contrast<4.5,'Expected low-contrast original join button');
    await page.locator('.public-nav').screenshot({path:`${directory}/baseline-${preview?'preview':'guest'}-header.png`});
    await page.locator('.public-join-banner').screenshot({path:`${directory}/baseline-${preview?'preview':'guest'}-join.png`});
   }else{
    for(const width of [320,360,390,430,768,1440]){
     await page.setViewportSize({width,height:900});
     for(const size of [14,18,22,28,32]){
      await open(page,preview,size);await page.mouse.move(0,0);const g=await geometry(page);checks.push({engine,preview,size,width,...g});
      const tag=`${engine} preview=${preview} width=${width} font=${size}`;
       if(width===390&&size===22)checks.push({engine,preview,typography:await checkUnifiedFonts(page)});
      assert.ok(g.rootWidth<=width+1&&g.bodyWidth<=width+1,'Horizontal page overflow: '+tag);
      if(width<=800){
        assert.ok(g.controls.height>=43&&g.controls.height<=48,'Settings icon target must be 44px: '+tag);
        assert.ok(g.summary.width>=43.5&&g.summary.height>=43.5,'Settings touch target shrunk: '+tag);
        assert.ok(g.summary.right<=width-8,'Settings leave viewport: '+tag);
        assert.ok(!g.summaryOverflow,'Settings icon clipped: '+tag);
        if(!preview){assert.ok(g.login&&g.join&&Math.abs(g.login.y-g.join.y)<=3,'Sign in and join should share a row: '+tag);}
      } else assert.ok(g.steps.every(r=>r.width>=43.5&&r.height>=43.5),'Desktop touch targets shrunk: '+tag);
      assert.ok(g.opaque&&g.contrast>=4.5,'Join text contrast: '+tag+JSON.stringify(g));
      assert.ok(!g.buttonOverflow&&g.button.height>=47.5&&g.button.right<=g.banner.right+1,'Join button clipped: '+tag);
      if(width===390&&[22,32].includes(size)&&engine==='chromium'){
       await page.locator('.public-nav').screenshot({path:`${directory}/fixed-${preview?'preview':'guest'}-${size}-header.png`});
       await page.locator('.public-join-banner').screenshot({path:`${directory}/fixed-${preview?'preview':'guest'}-${size}-join.png`});
      }
     }
    }
    await page.setViewportSize({width:390,height:844});await open(page,preview,22);
    const heritageHeading=await page.locator('.public-hero-home h1').innerText();assert.ok(heritageHeading.includes('Một cội nguồn')&&heritageHeading.includes('muôn thế hệ'),'Heritage hero title must be visible');
    assert.equal(await page.locator('.public-explore-card').count(),6,'Six public discovery shortcuts must be present');
    assert.equal(await page.locator('.public-brand-mark img').getAttribute('src'),'/icons/family-app-icon.svg','Only the original site emblem should be used');
    await page.locator('.public-nav .display-options > summary').click();await page.locator('.public-nav .display-options-panel').waitFor();
    const slider=page.getByRole('slider',{name:'Cỡ chữ',exact:true});const bounds=await slider.boundingBox();
    assert.ok(bounds&&bounds.width>=30,'Mobile reading slider should be visible inside settings');
    await page.mouse.move(bounds.x+5,bounds.y+bounds.height/2);await page.mouse.down();
    await page.mouse.move(bounds.x+bounds.width-5,bounds.y+bounds.height/2,{steps:24});
    assert.equal((await geometry(page)).readingSize,'22px','Page must not reflow during dragging');
    await page.mouse.up();await tick(page);assert.notEqual((await geometry(page)).readingSize,'22px');
    await page.getByRole('button',{name:'Giảm cỡ chữ',exact:true}).click();
    const panel=await page.locator('.public-nav .display-options-panel').boundingBox();assert.ok(panel.x>=0&&panel.x+panel.width<=390&&panel.y+panel.height<=845,'Settings popup clipped');
    await page.getByLabel('Tương phản cao',{exact:true}).check();await tick(page);const contrast=await geometry(page);assert.ok(contrast.opaque&&contrast.contrast>=4.5);
    await page.keyboard.press('Escape');assert.equal(await page.locator('.public-nav .display-options').evaluate(e=>e.open),false);
    await page.locator('.public-explore-card').filter({hasText:'Cội nguồn'}).click();
    await page.locator('.public-story-section h1').filter({hasText:'Về dòng họ'}).waitFor();
    await page.locator('.public-brand').click();await page.locator('.public-explore-card').first().waitFor();
    await page.locator('.public-join-banner > .button').click();await page.locator('.public-form-section h1').filter({hasText:'Yêu cầu gia nhập'}).waitFor();
    if(preview){await page.locator('.public-nav .public-return').click();await page.locator('.topbar').waitFor();}
    checks.push({engine,preview,actions:'drag, step, settings, contrast, Escape, join routing and preview return passed'});
   }
   await context.close();
  }
  if(!baseline){
   const touch=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});const p=await touch.newPage();lastPage=p;p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));await p.goto(origin);await p.locator('.public-nav').waitFor();
   await p.locator('.public-nav .display-options > summary').tap();
   await p.getByRole('button',{name:'Tăng cỡ chữ',exact:true}).tap();await tick(p);assert.equal((await geometry(p)).readingSize,'19px');await p.getByLabel('Giao diện dễ đọc',{exact:true}).check();await p.locator('.public-brand').tap();await p.locator('.public-join-banner > .button').tap();await p.locator('.public-form-section h1').filter({hasText:'Yêu cầu gia nhập'}).waitFor();
   checks.push({engine,touch:'mobile tap, senior mode and join action passed'});await touch.close();
  }
  await browser.close();browser=null;
 }
 assert.deepEqual(errors,[]);
 writeFileSync(`${directory}/${mode}-results.json`,JSON.stringify({passed:true,mode,checks,errors},null,2));
 console.log(`PASS ${mode}: ${checks.length} layout/action cases; no browser page errors.`);
}catch(e){if(lastPage&&!lastPage.isClosed())await shot(lastPage,'failure').catch(()=>{});writeFileSync(`${directory}/${mode}-results.json`,JSON.stringify({passed:false,mode,checks,errors,error:String(e.stack)},null,2));throw e;}
finally{clearTimeout(deadline);await browser?.close();stop();log?.end();}
