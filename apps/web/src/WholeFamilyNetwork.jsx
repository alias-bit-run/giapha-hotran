import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {layoutWholeFamilyNetwork,NETWORK_LAYOUT} from './family-network.mjs';
import {FAMILY_RELATION_LABELS as LABELS} from './family-focus.mjs';
import './whole-family-network.css';

const EMPTY={available:false,partnerships:[],parentSets:[],truncated:false};
const fold=value=>String(value||'').normalize('NFD')
 .replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().trim();
const textFor = link => link.kind==='partner'?'phối ngẫu':LABELS[link.subtype]||'cha/mẹ';
export function TreeZoom({zoom,resize,className=""}){
 return (
    <section className={("fnet-zoom "+className).trim()} role="group" aria-label="Thu phóng phả đồ">
     <button type="button" aria-label="Thu nhỏ phả đồ" disabled={zoom<=50} onClick={()=>resize(Math.max(50,zoom-10))}>−</button>
     <input type="range" aria-label="Tỷ lệ phả đồ" aria-valuetext={zoom+'%'} min="50" max="200" step="5"
      value={zoom} onChange={e=>resize(e.target.valueAsNumber)}/>
     <button type="button" aria-label="Phóng to phả đồ" disabled={zoom>=200} onClick={()=>resize(Math.min(200,zoom+10))}>+</button>
     <output>{zoom}%</output>
     <button type="button" className="fnet-reset" onClick={()=>resize(100)}>Đặt lại</button>
    </section>
 );
}

