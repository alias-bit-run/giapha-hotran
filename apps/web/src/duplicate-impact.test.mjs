import test from 'node:test';
import assert from 'node:assert/strict';
import {previewDuplicateImpact} from './duplicate-impact.mjs';
test('lists incoming and outgoing legacy references without editing data',()=>{
 const people=[{id:'a',name:'A',birth:'1900'},{id:'b',name:'B',birth:'1901',spouseId:'c',parentIds:['d']},{id:'c',name:'C',spouseId:'b'},{id:'d',name:'D',parent_ids:'["b"]'}];
 const before=JSON.stringify(people),r=previewDuplicateImpact(people,'a','b');
 assert.deepEqual(r.differences,['name','birth']);
 assert.deepEqual(r.refs.map(x=>x.id),['b','c','d']);
 assert.equal(r.canMerge,false);assert.equal(r.complete,false);
 assert.equal(JSON.stringify(people),before);
});
test('invalid parent data and missing profiles do not imply safe merge',()=>{
 const people=[{id:'a',parent_ids:'bad'},{id:'b'}];
 assert.equal(previewDuplicateImpact(people,'a','b').invalidParents,1);
 assert.throws(()=>previewDuplicateImpact(people,'a','a'));
 assert.throws(()=>previewDuplicateImpact(people,'a','c'));
});
test('province differences are visible even with matching street addresses',()=>{
 const people=[{id:'a',address:'X',province:'A'},{id:'b',address:'X',province:'B'}];
 assert.deepEqual(previewDuplicateImpact(people,'a','b').differences,['province']);
});

import {checkSavedBackup,fileDigest,undoReferences} from './duplicate-impact-recovery.mjs';
import {encryptArchive} from './backup-crypto.mjs';
const password='only-for-local-tests';
const graph={checked:true,issues:[]};
const profile=(id,props={})=>({id,name:'Test '+id,parent_ids:'[]',spouse_id:'',photo:'',...props});
async function fixture(extra={}){
 const data={
  people:[profile('p1',{name:'Trần An',photo:'data:image/png;base64,AQID'}),profile('p2'),
   profile('p3',{parent_ids:'[ "p2" ]'}),profile('p4',{spouse_id:'p2'})],
  posts:[{title:'Trần An'.normalize('NFD'),content:'p1',cover_image:'data:image/png;base64,AQID'},{title:'Trần Anh p10'}],
  albums:[{description:'p2'}],album_media:[{name:'p1.png'}],media_payload:[{payload_hex:'010203'}],
  contact_files:[{name:'p2.pdf',mime:'application/pdf',data:'AQID'},{name:'x',mime:'image/png',data:'AQID'}],
  users:[{password_hash:'never-include-this'}],safety_trash:[],
  genealogy_v2_partnerships:[{id:'s',person_a:'p2',person_b:'p4'}],
  genealogy_v2_parent_sets:[{id:'t',child_id:'p3',parent_a:'p2',parent_b:null,kind:'guardian'}],
  ...extra
 };
 const sha256=await fileDigest(new TextEncoder().encode(JSON.stringify(data)));
 const file=new Blob([JSON.stringify(await encryptArchive({data,sha256},password))]);
 return {file,receipt:{ids:['p1','p2'],digest:await fileDigest(await file.arrayBuffer()),sha256}};
}
test('saved encrypted file reports counts only and reverses legacy and v2 references',async()=>{
 const {file,receipt}=await fixture();
 const report=await checkSavedBackup(file,password,receipt,graph);
 assert.deepEqual(report.records[0],{posts:1,albums:0,filenames:1,attachments:0,contributions:0,portraits:1,covers:1,attachedPhotos:1});
 assert.equal(report.records[1].portraits,null);
 assert.equal(report.records[1].attachments,1);
 assert.equal(report.records[1].albums,1);
 assert.deepEqual(report.rollback,{verified:true,changed:4});
 assert.equal(report.canMerge,false);
 assert.doesNotMatch(JSON.stringify(report),/never-include|Trần|AQID|p2.pdf/);
 await assert.rejects(checkSavedBackup(new Blob([file,' ']),password,receipt,graph),/Tệp khác/);
 await assert.rejects(checkSavedBackup(file,password+'!',receipt,graph),/Mật khẩu/);
 await assert.rejects(checkSavedBackup(file,password,{...receipt,sha256:'wrong'},graph),/không khớp/);
 assert.equal((await checkSavedBackup(file,password,receipt,{checked:false})).rollback,null);
});
test('a duplicate partnership after substitution blocks rehearsal',async()=>{
 const {file,receipt}=await fixture({genealogy_v2_partnerships:[
  {id:'s',person_a:'p2',person_b:'p4'},{id:'b',person_a:'p1',person_b:'p4'}]});
 assert.equal((await checkSavedBackup(file,password,receipt,graph)).rollback.verified,false);
});
test('an intervening edit stops the entire inverse operation',()=>{
 const rows=[{id:'one'},{id:'two'}];
 const journal=rows.map((row,index)=>({index,after:JSON.stringify(row),before:'{}'}));
 rows[1].id='edited';
 assert.throws(()=>undoReferences(rows,journal),/đã thay đổi/);
 assert.deepEqual(rows,[{id:'one'},{id:'edited'}]);
});
