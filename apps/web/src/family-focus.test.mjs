import test from 'node:test';
import assert from 'node:assert/strict';
import {focusedFamily,relationshipPath,FAMILY_RELATION_LABELS} from './family-focus.mjs';

const people=[
 {id:'a',name:'Ông Minh',generation:2,spouseId:'b',parentIds:[]},
 {id:'b',name:'Bà Hương',generation:2,spouseId:'a',parentIds:[]},
 {id:'c',name:'Bà Lan',generation:2,spouseId:'',parentIds:[]},
 {id:'d',name:'Con Thảo',generation:3,spouseId:'',parentIds:['a','b']},
 {id:'e',name:'Con Vân',generation:3,spouseId:'',parentIds:['a','c']},
 {id:'f',name:'Con Nam',generation:3,spouseId:'',parentIds:['a']},
 {id:'g',name:'Người giám hộ',generation:1,spouseId:'',parentIds:[]},
 {id:'h',name:'Cha mẹ nuôi',generation:2,spouseId:'',parentIds:[]}
];
const snapshot={
 available:true,
 partnerships:[
  {personA:'a',personB:'b',verification:'confirmed',source:'Phả ký'},
  {personA:'a',personB:'c',verification:'confirmed',source:'Giấy xác minh'}
 ],
 parentSets:[
  {childId:'d',parentA:'a',parentB:'b',kind:'biological',verification:'confirmed',source:'Giấy khai sinh'},
  {childId:'e',parentA:'a',parentB:'c',kind:'biological',verification:'confirmed',source:'Sổ hộ tịch'},
  {childId:'f',parentA:'a',parentB:null,kind:'unspecified',verification:'proposed',source:'Lời kể'},
  {childId:'d',parentA:'h',parentB:null,kind:'adoptive',verification:'confirmed',source:'Giấy nhận nuôi'},
  {childId:'d',parentA:'g',parentB:null,kind:'guardian',verification:'confirmed',source:'Thư bảo trợ'}
 ]
};
test('one parent has two spouses and distinct children grouped by actual parent sets',()=>{
 const before=JSON.stringify({people,snapshot}),focus=focusedFamily(people,snapshot,'a');
 assert.equal(focus.found,true);
 assert.deepEqual(focus.partners.map(p=>p.id),['b','c']);
 assert.ok(focus.partners.every(p=>p.status==='confirmed'));
 assert.equal(focus.counts.children,3);
 const bGroup=focus.childrenGroups.find(g=>g.otherParentId==='b');
 const cGroup=focus.childrenGroups.find(g=>g.otherParentId==='c');
 assert.deepEqual(bGroup.children.map(x=>x.id),['d']);
 assert.deepEqual(cGroup.children.map(x=>x.id),['e']);
 const unknown=focus.childrenGroups.find(g=>g.otherParentId===null);
 assert.equal(unknown.kind,'unspecified');assert.deepEqual(unknown.children.map(x=>x.id),['f']);
 assert.equal(focus.childrenGroups.length,3);
 assert.equal(JSON.stringify({people,snapshot}),before,'projection never changes source records');
});
test('adoption, biological parents and guardians stay distinct, without inventing a partner',()=>{
 const focus=focusedFamily(people,snapshot,'d');
 assert.equal(focus.parents.length,3);
 assert.deepEqual(new Set(focus.parents.map(x=>x.kind)),new Set(['biological','adoptive','guardian']));
 assert.deepEqual(new Set(focus.parents.flatMap(x=>x.people.map(p=>p.id))),new Set(['a','b','g','h']));
 assert.equal(focus.partners.length,0);
 const guardian=focusedFamily(people,snapshot,'g');
 assert.equal(guardian.childrenGroups.length,1);
 assert.equal(guardian.childrenGroups[0].kind,'guardian');
 assert.equal(guardian.childrenGroups[0].otherParent,null);
 assert.equal(FAMILY_RELATION_LABELS.guardian,'Người giám hộ');
});
test('legacy-only data remains usable with prominent unverified labels',()=>{
 const focus=focusedFamily(people,{available:false,partnerships:[],parentSets:[]},'a');
 assert.equal(focus.partners.length,1);
 assert.equal(focus.partners[0].status,'legacy');
 assert.equal(focus.childrenGroups.length,3);
 assert.ok(focus.childrenGroups.every(g=>g.status==='legacy'&&g.kind==='unspecified'));
 assert.equal(focus.hasUnverified,true);
});
test('v2 never duplicates a legacy marriage or the same parent pair',()=>{
 const focus=focusedFamily(people,snapshot,'b');
 assert.equal(focus.partners.length,1);
 assert.equal(focus.partners[0].id,'a');
 assert.equal(focus.childrenGroups.length,1);
 assert.deepEqual(focus.childrenGroups[0].children.map(x=>x.id),['d']);
});
test('one child appears in biological, adoptive and guardian relationships without a duplicate profile',()=>{
 const adopted=focusedFamily(people,snapshot,'h');
 assert.equal(adopted.counts.children,1);
 assert.equal(adopted.childrenGroups[0].children[0].person,people[3],'identity is shared');
});
test('unreviewed v2 proposals keep status but do not get treated as confirmed',()=>{
 const focus=focusedFamily(people,snapshot,'f');
 assert.equal(focus.parents.length,1);
 assert.equal(focus.parents[0].status,'proposed');
 const path=relationshipPath(people,snapshot,'f','c');
 assert.equal(path.found,true,'old family links may still explain relation');
 assert.equal(path.unverified,true,'legacy ancestry must be marked as uncertain');
});
test('path traces spouse, parent and child hops, never inventing uncle/aunt titles',()=>{
 const path=relationshipPath(people,snapshot,'b','e');
 assert.equal(path.found,true);
 assert.deepEqual(path.steps.map(x=>x.id),['b','a','e']);
 assert.deepEqual(path.steps.slice(1).map(x=>x.via.label),['phối ngẫu','con']);
 assert.equal(path.unverified,false);
 assert.ok(!JSON.stringify(path).includes('chú'));
});
test('guardian relation is descriptive rather than blood parentage',()=>{
 const path=relationshipPath(people,snapshot,'d','g');
 assert.equal(path.found,true);
 assert.equal(path.steps[1].via.label,'người giám hộ');
 assert.equal(path.unverified,false);
});
test('no path is distinguished from no kinship; unknown and same person are safe',()=>{
 assert.deepEqual(relationshipPath(people,snapshot,'missing','a').reason,'missing');
 assert.equal(relationshipPath(people,snapshot,'a','a').steps.length,1);
 assert.equal(focusedFamily(people,snapshot,'missing').found,false);
 const cut=relationshipPath(people,snapshot,'b','e',{maxDepth:1});
 assert.equal(cut.found,false);
 assert.equal(cut.reason,'no-path');
});
test('disputed links do not appear in definitive path explanations',()=>{
 const only=[{id:'a',name:'A'},{id:'x',name:'X'}];
 const rel={partnerships:[{personA:'a',personB:'x',verification:'disputed'}]};
 assert.equal(focusedFamily(only,rel,'a').partners[0].status,'disputed');
 assert.equal(relationshipPath(only,rel,'a','x').found,false);
});
test('ignore invalid IDs and self-references rather than create phantom people',()=>{
 const rel={parentSets:[
  {childId:'a',parentA:'a',parentB:null,kind:'biological',verification:'confirmed'},
  {childId:'a',parentA:'ghost',parentB:null,kind:'biological',verification:'confirmed'}
 ],partnerships:[{personA:'a',personB:'unknown',verification:'confirmed'}]};
 const focus=focusedFamily([{id:'a',name:'A'}],rel,'a');
 assert.deepEqual(focus.parents,[]);assert.deepEqual(focus.partners,[]);
});
test('more than two legacy parent IDs are not fabricated into one spousal pair',()=>{
 const data=[
  {id:'child',name:'Child',parentIds:['a','b','c']},
  {id:'a',name:'A'}, {id:'b',name:'B'}, {id:'c',name:'C'}
 ];
 const focus=focusedFamily(data,{},'child');
 assert.equal(focus.parents.length,3);
 assert.ok(focus.parents.every(x=>x.parentB===null&&x.status==='legacy'));
});
test('unrelated profiles remain separate rather than invented relatives',()=>{
 const data=[{id:'a',name:'A'},{id:'z',name:'Z'}];
 assert.equal(relationshipPath(data,{},'a','z').found,false);
 assert.equal(focusedFamily(data,{},'a').counts.children,0);
});
