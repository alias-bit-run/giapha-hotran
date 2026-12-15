import {audit,contextOps,endContext,fail,monitoringReady,revisionGuard,sha256} from './safety-store.mjs';
import {inspectMergeGraph,MAX_GRAPH_PEOPLE,MAX_GRAPH_RELATIONS} from './duplicate-merge-graph.mjs';

const conflict=message=>fail(message,409);
const normalize=s=>s.normalize('NFC').toLowerCase().trim().replace(/\s+/gu,' ');
const link=p=>({id:p.id,parent_ids:p.parent_ids,spouse_id:p.spouse_id});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const empty={results:[]};

// Only links that can be reversed without editing v2 evidence are eligible.
export function planMerge(people,pairs,groups,keep,source){
 const a=people.find(p=>p.id===keep),b=people.find(p=>p.id===source);
 if(!a||!b||a===b||a.archived||b.archived)conflict('Cần hai hồ sơ đang hoạt động.');
 if(!normalize(a.name)||normalize(a.name)!==normalize(b.name)||['branch','gender','generation','relation'].some(k=>a[k]!==b[k])||
   ['birth','death'].some(k=>a[k]&&b[k]&&a[k]!==b[k]))
  conflict('Cần đối chiếu lại họ tên, chi, giới tính, đời, vai trò hoặc ngày sinh, mất.');
 const graph=inspectMergeGraph(people,pairs,groups,keep,source);
 if(!graph.checked||graph.issues.length)conflict('Còn xung đột phả hệ hoặc chưa kiểm tra đủ quan hệ.');
 const ids=new Set([keep,source]);
 if(pairs.some(p=>ids.has(p.person_a)||ids.has(p.person_b))||
    groups.some(g=>ids.has(g.child_id)||ids.has(g.parent_a)||ids.has(g.parent_b)))
  conflict('Cần xử lý quan hệ v2 riêng trước khi gộp cặp này.');
 if(JSON.parse(b.parent_ids).some(id=>!JSON.parse(a.parent_ids).includes(id))||
    (b.spouse_id&&b.spouse_id!==a.spouse_id))
  conflict('Hồ sơ nguồn có cha mẹ hoặc phối ngẫu chưa có ở hồ sơ giữ lại. Hãy kiểm tra chiều gộp.');
 const changes=[];
 for(const p of people){
  const parents=JSON.parse(p.parent_ids);
  if(!parents.includes(source)&&p.spouse_id!==source)continue;
  if(p.archived||parents.includes(keep)||new Set(parents).size!==parents.length||parents.length>2||
    (p.spouse_id===source&&a.spouse_id!==p.id)||([source,keep].includes(p.spouse_id)&&parents.some(x=>ids.has(x))))
   conflict('Có liên kết lưu trữ, cha mẹ lặp hoặc phối ngẫu chưa đối ứng.');
  const after=link(p);
  if(parents.includes(source))after.parent_ids=JSON.stringify(parents.map(id=>id===source?keep:id));
  if(p.spouse_id===source)after.spouse_id=keep;
  changes.push({before:link(p),after});
 }
 if(changes.length>100||JSON.stringify(changes).length>60000)conflict('Quá nhiều liên kết để hoàn tác trong một lần.');
 return changes;
}

async function state(db){
 if(!await monitoringReady(db))conflict('Chưa sẵn sàng theo dõi thay đổi.');
 const tables=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('genealogy_v2_partnerships','genealogy_v2_parent_sets')").all()).results;
 if(tables.length===1)conflict('Thiếu bảng quan hệ v2.');
 const [people,control,pairs=empty,groups=empty]=await db.batch([
  db.prepare(`SELECT p.id,p.name,p.branch,p.gender,p.generation,p.relation,p.birth,p.death,p.parent_ids,p.spouse_id,
   v.version,t.reason,(t.person_id IS NOT NULL) archived FROM people p
   JOIN safety_person_versions v ON v.person_id=p.id LEFT JOIN safety_trash t ON t.person_id=p.id ORDER BY p.id LIMIT ${MAX_GRAPH_PEOPLE+1}`),
  db.prepare('SELECT revision,(SELECT count(*) FROM people) n FROM safety_control WHERE id=1'),
  ...(tables.length?[
   db.prepare('SELECT person_a,person_b FROM genealogy_v2_partnerships ORDER BY id LIMIT '+(MAX_GRAPH_RELATIONS+1)),
   db.prepare('SELECT child_id,parent_a,parent_b FROM genealogy_v2_parent_sets ORDER BY id LIMIT '+(MAX_GRAPH_RELATIONS+1))
  ]:[])
 ]);
 const {revision,n}=control.results[0];
 if(n!==people.results.length||n>MAX_GRAPH_PEOPLE||pairs.results.length>MAX_GRAPH_RELATIONS||groups.results.length>MAX_GRAPH_RELATIONS)
  conflict('Không thể kiểm tra toàn bộ phả đồ.');
 return {people:people.results,revision,pairs:pairs.results,groups:groups.results};
}

