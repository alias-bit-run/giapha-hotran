import {decryptArchive,MAX_ARCHIVE_BYTES} from './backup-crypto.mjs';

export async function fileDigest(bytes){
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}

const normalize=s=>(s||'').normalize('NFC').toLowerCase().replace(/\s+/gu,' ').trim();
const token=/[\p{L}\p{N}\p{M}_-]/u;
function contains(text,term){
 if(!term)return false;
 for(let i=text.indexOf(term);i>=0;i=text.indexOf(term,i+1)){
  if(!token.test(text[i-1]||'')&&!token.test(text[i+term.length]||''))return true;
 }
 return false;
}
const photoBytes=url=>url?atob(url.slice(url.indexOf(',')+1)):'';
const hex=Array.from({length:256},(_,i)=>i.toString(16).padStart(2,'0'));
function inventory(data,person){
 const name=normalize(person.name),id=person.id;
 const count=(rows,fields)=>(rows||[]).filter(row=>fields.some(field=>{
  const text=row[field]||'';
  return contains(text,id)||contains(normalize(text),name);
 })).length;
 const photo=photoBytes(person.photo);
 const encoded=Array.from(photo,c=>hex[c.charCodeAt(0)]).join('');
 const matches=(rows,fn)=>photo?(rows||[]).filter(fn).length:null;
 return {
  posts:count(data.posts,['title','excerpt','content']),
  albums:count(data.albums,['title','description']),
  filenames:count(data.album_media,['name']),
  attachments:count(data.contact_files,['name']),
  contributions:count(data.contributions,['title','story']),
  portraits:matches(data.media_payload,r=>r.payload_hex.toLowerCase()===encoded),
  covers:matches(data.posts,r=>photoBytes(r.cover_image)===photo),
  attachedPhotos:matches(data.contact_files,r=>r.mime.startsWith('image/')&&atob(r.data)===photo)
 };
}

// Only in-memory rows from a verified snapshot. Validate every post-image
// before undoing any row so a later edit cannot be silently overwritten.
export function undoReferences(rows,journal){
 for(const {index,after} of journal){
  if(JSON.stringify(rows[index])!==after)throw Error('Liên kết đã thay đổi. Dừng hoàn tác.');
 }
 for(const {index,before} of journal)rows[index]=JSON.parse(before);
}

function rehearse(data,keep,source){
 const rows=[
  ...data.people.map(({id,parent_ids,spouse_id})=>({type:'legacy',id,parent_ids,spouse_id})),
  ...(data.genealogy_v2_partnerships||[]).map(({id,person_a,person_b})=>({type:'pair',id,person_a,person_b})),
  ...(data.genealogy_v2_parent_sets||[]).map(({id,child_id,parent_a,parent_b,kind})=>({type:'parents',id,child_id,parent_a,parent_b,kind}))
 ];
 const initial=JSON.stringify(rows),journal=[],seen=new Set();
 const replace=id=>id===source?keep:id;
 const blocked={verified:false,changed:null};
 for(const [index,row] of rows.entries()){
  const before=JSON.stringify(row);
  if(row.type==='legacy'){
   if(row.id===source)continue;
   const ids=JSON.parse(row.parent_ids);
   if(!Array.isArray(ids))return blocked;
   const parents=ids.map(replace);
   if(parents.includes(row.id)||new Set(parents).size!==parents.length)return blocked;
   if(ids.includes(source))row.parent_ids=JSON.stringify(parents);
   row.spouse_id=replace(row.spouse_id);
   if(row.spouse_id===row.id)return blocked;
  }else{
   let key;
   if(row.type==='pair'){
    const pair=[row.person_a,row.person_b].map(replace).sort();
    if(pair[0]===pair[1])return blocked;
    [row.person_a,row.person_b]=pair;
    key=JSON.stringify(['pair',...pair]);
   }else{
    const parents=[row.parent_a,row.parent_b].filter(x=>x!=null).map(replace).sort();
    row.child_id=replace(row.child_id);
    if(parents.includes(row.child_id)||new Set(parents).size!==parents.length)return blocked;
    row.parent_a=parents[0];row.parent_b=parents[1]??null;
    key=JSON.stringify(['parents',row.child_id,...parents,row.kind]);
   }
   if(seen.has(key))return blocked;
   seen.add(key);
  }
  const after=JSON.stringify(row);
  if(before!==after)journal.push({index,before,after});
 }
 undoReferences(rows,journal);
 return {verified:initial===JSON.stringify(rows),changed:journal.length};
}

export async function checkSavedBackup(file,password,receipt,graph){
 if(!file||file.size>Math.ceil(MAX_ARCHIVE_BYTES*4/3)+4096)throw Error('Chọn đúng tệp .gpbackup vừa tải.');
 const bytes=await file.arrayBuffer();
 if(await fileDigest(bytes)!==receipt.digest)throw Error('Tệp khác bản vừa tải hoặc đã bị thay đổi.');
 const archive=await decryptArchive(JSON.parse(new TextDecoder().decode(bytes)),password);
 const {data}=archive;
 if(archive.sha256!==receipt.sha256||await fileDigest(new TextEncoder().encode(JSON.stringify(data)))!==receipt.sha256)
  throw Error('Nội dung không khớp với bản sao đã xác nhận.');
 const people=receipt.ids.map(id=>data.people.find(p=>p.id===id));
 if(!people.every(Boolean)||people[0]===people[1]||data.safety_trash.some(r=>receipt.ids.includes(r.person_id)))
  throw Error('Cặp hồ sơ không hợp lệ.');
 const records=people.map(person=>inventory(data,person));
 const rollback=graph?.checked&&graph.issues?.length===0?rehearse(data,...receipt.ids):null;
 return {records,rollback,proof:archive.mergeProof,canMerge:false};
}
