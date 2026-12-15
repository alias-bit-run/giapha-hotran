import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {buildStagingConfig,validateStagingOrigin} from './prepare-staging-config.mjs';
import {verifyStagingIsolation} from './staging-preflight.mjs';

const production=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
const template=JSON.parse(readFileSync(new URL('../wrangler.staging.example.jsonc',import.meta.url),'utf8'));
const origin='https://giapha-hotran-staging.example.test';
const id='22222222-2222-4222-8222-222222222222';
test('generates explicit staging-only worker using a distinct D1 and HTTPS origin',()=>{
 const config=buildStagingConfig(production,template,{databaseId:id,origin});
 assert.equal(config.d1_databases[0].database_id,id);
 assert.equal(config.vars.APP_ENV,'staging');
 assert.equal(config.vars.RELATIONSHIP_V2_STAGING_ORIGIN,origin);
 assert.equal(config.vars.RELATIONSHIP_V2_STAGE,'enabled');
 assert.equal(config.workers_dev,true);
 assert.equal(config.routes,undefined);
 assert.equal(verifyStagingIsolation(production,config).ready,true);
 assert.equal(production.d1_databases[0].database_id!=='',true);
 assert.equal(template.d1_databases[0].database_id,'REPLACE_WITH_STAGING_D1_UUID');
});
test('rejects production D1, placeholders, invalid URLs and reused production routes',()=>{
 for(const badId of ['REPLACE_WITH_STAGING_D1_UUID',production.d1_databases[0].database_id,'','not-uuid']){
  assert.throws(()=>buildStagingConfig(production,template,{databaseId:badId,origin}),/BLOCK/);
 }
 for(const badOrigin of ['http://giapha-hotran-staging.example.test','https://family.example.test',
  'https://staging.example.test/other','https://staging.example.test?x=1','javascript:alert(1)','']) {
  assert.equal(validateStagingOrigin(badOrigin),false);
  assert.throws(()=>buildStagingConfig(production,template,{databaseId:id,origin:badOrigin}),/BLOCK/);
 }
 assert.throws(()=>buildStagingConfig(production,{...template,route:'family.example.test/*'},{databaseId:id,origin}),/production routes/);
 assert.throws(()=>buildStagingConfig(production,{...template,workers_dev:false},{databaseId:id,origin}),/standalone/);
});
test('does not inherit production vars, secrets or routes',()=>{
 const config=buildStagingConfig({...production,vars:{SECRET:'do-not-copy'},routes:['prod.example.test/*']},template,{databaseId:id,origin});
 assert.equal(config.vars.SECRET,undefined);assert.equal(config.routes,undefined);
});
test('CLI fails without isolated D1 credentials and never overwrites production config',()=>{
 const dir=mkdtempSync(join(tmpdir(),'gia-pha-stage-'));
 try{
  const target=join(dir,'wrangler.staging.generated.jsonc'),run=(env)=>spawnSync(process.execPath,
   ['scripts/prepare-staging-config.mjs','wrangler.jsonc','wrangler.staging.example.jsonc',target],
   {encoding:'utf8',env:{...process.env,...env}});
  const failed=run({CF_STAGING_D1_ID:'REPLACE_WITH_STAGING_D1_UUID',CF_STAGING_ORIGIN:origin});
  assert.equal(failed.status,2);assert.equal(existsSync(target),false);
  const ok=run({CF_STAGING_D1_ID:id,CF_STAGING_ORIGIN:origin});
  assert.equal(ok.status,0,ok.stderr);
  const generated=JSON.parse(readFileSync(target,'utf8'));
  assert.equal(generated.d1_databases[0].database_id,id);
  assert.equal(generated.vars.RELATIONSHIP_V2_STAGING_ORIGIN,origin);
  assert.equal(verifyStagingIsolation(production,generated).ready,true);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
