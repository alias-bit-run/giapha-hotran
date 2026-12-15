import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutWholeFamilyNetwork,NETWORK_LAYOUT} from './family-network.mjs';

const people=[
 {id:'p',name:'Ông Quang',generation:2,gender:'male',spouseId:'w1'},
 {id:'w1',name:'Bà Mai',generation:2,gender:'female',spouseId:'p'},
 {id:'w2',name:'Bà Hòa',generation:2,gender:'female',spouseId:''},
 {id:'c1',name:'Anh Vinh',generation:3,parentIds:['p','w1']},
 {id:'c2',name:'Chị Oanh',generation:3,parentIds:['p','w2']},
 {id:'c3',name:'Chị Vân',generation:3,parentIds:['p']},
 {id:'adoptive',name:'Cha nuôi',generation:2},
 {id:'guardian',name:'Người giám hộ',generation:1},
 {id:'grandchild',name:'Cháu Linh',generation:4,parentIds:['c1']}
];
const v2={
 available:true,
 partnerships:[
  {personA:'p',personB:'w1',verification:'confirmed',source:'family archive'},
  {personA:'p',personB:'w2',verification:'confirmed'},
  {personA:'guardian',personB:'adoptive',verification:'proposed'},
 ],
 parentSets:[
  {childId:'c1',parentA:'p',parentB:'w1',kind:'biological',verification:'confirmed'},
  {childId:'c2',parentA:'p',parentB:'w2',kind:'biological',verification:'confirmed'},
  {childId:'c3',parentA:'p',parentB:null,kind:'unspecified',verification:'proposed'},
  {childId:'c1',parentA:'adoptive',parentB:null,kind:'adoptive',verification:'confirmed'},
  {childId:'c1',parentA:'guardian',parentB:null,kind:'guardian',verification:'confirmed'}
 ]
};
const edge=(g,kind,from,to)=>g.links.filter(e=>e.kind===kind&&e.from===from&&e.to===to);

