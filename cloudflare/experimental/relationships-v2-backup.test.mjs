import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {ensureSafetyBase,initializeSafety,monitoringReady,siteSnapshot,validateArchive,
 restoreStatements,contextOps,endContext,assertV2RestoreCompatibility,sha256,V2_CONTENT} from '../safety-store.mjs';
import {stageLegacyV2,proposeV2} from './relationships-v2-store.mjs';
const schema=readFileSync(new URL('./genealogy-v2-schema.sql',import.meta.url),'utf8');
const demo=readFileSync(new URL('../demo-d1.sql',import.meta.url),'utf8');
const actor={id:'isolated-admin',name:'Synthetic Admin',role:'admin'};
function local(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(demo);sqlite.exec('PRAGMA foreign_keys=ON');
 function prepared(sql,vals=[]){
  const run=(kind)=>{
   const s=sqlite.prepare(sql);
   if(kind==='all')return {results:s.all(...vals)};
   if(kind==='first')return s.get(...vals)||null;
   if(s.columns().length)return {results:s.all(...vals),meta:{changes:0}};
   return {meta:{changes:Number(s.run(...vals).changes)}};
  };
  return {bind(...args){return prepared(sql,args);},async run(){return run('run');},async all(){return run('all');},async first(){return run('first');}};
 }
 const db={prepare:sql=>prepared(sql),
  async batch(ops){
   sqlite.exec('BEGIN');
   try{const result=[];for(const op of ops)result.push(await op.run());sqlite.exec('COMMIT');return result;}
   catch(e){sqlite.exec('ROLLBACK');throw e;}
  }
 };
 const init=async()=>{for(let i=0;i<20;i++){const r=await initializeSafety(db);if(r.ready){assert.equal(await monitoringReady(db),true);return;}}throw Error('Safety base did not initialize.');};
 const rows=table=>sqlite.prepare('SELECT * FROM '+table+' ORDER BY 1').all().map(x=>({...x}));
 const count=table=>sqlite.prepare('SELECT COUNT(*) n FROM '+table).get().n;
 return {sqlite,db,init,rows,count,close:()=>sqlite.close()};
}
const archived=async (f,contentOnly=false)=>siteSnapshot(f.db,{origin:'https://isolated.test',contentOnly});
const recalc=async backup=>({...backup,sha256:await sha256(JSON.stringify(backup.data))});
test('old production-style D1 still passes safety monitoring and exports without v2 tables',async()=>{
 const f=local();
 await ensureSafetyBase(f.db);await f.init();
 const {backup}=await archived(f);
 assert.equal(backup.format,'giapha-site-v1');
 for(const name of [...V2_CONTENT,'genealogy_v2_change_log'])assert.equal(Object.hasOwn(backup.data,name),false);
 const checked=await validateArchive(backup);assert.equal(checked.legacy,false);
 assert.equal(assertV2RestoreCompatibility(checked.data,backup.data).sourceV2,false);
 f.close();
});

test('v2 full backup includes all relationship data and audit; content-only checkpoints preserve audit',async()=>{
 const f=local();await ensureSafetyBase(f.db);f.sqlite.exec(schema);await f.init();
 const beforePeople=f.rows('people'),source=beforePeople.map(p=>({...p}));
 const staged=await stageLegacyV2(f.db,source,{environment:'isolated-staging',actorId:'ci:isolated'});
 assert.ok(staged.stagedRows>0);
 const ids=beforePeople.slice(0,4).map(x=>x.id);
 await proposeV2(f.db,{type:'partnership',personA:ids[0],personB:ids[2],source:'Synthetic source document'}, {environment:'isolated-staging',actorId:'ci:isolated'}).catch(e=>{
  if(!/UNIQUE constraint/.test(String(e)))throw e;
 });
 const eventCount=f.count('genealogy_v2_change_log');
 const {backup}=await archived(f);
 for(const name of [...V2_CONTENT,'genealogy_v2_change_log'])assert.ok(Array.isArray(backup.data[name]),name);
 assert.equal(backup.data.genealogy_v2_change_log.length,eventCount);
 assert.equal(backup.data.genealogy_v2_partnerships.length,f.count('genealogy_v2_partnerships'));
 assert.equal(backup.data.genealogy_v2_parent_sets.length,f.count('genealogy_v2_parent_sets'));
 assert.ok(backup.data.genealogy_v2_parent_sets.some(r=>r.parent_b===null)||f.count('genealogy_v2_parent_sets')>0);
 const verified=await validateArchive(backup);
 assert.deepEqual(Object.keys(verified.data).filter(t=>t.startsWith('genealogy_v2_')).sort(),[...V2_CONTENT].sort());
 assert.equal(verified.preserved.includes('genealogy_v2_change_log'),true);
 const checkpoint=await archived(f,true);
 assert.ok(Array.isArray(checkpoint.backup.data.genealogy_v2_partnerships));
 assert.ok(Array.isArray(checkpoint.backup.data.genealogy_v2_parent_sets));
 assert.equal(Object.hasOwn(checkpoint.backup.data,'genealogy_v2_change_log'),false);
 assert.deepEqual(f.rows('people'),beforePeople);
 f.close();
});

