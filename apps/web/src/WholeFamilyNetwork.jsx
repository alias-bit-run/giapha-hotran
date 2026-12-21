import {useConfirmation} from './RelationshipManager.jsx';
import {createPortal} from 'react-dom';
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

export function WholeFamilyNetwork({tools,people=[],focusId,onFocusChange,onSelect,viewportRef,homeId,onReview}){
 const [snapshot,setSnapshot]=useState(EMPTY),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [reload,setReload]=useState(0);
 const confirmation=useConfirmation(people,snapshot,setSnapshot,()=>setReload(n=>n+1));
 const [showUnreviewed,setShowUnreviewed]=useState(false),[term,setTerm]=useState(''),[limits,setLimits]=useState(750);
 const [zoom,setZoom]=useState(()=>viewportRef?.current?.zoom??100);
 const [fit,setFit]=useState(false);
 const [bounds,setBounds]=useState({width:0,height:0});
 const drag=useRef(null),pinch=useRef(null);
 useLayoutEffect(()=>{
  const el=canvas.current;
  if(!el)return;
  const root=document.documentElement;
  const measure=()=>setBounds({width:el.clientWidth,height:el.clientHeight,rem:parseFloat(getComputedStyle(root).fontSize)});
  const watch=new ResizeObserver(measure);
  const reading=new MutationObserver(measure);
  watch.observe(el);
  reading.observe(root,{attributes:true,attributeFilter:['style','data-senior']});
  return ()=>{watch.disconnect();reading.disconnect()};
 },[people.length]);
 const graph=useMemo(()=>layoutWholeFamilyNetwork(people,snapshot,
  {includeUnreviewed:showUnreviewed,maxPeople:limits}),[people,snapshot,showUnreviewed,limits]);
 const scale=fit&&bounds.width ? Math.min(1,bounds.width/graph.width,bounds.height/graph.height) : zoom/100;
 const canvas=useRef(null),restored=useRef(false),anchor=useRef(null);
 const resize=value=>{
  const el=canvas.current,next=Math.max(50,Math.min(200,value));
  if(!el||(!fit&&next===zoom))return;
  setFit(false);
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
 },[zoom,scale,viewportRef,fit]);
 useEffect(()=>{
  const ctrl=new AbortController();
  setLoading(true);setError('');
  fetch('/api/family/relationships',{credentials:'same-origin',cache:'no-store',signal:ctrl.signal})
   .then(async r=>{if(!r.ok)throw Error(r.status===401?'Phiên đăng nhập đã hết hạn.':'Không tải được quan hệ gia phả mới.');return r.json();})
   .then(setSnapshot).catch(e=>{if(e.name!=='AbortError'){setSnapshot(EMPTY);setError(e.message);}})
   .finally(()=>{if(!ctrl.signal.aborted)setLoading(false);});
  return()=>ctrl.abort();
 },[reload]);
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
 const rows=[...(snapshot.partnerships||[]),...(snapshot.parentSets||[])];
 const pending=rows.filter(r=>r.verification==='proposed').length;
 const disputed=rows.filter(r=>r.verification==='disputed').length;
 const center=id=>{
  const n=nodes.get(id),el=canvas.current;
  if(!n||!el)return;
  onFocusChange(id);
  if(fit){
   anchor.current={x:n.x+NETWORK_LAYOUT.nodeWidth/2,y:n.y+NETWORK_LAYOUT.nodeHeight/2};
   setFit(false);setZoom(100);return;
  }
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollTo({left:Math.max(0,(n.x+NETWORK_LAYOUT.nodeWidth/2)*scale-el.clientWidth/2),
   top:Math.max(0,(n.y+NETWORK_LAYOUT.nodeHeight/2)*scale-el.clientHeight/2),
   behavior:reduced?'instant':'smooth'});
 };
 const dialog=tools?.closest('dialog');
 const inTools=content=>tools?createPortal(content,tools):content;
 const goTo=id=>{dialog?.close();center(id)};
 if(!people.length)return <section className="fnet-panel" role="status">Chưa có hồ sơ gia phả.</section>;
 // On phones the tools sheet already hosts the secondary actions.
 const reviewNeeded=!loading&&!error&&snapshot.available&&!!(pending+disputed);
 const controlsWidth=670+(reviewNeeded?530:0)+(nodes.has(homeId)?120:0)+(graph.truncated?190:0);
 const compact=!tools&&bounds.width>0&&bounds.width<controlsWidth*Math.max(1,(bounds.rem||18)/18);
 const reviewStatus=[pending&&pending+' chờ xác minh',disputed&&disputed+' tranh chấp',showUnreviewed?'Đang hiện':'Đang ẩn'].filter(Boolean).join(' · ');
 const reviewMessage=`${pending} quan hệ chờ xác minh · ${disputed} tranh chấp. ${showUnreviewed?'Nét đứt biểu thị liên kết chưa xác minh.':'Các quan hệ này đang ẩn.'}`;
 const reviewButtons=reviewNeeded&&<>
   {confirmation.bulk}
   {onReview&&<button className="fnet-small-button" onClick={()=>{dialog?.close();onReview()}}>Rà soát quan hệ</button>}
 </>;
 const options=<div className="fnet-options">
     {snapshot.available&&!!(pending+disputed)&&
      <label><input type="checkbox" checked={showUnreviewed} onChange={e=>setShowUnreviewed(e.target.checked)}/> Hiện quan hệ chưa xác minh</label>}
     {graph.truncated&&limits<2000&&<button className="fnet-small-button" onClick={()=>setLimits(n=>Math.min(2000,n+250))}>Hiện thêm 250 người</button>}
     {nodes.has(homeId)&&<button className="fnet-small-button" onClick={()=>goTo(homeId)}>Vị trí của tôi</button>}
     <button className="fnet-small-button" onClick={()=>goTo(graph.nodes[0]?.id)}>Về thế hệ đầu</button>
     <button type="button" className="fnet-small-button" aria-pressed={fit} onClick={()=>{dialog?.close();fit?resize(100):setFit(true)}}>{fit?'Về 100%':'Vừa màn hình'}</button>
    </div>;
 const guide=<details className="network-guide"><summary aria-label="Chú giải và cách sử dụng">{tools?'Chú giải và cách sử dụng':'Chú giải'}</summary>
  <div className="fnet-legend" aria-label="Chú giải đường nối">
    <span><i className="fnet-swatch fnet-swatch-parent"/> Cha/mẹ → con</span>
    <span><i className="fnet-swatch fnet-swatch-partner"/> Phối ngẫu</span>
    <span><i className="fnet-swatch fnet-swatch-legacy"/> Dữ liệu cũ, chưa xác minh</span>
    <span><i className="fnet-swatch fnet-swatch-adoptive"/> Nuôi dưỡng/giám hộ</span>
    {showUnreviewed&&<span><i className="fnet-swatch fnet-swatch-proposed"/> Chờ duyệt/tranh chấp</span>}
  </div>
  <p className="fnet-instruction">Kéo để di chuyển · Chụm hoặc mở hai ngón tay để thu phóng · Dùng ô tìm kiếm để đưa người vào giữa · Chọn hồ sơ trên thẻ để xem chi tiết.</p>
  </details>;
 return <section className="fnet-panel" aria-label="Phả đồ toàn họ nhiều quan hệ">
  {inTools(<div className="fnet-header">
   <h2>Liên kết nhiều nhánh gia đình</h2>
   {!tools&&reviewNeeded&&<span className="fnet-review-status" role="status" title={reviewMessage}>{compact?reviewStatus:`${pending} chờ xác minh · ${disputed} tranh chấp · ${showUnreviewed?'Đang hiện':'Đang ẩn'}`}</span>}
   <div className="fnet-totals" role="status">
    <strong>{graph.counts.people}</strong> người · <strong>{graph.counts.partners}</strong> phối ngẫu
    · <strong>{graph.counts.parentEdges}</strong> đường cha/mẹ
   </div>
   {!tools&&guide}
  </div>)}
  {loading&&<p role="status" className="fnet-info">Đang tải các quan hệ đã xác minh…</p>}
  {error&&<p role="alert" className="fnet-warning">{error} Bản xem hiện dùng liên kết cũ và đánh dấu chưa xác minh.</p>}
  {!loading&&!error&&!snapshot.available&&<p role="status" className="fnet-info">Đang hiển thị liên kết cũ bằng nét đứt. Các liên kết này chưa được xác minh.</p>}
  {snapshot.truncated&&<p role="alert" className="fnet-warning">Chỉ một phần quan hệ đã được tải. Các số liệu và đường nối dưới đây có thể chưa đầy đủ.</p>}
  {graph.truncated&&<p role="alert" className="fnet-warning">Đang hiển thị {graph.counts.people} người đầu tiên, còn {graph.hiddenPeople} người chưa hiển thị để bảo vệ hiệu năng. Hãy chọn Danh sách để xem toàn bộ.</p>}
  {confirmation.panel}
  {tools&&reviewNeeded&&<>
   <button type="button" className="tm-review" aria-haspopup="dialog" onClick={()=>dialog?.showModal()}>
    <span>{reviewStatus}</span><b aria-hidden="true">›</b>
   </button>
   {inTools(<div className="network-review" role="status">
    <span>{reviewMessage}</span>{reviewButtons}
   </div>)}
  </>}
  {!loading&&!error&&snapshot.available&&!graph.links.length&&!(pending+disputed)&&<p className="fnet-info">Chưa có đường nối trong phạm vi hiển thị. Hãy kiểm tra quan hệ trong từng hồ sơ.</p>}
  <div className="fnet-controls">
    <div className="fnet-find">
     <label htmlFor="fnet-search">Tìm thành viên trong toàn họ</label>
     <input id="fnet-search" type="search" value={term} onChange={e=>setTerm(e.target.value)}
      placeholder={tools?"Tìm thành viên…":"Tìm tên, chi họ, đời…"} autoComplete="off"/>
     {matches.length>0&&<div className="fnet-suggestions" role="group" aria-label="Kết quả tìm người">
      {matches.map(n=><button type="button" key={n.id} onClick={()=>{center(n.id);setTerm('');}}>
       <b>{n.person.name}</b><small>Đời {n.generation}{n.person.branch?' · '+n.person.branch:''}</small>
      </button>)}</div>}
     {term&&matches.length===0&&<small>Không có kết quả trong phần phả đồ đang hiển thị.</small>}
    </div>
    {tools&&createPortal(<TreeZoom zoom={zoom} resize={resize}/>,tools)}
    {tools?inTools(options):!compact&&options}
    <div className="network-scale">
     {tools?<div className="tm-scale" role="group" aria-label="Thu phóng nhanh">
       <button type="button" disabled={fit||zoom<=50} aria-label="Thu nhỏ phả đồ" onClick={()=>resize(zoom-10)}>−</button>
       <button type="button" title="Đặt lại 100%" aria-label="Đặt lại 100%" onClick={()=>resize(100)}>{fit?+(scale*100).toFixed(1):zoom}%</button>
       <button type="button" disabled={!fit&&zoom>=200} aria-label="Phóng to phả đồ" onClick={()=>resize(fit?100:zoom+10)}>+</button>
     </div>:fit?<span role="status">Toàn cảnh · {+(scale*100).toFixed(1)}%</span>:<TreeZoom zoom={zoom} resize={resize}/>}
    </div>
    {!tools&&(compact?<details className="fnet-more" onKeyDown={event=>{
      if(event.key==='Escape'){
       event.currentTarget.open=false;
       event.currentTarget.querySelector('summary').focus();
      }
     }}>
     <summary>{reviewNeeded?'Tác vụ':'Tùy chọn'}</summary>
     <div>{options}{reviewButtons}</div>
    </details>:reviewButtons)}
  </div>
  {tools&&inTools(guide)}
  <div className="fnet-scroll" data-fit={fit}
   onPointerDown={e=>{
    if(e.pointerType!=='mouse'||e.button!==0||e.target.closest('button'))return;
    const el=e.currentTarget;
    drag.current={x:e.clientX+el.scrollLeft,y:e.clientY+el.scrollTop};
    el.setPointerCapture(e.pointerId);
   }}
   onPointerMove={e=>{
    if(!drag.current||!e.currentTarget.hasPointerCapture(e.pointerId))return;
    e.currentTarget.scrollTo(drag.current.x-e.clientX,drag.current.y-e.clientY);
   }}
   onLostPointerCapture={()=>{drag.current=null}}
   onTouchStart={e=>{
    if(e.touches.length!==2||fit)return;
    const [a,b]=e.touches;
    pinch.current={distance:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),zoom};
   }}
   onTouchMove={e=>{
    if(e.touches.length!==2||!pinch.current?.distance)return;
    const [a,b]=e.touches;
    resize(Math.round(pinch.current.zoom*Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)/pinch.current.distance/5)*5);
   }}
   onTouchEnd={()=>{pinch.current=null}} onTouchCancel={()=>{pinch.current=null}} ref={canvas} role="region" tabIndex={0} aria-label="Sơ đồ các thế hệ, có thể cuộn hai chiều"
   onScroll={e=>{if(!fit&&viewportRef)viewportRef.current={zoom,left:e.currentTarget.scrollLeft,top:e.currentTarget.scrollTop};}}>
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
