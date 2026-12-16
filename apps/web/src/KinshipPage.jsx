import React,{useMemo,useState} from 'react';
import {kinship} from './kinship.js';
import {foldName,parentIdsOf} from './data-quality.mjs';

const describe=p=>[p.name,p.generation&&'Đời '+p.generation,p.branch,p.birth&&'Sinh '+p.birth].filter(Boolean).join(' · ');

function PickRelative({people,label,selection,change}){
 const words=foldName(selection.query).split(' ').filter(Boolean);
 const matches=people.filter(person=>words.every(word=>person.indexText.includes(word)));
 return <div className="relative-pick">
  <label>{label}
   <input type="search" placeholder="Tìm tên, chi, đời hoặc năm sinh" autoComplete="off"
    value={selection.query} onChange={e=>change({id:'',query:e.target.value})}/>
  </label>
  <select value={selection.id} disabled={!matches.length} aria-label={'Chọn '+label.toLowerCase()}
    onChange={e=>change({...selection,id:e.target.value})}>
   <option value="">{matches.length?'Chọn trong '+matches.length+' hồ sơ':'Không tìm thấy hồ sơ'}</option>
   {matches.map(p=><option key={p.id} value={p.id}>{describe(p)}</option>)}
  </select>

 </div>;
}

export function KinshipPage({people,homeId}){
 const [a,A]=useState({id:homeId||'',query:''}),[b,B]=useState({id:'',query:''});
 const list=useMemo(()=>people.map(p=>({...p,parentIds:parentIdsOf(p),indexText:foldName(describe(p))})),[people]);
 const r=useMemo(()=>kinship(list,a.id,b.id),[list,a.id,b.id]);
 return <section className="card kinship-card">
  <p>Chọn hai người để xem cách gọi trong gia đình. Có thể gõ tên không dấu.</p>
  <div className="kinship-fields">
   <PickRelative people={list} selection={a} change={A} label="Thành viên thứ nhất"/>
   <PickRelative people={list} selection={b} change={B} label="Thành viên thứ hai"/>
  </div>
  <div className="relative-tools">
   <button className="button subtle" onClick={()=>{A(b);B(a)}} aria-label="Đảo chiều tra cứu">Đảo chiều</button>
   {homeId&&<button className="button subtle" onClick={()=>A({id:homeId,query:''})}>So với tôi</button>}
   <button className="button subtle" onClick={()=>{A({id:'',query:''});B({id:'',query:''})}}>Xóa lựa chọn</button>
  </div>
  <div aria-live="polite" className="kinship-result">
   {a.id&&b.id&&a.id!==b.id&&<strong>{list.find(p=>p.id===b.id)?.name} là gì của {list.find(p=>p.id===a.id)?.name}?</strong>}
   <h2>{r.label}</h2>
   {r.path.length>0&&<p>{r.path.join(' → ')}</p>}
   <small>Kết quả dựa trên liên kết cha mẹ và hôn phối trong hồ sơ. Cách gọi có thể khác theo vùng và thứ bậc gia đình.</small>
  </div>
 </section>;
}
