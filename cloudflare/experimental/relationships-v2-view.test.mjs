import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {familyRelationsV2} from './relationships-v2-view.mjs';

function fixture(withSchema=true) {
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec('CREATE TABLE safety_trash(person_id TEXT PRIMARY KEY);');
 if(withSchema)sqlite.exec(
  "CREATE TABLE genealogy_v2_partnerships(id TEXT PRIMARY KEY, person_a TEXT, person_b TEXT,verification TEXT,source TEXT,created_at TEXT);"+
  "CREATE TABLE genealogy_v2_parent_sets(id TEXT PRIMARY KEY, child_id TEXT,parent_a TEXT,parent_b TEXT,kind TEXT,verification TEXT,source TEXT,created_at TEXT);"
 );
 const db={prepare:sql=>{
  let args=[];
  return {bind(...values){args=values;return this;},async all(){return {results:sqlite.prepare(sql).all(...args)};}};
 }};
 return {sqlite,db,close:()=>sqlite.close()};
}
test('existing database without v2 schema returns empty read-only projection',async()=>{
 const f=fixture(false);
 assert.deepEqual(await familyRelationsV2(f.db),{available:false,partnerships:[],parentSets:[],truncated:false});
 f.close();
});
test('members only see confirmed v2 links, without private source or proposed/disputed relations',async()=>{
 const f=fixture();
 const p=f.sqlite.prepare('INSERT INTO genealogy_v2_partnerships VALUES(?,?,?,?,?,?)');
 p.run('1','a','b','confirmed','Private document','2026-01-01');
 p.run('2','a','c','proposed','Unverified testimony','2026-01-02');
 p.run('3','a','d','disputed','Disputed record','2026-01-03');
 const s=f.sqlite.prepare('INSERT INTO genealogy_v2_parent_sets VALUES(?,?,?,?,?,?,?,?)');
 s.run('1','e','a','b','biological','confirmed','Birth record','2026-01-01');
 s.run('2','f','a','c','adoptive','proposed','Private proposal','2026-01-02');
 s.run('3','g','d',null,'guardian','disputed','Private dispute','2026-01-03');
 const member=await familyRelationsV2(f.db);
 assert.equal(member.available,true);assert.equal(member.visibility,'confirmed-only');
 assert.deepEqual(member.partnerships,[{personA:'a',personB:'b',verification:'confirmed'}]);
 assert.deepEqual(member.parentSets,[{childId:'e',parentA:'a',parentB:'b',kind:'biological',verification:'confirmed'}]);
 assert.ok(!JSON.stringify(member).includes('Private'));
 const admin=await familyRelationsV2(f.db,{isAdmin:true});
 assert.equal(admin.visibility,'admin-with-status');
 assert.equal(admin.partnerships.length,3);
 assert.equal(admin.parentSets.length,3);
 assert.ok(admin.partnerships.find(x=>x.verification==='proposed').source==='Unverified testimony');
 assert.equal(admin.parentSets.find(x=>x.kind==='guardian').parentB,null);
 f.close();
});
test('archived people and relationship references do not leak to family clients',async()=>{
 const f=fixture();
 f.sqlite.prepare('INSERT INTO safety_trash VALUES(?)').run('archive');
 const p=f.sqlite.prepare('INSERT INTO genealogy_v2_partnerships VALUES(?,?,?,?,?,?)');
 p.run('1','a','archive','confirmed','Secret','2026-01-01');
 p.run('2','a','b','confirmed','OK','2026-01-02');
 const s=f.sqlite.prepare('INSERT INTO genealogy_v2_parent_sets VALUES(?,?,?,?,?,?,?,?)');
 s.run('1','archive','a',null,'biological','confirmed','Hidden','2026-01-01');
 s.run('2','c','archive',null,'guardian','confirmed','Hidden','2026-01-01');
 s.run('3','c','a','b','adoptive','confirmed','OK','2026-01-02');
 for(const isAdmin of [false,true]){
  const result=await familyRelationsV2(f.db,{isAdmin});
  assert.equal(result.partnerships.length,1);
  assert.equal(result.parentSets.length,1);
  assert.equal(JSON.stringify(result).includes('archive'),false);
 }
 f.close();
});
test('partially migrated database returns no v2 data rather than a misleading half graph',async()=>{
 const f=fixture(false);
 f.sqlite.exec('CREATE TABLE genealogy_v2_partnerships(id TEXT PRIMARY KEY);');
 assert.equal((await familyRelationsV2(f.db)).available,false);
 f.close();
});
