/**
 * Strict GEDCOM 5.5/5.5.1 import parser. No implicit writes.
 * Limited to 150 people / 250 family records / 1 MB text.
 */
const MAX_BYTES=1024*1024;
const knownDate=raw=>{
 const value=String(raw||'').trim().toUpperCase();
 if(/^\d{3,4}$/.test(value))return Number(value)>0?value:'';
 const m=/^(\d{1,2}) (JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC) (\d{4})$/.exec(value);
 if(!m)return '';
 const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
 const d=Number(m[1]),month=months.indexOf(m[2])+1;
 const year=Number(m[3]);
 const leap=year%4===0&&(year%100!==0||year%400===0);
 const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
 if(year<1||d<1||d>days[month-1])return '';
 return m[3]+'-'+String(month).padStart(2,'0')+'-'+String(d).padStart(2,'0');
};
const validStoredDate=value=>{
 if(value==='')return true;
 if(/^\d{3,4}$/.test(value))return knownDate(value)===value;
 const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
 const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
 return !!m&&knownDate(Number(m[3])+' '+months[Number(m[2])-1]+' '+m[1])===value;
};
const id=ref=>/^@[A-Za-z0-9_-]{1,64}@$/.test(ref);
const normalizedName=s=>String(s||'').replace(/@@/g,'@').replace(/\//g,' ').replace(/\s+/g,' ').trim();
const canName=s=>!!s&&s.length<=200&& !/[\u0000-\u001f]/.test(s);
const dateYear=value=>/^\d{3,4}/.exec(String(value||''))?.[0]||'';
const keyName=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d').replace(/\s+/g,' ').trim();
export function duplicateCandidates(incoming,existing=[]){
 const issues=[];
 const current=(Array.isArray(existing)?existing:[]).filter(p=>p&&typeof p.name==='string');
 for(const item of incoming){
  const name=keyName(item.name),year=dateYear(item.birth);
  for(const p of current){
   if(keyName(p.name)!==name)continue;
   const otherYear=dateYear(p.birth);
   // Identical identity without reliable birth year requires manual adjudication.
   const exact=!!year&&!!otherYear&&year===otherYear;
   const uncertain=!year||!otherYear;
   if(exact||uncertain)issues.push({ref:item.ref,name:item.name,
     matchId:p.id||'',matchName:p.name,reason:exact?'same-name-birth':'same-name-uncertain-birth'});
  }
 }
 const seen=new Map();
 for(const p of incoming){
  const name=keyName(p.name),year=dateYear(p.birth);
  for(const earlier of seen.get(name)||[])if(!year||!dateYear(earlier.birth)||dateYear(earlier.birth)===year){
   issues.push({ref:p.ref,name:p.name,matchId:earlier.ref,matchName:earlier.name,
    reason:'duplicated-in-file'});
  }
  seen.set(name,[...(seen.get(name)||[]),p]);
 }
 return issues;
}
export function inspectGedcom(text,existing=[]){
 if(typeof text!=='string'||!text.trim())throw Error('Tệp GEDCOM trống.');
 if(new TextEncoder().encode(text).length>MAX_BYTES)throw Error('GEDCOM vượt 1 MB. Hãy chia tệp trước khi nhập.');
 if(/\u0000/.test(text))throw Error('Tệp GEDCOM chứa ký tự nhị phân không hợp lệ.');
 const rows=text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/);
 const people=new Map(),families=new Map();
 let current=null,event='',subevent='',head=false,trailer=false;
 const warnings=[];
 for(const [index,line] of rows.entries()){
  if(!line.trim())continue;
  if(line.length>1500)throw Error('Dòng '+(index+1)+' quá dài.');
  const match=/^(\d{1,2}) (?:(@[A-Za-z0-9_-]{1,64}@) )?([A-Za-z0-9_]{1,40})(?: (.*))?$/.exec(line);
  if(!match)throw Error('Sai cú pháp GEDCOM tại dòng '+(index+1)+'.');
  const level=Number(match[1]),pointer=match[2]||'',tag=match[3],raw=match[4]||'';
  if(level===0){
   current=null;event='';subevent='';
   if(tag==='HEAD'){head=true;continue;}
   if(tag==='TRLR'){trailer=true;break;}
   if(pointer&&tag==='INDI'){
    if(people.has(pointer)||people.size>=150)throw Error('GEDCOM có mã người trùng hoặc vượt 150 hồ sơ.');
    current={kind:'person',ref:pointer,name:'',gender:'',birth:'',death:'',fams:[],famc:[]};
    people.set(pointer,current);continue;
   }
   if(pointer&&tag==='FAM'){
    if(families.has(pointer)||families.size>=250)throw Error('GEDCOM có mã gia đình trùng hoặc vượt 250 nhóm.');
    current={kind:'family',ref:pointer,husband:null,wife:null,parents:[],children:[]};
    families.set(pointer,current);continue;
   }
   continue;
  }
  if(!current)continue;
  if(level===1){event=tag;subevent=null;}
  if(current.kind==='person'){
   if(level===1&&tag==='NAME')current.name=normalizedName(raw);
   if(level===1&&tag==='SEX')current.gender=raw==='M'?'male':raw==='F'?'female':'';
   if(level===1&&tag==='FAMS'&&id(raw))current.fams.push(raw);
   if(level===1&&tag==='FAMC'&&id(raw)){const row={family:raw,kind:'unspecified'};current.famc.push(row);subevent=row;}
   if(level===1&&tag==='DEAT'&&raw==='Y')current.death='Đã mất';
   if(level===2&&tag==='DATE'&&(event==='BIRT'||event==='DEAT')){
    const date=knownDate(raw);
    if(!date)warnings.push('Không nhận dạng được ngày '+event+' của '+current.ref+'; cần kiểm tra.');
    else current[event==='BIRT'?'birth':'death']=date;
   }
   if(level===2&&tag==='PEDI'&&event==='FAMC'&&subevent){
    subevent.kind=raw==='adopted'?'adoptive':raw==='birth'?'biological':'unspecified';
   }
  }else if(current.kind==='family'&&level===1){
   if(['HUSB','WIFE','_PARENT'].includes(tag)&&id(raw))current.parents.push(raw);
   if(tag==='CHIL'&&id(raw))current.children.push(raw);
  }
 }
 if(!head||!trailer)throw Error('GEDCOM phải có phần HEAD và TRLR.');
 if(!people.size)throw Error('GEDCOM không có hồ sơ INDI.');
 const parsed=[...people.values()].map(p=>{
  if(!canName(p.name))throw Error('Hồ sơ '+p.ref+' thiếu tên hợp lệ.');
  if(!p.gender)throw Error('Hồ sơ '+p.ref+' chưa có giới tính M/F. Vui lòng phân loại trước khi nhập vào cấu trúc hiện tại.');
  return {ref:p.ref,name:p.name,gender:p.gender,birth:p.birth,death:p.death};
 });
 const relations=[];
 const parentLinks=new Map(parsed.map(p=>[p.ref,[]]));
 const partnerships=new Map(parsed.map(p=>[p.ref,new Set()]));
 for(const fam of families.values()){
  const parents=[...new Set(fam.parents)];
  if(parents.length>2)throw Error('Gia đình '+fam.ref+' có trên hai mã cha/mẹ; cần xử lý thủ công trước khi nhập.');
  for(const ref of [...parents,...fam.children])if(!people.has(ref))
   throw Error('Gia đình '+fam.ref+' tham chiếu hồ sơ '+ref+' không có trong GEDCOM.');
  if(parents.length===2){
   partnerships.get(parents[0]).add(parents[1]);partnerships.get(parents[1]).add(parents[0]);
   relations.push({type:'partnership',ref:fam.ref,personA:parents[0],personB:parents[1]});
  }
  for(const child of new Set(fam.children)){
   if(!parents.length){warnings.push('Nhóm '+fam.ref+' chưa có cha/mẹ được biết; quan hệ chưa thể nhập.');continue;}
   if(parents.includes(child))throw Error('Gia đình '+fam.ref+' chứa quan hệ cha/mẹ trùng chính người con.');
   const own=people.get(child);
   const reference=own.famc.find(x=>x.family===fam.ref);
   const kind=reference?.kind||'unspecified';
   relations.push({type:'parent_set',ref:fam.ref,childId:child,
    parentA:parents[0]||null,parentB:parents[1]||null,kind});
   if(parents.length)parentLinks.get(child).push({parents,kind});
  }
 }
 for(const p of people.values()){
  for(const f of p.famc){
   if(!families.has(f.family))throw Error('Mã cha mẹ FAMC '+f.family+' chưa có FAM.');
   if(!families.get(f.family).children.includes(p.ref))throw Error('Liên kết FAMC không khớp CHIL: '+p.ref+' / '+f.family);
  }
  for(const ref of p.fams){
   if(!families.has(ref))throw Error('Mã phối ngẫu FAMS '+ref+' chưa có FAM.');
   if(!families.get(ref).parents.includes(p.ref))throw Error('Liên kết FAMS không khớp nhóm gia đình: '+p.ref+' / '+ref);
  }
 }
 // Cycle validation on biological/unspecified links. Adoptive relationships
 // may be in different generation; still reject loops of any parent type.
 const parentMap=new Map(parsed.map(p=>[p.ref,new Set(parentLinks.get(p.ref).flatMap(x=>x.parents))]));
 const state=new Map();
 const walk=(ref,depth=0)=>{
  if(state.get(ref)===1)throw Error('GEDCOM chứa vòng lặp cha/mẹ ở '+ref+'.');
  if(state.get(ref)===2)return;
  if(depth>150)throw Error('Phả hệ vượt độ sâu kiểm tra.');
  state.set(ref,1);for(const parent of parentMap.get(ref)||[])walk(parent,depth+1);state.set(ref,2);
 };
 for(const p of parsed)walk(p.ref);
 const generation=new Map();
 const calculate=ref=>{
  if(generation.has(ref))return generation.get(ref);
  const ps=[...parentMap.get(ref)];
  const g=ps.length?Math.min(100,Math.max(...ps.map(calculate))+1):1;
  generation.set(ref,g);return g;
 };
 parsed.forEach(p=>{p.generation=calculate(p.ref);p.relation='Thành viên';p.branch='Chưa phân chi';});
 const duplicateMatches=duplicateCandidates(parsed,existing);
 return {people:parsed,relationships:relations,duplicateMatches,warnings,
  summary:{people:parsed.length,families:families.size,partnerships:relations.filter(r=>r.type==='partnership').length,
   parentSets:relations.filter(r=>r.type==='parent_set').length,multipleSpousePeople:[...partnerships.values()].filter(s=>s.size>1).length}};
}
export function validateGedcomPlan(plan,existing=[]){
 if(!plan||!Array.isArray(plan.people)||!Array.isArray(plan.relationships))throw Error('Kế hoạch nhập GEDCOM không hợp lệ.');
 if(plan.people.length<1||plan.people.length>150||plan.relationships.length>600)
  throw Error('Vượt giới hạn hồ sơ GEDCOM.');
 const refs=new Set();
 for(const p of plan.people){
  if(!p||!id(p.ref)||refs.has(p.ref)||!canName(p.name)||!['male','female'].includes(p.gender)||
   !Number.isInteger(p.generation)||p.generation<1||p.generation>100||
   !['string'].every(t=>typeof p.birth===t&&typeof p.death===t)||
   p.birth.length>25||p.death.length>25||p.name.length>200||
   !validStoredDate(p.birth)||!(p.death==='Đã mất'||validStoredDate(p.death)))
   throw Error('Thông tin hồ sơ GEDCOM không hợp lệ.');
  refs.add(p.ref);
 }
 const spouses=new Map([...refs].map(ref=>[ref,new Set()]));
 const parentMap=new Map([...refs].map(ref=>[ref,new Set()]));
 const signature=new Set();
 for(const r of plan.relationships){
  if(!r||!['partnership','parent_set'].includes(r.type))throw Error('Quan hệ GEDCOM không hợp lệ.');
  let key;
  if(r.type==='partnership'){
   if(!refs.has(r.personA)||!refs.has(r.personB)||r.personA===r.personB)throw Error('Phối ngẫu thiếu hồ sơ.');
   key='p:'+JSON.stringify([r.personA,r.personB].sort());
   spouses.get(r.personA).add(r.personB);spouses.get(r.personB).add(r.personA);
  }else{
   if(!refs.has(r.childId)||!refs.has(r.parentA)||
    r.parentB!==null&&!refs.has(r.parentB)||!['biological','adoptive','guardian','unspecified'].includes(r.kind)||
    r.childId===r.parentA||r.childId===r.parentB||r.parentA===r.parentB&&r.parentA!==null)
    throw Error('Cha mẹ GEDCOM không hợp lệ.');
   const ps=[r.parentA,r.parentB].filter(Boolean);
   if(ps.length>2)throw Error('GEDCOM có trên hai cha mẹ trong một nhóm.');
   for(const p of ps)parentMap.get(r.childId).add(p);
   key='c:'+r.childId+':'+JSON.stringify(ps.sort())+':'+r.kind;
  }
  if(signature.has(key))continue;
  signature.add(key);
 }
 const mark=new Map();
 const visit=ref=>{
  if(mark.get(ref)===1)throw Error('GEDCOM có vòng lặp tổ tiên.');
  if(mark.get(ref)===2)return;
  mark.set(ref,1);for(const p of parentMap.get(ref))visit(p);mark.set(ref,2);
 };
 for(const ref of refs)visit(ref);
 const duplicates=duplicateCandidates(plan.people,existing);
 return {duplicates,multipleSpouses:[...spouses.values()].some(s=>s.size>1),
  parentMap,spouses,counts:{people:refs.size,relationships:signature.size}};
}
