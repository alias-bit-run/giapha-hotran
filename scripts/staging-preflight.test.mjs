import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {verifyStagingIsolation} from './staging-preflight.mjs';

const prod=()=>({name:'giapha-hotran',main:'cloudflare/social-worker.mjs',
 d1_databases:[{binding:'DB',database_name:'giapha-hotran-db',database_id:'11111111-1111-4111-8111-111111111111'}]});
const stage=()=>({name:'giapha-hotran-staging',main:'cloudflare/social-worker.mjs',
 d1_databases:[{binding:'DB',database_name:'giapha-hotran-staging-db',database_id:'22222222-2222-4222-8222-222222222222'}]});
const rejection=(mutate,match)=>{
 const production=prod(),staging=stage();mutate(production,staging);
 const result=verifyStagingIsolation(production,staging);
 assert.equal(result.ready,false);
 assert.equal(result.writesPerformed,0);
 assert.match(result.problems.join(' '),match);
};
test('separate staging Worker and D1 are accepted without any data operations',()=>{
 const result=verifyStagingIsolation(prod(),stage());
 assert.deepEqual(result,{ready:true,checks:{workerSeparated:true,databaseSeparated:true,dbNameSeparated:true,routesSeparated:true,sameWorkerCode:true},problems:[],writesPerformed:0});
});
test('staging cannot point at the production D1 even with a different database name',()=>{
 rejection((p,s)=>{s.d1_databases[0].database_id=p.d1_databases[0].database_id;},/D1 production/);
});
test('staging cannot override the production Worker name or use an unmarked name',()=>{
 rejection((p,s)=>{s.name=p.name;},/cùng tên Worker/);
 rejection((p,s)=>{s.name='preview';},/chữ staging/);
});
test('each environment must have precisely one DB binding',()=>{
 rejection((p,s)=>{s.d1_databases=[];},/đúng một D1/);
 rejection((p,s)=>{s.d1_databases.push({...s.d1_databases[0]});},/đúng một D1/);
});
test('placeholder, invalid ID, or missing names fail closed',()=>{
 rejection((p,s)=>{s.d1_databases[0].database_id='REPLACE_WITH_STAGING_D1_UUID';},/Chưa có ID D1 staging/);
 rejection((p,s)=>{p.d1_databases[0].database_id='wrong';},/ID D1 production/);
 rejection((p,s)=>{s.d1_databases[0].database_name=p.d1_databases[0].database_name;},/chung tên cơ sở dữ liệu/);
});
test('same custom route is rejected and distinct routes pass',()=>{
 rejection((p,s)=>{p.routes=[{pattern:'family.example.com/*'}];s.route='family.example.com/*';},/route production/);
 const p=prod(),s=stage();p.routes=['family.example.com/*'];s.route='staging.example.com/*';
 assert.equal(verifyStagingIsolation(p,s).ready,true);
});
test('different Worker implementation cannot silently pass staging parity',()=>{
 rejection((p,s)=>{s.main='cloudflare/other-worker.mjs';},/cùng mã Worker/);
});
test('isolated CLI fixtures pass, a placeholder template fails with exit code 2',()=>{
 const dir=mkdtempSync(join(tmpdir(),'giapha-staging-preflight-'));
 try{
  const p=join(dir,'prod.json'),s=join(dir,'staging.json');
  writeFileSync(p,JSON.stringify(prod()));writeFileSync(s,JSON.stringify(stage()));
  const run=()=>spawnSync(process.execPath,['scripts/staging-preflight.mjs',p,s],{encoding:'utf8'});
  let result=run();assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/PASS/);
  const invalid=stage();invalid.d1_databases[0].database_id='REPLACE_WITH_STAGING_D1_UUID';
  writeFileSync(s,JSON.stringify(invalid));result=run();
  assert.equal(result.status,2);assert.match(result.stderr,/BLOCK/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