test('the full family graph never duplicates a person across partners or parent groups',()=>{
 const original=JSON.stringify({people,v2});
 const graph=layoutWholeFamilyNetwork(people,v2);
 assert.equal(graph.nodes.length,people.length);
 assert.equal(new Set(graph.nodes.map(x=>x.id)).size,people.length);
 assert.deepEqual(graph.nodes.map(x=>x.id).sort(),people.map(p=>p.id).sort());
 assert.equal(graph.counts.partners,2);
 assert.equal(edge(graph,'partner','p','w1').length,1);
 assert.equal(edge(graph,'partner','p','w2').length,1);
 assert.equal(edge(graph,'parent','p','c1').length,1);
 assert.equal(edge(graph,'parent','w1','c1').length,1);
 assert.equal(edge(graph,'parent','p','c2').length,1);
 assert.equal(edge(graph,'parent','w2','c2').length,1);
 assert.equal(graph.counts.parentEdges,7,'three biological + adoption + guardianship links');
 assert.equal(JSON.stringify({people,v2}),original,'all operations are read only');
});
test('guardian, adoption and biological parentage have distinct line types',()=>{
 const graph=layoutWholeFamilyNetwork(people,v2);
 assert.equal(edge(graph,'parent','adoptive','c1')[0].subtype,'adoptive');
 assert.equal(edge(graph,'parent','guardian','c1')[0].subtype,'guardian');
 assert.equal(edge(graph,'parent','p','c1')[0].subtype,'biological');
 assert.equal(graph.counts.parentEdges,7);
 for(const link of graph.links)assert.match(link.d,/^M /);
});
test('a proposed parent does not become a confirmed edge via old parentIds',()=>{
 const graph=layoutWholeFamilyNetwork(people,v2);
 assert.equal(edge(graph,'parent','p','c3').length,0);
 const shown=layoutWholeFamilyNetwork(people,v2,{includeUnreviewed:true});
 assert.equal(edge(shown,'parent','p','c3')[0].status,'proposed');
 assert.equal(shown.counts.unreviewed,2);
 assert.equal(graph.links.some(e=>e.status==='proposed'),false);
});
test('unknown second parent is not turned into a fake spouse',()=>{
 const fixture=[
  {id:'a',name:'A',generation:1},
  {id:'b',name:'B',generation:2,parentIds:['a']}
 ];
 const graph=layoutWholeFamilyNetwork(fixture,{}, {});
 assert.equal(graph.counts.partners,0);
 assert.equal(graph.counts.parentEdges,1);
 assert.equal(edge(graph,'parent','a','b').length,1);
});
test('multiple parent sets connect one child to all valid identities',()=>{
 const graph=layoutWholeFamilyNetwork(people,v2);
 assert.equal(graph.nodes.filter(n=>n.id==='c1').length,1);
 assert.equal(graph.links.filter(e=>e.kind==='parent'&&e.to==='c1').length,4);
 assert.equal(graph.connectionsByPerson.get('c1').parents,4);
});
test('legacy graph remains useful but unverified, and does not hallucinate marriage',()=>{
 const graph=layoutWholeFamilyNetwork(people,{available:false,partnerships:[],parentSets:[]});
 assert.equal(graph.available,false);
 assert.equal(graph.counts.partners,1);
 assert.equal(graph.links.every(e=>e.status==='legacy'),true);
 assert.equal(graph.counts.parentEdges,5);
 assert.equal(graph.links.some(e=>e.kind==='partner'&&e.from==='p'&&e.to==='w2'),false);
});
test('stable layout and positions are independent of input ordering',()=>{
 const a=layoutWholeFamilyNetwork(people,v2);
 const b=layoutWholeFamilyNetwork([...people].reverse(),v2);
 assert.deepEqual(a.nodes.map(n=>[n.id,n.x,n.y]),b.nodes.map(n=>[n.id,n.x,n.y]));
 assert.deepEqual(a.links.map(e=>[e.from,e.to,e.d,e.status]),b.links.map(e=>[e.from,e.to,e.d,e.status]));
});
test('nodes never overlap within a generation, and generations remain separated',()=>{
 const graph=layoutWholeFamilyNetwork(people,v2);
 for(const a of graph.nodes)for(const b of graph.nodes){
  if(a.id===b.id)continue;
  if(a.generation!==b.generation)assert.ok(Math.abs(a.y-b.y)>=NETWORK_LAYOUT.rowHeight);
  else assert.ok(Math.abs(a.x-b.x)>=NETWORK_LAYOUT.nodeWidth+NETWORK_LAYOUT.columnGap);
 }
 assert.ok(graph.width>100&&graph.height>300);
});
test('invalid, phantom and self-referential links cannot create nodes or edges',()=>{
 const subset=[{id:'a',name:'A',generation:2},{id:'b',name:'B',generation:3}];
 const graph=layoutWholeFamilyNetwork(subset,{
  partnerships:[{personA:'a',personB:'a',verification:'confirmed'},
   {personA:'a',personB:'ghost',verification:'confirmed'}],
  parentSets:[{childId:'b',parentA:'ghost',kind:'guardian',verification:'confirmed'},
   {childId:'a',parentA:'a',kind:'biological',verification:'confirmed'}]
 });
 assert.equal(graph.nodes.length,2);
 assert.equal(graph.links.length,0);
});
test('bounded display warns about remaining people and never hides them silently',()=>{
 const rows=Array.from({length:105},(_,i)=>({id:'x'+i,name:'Person '+i,generation:1+i%4}));
 const graph=layoutWholeFamilyNetwork(rows,{}, {maxPeople:80});
 assert.equal(graph.nodes.length,80);
 assert.equal(graph.hiddenPeople,25);
 assert.equal(graph.truncated,true);
 assert.equal(graph.counts.people+graph.hiddenPeople,105);
});
test('a missing or unknown generation receives a separate terminal lane',()=>{
 const graph=layoutWholeFamilyNetwork([
  {id:'a',name:'An',generation:1},
  {id:'b',name:'Bình',generation:0},
  {id:'c',name:'Châu',generation:'unknown'}
 ],{});
 assert.deepEqual(graph.generations.map(x=>x.generation),[1,99]);
 assert.equal(graph.nodes.length,3);
});
test('cycles do not recurse or crash the layout',()=>{
 const rows=[{id:'a',name:'A',generation:1,parentIds:['b']},{id:'b',name:'B',generation:2,parentIds:['a']}];
 const graph=layoutWholeFamilyNetwork(rows,{});
 assert.equal(graph.nodes.length,2);
 assert.equal(graph.counts.parentEdges,2);
});
