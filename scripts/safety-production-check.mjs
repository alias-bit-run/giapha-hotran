import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
const origin='https://giapha-hotran.hotran.workers.dev';
const artifact='safety-artifacts/production-readonly.json';
mkdirSync('safety-artifacts',{recursive:true});
// Never authenticate, submit forms, or send mutation requests to production.
const get=path=>fetch(new URL(path,origin),{method:'GET',headers:{'Cache-Control':'no-cache'},redirect:'error',signal:AbortSignal.timeout(10000)});
let last='';
for(let attempt=0;attempt<30;attempt++){
 try{
  const health=await get('/api/health');assert.equal(health.status,200);const state=await health.json();assert.equal(state.status,'ok');assert.equal(state.safetyEdition,'safety-v1');
  const denied={};for(const path of ['/api/family','/api/admin/safety/status','/api/admin/safety/quality','/api/admin/safety/trash','/api/admin/safety/history','/api/admin/contact-messages']){const response=await get(path);assert.equal(response.status,401,path);denied[path]=response.status;}
  const root=await get('/?safety-check='+encodeURIComponent(process.env.GITHUB_SHA||'manual'));assert.equal(root.status,200);const html=await root.text();
  const script=html.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1],css=html.match(/href="(\/assets\/index-[^"]+\.css)"/)?.[1];assert.ok(script);assert.ok(css);
  const bundleResponse=await get(script);assert.equal(bundleResponse.status,200);const bundle=await bundleResponse.text();for(const marker of ['giapha-encrypted-v1','/api/admin/safety','recordVersion'])assert.ok(bundle.includes(marker),'Missing deployed safety marker: '+marker);
  const stylesResponse=await get(css);assert.equal(stylesResponse.status,200);assert.ok((await stylesResponse.text()).includes('.safety-center'));
  const result={passed:true,checkedAt:new Date().toISOString(),commit:process.env.GITHUB_SHA,edition:state.safetyEdition,health:200,denied,safetyFrontendPresent:true,productionWrites:false,authenticatedProductionActionsTested:false};writeFileSync(artifact,JSON.stringify(result,null,2));console.log(JSON.stringify(result));process.exit(0);
 }catch(e){last=String(e.message);await new Promise(resolve=>setTimeout(resolve,5000));}
}
writeFileSync(artifact,JSON.stringify({passed:false,error:last,productionWrites:false},null,2));throw Error('Safety production verification failed: '+last);
