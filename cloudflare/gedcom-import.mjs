/**
 * Atomic GEDCOM preview/import. Never modifies existing people or accounts.
 * A server-issued revision + fingerprint must match before writing new records.
 */
import {validateGedcomPlan} from '../apps/web/src/gedcom-import.mjs';
import {contextOps,endContext,audit,revisionGuard,sha256,fail,monitoringReady} from './safety-store.mjs';

const version=async db=>(await db.prepare('SELECT revision FROM safety_control WHERE id=1').first())?.revision??0;
const roster=async db=>(await db.prepare('SELECT id,name,birth FROM people ORDER BY id').all()).results;
const v2Ready=async db=>{
 const r=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('genealogy_v2_partnerships','genealogy_v2_parent_sets','genealogy_v2_change_log')").all()).results;
 return r.length===3;
};
const relationKey=row=>row.type==='partnership'?
 'p:'+JSON.stringify([row.personA,row.personB].sort()):
 'c:'+row.childId+':'+JSON.stringify([row.parentA,row.parentB].filter(Boolean).sort())+':'+row.kind;
function normalizePlan(value){
 if(!value||!Array.isArray(value.people)||!Array.isArray(value.relationships))
  fail('Kế hoạch GEDCOM không hợp lệ.');
 // Do not let clients pass custom SQL IDs, fields, or verification status.
 return {
  people:value.people.map(p=>({
   ref:p.ref,name:p.name,gender:p.gender,generation:p.generation,
   birth:p.birth,death:p.death
  })),
  relationships:value.relationships.map(r=>r.type==='partnership'?
   {type:'partnership',personA:r.personA,personB:r.personB}:
   {type:'parent_set',childId:r.childId,parentA:r.parentA,
    parentB:r.parentB??null,kind:r.kind})
 };
}
function structure(plan,assessment,hasV2){
 const parentGroups=new Map(plan.people.map(p=>[p.ref,[]]));
 for(const r of plan.relationships){
  if(r.type==='parent_set')parentGroups.get(r.childId).push(r);
 }
 const multiParent=[...parentGroups.values()].some(groups=>groups.length>1);
 const nonLegacy=plan.relationships.some(r=>r.type==='parent_set'&&
  (r.kind==='adoptive'||r.kind==='guardian'));
 const requiresV2=assessment.multipleSpouses||multiParent||nonLegacy;
 return {requiresV2,canImport:!assessment.duplicates.length&&(!requiresV2||hasV2),
  rationale:requiresV2&&!hasV2?
   'Tệp có nhiều phối ngẫu, nhóm cha mẹ hoặc quan hệ nuôi/giám hộ. Cần kích hoạt quan hệ v2 trên dữ liệu chạy thử trước khi nhập để tránh mất thông tin.':
   assessment.duplicates.length?'Phát hiện hồ sơ có khả năng trùng. Hãy kiểm tra thủ công; hệ thống không tự gộp hoặc ghi đè.':'Có thể nhập hồ sơ mới theo một giao dịch.'};
}
async function prepare(db,b,{allowV2=false}={}){
 const plan=normalizePlan(b.plan);
 const existing=await roster(db);
 let assessment;
 try{assessment=validateGedcomPlan(plan,existing);}catch(e){fail(e.message,400);}
 const hasV2=allowV2&&await v2Ready(db);
 const s=structure(plan,assessment,hasV2);
 const fingerprint=await sha256(JSON.stringify(plan));
 return {plan,assessment,revision:await version(db),fingerprint,v2Ready:hasV2,...s};
}
export async function gedcomOperation(db,user,body,{preview,allowV2=false}={}){
 if(!await monitoringReady(db))fail('Cần hoàn tất khởi tạo An toàn dữ liệu trước khi nhập GEDCOM.',503);
 const p=await prepare(db,body,{allowV2});
 const summary={preview:true,canImport:p.canImport,requiresV2:p.requiresV2,
  v2Ready:p.v2Ready,rationale:p.rationale,duplicates:p.assessment.duplicates.slice(0,50),
  counts:p.assessment.counts,revision:p.revision,fingerprint:p.fingerprint};
 if(preview)return summary;
 if(!p.canImport)fail(p.rationale,409);
 if(body.confirm!=='IMPORT GEDCOM'||body.fingerprint!==p.fingerprint||
  !Number.isSafeInteger(body.revision)||body.revision!==p.revision)
  fail('Bản xem trước đã cũ hoặc chưa xác nhận. Hãy kiểm tra lại trước khi nhập.',409);
 const refs=new Map(p.plan.people.map(row=>[row.ref,crypto.randomUUID()]));
 const grouped=new Map(p.plan.people.map(row=>[row.ref,[]]));
 const partners=new Map(p.plan.people.map(row=>[row.ref,new Set()]));
 const unique=new Set(),relations=[];
 for(const r of p.plan.relationships){
  const k=relationKey(r);if(unique.has(k))continue;unique.add(k);relations.push(r);
  if(r.type==='partnership'){
   partners.get(r.personA).add(r.personB);partners.get(r.personB).add(r.personA);
  }else grouped.get(r.childId).push(r);
 }
 const rows=p.plan.people.map(person=>{
  const groups=grouped.get(person.ref);
  const legacyGroups=groups.filter(row=>row.kind==='biological'||row.kind==='unspecified');
  const useLegacy=legacyGroups.length===1&&groups.length===1;
  const parents=useLegacy?[legacyGroups[0].parentA,legacyGroups[0].parentB]
   .filter(Boolean).map(x=>refs.get(x)):[];
  const spouseRefs=[...partners.get(person.ref)];
  const spouse=spouseRefs.length===1&&partners.get(spouseRefs[0]).size===1?refs.get(spouseRefs[0]):'';
  return {id:refs.get(person.ref),name:person.name,gender:person.gender,
   generation:person.generation,relation:'Thành viên',
   birth:person.birth,death:person.death,branch:'Chưa phân chi',
   spouse_id:spouse,parent_ids:JSON.stringify(parents)};
 });
 const id=crypto.randomUUID(),now=new Date().toISOString();
 const cols=['id','name','gender','generation','relation','birth','death','branch','spouse_id','parent_ids'];
 const insert=db.prepare('INSERT INTO people('+cols.join(',')+') SELECT '+
  cols.map(c=>"json_extract(value,'$."+c+"')").join(',')+' FROM json_each(?)')
  .bind(JSON.stringify(rows));
 const ops=[...contextOps(db,user),revisionGuard(db,p.revision,id),insert];
 if(p.v2Ready&&relations.length){
  const ps=[],gr=[];
  for(const r of relations)if(r.type==='partnership'){
   const [a,b]=[refs.get(r.personA),refs.get(r.personB)].sort();
   ps.push({id:crypto.randomUUID(),a,b});
  }else if(r.parentA){
   const parents=[r.parentA,r.parentB].filter(Boolean).map(x=>refs.get(x)).sort();
   gr.push({id:crypto.randomUUID(),child:refs.get(r.childId),
    a:parents[0],b:parents[1]??null,kind:r.kind});
  }
  if(ps.length)ops.push(db.prepare(
   "INSERT INTO genealogy_v2_partnerships(id,person_a,person_b,kind,verification,source,began,ended,legacy_reference,revision,created_at,created_by) "+
   "SELECT json_extract(value,'$.id'),json_extract(value,'$.a'),json_extract(value,'$.b'),'spouse','proposed','GEDCOM import; pending review','','','',1,?,? FROM json_each(?)"
  ).bind(now,user.id,JSON.stringify(ps)));
  if(gr.length)ops.push(db.prepare(
   "INSERT INTO genealogy_v2_parent_sets(id,child_id,parent_a,parent_b,kind,verification,source,began,ended,legacy_reference,revision,created_at,created_by) "+
   "SELECT json_extract(value,'$.id'),json_extract(value,'$.child'),json_extract(value,'$.a'),json_extract(value,'$.b'),json_extract(value,'$.kind'),'proposed','GEDCOM import; pending review','','','',1,?,? FROM json_each(?)"
  ).bind(now,user.id,JSON.stringify(gr)));
 }
 ops.push(audit(db,user,'gedcom-import',{people:rows.length,relationships:relations.length,
  v2Proposed:p.v2Ready,accountDataPreserved:true}),
  db.prepare('INSERT INTO activity_logs(id,actor,action,created_at) VALUES(?,?,?,?)')
   .bind(crypto.randomUUID(),user.name,'Đã nhập GEDCOM '+rows.length+' hồ sơ; không gộp hoặc ghi đè',now),
  db.prepare('DELETE FROM safety_guards WHERE id=?').bind(id),endContext(db));
 try{await db.batch(ops);}catch(e){
  if(String(e.message).includes('CHECK')||String(e.message).includes('safety_guards'))
   fail('Dữ liệu đã thay đổi đồng thời. Chưa nhập hồ sơ; vui lòng xem trước lại.',409);
  fail('Không thể nhập GEDCOM; toàn bộ giao dịch đã được hoàn tác.',409);
 }
 return {imported:rows.length,relationships:relations.length,proposedV2:p.v2Ready,
  accountsPreserved:true,existingPeopleUnchanged:true};
}
