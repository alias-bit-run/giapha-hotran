import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
function edit(path,fn){const s=readFileSync(path,'utf8'),next=fn(s);if(next!==s)writeFileSync(path,next);}
function once(s,old,next){assert.equal(s.split(old).length,2,'Expected exactly one integration anchor: '+old.slice(0,100));return s.replace(old,next);}
edit('apps/web/src/main.jsx',s=>{
 if(s.includes('// Safety center integration v1'))return s;
 s=once(s,'import { ToolbarMailbox, ToolbarAccount } from "./ToolbarControls.jsx";','import { ToolbarMailbox, ToolbarAccount } from "./ToolbarControls.jsx";\n// Safety center integration v1\nimport { SafetyCenter } from "./SafetyCenter.jsx";');
 s=once(s,'  { id: "admins", label: "Quản trị viên",','  { id: "safety", label: "An toàn dữ liệu", icon: "archive" },\n  { id: "admins", label: "Quản trị viên",');
 s=once(s,'  activity: "Nhật ký hoạt động", personProfile:', '  safety: "An toàn dữ liệu", activity: "Nhật ký hoạt động", personProfile:');
 s=once(s,'["import", "website", "admins", "approvals", "inbox"]','["import", "website", "admins", "approvals", "inbox", "safety"]');
 s=once(s,'    activity: "Theo dõi các thay đổi trong không gian gia phả."','    safety: "Sao lưu an toàn, khôi phục và kiểm tra chất lượng hồ sơ.",\n    activity: "Theo dõi các thay đổi trong không gian gia phả."');
 s=once(s,'  async function addPerson(event) {',`  async function refreshFamilySafely() {
    try {
      const response = await fetch('/api/family', { cache: 'no-store' });
      const next = await readJson(response);
      if (!response.ok) throw Error(next.error || 'Không tải được gia phả.');
      setFamily(next);
      setSelected(old => old ? next.people.find(p => p.id === old.id) || null : null);
    } catch (cause) { setError('Thao tác có thể đã được lưu, nhưng chưa tải lại được dữ liệu: ' + cause.message); }
  }
  useEffect(() => {
    const open = () => navigateToSection('safety');
    window.addEventListener('giapha:open-safety', open);
    return () => window.removeEventListener('giapha:open-safety', open);
  }, []);

  async function addPerson(event) {`);
 s=once(s,'            {active === "activity" && <ActivityPage','            {active === "safety" && isAdmin && <SafetyCenter people={family.people} onFamilyChanged={refreshFamilySafely} onOpenPerson={id => { const person = family.people.find(p => p.id === id); if (person) openPersonProfile(person); else setError("Hồ sơ không ở danh sách hoạt động. Hãy kiểm tra Thùng rác."); }} />}\n            {active === "activity" && <ActivityPage');
 s=once(s,'  values.generation = parents.length ? Math.max(...parents.map((person) => person.generation)) + 1 : Number(values.generation) || 1;','  values.generation = Number(values.generation) || 1;\n  if ("recordVersion" in values) values.recordVersion = Number(values.recordVersion);');
 s=once(s,'  return <div className="person-form-fields">','  return <div className="person-form-fields">\n    <input type="hidden" name="recordVersion" value={person?.recordVersion ?? 0} readOnly />');
 s=once(s,'    if (!window.confirm(`Xóa hồ sơ ${person.name}?`)) return;','    if (!window.confirm(`Chuyển hồ sơ ${person.name} vào thùng rác? Hồ sơ sẽ ẩn khỏi phả đồ; nội dung và quan hệ gốc vẫn được giữ để khôi phục.`)) return;');
 s=once(s,'const response = await fetch(`/api/people/${person.id}`, { method: "DELETE" });','const response = await fetch(`/api/people/${person.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recordVersion: person.recordVersion }) });');
 s=once(s,'      if (!response.ok) throw new Error("Không thể xóa hồ sơ thành viên.");','      if (!response.ok) { const failure = await readJson(response); throw new Error(failure.error || "Không thể chuyển hồ sơ vào thùng rác."); }');
 s=once(s,'      setNotice("Đã xóa hồ sơ thành viên.");','      setNotice("Đã chuyển hồ sơ vào thùng rác. Có thể khôi phục trong An toàn dữ liệu.");\n      await refreshFamilySafely();');
 s=once(s,'onClick={onDelete}>Xóa hồ sơ</button>','onClick={onDelete}>Đưa vào thùng rác</button>');
 s=once(s,'      setNotice("Đã thêm thành viên vào phả đồ.");','      setNotice("Đã thêm thành viên vào phả đồ.");\n      await refreshFamilySafely();');
 s=once(s,'      setNotice("Đã cập nhật hồ sơ thành viên.");','      setNotice("Đã cập nhật hồ sơ thành viên.");\n      await refreshFamilySafely();');
 s=once(s,'      setNotice("Nhập dữ liệu thành công.");','      setNotice("Nhập dữ liệu thành công.");\n      await refreshFamilySafely();');
 s=once(s,'body: JSON.stringify({ province })','body: JSON.stringify({ province, recordVersion: person.recordVersion })');
 s=once(s,'body: JSON.stringify({ ids, province })','body: JSON.stringify({ ids, province, recordVersions: Object.fromEntries(family.people.filter(p => ids.includes(p.id)).map(p => [p.id, p.recordVersion])) })');
 s=once(s,'    return result.updated;','    await refreshFamilySafely();\n    return result.updated;');
 return s;
});
edit('apps/web/src/AccountSecurity.jsx',s=>{
 if(s.includes('Safety launch card v1'))return s;
 const start=s.indexOf('export function BackupCard() {');assert.ok(start>0);assert.ok(s.slice(start).trimEnd().endsWith('}'));
 return s.slice(0,start)+`// Safety launch card v1
export function BackupCard() {
 return <section className="card settings-card backup-card"><div className="settings-title"><span className="settings-icon">⛁</span><div><h2>Sao lưu và an toàn dữ liệu</h2><p>Tạo bản sao mã hóa có hòm thư, ảnh và tài khoản; khôi phục nội dung mà không thay đổi tài khoản hiện có.</p></div></div><button type="button" className="button primary" onClick={() => window.dispatchEvent(new Event('giapha:open-safety'))}>Mở An toàn dữ liệu</button><p className="field-hint">Có thùng rác hồ sơ, lịch sử sửa và công cụ rà soát quan hệ. Không tự sửa hoặc gộp dữ liệu.</p></section>;
}
`;
});
edit('wrangler.jsonc',s=>{const c=JSON.parse(s);assert.ok(['cloudflare/contact-worker.mjs','cloudflare/safety-worker.mjs'].includes(c.main));c.main='cloudflare/safety-worker.mjs';return JSON.stringify(c)+'\n';});
edit('cloudflare/safety-worker.mjs',s=>{
 if(s.includes('// Bulk safety integration v1'))return s;
 s=once(s,"import { mapPerson } from './maps.mjs';","import { mapPerson } from './maps.mjs';\n// Bulk safety integration v1\nimport { bulkPeople } from './safety-bulk.mjs';");
 s=once(s,"const admin=p.startsWith('/api/admin/safety')||p==='/api/admin/restore';","const admin=p.startsWith('/api/admin/safety')||p==='/api/admin/restore',bulk=m==='POST'&&['/api/people/import','/api/people/bulk-province'].includes(p);");
 s=once(s,'if(!admin&&!family&&!personWrite&&!province)','if(!admin&&!family&&!personWrite&&!province&&!bulk)');
 s=once(s,"if((admin||personWrite)&&user.role!=='admin')","if((admin||personWrite||bulk)&&user.role!=='admin')");
 s=once(s,'  if(personWrite){','  if(bulk)return json(await bulkPeople(db,user,p,await body(req,500000)),p.endsWith("/import")?201:200);\n  if(personWrite){');
 s=once(s,"const {backup}=await siteSnapshot(db,{origin:url.origin});backup.scope='site-with-accounts';",`let backup;
   if(b.checkpointId){const chunks=(await db.prepare('SELECT payload FROM safety_restore_chunks WHERE point_id=? ORDER BY part').bind(idOf(b.checkpointId)).all()).results;if(!chunks.length)fail('Không tìm thấy bản dự phòng.',404);backup=JSON.parse(chunks.map(r=>r.payload).join(''));}
   else {backup=(await siteSnapshot(db,{origin:url.origin})).backup;backup.scope='site-with-accounts';}`);
 return s;
});
console.log('Safety integration complete; no database or production commands were executed.');
