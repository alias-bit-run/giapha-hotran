import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,mkdirSync,createWriteStream,rmSync} from 'node:fs';
import {spawn,execFileSync} from 'node:child_process';
import {chromium} from '@playwright/test';
import {decryptArchive} from '../apps/web/src/backup-crypto.mjs';
const artifacts='safety-artifacts',persist='.wrangler/safety-browser',origin='http://127.0.0.1:8805';
const password='ci-safety-browser-admin-12345',passphrase='ci-safety-browser-archive-12345',bootstrap='ci-safety-browser-bootstrap-123456789012345';
mkdirSync(artifacts,{recursive:true});rmSync(persist,{recursive:true,force:true});
const results=[],errors=[];let browser,server,log,page;
const stage=value=>{writeFileSync(artifacts+'/stage.txt',value);console.log('SAFETY BROWSER:',value);};
const screenshot=async name=>page.screenshot({path:artifacts+'/'+name+'.png',fullPage:true,timeout:10000,animations:'disabled'});
function stop(){if(!server)return;try{process.kill(-server.pid,'SIGTERM');}catch{server.kill('SIGTERM');}server.stdout?.destroy();server.stderr?.destroy();}
const timeout=setTimeout(()=>{stop();process.exit(1);},300000);
try{
 stage('isolated D1 and workerd');writeFileSync('.dev.vars','ADMIN_BOOTSTRAP_TOKEN='+bootstrap+'\n');
 execFileSync('npx',['--yes','wrangler@4','d1','execute','giapha-hotran-db','--local','--persist-to',persist,'--file=cloudflare/demo-d1.sql'],{stdio:'pipe',timeout:90000,maxBuffer:10000000,env:{...process.env,CI:'true'}});
 server=spawn('npx',['--yes','wrangler@4','dev','--local','--persist-to',persist,'--ip','127.0.0.1','--port','8805'],{detached:true,env:{...process.env,CI:'true'},stdio:['ignore','pipe','pipe']});log=createWriteStream(artifacts+'/worker.log');server.stdout.pipe(log);server.stderr.pipe(log);
 let ready=false;for(let i=0;i<200;i++){try{if((await fetch(origin+'/api/health',{signal:AbortSignal.timeout(2000)})).status===200){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,300));}assert.ok(ready);
 const auth=await fetch(origin+'/api/auth/bootstrap',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({name:'Safety Browser Admin',email:'safety-browser@example.org',password,bootstrapToken:bootstrap})});assert.equal(auth.status,200,await auth.clone().text());
 const value=/family_session=([^;]+)/.exec(auth.headers.get('set-cookie'))[1];
 browser=await chromium.launch();const context=await browser.newContext({viewport:{width:1440,height:1050}});await context.addCookies([{name:'family_session',value,domain:'127.0.0.1',path:'/',httpOnly:true,secure:false,sameSite:'Strict'}]);
 page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
 let adminSeen=false,keyLeaked=false;page.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/api/admin/safety/export')){const b=r.postData()||'';adminSeen=b.includes(password);keyLeaked=b.includes(passphrase);}});
 await page.goto(origin);await page.locator('.nav-item').filter({hasText:'An toàn dữ liệu'}).click();await page.locator('.sc-summary').waitFor();await page.getByRole('button',{name:'Tải bản sao mã hóa',exact:true}).waitFor();
 const exportForm=page.locator('.sc-columns>section').first();stage('encrypted archive UI');
 await exportForm.getByLabel('Mật khẩu quản trị hiện tại',{exact:true}).fill(password);
 await exportForm.getByLabel('Mật khẩu bảo vệ bản sao',{exact:true}).fill(passphrase);
 await exportForm.getByLabel('Nhập lại mật khẩu bảo vệ',{exact:true}).fill(passphrase);
 const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Tải bản sao mã hóa',exact:true}).click();const downloaded=await pending,downloadPath=await downloaded.path();const envelope=JSON.parse(readFileSync(downloadPath,'utf8'));assert.equal(envelope.format,'giapha-encrypted-v1');const archive=await decryptArchive(envelope,passphrase);assert.ok(archive.data.people.length);assert.ok(archive.data.users.some(u=>u.email==='safety-browser@example.org'));assert.equal(adminSeen,true);assert.equal(keyLeaked,false);results.push('archive download is encrypted; protection passphrase never sent to server');
 stage('preview and safe recovery');const restorePanel=page.locator('.sc-columns>section').nth(1);
 await restorePanel.locator('input[type=file]').setInputFiles(downloadPath);await restorePanel.getByLabel('Mật khẩu mở bản sao',{exact:true}).fill(passphrase);await page.getByRole('button',{name:'Kiểm tra bản sao',exact:true}).click();await page.locator('.sc-restore').waitFor();
 assert.equal(await page.getByRole('button',{name:'Khôi phục nội dung đã kiểm tra',exact:true}).isDisabled(),true);
 await page.getByLabel('Mật khẩu quản trị để khôi phục',{exact:true}).fill(password);await page.getByLabel('Nhập KHOI PHUC để xác nhận',{exact:true}).fill('KHOI PHUC');await page.locator('.sc-check input').check();
 await page.getByRole('button',{name:'Khôi phục nội dung đã kiểm tra',exact:true}).click();await page.getByRole('button',{name:'Tải lại dữ liệu sau khôi phục',exact:true}).waitFor();results.push('browser restore succeeded with checkpoint and preserved authenticated account');
 stage('review queue');await page.getByRole('button',{name:'Cần rà soát',exact:true}).click();await page.getByRole('button',{name:'Rà soát lại',exact:true}).waitFor();await page.locator('.sc-filters').waitFor();await screenshot('quality-desktop');results.push('quality report works without automatic data edits');
 stage('profile edits, undo and recycle bin');await page.goto(origin+'/?member=d41-001');await page.getByRole('button',{name:'Chỉnh sửa hồ sơ',exact:true}).click();await page.locator('.archive-form-modal').waitFor();
 const form=page.locator('.archive-form-modal');const biography=form.locator('textarea[name=bio]');const prior=await biography.inputValue();await biography.fill('Safety browser reversible biography');await form.locator('button[type=submit]').click();await page.locator('.archive-form-modal').waitFor({state:'hidden'});
 await page.locator('.nav-item').filter({hasText:'An toàn dữ liệu'}).click();await page.locator('.sc-summary').waitFor();await page.getByRole('button',{name:'Lịch sử hồ sơ',exact:true}).click();await page.getByLabel('Chọn hồ sơ',{exact:true}).selectOption('d41-001');await page.getByRole('button',{name:'Hoàn tác lần sửa',exact:true}).first().waitFor();
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Hoàn tác lần sửa',exact:true}).first().click();await page.locator('.sc-success').waitFor();
 await page.goto(origin+'/?member=d41-001');await page.getByRole('button',{name:'Chỉnh sửa hồ sơ',exact:true}).click();assert.equal(await page.locator('textarea[name=bio]').inputValue(),prior);await page.locator('.archive-form-modal').getByRole('button',{name:'Hủy',exact:true}).click();
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Đưa vào thùng rác',exact:true}).click();await page.getByRole('heading',{name:'Phả đồ dòng họ',exact:true}).waitFor();await page.locator('.nav-item').filter({hasText:'An toàn dữ liệu'}).click();await page.locator('.sc-summary').waitFor();await page.getByRole('button',{name:'Thùng rác',exact:true}).click();await page.getByRole('button',{name:'Khôi phục hồ sơ',exact:true}).waitFor();page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Khôi phục hồ sơ',exact:true}).click();await page.locator('.sc-success').waitFor();results.push('linked ancestor can be archived/restored; biography undo preserves previous value');
 stage('layout coverage');await page.getByRole('button',{name:'Sao lưu & phục hồi',exact:true}).click();
 for(const size of [18,32])for(const width of [360,390,768,1440]){
  await page.setViewportSize({width,height:1000});await page.evaluate(n=>document.documentElement.style.setProperty('--reading-size',n+'px'),size);
  for(const tab of ['Sao lưu & phục hồi','Cần rà soát','Thùng rác','Lịch sử hồ sơ']){await page.locator('.sc-tabs').getByRole('button',{name:tab,exact:true}).click();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.ok(await page.locator('.safety-center').evaluate(el=>el.scrollWidth<=el.clientWidth+2),'Safety overflow '+width+'/'+size+'/'+tab);}
  if((width===390&&size===32)||(width===1440&&size===18)){await page.locator('.sc-tabs').getByRole('button',{name:'Sao lưu & phục hồi',exact:true}).click();await screenshot('safety-'+width+'-'+size);}
 }
 results.push('32 desktop/mobile layout cases at 18px and 32px');assert.deepEqual(errors,[]);results.push('no browser JavaScript errors');writeFileSync(artifacts+'/results.json',JSON.stringify({passed:true,results,productionWrites:false},null,2));
}catch(e){if(page){await screenshot('failure').catch(()=>{});writeFileSync(artifacts+'/failure-dom.html',await page.content().catch(()=>''));}writeFileSync(artifacts+'/results.json',JSON.stringify({passed:false,results,errors,error:String(e.stack),productionWrites:false},null,2));throw e;}
finally{clearTimeout(timeout);await browser?.close();stop();log?.end();}
