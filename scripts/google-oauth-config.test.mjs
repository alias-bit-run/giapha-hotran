import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const config=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
test('public Worker OAuth origin is persisted across deployments',()=>{
 assert.equal(config.main,'cloudflare/twofactor-worker.mjs');
 const mfa=readFileSync(new URL('../cloudflare/twofactor-worker.mjs',import.meta.url),'utf8');
 assert.match(mfa,/import socialWorker from '\.\/social-worker\.mjs'/);
 assert.match(mfa,/export default createTwoFactorWorker/);
 assert.equal(config.name,'giapha-hotran');
 assert.equal(config.vars.SOCIAL_AUTH_ORIGIN,'https://giapha-hotran.hotran.workers.dev');
 assert.equal(new URL(config.vars.SOCIAL_AUTH_ORIGIN).origin,config.vars.SOCIAL_AUTH_ORIGIN);
});
test('OAuth credentials are never committed as public Wrangler variables',()=>{
 for(const key of ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','APPLE_PRIVATE_KEY']){
  assert.equal(Object.hasOwn(config.vars,key),false,key+' must be stored in Worker secrets, not Git');
 }
});
