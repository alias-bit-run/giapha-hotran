import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
function edit(path,marker,fn){const s=readFileSync(path,'utf8');if(s.includes(marker))return;const next=fn(s);assert.notEqual(next,s,path);writeFileSync(path,next);}
function once(s,a,b){assert.equal(s.split(a).length,2,'Hardening anchor: '+a.slice(0,80));return s.replace(a,b);}
edit('cloudflare/safety.test.mjs','// Safety test adapter v2',s=>{
 assert.ok(s.includes('...args()'));s=s.replaceAll('...args()','...args');return '// Safety test adapter v2\n'+s;
});
edit('cloudflare/safety-store.mjs','// Safety storage hardening v2',s=>{
 s=once(s,' if (!prepared.has(db)) prepared.set(db,(async()=>{\n  const sql=[',` if (!prepared.has(db)) prepared.set(db,(async()=>{
  // Avoid replaying DDL on the first request of every new Worker isolate.
  const baseTables=['safety_control','safety_context','safety_guards','safety_person_versions','safety_trash','safety_person_history','safety_events','safety_restore_points','safety_restore_chunks'];
  const existing=await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE (type='table' AND name IN ("+baseTables.map(t=>"'"+t+"'").join(',')+")) OR (type='trigger' AND name IN ('safety_person_insert','safety_person_update','safety_person_delete'))").first();
  if(existing.n===12)return;
  const sql=[`);
 s=once(s,"for(let i=0;i<raw.length;i++){size+=raw.charCodeAt(i)<128?1:raw.charCodeAt(i)<2048?2:3;if(size>1200000){chunks.push(raw.slice(start,i));start=i;size=raw.charCodeAt(i)<128?1:3;}}","for(let i=0;i<raw.length;){const cp=raw.codePointAt(i),width=cp>65535?2:1,bytes=cp<128?1:cp<2048?2:cp<65536?3:4;if(size+bytes>1200000){chunks.push(raw.slice(start,i));start=i;size=0;}size+=bytes;i+=width;}");
 s=once(s,"const bytes=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0));if(bytes.length!==r.size)fail('Kích thước tệp đính kèm không khớp.');",`const bytes=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0));if(bytes.length!==r.size)fail('Kích thước tệp đính kèm không khớp.');
  const signature=r.mime==='image/png'?[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v):r.mime==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:r.mime==='image/webp'?String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP':String.fromCharCode(...bytes.slice(0,5))==='%PDF-';
  if(!signature)fail('Nội dung tệp không khớp định dạng khai báo.');`);
 return '// Safety storage hardening v2\n'+s;
});
edit('apps/web/src/backup-crypto.mjs','// Bounded linear base64 validation v2',s=>{
 const start=s.indexOf('function fromBase64('),end=s.indexOf('\nasync function keyFor',start);assert.ok(start>=0&&end>start);
 s=s.slice(0,start)+`function fromBase64(s, max) {
  if (typeof s !== 'string' || s.length > max * 4 / 3 + 8 || s.length % 4 || /[^A-Za-z0-9+/=]/.test(s)) throw Error('Tệp mã hóa không hợp lệ.');
  const padding=s.endsWith('==')?2:s.endsWith('=')?1:0, first=s.indexOf('=');
  if(first>=0&&first!==s.length-padding)throw Error('Tệp mã hóa không hợp lệ.');
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}`+s.slice(end);
 s=once(s,'  const raw = encoder.encode(JSON.stringify(archive));',"  if(!archive||typeof archive!=='object'||Array.isArray(archive))throw Error('Thiếu nội dung sao lưu.');\n  const raw = encoder.encode(JSON.stringify(archive));");
 return '// Bounded linear base64 validation v2\n'+s;
});
edit('cloudflare/safety-store.mjs','// D1 compound select compatibility v3',s=>{
 s=once(s,"import { ensureContactSchema } from './contact-worker.mjs';","import { ensureContactSchema } from './contact-worker.mjs';\nimport { snapshotQuery } from './snapshot-query.mjs';");
 s=once(s,"name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'","substr(name,1,7)<>'sqlite_' AND substr(name,1,4)<>'_cf_'");
 const start=s.indexOf(' const sql=`WITH records AS ('),end=s.indexOf('\n const rows=',start);assert.ok(start>=0&&end>start);
 s=s.slice(0,start)+' const sql=snapshotQuery(parts,MAX_ARCHIVE);'+s.slice(end);
 return '// D1 compound select compatibility v3\n'+s;
});
console.log('Safety hardening applied to isolated source only.');
