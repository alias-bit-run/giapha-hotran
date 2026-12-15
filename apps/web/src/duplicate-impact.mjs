// Read-only preliminary impact assessment of the loaded legacy roster.
export function previewDuplicateImpact(people,keepId,otherId){
 if(!Array.isArray(people)||!keepId||!otherId||keepId===otherId)throw Error('Invalid pair');
 const keep=people.find(p=>p.id===keepId),other=people.find(p=>p.id===otherId);
 if(!keep||!other)throw Error('Missing profile');
 const fields=['name','gender','generation','relation','birth','death','branch','address','province','bio','photo'];
 const differences=fields.filter(k=>String(keep[k]??'')!==String(other[k]??''));
 const refs=[];let invalidParents=0;
 for(const p of people){
  let parents=p.parentIds??p.parent_ids??[];
  if(typeof parents==='string'){try{parents=JSON.parse(parents);}catch{parents=null;}}
  if(!Array.isArray(parents)){invalidParents++;parents=[];}
  const spouse=p.spouseId??p.spouse_id;
  const links=[];
  if(spouse===otherId)links.push('Phối ngẫu');
  if(parents.includes(otherId))links.push('Cha/mẹ');
  if(p.id===otherId&&spouse)links.push('Phối ngẫu của hồ sơ nguồn');
  if(p.id===otherId&&parents.length)links.push('Cha/mẹ của hồ sơ nguồn');
  if(links.length)refs.push({id:p.id,name:p.name,links});
 }
 return {differences,refs,invalidParents,complete:false,canMerge:false};
}
