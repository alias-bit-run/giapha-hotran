/**
 * Relationship v2 preparation. Read-only projection of legacy links.
 * Never infer biological/adoptive status, invent unknown people or update records.
 * The production backup format has NOT been expanded to a new relationship table.
 */
export const RELATIONSHIP_KINDS=Object.freeze(['spouse','biological_parent','adoptive_parent','guardian']);
const idOf=value=>typeof value==='string'?value.trim():'';
const spouseOf=person=>person.spouseId??person.spouse_id??'';
const rawParents=person=>person.parentIds??person.parent_ids??[];
function parentsOf(person){
 const raw=rawParents(person);
 if(Array.isArray(raw))return raw;
 if(typeof raw==='string'){try{const parsed=JSON.parse(raw);if(Array.isArray(parsed))return parsed;}catch{}}
 return null;
}
const ordered=(a,b)=>a<b?[a,b]:[b,a];

export function previewLegacyRelationships(people,{archivedIds=[]}={}){
 const items=Array.isArray(people)?people:[],archived=new Set(archivedIds.map(String));
 const byId=new Map(),links=[],warnings=[],keys=new Set(),warningKeys=new Set();
 const warning=(code,ids,message)=>{
  const identifiers=[...new Set(ids.map(String))];
  const key=code+':'+identifiers.slice().sort().join('|');
  if(!warningKeys.has(key)){warningKeys.add(key);warnings.push({code,ids:identifiers,message});}
 };
 for(const person of items){
  const id=idOf(person?.id);
  if(!id){warning('missing_id',[], 'Có hồ sơ thiếu mã định danh; chưa thể lập quan hệ.');continue;}
  if(byId.has(id)){warning('duplicate_id',[id],'Mã hồ sơ bị trùng; cần đối chiếu trước khi lập quan hệ.');continue;}
  byId.set(id,person);
 }
 for(const [id,person] of byId){
  const rawSpouse=spouseOf(person),spouse=idOf(rawSpouse);
  if(rawSpouse&&(!spouse||spouse!==rawSpouse))warning('spouse_format',[id],'Mã phối ngẫu không hợp lệ; giữ nguyên hồ sơ gốc.');
  if(spouse===id)warning('self_spouse',[id],'Hồ sơ liên kết với chính mình như phối ngẫu.');
  else if(spouse&&!byId.has(spouse))warning('missing_spouse',[id,spouse],'Phối ngẫu chưa có hồ sơ; không tạo hồ sơ giả.');
  else if(spouse&&byId.has(spouse)){
   const pair=ordered(id,spouse),key='spouse:'+JSON.stringify(pair);
   const back=idOf(spouseOf(byId.get(spouse)));
   const reciprocal=back===id;
   if(!reciprocal)warning(back?'spouse_conflict':'spouse_unreciprocated',[id,spouse,...(back?[back]:[])],
    'Liên kết phối ngẫu một chiều hoặc xung đột; cần xác minh bằng nguồn.');
   if(!keys.has(key)){
    keys.add(key);
    links.push({kind:'spouse',personId:pair[0],relatedPersonId:pair[1],
     legacySource:'people.spouse_id',classification:'spouse',
     verification:'not_verified',needsReview:!reciprocal,
     archived:pair.some(personId=>archived.has(personId))});
   }
  }
  const parents=parentsOf(person);
  if(!parents){warning('parent_format',[id],'Danh sách cha/mẹ cũ không đúng định dạng; chưa chuyển đổi.');continue;}
  if(parents.length>2)warning('parent_count',[id],'Hơn hai liên kết cha/mẹ cũ; cần phân loại quan hệ trước khi chuyển đổi.');
  for(const rawParent of parents){
   const parent=idOf(rawParent);
   if(!parent||parent!==rawParent){warning('parent_format',[id],'Mã cha/mẹ không hợp lệ; giữ nguyên dữ liệu gốc.');continue;}
   if(parent===id){warning('self_parent',[id],'Hồ sơ tự làm cha/mẹ của chính mình.');continue;}
   if(!byId.has(parent)){warning('missing_parent',[id,parent],'Cha/mẹ chưa có hồ sơ; không tạo hồ sơ giả.');continue;}
   const key='parent:'+JSON.stringify([parent,id]);
   if(keys.has(key)){warning('duplicate_parent',[id,parent],'Liên kết cha/mẹ cũ bị lặp.');continue;}
   keys.add(key);
   links.push({kind:'unspecified_parent',personId:parent,relatedPersonId:id,
    legacySource:'people.parent_ids',classification:'unknown',verification:'not_verified',
    needsReview:true,archived:archived.has(id)||archived.has(parent)});
  }
 }
 const spousePairs=links.filter(link=>link.kind==='spouse').length;
 return {format:'giapha-relationship-preview-v1',readOnly:true,recordChanges:0,
  summary:{people:byId.size,spousePairs,parentLinks:links.length-spousePairs,
   unclassifiedParentLinks:links.length-spousePairs,
   archivedLinks:links.filter(link=>link.archived).length,
   warnings:warnings.length,unreciprocatedSpousePairs:links.filter(link=>link.kind==='spouse'&&link.needsReview).length},
  links,warnings};
}

