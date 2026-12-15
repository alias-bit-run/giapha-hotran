/* Google/Apple authentication is opt-in. Existing accounts and approval rules stay intact. */
import previous from './safety-worker.mjs';
const enc = new TextEncoder();
const hex = data => [...new Uint8Array(data)].map(n => n.toString(16).padStart(2, '0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async value => hex(await crypto.subtle.digest('SHA-256', enc.encode(value)));
const b64 = data => btoa(String.fromCharCode(...new Uint8Array(data))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const decode = value => {
  if (typeof value !== 'string' || !/^[\w-]+$/.test(value) || value.length > 22000) throw new AuthError('invalid_identity', 400);
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - value.length % 4) % 4)), c => c.charCodeAt(0));
};
class AuthError extends Error { constructor(code, status = 400) { super(code); this.status = status; this.code = code; } }
const fail = (code, status = 400) => { throw new AuthError(code, status); };
const security = {'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', 'X-Frame-Options':'DENY', 'Referrer-Policy':'no-referrer', 'Cross-Origin-Resource-Policy':'same-origin'};
const message = 'Không thể hoàn tất xác thực. Vui lòng thử lại hoặc đăng ký bằng email.';
const json = (data, status = 200, cookies = []) => {
  const headers = new Headers(security); headers.set('Content-Type', 'application/json; charset=utf-8');
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(JSON.stringify(data), {status, headers});
};
const cookie = (name, value, sameSite = 'Strict', age = 600) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=${sameSite}; Max-Age=${value ? age : 0}`;
const flowCookie = provider => '__Host-family_oauth_' + provider;
const joinCookie = '__Host-family_join';
function readCookie(req, name) {
  const values = (req.headers.get('Cookie') || '').split(';').map(v => v.trim()).filter(v => v.startsWith(name + '='));
  return values.length === 1 && /^[a-f0-9]{64}$/.test(values[0].slice(name.length + 1)) ? values[0].slice(name.length + 1) : '';
}
function redirect(code, cookies = []) {
  const headers = new Headers(security); headers.set('Location', '/?social=' + code);
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(null, {status:303, headers});
}
const providers = {
  google: {authorization:'https://accounts.google.com/o/oauth2/v2/auth', token:'https://oauth2.googleapis.com/token', jwks:'https://www.googleapis.com/oauth2/v3/certs', issuers:['https://accounts.google.com', 'accounts.google.com']},
  apple: {authorization:'https://appleid.apple.com/auth/authorize', token:'https://appleid.apple.com/auth/token', jwks:'https://appleid.apple.com/auth/keys', issuers:['https://appleid.apple.com']}
};
export function configuration(env, origin) {
  let validOrigin = false;
  try { const url = new URL(env.SOCIAL_AUTH_ORIGIN); validOrigin = url.origin === env.SOCIAL_AUTH_ORIGIN && url.protocol === 'https:' && !url.username && !url.password && url.origin === origin; } catch {}
  const set = key => typeof env[key] === 'string' && env[key].trim().length > 0;
  return {
    google: validOrigin && ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'].every(set),
    apple: validOrigin && ['APPLE_CLIENT_ID', 'APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY'].every(set)
  };
}
async function readBounded(req, max = 16000) {
  if (Number(req.headers.get('Content-Length')) > max) fail('too_large', 413);
  const reader = req.body?.getReader(); if (!reader) fail('invalid_request');
  const chunks = []; let size = 0;
  try { for (;;) { const {done, value} = await reader.read(); if (done) break; size += value.length; if (size > max) { await reader.cancel(); fail('too_large', 413); } chunks.push(value); } } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const part of chunks) { bytes.set(part, offset); offset += part.length; }
  try { return new TextDecoder('utf-8', {fatal:true}).decode(bytes); } catch { fail('invalid_request'); }
}
async function body(req) {
  if (!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) fail('invalid_content_type', 415);
  try { const result = JSON.parse(await readBounded(req)); if (!result || typeof result !== 'object' || Array.isArray(result)) fail('invalid_request'); return result; } catch (error) { if (error instanceof AuthError) throw error; fail('invalid_request'); }
}
const schema = [
  `CREATE TABLE IF NOT EXISTS auth_identities(id TEXT PRIMARY KEY,provider TEXT NOT NULL CHECK(provider IN ('google','apple')),subject TEXT NOT NULL,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL,UNIQUE(provider,subject))`,
  `CREATE TABLE IF NOT EXISTS auth_membership_links(id TEXT PRIMARY KEY,provider TEXT NOT NULL CHECK(provider IN ('google','apple')),subject TEXT NOT NULL,request_id TEXT NOT NULL UNIQUE REFERENCES membership_requests(id) ON DELETE CASCADE,created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS auth_membership_subject ON auth_membership_links(provider,subject)`,
  `CREATE TABLE IF NOT EXISTS auth_flows(state_hash TEXT PRIMARY KEY,provider TEXT NOT NULL,browser_hash TEXT NOT NULL,nonce TEXT NOT NULL,verifier TEXT NOT NULL,expires_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS auth_join_grants(token_hash TEXT PRIMARY KEY,provider TEXT NOT NULL,subject TEXT NOT NULL,email TEXT NOT NULL,name TEXT NOT NULL,expires_at INTEGER NOT NULL)`
];
const prepared = new WeakMap();
export async function ensureSocialSchema(db) {
  if (!prepared.has(db)) prepared.set(db, db.batch(schema.map(sql => db.prepare(sql))).catch(error => { prepared.delete(db); throw error; }));
  await prepared.get(db);
}
async function hasSchema(db) { return !!await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='auth_identities'").first(); }
async function rate(db, bucket, key, maximum) {
  const now = Date.now();
  const row = await db.prepare('INSERT INTO rate_limits(bucket,key,count,expires_at) VALUES(?,?,1,?) ON CONFLICT(bucket,key) DO UPDATE SET count=CASE WHEN expires_at<=? THEN 1 ELSE count+1 END,expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING count').bind(bucket,key,now+900000,now,now).first();
  if (row.count > maximum) fail('rate_limited', 429);
}
export async function appleSecret(env) {
  const now = Math.floor(Date.now()/1000);
  const pem = env.APPLE_PRIVATE_KEY.replaceAll('\\n','\n').trim();
  if (!/^-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----$/.test(pem) || pem.length > 6000) fail('provider_unavailable', 503);
  const bytes = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g,'').replace(/\s/g,'')), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8',bytes,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
  const header = b64(enc.encode(JSON.stringify({alg:'ES256',kid:env.APPLE_KEY_ID,typ:'JWT'})));
  const payload = b64(enc.encode(JSON.stringify({iss:env.APPLE_TEAM_ID,iat:now,exp:now+300,aud:'https://appleid.apple.com',sub:env.APPLE_CLIENT_ID})));
  const value = header + '.' + payload;
  return value + '.' + b64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,enc.encode(value)));
}
export function checkClaims(claims, provider, clientId, nonce, now = Math.floor(Date.now()/1000)) {
  if (!providers[provider].issuers.includes(claims.iss)) fail('invalid_identity');
  const audience = claims.aud;
  if (Array.isArray(audience) ? !audience.includes(clientId) || claims.azp !== clientId : audience !== clientId) fail('invalid_identity');
  if (claims.azp !== undefined && claims.azp !== clientId) fail('invalid_identity');
  if (!Number.isFinite(claims.exp) || claims.exp <= now || !Number.isFinite(claims.iat) || claims.iat > now+60 || (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > now+60))) fail('expired_identity');
  if (typeof claims.nonce !== 'string' || claims.nonce !== nonce || !nonce) fail('invalid_identity');
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255 || /[\u0000-\u001f]/.test(claims.sub)) fail('invalid_identity');
  return claims;
}
export function createSocialWorker(fetcher = (...args) => fetch(...args)) {
  const keyCache = new Map();
  async function providerJSON(url, options = {}) {
    const result = await fetcher(url, {...options,redirect:'error',signal:AbortSignal.timeout(12000)});
    if (!result.ok) fail('provider_failed', 502);
    try { return JSON.parse(await readBounded(result, 64000)); } catch (error) { if (error instanceof AuthError) throw error; fail('provider_failed', 502); }
  }
  async function identity(token, provider, clientId, nonce) {
    if (typeof token !== 'string' || token.length > 20000 || token.split('.').length !== 3) fail('invalid_identity');
    const [h,p,s] = token.split('.'); let header, claims;
    try { header = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(decode(h))); claims = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(decode(p))); } catch { fail('invalid_identity'); }
    if (!header || header.alg !== 'RS256' || header.crit || header.b64 !== undefined || typeof header.kid !== 'string' || header.kid.length > 256 || !claims || typeof claims !== 'object') fail('invalid_identity');
    let cached = keyCache.get(provider);
    if (!cached || cached.expires <= Date.now() || (!cached.keys.some(k => k.kid === header.kid) && Date.now()-cached.loaded > 30000)) {
      const data = await providerJSON(providers[provider].jwks);
      if (!Array.isArray(data.keys) || data.keys.length > 20) fail('provider_failed',502);
      cached = {keys:data.keys,expires:Date.now()+300000,loaded:Date.now()}; keyCache.set(provider,cached);
    }
    const keys = cached.keys.filter(k => k.kid === header.kid && k.kty === 'RSA' && (!k.alg || k.alg === 'RS256') && (!k.use || k.use === 'sig') && (!k.key_ops || k.key_ops.includes('verify')));
    if (keys.length !== 1) fail('invalid_identity');
    const key = await crypto.subtle.importKey('jwk',keys[0],{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
    if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(s),enc.encode(h+'.'+p))) fail('invalid_identity');
    return checkClaims(claims,provider,clientId,nonce);
  }
  async function handle(req, env, ctx) {
    const url = new URL(req.url), path = url.pathname, method = req.method, db = env.DB;
    if (path === '/api/auth/status' && method === 'GET') {
      const response = await previous.fetch(req,env,ctx); if (!response.ok) return response;
      const data = await response.json();
      if (data.user && await hasSchema(db)) {
        const account = await db.prepare('SELECT password_hash FROM users WHERE id=?').bind(data.user.id).first();
        data.user.passwordEnabled = !account?.password_hash?.startsWith('social-only:');
      }
      return json(data);
    }
    const route = path.match(/^\/api\/auth\/social\/(google|apple)\/(start|callback)$/);
    const moderation = path.match(/^\/api\/admin\/membership-requests\/([^/]+)\/approve$/);
    const list = path === '/api/admin/membership-requests' && method === 'GET';
    const special = ['/api/auth/providers','/api/auth/social/pending','/api/auth/social/complete','/api/auth/social/cancel'].includes(path);
    const providerDiagnostics = path === '/api/admin/auth/providers/status';
    if (!route && !moderation && !list && !special && !providerDiagnostics) return previous.fetch(req,env,ctx);
    const enabled = configuration(env,url.origin);
    if (path === '/api/auth/providers' && method === 'GET') return json({google:{enabled:enabled.google},apple:{enabled:enabled.apple}});
    if (providerDiagnostics) {
      // Never publish configuration diagnostics or OAuth credential values to
      // anonymous visitors. Only authenticated administrators may view flags.
      const auth = await previous.fetch(new Request(url.origin+'/api/auth/status',{
        headers:{Cookie:req.headers.get('Cookie')||''}
      }),env,ctx);
      if (!auth.ok) fail('unavailable',503);
      const user = (await auth.json()).user;
      if (!user) fail('login_required',401);
      if (user.role !== 'admin' || user.mustChangePassword) fail('permission_denied',403);
      if (method !== 'GET') fail('method_not_allowed',405);
      const has = key => typeof env[key] === 'string' && env[key].trim().length > 0;
      const validOrigin = has('SOCIAL_AUTH_ORIGIN') && env.SOCIAL_AUTH_ORIGIN === url.origin &&
        url.protocol === 'https:';
      const missing = [
        ...(!validOrigin ? ['SOCIAL_AUTH_ORIGIN'] : []),
        ...(!has('GOOGLE_CLIENT_ID') ? ['GOOGLE_CLIENT_ID'] : []),
        ...(!has('GOOGLE_CLIENT_SECRET') ? ['GOOGLE_CLIENT_SECRET'] : [])
      ];
      return json({
        google:{enabled:enabled.google,missing},
        callbackUrl:url.origin+'/api/auth/social/google/callback',
        googleCloudOAuthVerified:false,
        note:'Trạng thái này chỉ kiểm tra cấu hình Worker; không kiểm tra được OAuth client hoặc redirect URI trong Google Cloud.'
      });
    }

    const callback = route?.[2] === 'callback';
    if (!callback && !['GET','HEAD'].includes(method) && req.headers.get('Origin') !== url.origin) fail('cross_origin',403);
    if (moderation || list) {
      if (!await hasSchema(db)) return previous.fetch(req,env,ctx);
      const auth = await previous.fetch(new Request(url.origin+'/api/auth/status',{headers:{Cookie:req.headers.get('Cookie')||''}}),env,ctx);
      if (!auth.ok) fail('unavailable',503); const user = (await auth.json()).user;
      if (!user) fail('login_required',401); if (user.role !== 'admin' || user.mustChangePassword) fail('permission_denied',403);
      if (list) {
        const original = await previous.fetch(req,env,ctx); if (!original.ok) return original;
        const rows = await original.json(); const links = (await db.prepare('SELECT request_id,provider FROM auth_membership_links').all()).results;
        const byId = new Map(links.map(row => [row.request_id,row.provider]));
        return json(rows.map(row => ({...row,authProvider:byId.get(row.id)||'email'})));
      }
      if (method !== 'POST') return previous.fetch(req,env,ctx);
      const id = decodeURIComponent(moderation[1]);
      const link = await db.prepare('SELECT * FROM auth_membership_links WHERE request_id=?').bind(id).first();
      if (!link) return previous.fetch(req,env,ctx);
      const pending = await db.prepare("SELECT * FROM membership_requests WHERE id=? AND status='pending'").bind(id).first();
      if (!pending) fail('already_reviewed',409);
      const newId = crypto.randomUUID(), now = new Date().toISOString(), identityId = crypto.randomUUID();
      const ops = [
        db.prepare("INSERT INTO users(id,name,email,password_hash,role,status,created_at) SELECT ?,name,email,?,'member','active',? FROM membership_requests WHERE id=? AND status='pending' AND NOT EXISTS(SELECT 1 FROM auth_identities WHERE provider=? AND subject=?) ON CONFLICT(email) DO NOTHING").bind(newId,'social-only:'+random(),now,id,link.provider,link.subject),
        db.prepare('INSERT INTO auth_identities(id,provider,subject,user_id,created_at) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM users WHERE id=?)').bind(identityId,link.provider,link.subject,newId,now,newId),
        db.prepare("UPDATE membership_requests SET status='approved',password_hash='' WHERE id=? AND status='pending' AND EXISTS(SELECT 1 FROM auth_identities WHERE id=?)").bind(id,identityId),
        db.prepare('INSERT INTO activity_logs(id,actor,action,created_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM auth_identities WHERE id=?)').bind(crypto.randomUUID(),user.name,'Approved '+link.provider+' membership '+id,now,identityId)
      ];
      let results; try { results = await db.batch(ops); } catch { fail('account_conflict',409); }
      if (!results[0].meta.changes) fail('account_conflict',409);
      return json({user:{id:newId,name:pending.name,email:pending.email,role:'member',mustChangePassword:false}},201);
    }
    if (route) {
      const [,provider,action] = route;
      if (!enabled[provider]) return callback ? redirect('unavailable') : json({error:message,code:'provider_unavailable'},503);
      const clientId = env[provider === 'google' ? 'GOOGLE_CLIENT_ID' : 'APPLE_CLIENT_ID'];
      const redirectURI = env.SOCIAL_AUTH_ORIGIN+'/api/auth/social/'+provider+'/callback';
      if (action === 'start') {
        if (method !== 'POST') fail('method_not_allowed',405);
        await body(req);
        if (!await db.prepare("SELECT id FROM users WHERE role='admin' AND status='active' LIMIT 1").first()) fail('registration_unavailable',503);
        await rate(db,'social-start',req.headers.get('CF-Connecting-IP')||'unknown',10);
        await ensureSocialSchema(db);
        const state=random(), browser=random(), nonce=random(), verifier=random();
        await db.batch([
          db.prepare('DELETE FROM auth_flows WHERE expires_at<=?').bind(Date.now()),
          db.prepare('DELETE FROM auth_join_grants WHERE expires_at<=?').bind(Date.now()),
          db.prepare('INSERT INTO auth_flows(state_hash,provider,browser_hash,nonce,verifier,expires_at) VALUES(?,?,?,?,?,?)').bind(await digest(state),provider,await digest(browser),nonce,verifier,Date.now()+600000)
        ]);
        const target=new URL(providers[provider].authorization);
        for (const [key,value] of Object.entries({client_id:clientId,redirect_uri:redirectURI,response_type:'code',scope:provider==='google'?'openid email profile':'name email',state,nonce})) target.searchParams.set(key,value);
        if (provider === 'google') { target.searchParams.set('code_challenge',b64(await crypto.subtle.digest('SHA-256',enc.encode(verifier)))); target.searchParams.set('code_challenge_method','S256'); target.searchParams.set('prompt','select_account'); }
        else target.searchParams.set('response_mode','form_post');
        return json({url:target.href},200,[cookie(flowCookie(provider),browser,provider==='apple'?'None':'Lax'),cookie(joinCookie,'')]);
      }
      if (provider === 'google' && method !== 'GET' || provider === 'apple' && method !== 'POST') fail('method_not_allowed',405);
      let params;
      if (provider === 'apple') {
        if (!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/x-www-form-urlencoded')) fail('invalid_content_type',415);
        params = new URLSearchParams(await readBounded(req));
      } else params = url.searchParams;
      for (const key of ['state','code','error','user']) if (params.getAll(key).length > 1) fail('invalid_request');
      const state=params.get('state')||'', browser=readCookie(req,flowCookie(provider));
      if (!/^[a-f0-9]{64}$/.test(state) || !browser || !await hasSchema(db)) fail('invalid_state');
      // Consume only when the browser binding also matches. Invalid callbacks cannot burn another user's flow.
      const flow=await db.prepare('DELETE FROM auth_flows WHERE state_hash=? AND provider=? AND browser_hash=? AND expires_at>? RETURNING *').bind(await digest(state),provider,await digest(browser),Date.now()).first();
      if (!flow) fail('invalid_state');
      const clear=[cookie(flowCookie(provider),'',provider==='apple'?'None':'Lax')];
      if (params.has('error')) return redirect(params.get('error')==='access_denied'?'cancelled':'failed',clear);
      const code=params.get('code'); if (!code || code.length>4096) fail('invalid_request');
      const form=new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:redirectURI,client_id:clientId,client_secret:provider==='google'?env.GOOGLE_CLIENT_SECRET:await appleSecret(env)});
      if (provider==='google') form.set('code_verifier',flow.verifier);
      const tokens=await providerJSON(providers[provider].token,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form.toString()});
      const claims=await identity(tokens.id_token,provider,clientId,flow.nonce);
      const existing=await db.prepare('SELECT u.* FROM auth_identities i JOIN users u ON u.id=i.user_id WHERE i.provider=? AND i.subject=?').bind(provider,claims.sub).first();
      if (existing) {
        if (existing.status!=='active') return redirect('locked',clear);
        if (existing.must_change_password) return redirect('password_required',clear);
        const session=random();
        await db.batch([
          db.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(Date.now()),
          db.prepare('INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,?)').bind(await digest(session),existing.id,Date.now()+28800000),
          db.prepare('UPDATE users SET last_login_at=? WHERE id=?').bind(new Date().toISOString(),existing.id)
        ]);
        return redirect('success',[...clear,cookie('family_session',session,'Strict',28800),cookie(joinCookie,'')]);
      }
      if (await db.prepare("SELECT r.id FROM auth_membership_links l JOIN membership_requests r ON r.id=l.request_id WHERE l.provider=? AND l.subject=? AND r.status='pending'").bind(provider,claims.sub).first()) return redirect('pending',clear);
      const email=typeof claims.email==='string'?claims.email.trim().toLowerCase():'';
      if (![true,'true'].includes(claims.email_verified) || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('email_unverified');
      // Never auto-link an existing account by matching its email (including admins).
      if (await db.prepare('SELECT id FROM users WHERE email=?').bind(email).first()) return redirect('existing_account',clear);
      let name=provider==='google'&&typeof claims.name==='string'?claims.name:'';
      if (provider==='apple' && params.get('user')) { try { const user=JSON.parse(params.get('user')); name=[user?.name?.firstName,user?.name?.lastName].filter(v=>typeof v==='string').join(' '); } catch {} }
      name=name.replace(/[\u0000-\u001f]/g,'').trim().slice(0,120);
      const grant=random();
      await db.prepare('INSERT INTO auth_join_grants(token_hash,provider,subject,email,name,expires_at) VALUES(?,?,?,?,?,?)').bind(await digest(grant),provider,claims.sub,email,name,Date.now()+600000).run();
      return redirect('join',[...clear,cookie(joinCookie,grant)]);
    }
    if (!await hasSchema(db)) return path.endsWith('/pending') && method==='GET' ? json({pending:null}) : json({error:message,code:'expired_registration'},400);
    const token=readCookie(req,joinCookie);
    if (path.endsWith('/pending') && method==='GET') {
      const pending=token?await db.prepare('SELECT provider,email,name FROM auth_join_grants WHERE token_hash=? AND expires_at>?').bind(await digest(token),Date.now()).first():null;
      return json({pending});
    }
    if (path.endsWith('/cancel') && method==='POST') {
      if (token) await db.prepare('DELETE FROM auth_join_grants WHERE token_hash=?').bind(await digest(token)).run();
      return json({cancelled:true},200,[cookie(joinCookie,'')]);
    }
    if (path.endsWith('/complete') && method==='POST') {
      const values=await body(req),name=values.name,reason=values.reason??'';
      if (typeof name!=='string'||name.trim().length<2||name.length>120||typeof reason!=='string'||reason.length>1000||/[\u0000]/.test(name+reason)) fail('invalid_fields');
      if (!token) fail('expired_registration');
      const pending=await db.prepare('SELECT * FROM auth_join_grants WHERE token_hash=? AND expires_at>?').bind(await digest(token),Date.now()).first();
      if (!pending || !enabled[pending.provider]) fail('expired_registration');
      await rate(db,'social-join',req.headers.get('CF-Connecting-IP')||'unknown',5);
      const grant=await db.prepare('DELETE FROM auth_join_grants WHERE token_hash=? AND expires_at>? RETURNING *').bind(await digest(token),Date.now()).first();
      if (!grant) fail('expired_registration');
      const id=crypto.randomUUID(),now=new Date().toISOString();
      const result=await db.batch([
        db.prepare("INSERT INTO membership_requests(id,name,email,password_hash,reason,status,created_at) SELECT ?,?,?,'',?,'pending',? WHERE NOT EXISTS(SELECT 1 FROM users WHERE email=?) AND NOT EXISTS(SELECT 1 FROM membership_requests WHERE email=? AND status='pending') AND NOT EXISTS(SELECT 1 FROM auth_identities WHERE provider=? AND subject=?) AND NOT EXISTS(SELECT 1 FROM auth_membership_links l JOIN membership_requests r ON r.id=l.request_id WHERE l.provider=? AND l.subject=? AND r.status='pending')").bind(id,name.trim(),grant.email,reason.trim(),now,grant.email,grant.email,grant.provider,grant.subject,grant.provider,grant.subject),
        db.prepare('INSERT INTO auth_membership_links(id,provider,subject,request_id,created_at) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM membership_requests WHERE id=?)').bind(crypto.randomUUID(),grant.provider,grant.subject,id,now,id)
      ]);
      if (!result[0].meta.changes) fail('account_conflict',409);
      return json({status:'pending',message:'Yêu cầu đã được gửi. Vui lòng chờ Ban quản trị xét duyệt.'},201,[cookie(joinCookie,'')]);
    }
    fail('method_not_allowed',405);
  }
  return {async fetch(req,env,ctx) {
    try { return await handle(req,env,ctx); } catch (error) {
      // Never log OAuth codes, tokens, provider bodies, email addresses or private keys.
      if (/^\/api\/auth\/social\/(google|apple)\/callback$/.test(new URL(req.url).pathname)) return redirect(error.code==='email_unverified'?'email_unverified':'failed');
      return json({error:message,code:error instanceof AuthError?error.code:'unavailable'},error instanceof AuthError?error.status:503);
    }
  }};
}
export default createSocialWorker();
