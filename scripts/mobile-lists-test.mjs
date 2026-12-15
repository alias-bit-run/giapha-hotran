import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
const people=['Trần Thanh Nam','Đỗ Kim Linh','Trần Văn Minh','Trần Thu Hà','Trần Văn An','Trần Thị Mai','Trần Anh Tuấn','Trần Ngọc Bích'].map((name,i)=>({
 id:String(i),name,gender:i%2?'female':'male',generation:1+Math.floor(i/2),spouseId:i<2?String(1-i):null,
 parentIds:i<2?[]:[String(i-i%2-2)],birth:String(1738+i*15),death:String(1801+i*15),relation:i===0?'Thủy tổ':i===1?'Phối ngẫu':'Con'}));
const events=['Họp mặt đại gia đình','Họp ban liên lạc','Lễ giỗ tổ'].map((title,i)=>({id:'e'+i,title,date:['31/12/2026','15/01/2027','01/01/2024'][i],location:'Nhà văn hóa',description:'Tổng kết hoạt động và gặp mặt cuối năm.'}));
const posts=['Lời nhắn cho thế hệ sau','Hành trình về quê','Chuyện nhà mình'].map((title,i)=>({id:'p'+i,title,date:'10/12/2026',category:'Phả ký',status:i===2?'Bản nháp':'Đã đăng',excerpt:'Một thế hệ gìn giữ ký ức, một thế hệ tiếp nối câu chuyện của gia đình.'}));
try{
 for(const [width,height,top,left,bottom] of [[414,896,44,0,34],[390,844,59,0,34],[320,640,0,0,0],[768,390,0,44,21],[896,414,0,44,21],[1366,900,0,0,0]]){
 const page=await browser.newPage({viewport:{width,height},isMobile:width<1000,hasTouch:width<1000});
 page.setDefaultTimeout(3000);
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,left,right:left,bottom}});
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 let guest=false,role="admin";
 await page.route('**/*',route=>{
  const url=new URL(route.request().url()),p=url.pathname;
  if(url.origin!=='https://test.invalid')return route.abort();
  if(!p.startsWith('/api/')){
   const path='apps/web/dist'+(p==='/'?'/index.html':p);
   return existsSync(path)?route.fulfill({path}):route.fulfill({status:404});
  }
  const json=p==="/api/branch-editor/access"?{branches:[]}:p==='/api/admin/contact-messages'?{items:[],summary:{unread:4}}:p==='/api/auth/status'?{user:guest?null:{id:'test',name:'Trần An',email:'test@example.org',role}}:
   p==='/api/public'?{siteName:'Gia phả họ Trần'}:p==='/api/family'?{name:'Họ Trần',people,events,relationships:[],settings:{}}:p==="/api/posts"?posts.filter(x=>role==="admin"||x.status==="Đã đăng"):[];
  return route.fulfill({json});
 });
 await page.goto('https://test.invalid/');
 const check=async selector=>{
  const b=await page.locator(selector).first().boundingBox();
  assert.ok(b&&b.y>=top-1&&b.x>=left-1&&b.x+b.width<=width-left+1&&b.y+b.height<=height-bottom+1,selector+' '+JSON.stringify(b));
 };
 await page.locator('.toolbar-avatar').waitFor();
 await check('.toolbar-avatar');await check('.roster-search input');
 const mobile=width<=1024;
 const go=async name=>{
  if(width<=800&&name==='Bài viết')await page.locator('.hm-member-quick .hm-more').click();
  await page.locator('.sidebar button:visible').filter({hasText:new RegExp('^'+name+'$')}).first().click();
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForTimeout(150);
  if(mobile){
   await check('.list-search input');await check('.toolbar-avatar');
   assert.equal(await page.locator('.roster-search:visible').count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  }
  if(process.env.PREVIEW&&role==="admin")await page.screenshot({path:name+width+'.png'});
 };
 await go('Thành viên');
 if(mobile){
  await page.locator('.directory-tools button').first().click();
  await page.locator('.directory-sheet select').first().selectOption('female');
  await page.locator('.directory-sheet footer button').last().click();
  assert.equal(await page.locator('.roster-cards>button').count(),4);
  await page.locator('.directory-tools button').last().click();
  await page.locator('.directory-files button').first().waitFor();
  await page.locator('.directory-sheet header button').click();
 }
 await go('Sự kiện');
 await page.locator('.event-filters button').last().click();
 if(mobile)await page.locator('.list-search input').fill('giỗ');
 await page.locator('.event-card').first().waitFor();
 await go('Bài viết');
 const body=await page.locator('.post-body').first().boundingBox();
 const actions=await page.locator('.post-actions').first().boundingBox();
 if(mobile)assert.ok(body.width>actions.width*.67&&actions.y>=body.y+body.height-1,JSON.stringify({body,actions}));
 await page.locator('.posts-tabs button').last().click();
 assert.equal(await page.locator('.post-row').count(),1);
 if(mobile){
  role="member";await page.reload();await page.locator('.toolbar-avatar').waitFor();
  for(const section of ['Thành viên','Sự kiện','Bài viết']){
   await go(section);
   assert.equal(await page.locator('.list-search button:visible,.post-actions button:visible').count(),0);
   if(section==='Thành viên'){
    await page.locator('.directory-tools button').last().click();
    assert.equal(await page.locator('.directory-files button').count(),1);
    await page.locator('.directory-sheet header button').click();
   }
  }
 }
 assert.deepEqual(errors,[]);
 console.log('PASS',width,height);
 await page.close();
 }
}finally{await browser.close()}
