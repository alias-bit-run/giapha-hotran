/**
 * Standalone A4 family book HTML. No embedded external assets, network, scripts.
 * The caller must enforce administrator access before downloading this file.
 */
import {projectFamilyLinks,FAMILY_RELATION_LABELS as LABELS} from './family-focus.mjs';

const safe=(value,max=12000)=>String(value??'').slice(0,max)
 .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
 .replace(/"/g,'&quot;').replace(/'/g,'&#39;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,' ');
const fold=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 .toLowerCase().replace(/đ/g,'d').trim();
const deceased=p=>{
 const death=String(p?.death||'').trim();
 if(/^(?:\d{3,4}|\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})$/.test(death))return true;
 return ['da mat','da khuat','qua doi','mat'].includes(fold(death));
};
const gen=p=>{const n=Number(p.generation);return Number.isInteger(n)&&n>0&&n<100?n:100;};
const genText=n=>n===100?'Chưa xác định đời':'Đời thứ '+n;
const one=value=>safe(String(value||'').replace(/\s+/g,' ').trim(),500);
const permitted=status=>status==='confirmed'||status==='legacy';
const suffix=status=>status==='legacy'?' (dữ liệu cũ, chưa xác minh)':' (đã xác minh)';
const list=items=>items.length?'<ul>'+items.map(x=>'<li>'+x+'</li>').join('')+'</ul>':
 '<p class="empty">Chưa có thông tin được phép xuất trong bản in này.</p>';
const css=[
 '@page{size:A4;margin:18mm 16mm}',
 ':root{font-family:"Noto Sans",Arial,sans-serif;color:#382d27;background:white}',
 '*{box-sizing:border-box}body{margin:0;line-height:1.65;font-size:10.5pt}',
 'a{color:#713f2d;text-decoration:none}a:hover{text-decoration:underline}',
 '.cover{height:87vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;border:2px solid #a6865d;padding:32px;margin:0 auto 25px;max-width:760px}',
 '.cover .kicker{letter-spacing:.22em;color:#90633e;font-size:12pt;font-weight:bold}',
 '.cover h1{color:#693827;font-size:31pt;line-height:1.3;margin:24px 0 12px;overflow-wrap:anywhere}',
 '.cover .subtitle{font-size:14pt;color:#80654a}',
 '.cover .seal{border-top:2px solid #a78554;border-bottom:2px solid #a78554;padding:17px 24px;margin:25px 0}',
 '.cover .footer{margin-top:25px;font-size:10pt;color:#6f5c4b}',
 '.toc{break-after:page;page-break-after:always;max-width:760px;margin:0 auto;padding:18px}',
 '.toc h2{color:#6e3b2b;font-size:19pt}.toc li{margin-bottom:8px}',
 '.intro{font-size:10.5pt;border-left:3px solid #ac8a66;padding:12px 17px;margin:18px 0;color:#554638}',
 '.chapter{break-before:page;page-break-before:always;max-width:760px;margin:0 auto}',
 '.chapter-head{background:#f7f0e7;border-bottom:2px solid #ab855a;padding:18px 20px;margin-bottom:25px}',
 '.chapter-head span{color:#8b603e;letter-spacing:.1em;font-size:9pt;font-weight:bold}',
 '.chapter-head h2{font-size:22pt;color:#693e2b;margin:7px 0}.chapter-head p{margin:0;color:#67513c}',
 '.member{break-inside:avoid;page-break-inside:avoid;padding:16px 0 18px;border-bottom:1px solid #d6c4ad}',
 '.member h3{font-size:15pt;color:#5b3b27;margin:0 0 4px;overflow-wrap:anywhere}',
 '.meta{font-size:9pt;color:#6d5a48;margin:0 0 13px}',
 '.relations{display:grid;grid-template-columns:1fr;gap:5px}',
 '.relations h4,.bio h4{font-size:10pt;color:#775035;margin:8px 0 3px}',
 'ul{margin:5px 0 10px 24px;padding:0}li{margin:4px 0;overflow-wrap:anywhere}',
 '.empty{font-size:9pt;color:#867465;font-style:italic;margin:0 0 5px}',
 '.bio p{white-space:pre-wrap;font-size:10pt;overflow-wrap:anywhere}',
 '.disclaimer{font-size:9pt;line-height:1.6;color:#66513f;margin-top:22px}',
 '@media screen{body{max-width:900px;margin:20px auto;padding:0 20px;background:#fffdf9}.cover{min-height:640px}.chapter{margin-top:40px}}',
 '@media print{a{color:inherit}.cover{height:240mm;break-after:page;page-break-after:always}.toc{break-after:page;page-break-after:always}.chapter{break-before:page}}'
].join('');

