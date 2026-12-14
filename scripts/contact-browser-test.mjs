import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,mkdirSync,createWriteStream} from 'node:fs';
import {spawn,execFileSync} from 'node:child_process';
import {chromium} from '@playwright/test';
mkdirSync('contact-artifacts',{recursive:true});
const origin='http://127.0.0.1:8799',password='ci-contact-admin-12345',bootstrap='ci-only-contact-bootstrap-123456789012345';
const results=[],errors=[];let browser,page,publicPage,server,log;
const stage=name=>{writeFileSync('contact-artifacts/stage.txt',name);console.log('BROWSER STEP:',name);};
function stopServer(){if(!server)return;try{process.kill(-server.pid,'SIGTERM');}catch{server.kill('SIGTERM');}server.stdout?.destroy();server.stderr?.destroy();}
const hardTimeout=setTimeout(()=>{writeFileSync('contact-artifacts/timeout.txt','Browser run exceeded 4 minutes');stopServer();process.exit(1);},240000);
const shot=(p,name)=>p.screenshot({path:'contact-artifacts/'+name+'.png',fullPage:true,timeout:10000,animations:'disabled'});
try{
 stage('initializing isolated D1');
 writeFileSync('.dev.vars','ADMIN_BOOTSTRAP_TOKEN='+bootstrap+'\n');
 execFileSync('npx',['--yes','wrangler@4','d1','execute','giapha-hotran-db','--local','--file=cloudflare/demo-d1.sql'],{stdio:'pipe',timeout:90000,maxBuffer:10000000,env:{...process.env,CI:'true'}});
 server=spawn('npx',['--yes','wrangler@4','dev','--local','--ip','127.0.0.1','--port','8799'],{detached:true,env:{...process.env,CI:'true'},stdio:['ignore','pipe','pipe']});
 log=createWriteStream('contact-artifacts/worker.log');server.stdout.pipe(log);server.stderr.pipe(log);
 let ready=false;for(let i=0;i<200;i++){try{if((await fetch(origin+'/api/health',{signal:AbortSignal.timeout(2000)})).status===200){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,300));}
 assert.ok(ready,'Wrangler runtime did not become ready');
 const r=await fetch(origin+'/api/auth/bootstrap',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({name:'CI Admin',email:'ci-admin@example.org',password,bootstrapToken:bootstrap})});assert.equal(r.status,200,await r.clone().text());
 const value=/family_session=([^;]+)/.exec(r.headers.get('set-cookie'))[1];assert.match(r.headers.get('set-cookie'),/Secure/);
 browser=await chromium.launch();const ctx=await browser.newContext({viewport:{width:1440,height:1000}});await ctx.addCookies([{name:'family_session',value,domain:'127.0.0.1',path:'/',httpOnly:true,secure:false,sameSite:'Strict'}]);
 page=await ctx.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));
 const publicCtx=await browser.newContext({viewport:{width:390,height:844}});publicPage=await publicCtx.newPage();publicPage.setDefaultTimeout(12000);publicPage.on('pageerror',e=>errors.push(e.message));
 stage('public contact submission');
 await publicPage.goto(origin);await publicPage.locator('.public-nav nav').waitFor();
 const more=publicPage.locator('.hm-more');if(await more.isVisible())await more.click();
 await publicPage.locator('.public-nav nav button').filter({hasText:/^Liên hệ$/}).click();
 await publicPage.getByLabel('Họ và tên *',{exact:true}).fill('CI Guest');await publicPage.getByLabel('Email *',{exact:true}).fill('ci-guest@example.org');await publicPage.getByLabel('Tiêu đề *',{exact:true}).fill('CI browser message');await publicPage.getByLabel('Lời nhắn *',{exact:true}).fill('Contact form browser integration check.');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jhwsAAAAASUVORK5CYII=','base64');
 await publicPage.locator('input[name=files]').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:png});
 await publicPage.getByRole('button',{name:'Gửi lời nhắn',exact:true}).click();await publicPage.locator('.cc-success').waitFor();
 assert.match(await publicPage.locator('.cc-success').innerText(),/Đã gửi/);results.push('public form and attachment submitted through workerd');await shot(publicPage,'public-mobile');
 stage('opening admin inbox');
 await page.goto(origin);await page.locator('.notification-button[title="Hòm thư"]').click();await page.locator('.cc-open').filter({hasText:'CI browser message'}).waitFor();await shot(page,'inbox-desktop');
 stage('processing status and note');
 await page.locator('.cc-open').filter({hasText:'CI browser message'}).click();await page.locator('.cc-dialog textarea').first().waitFor();
 writeFileSync('contact-artifacts/dialog-accessibility.txt',await page.locator('.cc-dialog').ariaSnapshot());await shot(page,'dialog-before-edit');
 await page.getByRole('combobox',{name:/^Trạng thái xử lý/}).selectOption('processing');await page.getByLabel('Ghi chú nội bộ (chỉ quản trị viên)',{exact:true}).fill('Private browser note');await page.getByRole('button',{name:'Lưu xử lý',exact:true}).click();await page.locator('.cc-dialog .cc-success').waitFor();results.push('status and internal note saved through UI');
 await page.setViewportSize({width:390,height:844});await shot(page,'message-mobile');assert.ok(await page.locator('.cc-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+2),'Dialog horizontal overflow');await page.getByRole('button',{name:'Đóng cửa sổ',exact:true}).click();
 stage('contact directory');
 await page.locator('.cc-heading').getByRole('button',{name:'Thông tin & sao lưu',exact:true}).click();await page.getByLabel('Tên Ban liên lạc',{exact:true}).fill('CI Contact Board');await page.getByLabel('Email công khai',{exact:true}).fill('board@example.org');await page.getByRole('button',{name:'Lưu thông tin',exact:true}).click();await page.locator('.cc-settings .cc-success').waitFor();results.push('contact directory edited');
 stage('backup and restore');
 const pendingDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Tải bản sao lưu hòm thư',exact:true}).click();const downloaded=await pendingDownload;const filePath=await downloaded.path();const backup=JSON.parse(readFileSync(filePath,'utf8'));assert.equal(backup.format,'giapha-contacts-v1');assert.ok(backup.data.public_messages.some(m=>m.subject==='CI browser message'));
 await page.locator('.cc-settings input[type=file]').setInputFiles(filePath);await page.locator('.cc-restore').waitFor();await page.getByLabel('Mật khẩu quản trị để xác nhận',{exact:true}).fill(password);await page.getByLabel('Tôi hiểu hòm thư hiện tại sẽ bị thay thế.',{exact:true}).check();await page.getByRole('button',{name:'Khôi phục hòm thư',exact:true}).click();await page.getByText('Đã khôi phục hòm thư. Tài khoản và gia phả giữ nguyên.',{exact:true}).waitFor();results.push('browser backup and restore with auto checkpoint');
 await page.locator('.cc-heading').getByRole('button',{name:'Quay lại hòm thư',exact:true}).click();stage('large-text mobile layouts');
 for(const width of [360,390,768]){await page.setViewportSize({width,height:900});await page.evaluate(()=>document.documentElement.style.setProperty('--reading-size','28px'));await shot(page,'inbox-'+width+'-large-text');assert.ok(await page.locator('.cc-inbox').evaluate(el=>el.scrollWidth<=el.clientWidth+2),'Inbox overflow at '+width);}
 results.push('contact layouts at 360/390/768 pixels and 28px reading preference');assert.deepEqual(errors,[]);results.push('no browser runtime errors');stage('passed');writeFileSync('contact-artifacts/results.json',JSON.stringify({passed:true,results},null,2));console.log(JSON.stringify(results,null,2));
} catch(e){
 if(page){await shot(page,'failure').catch(()=>{});writeFileSync('contact-artifacts/failure-dom.html',await page.content().catch(()=>''));}
 writeFileSync('contact-artifacts/results.json',JSON.stringify({passed:false,results,errors,error:String(e.stack)},null,2));throw e;
} finally{clearTimeout(hardTimeout);await browser?.close();stopServer();log?.end();}
