import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectGedcom,duplicateCandidates,validateGedcomPlan} from './gedcom-import.mjs';
import {buildGedcom} from './gedcom-export.mjs';

const source=[
 '0 HEAD','1 SOUR SAMPLE','1 CHAR UTF-8',
 '0 @I1@ INDI','1 NAME Ông /Minh/','1 SEX M','1 BIRT','2 DATE 2 MAY 1940','1 DEAT','2 DATE 2020',
 '0 @I2@ INDI','1 NAME Bà /Lan/','1 SEX F','1 BIRT','2 DATE 1945',
 '0 @I3@ INDI','1 NAME Con /Hòa/','1 SEX M','1 BIRT','2 DATE 1970',
 '1 FAMC @F1@','2 PEDI birth',
 '0 @F1@ FAM','1 HUSB @I1@','1 WIFE @I2@','1 CHIL @I3@',
 '0 TRLR'
].join('\r\n')+'\r\n';
test('parses people, dates, family and parent set, without any writes',()=>{
 const result=inspectGedcom(source);
 assert.equal(result.people.length,3);assert.equal(result.summary.families,1);
 assert.equal(result.people[0].name,'Ông Minh');
 assert.equal(result.people[0].birth,'1940-05-02');
 assert.equal(result.people[0].death,'2020');
 assert.equal(result.people[2].generation,2);
 assert.equal(result.summary.partnerships,1);
 assert.equal(result.summary.parentSets,1);
 assert.equal(result.relationships.find(r=>r.type==='parent_set').kind,'biological');
 assert.equal(result.duplicateMatches.length,0);
 assert.ok(validateGedcomPlan(result).counts.relationships===2);
});
test('existing matching names and uncertain birth years are shown as conflicts, not merged',()=>{
 const existing=[{id:'existing',name:'Ông Minh',birth:'1940'}];
 const result=inspectGedcom(source,existing);
 assert.equal(result.duplicateMatches.length,1);
 assert.equal(result.duplicateMatches[0].matchId,'existing');
 assert.equal(result.duplicateMatches[0].reason,'same-name-birth');
 assert.equal(validateGedcomPlan(result,existing).duplicates.length,1);
 assert.equal(duplicateCandidates([{ref:'@I9@',name:'Ông Minh',birth:''}],existing)[0].reason,
  'same-name-uncertain-birth');
});
test('GEDCOM with adoptive and biological parent sets keeps kind and duplicate child identity',()=>{
 const adoption=source.replace('1 FAMC @F1@\r\n2 PEDI birth',
  '1 FAMC @F1@\r\n2 PEDI birth\r\n1 FAMC @F2@\r\n2 PEDI adopted')
  .replace('0 TRLR','0 @I4@ INDI\r\n1 NAME Mẹ /nuôi/\r\n1 SEX F\r\n0 @F2@ FAM\r\n1 WIFE @I4@\r\n1 CHIL @I3@\r\n0 TRLR');
 const result=inspectGedcom(adoption);
 assert.equal(result.people.filter(p=>p.name==='Con Hòa').length,1);
 assert.equal(result.summary.parentSets,2);
 assert.deepEqual(new Set(result.relationships.filter(r=>r.type==='parent_set').map(r=>r.kind)),
  new Set(['biological','adoptive']));
});
test('multiple spouses remain separate relationships and are not silently overwritten',()=>{
 const marriage=source.replace('0 TRLR',
  '0 @I4@ INDI\r\n1 NAME Bà /Hoa/\r\n1 SEX F\r\n0 @F2@ FAM\r\n1 HUSB @I1@\r\n1 WIFE @I4@\r\n0 TRLR');
 const result=inspectGedcom(marriage);
 assert.equal(result.summary.multipleSpousePeople,1);
 assert.equal(result.summary.partnerships,2);
 const m=validateGedcomPlan(result);
 assert.equal(m.multipleSpouses,true);
});
test('family tree without sex is refused rather than fabricating identity',()=>{
 assert.throws(()=>inspectGedcom(source.replace('1 SEX M','1 SEX U')),/giới tính/);
});
test('GEDCOM malformed, huge, missing parent, cyclic or ID conflicts all fail',()=>{
 assert.throws(()=>inspectGedcom('0 @I1@ INDI'),/HEAD/);
 assert.throws(()=>inspectGedcom(source.padEnd(1024*1024+8,' ')),/vượt 1 MB/);
 assert.throws(()=>inspectGedcom(source.replace('1 HUSB @I1@','1 HUSB @I99@')),/không có trong GEDCOM/);
 assert.throws(()=>inspectGedcom(source.replace('1 CHIL @I3@','1 CHIL @I1@')),/trùng chính người con/);
 const loop=source.replace('0 TRLR','0 @F2@ FAM\r\n1 HUSB @I3@\r\n1 CHIL @I1@\r\n0 TRLR');
 assert.throws(()=>inspectGedcom(loop),/vòng lặp/);
 const result=inspectGedcom(source);
 assert.throws(()=>validateGedcomPlan({...result,relationships:[{
  type:'parent_set',childId:'@I3@',parentA:'@I3@',parentB:null,kind:'biological'
 }]}),/không hợp lệ/);
});
test('a parent set with no known parent is not silently stored as a false relationship',()=>{
 const bad=inspectGedcom(source);
 bad.relationships=[{type:'parent_set',childId:'@I3@',parentA:null,parentB:null,kind:'unspecified'}];
 assert.throws(()=>validateGedcomPlan(bad),/không hợp lệ/);
 const unknown=source.replace('1 HUSB @I1@\r\n1 WIFE @I2@','');
 const parsed=inspectGedcom(unknown);
 assert.equal(parsed.summary.parentSets,0);
 assert.ok(parsed.warnings.length);
});
test('GEDCOM injected controls, foreign refs or null pointer cannot slip through validation',()=>{
 const bad=inspectGedcom(source);
 bad.people[0].ref='";DROP TABLE people;--';
 assert.throws(()=>validateGedcomPlan(bad),/không hợp lệ/);
 assert.throws(()=>inspectGedcom(source.replace('1 NAME Ông /Minh/','1 NAME Ông /Minh/\u0000')),/nhị phân/);
});
test('exported UTF-8 GEDCOM can be re-imported with stable profile counts',()=>{
 const people=[
  {id:'a',name:'Ông Minh',gender:'male',generation:1,death:'2020',spouseId:'b'},
  {id:'b',name:'Bà Lan',gender:'female',generation:1,death:'2021',spouseId:'a'},
  {id:'c',name:'Con Hòa',gender:'male',generation:2,death:'2022',parentIds:['a','b']}
 ];
 const exported=buildGedcom(people,{}, {includeLiving:true});
 const parsed=inspectGedcom(exported.text);
 assert.equal(parsed.people.length,3);
 assert.equal(parsed.summary.families,1);
 assert.equal(parsed.summary.parentSets,1);
});
test('nested duplicate records within GEDCOM are flagged by preview',()=>{
 const text=source.replace('0 TRLR','0 @I9@ INDI\r\n1 NAME Ông /Minh/\r\n1 SEX M\r\n1 BIRT\r\n2 DATE 1940\r\n0 TRLR');
 const result=inspectGedcom(text);
 assert.ok(result.duplicateMatches.some(x=>x.reason==='duplicated-in-file'));
});
test('recognizes unsupported historical DATE without losing the person',()=>{
 const text=source.replace('2 DATE 2 MAY 1940','2 DATE ABT 1940');
 const result=inspectGedcom(text);
 assert.equal(result.people[0].birth,'');
 assert.ok(result.warnings.length>0);
});

