import test from 'node:test';
import assert from 'node:assert/strict';
import {findDuplicateProfiles,duplicatePairId} from './duplicates.mjs';
const entries=[
 {id:'a',name:'Trần Văn Minh',birth:'1940',generation:2,branch:'Chi trưởng',parentIds:['pa']},
 {id:'b',name:'Tran Van Minh',birth:'1940-05-02',generation:2,branch:'Chi trưởng',parentIds:['pa']},
 {id:'c',name:'Trần Văn Minh',birth:'1980',generation:4,branch:'Chi thứ',parentIds:[]},
 {id:'d',name:'Bà Lan',birth:'',generation:3},
 {id:'e',name:'Bà Lan',birth:'',generation:3},
 {id:'f',name:'Trần Văn Minh',birth:'1938',generation:2,parentIds:['pa']},
 {id:'g',name:'Nguyễn Văn Đức',birth:'1970',generation:5}
];
test('same normalized name and confirmed birth year is high-priority review, never an automatic merge',()=>{
 const r=findDuplicateProfiles(entries);
 const pair=r.pairs.find(p=>new Set([p.first.id,p.second.id]).has('a')&&
  new Set([p.first.id,p.second.id]).has('b'));
 assert.equal(pair.grade,'high');
 assert.ok(pair.reasons.includes('Cùng họ tên và năm sinh'));
 assert.equal(new Set(r.pairs.map(p=>p.id)).size,r.pairs.length);
 assert.equal(r.peopleScanned,7);
});
test('different birth years in different branches do not imply a duplicate',()=>{
 const r=findDuplicateProfiles(entries);
 assert.ok(!r.pairs.some(p=>[p.first.id,p.second.id].includes('c')&&
  [p.first.id,p.second.id].includes('a')));
});
test('unknown birth year flags a review candidate without implying blood identity',()=>{
 const r=findDuplicateProfiles(entries);
 const pair=r.pairs.find(p=>p.first.id==='d'&&p.second.id==='e');
 assert.equal(pair.grade,'low');
 assert.ok(pair.reasons.some(s=>s.includes('thiếu năm sinh')));
});
test('shared parents with conflicting birth years are flagged for manual evidence',()=>{
 const r=findDuplicateProfiles(entries);
 const pair=r.pairs.find(p=>[p.first.id,p.second.id].includes('f')&&
  [p.first.id,p.second.id].includes('a'));
 assert.equal(pair.grade,'medium');
 assert.ok(pair.reasons.some(s=>s.includes('Năm sinh khác nhau')));
});
test('large groups use strict cap, stable pair IDs, and no changes to original profiles',()=>{
 const people=Array.from({length:100},(_,i)=>({id:'x'+i,name:'Trùng Tên',birth:'',generation:1}));
 const frozen=JSON.stringify(people);
 const r=findDuplicateProfiles(people,{limit:15});
 assert.equal(r.truncated,true);assert.equal(r.pairs.length,15);
 assert.equal(duplicatePairId('z','a'),duplicatePairId('a','z'));
 assert.equal(JSON.stringify(people),frozen);
});
test('missing/broken inputs and duplicated identity IDs cannot create false matches',()=>{
 assert.deepEqual(findDuplicateProfiles(null).pairs,[]);
 const r=findDuplicateProfiles([{id:'a',name:'A',birth:''},{id:'a',name:'A',birth:''},
  {id:'b',name:'Other',birth:''},null,{id:'',name:'A'}]);
 assert.deepEqual(r.pairs,[]);
 assert.equal(r.peopleScanned,2);
});
