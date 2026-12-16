import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync,createWriteStream} from 'node:fs';
import {spawn,execFileSync} from 'node:child_process';
import {chromium,webkit} from '@playwright/test';

const origin='http://127.0.0.1:8808';
const password='ci-focused-tree-admin-12345',bootstrap='ci-focused-tree-token-12345678901234';
const evidence='focused-tree-artifacts';
mkdirSync(evidence,{recursive:true});
const report=[],errors=[];let server,log;
const cleanup=()=>{if(!server)return;try{process.kill(-server.pid,'SIGTERM');}catch{server.kill('SIGTERM');}server.stdout?.destroy();server.stderr?.destroy();};
const timeout=setTimeout(()=>{cleanup();process.exit(1);},240000);
try{
 writeFileSync('.dev.vars','ADMIN_BOOTSTRAP_TOKEN='+bootstrap+'\n');
 execFileSync('npx',['--yes','wrangler@4','d1','execute','giapha-hotran-db','--local','--file=cloudflare/demo-d1.sql'],{stdio:'pipe',timeout:90000,maxBuffer:10000000,env:{...process.env,CI:'true'}});
 const duplicateFixture=`INSERT INTO people(id,name,generation,parent_ids) VALUES
  ('ci-keep','Trần CI Recovery',1,'[]'),('ci-source','Trần CI Recovery',1,'[]'),
  ('ci-child','Trần CI Child',2,'["ci-source"]')`;
 execFileSync('npx',['--yes','wrangler@4','d1','execute','giapha-hotran-db','--local','--command',duplicateFixture],{stdio:'pipe',timeout:30000,env:{...process.env,CI:'true'}});
 server=spawn('npx',['--yes','wrangler@4','dev','--local','--ip','127.0.0.1','--port','8808'],{detached:true,env:{...process.env,CI:'true'},stdio:['ignore','pipe','pipe']});
 log=createWriteStream(evidence+'/worker.log');server.stdout.pipe(log);server.stderr.pipe(log);
 let ready=false;
 for(let i=0;i<160;i++){
  try{if((await fetch(origin+'/api/health',{signal:AbortSignal.timeout(2000)})).ok){ready=true;break;}}catch{}
  await new Promise(resolve=>setTimeout(resolve,300));
 }
 assert.ok(ready,'local genealogy worker did not start');
 const bootstrapResponse=await fetch(origin+'/api/auth/bootstrap',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
  body:JSON.stringify({name:'CI Family Admin',email:'ci-family@example.org',password,bootstrapToken:bootstrap})});
 assert.equal(bootstrapResponse.status,200,await bootstrapResponse.clone().text());
 const session=/family_session=([^;]+)/.exec(bootstrapResponse.headers.get('set-cookie'))?.[1];
 assert.ok(session,'session cookie missing');
 // GEDCOM import uses the existing safety revision guard; initialize its
 // additive triggers before browser tests, never mutate production D1.
 let safetyReady=false;
 for(let i=0;i<18;i++){
  const r=await fetch(origin+'/api/admin/safety/init',{method:'POST',headers:{
   Origin:origin,'Content-Type':'application/json',Cookie:'family_session='+session},body:'{}'});
  assert.equal(r.status,200,await r.clone().text());
  if((await r.json()).ready){safetyReady=true;break;}
 }
 assert.ok(safetyReady,'safety revision triggers not initialized');

 for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await engine.launch();
  try{
   for(const width of [1440,390]){
    const context=await browser.newContext({viewport:{width,height:900}});
    await context.addCookies([{name:'family_session',value:session,domain:'127.0.0.1',path:'/',httpOnly:true,secure:false,sameSite:'Strict'}]);
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin);await page.locator('.sidebar').waitFor();
    const sidebar=page.locator('#family-navigation');
    await page.getByRole('searchbox',{name:'Tìm nhanh thành viên'}).fill('tran ci recovery');
    await page.locator('.roster-search button').first().waitFor();
    await page.keyboard.press('Escape');
    if(width<800){
      await page.locator('.hm-member-quick').getByRole('button',{name:'Thành viên'}).click();
      await page.locator('.roster-cards button').first().waitFor();
      assert.ok(!await page.locator('.members-responsive-table').isVisible());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }else{
      await page.getByRole('button',{name:'Thu gọn menu',exact:true}).click();
      await page.getByRole('button',{name:'Mở rộng menu',exact:true}).click();
    }
    await page.getByRole('button',{name:/Thêm thành viên/}).first().click();
    await page.getByRole('searchbox',{name:'Lọc Thân phụ'}).fill('tran ci recovery');
    assert.equal(await page.locator('select[name=fatherId] option').count(),3);
    await page.locator('.person-edit-modal .modal-footer button').first().click();
    report.push({browser:name,width,memberSearch:true,memberForm:true});
    if(width<800){const menu=page.locator('.mobile-menu-toggle');if(await menu.isVisible())await menu.click();}
    await sidebar.getByRole('button',{name:/Phả đồ/}).click();
    await page.getByRole('button',{name:'Toàn màn hình',exact:true}).click();
    await page.locator('.tree-card[data-wide=true]').waitFor();
    await page.getByRole('button',{name:width<800?'Thoát toàn màn hình':'Thoát',exact:true}).click();
    await page.locator('.tree-card[data-wide=false]').waitFor();
    if(width<800)await page.locator('.tm-bar select').selectOption('network');
    else await page.getByRole('button',{name:'Toàn họ',exact:true}).click();
    await page.getByRole('heading',{name:'Liên kết nhiều nhánh gia đình'}).waitFor();
    await page.locator('.fnet-node').first().waitFor();
    const initial=await page.locator('.fnet-board').evaluate(el=>{
      const ids=[...el.querySelectorAll('.fnet-node')].map(node=>node.dataset.personId);
      return {nodes:ids.length,unique:new Set(ids).size,paths:el.querySelectorAll('.fnet-edge').length};
    });
    assert.ok(initial.nodes>=3,'whole-family network lacks nodes');
    assert.equal(initial.nodes,initial.unique,'one card per person despite multiple relationships');
    assert.ok(initial.paths>0,'demo genealogy must contain relationship connectors');
    const networkFamily=await page.evaluate(()=>fetch('/api/family').then(r=>r.json()));
    assert.equal(initial.nodes,networkFamily.people.length,'all demo members should be present');
    const networkTarget=networkFamily.people[1];
    await page.getByRole('searchbox',{name:'Tìm thành viên trong toàn họ'}).fill(networkTarget.name);
    await page.locator('.fnet-suggestions button').filter({hasText:networkTarget.name}).first().click();
    assert.equal(await page.locator('.fnet-selected').getAttribute('data-person-id'),networkTarget.id);
    await page.locator('.fnet-selected').getByRole('button',{name:'Xem hồ sơ '+networkTarget.name}).click();
    await page.getByRole('button',{name:/Quay lại Phả đồ/}).click();
    await page.getByRole('heading',{name:'Liên kết nhiều nhánh gia đình'}).waitFor();
    assert.equal(await page.locator('.fnet-selected').getAttribute('data-person-id'),networkTarget.id,
      'network focus must survive profile navigation');
    const networkOverflow=await page.locator('.fnet-panel').evaluate(el=>({
      scrollWidth:el.scrollWidth,clientWidth:el.clientWidth
    }));
    assert.ok(networkOverflow.scrollWidth<=networkOverflow.clientWidth+3,
      'network mode must not overflow mobile viewport: '+JSON.stringify(networkOverflow));
    await page.screenshot({path:evidence+'/network-'+name+'-'+width+'.png',fullPage:true,animations:'disabled'});
    report.push({browser:name,width,network:initial,networkOverflow,focusRestored:true});
    if(width<800)await page.locator('.tm-bar select').selectOption('focus');
    else await page.getByRole('button',{name:'Quanh một người'}).click();
    await page.getByRole('heading',{name:'Quanh một người'}).waitFor();
    await page.getByText('Cha mẹ và người giám hộ',{exact:true}).waitFor();
    await page.getByText('Con theo từng nhóm cha mẹ',{exact:true}).waitFor();
    const family=await page.evaluate(()=>fetch('/api/family').then(r=>r.json()));
    assert.ok(family.people.length>=3,'fixture should have members');
    if(width===1440&&family.people.some(p=>String(p.death||'').trim())){
      await page.locator('.tree-topline summary').click();
      const incoming=page.waitForEvent('download');
      await page.getByRole('button',{name:/Xuất GEDCOM/}).click();
      const downloaded=await incoming;
      assert.match(downloaded.suggestedFilename(),/gia-pha-.*-rieng-tu\.ged$/);
      const gedcom=readFileSync(await downloaded.path(),'utf8');
      assert.ok(gedcom.includes('0 HEAD\r\n1 SOUR GIAPHA'));
      assert.ok(gedcom.includes('0 TRLR\r\n'));
      for(const person of family.people.filter(p=>!String(p.death||'').trim()))
        assert.ok(!gedcom.includes('1 NAME '+person.name),'living/unknown person leaked into GEDCOM: '+person.id);
      report.push({browser:name,width,gedcom:'deceased-only'});
      const bookDownload=page.waitForEvent('download');
      await page.getByRole('button',{name:/Tải sách gia phả/}).click();
      const bookFile=await bookDownload;
      assert.match(bookFile.suggestedFilename(),/sach-gia-pha-.*-rieng-tu\.html$/);
      const bookHtml=readFileSync(await bookFile.path(),'utf8');
      assert.ok(bookHtml.startsWith('<!doctype html><html lang="vi">'));
      assert.ok(bookHtml.includes('@page{size:A4'));
      assert.ok(bookHtml.includes('Mục lục'));
      assert.equal(bookHtml.includes('<script'),false);
      for(const person of family.people.filter(p=>!String(p.death||'').trim()))
        assert.ok(!bookHtml.includes('<h3>'+person.name+'</h3>'),
          'living/unknown person leaked into printable book: '+person.id);
      report.push({browser:name,width,book:'A4 deceased-only offline HTML'});
    }
    await page.locator('.tree-topline details[open] summary').evaluateAll(nodes=>nodes.forEach(node=>node.click()));
    const target=family.people[1];
    await page.getByRole('combobox',{name:'Thành viên trung tâm'}).selectOption(target.id);
    const label=await page.locator('.fft-center strong').innerText();
    assert.equal(label,target.name);
    await page.locator('.fft-center .fft-node-actions button').first().click();
    await page.getByRole('button',{name:/Quay lại Phả đồ/}).click();
    await page.getByRole('heading',{name:'Quanh một người'}).waitFor();
    assert.equal(await page.locator('.fft-center strong').innerText(),target.name,'focus must survive profile navigation');
    const personToTrace=family.people.find(p=>p.id!==target.id);
    await page.getByRole('combobox',{name:'Tìm người muốn tra cứu'}).selectOption(personToTrace.id);
    await page.getByText('Đường liên hệ giữa hai người').waitFor();
    await page.screenshot({path:evidence+'/'+name+'-'+width+'.png',fullPage:true,animations:'disabled'});
    const overflow=await page.locator('.fft-panel').evaluate(el=>({scrollWidth:el.scrollWidth,clientWidth:el.clientWidth}));
    assert.ok(overflow.scrollWidth<=overflow.clientWidth+3,'focused graph overflow '+width+': '+JSON.stringify(overflow));
    report.push({browser:name,width,focusRestored:true,overflow});
    if(width===1440){
      const adminMenu=page.locator('#family-navigation');
      await adminMenu.getByRole('button',{name:/Nhập \/ xuất dữ liệu/}).click();
      await page.getByRole('heading',{name:'GEDCOM – xem trước, đối chiếu và xác nhận'}).waitFor();
      const uniqueName='CI GEDCOM Browser '+name+' '+width;
      const upload=['0 HEAD','1 SOUR TEST','1 CHAR UTF-8','0 @I1@ INDI',
       '1 NAME '+uniqueName,'1 SEX M','1 BIRT','2 DATE 1980','0 TRLR'].join('\r\n')+'\r\n';
      await page.locator('.gedimport input[type=file]').setInputFiles({
       name:'ci-import.ged',mimeType:'text/plain',buffer:Buffer.from(upload,'utf8')
      });
      await page.locator('.gedimport-preview').waitFor();
      assert.ok((await page.locator('.gedimport-preview').innerText()).includes(uniqueName));
      assert.ok(await page.getByRole('button',{name:/Xác nhận nhập 1 hồ sơ/}).isDisabled());
      await page.locator('.gedimport-confirm input[type=checkbox]').check();
      page.once('dialog',dialog=>dialog.accept());
      await page.getByRole('button',{name:/Xác nhận nhập 1 hồ sơ/}).click();
      await page.locator('.gedimport-success').waitFor();
      const updated=await page.evaluate(()=>fetch('/api/family').then(r=>r.json()));
      assert.equal(updated.people.filter(p=>p.name===uniqueName).length,1,'browser GEDCOM import must be atomic');
      await page.locator('.gedimport input[type=file]').setInputFiles({
       name:'ci-import.ged',mimeType:'text/plain',buffer:Buffer.from(upload,'utf8')
      });
      await page.locator('.gedimport-preview').waitFor();
      assert.ok(await page.getByRole('button',{name:/Xác nhận nhập 1 hồ sơ/}).isDisabled(),
       'duplicate must not be importable');
      await page.screenshot({path:evidence+'/gedcom-'+name+'-'+width+'.png',fullPage:true,animations:'disabled'});
      report.push({browser:name,width,gedcomImport:true,duplicateBlocked:true});
      await adminMenu.getByRole('button',{name:/An toàn dữ liệu/}).click();
      await page.getByRole('button',{name:'Hồ sơ nghi trùng'}).click();
      await page.getByRole('heading',{name:'Đối chiếu hồ sơ nghi trùng'}).waitFor();
      await page.getByText(/người đã kiểm tra/).waitFor();
      const duplicateOverflow=await page.locator('.dupes-panel').evaluate(el=>({
       width:el.clientWidth,scrollWidth:el.scrollWidth
      }));
      assert.ok(duplicateOverflow.scrollWidth<=duplicateOverflow.width+3,
       'duplicate review panel horizontal overflow: '+JSON.stringify(duplicateOverflow));
      await page.screenshot({path:evidence+'/duplicate-review-'+name+'.png',
       fullPage:true,animations:'disabled'});
      report.push({browser:name,duplicateReview:true,duplicateOverflow});
      const pair=page.locator('.dupes-pair').filter({hasText:'Trần CI Recovery'}).first();
      await pair.getByRole('button',{name:'Rà soát cặp hồ sơ'}).click();
      await pair.locator('summary').filter({hasText:'Xem trước ảnh hưởng'}).click();
      await pair.getByLabel('Hồ sơ dự kiến giữ lại').selectOption('ci-keep');
      await pair.getByRole('button',{name:'Kiểm tra tham chiếu trên máy chủ'}).click();
      const panel=pair.locator('section[aria-label="Bản dự phòng trước hợp nhất"]');
      const key='ci-local-recovery-test-only';
      await panel.getByLabel('Mật khẩu quản trị').fill(password);
      await panel.getByLabel('Mật khẩu mã hóa bản sao').fill(key);
      await panel.getByLabel('Nhập lại mật khẩu mã hóa').fill(key);
      const incomingBackup=page.waitForEvent('download');
      await panel.getByRole('button',{name:'Tải bản dự phòng mã hóa'}).click();
      const downloadedBackup=await incomingBackup;
      assert.match(downloadedBackup.suggestedFilename(),/\.gpbackup$/);
      const verify=panel.locator('section[aria-label="Kiểm tra bản sao đã lưu"]');
      await verify.locator('input[type=file]').setInputFiles({
       name:downloadedBackup.suggestedFilename(),mimeType:'application/octet-stream',
       buffer:readFileSync(await downloadedBackup.path())
      });
      await verify.locator('input[type=password]').fill(key);
      await verify.getByRole('button',{name:'Kiểm tra tệp và thử hoàn tác',exact:true}).click();
      await verify.getByText(/Tệp khớp với bản đã tải/).waitFor();
      await verify.getByText(/Đã thử chuyển và hoàn tác 1 dòng/).waitFor();
      assert.deepEqual((await page.evaluate(()=>fetch('/api/family').then(r=>r.json()))).people,updated.people);
      report.push({browser:name,encryptedBackupReadback:true,referenceUndo:true});
      const submit=panel.getByRole('button',{name:'Hợp nhất hai hồ sơ'});
      await panel.getByRole('checkbox').check();
      await panel.getByLabel('Nhập lại mật khẩu quản trị để gộp').fill(password);
      const dialogs=dialog=>dialog.accept();
      page.on('dialog',dialogs);
      const mergeResponse=page.waitForResponse(r=>r.url().endsWith('/duplicates/merge'));
      await submit.click();
      const merged=await mergeResponse;
      assert.equal(merged.status(),200,await merged.text());
      const afterMerge=await page.evaluate(()=>fetch('/api/family').then(r=>r.json()));
      assert.ok(!afterMerge.people.some(p=>p.id==='ci-source'));
      assert.deepEqual(afterMerge.people.find(p=>p.id==='ci-child').parentIds,['ci-keep']);
      await page.getByRole('button',{name:'Thùng rác',exact:true}).click();
      const undo=page.locator('details').filter({hasText:'Hoàn tác hợp nhất'}).first();
      await undo.locator('summary').click();
      await undo.getByLabel('Mật khẩu quản trị').fill(password);
      const undoResponse=page.waitForResponse(r=>r.url().endsWith('/duplicates/unmerge'));
      await undo.getByRole('button',{name:'Khôi phục hồ sơ và liên kết'}).click();
      const undone=await undoResponse;
      assert.equal(undone.status(),200,await undone.text());
      await page.getByText('Đã hoàn tác hợp nhất và khôi phục liên kết.').waitFor();
      page.off('dialog',dialogs);
      const restored=await page.evaluate(()=>fetch('/api/family').then(r=>r.json()));
      const facts=people=>people.map(({recordVersion,...rest})=>rest);
      assert.deepEqual(facts(restored.people),facts(updated.people));
      report.push({browser:name,localMergeAndUndo:true});


      await page.getByRole('button',{name:'Phân quyền chi họ'}).click();
      await page.getByRole('heading',{name:'Ủy quyền cập nhật theo chi họ'}).waitFor();
      await page.getByText(/chưa phải phân quyền bảo mật xem dữ liệu/).waitFor();
      const branchWidth=await page.locator('.branch-admin').evaluate(el=>({inner:el.clientWidth,scroll:el.scrollWidth}));
      assert.ok(branchWidth.scroll<=branchWidth.inner+3,'branch grant center overflows: '+JSON.stringify(branchWidth));
      report.push({browser:name,branchGrants:true,branchWidth});
    }
    await context.close();
   }
  }finally{await browser.close();}
 }
 assert.deepEqual(errors,[]);
 writeFileSync(evidence+'/result.json',JSON.stringify({passed:true,report},null,2));
 console.log(JSON.stringify(report));
}catch(error){
 writeFileSync(evidence+'/result.json',JSON.stringify({passed:false,error:String(error.stack),report,errors},null,2));
 throw error;
}finally{clearTimeout(timeout);cleanup();log?.end();}
