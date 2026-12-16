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
 for(const [width,height,top,left,bottom] of [[1440,900,0,0,0],[1024,768,0,0,0],[414,896,44,0,34],[320,640,0,0,0],[896,414,0,44,21]]){
 const page=await browser.newPage({viewport:{width,height},isMobile:width<1000,hasTouch:width<1000});
 page.setDefaultTimeout(8000);
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,left,right:left,bottom}});
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 let guest=false,role=width===414?'member':'admin';
 await page.route('**/*',route=>{
  const url=new URL(route.request().url()),p=url.pathname;
  if(url.origin!=='https://test.invalid')return route.abort();
  if(route.request().method()!=='GET')errors.push('Unexpected write: '+p);
  if(!p.startsWith('/api/')){
   const path='apps/web/dist'+(p==='/'?'/index.html':p);
   return existsSync(path)?route.fulfill({path}):route.fulfill({status:404});
  }
  const json=p==="/api/family/relationships"?{available:true,partnerships:role==="admin"?[{personA:"0",personB:"1",verification:"proposed"}]:[],parentSets:[]}:p==="/api/branch-editor/access"?{branches:[]}:p==='/api/admin/contact-messages'?{items:[],summary:{unread:4}}:p==='/api/auth/status'?{user:guest?null:{id:'test',name:'Trần An',email:'test@example.org',role}}:
   p==='/api/public'?{siteName:'Gia phả họ Trần'}:p==='/api/family'?{name:'Họ Trần',people,events,relationships:[],settings:{}}:p==="/api/posts"?posts.filter(x=>role==="admin"||x.status==="Đã đăng"):[];
  return route.fulfill({json});
 });
 await page.goto('https://test.invalid/');
 await page.locator(".toolbar-avatar").waitFor();
 const check=async label=>{
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   assert(overflow<=1,label+" overflow "+overflow+" at "+width);
 };
 await check("Overview");
 assert.equal(await page.locator('.lookup-shortcuts small').count(),role==='admin'?1:0);
 await page.locator('.lookup-shortcuts button').nth(1).click();
 const inputs=page.locator('.relative-pick input'),selects=page.locator('.relative-pick select');
 await inputs.first().fill('thanh nam');
 await selects.first().selectOption('0');
 await inputs.last().fill('do kim linh');
 await selects.last().selectOption('1');
 assert.equal(await page.locator('.kinship-result h2').innerText(),'Vợ');
 await page.getByRole('button',{name:'Đảo chiều tra cứu'}).click();
 assert.equal(await page.locator('.kinship-result h2').innerText(),'Chồng');
 await check("Kinship");
 await page.locator('.sidebar button:visible').filter({hasText:/^Phả đồ$/}).first().click();
 await page.locator(".tree-node").first().waitFor();await page.evaluate(()=>document.fonts.ready);
 const mode=async v=>width<=896?page.locator('.tm-bar select').selectOption(v):page.locator('.tree-view-switch button').nth(['network','focus','lineage','generation','list'].indexOf(v)).click();
 await mode('network');
 await page.locator('.fnet-node').first().waitFor();
 if(role==='admin'){
  await page.getByText(/1 quan hệ chờ xác minh/).waitFor();
  await page.locator('.fnet-options input').check();
  await page.locator('.fnet-edge-proposed').first().waitFor({state:'attached'});
 }else assert.equal(await page.locator('.network-review').count(),0);
 await page.getByText('Vừa màn hình',{exact:true}).click();
 assert(await page.locator('.fnet-scroll').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1));
 await page.getByText('Về 100%',{exact:true}).click();
 await check('Network');
 await page.locator('#fnet-search').fill('do kim linh');
 await page.locator('.fnet-suggestions button').first().click();
 await page.getByLabel('Xem hồ sơ Đỗ Kim Linh',{exact:true}).click();
 await page.getByText('Đặt làm vị trí của tôi').click();
 assert.equal(await page.getByText('Lịch sử hồ sơ',{exact:true}).count(),role==='admin'?1:0);
 await check('Profile');
 await page.locator('.sidebar button:visible').filter({hasText:/^Tổng quan$/}).first().click();
 await page.locator('.lookup-shortcuts').getByText(/Vị trí của tôi/).click();
 await page.locator('.fnet-selected[data-person-id="1"]').waitFor();
 await page.getByText('Vị trí của tôi',{exact:true}).click();
 const settings=page.locator('.display-options summary:visible').first();
 await settings.click();
 const reading=page.getByLabel('Giao diện dễ đọc',{exact:true}).first();
 await reading.check();
 assert.equal(await page.locator('html').getAttribute('data-senior'),'true');
 await check('Larger text');
 await reading.uncheck();
 assert.equal(await page.locator('html').evaluate(e=>e.style.getPropertyValue('--reading-size')),'18px');
 await page.keyboard.press('Escape');
 assert.deepEqual(errors,[]);
 console.log(width,role,'OK');
 await page.close();
 }
}finally{await browser.close()}
