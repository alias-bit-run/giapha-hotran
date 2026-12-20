/**
 * Authenticated phả đồ projection. Legacy family data stays authoritative until
 * reviewed v2 links exist. Members only see confirmed new relationships; admins
 * can also inspect pending/disputed links, with source and clear status labels.
 * Archived profiles never leak via relationship references.
 */
const EMPTY=Object.freeze({available:false,partnerships:[],parentSets:[],truncated:false});
const MAX_LINKS=2500;
export async function familyRelationsV2(db,{isAdmin=false,canReview=false}={}){
  const present=(await db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('genealogy_v2_partnerships','genealogy_v2_parent_sets')"
  ).all()).results;
  if(!['genealogy_v2_partnerships','genealogy_v2_parent_sets'].every(name=>present.some(x=>x.name===name)))
    return {...EMPTY};
  const where=isAdmin?'':" WHERE verification='confirmed'";
  const reviewColumns=isAdmin&&canReview?'id,revision,':'';
  const [pairs,groups,removed]=await Promise.all([
    db.prepare('SELECT '+reviewColumns+'person_a,person_b,verification,source FROM genealogy_v2_partnerships'+where+
      ' ORDER BY created_at DESC,id DESC LIMIT ?').bind(MAX_LINKS+1).all(),
    db.prepare('SELECT '+reviewColumns+'child_id,parent_a,parent_b,kind,verification,source FROM genealogy_v2_parent_sets'+where+
      ' ORDER BY created_at DESC,id DESC LIMIT ?').bind(MAX_LINKS+1).all(),
    db.prepare('SELECT person_id FROM safety_trash').all()
  ]);
  const archived=new Set(removed.results.map(x=>x.person_id));
  const reviewFields=(r,type)=>isAdmin&&canReview&&r.verification==='proposed'
    ?{id:r.id,revision:r.revision,type}:{};
  const partnerships=pairs.results.slice(0,MAX_LINKS)
    .filter(r=>!archived.has(r.person_a)&&!archived.has(r.person_b))
    .map(r=>({...reviewFields(r,'partnership'),personA:r.person_a,personB:r.person_b,
      verification:r.verification,...(isAdmin?{source:r.source}:{})}));
  const parentSets=groups.results.slice(0,MAX_LINKS)
    .filter(r=>!archived.has(r.child_id)&&!archived.has(r.parent_a)&&
      (r.parent_b===null||!archived.has(r.parent_b)))
    .map(r=>({...reviewFields(r,'parent_set'),childId:r.child_id,parentA:r.parent_a,parentB:r.parent_b,kind:r.kind,
      verification:r.verification,...(isAdmin?{source:r.source}:{})}));
  return {available:true,partnerships,parentSets,
    truncated:pairs.results.length>MAX_LINKS||groups.results.length>MAX_LINKS,
    visibility:isAdmin?'admin-with-status':'confirmed-only'};
}
