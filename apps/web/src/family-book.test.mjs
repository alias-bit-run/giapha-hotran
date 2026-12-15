import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFamilyBook} from './family-book.mjs';

const family=[
 {id:'a',name:'Ông Minh',generation:2,gender:'male',birth:'1940',death:'2020',
  spouseId:'b',parentIds:[],branch:'Chi một',bio:'Bí mật tiểu sử không được tự xuất',address:'SỐ NHÀ RIÊNG'},
 {id:'b',name:'Bà Hương',generation:2,gender:'female',birth:'1945',death:'2021',spouseId:'a'},
 {id:'c',name:'Bà Lan',generation:2,gender:'female',birth:'1960',death:'',spouseId:''},
 {id:'d',name:'Con Thảo',generation:3,gender:'female',birth:'1970',death:'2022',parentIds:['a','b']},
 {id:'e',name:'Con Vân',generation:3,gender:'female',birth:'1980',death:'',parentIds:['a','c']},
 {id:'f',name:'Người giám hộ',generation:1,gender:'male',death:'2000'},
 {id:'g',name:'Mẹ nuôi',generation:2,gender:'female',death:'2004'}
];
const v2={
 available:true,
 partnerships:[
  {personA:'a',personB:'b',verification:'confirmed',source:'GIẤY TỜ RIÊNG'},
  {personA:'a',personB:'c',verification:'confirmed',source:'KHÔNG XUẤT NGUỒN'},
  {personA:'f',personB:'g',verification:'proposed',source:'DỰ THẢO'}
 ],
 parentSets:[
  {childId:'d',parentA:'a',parentB:'b',kind:'biological',verification:'confirmed'},
  {childId:'e',parentA:'a',parentB:'c',kind:'biological',verification:'confirmed'},
  {childId:'d',parentA:'g',parentB:null,kind:'adoptive',verification:'confirmed'},
  {childId:'d',parentA:'f',parentB:null,kind:'guardian',verification:'confirmed'}
 ]
};
const config={familyName:'Gia phả họ Trần',date:'15/12/2026'};

