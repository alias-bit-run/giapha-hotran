// Conservative read-only assessment; all v2 states are potential references.
export const MAX_GRAPH_PEOPLE=5000;
export const MAX_GRAPH_RELATIONS=10000;
export function inspectMergeGraph(people,partnerships,parentSets,keepId,otherId){
 if(people.length>MAX_GRAPH_PEOPLE||partnerships.length>MAX_GRAPH_RELATIONS||parentSets.length>MAX_GRAPH_RELATIONS)
  return {checked:false,truncated:true,issues:['graph_limit']};
 const parents=new Map(people.map(p=>[p.id,new Set()]));
 const legacySpouses=new Map(people.map(p=>[p.id,new Set()]));
 const allSpouses=new Map(people.map(p=>[p.id,new Set()]));
 let invalid=false;
 const add=(map,a,b)=>{
  if(typeof a!=='string'||typeof b!=='string'||!map.has(a)||!map.has(b)){invalid=true;return;}
  map.get(a).add(b);
 };
 const partner=(map,a,b)=>{add(map,a,b);add(map,b,a);};
 for(const p of people){
  let list;
  try{list=JSON.parse(p.parent_ids);}catch{invalid=true;list=[];}
  if(!Array.isArray(list)){invalid=true;list=[];}
  for(const id of list)add(parents,p.id,id);
  if(p.spouse_id){partner(legacySpouses,p.id,p.spouse_id);partner(allSpouses,p.id,p.spouse_id);}
 }
 for(const row of partnerships)partner(allSpouses,row.person_a,row.person_b);
 for(const row of parentSets){
  add(parents,row.child_id,row.parent_a);
  if(row.parent_b!==null&&row.parent_b!==undefined)add(parents,row.child_id,row.parent_b);
 }
 const issues=[];
 if(invalid)issues.push('invalid_graph_reference');
 if(!parents.has(keepId)||!parents.has(otherId)||keepId===otherId)return {checked:false,truncated:false,issues:['missing_pair']};
 const reachable=(a,b)=>{
  const stack=[...parents.get(a)],seen=new Set();
  while(stack.length){
   const next=stack.pop();
   if(next===b)return true;
   if(seen.has(next))continue;seen.add(next);
   for(const id of parents.get(next)||[])stack.push(id);
  }
  return false;
 };
 if(reachable(keepId,otherId)||reachable(otherId,keepId))issues.push('ancestor_descendant');
 if(allSpouses.get(keepId).has(otherId))issues.push('pair_are_partners');
 const retainedPartners=new Set([...legacySpouses.get(keepId),...legacySpouses.get(otherId)]);
 retainedPartners.delete(keepId);retainedPartners.delete(otherId);
 if(retainedPartners.size>1)issues.push('legacy_multiple_spouses');
 const a=parents.get(keepId),b=parents.get(otherId);
 if(a.size&&b.size&&(a.size!==b.size||[...a].some(id=>!b.has(id))))issues.push('different_parent_groups');
 return {checked:!invalid,truncated:false,issues};
}
