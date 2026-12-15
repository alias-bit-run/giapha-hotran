import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectMergeGraph,MAX_GRAPH_PEOPLE} from './duplicate-merge-graph.mjs';
const person=(id,parents=[],spouse='')=>({id,parent_ids:JSON.stringify(parents),spouse_id:spouse});
test('indirect ancestry through legacy and v2 links blocks identity collapse in either direction',()=>{
 const people=[person('a'),person('b',['c']),person('c')];
 const groups=[{child_id:'c',parent_a:'a',parent_b:null,verification:'proposed'}];
 const before=JSON.stringify({people,groups});
 for(const [a,b] of [['a','b'],['b','a']])assert.ok(inspectMergeGraph(people,[],groups,a,b).issues.includes('ancestor_descendant'));
 assert.equal(JSON.stringify({people,groups}),before);
});
test('partnership and distinct parents require manual reconciliation',()=>{
 const people=[person('a',['c'],'d'),person('b',['d'],'c'),person('c'),person('d')];
 const result=inspectMergeGraph(people,[{person_a:'a',person_b:'b',verification:'disputed'}],[],'a','b');
 assert.deepEqual(result.issues,['pair_are_partners','legacy_multiple_spouses','different_parent_groups']);
 assert.equal(result.checked,true);
});
test('missing references and malformed parent JSON never report complete graph',()=>{
 const p=[person('a',['missing']),{...person('b'),parent_ids:'bad'}];
 assert.deepEqual(inspectMergeGraph(p,[],[],'a','b'),{checked:false,truncated:false,issues:['invalid_graph_reference']});
});
test('graph cap refuses partial validation and unrelated valid identities do not create warnings',()=>{
 assert.deepEqual(inspectMergeGraph([person('a'),person('b')],[],[],'a','b'),{checked:true,truncated:false,issues:[]});
 assert.equal(inspectMergeGraph(Array.from({length:MAX_GRAPH_PEOPLE+1},(_,i)=>person(String(i))),[],[],'0','1').truncated,true);
});