export function buildFamilyBook(people,snapshot={},options={}){
 if(!Array.isArray(people))throw Error('Danh sách thành viên không hợp lệ.');
 if(snapshot?.truncated)throw Error('Quan hệ bị giới hạn; không thể xuất sách thiếu liên kết.');
 const includeLiving=options.includeLiving===true,includeBiography=options.includeBiography===true;
 const seen=new Set();
 const all=people.filter(p=>p&&typeof p.id==='string'&&p.id.length>0&&p.id.length<=128&&
  typeof p.name==='string'&&p.name.trim()&&!seen.has(p.id)&&seen.add(p.id));
 const selected=all.filter(p=>includeLiving||deceased(p)).sort((a,b)=>
  gen(a)-gen(b)||(a.branch||'').localeCompare(b.branch||'','vi')||
  a.name.localeCompare(b.name,'vi')||a.id.localeCompare(b.id));
 if(!selected.length)throw Error('Không có hồ sơ đã khuất để xuất. Kiểm tra năm mất hoặc chọn xuất đầy đủ.');
 if(selected.length>2000)throw Error('Vượt giới hạn 2.000 hồ sơ trong một tệp sách.');
 const byId=new Map(selected.map((p,i)=>[p.id,{p,anchor:'member-'+(i+1)}]));
 const link=id=>{const row=byId.get(id);return row?
  '<a href="#'+row.anchor+'">'+one(row.p.name)+'</a>':'';};
 const {partners:allPartners,parents:allParents}=projectFamilyLinks(all,snapshot);
 const partners=allPartners.filter(r=>permitted(r.status)&&byId.has(r.personA)&&byId.has(r.personB));
 const parents=allParents.filter(r=>permitted(r.status)&&byId.has(r.childId)&&
  (byId.has(r.parentA)||(r.parentB&&byId.has(r.parentB))));
 const chapters=new Map();
 for(const p of selected){const g=gen(p);if(!chapters.has(g))chapters.set(g,[]);chapters.get(g).push(p);}
 const headings=[...chapters.entries()].map(([g,members])=>
  '<li><a href="#generation-'+g+'">Đời thứ '+g+'</a> — '+members.length+' hồ sơ</li>').join('');
 let relationshipCount=0;
 const chapterHtml=[...chapters.entries()].map(([g,members])=>
  '<section class="chapter" id="generation-'+g+'"><header class="chapter-head">'+
   '<span>PHẦN GIA PHẢ</span><h2>Đời thứ '+g+'</h2><p>'+members.length+
   ' thành viên trong bản in</p></header>'+
   members.map(p=>{
    const spouse=partners.filter(r=>r.personA===p.id||r.personB===p.id).map(r=>{
     relationshipCount++;
     return link(r.personA===p.id?r.personB:r.personA)+safe(suffix(r.status));
    });
    const parentGroups=parents.filter(r=>r.childId===p.id).flatMap(r=>{
     const ids=[r.parentA,...(r.parentB?[r.parentB]:[])].filter(id=>byId.has(id));
     if(!ids.length)return [];
     relationshipCount+=ids.length;
     return ['<b>'+safe(LABELS[r.kind]||'Cha/mẹ chưa phân loại')+'</b>: '+
       ids.map(link).join(' và ')+safe(suffix(r.status))];
    });
    const childGroups=new Map();
    for(const r of parents.filter(q=>q.parentA===p.id||q.parentB===p.id)){
     const other=r.parentA===p.id?r.parentB:r.parentA;
     const otherId=other&&byId.has(other)?other:null;
     const key=JSON.stringify([otherId,r.kind,r.status]);
     if(!childGroups.has(key))childGroups.set(key,{otherId,kind:r.kind,status:r.status,children:new Set()});
     childGroups.get(key).children.add(r.childId);
    }
    const children=[...childGroups.values()].map(group=>{
     relationshipCount+=group.children.size;
     return '<b>'+safe(LABELS[group.kind]||'Cha/mẹ chưa phân loại')+'</b> — '+
       (group.otherId?'cùng '+link(group.otherId):'cha/mẹ còn lại chưa rõ trong bản in')+
       safe(suffix(group.status))+': '+[...group.children].map(link).join(', ');
    });
    const metadata=[genText(g)];
    if(p.branch)metadata.push('Chi: '+one(p.branch));
    metadata.push(p.gender==='male'?'Nam':p.gender==='female'?'Nữ':'Giới tính chưa rõ');
    if(p.birth)metadata.push('Sinh: '+one(p.birth));
    if(deceased(p))metadata.push('Mất: '+one(p.death));
    const biography=includeBiography&&p.bio?'<section class="bio"><h4>Tiểu sử và ghi chép</h4><p>'+
      safe(p.bio,9000)+'</p></section>':'';
    return '<article id="'+byId.get(p.id).anchor+'" class="member">'+
     '<h3>'+one(p.name)+'</h3><p class="meta">'+metadata.join(' · ')+'</p>'+
     '<div class="relations"><div><h4>Cha mẹ và người giám hộ</h4>'+list(parentGroups)+'</div>'+
     '<div><h4>Phối ngẫu</h4>'+list(spouse)+'</div>'+
     '<div><h4>Con theo nhóm cha mẹ</h4>'+list(children)+'</div></div>'+biography+'</article>';
   }).join('')+'</section>').join('');
 const familyName=one(options.familyName||'Gia phả dòng họ');
 const date=one(options.date||new Date().toLocaleDateString('vi-VN'));
 const html='<!doctype html><html lang="vi"><head><meta charset="UTF-8"/>'+
   '<meta name="viewport" content="width=device-width,initial-scale=1"/>'+
   '<title>Sách gia phả — '+familyName+'</title><style>'+css+'</style></head><body>'+
   '<section class="cover"><span class="kicker">GÌN GIỮ CỘI NGUỒN</span>'+
   '<h1>'+familyName+'</h1><p class="subtitle">Sách gia phả · Bản in lưu giữ nội bộ</p>'+
   '<div class="seal">UỐNG NƯỚC NHỚ NGUỒN</div>'+
   '<p>'+selected.length+' thành viên · '+chapters.size+' thế hệ</p>'+
   '<p class="footer">Biên soạn từ hồ sơ gia phả hiện có · Ngày '+date+'</p></section>'+
   '<section class="toc"><h2>Mục lục</h2><ol>'+headings+'</ol>'+
   '<p class="intro">Bản in chỉ phản ánh thông tin được ghi nhận trong hệ thống. '+
   'Liên kết cũ được đánh dấu chưa xác minh; không suy đoán thêm hôn phối hoặc huyết thống. '+
   'Những người chưa được phép đưa vào bản in không được liệt kê.</p></section>'+
   chapterHtml+'<p class="disclaimer">Tài liệu phục vụ rà soát và lưu giữ trong gia đình. '+
   'Không thay thế hồ sơ hộ tịch hoặc tài liệu xác minh nguồn gốc. '+
   'Mở tệp HTML bằng trình duyệt và chọn In → Lưu thành PDF nếu cần bản PDF.</p>'+
   '</body></html>';
 return {html,summary:{people:selected.length,omittedPrivacy:all.length-selected.length,
  generations:chapters.size,relationships:relationshipCount,includeLiving,includeBiography}};
}
