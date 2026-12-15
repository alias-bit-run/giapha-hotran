/**
 * Read-only candidate detection. Same name is never proof of identity;
 * deliberately avoid automated merges or edits to genealogical links.
 */
const fold=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 .toLowerCase().replace(/đ/g,'d').replace(/[^\p{L}\p{N}\s]/gu,' ')
 .replace(/\s+/g,' ').trim();
const year=value=>{
 const raw=String(value||'').trim();
 const d=/^(?:\d{1,2}\/\d{1,2}\/)?(\d{4})$/.exec(raw);
 return d?d[1]:/^\d{4}(?:-\d{2}-\d{2})?$/.test(raw)?raw.slice(0,4):'';
};
const parents=p=>{
 let value=p.parentIds??p.parent_ids??[];
 if(typeof value==='string'){try{value=JSON.parse(value);}catch{return [];}}
 return Array.isArray(value)?value.filter(x=>typeof x==='string'&&x):[];
};
const branch=p=>fold(p?.branch);
export const duplicatePairId=(a,b)=>JSON.stringify([String(a),String(b)].sort());
const levels=Object.freeze({high:0,medium:1,low:2});

/**
 * @returns {{pairs:Array<{id,first,second,grade,reasons}>,truncated:boolean,peopleScanned:number}}
 */
export function findDuplicateProfiles(people=[],{limit=500}={}){
 if(!Array.isArray(people))return {pairs:[],truncated:false,peopleScanned:0};
 const allowed=people.filter(p=>p&&typeof p.id==='string'&&p.id&&
  typeof p.name==='string'&&fold(p.name));
 const byName=new Map(),seenId=new Set();
 for(const p of allowed){
  if(seenId.has(p.id))continue;seenId.add(p.id);
  const key=fold(p.name);
  if(!byName.has(key))byName.set(key,[]);
  byName.get(key).push(p);
 }
 const result=[];
 let truncated=false;
 const cap=Math.min(2000,Math.max(10,Number.isInteger(limit)?limit:500));
 scan: for(const group of byName.values()){
  if(group.length<2)continue;
  for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++){
   const a=group[i],b=group[j],ya=year(a.birth),yb=year(b.birth);
   const knownSame=ya&&yb&&ya===yb,unknown=!ya||!yb;
   const shared=parents(a).filter(id=>parents(b).includes(id));
   const sameBranch=branch(a)&&branch(a)===branch(b);
   // Different confirmed years with no shared parentage are not a candidate
   // merely because successive generations reuse an ancestor's name.
   if(!knownSame&&!unknown&&!shared.length)continue;
   const reasons=[];
   if(knownSame)reasons.push('Cùng họ tên và năm sinh');
   if(unknown)reasons.push('Cùng họ tên nhưng thiếu năm sinh để phân biệt');
   if(shared.length)reasons.push('Có chung mã cha/mẹ trong dữ liệu cũ');
   if(sameBranch)reasons.push('Cùng chi họ');
   if(ya&&yb&&ya!==yb&&shared.length)reasons.push('Năm sinh khác nhau; phải kiểm tra nguồn');
   const grade=knownSame?'high':shared.length?'medium':'low';
   result.push({id:duplicatePairId(a.id,b.id),first:a,second:b,grade,reasons});
   if(result.length>=cap){truncated=true;break scan;}
  }
  if(truncated)break;
 }
 result.sort((a,b)=>levels[a.grade]-levels[b.grade]||
  fold(a.first.name).localeCompare(fold(b.first.name),'vi')||
  a.id.localeCompare(b.id));
 return {pairs:result,truncated,peopleScanned:seenId.size};
}
