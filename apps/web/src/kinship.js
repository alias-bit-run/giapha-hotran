export function kinship(people,a,b){
 const m=new Map(people.map(p=>[p.id,p])); const A=m.get(a),B=m.get(b); if(!A||!B)return {label:'Chọn hai thành viên',path:[]};
 const parents=p=>(p.parentIds||[]).filter(id=>m.has(id)); const sib=(x,y)=>parents(x).some(id=>parents(y).includes(id));
 const sex=(male,female)=>B.gender==='male'?male:B.gender==='female'?female:'Người thân';
 const result=(label,path)=>({label,path:path.map(id=>m.get(id)?.name||id)});
 if(a===b)return result('Cùng một người',[a]);
 if(A.spouseId===b||B.spouseId===a)return result(sex('Chồng','Vợ'),[a,b]);
 if(parents(A).includes(b))return result(sex('Cha','Mẹ'),[a,b]);
 if(parents(B).includes(a))return result(sex('Con trai','Con gái'),[a,b]);
 const older=(x,y)=>/^\d{4}/.test(x.birth||'')&&/^\d{4}/.test(y.birth||'')&&x.birth.slice(0,4)!==y.birth.slice(0,4)?Number(x.birth.slice(0,4))<Number(y.birth.slice(0,4)):null;
 if(sib(A,B)){const o=older(B,A);return result(o===null?'Anh/chị/em (chưa rõ thứ bậc)':o?sex('Anh','Chị'):sex('Em trai','Em gái'),[a,parents(A).find(id=>parents(B).includes(id)),b]);}
 for(const p of parents(A)){const P=m.get(p);if(parents(P).includes(b))return result(P.gender==='male'?sex('Ông nội','Bà nội'):sex('Ông ngoại','Bà ngoại'),[a,p,b]);if(sib(P,B)){const o=older(B,P);let label=P.gender==='male'?(B.gender==='female'?'Cô ruột':o===null?'Bác/chú ruột (chưa rõ tuổi)':o?'Bác ruột':'Chú ruột'):(B.gender==='male'?'Cậu ruột':o===null?'Bác/dì ruột (chưa rõ tuổi)':o?'Bác ruột':'Dì ruột');return result(label,[a,p,parents(P).find(id=>parents(B).includes(id)),b]);}}
 for(const p of parents(B)){if(parents(m.get(p)).includes(a))return result(sex('Cháu trai','Cháu gái'),[a,p,b]);if(sib(A,m.get(p)))return result(sex('Cháu trai (con anh/chị/em)','Cháu gái (con anh/chị/em)'),[a,parents(A).find(id=>parents(m.get(p)).includes(id)),p,b]);for(const q of parents(A)){if(sib(m.get(q),m.get(p)))return result('Anh/chị/em họ (chưa xác định vai vế)',[a,q,parents(m.get(q)).find(id=>parents(m.get(p)).includes(id)),p,b]);}}
 const queue=[[a]],seen=new Set([a]);while(queue.length){const path=queue.shift(),id=path.at(-1),P=m.get(id);const next=[...parents(P),...people.filter(x=>parents(x).includes(id)||x.spouseId===id).map(x=>x.id),P.spouseId];for(const n of next){if(!m.has(n)||seen.has(n))continue;if(n===b)return result('Có liên hệ gia đình – chưa xác định cách xưng hô',[...path,n]);seen.add(n);queue.push([...path,n]);}}return result('Chưa tìm thấy liên hệ trong dữ liệu',[]);
}
