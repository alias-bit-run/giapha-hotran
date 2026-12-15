import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {planLegacyV2,stageLegacyV2,proposeV2} from './relationships-v2-store.mjs';
import {siteSnapshot} from '../safety-store.mjs';

const schema=readFileSync(new URL('./genealogy-v2-schema.sql',import.meta.url),'utf8');
const actor={environment:'isolated-staging',actorId:'ci:isolated-admin'};
function fixture(demo=false){
 const sqlite=new DatabaseSync(':memory:');
 if(demo)sqlite.exec(readFileSync(new URL('../demo-d1.sql',import.meta.url),'utf8'));
 else sqlite.exec("CREATE TABLE people(id TEXT PRIMARY KEY,name TEXT NOT NULL,spouse_id TEXT NOT NULL DEFAULT '',parent_ids TEXT NOT NULL DEFAULT '[]'); CREATE TABLE safety_trash(person_id TEXT PRIMARY KEY)");
 // The real v2 schema runs only after Safety Center initialization.
 sqlite.exec("CREATE TABLE IF NOT EXISTS safety_context(id INTEGER PRIMARY KEY CHECK(id=1),actor_id TEXT NOT NULL DEFAULT '',actor_name TEXT NOT NULL DEFAULT '',mode TEXT NOT NULL DEFAULT 'edit')");
 sqlite.exec('PRAGMA foreign_keys=ON');
 sqlite.exec(schema);
 function prepared(sql,vals=[]){
  const exec=(operation)=>{const s=sqlite.prepare(sql);return operation==='run'?{meta:{changes:Number(s.run(...vals).changes)}}:
   operation==='all'?{results:s.all(...vals)}:(s.get(...vals)||null);};
  return {bind(...args){return prepared(sql,args);},async run(){return exec('run');},async all(){return exec('all');},async first(){return exec('first');}};
 }
 const db={
  prepare:sql=>prepared(sql),
  async batch(ops){
   sqlite.exec('BEGIN');
   try{const results=[];for(const op of ops)results.push(await op.run());sqlite.exec('COMMIT');return results;}
   catch(e){sqlite.exec('ROLLBACK');throw e;}
  }
 };
 const rows=table=>sqlite.prepare('SELECT * FROM '+table+' ORDER BY 1').all().map(x=>({...x}));
 const count=table=>sqlite.prepare('SELECT count(*) n FROM '+table).get().n;
 return {sqlite,db,rows,count,close:()=>sqlite.close()};
}
function put(f,id,spouse='',parents=[]){
 f.sqlite.prepare('INSERT INTO people(id,name,spouse_id,parent_ids) VALUES(?,?,?,?)').run(id,'Synthetic '+id,spouse,JSON.stringify(parents));
}
const demoPeople=f=>f.sqlite.prepare('SELECT * FROM people ORDER BY id').all().map(x=>({...x}));

