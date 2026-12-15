/**
 * Privacy-first GEDCOM 5.5.1 UTF-8 export. No network or file-system access.
 * Default omits living/unknown status. Only an admin UI may opt in to them.
 */
import {projectFamilyLinks} from './family-focus.mjs';

const validId = id => typeof id==='string'&&id.length>0&&id.length<=128;
const clean = (value,max=240) => String(value??'')
  .replace(/[\x00-\x1f\x7f-\x9f]+/g,' ').replace(/\s+/g,' ').trim()
  .slice(0,max).replace(/@/g,'@@');
const date = value => {
 const raw=String(value??'').trim();
 const iso=/^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
 const vn=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
 const m=iso?[iso[3],iso[2],iso[1]]:vn?[vn[1],vn[2],vn[3]]:null;
 const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
 if(m&&Number(m[1])>=1&&Number(m[1])<=31&&Number(m[2])>=1&&Number(m[2])<=12)
  return Number(m[1])+' '+months[Number(m[2])-1]+' '+m[3];
 return /^\d{3,4}$/.test(raw)?raw:null;
};
const deceased = person => {
 const value=String(person?.death??'').trim();
 if(date(value))return true;
 const lower=value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d');
 return /^(?:da mat|da khuat|qua doi|mat)$/.test(lower);
};
const sex = person => person?.gender==='male'?'M':person?.gender==='female'?'F':'U';
const pairKey = ids => JSON.stringify([...ids].sort());
const noteFor = status => status==='legacy'?'Legacy relationship; not verified':null;
const sortText = (a,b) => a.localeCompare(b,'en');

/**
 * @returns {{text:string, summary:{individuals:number,families:number,guardians:number,omittedPrivacy:number,omittedRelationships:number,includesLiving:boolean}}}
 */
