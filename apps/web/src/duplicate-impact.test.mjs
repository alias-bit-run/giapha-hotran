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