/** Validates a proposed v2 graph without writing to D1 or changing legacy people. */
export function validateProposedRelationships(people,relationships){
 const ids=new Set((Array.isArray(people)?people:[]).map(p=>idOf(p?.id)).filter(Boolean));
 const errors=[],seen=new Set(),parents=new Map();
 if(!Array.isArray(relationships))return {valid:false,errors:['Danh sách quan hệ không hợp lệ.'],recordChanges:0};
 for(const link of relationships){
  const kind=link?.kind,a=idOf(link?.personId),b=idOf(link?.relatedPersonId);
  if(!RELATIONSHIP_KINDS.includes(kind)){errors.push('Loại quan hệ không hợp lệ.');continue;}
  if(!a||!b||!ids.has(a)||!ids.has(b)){errors.push('Quan hệ trỏ tới hồ sơ chưa có; không tạo hồ sơ giả.');continue;}
  if(a===b){errors.push('Không được tự tạo quan hệ với chính mình.');continue;}
  if(link?.verification!=null&&!['proposed','confirmed','disputed'].includes(link.verification)){
   errors.push('Trạng thái xác minh không hợp lệ.');continue;
  }
  if(link?.source!=null&&(typeof link.source!=='string'||link.source.length>2000)){
   errors.push('Nguồn xác minh không hợp lệ.');continue;
  }
  if(link?.from!=null&&typeof link.from!=='string'||link?.until!=null&&typeof link.until!=='string'){
   errors.push('Thời gian quan hệ không hợp lệ.');continue;
  }
  const pair=kind==='spouse'?ordered(a,b):[a,b],key=kind+':'+JSON.stringify(pair);
  if(seen.has(key)){errors.push('Quan hệ bị lặp: '+kind);continue;}
  seen.add(key);
  if(kind!=='spouse'&&kind!=='guardian'){
   if(!parents.has(b))parents.set(b,[]);
   parents.get(b).push(a);
  }
 }
 // Cycles among biological/adoptive parent links are invalid. Guardians are
 // excluded because legal guardianship does not establish ancestry.
 const done=new Set(),active=new Set();
 for(const root of ids){
  if(done.has(root))continue;
  active.add(root);
  const stack=[{id:root,at:0}];
  while(stack.length){
   const frame=stack[stack.length-1],up=parents.get(frame.id)||[];
   if(frame.at===up.length){done.add(frame.id);active.delete(frame.id);stack.pop();continue;}
   const next=up[frame.at++];
   if(active.has(next)){errors.push('Quan hệ cha/mẹ tạo vòng lặp.');break;}
   if(!done.has(next)){active.add(next);stack.push({id:next,at:0});}
  }
  // A detected cycle aborts this traversal without considering it valid.
  if(errors.includes('Quan hệ cha/mẹ tạo vòng lặp.'))break;
 }
 return {valid:errors.length===0,errors,recordChanges:0};
}
