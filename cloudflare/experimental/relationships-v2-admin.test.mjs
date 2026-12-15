import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { ensureSafetyBase,initializeSafety,siteSnapshot,validateArchive } from '../safety-store.mjs';
import { stagingV2Enabled,relationshipSchemaReady,listRelationshipV2,
 personRelationshipsV2,planStagingImport,proposeStagingRelationshipV2,reviewRelationshipV2 } from './relationships-v2-api.mjs';

const demo=readFileSync(new URL('../demo-d1.sql',import.meta.url),'utf8');
const schema=readFileSync(new URL('./genealogy-v2-schema.sql',import.meta.url),'utf8');
const admin={id:'ci-admin',name:'Synthetic Administrator'};
const goodEnv={APP_ENV:'staging',RELATIONSHIP_V2_STAGE:'enabled',
 RELATIONSHIP_V2_STAGING_ORIGIN:'https://giapha-hotran-staging.example.test'};
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(demo);
 sqlite.exec('PRAGMA foreign_keys=ON');
 function prepared(sql,args=[]){
  const exec=type=>{
   const stmt=sqlite.prepare(sql);
   if(type==='first')return stmt.get(...args)||null;
   if(type==='all')return {results:stmt.all(...args)};
   if(stmt.columns().length)return {results:stmt.all(...args),meta:{changes:0}};
   return {meta:{changes:Number(stmt.run(...args).changes)}};
  };
  return {bind(...values){return prepared(sql,values);},async first(){return exec('first');},async all(){return exec('all');},async run(){return exec('run');}};
 }
 const db={prepare:sql=>prepared(sql),async batch(ops){
  sqlite.exec('BEGIN');
  try{const results=[];for(const op of ops)results.push(await op.run());sqlite.exec('COMMIT');return results;}
  catch(error){sqlite.exec('ROLLBACK');throw error;}
 }};
 const get=sql=>sqlite.prepare(sql).all().map(x=>({...x}));
 const initialize=async()=>{
  await ensureSafetyBase(db);sqlite.exec(schema);
  for(let i=0;i<20;i++)if((await initializeSafety(db)).ready)return;
  throw Error('Missing revision triggers');
 };
 return {sqlite,db,initialize,get,close:()=>sqlite.close()};
}

