/**
 * TOTP 2FA overlay. Uses the same HttpOnly login session cookie from the
 * password and Google/Apple login flows, but rejects ALL protected API reads
 * and writes until that session has completed TOTP/recovery verification.
 *
 * Enabled accounts fail closed if MFA_ENCRYPTION_KEY is missing or corrupt.
 */
import socialWorker from './social-worker.mjs';
import {newTotpSecret,verifyTotp,digest,sealSecret,openSecret,recoveryCodes,
 recoveryHash,totpURI,checkEncryptionKey} from './twofactor-core.mjs';

const apiHeaders={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
 'X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'};
const json=(value,status=200,extra={})=>Response.json(value,{status,headers:{...apiHeaders,...extra}});
const error=(message,status=400)=>json({error:message},status);
const enc=new TextEncoder(),prepared=new WeakMap();
const rawToken=req=>(req.headers.get('Cookie')||'').match(/(?:^|;\s*)family_session=([a-f0-9]{64})(?:;|$)/)?.[1]||'';
const tokenFromCookie=h=>String(h||'').match(/family_session=([a-f0-9]{64})(?:;|$)/)?.[1]||'';
const validateRequest=(req,url)=>{
 if(req.headers.get('Origin')!==url.origin)throw Object.assign(Error('Yêu cầu khác nguồn.'),{status:403});
 if(!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))
  throw Object.assign(Error('Yêu cầu phải là JSON.'),{status:415});
};
async function body(req,max=2600){
 if(Number(req.headers.get('Content-Length'))>max)throw Object.assign(Error('Yêu cầu quá lớn.'),{status:413});
 const text=await req.text();
 if(enc.encode(text).length>max)throw Object.assign(Error('Yêu cầu quá lớn.'),{status:413});
 try{const obj=JSON.parse(text);if(!obj||Array.isArray(obj)||typeof obj!=='object')throw Error();return obj;}
 catch{throw Object.assign(Error('JSON không hợp lệ.'),{status:400});}
}
async function ensureSchema(db){
 if(!prepared.has(db))prepared.set(db,(async()=>{
  const sql=[
   'CREATE TABLE IF NOT EXISTS auth_mfa_accounts('+
    'user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,'+
    'secret_iv TEXT NOT NULL,secret_cipher TEXT NOT NULL,'+
    'last_step INTEGER NOT NULL DEFAULT 0,enabled_at TEXT NOT NULL)',
   'CREATE TABLE IF NOT EXISTS auth_mfa_setup('+
    'user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,'+
    'secret_iv TEXT NOT NULL,secret_cipher TEXT NOT NULL,expires_at INTEGER NOT NULL)',
   'CREATE TABLE IF NOT EXISTS auth_mfa_recovery('+
    'id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,'+
    'code_hash TEXT NOT NULL UNIQUE,created_at TEXT NOT NULL)',
   'CREATE INDEX IF NOT EXISTS auth_mfa_recovery_user ON auth_mfa_recovery(user_id)',
   'CREATE TABLE IF NOT EXISTS auth_mfa_verified_sessions('+
    'token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,'+
    'expires_at INTEGER NOT NULL)'
  ];
  await db.batch(sql.map(s=>db.prepare(s)));
 })().catch(e=>{prepared.delete(db);throw e;}));
 return prepared.get(db);
}
async function activeSession(db,raw){
 if(!raw)return null;
 const hash=await digest(raw);
 const row=await db.prepare('SELECT u.id,u.name,u.email,u.role,u.password_hash,u.status,'+
  'u.must_change_password,s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id '+
  "WHERE s.token=? AND s.expires_at>? AND u.status='active'").bind(hash,Date.now()).first();
 return row?{...row,tokenHash:hash}:null;
}
const isVerified=async(db,user)=>!!(await db.prepare(
 'SELECT 1 ok FROM auth_mfa_verified_sessions WHERE token_hash=? AND user_id=? AND expires_at>?'
).bind(user.tokenHash,user.id,Date.now()).first());
const mfaAccount=(db,userId)=>db.prepare('SELECT * FROM auth_mfa_accounts WHERE user_id=?').bind(userId).first();
async function mfaState(db,raw){
 const user=await activeSession(db,raw);
 if(!user)return {user:null,enabled:false,verified:false};
 const account=await mfaAccount(db,user.id);
 if(!account)return {user,account:null,enabled:false,verified:true};
 return {user,account,enabled:true,verified:await isVerified(db,user)};
}
async function rateLimit(db,userId){
 const now=Date.now();
 const x=await db.prepare(
  "INSERT INTO rate_limits(bucket,key,count,expires_at) VALUES('mfa-verification',?,1,?) "+
  'ON CONFLICT(bucket,key) DO UPDATE SET '+
  'count=CASE WHEN expires_at<=? THEN 1 ELSE count+1 END,'+
  'expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING count'
 ).bind(userId,now+900000,now,now).first();
 if(x.count>10)throw Object.assign(Error('Quá nhiều mã sai. Thử lại sau 15 phút.'),{status:429});
}
async function verifyPassword(db,user,plain){
 if(typeof plain!=='string'||plain.length<1||plain.length>200)
  throw Object.assign(Error('Cần nhập mật khẩu tài khoản.'),{status:428});
 const [format,salt,expected]=String(user.password_hash||'').split(':');
 if(format!=='pbkdf2'||!salt||!expected)
  throw Object.assign(Error('Tài khoản dùng đăng nhập mạng xã hội chưa có mật khẩu. Hãy đặt mật khẩu và xác minh bổ sung trước khi bật hoặc tắt 2FA.'),{status:403});
 const key=await crypto.subtle.importKey('raw',enc.encode(plain),'PBKDF2',false,['deriveBits']);
 const bytes=new Uint8Array(await crypto.subtle.deriveBits({
  name:'PBKDF2',salt:enc.encode(salt),iterations:100000,hash:'SHA-256'},key,256));
 const hash=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
 let diff=hash.length^expected.length;
 for(let i=0;i<Math.max(hash.length,expected.length);i++)
  diff|=(hash.charCodeAt(i)||0)^(expected.charCodeAt(i)||0);
 if(diff)throw Object.assign(Error('Mật khẩu không đúng.'),{status:401});
}
async function checkCode(db,account,user,code,key,consume=true){
 if(typeof code!=='string'||code.length>50)return {ok:false};
 const recovery=await recoveryHash(code,key);
 if(recovery){
  if(!consume)return {ok:!!(await db.prepare(
    'SELECT 1 ok FROM auth_mfa_recovery WHERE user_id=? AND code_hash=?'
   ).bind(user.id,recovery).first()),recovery};
  const used=await db.prepare(
   'DELETE FROM auth_mfa_recovery WHERE user_id=? AND code_hash=? RETURNING id'
  ).bind(user.id,recovery).first();
  return {ok:!!used,recovery:true};
 }
 const secret=await openSecret(account,key);
 const step=await verifyTotp(secret,code,Date.now(),account.last_step);
 if(step===null)return {ok:false};
 if(!consume)return {ok:true,step};
 const changed=await db.prepare(
  'UPDATE auth_mfa_accounts SET last_step=? WHERE user_id=? AND last_step<?'
 ).bind(step,user.id,step).run();
 return {ok:!!changed.meta?.changes,step};
}
const exempt=p=>p==='/api/health'||p==='/api/auth/status'||
 p==='/api/auth/login'||p==='/api/auth/bootstrap'||p==='/api/auth/logout'||
 p==='/api/auth/providers'||p==='/api/auth/social/pending'||
 p==='/api/auth/social/complete'||p==='/api/auth/social/cancel'||
 /^\/api\/auth\/social\/(google|apple)\/(start|callback)$/.test(p)||
 p==='/api/auth/membership-requests'||p==='/api/public/contact'||
 p==='/api/public'||p.startsWith('/api/public/');
