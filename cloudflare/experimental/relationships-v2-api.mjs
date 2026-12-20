/**
 * Admin-only staging relationship service.
 * No schema creation, backfill, or public reads. A staged D1 and a verified,
 * dedicated staging origin must be provisioned separately.
 */
import { proposeV2, planLegacyV2 } from './relationships-v2-store.mjs';

export const V2_TABLE_NAMES = Object.freeze([
  'genealogy_v2_partnerships','genealogy_v2_parent_sets','genealogy_v2_change_log'
]);

export function stagingV2Enabled(env, origin) {
  try {
    const actual=new URL(origin), configured=new URL(env?.RELATIONSHIP_V2_STAGING_ORIGIN);
    const labels=actual.hostname.toLowerCase().split('.');
    return env?.APP_ENV==='staging' &&
      env?.RELATIONSHIP_V2_STAGE==='enabled' &&
      actual.protocol==='https:' && actual.origin===configured.origin &&
      env.RELATIONSHIP_V2_STAGING_ORIGIN===actual.origin &&
      labels.some(x=>x==='staging'||x.startsWith('staging-')||x.endsWith('-staging'));
  } catch { return false; }
}

export async function relationshipSchemaReady(db) {
  const rows=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('genealogy_v2_partnerships','genealogy_v2_parent_sets','genealogy_v2_change_log')").all()).results;
  return V2_TABLE_NAMES.every(name=>rows.some(r=>r.name===name));
}

const tname=kind=>kind==='partnership'?'genealogy_v2_partnerships':
  kind==='parent_set'?'genealogy_v2_parent_sets':null;
const validString=(v,max)=>typeof v==='string'&&v.trim().length>=3&&v.trim().length<=max&&
  !v.includes('\0')&&v===v.trim();

const convertPartnership=r=>({
 id:r.id,type:'partnership',personA:r.person_a,personB:r.person_b,
 verification:r.verification,source:r.source,began:r.began,ended:r.ended,
 revision:r.revision,legacyReference:r.legacy_reference,createdAt:r.created_at
});
const convertParents=r=>({
 id:r.id,type:'parent_set',childId:r.child_id,parentA:r.parent_a,parentB:r.parent_b,
 kind:r.kind,verification:r.verification,source:r.source,began:r.began,ended:r.ended,
 revision:r.revision,legacyReference:r.legacy_reference,createdAt:r.created_at
});

export async function listRelationshipV2(db,{page=1}={}){
 const pageNumber=Math.min(40,Math.max(1,Math.floor(Number(page))||1));
 const summary=(await db.prepare("SELECT (SELECT COUNT(*) FROM genealogy_v2_partnerships) partnerships, (SELECT COUNT(*) FROM genealogy_v2_parent_sets) parentSets, (SELECT COUNT(*) FROM genealogy_v2_partnerships WHERE verification='proposed') pendingPartnerships, (SELECT COUNT(*) FROM genealogy_v2_parent_sets WHERE verification='proposed') pendingParentSets").first());
 const limit=51,offset=(pageNumber-1)*50;
 const partners=(await db.prepare('SELECT * FROM genealogy_v2_partnerships ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?').bind(limit,offset).all()).results;
 const families=(await db.prepare('SELECT * FROM genealogy_v2_parent_sets ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?').bind(limit,offset).all()).results;
 return {staging:true,page:pageNumber,summary,
  partnerships:partners.slice(0,50).map(convertPartnership),
  parentSets:families.slice(0,50).map(convertParents),
  hasMorePartnerships:partners.length>50,hasMoreParentSets:families.length>50,
  readOnlyLegacy:true};
}

/** All known v2 links involving exactly one member; independent of pagination. */
export async function personRelationshipsV2(db,personId){
 if(typeof personId!=='string'||!personId.trim()||personId.length>128)
  throw Error('INVALID_PERSON');
 const exists=await db.prepare('SELECT id FROM people WHERE id=?').bind(personId).first();
 if(!exists)throw Error('NOT_FOUND');
 const pairs=(await db.prepare(
  'SELECT * FROM genealogy_v2_partnerships WHERE person_a=? OR person_b=? ORDER BY created_at DESC,id DESC LIMIT 201'
 ).bind(personId,personId).all()).results;
 const parents=(await db.prepare(
  'SELECT * FROM genealogy_v2_parent_sets WHERE child_id=? OR parent_a=? OR parent_b=? ORDER BY created_at DESC,id DESC LIMIT 201'
 ).bind(personId,personId,personId).all()).results;
 return {personId,partnerships:pairs.slice(0,200).map(convertPartnership),
  parentSets:parents.slice(0,200).map(convertParents),
  truncated:pairs.length>200||parents.length>200};
}

/** Read-only preview of old relationships; no automatic guesses or DB writes. */
export async function planStagingImport(db){
 const people=(await db.prepare('SELECT id,spouse_id,parent_ids FROM people ORDER BY id').all()).results;
 return planLegacyV2(people);
}

/**
 * A proposed relationship can become confirmed or disputed exactly once.
 * Every modification checks optimistic revision within the same SQLite batch,
 * and logs the full before/after rows. Legacy people remain unchanged.
 */