test('staging-only schema creates relation and audit tables, without touching the source',()=>{
 const f=fixture();put(f,'p1');put(f,'p2');
 const original=f.rows('people');f.sqlite.exec(schema);
 assert.deepEqual(f.rows('people'),original);
 assert.equal(f.count('genealogy_v2_partnerships'),0);
 assert.equal(f.count('genealogy_v2_parent_sets'),0);
 assert.equal(f.count('genealogy_v2_change_log'),0);
 assert.equal(f.sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
 f.close();
});

test('legacy plan groups each child by explicit known parents; never guesses biology',()=>{
 const source=[
  {id:'a',spouse_id:'b',parent_ids:'[]'},
  {id:'b',spouse_id:'a',parent_ids:'[]'},
  {id:'c',spouse_id:'a',parent_ids:'[]'},
  {id:'d',parent_ids:'["a","b"]'},
  {id:'e',parent_ids:'["c","a"]'},
  {id:'f',parent_ids:'["missing","a"]'}
 ];
 const before=JSON.stringify(source);
 const report=planLegacyV2(source);
 assert.deepEqual(source,JSON.parse(before));
 assert.equal(report.changesToPeople,0);assert.equal(report.readOnly,true);
 assert.equal(report.summary.partnerships,2);
 assert.equal(report.summary.parentSets,2);
 assert.ok(report.parentSets.every(x=>x.kind==='unspecified'&&x.verification==='proposed'));
 assert.ok(report.warnings.some(x=>x.code==='missing_parent'));
 assert.ok(report.warnings.some(x=>x.code==='spouse_conflict'));
 assert.equal(report.parentSets.some(x=>x.childId==='f'),false);
});

test('actual isolated D1 transfer is idempotent and preserving legacy relationships and audit',async()=>{
 const f=fixture();
 put(f,'a','b');put(f,'b','a');put(f,'c','a');
 put(f,'d','',['a','b']);put(f,'e','',['a','c']);put(f,'f','',['missing','a']);
 const original=f.rows('people'),source=demoPeople(f);
 const result=await stageLegacyV2(f.db,source,actor);
 assert.equal(result.stagedRows,4);
 assert.equal(result.summary.parentSets,2);
 assert.equal(f.count('genealogy_v2_partnerships'),2);
 assert.equal(f.count('genealogy_v2_parent_sets'),2);
 assert.equal(f.count('genealogy_v2_change_log'),4);
 const second=await stageLegacyV2(f.db,source,actor);
 assert.equal(second.stagedRows,0);assert.equal(second.alreadyPresent,4);
 assert.equal(f.count('genealogy_v2_change_log'),4,'repeat import must not add audit noise');
 assert.deepEqual(f.rows('people'),original,'legacy records must not change');
 assert.equal(f.sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
 f.close();
});

test('legacy backfill fails closed when data is incomplete or not isolated',async()=>{
 const f=fixture();put(f,'a');put(f,'b');
 const people=demoPeople(f);const before=f.rows('people');
 await assert.rejects(()=>stageLegacyV2(f.db,people,{...actor,environment:'production'}),/BLOCK/);
 await assert.rejects(()=>stageLegacyV2(f.db,people.slice(0,1),actor),/stale or incomplete/);
 await assert.rejects(()=>stageLegacyV2(f.db,[...people,people[0]],actor),/stale or incomplete/);
 assert.equal(f.count('genealogy_v2_change_log'),0);
 assert.deepEqual(f.rows('people'),before);
 f.close();
});

test('staging proposals support two spouses and children from different parent pairs',async()=>{
 const f=fixture();for(const id of ['ancestor','spouse1','spouse2','child1','child2'])put(f,id);
 const p1=await proposeV2(f.db,{type:'partnership',personA:'spouse1',personB:'ancestor',source:'Document A'},actor);
 const p2=await proposeV2(f.db,{type:'partnership',personA:'ancestor',personB:'spouse2',source:'Document B'},actor);
 assert.notEqual(p1.id,p2.id);
 await proposeV2(f.db,{type:'parent_set',childId:'child1',parentA:'ancestor',parentB:'spouse1',kind:'biological',source:'Birth certificate 1'},actor);
 await proposeV2(f.db,{type:'parent_set',childId:'child2',parentA:'spouse2',parentB:'ancestor',kind:'biological',source:'Birth certificate 2'},actor);
 assert.equal(f.count('genealogy_v2_partnerships'),2);
 assert.equal(f.count('genealogy_v2_parent_sets'),2);
 assert.equal(f.count('genealogy_v2_change_log'),4);
 assert.ok(f.rows('genealogy_v2_partnerships').every(x=>x.person_a<x.person_b&&x.verification==='proposed'));
 assert.ok(f.rows('genealogy_v2_parent_sets').every(x=>x.parent_a<x.parent_b&&x.verification==='proposed'));
 f.close();
});

test('adoptive and guardian sets coexist with unknown other parent without invented IDs',async()=>{
 const f=fixture();for(const id of ['birthParent','adoptiveParent','guardian','child'])put(f,id);
 await proposeV2(f.db,{type:'parent_set',childId:'child',parentA:'birthParent',kind:'biological',source:'Archive X'},actor);
 await proposeV2(f.db,{type:'parent_set',childId:'child',parentA:'adoptiveParent',kind:'adoptive',source:'Archive Y'},actor);
 await proposeV2(f.db,{type:'parent_set',childId:'child',parentA:'guardian',kind:'guardian',source:'Archive Z'},actor);
 assert.equal(f.count('genealogy_v2_parent_sets'),3);
 assert.equal(f.rows('genealogy_v2_parent_sets').filter(r=>r.parent_b!==null).length,0);
 assert.equal(f.count('people'),4,'no placeholder people should be generated');
 f.close();
});

test('proposal must have evidence, real people, no self-links or duplicate parent sets',async()=>{
 const f=fixture();for(const id of ['a','b','child'])put(f,id);
 const p={type:'parent_set',childId:'child',parentA:'a',kind:'biological',source:'Record X'};
 await assert.rejects(()=>proposeV2(f.db,{...p,source:''},actor),/source/);
 await assert.rejects(()=>proposeV2(f.db,{...p,parentA:'missing'},actor),/unknown/);
 await assert.rejects(()=>proposeV2(f.db,{...p,parentA:'child'},actor),/self/);
 await assert.rejects(()=>proposeV2(f.db,{...p,kind:'arbitrary'},actor),/invalid parent set/);
 await assert.rejects(()=>proposeV2(f.db,{type:'partnership',personA:'a',personB:'a',source:'X'},actor),/distinct/);
 await proposeV2(f.db,p,actor);
 await assert.rejects(()=>proposeV2(f.db,p,actor),/UNIQUE constraint/);
 f.sqlite.prepare('INSERT INTO safety_trash(person_id) VALUES(?)').run('b');
 await assert.rejects(()=>proposeV2(f.db,{type:'partnership',personA:'a',personB:'b',source:'Document'},actor),/recycle bin/);
 assert.equal(f.count('genealogy_v2_change_log'),1);
 f.close();
});

test('adoption/biological ancestry cycles are rejected, guardian cycles are not ancestry',async()=>{
 const f=fixture();for(const id of ['a','b','c'])put(f,id);
 const add=(parent,child,kind='biological')=>proposeV2(f.db,{type:'parent_set',childId:child,parentA:parent,kind,source:'For testing'},actor);
 await add('a','b');
 await add('b','c','adoptive');
 await assert.rejects(()=>add('c','a'),/cycle/);
 await add('c','a','guardian');
 assert.equal(f.count('genealogy_v2_parent_sets'),3);
 f.close();
});

test('real demo D1 fixture transfers without touching any existing people rows',async()=>{
 const f=fixture(true);
 const original=f.rows('people'), people=demoPeople(f),statuses=f.rows('users');
 const result=await stageLegacyV2(f.db,people,actor);
 assert.equal(result.summary.people,people.length);
 assert.equal(result.stagedRows,result.summary.partnerships+result.summary.parentSets);
 assert.equal(f.count('genealogy_v2_change_log'),result.stagedRows);
 assert.deepEqual(f.rows('people'),original);
 assert.deepEqual(f.rows('users'),statuses);
 assert.equal(f.sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
 const result2=await stageLegacyV2(f.db,people,actor);
 assert.equal(result2.stagedRows,0);
 assert.equal(f.count('genealogy_v2_change_log'),result.stagedRows);
 f.close();
});

test('current full backup fails closed if v2 tables exist, so schema must NOT reach production',async()=>{
 const f=fixture();put(f,'a');put(f,'b');
 await proposeV2(f.db,{type:'partnership',personA:'a',personB:'b',source:'Synthetic test proof'},actor);
 await assert.rejects(()=>siteSnapshot(f.db,{origin:'https://staging.invalid'}),/bảng dữ liệu chưa được hỗ trợ/);
 assert.equal(f.count('genealogy_v2_partnerships'),1);
 assert.equal(f.count('genealogy_v2_change_log'),1);
 f.close();
});