export function WholeFamilyNetwork({people=[],focusId,onFocusChange,onSelect,viewportRef}){
 const [snapshot,setSnapshot]=useState(EMPTY),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [showUnreviewed,setShowUnreviewed]=useState(false),[term,setTerm]=useState(''),[limits,setLimits]=useState(750);
 const [zoom,setZoom]=useState(()=>viewportRef?.current?.zoom??100);
 const scale=zoom/100;
 const canvas=useRef(null),restored=useRef(false),anchor=useRef(null);
 const resize=value=>{
  const el=canvas.current,next=Math.max(50,Math.min(200,value));
  if(!el||next===zoom)return;
  // When the whole board fits, its auto margins put its midpoint at the scrollport center.
  anchor.current={
   x:el.scrollWidth<=el.clientWidth ? graph.width/2 : (el.scrollLeft+el.clientWidth/2)/scale,
   y:Math.min(graph.height/2,el.clientHeight/(2*scale))+el.scrollTop/scale
  };
  setZoom(next);
 };
 useLayoutEffect(()=>{
  const el=canvas.current,point=anchor.current;
  if(!el||!point)return;
  anchor.current=null;
  el.scrollTo({left:point.x*scale-el.clientWidth/2,top:point.y*scale-el.clientHeight/2,behavior:'instant'});
  if(viewportRef)viewportRef.current={zoom,left:el.scrollLeft,top:el.scrollTop};
 },[zoom,scale,viewportRef]);
 useEffect(()=>{
  const ctrl=new AbortController();
  setLoading(true);setError('');
  fetch('/api/family/relationships',{credentials:'same-origin',cache:'no-store',signal:ctrl.signal})
   .then(async r=>{if(!r.ok)throw Error(r.status===401?'Phiên đăng nhập đã hết hạn.':'Không tải được quan hệ gia phả mới.');return r.json();})
   .then(setSnapshot).catch(e=>{if(e.name!=='AbortError'){setSnapshot(EMPTY);setError(e.message);}})
   .finally(()=>{if(!ctrl.signal.aborted)setLoading(false);});
  return()=>ctrl.abort();
 },[]);
 const graph=useMemo(()=>layoutWholeFamilyNetwork(people,snapshot,
  {includeUnreviewed:showUnreviewed,maxPeople:limits}),[people,snapshot,showUnreviewed,limits]);
 const nodes=useMemo(()=>new Map(graph.nodes.map(n=>[n.id,n])),[graph]);
 const matches=useMemo(()=>{
  if(!term.trim())return [];
  const query=fold(term);
  return graph.nodes.filter(n=>fold(n.person.name+' '+(n.person.branch||'')+' '+n.generation).includes(query)).slice(0,18);
 },[graph,term]);
 useEffect(()=>{
  if(loading||!canvas.current||restored.current)return;
  const raf=requestAnimationFrame(()=>{
   if(!canvas.current)return;
   const saved=viewportRef?.current;
   if(saved?.zoom||saved?.left||saved?.top){
    canvas.current.scrollLeft=saved.left;canvas.current.scrollTop=saved.top;
   }else{
    const n=nodes.get(focusId)||graph.nodes[0];
    if(n){
     canvas.current.scrollLeft=Math.max(0,(n.x+NETWORK_LAYOUT.nodeWidth/2)*scale-canvas.current.clientWidth/2);
     canvas.current.scrollTop=Math.max(0,(n.y+NETWORK_LAYOUT.nodeHeight/2)*scale-canvas.current.clientHeight/2);
    }
   }
   restored.current=true;
  });
  return()=>cancelAnimationFrame(raf);
 },[loading,graph,nodes,focusId,viewportRef,scale]);
 const center=id=>{
  const n=nodes.get(id),el=canvas.current;
  if(!n||!el)return;
  onFocusChange(id);
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollTo({left:Math.max(0,(n.x+NETWORK_LAYOUT.nodeWidth/2)*scale-el.clientWidth/2),
   top:Math.max(0,(n.y+NETWORK_LAYOUT.nodeHeight/2)*scale-el.clientHeight/2),
   behavior:reduced?'instant':'smooth'});
 };
 if(!people.length)return <section className="fnet-panel" role="status">Chưa có hồ sơ gia phả.</section>;
 return <section className="fnet-panel" aria-label="Phả đồ toàn họ nhiều quan hệ">
  <div className="fnet-header">
   <div><p className="fnet-kicker">PHẢ ĐỒ TOÀN HỌ</p><h2>Liên kết nhiều nhánh gia đình</h2>
    <p>Mỗi thành viên xuất hiện đúng một lần. Đường nối thể hiện nhiều hôn phối, cha mẹ ruột/nuôi và giám hộ, kể cả khi các nhánh giao nhau.</p></div>
   <div className="fnet-totals" role="status">
    <strong>{graph.counts.people}</strong> người · <strong>{graph.counts.partners}</strong> phối ngẫu
    · <strong>{graph.counts.parentEdges}</strong> đường cha/mẹ
   </div>
  </div>
  {loading&&<p role="status" className="fnet-info">Đang tải các quan hệ đã xác minh…</p>}
  {error&&<p role="alert" className="fnet-warning">{error} Bản xem hiện dùng liên kết cũ và đánh dấu chưa xác minh.</p>}
  {!loading&&!error&&!snapshot.available&&<p role="status" className="fnet-info">Quan hệ v2 chưa được khởi tạo trên cơ sở dữ liệu. Các liên kết cũ được hiển thị riêng, không coi là đã xác minh.</p>}
  {snapshot.truncated&&<p role="alert" className="fnet-warning">API giới hạn số lượng quan hệ. Đường nối trên phả đồ không thể hiện đầy đủ toàn bộ dữ liệu.</p>}
  {graph.truncated&&<p role="alert" className="fnet-warning">Đang hiển thị {graph.counts.people} người đầu tiên, còn {graph.hiddenPeople} người chưa hiển thị để bảo vệ hiệu năng. Hãy chọn Danh sách để xem toàn bộ.</p>}
  <div className="fnet-controls">
    <div className="fnet-find">
     <label htmlFor="fnet-search">Tìm thành viên trong toàn họ</label>
     <input id="fnet-search" type="search" value={term} onChange={e=>setTerm(e.target.value)}
      placeholder="Tìm tên, chi họ, đời…" autoComplete="off"/>
     {matches.length>0&&<div className="fnet-suggestions" role="group" aria-label="Kết quả tìm người">
      {matches.map(n=><button type="button" key={n.id} onClick={()=>{center(n.id);setTerm('');}}>
       <b>{n.person.name}</b><small>Đời {n.generation}{n.person.branch?' · '+n.person.branch:''}</small>
      </button>)}</div>}
     {term&&matches.length===0&&<small>Không có kết quả trong phần phả đồ đang hiển thị.</small>}
    </div>
    <div className="fnet-options">
     {snapshot.available&&snapshot.partnerships.concat(snapshot.parentSets).some(row=>row.verification==='proposed'||row.verification==='disputed')&&
      <label><input type="checkbox" checked={showUnreviewed} onChange={e=>setShowUnreviewed(e.target.checked)}/> Hiện quan hệ đang chờ duyệt/tranh chấp (chỉ quản trị)</label>}
     {graph.truncated&&limits<2000&&<button className="fnet-small-button" onClick={()=>setLimits(n=>Math.min(2000,n+250))}>Hiện thêm 250 người</button>}
     <button className="fnet-small-button" onClick={()=>center(graph.nodes[0]?.id)}>Về thế hệ đầu</button>
    </div>
    <TreeZoom zoom={zoom} resize={resize}/>
  </div>
  <div className="fnet-legend" aria-label="Chú giải đường nối">
    <span><i className="fnet-swatch fnet-swatch-parent"/> Cha/mẹ → con</span>
    <span><i className="fnet-swatch fnet-swatch-partner"/> Phối ngẫu</span>
    <span><i className="fnet-swatch fnet-swatch-legacy"/> Dữ liệu cũ, chưa xác minh</span>
    <span><i className="fnet-swatch fnet-swatch-adoptive"/> Nuôi dưỡng/giám hộ</span>
    {showUnreviewed&&<span><i className="fnet-swatch fnet-swatch-proposed"/> Chờ duyệt/tranh chấp</span>}
  </div>
  <p className="fnet-instruction">Vuốt ngang và dọc để di chuyển · Dùng ô tìm kiếm để đưa người vào giữa · Chọn hồ sơ trên thẻ để xem chi tiết.</p>
  <div className="fnet-scroll" ref={canvas} role="region" tabIndex={0} aria-label="Sơ đồ các thế hệ, có thể cuộn hai chiều"
   onScroll={e=>{if(viewportRef)viewportRef.current={zoom,left:e.currentTarget.scrollLeft,top:e.currentTarget.scrollTop};}}>
   <div className="fnet-size" style={{width:graph.width*scale,height:graph.height*scale}}>
   <div className="fnet-board" style={{width:graph.width,height:graph.height,transform:'scale('+scale+')'}}>
    <svg className="fnet-lines" width={graph.width} height={graph.height} viewBox={'0 0 '+graph.width+' '+graph.height} aria-hidden="true">
     {graph.links.map(link=><path key={link.id} className={'fnet-edge fnet-edge-'+link.kind+' fnet-edge-'+link.status+' fnet-edge-'+link.subtype} d={link.d}/>)}
    </svg>
    {graph.generations.map(g=><span className="fnet-generation" key={g.generation}
      style={{left:12,top:g.y-13}}>ĐỜI {g.generation}</span>)}
    {graph.nodes.map(node=>{
     const counts=graph.connectionsByPerson.get(node.id);
     const selected=node.id===focusId;
     const p=node.person;
     return <div key={node.id} data-person-id={node.id}
      className={'fnet-node'+(selected?' fnet-selected':'')}
      style={{left:node.x,top:node.y,width:NETWORK_LAYOUT.nodeWidth,minHeight:NETWORK_LAYOUT.nodeHeight}}>
      <span className="fnet-node-branch">{p.branch||'Dòng họ'} · Đời {node.generation}</span>
      <strong title={p.name}>{p.name}</strong>
      <small>{counts.partners} phối ngẫu · {counts.parents} liên kết cha/mẹ · {counts.children} con</small>
      <div className="fnet-node-actions">
       <button type="button" aria-label={'Đưa '+p.name+' vào giữa'} onClick={()=>center(p.id)}>Ở giữa</button>
       <button type="button" aria-label={'Xem hồ sơ '+p.name} onClick={()=>{onFocusChange(p.id);onSelect(p);}}>Hồ sơ</button>
      </div>
     </div>;
    })}
   </div>
   </div>
  </div>
  <p className="fnet-footnote">Liên kết nét đứt cần đối chiếu với nguồn gốc hoặc xét duyệt. Bản xem thể hiện mạng lưới theo đời, không tự suy đoán một cuộc hôn nhân từ việc có con chung. Các hồ sơ dùng cùng một mã định danh ở mọi nhánh.</p>
 </section>;
}
