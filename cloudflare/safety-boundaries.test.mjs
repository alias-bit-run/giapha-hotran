import test from 'node:test';
import assert from 'node:assert/strict';
import {encryptArchive,decryptArchive} from '../apps/web/src/backup-crypto.mjs';
import {reviewGenealogy,parentIdsOf} from '../apps/web/src/data-quality.mjs';
const password='isolated-large-archive-password-12345';
test('a 5 MB encrypted archive round-trips without regular-expression stack overflow',async()=>{
 const source={format:'fixture',text:'x'.repeat(5000000)};const encrypted=await encryptArchive(source,password);const decoded=await decryptArchive(encrypted,password);assert.equal(decoded.text.length,source.text.length);assert.equal(decoded.text,source.text);
});
test('archive bounds and malformed encryption metadata fail closed',async()=>{
 await assert.rejects(()=>encryptArchive({text:'x'.repeat(8000001)},password));
 await assert.rejects(()=>encryptArchive(undefined,password));await assert.rejects(()=>encryptArchive({},'short'));
 const sample=await encryptArchive({name:'Dòng họ 🌳'},password);
 for(const changes of [{salt:'a==='},{iv:'abcd'},{ciphertext:'a===b==='},{iterations:1},{cipher:'none'},{format:'unknown'}])await assert.rejects(()=>decryptArchive({...sample,...changes},password));
 assert.deepEqual(await decryptArchive(sample,password),{name:'Dòng họ 🌳'});
});
test('unknown dates and shared names alone are not treated as duplicate historical records',()=>{
 const r=reviewGenealogy([{id:'a',name:'Nguyễn An',birth:'khoảng 1800'},{id:'b',name:'Nguyễn An',birth:''}]);assert.equal(r.issues.some(x=>x.code==='possible_duplicate'),false);assert.equal(r.changedRecords,0);
 assert.deepEqual(parentIdsOf({parent_ids:'not JSON'}),[]);
 assert.equal(reviewGenealogy([{id:'a',name:'A',parent_ids:'not JSON'}]).issues[0].code,'parent_format');
});
test('diagnostic truncation retains complete severity totals without mutation',()=>{
 const records=Array.from({length:900},(_,i)=>({id:String(i),name:'A '+i,parentIds:['missing-'+i]}));const r=reviewGenealogy(records,{limit:10});assert.equal(r.issues.length,10);assert.equal(r.totals.error,900);assert.equal(r.truncated,true);assert.equal(r.changedRecords,0);
});
