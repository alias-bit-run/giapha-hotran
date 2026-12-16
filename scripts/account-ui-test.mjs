import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createTwoFactorWorker} from '../cloudflare/twofactor-worker.mjs';

const origin='https://mfa.test',sqlite=new DatabaseSync(':memory:');
sqlite.exec(readFileSync(new URL('../cloudflare/demo-d1.sql',import.meta.url),'utf8'));
sqlite.exec('PRAGMA foreign_keys=ON');
function statement(sql,params=[]){
 const execute=()=>({meta:sqlite.prepare(sql).run(...params),success:true,results:[]});
 return {bind(...values){return statement(sql,values);},async first(){
  return sqlite.prepare(sql).get(...params)||null;
 },async all(){return {results:sqlite.prepare(sql).all(...params)};},
 async run(){return execute();},execute};
}
const DB={prepare:sql=>statement(sql),async batch(ops){
 sqlite.exec('BEGIN');try{const values=ops.map(op=>op.execute());sqlite.exec('COMMIT');return values;}
 catch(e){sqlite.exec('ROLLBACK');throw e;}
}};
const key=Buffer.alloc(32,29).toString('base64');
const env={DB,MFA_ENCRYPTION_KEY:key,ADMIN_BOOTSTRAP_TOKEN:'mfa-bootstrap-123456789012345678901234'};
const worker=createTwoFactorWorker();
let ip=1;
async function api(path,{method='GET',data,cookie='',source=origin,config=env}={}){
 const headers={Origin:source,'CF-Connecting-IP':'192.0.2.'+((ip++%230)+1),
  ...(cookie?{Cookie:cookie}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})};
 return worker.fetch(new Request(origin+path,{method,headers,
  ...(data!==undefined?{body:JSON.stringify(data)}:{})}),config);
}
const cookieOf=r=>(r.headers.get('Set-Cookie')||'').match(/family_session=[a-f0-9]{64}/)?.[0]||'';
const r=await api('/api/auth/bootstrap',{method:'POST',data:{name:'Kiểm thử',email:'admin@example.org',password:crypto.randomUUID(),bootstrapToken:env.ADMIN_BOOTSTRAP_TOKEN}});
assert.equal(r.status,200);
const cookie=cookieOf(r);
const call=(path,method,data)=>api('/api/admin/users'+path,{method,data,cookie});

