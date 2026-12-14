import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {mediaProblem,validBase64} from './safety-media.mjs';
import {initializeSafety,siteSnapshot,validateArchive,sha256} from './safety-store.mjs';
const image=Buffer.alloc(500000);Buffer.from([137,80,78,71,13,10,26,10]).copy(image);
test('maximum supported archive image validates without a recursive expression',()=>{
 const data={people:[{photo:'data:image/png;base64,'+image.toString('base64')}],album_media:[{id:'image',mime:'image/png',size:image.length}],media_payload:[{id:'image',payload_hex:image.toString('hex')}]};
 assert.equal(mediaProblem(data),'');assert.equal(validBase64(image.toString('base64'),500000),true);
 assert.equal(validBase64('AAAA=AAA',500000),false);assert.equal(validBase64('A===',500000),false);
});
test('active document types, external photo URLs and disguised image bytes are rejected',()=>{
 assert.ok(mediaProblem({album_media:[{id:'x',mime:'text/html',size:100}]}));
 assert.ok(mediaProblem({people:[{photo:'https://outside.example/photo.png'}]}));
 assert.ok(mediaProblem({posts:[{cover_image:'data:image/svg+xml;base64,AAAA'}]}));
 assert.ok(mediaProblem({album_media:[{id:'x',mime:'image/png',size:16}],media_payload:[{id:'x',payload_hex:'00'.repeat(16)}]}));
 assert.ok(mediaProblem({album_media:[{id:'x',mime:'image/png',size:17}],media_payload:[{id:'x',payload_hex:image.subarray(0,16).toString('hex')}]}));
 assert.ok(mediaProblem({contact_files:[{mime:'application/pdf',size:16,data:Buffer.alloc(16).toString('base64')}]}));
});
test('snapshot schema checks and restore media checks apply to actual archive validation',async()=>{
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('./demo-d1.sql',import.meta.url),'utf8'));sqlite.exec('PRAGMA foreign_keys=ON');
 const statement=(sql,values=[])=>({bind(...next){return statement(sql,next);},async first(){return sqlite.prepare(sql).get(...values)||null;},async all(){return {results:sqlite.prepare(sql).all(...values)};},async run(){const s=sqlite.prepare(sql);if(s.columns().length)return {results:s.all(...values),meta:{changes:0}};return {results:[],meta:s.run(...values)};}});
 const db={prepare:sql=>statement(sql),async batch(ops){sqlite.exec('BEGIN');try{const out=[];for(const op of ops)out.push(await op.run());sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 try{
  for(let i=0;i<10;i++)if((await initializeSafety(db)).ready)break;
  const backup=(await siteSnapshot(db)).backup;await validateArchive(backup);
  const bad=structuredClone(backup);bad.data.album_media[0].mime='text/html';bad.sha256=await sha256(JSON.stringify(bad.data));await assert.rejects(()=>validateArchive(bad),e=>e.status===400);
  sqlite.exec('ALTER TABLE people ADD COLUMN private_note TEXT NOT NULL DEFAULT \'\'');await assert.rejects(()=>siteSnapshot(db),e=>e.status===409&&e.message.includes('people'));sqlite.exec('ALTER TABLE people DROP COLUMN private_note');
  sqlite.exec('CREATE TABLE scf_person_notes(id TEXT PRIMARY KEY,note TEXT)');await assert.rejects(()=>siteSnapshot(db),e=>e.status===409&&e.message.includes('scf_person_notes'));sqlite.exec('DROP TABLE scf_person_notes');
  assert.equal((await siteSnapshot(db)).backup.data.people.length,backup.data.people.length);
 }finally{sqlite.close();}
});
