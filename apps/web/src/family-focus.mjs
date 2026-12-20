/**
 * Read-only family-focus projection: one person can appear in multiple partner
 * and parent groups without cloning a profile. Neither gender nor a legacy
 * spouse link is used to invent parentage or a marriage.
 */
const validId = value => typeof value === 'string' && value.trim() !== '' && value.length <= 128;
const same = (a,b) => a===b;
const sortIds = (a,b) => a < b ? [a,b] : [b,a];
const parentsOf = person => {
  const input = person?.parentIds ?? person?.parent_ids ?? [];
  let ids = input;
  if (typeof input === 'string') {
    try { ids=JSON.parse(input); } catch { return []; }
  }
  return Array.isArray(ids) ? [...new Set(ids.filter(validId))] : [];
};
const spouseOf = person => person?.spouseId ?? person?.spouse_id ?? '';
const validStatus = status => ['confirmed','proposed','disputed'].includes(status);
const validKind = kind => ['biological','adoptive','guardian','unspecified'].includes(kind);
const canonical = ids => JSON.stringify(ids.length===2 ? sortIds(ids[0],ids[1]) : ids);
const partnerKey=(a,b)=>JSON.stringify(sortIds(a,b));
const statusRank={confirmed:0,proposed:1,legacy:2,disputed:3};
const kindRank={biological:0,adoptive:1,unspecified:2,guardian:3};
const norm = value => String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('vi');
const cmpNames=(byId,a,b) => norm(byId.get(a)?.name).localeCompare(norm(byId.get(b)?.name),'vi');

export const FAMILY_RELATION_LABELS=Object.freeze({
  biological:'Cha/mẹ ruột',
  adoptive:'Cha/mẹ nuôi',
  guardian:'Người giám hộ',
  unspecified:'Cha/mẹ chưa phân loại',
  confirmed:'Đã xác minh',
  proposed:'Đang chờ xác minh',
  disputed:'Có tranh chấp',
  legacy:'Liên kết cũ, chưa xác minh'
});

function buildRelationships(people,snapshot={}) {
  const byId=new Map((Array.isArray(people)?people:[])
    .filter(person=>validId(person?.id)).map(person=>[person.id,person]));
  const partners=[],parents=[],seenPartners=new Set(),seenParents=new Set();
  // Preserve provenance and never silently upgrade a proposed relationship.
  for(const row of Array.isArray(snapshot?.partnerships)?snapshot.partnerships:[]) {
    const a=row.personA,b=row.personB;
    if(!validId(a)||!validId(b)||a===b||!byId.has(a)||!byId.has(b)||
      !validStatus(row.verification))continue;
    const key=partnerKey(a,b);
    if(seenPartners.has(key))continue;
    seenPartners.add(key);
    const [personA,personB]=sortIds(a,b);
    partners.push({personA,personB,status:row.verification,source:row.source||'',origin:'v2',...(row.id&&row.verification==='proposed'?{review:row}:{})});
  }
  for(const row of Array.isArray(snapshot?.parentSets)?snapshot.parentSets:[]) {
    const childId=row.childId,a=row.parentA,b=row.parentB??null;
    if(!validId(childId)||!validId(a)||!byId.has(childId)||!byId.has(a)||
      childId===a||(b!==null&&(!validId(b)||!byId.has(b)||b===childId||b===a))||
      !validKind(row.kind)||!validStatus(row.verification))continue;
    const [parentA,parentB]=b===null?[a,null]:sortIds(a,b);
    const key=JSON.stringify([childId,parentA,parentB,row.kind]);
    if(seenParents.has(key))continue;
    seenParents.add(key);
    parents.push({childId,parentA,parentB,kind:row.kind,status:row.verification,
      source:row.source||'',origin:'v2',...(row.id&&row.verification==='proposed'?{review:row}:{})});
  }
  // Legacy links are unverified. Keep them visible unless already represented
  // by a v2 link, even when that v2 link has been marked as disputed.
  for(const person of byId.values()){
    const a=person.id,b=spouseOf(person);
    if(validId(b)&&b!==a&&byId.has(b)){
      const key=partnerKey(a,b);
      if(!seenPartners.has(key)){
        seenPartners.add(key);
        const [personA,personB]=sortIds(a,b);
        partners.push({personA,personB,status:'legacy',source:'',origin:'legacy'});
      }
    }
  }
  for(const child of byId.values()){
    const existing=parents.filter(row=>same(row.childId,child.id));
    const legacyParents=parentsOf(child).filter(id=>id!==child.id&&byId.has(id));
    const covered=new Set(existing.flatMap(row=>[row.parentA,...(row.parentB?[row.parentB]:[])]));
    // A legacy record may have >2 parents after historical edits; never
    // fabricate a single parent pair from three or more identities.
    const extra=legacyParents.filter(id=>!covered.has(id));
    if(extra.length===1||extra.length===2){
      const [parentA,parentB]=extra.length===1?[extra[0],null]:sortIds(extra[0],extra[1]);
      parents.push({childId:child.id,parentA,parentB,kind:'unspecified',
        status:'legacy',origin:'legacy',source:''});
    }else if(extra.length>2){
      for(const id of extra)parents.push({childId:child.id,parentA:id,parentB:null,
        kind:'unspecified',status:'legacy',origin:'legacy',source:''});
    }
  }
  return {byId,partners,parents};
}

