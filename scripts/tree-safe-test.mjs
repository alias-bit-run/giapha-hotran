import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
const people=['Trần Thanh Nam','Đỗ Kim Linh','Trần Văn Minh','Trần Thu Hà','Trần Văn An','Trần Thị Mai','Trần Anh Tuấn','Trần Ngọc Bích'].map((name,i)=>({
 id:String(i),name,gender:i%2?'female':'male',generation:1+Math.floor(i/2),spouseId:i<2?String(1-i):null,
 parentIds:i<2?[]:[String(i-i%2-2)],birth:String(1738+i*15),death:String(1801+i*15),relation:i===0?'Thủy tổ':i===1?'Phối ngẫu':'Con'}));
try{
 for(const [width,height,top,left,bottom] of [[414,896,44,0,34],[390,844,59,0,34],[320,640,0,0,0],[768,390,0,44,21],[896,414,0,44,21],[1366,900,0,0,0]]){
 const page=await browser.newPage({viewport:{width,height},isMobile:width<1000,hasTouch:width<1000});
 page.setDefaultTimeout(3000);
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,left,right:left,bottom}});
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 let guest=false;
 await page.route('**/*',route=>{
  const url=new URL(route.request().url()),p=url.pathname;
  if(url.origin!=='https://test.invalid')return route.abort();
  if(!p.startsWith('/api/')){
   const path='apps/web/dist'+(p==='/'?'/index.html':p);
   return existsSync(path)?route.fulfill({path}):route.fulfill({status:404});
  }
  const json=p==='/api/admin/contact-messages'?{items:[],summary:{unread:4}}:p==='/api/auth/status'?{user:guest?null:{id:'test',name:'Trần An',email:'test@example.org',role:'admin'}}:
   p==='/api/public'?{siteName:'Gia phả họ Trần'}:p==='/api/family'?{name:'Họ Trần',people,events:[],relationships:[],settings:{}}:[];
  return route.fulfill({json});
 });
 await page.goto('https://test.invalid/');
 const check=async selector=>{
  const b=await page.locator(selector).first().boundingBox();
  assert.ok(b&&b.y>=top-1&&b.x>=left-1&&b.x+b.width<=width-left+1&&b.y+b.height<=height-bottom+1,selector+' '+JSON.stringify(b));
 };
 await page.locator('.toolbar-avatar').waitFor();
 await check('.toolbar-avatar');await check('.roster-search input');
 await page.locator('.sidebar button:visible').filter({hasText:/^Phả đồ$/}).first().click();
 await page.locator('.tree-node').first().waitFor();
 await page.evaluate(()=>document.fonts.ready);
 await page.waitForTimeout(260);
 const shot=async name=>{if(process.env.PREVIEW)await page.screenshot({path:name+width+'.png'})};
 await shot('tree');
 console.log(width,await page.locator('.tree-node').first().boundingBox());
 if(width<=1024){
  await check('.tm-title');await check('.toolbar-avatar');await check('.tm-tools');await check('.tm-zoom');
  await page.locator('.tm-tools').click();await shot('tools');
  await check('.tm-sheet header button');
  await page.locator('.tm-sheet summary').click();
  await page.locator('.tm-sheet header button').click();
  await page.locator('.tm-zoom button').last().click();
  await page.getByLabel('Toàn màn hình',{exact:true}).click();
  await check('.tm-bar button');
  await page.getByLabel('Thoát toàn màn hình').click();
  for(const mode of ['generation','list','focus','network','lineage'])await page.locator('.tm-bar select').selectOption(mode);
  await page.locator('.tm-find input').fill('Tuấn');
  await page.locator('.tree-node').filter({hasText:'Tuấn'}).waitFor();
 }
 await page.locator('.toolbar-avatar').click();await check('.toolbar-account-panel');
 guest=true;await page.reload();await page.locator('.public-brand').waitFor();await shot('public');
 await check('.public-brand');if(width<=800)await check('.public-display-settings summary');await check('.public-login');
 assert.deepEqual(errors,[]);await page.close();
 }
}finally{await browser.close()}