test('staging switch requires dedicated explicit HTTPS origin with staging hostname',()=>{
 const good=goodEnv.RELATIONSHIP_V2_STAGING_ORIGIN;
 assert.equal(stagingV2Enabled(goodEnv,good),true);
 for(const altered of [
  [{...goodEnv,APP_ENV:'production'},good],
  [{...goodEnv,RELATIONSHIP_V2_STAGE:'disabled'},good],
  [{...goodEnv,RELATIONSHIP_V2_STAGING_ORIGIN:'https://giapha-hotran.example.test'},good],
  [{...goodEnv,RELATIONSHIP_V2_STAGING_ORIGIN:'https://giapha-hotran.example.test'},'https://giapha-hotran.example.test'],
  [{...goodEnv,RELATIONSHIP_V2_STAGING_ORIGIN:'http://giapha-hotran-staging.example.test'},'http://giapha-hotran-staging.example.test'],
  [{...goodEnv,RELATIONSHIP_V2_STAGING_ORIGIN:'https://fake-staging.example.test'},'https://giapha-hotran-staging.example.test'],
  [{},good]
 ])assert.equal(stagingV2Enabled(...altered),false,JSON.stringify(altered));
});
test('relationship admin status and read-only migration preview require schema',async()=>{
 const f=fixture();
 assert.equal(await relationshipSchemaReady(f.db),false);
 await f.initialize();
 assert.equal(await relationshipSchemaReady(f.db),true);
 const preview=await planStagingImport(f.db);
 assert.equal(preview.readOnly,true);
 assert.equal(preview.changesToPeople,0);
 const list=await listRelationshipV2(f.db);
 assert.equal(list.summary.partnerships,0);assert.equal(list.summary.parentSets,0);
 assert.equal(list.staging,true);
 f.close();
});
test('multiple spouses with separate children and adoptive/guardian links can be proposed and explored',async()=>{
 const f=fixture();await f.initialize();
 const people=f.get('SELECT id FROM people ORDER BY id').map(x=>x.id);
 assert.ok(people.length>=5,'fixture needs five IDs');
 const [a,b,c,d,e]=people;
 const before=JSON.stringify(f.get('SELECT * FROM people ORDER BY id'));
 const create=body=>proposeStagingRelationshipV2(f.db,admin,body);
 const partner1=await create({type:'partnership',personA:a,personB:b,source:'Synthetic marriage record 1'});
 const partner2=await create({type:'partnership',personA:a,personB:c,source:'Synthetic marriage record 2'});
 assert.notEqual(partner1.id,partner2.id);
 await create({type:'parent_set',childId:d,parentA:a,parentB:b,kind:'biological',source:'Synthetic birth certificate'});
 await create({type:'parent_set',childId:e,parentA:a,parentB:c,kind:'adoptive',source:'Synthetic adoption record'});
 await create({type:'parent_set',childId:d,parentA:c,parentB:null,kind:'guardian',source:'Synthetic guardianship note'});
 const state=await listRelationshipV2(f.db);
 assert.equal(state.summary.partnerships,2);
 assert.equal(state.summary.parentSets,3);
 assert.equal(state.summary.pendingPartnerships,2);
 assert.equal(state.summary.pendingParentSets,3);
 const focused=await personRelationshipsV2(f.db,a);
 assert.equal(focused.partnerships.length,2);
 assert.equal(focused.parentSets.length,2);
 const child=await personRelationshipsV2(f.db,d);
 assert.equal(child.partnerships.length,0);
 assert.equal(child.parentSets.length,2);
 assert.equal(f.get('SELECT * FROM genealogy_v2_change_log').length,5);
 assert.equal(JSON.stringify(f.get('SELECT * FROM people ORDER BY id')),before);
 assert.equal(f.sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
 f.close();
});
test('review requires evidence and expected revision; status and audit update together',async()=>{
 const f=fixture();await f.initialize();
 const [a,b]=f.get('SELECT id FROM people ORDER BY id LIMIT 2').map(x=>x.id);
 const proposal=await proposeStagingRelationshipV2(f.db,admin,{type:'partnership',personA:a,personB:b,source:'Initial family account'});
 await assert.rejects(()=>reviewRelationshipV2(f.db,admin,{type:'partnership',id:proposal.id,revision:1,verification:'confirmed',reviewSource:''}),/INVALID_REVIEW/);
 await assert.rejects(()=>reviewRelationshipV2(f.db,admin,{type:'partnership',id:proposal.id,revision:0,verification:'confirmed',reviewSource:'Independent document'}),/INVALID_REVIEW/);
 const saved=await reviewRelationshipV2(f.db,admin,{type:'partnership',id:proposal.id,revision:1,verification:'confirmed',reviewSource:'Independent document'});
 assert.equal(saved.verification,'confirmed');assert.equal(saved.revision,2);
 const current=f.sqlite.prepare('SELECT * FROM genealogy_v2_partnerships WHERE id=?').get(proposal.id);
 assert.equal(current.revision,2);assert.equal(current.source,'Independent document');
 const logs=f.sqlite.prepare('SELECT * FROM genealogy_v2_change_log ORDER BY created_at,id').all();
 assert.equal(logs.length,2);
 const updated=logs.find(r=>r.action==='confirm');
 assert.ok(updated);assert.equal(JSON.parse(updated.before_json).source,'Initial family account');
 assert.equal(JSON.parse(updated.after_json).reviewSource,'Independent document');
 await assert.rejects(()=>reviewRelationshipV2(f.db,admin,{type:'partnership',id:proposal.id,revision:1,verification:'disputed',reviewSource:'Other account'}),/STALE_REVIEW/);
 assert.equal(f.get('SELECT * FROM genealogy_v2_change_log').length,2);
 const {backup}=await siteSnapshot(f.db,{origin:'https://isolated.test'});
 assert.equal((await validateArchive(backup)).legacy,false);
 f.close();
});
test('a contested parent set is audited and cannot be confirmed twice or deleted',async()=>{
 const f=fixture();await f.initialize();
 const [a,b]=f.get('SELECT id FROM people ORDER BY id LIMIT 2').map(x=>x.id);
 const proposal=await proposeStagingRelationshipV2(f.db,admin,{type:'parent_set',childId:b,parentA:a,kind:'unspecified',source:'Incomplete historical account'});
 const result=await reviewRelationshipV2(f.db,admin,{type:'parent_set',id:proposal.id,revision:1,verification:'disputed',reviewSource:'Another witness disagreed'});
 assert.equal(result.verification,'disputed');
 assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM genealogy_v2_parent_sets').get().n,1);
 assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM genealogy_v2_change_log').get().n,2);
 await assert.rejects(()=>reviewRelationshipV2(f.db,admin,{type:'parent_set',id:proposal.id,revision:2,verification:'confirmed',reviewSource:'Override without fresh proposal'}),/STALE_REVIEW/);
 f.close();
});
test('proposals reject fabricated people, missing evidence, duplicate ties and invalid types',async()=>{
 const f=fixture();await f.initialize();
 const [a,b]=f.get('SELECT id FROM people ORDER BY id LIMIT 2').map(x=>x.id);
 const create=body=>proposeStagingRelationshipV2(f.db,admin,body);
 await assert.rejects(()=>create({type:'partnership',personA:a,personB:'nonexistent',source:'Paper record'}),/INVALID_PROPOSAL/);
 await assert.rejects(()=>create({type:'partnership',personA:a,personB:b,source:''}),/INVALID_PROPOSAL/);
 await assert.rejects(()=>create({type:'unsupported',personA:a,personB:b,source:'Record'}),/INVALID_PROPOSAL/);
 await create({type:'partnership',personA:a,personB:b,source:'First source'});
 await assert.rejects(()=>create({type:'partnership',personA:b,personB:a,source:'Second source'}),/DUPLICATE_RELATIONSHIP/);
 await assert.rejects(()=>personRelationshipsV2(f.db,'unknown'),/NOT_FOUND/);
 assert.equal(f.get('SELECT * FROM genealogy_v2_change_log').length,1);
 f.close();
});