test('default A4 book excludes all living or unknown people and private notes',()=>{
 const {html,summary}=buildFamilyBook(family,v2,config);
 assert.equal(summary.people,5);
 assert.equal(summary.omittedPrivacy,2);
 assert.equal(summary.generations,3);
 assert.equal(summary.includeLiving,false);
 assert.equal(summary.includeBiography,false);
 assert.ok(html.startsWith('<!doctype html><html lang="vi">'));
 assert.ok(html.includes('@page{size:A4'));
 assert.match(html,/<meta charset="UTF-8"/);
 assert.ok(html.includes('Gia phả họ Trần'));
 for(const secret of ['Bà Lan','Con Vân','SỐ NHÀ RIÊNG','Bí mật tiểu sử','GIẤY TỜ RIÊNG','KHÔNG XUẤT NGUỒN'])
  assert.ok(!html.includes(secret),'book leaked private data: '+secret);
 assert.ok(html.includes('Ông Minh'));
 assert.ok(html.includes('Mục lục'));
 assert.ok(html.includes('Đời thứ 3'));
});
test('explicit opt-in includes living profiles and separate spouses and child sets',()=>{
 const {html,summary}=buildFamilyBook(family,v2,{...config,includeLiving:true});
 assert.equal(summary.people,7);assert.equal(summary.omittedPrivacy,0);
 assert.ok(html.includes('Bà Lan'));assert.ok(html.includes('Con Vân'));
 const a=html.split('<article ').find(segment=>segment.includes('>Ông Minh</h3>'));
 assert.ok(a.includes('>Bà Hương</a>'));
 assert.ok(a.includes('>Bà Lan</a>'));
 assert.ok(a.includes('>Con Thảo</a>'));
 assert.ok(a.includes('>Con Vân</a>'));
 assert.ok(a.includes('Cha/mẹ ruột'));
 assert.ok(!html.includes('GIẤY TỜ RIÊNG'));
 assert.ok(!html.includes('SỐ NHÀ RIÊNG'));
});
test('adoptive parents and guardian names remain explicitly classified',()=>{
 const {html}=buildFamilyBook(family,v2,config);
 const entry=html.split('<article ').find(text=>text.includes('>Con Thảo</h3>'));
 assert.ok(entry.includes('Cha/mẹ nuôi'));
 assert.ok(entry.includes('Người giám hộ'));
 assert.ok(entry.includes('>Mẹ nuôi</a>'));
 assert.ok(entry.includes('>Người giám hộ</a>'));
});
test('legacy family connections never get advertised as confirmed',()=>{
 const small=[
  {id:'a',name:'Cha',generation:1,death:'2020',spouseId:'b'},
  {id:'b',name:'Mẹ',generation:1,death:'2022',spouseId:'a'},
  {id:'c',name:'Con',generation:2,death:'2024',parentIds:['a','b']}
 ];
 const html=buildFamilyBook(small,{},config).html;
 assert.ok(html.includes('dữ liệu cũ, chưa xác minh'));
 assert.equal(html.includes('đã xác minh'),false);
});
test('v2 proposed overrides a matching legacy spouse; no inaccurate marriage in the book',()=>{
 const sample=[
  {id:'a',name:'A',death:'2000',spouseId:'b'},
  {id:'b',name:'B',death:'2001',spouseId:'a'}
 ];
 const result=buildFamilyBook(sample,{partnerships:[{personA:'a',personB:'b',verification:'disputed'}]},config);
 assert.ok(!result.html.includes('<h4>Phối ngẫu</h4><ul>'));
 assert.equal(result.summary.relationships,0);
});
test('biographies require separate explicit opt-in and are escaped',()=>{
 const malicious=[{id:'a',name:'Tổ tiên',generation:1,death:'2020',bio:'Tin tức <script>alert(1)</script> & riêng tư'}];
 const hidden=buildFamilyBook(malicious,{},config);
 assert.ok(!hidden.html.includes('Tin tức'));
 const shown=buildFamilyBook(malicious,{}, {...config,includeBiography:true});
 assert.ok(shown.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
 assert.ok(shown.html.includes('&amp; riêng tư'));
 assert.ok(!shown.html.includes('<script>'));
 assert.equal(shown.summary.includeBiography,true);
});
test('family names and profile fields cannot inject markup, scripts, or external requests',()=>{
 const rows=[{id:'z',name:'Bà <img src=x onerror=alert(1)> & Gia',
  death:'2020',branch:'<iframe src="https://evil.invalid">',generation:1}];
 const html=buildFamilyBook(rows,{}, {...config,familyName:'<script>x()</script>'}).html;
 assert.ok(html.includes('&lt;script&gt;x()&lt;/script&gt;'));
 assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
 assert.ok(html.includes('&lt;iframe'));
 assert.ok(!html.includes('<iframe'));
 assert.ok(!html.includes('<script'));
 assert.ok(!html.includes('<img'));
 assert.ok(!html.includes('javascript:'));
});
test('zero selected deceased people gives actionable error; truncated relationships are blocked',()=>{
 assert.throws(()=>buildFamilyBook([family[2]],v2,config),/Không có hồ sơ đã khuất/);
 assert.throws(()=>buildFamilyBook(family,{...v2,truncated:true},config),/Quan hệ bị giới hạn/);
 assert.throws(()=>buildFamilyBook(null,v2,config),/không hợp lệ/);
});
test('reordering source profiles does not change finished book',()=>{
 const first=buildFamilyBook(family,v2,config);
 const second=buildFamilyBook([...family].reverse(),v2,config);
 assert.deepEqual(first,second);
});
test('a parent excluded by privacy is never named in a surviving child entry',()=>{
 const rows=[
  {id:'p',name:'PARENT-LIVING-SECRET',gender:'male',generation:1,death:''},
  {id:'c',name:'Child',gender:'female',generation:2,death:'2020',parentIds:['p']}
 ];
 const result=buildFamilyBook(rows,{},config);
 assert.ok(!result.html.includes('PARENT-LIVING-SECRET'));
 assert.ok(result.html.includes('Child'));
 assert.equal(result.summary.people,1);
});
