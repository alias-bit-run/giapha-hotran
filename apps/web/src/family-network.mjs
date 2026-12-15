/**
 * Full-family network view. A person is rendered exactly once, while a person
 * can have many spouses, biological/adoptive parent sets and guardians.
 * Does not imply a marriage from a child sharing two parents.
 */
import {projectFamilyLinks} from './family-focus.mjs';

export const NETWORK_LAYOUT=Object.freeze({nodeWidth:184,nodeHeight:120,columnGap:36,rowHeight:244,left:112,top:78});
const cmp=(a,b)=>String(a??'').localeCompare(String(b??''),'vi');
const int=value=>{const n=Number(value);return Number.isInteger(n)&&n>0&&n<=99?n:99;};
const normal=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('vi');
const findPerson=(p)=>p&&typeof p.id==='string'&&p.id.length>0&&p.id.length<=128&&String(p.name||'').trim();
const keyPair=(a,b)=>JSON.stringify([a,b].sort(cmp));

export function layoutWholeFamilyNetwork(people=[],snapshot={},options={}){
 const {nodeWidth:W,nodeHeight:H,columnGap:G,rowHeight:R,left:L,top:T}=NETWORK_LAYOUT;
 const ordered=(Array.isArray(people)?people:[]).filter(findPerson).sort((a,b)=>
   int(a.generation)-int(b.generation)||cmp(normal(a.branch),normal(b.branch))||
   cmp(normal(a.name),normal(b.name))||cmp(a.id,b.id));
 const unique=[...new Map(ordered.map(person=>[person.id,person])).values()];
 const maxPeople=Math.min(2000,Math.max(20,Number(options.maxPeople)||750));
 const selected=unique.slice(0,maxPeople),shown=new Map(selected.map(p=>[p.id,p]));
 const truncated=unique.length>selected.length;
 const {partners,parents}=projectFamilyLinks(selected,snapshot);
 const permitted=status=> options.includeUnreviewed===true||status==='confirmed'||status==='legacy';
 const connections=[],seenEdges=new Set();
 const append=(kind,from,to,status,subtype,source='')=>{
   if(!shown.has(from)||!shown.has(to)||from===to||!permitted(status))return;
   const edgeKey=JSON.stringify([kind,kind==='partner'?keyPair(from,to):from,to,status,subtype]);
   if(seenEdges.has(edgeKey))return;
   seenEdges.add(edgeKey);
   connections.push({id:'e'+connections.length,kind,from,to,status,subtype,source});
 };
 for(const pair of partners)append('partner',pair.personA,pair.personB,pair.status,'partnership',pair.source);
 for(const group of parents)for(const id of [group.parentA,...(group.parentB?[group.parentB]:[])])
   append('parent',id,group.childId,group.status,group.kind,group.source);
 // Every person has exactly one node; relationship edges never clone a profile.
 const lanes=new Map();
 for(const person of selected){
   const gen=int(person.generation);
   if(!lanes.has(gen))lanes.set(gen,[]);
   lanes.get(gen).push(person);
 }
 const generations=[...lanes.keys()].sort((a,b)=>a-b);
 // Deterministic row ordering. Group spouses in each generation and put
 // descendants near the horizontal centroid of their known parents.
 const rowRank=new Map();
 for(const gen of generations){
   const current=lanes.get(gen);
   const parentOf=new Map(current.map(p=>[p.id,[]]));
   for(const edge of connections.filter(e=>e.kind==='parent')){
     if(parentOf.has(edge.to)&&rowRank.has(edge.from))
       parentOf.get(edge.to).push(rowRank.get(edge.from));
   }
   const parentScore=id=>{
     const list=parentOf.get(id);
     return list?.length?list.reduce((a,b)=>a+b,0)/list.length:null;
   };
   // Partner clusters are adjacent when they are in the same generation.
   const clusterParent=new Map(current.map(p=>[p.id,p.id]));
   const root=id=>{let r=id;while(clusterParent.get(r)!==r)r=clusterParent.get(r);return r;};
   for(const edge of connections.filter(e=>e.kind==='partner')){
     if(!clusterParent.has(edge.from)||!clusterParent.has(edge.to))continue;
     const a=root(edge.from),b=root(edge.to);
     if(a!==b)clusterParent.set(b,a);
   }
   const clusters=new Map();
   for(const p of current){
     const id=root(p.id);
     if(!clusters.has(id))clusters.set(id,[]);
     clusters.get(id).push(p);
   }
   const groups=[...clusters.values()].map(group=>{
     const scores=group.map(p=>parentScore(p.id)).filter(n=>n!==null);
     return {group,score:scores.length?scores.reduce((a,b)=>a+b,0)/scores.length:null,
       baseline:ordered.findIndex(p=>p.id===group[0].id)};
   });
   groups.sort((a,b)=>
     (a.score===null?1:0)-(b.score===null?1:0)||
     (a.score??0)-(b.score??0)||a.baseline-b.baseline);
   const sorted=groups.flatMap(g=>g.group.sort((a,b)=>{
     const aa=parentScore(a.id),bb=parentScore(b.id);
     return (aa===null?1:0)-(bb===null?1:0)||(aa??0)-(bb??0)||
       cmp(normal(a.name),normal(b.name))||cmp(a.id,b.id);
   }));
   lanes.set(gen,sorted);
   sorted.forEach((p,i)=>rowRank.set(p.id,(i+0.5)/sorted.length));
 }
 const maxColumns=Math.max(1,...[...lanes.values()].map(row=>row.length));
 const width=L+maxColumns*(W+G)-G+76;
 const height=T+generations.length*R+34;
 const nodes=[],nodeById=new Map(),positions=new Map();
 generations.forEach((gen,row)=>{
   const members=lanes.get(gen);
   const offset=(maxColumns-members.length)*(W+G)/2;
   for(const [column,p] of members.entries()){
     const node={id:p.id,person:p,generation:gen,x:L+offset+column*(W+G),
       y:T+row*R,width:W,height:H};
     nodes.push(node);nodeById.set(node.id,node);
   }
 });
 const routes=[];
 for(const edge of connections){
   const a=nodeById.get(edge.from),b=nodeById.get(edge.to);
   if(!a||!b)continue;
   let d;
   if(edge.kind==='partner'&&a.generation===b.generation){
     const ya=a.y+H-6,yb=b.y+H-6;
     const mid=Math.max(ya,yb)+31;
     d='M '+(a.x+W/2)+' '+ya+' Q '+((a.x+b.x+W)/2)+' '+mid+' '+(b.x+W/2)+' '+yb;
   }else if(edge.kind==='parent'&&a.generation!==b.generation){
     const x1=a.x+W/2,x2=b.x+W/2;
     const y1=a.y+H,y2=b.y;
     const delta=y2-y1;
     if(delta>0){
       const midway=y1+delta/2;
       d='M '+x1+' '+y1+' C '+x1+' '+midway+' '+x2+' '+midway+' '+x2+' '+y2;
     }else{
       d='M '+x1+' '+y1+' C '+x1+' '+(y1+45)+' '+x2+' '+(y2-45)+' '+x2+' '+y2;
     }
   }else{
     const x1=a.x+W/2,x2=b.x+W/2,y1=a.y+H-6,y2=b.y+H-6;
     d='M '+x1+' '+y1+' Q '+((x1+x2)/2)+' '+(Math.max(y1,y2)+40)+' '+x2+' '+y2;
   }
   routes.push({...edge,d});
 }
 const connectionsByPerson=new Map(nodes.map(n=>[n.id,{partners:0,children:0,parents:0,pending:0}]));
 for(const link of connections){
   const source=connectionsByPerson.get(link.from),target=connectionsByPerson.get(link.to);
   if(link.kind==='partner'){source.partners++;target.partners++;}
   else{source.children++;target.parents++;}
   if(link.status==='proposed'||link.status==='disputed'){source.pending++;target.pending++;}
 }
 const labels=generations.map((gen,row)=>({generation:gen,y:T+row*R+H/2}));
 return {nodes,links:routes,generations:labels,width,height,
   counts:{people:nodes.length,partners:connections.filter(e=>e.kind==='partner').length,
     parentEdges:connections.filter(e=>e.kind==='parent').length,
     unreviewed:connections.filter(e=>e.status==='proposed'||e.status==='disputed').length},
   connectionsByPerson,available:snapshot?.available===true,truncated,hiddenPeople:unique.length-selected.length,
   maxPeople};
}
