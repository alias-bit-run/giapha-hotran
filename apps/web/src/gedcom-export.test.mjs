import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGedcom} from './gedcom-export.mjs';

const people=[
 {id:'a',name:'Ông Minh',gender:'male',birth:'1940',death:'2020',parentIds:[],spouseId:'b',bio:'PRIVATE biography, do not export',address:'PRIVATE ADDRESS'},
 {id:'b',name:'Bà Hương',gender:'female',birth:'1945-01-10',death:'2021',parentIds:[],spouseId:'a'},
 {id:'c',name:'Bà Lan',gender:'female',birth:'1960',death:'',parentIds:[],spouseId:''},
 {id:'d',name:'Con Thảo',gender:'female',birth:'1970',death:'2022',parentIds:['a','b'],spouseId:''},
 {id:'e',name:'Con Vân',gender:'female',birth:'1980',death:'',parentIds:['a','c'],spouseId:''},
 {id:'f',name:'Con Nam',gender:'male',birth:'1982',death:'',parentIds:[],spouseId:''},
 {id:'g',name:'Người giám hộ',gender:'male',birth:'1920',death:'2014',parentIds:[],spouseId:''},
 {id:'h',name:'Cha mẹ nuôi',gender:'female',birth:'1910',death:'1990',parentIds:[],spouseId:''}
];
const v2={
 available:true,
 partnerships:[
  {personA:'a',personB:'b',verification:'confirmed',source:'DO NOT EXPORT PRIVATE SOURCE'},
  {personA:'a',personB:'c',verification:'confirmed',source:'DO NOT EXPORT SOURCE'},
  {personA:'g',personB:'h',verification:'proposed'}
 ],
 parentSets:[
  {childId:'d',parentA:'a',parentB:'b',kind:'biological',verification:'confirmed'},
  {childId:'e',parentA:'a',parentB:'c',kind:'biological',verification:'confirmed'},
  {childId:'d',parentA:'h',parentB:null,kind:'adoptive',verification:'confirmed'},
  {childId:'d',parentA:'g',parentB:null,kind:'guardian',verification:'confirmed'},
  {childId:'f',parentA:'a',parentB:null,kind:'unspecified',verification:'proposed'}
 ]
};
const indiCount=s=>(s.match(/^0 @I\d+@ INDI$/gm)||[]).length;
const famCount=s=>(s.match(/^0 @F\d+@ FAM$/gm)||[]).length;

