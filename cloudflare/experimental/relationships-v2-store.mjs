/**
 * Experimental genealogy v2 storage adapter. NOT imported by the production Worker.
 * Only call after a separately provisioned staging D1 is verified, schema applied,
 * and an independent backup exists. No method changes legacy people rows.
 */
import {previewLegacyRelationships} from '../../apps/web/src/relationships-preview.mjs';

const kinds=new Set(['biological','adoptive','guardian','unspecified']);
const canonical=(a,b)=>a<b?[a,b]:[b,a];
const nonblank=(value,max=200)=>typeof value==='string'&&value.length>0&&value.length<=max&&value.trim()===value&&!value.includes('\0');
const text=(value,max=200)=>typeof value==='string'&&value.length<=max&&!value.includes('\0')?value:'';
const guarded=options=>{
 if(!(options?.environment==='isolated-staging'||(options?.environment==='authorized-demo'&&options?.approvedTestData===true))||!nonblank(options?.actorId,128))
  throw Error('BLOCK: only isolated staging or explicitly authorized demo data with an accountable actor may write v2 relationships.');
};
const requireSafetyContext=async db=>{
 const present=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='safety_context'").first();
 if(!present)throw Error('BLOCK: initialize the Safety Center before v2 migration or writes.');
};
const parentsOf=person=>{
 const raw=person?.parentIds??person?.parent_ids??[];
 if(Array.isArray(raw))return raw;
 if(typeof raw==='string'){try{const value=JSON.parse(raw);return Array.isArray(value)?value:null;}catch{return null;}}
 return null;
};
const fingerprint=async value=>{
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return [...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('');
};
const legacyId=async(kind,parts)=>'legacy-'+kind+'-'+await fingerprint(JSON.stringify(parts));
const timestamps=()=>new Date().toISOString();

export function planLegacyV2(people){
 const all=Array.isArray(people)?people:[],map=new Map();
 for(const p of all)if(nonblank(p?.id,128)&&!map.has(p.id))map.set(p.id,p);
 const preview=previewLegacyRelationships(all);
 const partnerships=preview.links.filter(r=>r.kind==='spouse').map(r=>({
  personA:r.personId,personB:r.relatedPersonId,verification:'proposed',
  source:'people.spouse_id',legacyReference:'people.spouse_id',
  needsReview:r.needsReview
 }));
 const parentSets=[];
 for(const [id,person] of map){
  const parents=parentsOf(person);
  if(!parents?.length||parents.length>2)continue;
  if(parents.some(pid=>!nonblank(pid,128)||pid===id||!map.has(pid))||new Set(parents).size!==parents.length)continue;
  const [parentA,parentB]=parents.length===2?canonical(parents[0],parents[1]):[parents[0],null];
  parentSets.push({childId:id,parentA,parentB,kind:'unspecified',
   verification:'proposed',source:'people.parent_ids',legacyReference:'people.parent_ids'});
 }
 partnerships.sort((a,b)=>(a.personA+a.personB).localeCompare(b.personA+b.personB));
 parentSets.sort((a,b)=>a.childId.localeCompare(b.childId));
 return {readOnly:true,changesToPeople:0,
  summary:{people:map.size,partnerships:partnerships.length,parentSets:parentSets.length,
   reviewWarnings:preview.warnings.length,unclassifiedParentSets:parentSets.length},
  partnerships,parentSets,warnings:preview.warnings};
}

/**
 * Copy non-inferred legacy links into new v2 tables. Repeatable after a failed
 * staging batch; unique keys plus insertion triggers avoid duplicate history.
 * Ambiguous/missing parent references remain only in the report.
 */
export async function stageLegacyV2(db,people,options){
 guarded(options);await requireSafetyContext(db);
 if(!Array.isArray(people))throw Error('A complete array of source people is required.');
 const plan=planLegacyV2(people);
 const provided=[...new Set(people.map(p=>p?.id))].sort();
 const actual=(await db.prepare('SELECT id FROM people ORDER BY id').all()).results.map(r=>r.id).sort();
 if(provided.length!==people.length||JSON.stringify(provided)!==JSON.stringify(actual))
  throw Error('BLOCK: staged people IDs differ from the source snapshot; do not import stale or incomplete data.');
 const now=timestamps(),actor=options.actorId,partnerships=[],parentSets=[];
 for(const r of plan.partnerships){
  const id=await legacyId('spouse',[r.personA,r.personB]);
  partnerships.push({id,personA:r.personA,personB:r.personB});
 }
 for(const r of plan.parentSets){
  const id=await legacyId('parents',[r.childId,r.parentA,r.parentB]);
  parentSets.push({id,childId:r.childId,parentA:r.parentA,parentB:r.parentB,kind:'unspecified'});
 }
 // One JSON INSERT per 30 links, rather than one SQL statement per person.
 // This preserves the D1 per-request query limit on large demo genealogies.
 const operations=[];
 for(let i=0;i<partnerships.length;i+=30){
  operations.push(db.prepare(
   "INSERT OR IGNORE INTO genealogy_v2_partnerships(id,person_a,person_b,verification,source,legacy_reference,created_at,created_by) "+
   "SELECT json_extract(value,'$.id'),json_extract(value,'$.personA'),json_extract(value,'$.personB'),"+
   "'proposed','people.spouse_id','people.spouse_id',?,? FROM json_each(?)"
  ).bind(now,actor,JSON.stringify(partnerships.slice(i,i+30))));
 }
 for(let i=0;i<parentSets.length;i+=30){
  operations.push(db.prepare(
   "INSERT OR IGNORE INTO genealogy_v2_parent_sets(id,child_id,parent_a,parent_b,kind,verification,source,legacy_reference,created_at,created_by) "+
   "SELECT json_extract(value,'$.id'),json_extract(value,'$.childId'),json_extract(value,'$.parentA'),"+
   "json_extract(value,'$.parentB'),'unspecified','proposed','people.parent_ids','people.parent_ids',?,? FROM json_each(?)"
  ).bind(now,actor,JSON.stringify(parentSets.slice(i,i+30))));
 }
 let inserted=0;
 for(let i=0;i<operations.length;i+=20){
  const results=await db.batch(operations.slice(i,i+20));
  inserted+=results.reduce((n,r)=>n+Number(r.meta?.changes||0),0);
 }
 const total=partnerships.length+parentSets.length;
 return {readOnly:false,changesToPeople:0,stagedRows:inserted,alreadyPresent:total-inserted,
  summary:plan.summary,warnings:plan.warnings};
}

async function allowedPeople(db,ids){
 const listed=(await db.prepare('SELECT id FROM people WHERE id IN ('+ids.map(()=>'?').join(',')+')').bind(...ids).all()).results.map(r=>r.id);
 if(listed.length!==new Set(ids).size)throw Error('BLOCK: relation refers to an unknown person; no placeholder profile is allowed.');
 // Archived people remain in legacy projection but cannot be added to new edits.
 const hasTrash=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='safety_trash'").first();
 if(hasTrash){
  const archived=(await db.prepare('SELECT person_id FROM safety_trash WHERE person_id IN ('+ids.map(()=>'?').join(',')+')').bind(...ids).all()).results;
  if(archived.length)throw Error('BLOCK: a referenced profile is in the recycle bin.');
 }
}
function validMetadata(record){
 const source=record.source??'',began=record.began??'',ended=record.ended??'';
 if(!nonblank(source,2000)||!text(began,120)&&began!==''||!text(ended,120)&&ended!=='')
  throw Error('BLOCK: a new proposal needs a source and valid optional time descriptions.');
 return {source,began,ended};
}
async function hasParentCycle(db,child,parents,kind){
 if(kind==='guardian')return false;
 const existing=(await db.prepare("SELECT child_id,parent_a,parent_b FROM genealogy_v2_parent_sets WHERE kind IN ('biological','adoptive','unspecified')").all()).results;
 const parentMap=new Map();
 for(const r of existing){if(!parentMap.has(r.child_id))parentMap.set(r.child_id,[]);parentMap.get(r.child_id).push(r.parent_a,...(r.parent_b?[r.parent_b]:[]));}
 for(const parent of parents){
  const queue=[parent],seen=new Set();
  while(queue.length){
   const id=queue.pop();
   if(id===child)return true;
   if(seen.has(id))continue;
   seen.add(id);queue.push(...(parentMap.get(id)||[]));
  }
 }
 return false;
}

/**
 * Stage a proposed relationship. The service deliberately offers no public API
 * endpoint, confirmation action or destructive mutation until backup v2 is ready.
 * For family pairs, both known parents are explicit; parentB=null means unknown.
 */
export async function proposeV2(db,proposal,options){
 guarded(options);await requireSafetyContext(db);
 if(!proposal||typeof proposal!=='object')throw Error('BLOCK: invalid relationship proposal.');
 const now=timestamps(),actor=options.actorId,metadata=validMetadata(proposal);
 const id=crypto.randomUUID();
 if(proposal.type==='partnership'){
  const a=proposal.personA,b=proposal.personB;
  if(!nonblank(a,128)||!nonblank(b,128)||a===b)throw Error('BLOCK: distinct partner IDs are required.');
  const [first,second]=canonical(a,b);
  await allowedPeople(db,[first,second]);
  const r=await db.prepare(
   'INSERT INTO genealogy_v2_partnerships(id,person_a,person_b,verification,source,began,ended,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?)'
  ).bind(id,first,second,'proposed',metadata.source,metadata.began,metadata.ended,now,actor).run();
  if(!r.meta?.changes)throw Error('BLOCK: partnership was not recorded.');
  return {id,type:'partnership',personA:first,personB:second,verification:'proposed'};
 }
 if(proposal.type==='parent_set'){
  const {childId,kind}=proposal,parentA=proposal.parentA,parentB=proposal.parentB??null;
  if(!kinds.has(kind)||!nonblank(childId,128)||!nonblank(parentA,128)||
   (parentB!==null&&!nonblank(parentB,128)))throw Error('BLOCK: invalid parent set.');
  const [first,second]=parentB===null?[parentA,null]:canonical(parentA,parentB);
  if(childId===first||childId===second||first===second)throw Error('BLOCK: invalid self/duplicate parent relationship.');
  await allowedPeople(db,[childId,first,...(second?[second]:[])]);
  if(await hasParentCycle(db,childId,[first,...(second?[second]:[])],kind))
   throw Error('BLOCK: proposed ancestry would create a cycle.');
  const r=await db.prepare(
   'INSERT INTO genealogy_v2_parent_sets(id,child_id,parent_a,parent_b,kind,verification,source,began,ended,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)'
  ).bind(id,childId,first,second,kind,'proposed',metadata.source,metadata.began,metadata.ended,now,actor).run();
  if(!r.meta?.changes)throw Error('BLOCK: parent set was not recorded.');
  return {id,type:'parent_set',childId,parentA:first,parentB:second,kind,verification:'proposed'};
 }
 throw Error('BLOCK: unsupported v2 proposal type.');
}
