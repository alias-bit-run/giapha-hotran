/**
 * Branch edit delegation. Grants only scoped edits to existing profile fields.
 * Never changes a user's global role, branch, genealogy links or archives.
 */
import {fail,audit} from './safety-store.mjs';
const branchName=value=>typeof value==='string'&&value.trim().length>0&&
 value.trim().length<=160&&!/[\u0000-\u001f]/.test(value)?value.trim():null;
export const BRANCH_EDIT_FIELDS=new Set(['recordVersion','name','relation','birth','death','address','province','bio','photo']);
export function validateBranchEditPayload(value){
 if(!value||typeof value!=='object'||Array.isArray(value))fail('Dữ liệu sửa chi họ không hợp lệ.',400);
 const keys=Object.keys(value);
 if(!keys.includes('recordVersion')||keys.length<2||
  keys.some(k=>!BRANCH_EDIT_FIELDS.has(k)))fail('Người phụ trách chi họ chỉ được cập nhật thông tin tiểu sử và liên hệ, không thay đổi đời, chi, giới tính hoặc quan hệ gia đình.',403);
 if(!Number.isSafeInteger(value.recordVersion)||value.recordVersion<0)fail('Phiên bản hồ sơ không hợp lệ.',409);
 return value;
}
export async function ensureBranchTable(db){
 await db.prepare('CREATE TABLE IF NOT EXISTS safety_branch_editors ('+
  'id TEXT PRIMARY KEY,'+
  'user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,'+
  'branch TEXT NOT NULL CHECK(length(branch)>0 AND length(branch)<=160),'+
  "granted_by TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(user_id,branch))").run();
}
export async function branchAccess(db,user){
 await ensureBranchTable(db);
 const granted=(await db.prepare('SELECT g.branch FROM safety_branch_editors g JOIN users u ON u.id=g.user_id '+
  "WHERE g.user_id=? AND u.role='member' AND u.status='active' ORDER BY g.branch"
 ).bind(user.id).all()).results;
 return {branches:granted.map(row=>row.branch),canEdit:granted.length>0};
}
export async function branchGrants(db){
 await ensureBranchTable(db);
 const result=(await db.prepare('SELECT g.user_id AS userId,u.name AS userName,g.branch,g.created_at AS grantedAt '+
  'FROM safety_branch_editors g JOIN users u ON u.id=g.user_id '+
  "WHERE u.role='member' AND u.status='active' ORDER BY g.branch,u.name LIMIT 1000"
 ).all()).results;
 const branches=(await db.prepare(
  "SELECT DISTINCT branch FROM people WHERE trim(branch)<>'' ORDER BY branch LIMIT 300"
 ).all()).results.map(x=>x.branch);
 const members=(await db.prepare(
  "SELECT id,name,email FROM users WHERE role='member' AND status='active' ORDER BY name LIMIT 500"
 ).all()).results;
 return {grants:result,members,branches,truncated:result.length===1000};
}
export async function updateBranchGrant(db,user,body){
 await ensureBranchTable(db);
 const branch=branchName(body?.branch),userId=body?.userId,enabled=body?.enabled;
 if(!branch||typeof userId!=='string'||userId.length<1||userId.length>128||
  typeof enabled!=='boolean')fail('Tài khoản, chi họ hoặc trạng thái quyền không hợp lệ.',400);
 const member=await db.prepare("SELECT id FROM users WHERE id=? AND status='active' AND role='member'").bind(userId).first();
 if(!member)fail('Chỉ cấp quyền cho tài khoản thành viên đang hoạt động.',403);
 const existingBranch=await db.prepare('SELECT 1 valid FROM people WHERE branch=? LIMIT 1').bind(branch).first();
 if(!existingBranch)fail('Chi họ chưa có trong dữ liệu. Cần tạo chi bằng tài khoản quản trị trước.',400);
 const now=new Date().toISOString(),key=crypto.randomUUID();
 const ops=[enabled?
  db.prepare('INSERT OR IGNORE INTO safety_branch_editors(id,user_id,branch,granted_by,created_at) VALUES(?,?,?,?,?)')
   .bind(crypto.randomUUID(),userId,branch,user.id,now):
  db.prepare('DELETE FROM safety_branch_editors WHERE user_id=? AND branch=?').bind(userId,branch),
  audit(db,user,'branch-grant-changed',{memberId:userId,branch,enabled}),
  db.prepare('INSERT INTO activity_logs(id,actor,action,created_at) VALUES(?,?,?,?)').bind(
   key,user.name,enabled?'Cấp quyền cập nhật hồ sơ chi họ':'Thu hồi quyền cập nhật hồ sơ chi họ',now)];
 await db.batch(ops);
 return {updated:true,userId,branch,enabled};
}
export async function assertBranchCanEdit(db,user,id,b){
 validateBranchEditPayload(b);
 await ensureBranchTable(db);
 const row=await db.prepare(
  'SELECT p.branch,p.id,p.seq FROM people p JOIN safety_branch_editors g '+
  'ON g.branch=p.branch AND g.user_id=? '+
  'LEFT JOIN safety_trash t ON t.person_id=p.id WHERE p.id=? AND t.person_id IS NULL'
 ).bind(user.id,id).first();
 if(!row)fail('Bạn không có quyền chỉnh sửa hồ sơ thuộc chi họ này.',403);
 return row.branch;
}
export function branchGrantGuard(db,user,id,branch,guardId){
 return db.prepare(
  'INSERT INTO safety_guards(id,ok) SELECT ?,CASE WHEN EXISTS ('+
  'SELECT 1 FROM safety_branch_editors g JOIN people p ON p.branch=g.branch '+
  'JOIN users u ON u.id=g.user_id AND u.status=\'active\' AND u.role=\'member\' '+
  'WHERE g.user_id=? AND g.branch=? AND p.id=? '+
  'AND NOT EXISTS(SELECT 1 FROM safety_trash t WHERE t.person_id=p.id)) THEN 1 ELSE 0 END'
 ).bind(guardId,user.id,branch,id);
}
