import {planMerge} from './duplicate-merge.mjs';
import {SafetyError,fail,monitoringReady} from './safety-store.mjs';
import {inspectMergeGraph,MAX_GRAPH_PEOPLE,MAX_GRAPH_RELATIONS} from './duplicate-merge-graph.mjs';

// Read-only inventory of known relationship and history references. Counts are
// informational, not permission to merge. Never changes identities or records.
export async function duplicateMergeImpact(db,input){
 const ids=[input?.keepId,input?.otherId],versions=input?.recordVersions;
 if(ids.some(id=>typeof id!=='string'||!id||id.length>128)||ids[0]===ids[1])
  fail('Cặp hồ sơ không hợp lệ.',400);
 if(!versions||ids.some(id=>!Object.hasOwn(versions,id)||!Number.isSafeInteger(versions[id])||versions[id]<0))
  fail('Thiếu phiên bản hồ sơ.',409);
 if(!await monitoringReady(db))fail('Cần khởi tạo An toàn dữ liệu trước khi kiểm tra.',503);
 const tables=new Set((await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('genealogy_v2_partnerships','genealogy_v2_parent_sets','safety_branch_editors','users')").all()).results.map(r=>r.name));
 const safeParents="CASE WHEN json_valid(q.parent_ids) THEN CASE WHEN json_type(q.parent_ids)='array' THEN q.parent_ids ELSE '[]' END ELSE '[]' END";
 const stmt=[
  db.prepare("SELECT p.id,v.version,(t.person_id IS NOT NULL) archived,"+
   "(SELECT COUNT(*) FROM people q WHERE q.spouse_id=p.id) spouseReferences,"+
   "(SELECT COUNT(*) FROM people q WHERE EXISTS(SELECT 1 FROM json_each("+safeParents+") j WHERE j.value=p.id)) parentReferences,"+
   "(SELECT COUNT(*) FROM safety_person_history h WHERE h.person_id=p.id) historyEntries,"+
   "p.branch,CASE WHEN trim(p.photo)<>'' THEN 1 ELSE 0 END hasPhoto "+
   "FROM people p LEFT JOIN safety_person_versions v ON v.person_id=p.id "+
   "LEFT JOIN safety_trash t ON t.person_id=p.id WHERE p.id IN (?,?)").bind(...ids),
  db.prepare("SELECT revision FROM safety_control WHERE id=1"),
  db.prepare("SELECT COUNT(*) n FROM people WHERE CASE WHEN json_valid(parent_ids) THEN json_type(parent_ids)<>'array' ELSE 1 END")
 ];
 const hasPartners=tables.has('genealogy_v2_partnerships'),hasParents=tables.has('genealogy_v2_parent_sets');
 if(hasPartners)stmt.push(db.prepare("SELECT id,(SELECT COUNT(*) FROM genealogy_v2_partnerships v WHERE v.person_a=p.id OR v.person_b=p.id) n FROM people p WHERE p.id IN (?,?)").bind(...ids));
 if(hasParents)stmt.push(db.prepare("SELECT id,(SELECT COUNT(*) FROM genealogy_v2_parent_sets v WHERE v.child_id=p.id OR v.parent_a=p.id OR v.parent_b=p.id) n FROM people p WHERE p.id IN (?,?)").bind(...ids));
 // Keep photo bytes and grant identities inside SQLite. Both aggregates
 // use the same snapshot and keep/source ordering as the profile checks.
 const photoIndex=stmt.length;
 stmt.push(db.prepare(`SELECT CASE
  WHEN coalesce(trim(a.photo),'')='' OR coalesce(trim(b.photo),'')='' THEN NULL
  WHEN a.photo=b.photo THEN 0 ELSE 1 END AS conflict
  FROM people a JOIN people b ON b.id=? WHERE a.id=?`).bind(ids[1],ids[0]));
 const hasGrants=tables.has('safety_branch_editors')&&tables.has('users');
 if(hasGrants)stmt.push(db.prepare(`SELECT
  count(CASE WHEN kept=1 AND source=0 THEN 1 END) keepOnly,
  count(CASE WHEN kept=0 AND source=1 THEN 1 END) sourceOnly,
  count(CASE WHEN kept=1 AND source=1 THEN 1 END) shared
  FROM (SELECT g.user_id,max(p.id=?) kept,max(p.id=?) source
   FROM people p JOIN safety_branch_editors g ON g.branch=p.branch
   JOIN users u ON u.id=g.user_id
   WHERE p.id IN (?,?) AND u.status='active' AND u.role='member'
   GROUP BY g.user_id)`).bind(...ids,...ids));
 const graphOffset=stmt.length;
 stmt.push(db.prepare("SELECT p.id,p.name,p.gender,p.generation,p.branch,p.relation,p.birth,p.death,p.parent_ids,p.spouse_id,(t.person_id IS NOT NULL) archived FROM people p LEFT JOIN safety_trash t ON p.id=t.person_id ORDER BY p.id LIMIT "+(MAX_GRAPH_PEOPLE+1)));
 if(hasPartners)stmt.push(db.prepare("SELECT person_a,person_b FROM genealogy_v2_partnerships ORDER BY id LIMIT "+(MAX_GRAPH_RELATIONS+1)));
 if(hasParents)stmt.push(db.prepare("SELECT child_id,parent_a,parent_b FROM genealogy_v2_parent_sets ORDER BY id LIMIT "+(MAX_GRAPH_RELATIONS+1)));
 const result=await db.batch(stmt),rows=result[0].results;
 if(rows.length!==2)fail('Không tìm thấy đủ hai hồ sơ.',404);
 if(rows.some(p=>p.archived||p.version!==versions[p.id]))fail('Hồ sơ đã thay đổi hoặc đang lưu trữ; hãy tải lại.',409);
 let offset=3;
 const partners=hasPartners?new Map(result[offset++].results.map(p=>[p.id,p.n])):null;
 const parents=hasParents?new Map(result[offset++].results.map(p=>[p.id,p.n])):null;
 let graphIndex=graphOffset;
 const roster=result[graphIndex++].results;
 const partnerships=hasPartners?result[graphIndex++].results:[];
 const groups=hasParents?result[graphIndex++].results:[];
 const graph=inspectMergeGraph(roster,partnerships,groups,...ids);
 let mergeBlock=null;
 try{planMerge(roster,partnerships,groups,...ids);}
 catch(e){if(!(e instanceof SafetyError))throw e;mergeBlock=e.message;}
 const differentBranch=rows[0].branch!==rows[1].branch;
 const conflict=result[photoIndex].results[0].conflict;
 const photoConflict=conflict===null?null:conflict===1;
 const branchEditors=hasGrants?result[photoIndex+1].results[0]:null;
 return {mergeBlock,graph,differentBranch,photoConflict,branchEditors,records:ids.map(id=>{
  const row=rows.find(p=>p.id===id);
  return {id,version:row.version,spouseReferences:row.spouseReferences,parentReferences:row.parentReferences,
   historyEntries:row.historyEntries,hasPhoto:row.hasPhoto===1,v2Partnerships:partners?.get(id)??null,v2ParentSets:parents?.get(id)??null};
 }),revision:result[1].results[0]?.revision??null,invalidParentRecords:result[2].results[0].n,
  complete:false,canMerge:false};
}
