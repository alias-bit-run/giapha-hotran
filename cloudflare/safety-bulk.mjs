import { contextOps, endContext, audit, fail } from './safety-store.mjs';
import { mapPerson } from './maps.mjs';
import { isProvinceKey } from '../apps/api/src/provinces.js';
export async function bulkPeople(db,user,path,b){
 if(path.endsWith('/import')){
  if(!Array.isArray(b.people)||!b.people.length||b.people.length>200)fail('Mỗi lần nhập từ 1 đến 200 hồ sơ.');
  const rows=b.people.map(p=>{
   if(!p||typeof p.name!=='string'||!p.name.trim()||p.name.length>500||!['male','female'].includes(p.gender)||!Number.isInteger(p.generation)||p.generation<1||p.generation>100)fail('Hồ sơ nhập không hợp lệ.');
   const r={id:crypto.randomUUID(),name:p.name.trim(),gender:p.gender,generation:p.generation};
   for(const k of ['relation','birth','death','branch','address','province']){if(p[k]!=null&&(typeof p[k]!=='string'||p[k].length>500||p[k].includes('\u0000')))fail('Trường nhập không hợp lệ: '+k);r[k]=p[k]||'';}
   if(r.province&&!isProvinceKey(r.province))fail('Tỉnh/thành nhập không hợp lệ.');return r;
  });
  const cols=Object.keys(rows[0]);await db.batch([...contextOps(db,user),db.prepare('INSERT INTO people('+cols.join(',')+') SELECT '+cols.map(c=>"json_extract(value,'$."+c+"')").join(',')+' FROM json_each(?)').bind(JSON.stringify(rows)),audit(db,user,'people-imported',{count:rows.length}),endContext(db)]);
  const result=(await db.prepare('SELECT p.*,v.version record_version FROM people p JOIN safety_person_versions v ON v.person_id=p.id WHERE p.id IN (SELECT value FROM json_each(?)) ORDER BY p.seq').bind(JSON.stringify(rows.map(p=>p.id))).all()).results;
  return {imported:result.length,people:result.map(p=>({...mapPerson(p),recordVersion:p.record_version}))};
 }
 if(!Array.isArray(b.ids)||!b.ids.length||b.ids.length>500||b.ids.some(id=>typeof id!=='string'||!id||id.length>128)||typeof b.province!=='string'||!isProvinceKey(b.province))fail('Danh sách hoặc tỉnh/thành không hợp lệ.');
 const ids=[...new Set(b.ids)],versions=b.recordVersions;
 if(!versions||typeof versions!=='object'||ids.some(id=>!Number.isSafeInteger(versions[id])||versions[id]<0))fail('Thiếu phiên bản hồ sơ. Hãy tải lại danh sách trước khi gán hàng loạt.',409);
 const expected=ids.map(id=>({id,version:versions[id]})),key=crypto.randomUUID();
 const guard=db.prepare("INSERT INTO safety_guards(id,ok) SELECT ?,CASE WHEN NOT EXISTS(SELECT 1 FROM json_each(?) e LEFT JOIN people p ON p.id=json_extract(e.value,'$.id') LEFT JOIN safety_person_versions v ON v.person_id=p.id WHERE p.id IS NULL OR COALESCE(v.version,-1)<>json_extract(e.value,'$.version') OR EXISTS(SELECT 1 FROM safety_trash t WHERE t.person_id=p.id)) THEN 1 ELSE 0 END").bind(key,JSON.stringify(expected));
 try{const result=await db.batch([...contextOps(db,user),guard,db.prepare('UPDATE people SET province=? WHERE id IN (SELECT value FROM json_each(?)) AND province<>?').bind(b.province,JSON.stringify(ids),b.province),audit(db,user,'province-bulk-updated',{count:ids.length,province:b.province}),db.prepare('DELETE FROM safety_guards WHERE id=?').bind(key),endContext(db)]);return {updated:result[2].meta.changes};}
 catch(e){if(String(e.message).includes('CHECK'))fail('Một hồ sơ đã thay đổi hoặc vào thùng rác. Chưa ghi đè danh sách; hãy tải lại.',409);throw e;}
}
