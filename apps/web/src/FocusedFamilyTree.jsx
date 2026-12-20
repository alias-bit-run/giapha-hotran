import {useConfirmation} from './RelationshipManager.jsx';
import {createPortal} from 'react-dom';
import React,{useEffect,useMemo,useState} from 'react';
import {focusedFamily,relationshipPath,FAMILY_RELATION_LABELS as LABELS} from './family-focus.mjs';
import './focused-family-tree.css';

const searchable=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase();
const EMPTY={available:false,partnerships:[],parentSets:[],truncated:false};

function PersonPicker({people,value,onChange,label}){
  const [term,setTerm]=useState('');
  const options=useMemo(()=>{
    const needle=searchable(term);
    return (needle?people.filter(p=>searchable(p.name+' '+(p.branch||'')+' '+(p.generation||'')).includes(needle)):people)
      .slice(0,120);
  },[people,term]);
  const selected=people.find(p=>p.id===value);
  return <div className="fft-picker">
    <label>{label}<input value={term} onChange={e=>setTerm(e.target.value)}
      placeholder="Lọc theo tên, chi họ hoặc đời…" type="search"
      aria-label={'Tìm '+label}/></label>
    <select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>
      <option value="">— Chọn một người —</option>
      {selected&&!options.some(p=>p.id===value)&&<option value={selected.id}>{selected.name}</option>}
      {options.map(p=><option key={p.id} value={p.id}>{p.name+' · Đời '+(p.generation||'?')+(p.branch?' · '+p.branch:'')}</option>)}
    </select>
    {options.length===120&&<small>Chỉ hiển thị 120 kết quả đầu. Hãy nhập thêm để tìm chính xác.</small>}
  </div>;
}
function VerifiedStatus({status}){
  return <span className={'fft-status fft-status-'+status} title={status==='legacy'?'Chưa phân loại và xác minh từ dữ liệu cũ':undefined}>
    {LABELS[status]||'Chưa rõ trạng thái'}
  </span>;
}
function PersonTile({person,relation,focus=false,onFocus,onProfile}){
  if(!person)return null;
  return <div className={'fft-person'+(focus?' is-focus':'')}>
    <div className="fft-person-meta"><span className="fft-monogram" aria-hidden="true">{person.name?.trim()?.slice(0,1)||'?'}</span>
      <div><strong>{person.name}</strong><small>{'Đời '+(person.generation||'?')+(person.branch?' · '+person.branch:'')}</small></div>
    </div>
    {relation&&<VerifiedStatus status={relation}/>}
    <div className="fft-node-actions">
      {!focus&&<button type="button" onClick={()=>onFocus(person.id)} aria-label={'Đặt '+person.name+' làm trung tâm'}>Xem quanh người</button>}
      <button type="button" onClick={()=>onProfile(person)} aria-label={'Mở hồ sơ '+person.name}>Hồ sơ</button>
    </div>
  </div>;
}
export function FocusedFamilyTree({tools,people=[],focusId,onFocusChange,onSelect}){
  const [links,setLinks]=useState(EMPTY),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [reload,setReload]=useState(0);
 const confirmation=useConfirmation(people,links,setLinks,()=>setReload(n=>n+1));
  const picker=React.useRef(null);
  const inTools=content=>tools?createPortal(content,tools):content;
  const [target,setTarget]=useState('');
  const current=people.some(p=>p.id===focusId)?focusId:people[0]?.id||'';
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError('');
    fetch('/api/family/relationships',{credentials:'same-origin',cache:'no-store',signal:controller.signal})
      .then(async res=>{if(!res.ok)throw Error(res.status===401?'Phiên đăng nhập đã hết hạn.':'Không thể tải quan hệ.');return res.json();})
      .then(data=>setLinks(data))
      .catch(e=>{if(e.name!=='AbortError'){setLinks(EMPTY);setError(e.message);}})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[reload]);
  const focus=useMemo(()=>focusedFamily(people,links,current),[people,links,current]);
  const path=useMemo(()=>target?relationshipPath(people,links,current,target):null,[people,links,current,target]);
  const select=person=>{onFocusChange(person.id);onSelect(person);};
  const focusOn=id=>{onFocusChange(id);setTarget('');};
  if(!people.length)return <section className="fft-panel" role="status">Chưa có hồ sơ trong phả đồ.</section>;
  return <section className="fft-panel" aria-label="Phả đồ quanh một người">
    {inTools(<div className="fft-intro">
      <span className="fft-kicker">PHẢ ĐỒ TƯƠNG TÁC</span>
      <h2>Quanh một người</h2>
      <p>Đặt một thành viên ở giữa để xem cha mẹ, người giám hộ, nhiều phối ngẫu và con với từng người. Một hồ sơ có thể xuất hiện trong nhiều nhóm nhưng luôn dẫn về cùng một người.</p>
    </div>)}
    {loading&&<p className="fft-info" role="status">Đang đồng bộ các liên kết được xác minh…</p>}
    {error&&<p className="fft-warning" role="alert">{error} Đang hiển thị liên kết cũ chưa xác minh để bạn vẫn có thể tra cứu.</p>}
    {!loading&&!error&&!links.available&&<p className="fft-info" role="status">Chưa kích hoạt quản lý quan hệ. Sơ đồ đang dùng liên kết gia phả cũ, được đánh dấu chưa xác minh.</p>}
    {links.truncated&&<p className="fft-warning" role="alert">Bản xem quan hệ bị giới hạn vì dữ liệu quá lớn. Không coi đây là toàn bộ phả hệ.</p>}
    <div className="fft-toolbar">
      {tools?<details ref={picker} className="tm-person">
        <summary><strong>{people.find(p=>p.id===current)?.name}</strong><span>Đổi người</span></summary>
        <PersonPicker people={people} value={current} onChange={id=>{
          if(!id)return;
          focusOn(id);
          picker.current.open=false;
          picker.current.querySelector('summary').focus();
        }} label="Thành viên trung tâm"/>
      </details>:<PersonPicker people={people} value={current} onChange={focusOn} label="Thành viên trung tâm"/>}
      {inTools(<div className="fft-legend">
        <VerifiedStatus status="confirmed"/><VerifiedStatus status="proposed"/><VerifiedStatus status="legacy"/>
      </div>)}
    </div>
    {confirmation.panel}
    {focus.found&&<div className="fft-layout">
      <section className="fft-group fft-ancestors" aria-label="Cha mẹ và người giám hộ">
        <h3>Cha mẹ và người giám hộ</h3>
        {focus.parents.length?focus.parents.map((group,index)=>
          <div key={[group.childId,group.parentA,group.parentB,group.kind,index].join(':')} className="fft-family-group">
            <div className="fft-group-caption"><b>{LABELS[group.kind]}</b><VerifiedStatus status={group.status}/></div>
            {confirmation.button(group.review)}
            {group.source&&<small className="fft-source">Nguồn: {group.source}</small>}
            <div className="fft-people-grid">{group.people.map(p=><PersonTile key={p.id} person={p} relation={group.status} onFocus={focusOn} onProfile={select}/>)}</div>
          </div>
        ):<p className="fft-empty">Chưa có thông tin cha mẹ hoặc người giám hộ.</p>}
      </section>
      <div className="fft-middle">
        <section className="fft-group fft-center" aria-label="Thành viên trung tâm">
          <h3>Người đang xem</h3>
          <PersonTile focus person={focus.person} onFocus={focusOn} onProfile={select}/>
          <div className="fft-counts">{focus.counts.partners} phối ngẫu · {focus.counts.children} người con</div>
        </section>
        <section className="fft-group fft-partners" aria-label="Các phối ngẫu">
          <h3>Phối ngẫu</h3>
          {focus.partners.length?focus.partners.map(p=><div className="fft-family-group" key={p.id}>
            <PersonTile person={p.person} relation={p.status} onFocus={focusOn} onProfile={select}/>
            {confirmation.button(p.review)}
            {p.source&&<small className="fft-source">Nguồn: {p.source}</small>}
          </div>):<p className="fft-empty">Chưa có liên kết phối ngẫu.</p>}
        </section>
      </div>
      <section className="fft-group fft-descendants" aria-label="Các người con theo từng nhóm cha mẹ">
        <h3>Con theo từng nhóm cha mẹ</h3>
        {focus.childrenGroups.length?focus.childrenGroups.map(group=>
          <div key={group.key} className="fft-family-group">
            <div className="fft-group-caption">
              <div><b>{LABELS[group.kind]}</b>
                <span>{group.otherParent?'Cùng '+group.otherParent.name:'Cha/mẹ còn lại chưa rõ'}</span></div>
              <VerifiedStatus status={group.status}/>
            </div>
            <div className="fft-people-grid">
              {group.children.map(child=><div key={child.id}><PersonTile person={child.person} relation={group.status} onFocus={focusOn} onProfile={select}/>
                {confirmation.button(child.review)}
                {child.source&&<small className="fft-source">Nguồn: {child.source}</small>}</div>)}
            </div>
          </div>
        ):<p className="fft-empty">Chưa có liên kết con theo nhóm cha mẹ.</p>}
      </section>
    </div>}
    <section className="fft-explain" aria-label="Giải thích đường liên hệ">
      <h3>Đường liên hệ giữa hai người</h3>
      <p>Chọn người đích để xem các liên kết nối từ <strong>{focus.person?.name}</strong>. Đây là đường liên hệ trong dữ liệu, không tự suy đoán cách xưng hô như bác, chú, cô, dì.</p>
      <PersonPicker people={people} value={target} onChange={setTarget} label="Tìm người muốn tra cứu"/>
      {path?.found&&<ol className="fft-path">{path.steps.map((step,i)=><li key={step.id+'-'+i}>
        {step.via&&<span className="fft-hop">Qua: {step.via.label} · {LABELS[step.via.status]}</span>}
        <button type="button" onClick={()=>focusOn(step.id)}>{step.name}</button>
      </li>)}</ol>}
      {path?.found&&path.unverified&&<p className="fft-warning">Đường nối có liên kết cũ chưa được xác minh; không dùng làm kết luận quan hệ huyết thống.</p>}
      {path&&!path.found&&<p className="fft-info">Chưa tìm được đường liên hệ trong phạm vi 8 bước. Điều này không khẳng định hai người không có quan hệ họ hàng.</p>}
    </section>
    {focus.hasUnverified&&<p className="fft-footnote">ⓘ Quan hệ cũ hoặc đang chờ xét duyệt được phân biệt bằng nhãn trạng thái; không được hiểu là quan hệ đã xác minh.</p>}
  </section>;
}