const partnersFor=(relation,id)=>relation.personA===id?relation.personB:relation.personB===id?relation.personA:null;
const parentIds=row=>[row.parentA,...(row.parentB?[row.parentB]:[])];
const sortGroups=(a,b)=> (kindRank[a.kind]??9)-(kindRank[b.kind]??9) ||
  (statusRank[a.status]??9)-(statusRank[b.status]??9);

export function focusedFamily(people,snapshot={},focusId) {
  const graph=buildRelationships(people,snapshot);
  const {byId,partners,parents}=graph;
  if(!byId.has(focusId))return {found:false,focusId,parents:[],partners:[],childrenGroups:[],notes:[]};
  const seenP=new Set();
  const directPartners=partners.flatMap(row=>{
    const id=partnersFor(row,focusId);
    if(!id||seenP.has(id))return [];
    seenP.add(id);
    return [{...row,id,person:byId.get(id)}];
  }).sort((a,b)=> (statusRank[a.status]??9)-(statusRank[b.status]??9)||cmpNames(byId,a.id,b.id));
  const directParents=parents.filter(row=>row.childId===focusId)
    .map(row=>({...row,people:parentIds(row).map(id=>byId.get(id))}))
    .sort(sortGroups);
  const groups=new Map();
  for(const row of parents){
    if(row.parentA!==focusId&&row.parentB!==focusId)continue;
    const otherParentId=row.parentA===focusId?row.parentB:row.parentA;
    const key=JSON.stringify([otherParentId,row.kind,row.status]);
    if(!groups.has(key))groups.set(key,{key,otherParentId,otherParent:byId.get(otherParentId)||null,
      kind:row.kind,status:row.status,children:[]});
    const group=groups.get(key);
    if(!group.children.some(item=>item.id===row.childId)){
      group.children.push({id:row.childId,person:byId.get(row.childId),source:row.source,review:row.review});
    }
  }
  const childrenGroups=[...groups.values()].sort(sortGroups);
  for(const group of childrenGroups)group.children.sort((a,b)=>cmpNames(byId,a.id,b.id));
  const provisional=[...directParents,...directPartners,...childrenGroups].some(row=>row.status!=='confirmed');
  return {found:true,focusId,person:byId.get(focusId),parents:directParents,
    partners:directPartners,childrenGroups,hasUnverified:provisional,
    counts:{parents:directParents.length,partners:directPartners.length,
      children:new Set(childrenGroups.flatMap(group=>group.children.map(child=>child.id))).size}};
}

/**
 * Find a short, explanatory chain without claiming a precise Vietnamese kinship
 * title (e.g. 'chú/bác') when gender, chronology or source is unknown.
 * Disputed/proposed v2 links are excluded; legacy edges stay explicitly labelled.
 */
export function relationshipPath(people,snapshot,fromId,toId,{maxDepth=8}={}) {
  const {byId,partners,parents}=buildRelationships(people,snapshot);
  if(!byId.has(fromId)||!byId.has(toId))return {found:false,steps:[],reason:'missing'};
  if(fromId===toId)return {found:true,steps:[{id:fromId,name:byId.get(fromId).name,via:null}],unverified:false};
  const edges=new Map([...byId.keys()].map(id=>[id,[]]));
  const add=(a,b,label,status)=>{
    if(!edges.has(a)||!edges.has(b))return;
    edges.get(a).push({id:b,label,status});
  };
  for(const row of partners){
    if(!['confirmed','legacy'].includes(row.status))continue;
    add(row.personA,row.personB,'phối ngẫu',row.status);
    add(row.personB,row.personA,'phối ngẫu',row.status);
  }
  for(const row of parents){
    if(!['confirmed','legacy'].includes(row.status))continue;
    for(const p of parentIds(row)){
      const label=row.kind==='guardian'?'người giám hộ':row.kind==='adoptive'?'cha/mẹ nuôi':
        row.kind==='biological'?'cha/mẹ ruột':'cha/mẹ (chưa phân loại)';
      add(row.childId,p,label,row.status);
      add(p,row.childId,row.kind==='guardian'?'người được giám hộ':'con',row.status);
    }
  }
  const queue=[fromId],found=new Map([[fromId,null]]),depth=new Map([[fromId,0]]);
  for(let index=0;index<queue.length;index++){
    const current=queue[index],d=depth.get(current);
    if(d>=Math.min(12,Math.max(1,maxDepth)))continue;
    for(const edge of edges.get(current)||[]){
      if(found.has(edge.id))continue;
      found.set(edge.id,{previous:current,...edge});depth.set(edge.id,d+1);
      if(edge.id===toId){
        const steps=[];let cursor=toId;
        while(cursor){
          const via=found.get(cursor);
          steps.push({id:cursor,name:byId.get(cursor).name,
            via:via?{label:via.label,status:via.status}:null});
          cursor=via?.previous??null;
        }
        steps.reverse();
        return {found:true,steps,unverified:steps.some(s=>s.via?.status==='legacy')};
      }
      queue.push(edge.id);
    }
  }
  return {found:false,steps:[],reason:'no-path'};
}


/** Pure projection shared with export; callers must enforce data access. */
export function projectFamilyLinks(people,snapshot={}) {
  const {partners,parents}=buildRelationships(people,snapshot);
  return {partners,parents};
}
