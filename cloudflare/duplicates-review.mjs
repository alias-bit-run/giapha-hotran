/**
 * Review decisions only. Never merges profiles, changes ancestry or deletes
 * members. Decisions live in the existing append-only safety event journal.
 */
import {contextOps,endContext,audit,personGuard,fail} from './safety-store.mjs';
import {duplicatePairId} from '../apps/web/src/duplicates.mjs';

const choices=new Set(['not_duplicate','needs_evidence','reopen']);
export async function listDuplicateReviews(db){
 const events=(await db.prepare(
  "SELECT created_at,actor_name,details FROM safety_events WHERE kind='duplicate-review' ORDER BY created_at DESC,id DESC LIMIT 1000"
 ).all()).results;
 const latest=new Map();
 for(const event of events){
  let value;try{value=JSON.parse(event.details);}catch{continue;}
  if(!Array.isArray(value.ids)||value.ids.length!==2||!choices.has(value.decision))continue;
  const id=duplicatePairId(value.ids[0],value.ids[1]);
  if(latest.has(id))continue;
  latest.set(id,{id,ids:value.ids,decision:value.decision,note:value.note||'',
   versions:value.versions||{},actor:event.actor_name,at:event.created_at});
  if(latest.size>=500)break;
 }
 return {items:[...latest.values()],truncated:events.length===1000};
}
export async function reviewDuplicatePair(db,user,input){
 const a=input?.firstId,b=input?.secondId,decision=input?.decision,note=input?.note;
 if(typeof a!=='string'||typeof b!=='string'||a.length<1||b.length<1||
  a.length>128||b.length>128||a===b||!choices.has(decision)||
  typeof note!=='string'||note.trim().length<5||note.length>800)
  fail('Quyết định rà soát trùng chưa hợp lệ.',400);
 const ids=[a,b].sort(),versions=input?.recordVersions;
 if(!versions||typeof versions!=='object'||Array.isArray(versions)||
  ids.some(id=>!Number.isSafeInteger(versions[id])||versions[id]<0))
  fail('Thiếu phiên bản hồ sơ để đối chiếu.',409);
 const rows=(await db.prepare(
  'SELECT p.id,v.version,(t.person_id IS NOT NULL) archived FROM people p '+
  'LEFT JOIN safety_person_versions v ON v.person_id=p.id '+
  'LEFT JOIN safety_trash t ON t.person_id=p.id WHERE p.id IN (?,?)'
 ).bind(...ids).all()).results;
 if(rows.length!==2)fail('Không tìm thấy đủ hai hồ sơ.',404);
 if(rows.some(row=>row.archived||row.version!==versions[row.id]))
  fail('Một hồ sơ đã thay đổi hoặc đang lưu trữ; hãy tải lại để đối chiếu.',409);
 const guard1=crypto.randomUUID(),guard2=crypto.randomUUID(),now=new Date().toISOString();
 try{
  await db.batch([
   ...contextOps(db,user),personGuard(db,ids[0],versions[ids[0]],guard1),
   personGuard(db,ids[1],versions[ids[1]],guard2),
   audit(db,user,'duplicate-review',{ids,decision,note:note.trim(),
    versions:Object.fromEntries(ids.map(id=>[id,versions[id]]))}),
   db.prepare('INSERT INTO activity_logs(id,actor,action,created_at) VALUES(?,?,?,?)')
    .bind(crypto.randomUUID(),user.name,'Rà soát khả năng trùng của hai hồ sơ',now),
   db.prepare('DELETE FROM safety_guards WHERE id IN (?,?)').bind(guard1,guard2),
   endContext(db)
  ]);
 }catch(e){
  if(String(e.message).includes('CHECK')||String(e.message).includes('safety_guards'))
   fail('Một hồ sơ đã thay đổi trong lúc xét duyệt. Chưa ghi nhận quyết định.',409);
  fail('Không lưu được kết quả rà soát; giao dịch đã hoàn tác.',409);
 }
 return {recorded:true,id:duplicatePairId(...ids),decision,
  recordsUnchanged:true,accountsUnchanged:true};
}