const accounts=async()=>await (await call('','GET')).json();
const first=await accounts();
assert(first.every(u=>!('password_hash' in u)));
const me=first.find(u=>u.status==='active');
for(const u of first.filter(u=>u.status==='disabled')){
 assert.equal(u.hasLocalPassword,false);
 assert.equal((await call('/'+u.id+'/unlock','POST')).status,409);
}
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
 for(const [width,height,top,left,bottom] of [[1440,900,0,0,0],[1024,768,0,0,0],[414,896,44,0,34],[320,640,0,0,0]]){
 const page=await browser.newPage({viewport:{width,height},isMobile:width<1000,hasTouch:width<1000});
 page.setDefaultTimeout(6000);
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,left,right:left,bottom}});
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 let expired=false,guest=false,role="admin";
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url()),p=url.pathname;
  if(url.origin!=='https://test.invalid')return route.abort();
  if(!p.startsWith('/api/')){
   const path='apps/web/dist'+(p==='/'?'/index.html':p);
   return existsSync(path)?route.fulfill({path}):route.fulfill({status:404});
  }
  if(p.startsWith('/api/admin/users')){
   const req=route.request(); if(expired){guest=true;return route.fulfill({status:401,json:{error:"Vui lòng đăng nhập."}})}
   const res=await call(p.slice('/api/admin/users'.length),req.method(),req.postData()?req.postDataJSON():undefined);
   return route.fulfill({status:res.status,body:await res.text(),contentType:'application/json'});
  }
  const json=p==="/api/branch-editor/access"?{branches:[]}:p==='/api/admin/contact-messages'?{items:[],summary:{unread:4}}:p==='/api/auth/status'?{user:guest?null:{id:me.id,name:'Trần An',email:'test@example.org',role}}:
   p==='/api/public'?{siteName:'Gia phả họ Trần'}:p==='/api/family'?{name:'Họ Trần',people,events,relationships:[],settings:{}}:p==="/api/posts"?posts.filter(x=>role==="admin"||x.status==="Đã đăng"):[];
  return route.fulfill({json});
 });
 await page.goto('https://test.invalid/');
 await page.locator(".toolbar-avatar").waitFor();
 if(width<=800)await page.locator('.hm-member-quick .hm-more').click();
 await page.locator('.sidebar button:visible').filter({hasText:/^Quản trị viên$/}).first().click({timeout:3500});

 const card=page.locator('.admins-card'),dialog=card.locator('dialog'),submit=dialog.locator('button[type=submit]');
 const clicked=(loc,label)=>loc.getByRole('button',{name:label,exact:true}).click();
 const check=async()=>assert(await card.evaluate(e=>[e,...e.querySelectorAll('form,.responsive-table,td,.temp-password-panel,dialog')].every(x=>x.scrollWidth<=x.clientWidth+1)),'overflow '+width);
 await card.getByText('Bạn đang đăng nhập').waitFor();
 await check();
 const email='test'+width+'@example.org',next='edited'+width+'@example.org';
 await clicked(card,'Thêm tài khoản');
 await dialog.locator('[name=name]').fill('Thành viên thử '+width);
 await dialog.locator('[name=email]').fill(email);
 await submit.click();
 await dialog.getByText('Đã chuyển xong').waitFor();
 await check();
 await clicked(dialog,'Đã chuyển xong');
 const find=card.locator('input[type=search]');
 await find.fill('thanh vien thu '+width);
 const row=card.locator('tbody tr').filter({hasText:email});
 const sizes=await row.locator('.table-actions button').evaluateAll(buttons=>buttons.map(b=>[b.offsetWidth,b.offsetHeight,b.scrollWidth-b.clientWidth,b.scrollHeight-b.clientHeight]));
 assert.equal(sizes.length,4);
 assert(sizes.every(([w,h,x,y])=>w>0&&Math.abs(w-sizes[0][0])<=1&&h===sizes[0][1]&&h>=48&&x<=1&&y<=1),JSON.stringify(sizes));
 await clicked(row,'Sửa');
 await dialog.locator('[name=email]').fill('admin@example.org');
 await submit.click();
 await dialog.getByRole('alert').waitFor();
 await dialog.locator('[name=email]').fill(next);
 await dialog.locator('[name=name]').fill('Tên đã sửa '+width);
 await dialog.locator('[name=role]').selectOption('admin');
 page.on('dialog',d=>d.accept());
 await submit.click();await dialog.waitFor({state:'hidden'});
 await find.fill(next);
 const edited=card.locator('tbody tr').filter({hasText:next});
 await edited.getByText('Tên đã sửa '+width).waitFor();
 await card.locator('.au-filters select').first().selectOption('member');
 assert.equal(await edited.count(),0);
 await card.locator('.au-filters select').first().selectOption('admin');
 await check();
 await clicked(edited,'Cấp mật khẩu tạm');await submit.click();
 await clicked(dialog,'Đã chuyển xong');
 for(const action of ['Khóa','Mở khóa','Xóa']){
  await clicked(edited,action);await check();await submit.click();await dialog.waitFor({state:'hidden'});
 }
 assert.equal(await edited.count(),0);
 await card.locator('.au-filters select').last().selectOption('trashed');
 await clicked(edited,'Khôi phục');await submit.click();
 await edited.getByText('Đã khóa',{exact:true}).waitFor();
 await check();
 expired=true;
 await clicked(edited,'Mở khóa');await submit.click();
 await clicked(card,'Đăng nhập lại');
 await page.locator('.public-login[aria-current=page]').waitFor();
 assert.equal((await accounts()).find(u=>u.email===next).status,'disabled');
 assert.deepEqual(errors,[]);
 console.log(width,'PASS');
 await page.close();
 }
}finally{await browser.close()}