export function buildGedcom(people,snapshot={},options={}){
 if(!Array.isArray(people))throw Error('Danh sách hồ sơ gia phả không hợp lệ.');
 if(snapshot?.truncated===true)throw Error('Dữ liệu quan hệ chưa tải đầy đủ; không xuất GEDCOM thiếu liên kết.');
 const includeLiving=options?.includeLiving===true;
 const all=people.filter(p=>validId(p?.id)&&typeof p.name==='string'&&p.name.trim());
 const selected=all.filter(p=>includeLiving||deceased(p));
 const byId=new Map(selected.map(p=>[p.id,p]));
 const individualIds=[...byId.keys()].sort(sortText);
 const individuals=new Map(individualIds.map((id,i)=>[id,'@I'+(i+1)+'@']));
 const {partners,parentGroups}=(()=>{const p=projectFamilyLinks(all,snapshot);return {partners:p.partners,parentGroups:p.parents};})();
 const families=[],familyByPair=new Map(),familyByGroup=new Map();
 let omittedRelationships=0,guardianCount=0;
 const family=(peopleIds,kind,status)=>{
  const ids=[...new Set(peopleIds)].filter(id=>individuals.has(id)).sort(sortText);
  if(!ids.length)return null;
  const key=pairKey(ids)+(kind==='partnership'||kind==='biological'||kind==='unspecified'?'':'|'+kind);
  if((kind==='partnership'||kind==='biological'||kind==='unspecified')&&familyByPair.has(pairKey(ids)))
    return familyByPair.get(pairKey(ids));
  if(familyByGroup.has(key))return familyByGroup.get(key);
  const item={id:'@F'+(families.length+1)+'@',peopleIds:ids,children:new Map(),kinds:new Set(),statuses:new Set()};
  item.kinds.add(kind);item.statuses.add(status);
  families.push(item);familyByGroup.set(key,item);
  if(kind==='partnership'||kind==='biological'||kind==='unspecified')familyByPair.set(pairKey(ids),item);
  return item;
 };
 // Partners only when both profiles are included; do not leak a living spouse.
 for(const p of partners){
  if(!['confirmed','legacy'].includes(p.status))continue;
  if(!individuals.has(p.personA)||!individuals.has(p.personB)){
   omittedRelationships++;continue;
  }
  const f=family([p.personA,p.personB],'partnership',p.status);
  f.kinds.add('partnership');f.statuses.add(p.status);
 }
 const guardianAssociations=new Map();
 for(const p of parentGroups){
  if(!['confirmed','legacy'].includes(p.status))continue;
  if(!individuals.has(p.childId)){omittedRelationships++;continue;}
  const parents=[p.parentA,...(p.parentB?[p.parentB]:[])].filter(id=>individuals.has(id));
  if(!parents.length){omittedRelationships++;continue;}
  if(p.kind==='guardian'){
   for(const id of parents){
    const key=p.childId+'|'+id;
    if(!guardianAssociations.has(key)){guardianAssociations.set(key,{childId:p.childId,guardianId:id,status:p.status});guardianCount++;}
   }
   continue;
  }
  const f=family(parents,p.kind,p.status);
  f.kinds.add(p.kind);f.statuses.add(p.status);
  const child=f.children.get(p.childId)??{kinds:new Set(),statuses:new Set()};
  child.kinds.add(p.kind);child.statuses.add(p.status);
  f.children.set(p.childId,child);
 }
 const fams=new Map(individualIds.map(id=>[id,[]])),famc=new Map(individualIds.map(id=>[id,[]]));
 for(const f of families){
  for(const id of f.peopleIds)fams.get(id).push(f.id);
  for(const [childId,info] of f.children)if(individuals.has(childId))
   famc.get(childId).push({familyId:f.id,kind:info.kinds.has('adoptive')?'adoptive':
    info.kinds.has('biological')?'biological':'unspecified',statuses:info.statuses});
 }
 const lines=['0 HEAD','1 SOUR GIAPHA','1 GEDC','2 VERS 5.5.1','2 FORM LINEAGE-LINKED','1 CHAR UTF-8','1 LANG Vietnamese'];
 for(const id of individualIds){
  const p=byId.get(id),indi=individuals.get(id);
  lines.push('0 '+indi+' INDI','1 NAME '+clean(p.name,220),'1 SEX '+sex(p));
  const birthDate=date(p.birth);
  if(birthDate)lines.push('1 BIRT','2 DATE '+birthDate);
  if(deceased(p)){
   lines.push('1 DEAT Y');
   const deathDate=date(p.death);
   if(deathDate)lines.push('2 DATE '+deathDate);
  }
  for(const f of fams.get(id))lines.push('1 FAMS '+f);
  for(const ref of famc.get(id)){
   lines.push('1 FAMC '+ref.familyId);
   if(ref.kind==='biological')lines.push('2 PEDI birth');
   if(ref.kind==='adoptive')lines.push('2 PEDI adopted');
   if(ref.statuses.has('legacy'))lines.push('2 NOTE Legacy relationship; not verified');
   if(ref.kind==='unspecified')lines.push('2 NOTE Parentage type not classified');
  }
  for(const assoc of guardianAssociations.values())if(assoc.childId===id){
   lines.push('1 ASSO '+individuals.get(assoc.guardianId),'2 RELA guardian');
   if(assoc.status==='legacy')lines.push('2 NOTE Legacy relationship; not verified');
  }
 }
 for(const f of families){
  lines.push('0 '+f.id+' FAM');
  const candidates=f.peopleIds.map(id=>({id,p:byId.get(id)}));
  let hasHusb=false,hasWife=false;
  for(const {id,p} of candidates){
   const tag=sex(p)==='M'&&!hasHusb?'HUSB':sex(p)==='F'&&!hasWife?'WIFE':'_PARENT';
   if(tag==='HUSB')hasHusb=true;
   if(tag==='WIFE')hasWife=true;
   lines.push('1 '+tag+' '+individuals.get(id));
  }
  for(const childId of [...f.children.keys()].sort(sortText))if(individuals.has(childId))
   lines.push('1 CHIL '+individuals.get(childId));
  if(f.statuses.has('legacy'))lines.push('1 NOTE Legacy family link; not verified');
  if(f.kinds.has('adoptive'))lines.push('1 NOTE Contains adoptive parentage');
  if(f.kinds.has('unspecified'))lines.push('1 NOTE Parentage type not classified');
 }
 lines.push('0 TRLR');
 return {text:lines.join('\r\n')+'\r\n',
  summary:{individuals:individualIds.length,families:families.length,guardians:guardianCount,
   omittedPrivacy:all.length-selected.length,omittedRelationships,includesLiving:includeLiving}};
}
