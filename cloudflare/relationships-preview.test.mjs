import test from 'node:test';
import assert from 'node:assert/strict';
import {previewLegacyRelationships,validateProposedRelationships,RELATIONSHIP_KINDS} from '../apps/web/src/relationships-preview.mjs';

const person=(id,spouseId='',parentIds=[])=>({id,name:id,spouse_id:spouseId,parent_ids:JSON.stringify(parentIds),relation:''});
const link=(kind,personId,relatedPersonId,extra={})=>({kind,personId,relatedPersonId,...extra});

test('legacy preview is read-only, deterministic and never infers parent type',()=>{
 const people=[person('a','b'),person('b','a'),person('c','',['a','b'])];
 const original=JSON.stringify(people);for(const p of people)Object.freeze(p);Object.freeze(people);
 const report=previewLegacyRelationships(people);
 assert.equal(JSON.stringify(people),original);
 assert.equal(report.readOnly,true);assert.equal(report.recordChanges,0);
 assert.equal(report.summary.people,3);assert.equal(report.summary.spousePairs,1);
 assert.equal(report.summary.parentLinks,2);
 assert.ok(report.links.filter(l=>l.kind==='unspecified_parent').every(l=>l.classification==='unknown'&&l.verification==='not_verified'));
 assert.deepEqual(report,previewLegacyRelationships(people));
});
test('unreciprocated and conflicting spouse records are flagged, never auto-fixed',()=>{
 const rows=[person('a','b'),person('b','c'),person('c','')];
 const report=previewLegacyRelationships(rows);
 assert.equal(report.summary.spousePairs,2);
 assert.equal(report.summary.unreciprocatedSpousePairs,2);
 assert.ok(report.warnings.some(x=>x.code==='spouse_conflict'));
 assert.ok(report.warnings.some(x=>x.code==='spouse_unreciprocated'));
 assert.equal(rows[1].spouse_id,'c');
});
test('missing people are reported without fabricating relationship links',()=>{
 const r=previewLegacyRelationships([person('a','missing',['unknown','a'])]);
 assert.equal(r.links.length,0);
 assert.deepEqual(r.warnings.map(x=>x.code).sort(),['missing_parent','missing_spouse','self_parent']);
});
test('garbled legacy parent JSON is reported without guessing',()=>{
 const r=previewLegacyRelationships([{id:'a',parent_ids:'not json'},person('b')]);
 assert.equal(r.summary.parentLinks,0);
 assert.ok(r.warnings.some(x=>x.code==='parent_format'));
});
test('duplicate parent IDs and duplicate records do not create duplicate edges',()=>{
 const r=previewLegacyRelationships([person('a','',['b','b']),person('b'),person('b')]);
 assert.equal(r.summary.people,2);
 assert.equal(r.summary.parentLinks,1);
 assert.ok(r.warnings.some(x=>x.code==='duplicate_parent'));
 assert.ok(r.warnings.some(x=>x.code==='duplicate_id'));
});
test('more than two unclassified parents are retained only as a warning in preview',()=>{
 const r=previewLegacyRelationships([person('child','',['p1','p2','p3']),person('p1'),person('p2'),person('p3')]);
 assert.equal(r.summary.parentLinks,3);
 assert.ok(r.warnings.some(x=>x.code==='parent_count'));
});
test('archived linked records remain in the preview without deleted data changes',()=>{
 const r=previewLegacyRelationships([person('a','b'),person('b','a'),person('c','',['a'])],{archivedIds:['a']});
 assert.equal(r.summary.archivedLinks,2);
 assert.equal(r.summary.people,3);
 assert.equal(r.recordChanges,0);
});
test('future graph supports multiple spouses and children from different partnerships',()=>{
 const people=['a','b','c','d','e'].map(id=>({id}));
 const proposals=[link('spouse','a','b'),link('spouse','a','c'),
  link('biological_parent','a','d'),link('biological_parent','b','d'),
  link('biological_parent','a','e'),link('biological_parent','c','e')];
 const before=JSON.stringify(proposals);
 assert.deepEqual(validateProposedRelationships(people,proposals),{valid:true,errors:[],recordChanges:0});
 assert.equal(JSON.stringify(proposals),before);
});
test('unknown parents are allowed by omission; no fabricated placeholder is required',()=>{
 const people=['a','child'].map(id=>({id}));
 assert.equal(validateProposedRelationships(people,[link('biological_parent','a','child')]).valid,true);
 assert.equal(validateProposedRelationships(people,[link('biological_parent','missing','child')]).valid,false);
});
test('adoptive and guardian ties remain distinct from biological parentage',()=>{
 const people=['a','b','c'].map(id=>({id}));
 const links=[link('biological_parent','a','c'),link('adoptive_parent','b','c'),
   link('guardian','b','a',{verification:'proposed',source:'Tư liệu cần xác minh'})];
 assert.equal(validateProposedRelationships(people,links).valid,true);
 assert.deepEqual(RELATIONSHIP_KINDS,['spouse','biological_parent','adoptive_parent','guardian']);
});
test('proposals reject self-references and unknown type or status',()=>{
 const rows=[{id:'a'},{id:'b'}];
 for(const proposal of [
  link('spouse','a','a'),link('undefined','a','b'),
  link('spouse','a','b',{verification:'verified-automatically'}),
  link('spouse','a','b',{source:{untrusted:true}}),
  link('spouse','a','b',{from:2026})])
  assert.equal(validateProposedRelationships(rows,[proposal]).valid,false);
});
test('undirected spouse duplicates are rejected',()=>{
 const rows=[{id:'a'},{id:'b'}],p=[link('spouse','a','b'),link('spouse','b','a')];
 assert.ok(validateProposedRelationships(rows,p).errors.some(x=>x.includes('lặp')));
});
test('biological/adoptive ancestry loops are rejected but guardianship is not ancestry',()=>{
 const rows=['a','b','c'].map(id=>({id}));
 assert.equal(validateProposedRelationships(rows,[
  link('biological_parent','a','b'),link('adoptive_parent','b','c'),link('biological_parent','c','a')]).valid,false);
 assert.equal(validateProposedRelationships(rows,[
  link('guardian','a','b'),link('guardian','b','a')]).valid,true);
});
test('long chains use iterative validation without stack overflow',()=>{
 const count=1800,people=Array.from({length:count},(_,i)=>({id:'p'+i}));
 const relationships=Array.from({length:count-1},(_,i)=>link('biological_parent','p'+i,'p'+(i+1)));
 assert.equal(validateProposedRelationships(people,relationships).valid,true);
});