test('default GEDCOM excludes living and unknown status and all private details',()=>{
 const {text,summary}=buildGedcom(people,v2);
 assert.equal(summary.includesLiving,false);assert.equal(summary.individuals,5);
 assert.equal(summary.omittedPrivacy,3);
 assert.equal(indiCount(text),5);
 assert.ok(text.includes('0 HEAD\r\n1 SOUR GIAPHA'));
 assert.ok(text.endsWith('0 TRLR\r\n'));
 assert.match(text,/1 CHAR UTF-8/);
 for(const name of ['Bà Lan','Con Vân','Con Nam','PRIVATE ADDRESS','PRIVATE biography','PRIVATE SOURCE','DO NOT EXPORT'])
  assert.ok(!text.includes(name),'private value leaked: '+name);
 assert.ok(text.includes('Ông Minh'));
 assert.equal((text.match(/^0 TRLR$/gm)||[]).length,1);
});
test('explicit admin opt-in includes living with two spouses and children per confirmed pair',()=>{
 const {text,summary}=buildGedcom(people,v2,{includeLiving:true});
 assert.equal(summary.individuals,8);
 assert.equal(summary.includesLiving,true);
 assert.equal(indiCount(text),8);
 assert.ok(text.includes('Bà Lan'));
 assert.equal((text.match(/^1 FAMS @F\d+@$/gm)||[]).length>=2,true);
 assert.ok(text.includes('1 DEAT Y'));
 assert.equal(text.includes('1 DEAT N'),false);
 assert.equal(text.includes('DO NOT EXPORT'),false);
 assert.ok(famCount(text)>=3,'distinct parent sets must remain separate');
 const lines=text.split('\r\n');
 const familyBlocks=lines.join('\n').split(/(?=^0 @F\d+@ FAM$)/m);
 const a=familyBlocks.filter(block=>block.includes('1 CHIL @I4@')||block.includes('1 CHIL @I5@'));
 assert.ok(a.length>=2,'different child groups should not be merged');
});
test('adoptive parents use PEDI adopted, guardian association is not fabricated as ancestry',()=>{
 const {text,summary}=buildGedcom(people,v2,{includeLiving:true});
 assert.ok(text.includes('2 PEDI adopted'),'adoption should survive GEDCOM export');
 assert.ok(text.includes('1 ASSO @I7@'),'guardian relation should appear only as association');
 assert.ok(text.includes('2 RELA guardian'));
 assert.equal(summary.guardians,1);
 assert.ok(text.includes('2 PEDI birth'));
 assert.ok(text.includes('1 _PARENT @I8@')||text.includes('1 WIFE @I8@'));
});
test('legacy data is labelled not verified, without inventing a spouse from shared parentage',()=>{
 const items=[
  {id:'pa',name:'Parent A',gender:'male',death:'2001'},
  {id:'pb',name:'Parent B',gender:'female',death:'2002'},
  {id:'ch',name:'Child',gender:'male',death:'2004',parentIds:['pa','pb']},
  {id:'partner',name:'Partner',gender:'female',death:'2005'}
 ];
 const {text}=buildGedcom(items,{},{includeLiving:false});
 assert.ok(text.includes('Legacy family link; not verified'));
 assert.ok(text.includes('2 NOTE Legacy relationship; not verified'));
 assert.equal((text.match(/^0 @F\d+@ FAM$/gm)||[]).length,1,'parents alone create one family, not invented marriage');
 assert.ok(!text.includes('1 MARR'));
});
test('pending or disputed v2 cannot become a definite GEDCOM family',()=>{
 const people=[
  {id:'a',name:'A',gender:'male',death:'2001',spouseId:'b'},
  {id:'b',name:'B',gender:'female',death:'2002',spouseId:'a'}
 ];
 const pending={partnerships:[{personA:'a',personB:'b',verification:'proposed'}]};
 assert.equal(buildGedcom(people,pending).summary.families,0);
 const disputed={partnerships:[{personA:'a',personB:'b',verification:'disputed'}]};
 assert.equal(buildGedcom(people,disputed).summary.families,0);
});
test('incomplete v2 data is rejected to prevent silent data loss',()=>{
 assert.throws(()=>buildGedcom(people,{truncated:true}),/chưa tải đầy đủ/);
 assert.throws(()=>buildGedcom(null,{}),/không hợp lệ/);
});
test('free-text is escaped against GEDCOM line and pointer injection',()=>{
 const malicious=[
  {id:'foo',name:'Tên giả\r\n0 @X@ FAM\n1 NOTE INJECT @I77@',gender:'male',death:'2020'},
  {id:'bar',name:'Bình',gender:'female',death:'2010'}
 ];
 const {text}=buildGedcom(malicious,{},{includeLiving:true});
 assert.equal(indiCount(text),2);
 assert.equal(famCount(text),0);
 assert.ok(text.includes('@@X@@'));
 assert.ok(text.includes('@@I77@@'));
 assert.ok(!text.includes('\n0 @X@ FAM'));
 assert.ok(text.slice(0,-2).split('\r\n').every(line=>line.trim().length>0));
});
test('canonical IDs and stable order produce deterministic UTF-8 export for same input',()=>{
 const a=buildGedcom(people,v2,{includeLiving:true});
 const b=buildGedcom([...people].reverse(),v2,{includeLiving:true});
 assert.deepEqual(a,b);
});
test('unrecognized death strings remain private by default',()=>{
 const data=[
  {id:'p',name:'Unknown',death:'chưa rõ',gender:'female'},
  {id:'q',name:'Dead',death:'Đã mất',gender:'male'},
  {id:'r',name:'Living',death:'',gender:'male'}
 ];
 const result=buildGedcom(data);
 assert.equal(result.summary.individuals,1);
 assert.ok(result.text.includes('Dead'));
 assert.ok(!result.text.includes('Unknown'));
 assert.ok(!result.text.includes('Living'));
});
test('missing and living parent references never create phantom individuals',()=>{
 const entries=[
  {id:'a',name:'Child',death:'2004',parentIds:['ghost','b']},
  {id:'b',name:'Parent living',death:''}
 ];
 const result=buildGedcom(entries);
 assert.equal(result.summary.individuals,1);
 assert.equal(result.summary.families,0);
 assert.ok(!result.text.includes('ghost'));
});