test('impossible calendar dates are warned about instead of stored',()=>{
 for(const date of ['31 APR 1940','29 FEB 1900','30 FEB 2000','0000']){
  const parsed=inspectGedcom(source.replace('2 MAY 1940',date));
  assert.equal(parsed.people[0].birth,'');
  assert.ok(parsed.warnings.length);
 }
 assert.equal(inspectGedcom(source.replace('2 MAY 1940','29 FEB 2000')).people[0].birth,'2000-02-29');
});

test('server plan validation rejects impossible and unrecognized dates',()=>{
 for(const birth of ['1900-02-29','1940-04-31','0000','1940-13-01','unknown']){
  const plan=inspectGedcom(source);plan.people[0].birth=birth;
  assert.throws(()=>validateGedcomPlan(plan),/không hợp lệ/);
 }
 const plan=inspectGedcom(source);plan.people[0].death='Đã mất';
 assert.doesNotThrow(()=>validateGedcomPlan(plan));
});
test('inconsistent reciprocal family pointers cannot silently lose a relationship',()=>{
 assert.throws(()=>inspectGedcom(source.replace('1 CHIL @I3@','')),/FAMC/);
 assert.throws(()=>inspectGedcom(source.replace('1 FAMC @F1@','1 FAMS @F1@')),/FAMS/);
});