const fingerprint=({people,pairs,groups})=>sha256(JSON.stringify([
 people.map(p=>[p.id,p.parent_ids,p.spouse_id,p.archived]),pairs.map(p=>[p.person_a,p.person_b]),groups.map(g=>[g.child_id,g.parent_a,g.parent_b])
]));

async function commit(db,user,s,journal,undo){
 const {id,keep,source,changes}=journal,key=crypto.randomUUID();
 const rows=changes.map(c=>undo?c.before:c.after);
 const reason='merge:'+id;
 const ops=[revisionGuard(db,s.revision,key),...contextOps(db,user)];
 if(!undo)ops.push(db.prepare(`INSERT INTO safety_guards(id,ok) SELECT ?,CASE WHEN COALESCE(
  (SELECT json_extract(details,'$.decision') FROM safety_events WHERE kind='duplicate-review'
   AND json_extract(details,'$.ids[0]')=? AND json_extract(details,'$.ids[1]')=? ORDER BY created_at DESC,id DESC LIMIT 1),'reopen')='reopen' THEN 1 ELSE 0 END`).bind(key+'r',...[keep,source].sort()));
 if(rows.length)ops.push(db.prepare(`UPDATE people SET parent_ids=json_extract(x.value,'$.parent_ids'),spouse_id=json_extract(x.value,'$.spouse_id')
  FROM json_each(?) AS x WHERE people.id=json_extract(x.value,'$.id')`).bind(JSON.stringify(rows)));
 ops.push(undo?db.prepare('DELETE FROM safety_trash WHERE person_id=? AND reason=?').bind(source,reason):
  db.prepare('INSERT INTO safety_trash(person_id,deleted_at,actor_id,actor_name,reason) VALUES(?,?,?,?,?)')
   .bind(source,new Date().toISOString(),user.id,user.name,reason),
  db.prepare('UPDATE safety_person_versions SET version=version+1 WHERE person_id IN (?,?)').bind(keep,source),
  revisionGuard(db,s.revision+rows.length+1,key+'end'),
  audit(db,user,undo?'duplicate-unmerged':'duplicate-merged',undo?{id,keep,source}:journal),
  endContext(db),db.prepare('DELETE FROM safety_guards WHERE id IN (?,?,?)').bind(key,key+'r',key+'end'));
 try{await db.batch(ops);}catch{conflict('Dữ liệu hoặc quyết định rà soát đã đổi. Kiểm tra lại trước khi tiếp tục.');}
 return {id,keep,source,updated:rows.length,undone:undo};
}

export async function mergeDuplicate(db,user,input){
 const {keepId:keep,otherId:source,receiptId,proof,confirm}=input;
 if(![keep,source,receiptId,proof].every(x=>typeof x==='string'&&x.length&&x.length<=128)||
  confirm!=='MERGE '+source+' INTO '+keep||input.independentCopy!==true)fail('Thiếu xác nhận gộp và sao lưu.',400);
 const event=await db.prepare("SELECT details FROM safety_events WHERE kind='duplicate-backup-prepared' AND actor_id=? AND json_extract(details,'$.id')=? AND created_at>=?").bind(user.id,receiptId,new Date(Date.now()-1800000).toISOString()).first();
 const receipt=event&&JSON.parse(event.details);
 if(!receipt||!same(receipt.ids,[keep,source])||receipt.proofHash!==await sha256(proof))conflict('Cần kiểm tra lại bản sao đúng cặp hồ sơ trong 30 phút.');
 const s=await state(db);
 if(s.revision!==receipt.revision||[keep,source].some(id=>s.people.find(p=>p.id===id)?.version!==receipt.versions[id]))
  conflict('Dữ liệu đã thay đổi. Hãy tạo bản sao mới.');
 const changes=planMerge(s.people,s.pairs,s.groups,keep,source);
 const affected=new Set([keep,source,...changes.map(c=>c.before.id)]);
 const versions=s.people.filter(p=>affected.has(p.id)).map(p=>[p.id,p.version+1]);
 const byId=new Map(s.people.map(p=>[p.id,p]));
 for(const {after} of changes)Object.assign(byId.get(after.id),after);
 byId.get(source).archived=1;
 const journal={id:crypto.randomUUID(),keep,source,changes,versions,receiptId,topology:await fingerprint(s)};
 return commit(db,user,s,journal,false);
}

export async function undoDuplicate(db,user,input){
 const id=input.mergeId;
 if(typeof id!=='string'||id.length!==36||input.confirm!=='UNDO '+id)fail('Thiếu xác nhận hoàn tác.',400);
 const event=await db.prepare("SELECT details FROM safety_events WHERE kind='duplicate-merged' AND json_extract(details,'$.id')=?").bind(id).first();
 if(!event)conflict('Không tìm thấy nhật ký hợp nhất.');
 const j=JSON.parse(event.details),s=await state(db),byId=new Map(s.people.map(p=>[p.id,p]));
 if(byId.get(j.source)?.reason!=='merge:'+id||j.versions.some(([pid,v])=>byId.get(pid)?.version!==v)||
    await fingerprint(s)!==j.topology)conflict('Phả đồ hoặc hồ sơ liên quan đã đổi. Dừng để tránh ghi đè dữ liệu mới.');
 return commit(db,user,s,j,true);
}