export async function reviewRelationshipV2(db,actor,body){
 const table=tname(body?.type),id=body?.id,version=body?.revision;
 const state=body?.verification,reviewSource=body?.reviewSource;
 if(!table||typeof id!=='string'||id.length<8||id.length>160||
    !Number.isSafeInteger(version)||version<1||!['confirmed','disputed'].includes(state)||
    !validString(reviewSource,1500))
  throw Error('INVALID_REVIEW');
 const existing=await db.prepare('SELECT * FROM '+table+' WHERE id=?').bind(id).first();
 if(!existing)throw Error('NOT_FOUND');
 if(existing.verification!=='proposed'||existing.revision!==version)throw Error('STALE_REVIEW');
 const next={...existing,verification:state,revision:version+1,
   source:state==='confirmed'?reviewSource:existing.source};
 const key=crypto.randomUUID();
 const guard=db.prepare(
   'INSERT INTO safety_guards(id,ok) VALUES(?, CASE WHEN EXISTS(SELECT 1 FROM '+table+
   " WHERE id=? AND revision=? AND verification='proposed') THEN 1 ELSE 0 END)"
 ).bind(key,id,version);
 const modify=db.prepare('UPDATE '+table+
  ' SET verification=?,source=?,revision=revision+1 WHERE id=? AND revision=? AND verification=?')
   .bind(state,next.source,id,version,'proposed');
 const event=db.prepare(
  'INSERT INTO genealogy_v2_change_log(id,entity_kind,entity_id,action,actor_id,created_at,before_json,after_json) VALUES(?,?,?,?,?,?,?,?)')
  .bind(crypto.randomUUID(),body.type,id,state==='confirmed'?'confirm':'dispute',
    actor.id,new Date().toISOString(),JSON.stringify(existing),
    JSON.stringify({...next,reviewSource,reviewer:actor.id}));
 try{
  await db.batch([guard,modify,event,db.prepare('DELETE FROM safety_guards WHERE id=?').bind(key)]);
 }catch{throw Error('STALE_REVIEW');}
 return {saved:true,type:body.type,id,verification:state,revision:version+1};
}

export async function proposeStagingRelationshipV2(db,actor,body,{authorizedDemo=false}={}) {
 const type=body?.type;
 if(!['partnership','parent_set'].includes(type))throw Error('INVALID_PROPOSAL');
 // Limit user-supplied fields; never accept source IDs, verification or actor.
 const common={type,source:body?.source,began:body?.began??'',ended:body?.ended??''};
 const proposal=type==='partnership'
  ?{...common,personA:body?.personA,personB:body?.personB}
  :{...common,childId:body?.childId,parentA:body?.parentA,parentB:body?.parentB||null,kind:body?.kind};
 try {
  return await proposeV2(db,proposal,{environment:authorizedDemo?'authorized-demo':'isolated-staging',approvedTestData:authorizedDemo,actorId:actor.id});
 } catch(e) {
  if(String(e).includes('UNIQUE constraint'))throw Error('DUPLICATE_RELATIONSHIP');
  if(String(e).startsWith('Error: BLOCK:'))throw Error('INVALID_PROPOSAL');
  throw e;
 }
}

// A single D1 transaction checks every selected revision before committing.
// Join against bound JSON to keep the statement count independent of batch size.
export async function confirmRelationshipBatch(db,actor,body){
 const {items,reviewSource}=body||{};
 if(!validString(reviewSource,1500)||!Array.isArray(items)||!items.length||items.length>100)
  throw Error('INVALID_REVIEW');
 const seen=new Set();
 for(const item of items){
  const {type,id,revision}=item||{};
  if(!tname(type)||typeof id!=='string'||id.length<8||id.length>160||
     !Number.isSafeInteger(revision)||revision<1||seen.has(type+':'+id))throw Error('INVALID_REVIEW');
  seen.add(type+':'+id);
 }
 const ops=[],now=new Date().toISOString();
 for(const type of ['partnership','parent_set']){
  const rows=items.filter(x=>x.type===type).map(({id,revision})=>({id,revision,log:crypto.randomUUID()}));
  if(!rows.length)continue;
  const table=tname(type),payload=JSON.stringify(rows),guard=crypto.randomUUID();
  const fields=type==='partnership'?['person_a','person_b']:['child_id','parent_a','parent_b'];
  const columns=['id',...fields,'kind','verification','source','began','ended','legacy_reference','revision','created_at','created_by'];
  const before="json_object("+columns.map(c=>"'"+c+"',r."+c).join(',')+")";
  const join=" FROM json_each(?) j JOIN "+table+" r ON r.id=json_extract(j.value,'$.id')"+
   " AND r.revision=json_extract(j.value,'$.revision') AND r.verification='proposed'";
  const active=" WHERE NOT EXISTS (SELECT 1 FROM safety_trash t WHERE t.person_id IN ("+
   fields.map(c=>'r.'+c).join(',')+"))";
  ops.push(
   db.prepare('INSERT INTO safety_guards(id,ok) SELECT ?,COUNT(*)=?'+join+active).bind(guard,rows.length,payload),
   db.prepare("INSERT INTO genealogy_v2_change_log(id,entity_kind,entity_id,action,actor_id,created_at,before_json,after_json) "+
    "SELECT json_extract(j.value,'$.log'),?,r.id,'confirm',?,?,"+before+",json_set("+before+
    ",'$.verification','confirmed','$.revision',r.revision+1,'$.source',?,'$.reviewSource',?,'$.reviewer',?)"+join)
    .bind(type,actor.id,now,reviewSource,reviewSource,actor.id,payload),
   db.prepare("UPDATE "+table+" SET verification='confirmed',revision=revision+1,source=? "+
    "WHERE id IN (SELECT json_extract(value,'$.id') FROM json_each(?))").bind(reviewSource,payload),
   db.prepare('DELETE FROM safety_guards WHERE id=?').bind(guard)
  );
 }
 try{await db.batch(ops);}
 catch(e){if(/CHECK constraint failed/i.test(e.message))throw Error('STALE_REVIEW');throw e;}
 return {saved:true,count:items.length};
}
