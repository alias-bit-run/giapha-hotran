import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
const people=['Trần Thanh Nam','Đỗ Kim Linh','Trần Văn Minh','Trần Thu Hà','Trần Văn An','Trần Thị Mai','Trần Anh Tuấn','Trần Ngọc Bích'].map((name,i)=>({
 id:String(i),name,gender:i%2?'female':'male',generation:1+Math.floor(i/2),spouseId:i<2?String(1-i):null,
 parentIds:i<2?[]:[String(i-i%2-2)],birth:String(1738+i*15),death:String(1801+i*15),relation:i===0?'Thủy tổ':i===1?'Phối ngẫu':'Con'}));
for(let n=8;n<200;n++)people.push({id:String(n),name:'Thành viên '+n,generation:n%10+1,parentIds:[]});
const events=['Họp mặt đại gia đình','Họp ban liên lạc','Lễ giỗ tổ'].map((title,i)=>({id:'e'+i,title,date:['31/12/2026','15/01/2027','01/01/2024'][i],location:'Nhà văn hóa',description:'Tổng kết hoạt động và gặp mặt cuối năm.'}));
const posts=['Lời nhắn cho thế hệ sau','Hành trình về quê','Chuyện nhà mình'].map((title,i)=>({id:'p'+i,title,date:'10/12/2026',category:'Phả ký',status:i===2?'Bản nháp':'Đã đăng',excerpt:'Một thế hệ gìn giữ ký ức, một thế hệ tiếp nối câu chuyện của gia đình.'}));
try{
 for(const [width,height,top,left,bottom] of [[1440,900,0,0,0],[1024,768,0,0,0],[414,896,44,0,34],[320,640,0,0,0],[896,414,0,44,21]]){
 const page=await browser.newPage({viewport:{width,height},isMobile:width<1000,hasTouch:width<1000});
 page.setDefaultTimeout(8000);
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
  const json=p==="/api/family/relationships"?{available:true,partnerships:[],parentSets:[]}:p==="/api/branch-editor/access"?{branches:[]}:p==='/api/admin/contact-messages'?{items:[],summary:{unread:4}}:p==='/api/auth/status'?{user:guest?null:{id:'test',name:'Trần An',email:'test@example.org',role}}:
   p==='/api/public'?{siteName:'Gia phả họ Trần'}:p==='/api/family'?{name:'Họ Trần',people,events,relationships:[],settings:{}}:p==="/api/posts"?posts.filter(x=>role==="admin"||x.status==="Đã đăng"):[];
  return route.fulfill({json});
 });
 await page.goto('https://test.invalid/');
 await page.locator(".toolbar-avatar").waitFor();
 await page.locator('.sidebar button:visible').filter({hasText:/^Phả đồ$/}).first().click();
 await page.locator(".tree-node").first().waitFor();await page.evaluate(()=>document.fonts.ready);
 const mode=async v=>width<=896?page.locator('.tm-bar select').selectOption(v):page.locator('.tree-view-switch button').nth(['network','focus','lineage','generation','list'].indexOf(v)).click();
 await mode('network');
 const area=page.locator('.fnet-scroll');
 await area.scrollIntoViewIfNeeded();
 assert.equal(await page.locator('.fnet-node').count(),200);
 await page.getByText('Vừa màn hình',{exact:true}).click();
 assert(await area.evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1));
 await page.getByText('Về 100%',{exact:true}).click();
 await area.scrollIntoViewIfNeeded();
 await page.waitForTimeout(150);
 const r=await area.boundingBox();
 if(width===414){
  const pts=n=>[{x:180-n,y:r.y+100,id:1},{x:180+n,y:r.y+100,id:2}];
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pts(35)});
  for(let n=40;n<=62;n+=5)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pts(n)});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  console.log('pinch',await page.locator('.fnet-zoom output').innerText());
  assert(Number(await page.locator('.fnet-zoom input').inputValue())>100);
 }
 if(width===1440){
  await area.evaluate(e=>e.scrollTo(200,0));
  await page.mouse.move(r.x+210,r.y+32);await page.mouse.down();await page.mouse.move(r.x+110,r.y+32,{steps:5});await page.mouse.up();
  assert(await area.evaluate(e=>e.scrollLeft>260));
 }
 await page.locator('#fnet-search').fill('thanh vien 199');
 await page.locator('.fnet-suggestions button').click();
 assert.equal(await page.locator('.fnet-selected').getAttribute('data-person-id'),'199');
 assert.deepEqual(errors,[]);console.log(width,'200 OK');await page.close();
 }
}finally{await browser.close()}
