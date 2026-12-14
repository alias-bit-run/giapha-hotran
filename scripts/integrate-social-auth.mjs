import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const path='apps/web/src/main.jsx';let source=readFileSync(path,'utf8');
function replace(old,value) {assert.equal(source.split(old).length,2,'Unique integration anchor: '+old.slice(0,80));source=source.replace(old,value);}
if(!source.includes('// Social membership integration v1')) {
 replace('import { PublicNavigation, MemberQuickNavigation } from "./HeritageNavigation.jsx";', 'import { PublicNavigation, MemberQuickNavigation } from "./HeritageNavigation.jsx";\n// Social membership integration v1\nimport { SocialRegistration, SocialAuthButtons, SocialReturnNotice, socialInitialSection } from "./SocialRegistration.jsx";');
 const start=source.indexOf('function PublicSite(');assert.ok(start>0);
 const before=source.slice(0,start);let pub=source.slice(start);
 const once=(old,value)=>{assert.equal(pub.split(old).length,2,'Unique public anchor: '+old.slice(0,80));pub=pub.replace(old,value);};
 once('const [section, setSection] = useState("Trang chủ");','const [section, setSection] = useState(() => onBack ? "Trang chủ" : socialInitialSection());');
 once('<main className="public-content">','<main className="public-content">\n      {!preview && <SocialReturnNotice />}');
 once('<form onSubmit={(event) => submit(event, onJoin)}>','<SocialRegistration preview={preview}><form onSubmit={(event) => submit(event, onJoin)}>');
 once('</form></section>}','</form></SocialRegistration></section>}');
 once('{isBootstrap && !bootstrapEnabled ?', '{!isBootstrap && <SocialAuthButtons intent="login" preview={preview} />}\n        {isBootstrap && !bootstrapEnabled ?');
 source=before+pub;
 replace('<small>{request.email}</small><p>{request.reason', '<small>{request.email}</small>{request.authProvider && request.authProvider !== "email" && <small>{request.authProvider === "google" ? "Xác thực Google" : "Xác thực Apple"}</small>}<p>{request.reason');
 writeFileSync(path,source);
}
if (!source.includes('auth.user.passwordEnabled !== false')) {
 const old='<button className="sidebar-password" onClick={() => setModal({ type: "password" })}><Icon>key</Icon> Đổi mật khẩu</button>';
 replace(old,'{auth.user.passwordEnabled !== false && '+old+'}');writeFileSync(path,source);
}
const toolbar='apps/web/src/ToolbarControls.jsx';let controls=readFileSync(toolbar,'utf8');
if(!controls.includes('user?.passwordEnabled !== false')) {
 const old='<button ref={firstAction} type="button" disabled={busy} onClick={changePassword}>Đổi mật khẩu</button>';
 assert.ok(controls.includes(old));controls=controls.replace(old,'{user?.passwordEnabled !== false ? '+old+' : <small>Đăng nhập bằng Google / Apple; không dùng mật khẩu website.</small>}');
 controls=controls.replace('<button type="button" className="toolbar-sign-out"','<button ref={user?.passwordEnabled === false ? firstAction : undefined} type="button" className="toolbar-sign-out"');writeFileSync(toolbar,controls);
}
const configPath='wrangler.jsonc',config=JSON.parse(readFileSync(configPath,'utf8'));
assert.ok(['cloudflare/safety-worker.mjs','cloudflare/social-worker.mjs'].includes(config.main));
config.main='cloudflare/social-worker.mjs';writeFileSync(configPath,JSON.stringify(config)+'\n');
const store='cloudflare/safety-store.mjs';let safety=readFileSync(store,'utf8');
if(!safety.includes('// Social identity backup preservation v1')) {
 const old=" users:'id name email password_hash role status created_at must_change_password last_login_at', membership_requests:'id name email password_hash reason status created_at',";
 assert.ok(safety.includes(old));safety=safety.replace(old,old+"\n auth_identities:'id provider subject user_id created_at', auth_membership_links:'id provider subject request_id created_at',");
 safety=safety.replace("export const PRESERVED = ['users',", "export const PRESERVED = ['auth_identities','auth_membership_links','users',");
 safety=safety.replace("const INTERNAL = new Set(['sessions',", "const INTERNAL = new Set(['auth_flows','auth_join_grants','sessions',");
 writeFileSync(store,'// Social identity backup preservation v1\n'+safety);
}
console.log('Social registration integrated. No database or remote commands.');
