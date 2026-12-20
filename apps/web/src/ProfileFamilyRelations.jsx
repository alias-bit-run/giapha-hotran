import React,{useEffect,useMemo,useState} from 'react';
import {focusedFamily,FAMILY_RELATION_LABELS as LABELS} from './family-focus.mjs';
import './focused-family-tree.css';

const EMPTY={available:false,partnerships:[],parentSets:[]};
const parentsOf=person=>{
 const ids=person?.parentIds??[];
 if(Array.isArray(ids))return ids;
 if(typeof ids==='string'){try{const out=JSON.parse(ids);return Array.isArray(out)?out:[];}catch{return [];}}
 return [];
};
function Link({person,onSelect,description}){
 return <button type="button" className="fft-profile-link" onClick={()=>onSelect(person)}>
  <strong>{person.name}</strong><small>{description}</small>
 </button>;
}
function State({status}){
 return <span className={'fft-status fft-status-'+status}>{LABELS[status]||'Chưa xác định'}</span>;
}
export function ProfileFamilyRelations({person,people,onSelect,canManage,onEdit,onAddChild,onAddSibling}){
 const [links,setLinks]=useState(EMPTY),[pending,setPending]=useState(true),[error,setError]=useState('');
 useEffect(()=>{
  const ctrl=new AbortController();
  setPending(true);setError('');
  fetch('/api/family/relationships',{credentials:'same-origin',cache:'no-store',signal:ctrl.signal})
   .then(async r=>{if(!r.ok)throw Error('Không lấy được quan hệ đã xác minh.');return r.json();})
   .then(setLinks).catch(e=>{if(e.name!=='AbortError'){setError(e.message);setLinks(EMPTY);}})
   .finally(()=>{if(!ctrl.signal.aborted)setPending(false);});
  return()=>ctrl.abort();
 },[]);
 const focus=useMemo(()=>focusedFamily(people,links,person.id),[people,links,person.id]);
 const siblings=useMemo(()=>{
  const own=new Set(parentsOf(person));
  if(!own.size)return [];
  return people.filter(other=>other.id!==person.id&&parentsOf(other).some(id=>own.has(id)));
 },[people,person]);
 return <section id="profile-family" className="card person-profile-section fft-profile" aria-label="Quan hệ gia phả theo hồ sơ">
  <div className="person-profile-section-heading"><div><span className="eyebrow">PHẢ HỆ</span>
    <h2>Các mối quan hệ</h2></div></div>
  {pending&&<p className="fft-info" role="status">Đang đồng bộ quan hệ gia phả…</p>}
  {error&&<p className="fft-warning" role="alert">{error} Dưới đây là thông tin cũ chưa xác minh.</p>}
  {!pending&&!links.available&&<p className="fft-info">Chưa có dữ liệu quan hệ mới. Các liên kết đang được lấy từ gia phả cũ và chưa phân loại.</p>}
  <div className="fft-profile-section">
   <h3>Phối ngẫu ({focus.partners.length})</h3>
   {focus.partners.length?focus.partners.map(p=><div key={p.id} className="fft-profile-relation">
    <Link person={p.person} onSelect={onSelect} description={'Đời '+(p.person.generation||'?')}/>
    <State status={p.status}/>
    {p.source&&<small className="fft-source">Nguồn: {p.source}</small>}
   </div>):<p className="person-relation-empty">Chưa có thông tin phối ngẫu.</p>}
  </div>
  <div className="fft-profile-section">
   <h3>Cha mẹ và người giám hộ ({focus.parents.length} nhóm)</h3>
   {focus.parents.length?focus.parents.map((group,index)=><div key={[group.childId,group.parentA,group.parentB,group.kind,index].join(':')} className="fft-profile-relation">
    <div className="fft-profile-relation-head"><b>{LABELS[group.kind]}</b><State status={group.status}/></div>
    {group.people.map(parent=><Link key={parent.id} person={parent} onSelect={onSelect} description={'Đời '+(parent.generation||'?')}/>)}
    {group.source&&<small className="fft-source">Nguồn: {group.source}</small>}
   </div>):<p className="person-relation-empty">Chưa xác định cha mẹ hoặc người giám hộ.</p>}
  </div>
  <div className="fft-profile-section">
   <h3>Con ({focus.counts.children})</h3>
   {canManage&&<button type="button" className="button subtle" onClick={onAddChild}>＋ Thêm con (liên kết cũ)</button>}
   {focus.childrenGroups.length?focus.childrenGroups.map(group=><div className="fft-profile-relation" key={group.key}>
    <div className="fft-profile-relation-head">
      <b>{LABELS[group.kind]+' · '+(group.otherParent?'cùng '+group.otherParent.name:'chưa rõ cha/mẹ còn lại')}</b>
      <State status={group.status}/>
    </div>
    {group.children.map(c=><Link key={c.id} person={c.person} onSelect={onSelect} description={'Đời '+(c.person.generation||'?')}/>)}
   </div>):<p className="person-relation-empty">Chưa có liên kết con.</p>}
  </div>
  <div className="fft-profile-section">
   <h3>Anh/chị/em theo liên kết cũ ({siblings.length})</h3>
   {canManage&&<button type="button" className="button subtle" onClick={onAddSibling}>＋ Thêm anh/chị/em (liên kết cũ)</button>}
   {siblings.map(relative=><Link key={relative.id} person={relative} onSelect={onSelect} description="Có chung mã cha/mẹ trong dữ liệu cũ; chưa xác minh"/>)}
   {!siblings.length&&<p className="person-relation-empty">Chưa có thông tin.</p>}
  </div>
  {canManage&&<button className="button subtle" onClick={onEdit}>Chỉnh sửa quan hệ cũ trong hồ sơ</button>}
  <p className="fft-footnote">Quan hệ chưa xác minh được gắn nhãn riêng. Quan hệ mới và liên kết cũ có thể cùng xuất hiện mà không nhân bản hồ sơ.</p>
 </section>;
}