test('v2 content-only restore preserves audit, legacy people, users and sessions',async()=>{
 const f=local();await ensureSafetyBase(f.db);f.sqlite.exec(schema);await f.init();
 const source=f.rows('people'),peopleBefore=JSON.stringify(source);
 await stageLegacyV2(f.db,source,{environment:'isolated-staging',actorId:'ci:isolated'});
 const beforeAudit=JSON.stringify(f.rows('genealogy_v2_change_log'));
 const beforePeople=JSON.stringify(f.rows('people'));
 const beforeUsers=JSON.stringify(f.rows('users'));
 const beforeSessions=JSON.stringify(f.rows('sessions'));
 const backup=(await archived(f,true)).backup;
 const verified=await validateArchive(backup);
 const beforePartnerCount=f.count('genealogy_v2_partnerships');
 const beforeParentCount=f.count('genealogy_v2_parent_sets');
 assert.equal(verified.data.genealogy_v2_partnerships.length,beforePartnerCount);
 assert.equal(verified.data.genealogy_v2_parent_sets.length,beforeParentCount);
 assertV2RestoreCompatibility(verified.data,backup.data);
 await f.db.batch([...contextOps(f.db,actor,'restore'),...restoreStatements(f.db,verified.data),endContext(f.db)]);
 assert.equal(JSON.stringify(f.rows('genealogy_v2_change_log')),beforeAudit,'restore must not write false audit entries');
 assert.equal(JSON.stringify(f.rows('people')),beforePeople,'preserve person identities and data');
 assert.equal(JSON.stringify(f.rows('users')),beforeUsers,'content-only restore keeps users');
 assert.equal(JSON.stringify(f.rows('sessions')),beforeSessions,'content-only restore keeps sessions');
 assert.equal(f.count('genealogy_v2_partnerships'),beforePartnerCount);
 assert.equal(f.count('genealogy_v2_parent_sets'),beforeParentCount);
 assert.equal(f.sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
 assert.equal(JSON.stringify(source),peopleBefore);
 f.close();
});

test('reject old backups missing active v2 relationships and reject v2 archive on unmigrated destination',async()=>{
 const f=local();await ensureSafetyBase(f.db);await f.init();
 const oldBackup=(await archived(f)).backup;
 f.sqlite.exec(schema);await f.init();
 await stageLegacyV2(f.db,f.rows('people'),{environment:'isolated-staging',actorId:'ci:isolated'});
 const modern=(await archived(f,true)).backup;
 assert.throws(()=>assertV2RestoreCompatibility(oldBackup.data,modern.data),/Bản sao cũ thiếu quan hệ v2/);
 assert.throws(()=>assertV2RestoreCompatibility(modern.data,oldBackup.data),/chưa được chuẩn bị/);
 assert.equal(assertV2RestoreCompatibility(modern.data,modern.data).sourceV2,true);
 f.close();
});

test('tampered v2 archives fail validation before any restore writes',async()=>{
 const f=local();await ensureSafetyBase(f.db);f.sqlite.exec(schema);await f.init();
 await stageLegacyV2(f.db,f.rows('people'),{environment:'isolated-staging',actorId:'ci:isolated'});
 const base=(await archived(f)).backup;
 const drop=structuredClone(base);delete drop.data.genealogy_v2_parent_sets;
 await assert.rejects(async()=>validateArchive(await recalc(drop)),/thiếu một phần quan hệ/);
 const swaps=structuredClone(base);swaps.data.genealogy_v2_partnerships[0].person_a='missing-person';
 await assert.rejects(async()=>validateArchive(await recalc(swaps)),/phối ngẫu v2/);
 const bad=structuredClone(base);bad.data.genealogy_v2_parent_sets[0].parent_b=bad.data.genealogy_v2_parent_sets[0].child_id;
 await assert.rejects(async()=>validateArchive(await recalc(bad)),/Nhóm cha mẹ v2/);
 const rev=structuredClone(base);rev.data.genealogy_v2_partnerships[0].revision=-1;
 await assert.rejects(async()=>validateArchive(await recalc(rev)),/Giá trị số không hợp lệ/);
 assert.equal(f.count('genealogy_v2_parent_sets'),base.data.genealogy_v2_parent_sets.length);
 f.close();
});