export function createTwoFactorWorker(previous=socialWorker){return {async fetch(req,env,ctx){
 const url=new URL(req.url),p=url.pathname,m=req.method;
 if(!p.startsWith('/api/'))return previous.fetch(req,env,ctx);
 try{
  const db=env.DB;
  await ensureSchema(db);
  if(p==='/api/auth/status'&&m==='GET'){
   const response=await previous.fetch(req,env,ctx);
   if(!response.ok)return response;
   const data=await response.json();
   if(!data.user)return json(data,response.status);
   const state=await mfaState(db,rawToken(req));
   if(state.enabled&&!state.verified)return json({...data,user:null,twoFactorRequired:true},200);
   return json({...data,user:{...data.user,twoFactorEnabled:state.enabled},twoFactorRequired:false});
  }
  if((p==='/api/auth/login'||p==='/api/auth/bootstrap')&&m==='POST'){
   const response=await previous.fetch(req,env,ctx);
   if(!response.ok)return response;
   const cookie=response.headers.get('Set-Cookie')||'';
   const token=tokenFromCookie(cookie);
   const state=await mfaState(db,token);
   if(!state.enabled)return response;
   const data=await response.json();
   return json({...data,user:null,twoFactorRequired:true},200,{'Set-Cookie':cookie});
  }
  const mfapath=p==='/api/auth/2fa/status'||p==='/api/auth/2fa/setup'||
   p==='/api/auth/2fa/enable'||p==='/api/auth/2fa/verify'||
   p==='/api/auth/2fa/disable';
  const state=await mfaState(db,rawToken(req));
  if(mfapath){
   const user=state.user;
   if(!user)return error('Vui lòng đăng nhập lại.',401);
   if(m!==(p.endsWith('/status')?'GET':'POST'))return error('Phương thức không hợp lệ.',405);
   if(p==='/api/auth/2fa/status')return json({
    enabled:state.enabled,verified:state.verified,
    passwordEnabled:String(user.password_hash||'').startsWith('pbkdf2:'),
    encryptionConfigured:!!env.MFA_ENCRYPTION_KEY});
   validateRequest(req,url);
   const b=await body(req);
   if(p==='/api/auth/2fa/verify'){
    if(!state.enabled)return error('Tài khoản chưa kích hoạt 2FA.',409);
    await rateLimit(db,user.id);
    const key=env.MFA_ENCRYPTION_KEY;checkEncryptionKey(key);
    const checked=await checkCode(db,state.account,user,b.code,key);
    if(!checked.ok)return error('Mã xác thực không đúng hoặc đã được dùng.',401);
    await db.prepare(
     'INSERT INTO auth_mfa_verified_sessions(token_hash,user_id,expires_at) VALUES(?,?,?) '+
     'ON CONFLICT(token_hash) DO UPDATE SET user_id=excluded.user_id,expires_at=excluded.expires_at'
    ).bind(user.tokenHash,user.id,user.expires_at).run();
    const auth=await previous.fetch(new Request(url.origin+'/api/auth/status',{
      headers:{Cookie:req.headers.get('Cookie')||''}}),env,ctx);
    const result=await auth.json();
    return json({verified:true,user:{...result.user,twoFactorEnabled:true}});
   }
   if(state.enabled&&!state.verified)return error('Cần xác thực hai bước trước khi tiếp tục.',428);
   if(user.must_change_password)return error('Cần đổi mật khẩu trước.',403);
   if(p==='/api/auth/2fa/setup'){
    if(state.enabled)return error('2FA đã bật. Không được ghi đè khóa đang sử dụng.',409);
    const key=env.MFA_ENCRYPTION_KEY;checkEncryptionKey(key);
    await verifyPassword(db,user,b.password);
    const secret=newTotpSecret(),sealed=await sealSecret(secret,key);
    await db.prepare('INSERT INTO auth_mfa_setup(user_id,secret_iv,secret_cipher,expires_at) '+
     'VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET secret_iv=excluded.secret_iv,'+
     'secret_cipher=excluded.secret_cipher,expires_at=excluded.expires_at'
    ).bind(user.id,sealed.iv,sealed.cipher,Date.now()+600000).run();
    return json({manualKey:secret,otpauthUri:totpURI(secret,user.email),expiresInSeconds:600});
   }
   if(p==='/api/auth/2fa/enable'){
    if(state.enabled)return error('2FA đã được bật.',409);
    const key=env.MFA_ENCRYPTION_KEY;checkEncryptionKey(key);
    const pending=await db.prepare('SELECT * FROM auth_mfa_setup WHERE user_id=? AND expires_at>?')
     .bind(user.id,Date.now()).first();
    if(!pending)return error('Thiết lập 2FA đã hết hạn. Hãy bắt đầu lại.',409);
    const secret=await openSecret(pending,key);
    const step=await verifyTotp(secret,b.code);
    if(step===null)return error('Mã chưa đúng. Hãy nhập mã mới từ ứng dụng xác thực.',401);
    const codes=recoveryCodes(),now=new Date().toISOString();
    const recoveryRows=await Promise.all(codes.map(async code=>({
     id:crypto.randomUUID(),hash:await recoveryHash(code,key)
    })));
    const ops=[
     db.prepare('INSERT INTO auth_mfa_accounts(user_id,secret_iv,secret_cipher,last_step,enabled_at) VALUES(?,?,?,?,?)')
      .bind(user.id,pending.secret_iv,pending.secret_cipher,step,now),
     ...recoveryRows.map(row=>db.prepare('INSERT INTO auth_mfa_recovery(id,user_id,code_hash,created_at) VALUES(?,?,?,?)')
      .bind(row.id,user.id,row.hash,now)),
     db.prepare('DELETE FROM auth_mfa_setup WHERE user_id=?').bind(user.id),
     db.prepare('INSERT INTO auth_mfa_verified_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)')
      .bind(user.tokenHash,user.id,user.expires_at),
     db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').bind(user.id,user.tokenHash),
     db.prepare('INSERT INTO activity_logs(id,actor,action,created_at) VALUES(?,?,?,?)')
      .bind(crypto.randomUUID(),user.name,'Đã kích hoạt xác thực hai bước',now)
    ];
    try{await db.batch(ops);}catch{return error('Không thể kích hoạt 2FA, dữ liệu chưa thay đổi.',409);}
    return json({enabled:true,recoveryCodes:codes});
   }
   if(p==='/api/auth/2fa/disable'){
    if(!state.enabled)return error('2FA chưa được bật.',409);
    await rateLimit(db,user.id);
    const key=env.MFA_ENCRYPTION_KEY;checkEncryptionKey(key);
    await verifyPassword(db,user,b.password);
    const check=await checkCode(db,state.account,user,b.code,key,false);
    if(!check.ok)return error('Mã xác thực không hợp lệ.',401);
    const ops=[
     ...(check.recovery?[db.prepare('DELETE FROM auth_mfa_recovery WHERE user_id=? AND code_hash=?')
      .bind(user.id,check.recovery)]:[]),
     db.prepare('DELETE FROM auth_mfa_accounts WHERE user_id=?').bind(user.id),
     db.prepare('DELETE FROM auth_mfa_recovery WHERE user_id=?').bind(user.id),
     db.prepare('DELETE FROM auth_mfa_verified_sessions WHERE user_id=?').bind(user.id),
     db.prepare('DELETE FROM auth_mfa_setup WHERE user_id=?').bind(user.id),
     db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').bind(user.id,user.tokenHash),
     db.prepare('INSERT INTO activity_logs(id,actor,action,created_at) VALUES(?,?,?,?)')
      .bind(crypto.randomUUID(),user.name,'Đã tắt xác thực hai bước',new Date().toISOString())
    ];
    await db.batch(ops);
    return json({disabled:true});
   }
  }
  if(!exempt(p)&&state.enabled&&!state.verified)
   return error('Cần hoàn tất xác thực hai bước.',428);
  return previous.fetch(req,env,ctx);
 }catch(e){
  if(/MFA_ENCRYPTION_KEY|Khóa mã hóa 2FA|crypto|decrypt/.test(e.message||''))
   return error('Máy chủ chưa có khóa mã hóa 2FA hợp lệ; không thể xác minh.',503);
  if(e.status)return error(e.message,e.status);
  console.error('2FA request failed',e.name);
  return error('Không thực hiện được yêu cầu xác thực hai bước.',500);
 }
}};}
export default createTwoFactorWorker();
