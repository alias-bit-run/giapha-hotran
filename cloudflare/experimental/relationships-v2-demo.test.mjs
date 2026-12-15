import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {demoV2Enabled,demoV2Preview,upgradeDemoV2} from './relationships-v2-demo.mjs';
import {V2_SCHEMA_STATEMENTS} from './genealogy-v2-schema.mjs';
import {ensureSafetyBase,initializeSafety,monitoringReady,siteSnapshot,validateArchive} from '../safety-store.mjs';

const origin='https://giapha-hotran.hotran.workers.dev';
const actor={id:'synthetic-admin',name:'Synthetic Administrator'};
const config={APP_ENV:'demo',RELATIONSHIP_V2_DEMO_MODE:'enabled',RELATIONSHIP_V2_DEMO_ORIGIN:origin};
const demo=readFileSync(new URL('../demo-d1.sql',import.meta.url),'utf8');
function local() {
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(demo);sqlite.exec('PRAGMA foreign_keys=ON');
 function prepare(sql,bindings=[]) {
  const op=method=>{
   const stmt=sqlite.prepare(sql);
   if(method==='first')return stmt.get(...bindings)||null;
   if(method==='all')return {results:stmt.all(...bindings)};
   if(stmt.columns().length)return {results:stmt.all(...bindings),meta:{changes:0}};
   return {meta:{changes:Number(stmt.run(...bindings).changes)}};
  };
  return {bind(...values){return prepare(sql,values);},
   async first(){return op('first');},async all(){return op('all');},async run(){return op('run');}};
 }
 const db={prepare:sql=>prepare(sql),async batch(statements){
  sqlite.exec('BEGIN');
  try{const results=[];for(const op of statements)results.push(await op.run());sqlite.exec('COMMIT');return results;}
  catch(e){sqlite.exec('ROLLBACK');throw e;}
 }};
 const rows=table=>sqlite.prepare('SELECT * FROM '+table+' ORDER BY 1').all().map(x=>({...x}));
 const count=table=>sqlite.prepare('SELECT COUNT(*) n FROM '+table).get().n;
 const ready=async()=>{
  await ensureSafetyBase(db);
  for(let i=0;i<20;i++){if((await initializeSafety(db)).ready)return;}
  throw Error('Safety base initialization did not finish');
 };
 return {sqlite,db,rows,count,ready,close:()=>sqlite.close()};
}
test('demo activation is opt-in and tied to exact deployed origin',()=>{
 assert.equal(demoV2Enabled(config,origin),true);
 for(const [env,url] of [
  [{...config,APP_ENV:'production'},origin],
  [{...config,APP_ENV:'staging'},origin],
  [{...config,RELATIONSHIP_V2_DEMO_MODE:'disabled'},origin],
  [{...config,RELATIONSHIP_V2_DEMO_ORIGIN:'https://other.workers.dev'},origin],
  [{...config,RELATIONSHIP_V2_DEMO_ORIGIN:'https://giapha-hotran.other.workers.dev'},'https://giapha-hotran.other.workers.dev'],
  [config,'https://other.workers.dev'],
  [config,'http://giapha-hotran.hotran.workers.dev'],
  [config,origin+'/extra'],
  [{},origin]
 ])assert.equal(demoV2Enabled(env,url),false,url);
});
test('worker runtime schema is identical to checked-in SQL file except PRAGMA',()=>{
 const sql=readFileSync(new URL('./genealogy-v2-schema.sql',import.meta.url),'utf8');
 const trigger=[...sql.matchAll(/CREATE TRIGGER IF NOT EXISTS[\s\S]*?END;/g)].map(m=>m[0].trim());
 const plain=sql.replace(/CREATE TRIGGER IF NOT EXISTS[\s\S]*?END;/g,'')
  .replace(/^--.*$/gm,'').replace(/PRAGMA foreign_keys=ON;/,'').trim();
 const ddl=plain.split(';').map(x=>x.trim()).filter(Boolean).map(x=>x+';');
 assert.deepEqual([...ddl,...trigger],V2_SCHEMA_STATEMENTS);
 assert.equal(V2_SCHEMA_STATEMENTS.length,10);
});
test('admin-reviewed demo upgrade saves recovery checkpoint and only adds proposed v2 links',async()=>{
 const f=local();await f.ready();
 const before=f.rows('people'),users=f.rows('users'),sessions=f.rows('sessions');
 const preview=await demoV2Preview(f.db,origin);
 assert.equal(preview.schemaReady,false);
 assert.ok(preview.summary.partnerships>0);
 assert.ok(preview.summary.parentSets>0);
 assert.equal(preview.readOnly,true);
 assert.ok(preview.fingerprint.length===64);
 assert.equal(f.count('safety_restore_points'),0);
 const result=await upgradeDemoV2(f.db,actor,{
  confirm:'NANG CAP DU LIEU THU',revision:preview.revision,fingerprint:preview.fingerprint
 },origin);
 assert.equal(result.upgraded,true);assert.equal(result.checkpointCreated,true);
 assert.equal(result.legacyPeopleChanged,0);
 assert.equal(result.stagedRows,preview.summary.partnerships+preview.summary.parentSets);
 assert.equal(f.count('genealogy_v2_partnerships'),preview.summary.partnerships);
 assert.equal(f.count('genealogy_v2_parent_sets'),preview.summary.parentSets);
 assert.equal(f.count('genealogy_v2_change_log'),result.stagedRows);
 assert.deepEqual(f.rows('people'),before);
 assert.deepEqual(f.rows('users'),users);
 assert.deepEqual(f.rows('sessions'),sessions);
 assert.equal(f.count('safety_restore_points'),1);
 const point=f.sqlite.prepare('SELECT id FROM safety_restore_points').get();
 const parts=f.sqlite.prepare('SELECT payload FROM safety_restore_chunks WHERE point_id=? ORDER BY part').all(point.id);
 const checkpoint=JSON.parse(parts.map(p=>p.payload).join(''));
 assert.ok(Array.isArray(checkpoint.data.people));
 assert.equal(checkpoint.data.genealogy_v2_parent_sets,undefined);
 assert.equal(checkpoint.data.users,undefined);
 assert.equal(await monitoringReady(f.db),true);
 const archive=(await siteSnapshot(f.db,{origin,contentOnly:false})).backup;
 assert.ok(Array.isArray(archive.data.genealogy_v2_change_log));
 assert.equal((await validateArchive(archive)).legacy,false);
 assert.equal(f.sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
 // Replaying an interrupted backfill must be idempotent and not duplicate audit.
 const retryPreview=await demoV2Preview(f.db,origin);
 const retry=await upgradeDemoV2(f.db,actor,{
  confirm:'NANG CAP DU LIEU THU',revision:retryPreview.revision,fingerprint:retryPreview.fingerprint
 },origin);
 assert.equal(retry.stagedRows,0);assert.equal(retry.checkpointCreated,false);
 assert.equal(f.count('genealogy_v2_change_log'),result.stagedRows);
 assert.equal(f.count('safety_restore_points'),1);
 f.close();
});
test('stale snapshot and incorrect confirmation cannot mutate the demo database',async()=>{
 const f=local();await f.ready();
 const before=await demoV2Preview(f.db,origin);
 await assert.rejects(()=>upgradeDemoV2(f.db,actor,{...before,confirm:'NO'},origin),/CONFIRMATION_REQUIRED/);
 await assert.rejects(()=>upgradeDemoV2(f.db,actor,{
  confirm:'NANG CAP DU LIEU THU',revision:before.revision,fingerprint:'0'.repeat(64)
 },origin),/SNAPSHOT_CHANGED/);
 await assert.rejects(()=>upgradeDemoV2(f.db,actor,{
  confirm:'NANG CAP DU LIEU THU',revision:before.revision+1,fingerprint:before.fingerprint
 },origin),/SNAPSHOT_CHANGED/);
 assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name LIKE 'genealogy_v2_%'").get().n,0);
 assert.equal(f.count('safety_restore_points'),0);
 f.close();
});
