/* Pure diagnostics. Reports never mutate or infer missing family facts. */
import { descendantSurnameIssue } from './data-policy.mjs';
export const foldName = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
export function parentIdsOf(person) {
  const raw = person?.parentIds ?? person?.parent_ids ?? [];
  if (Array.isArray(raw)) return raw;
  try { const value = JSON.parse(raw); return Array.isArray(value) ? value : []; } catch { return []; }
}
const exactYear = value => /^\d{3,4}$/.test(String(value || '').trim()) ? Number(value) : /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? Number(value.slice(0, 4)) : null;
export function reviewGenealogy(people, { year = new Date().getUTCFullYear(), limit = 500, deletedIds = [] } = {}) {
  const all = Array.isArray(people) ? people : [], deleted = new Set(deletedIds), byId = new Map(all.map(p => [String(p.id), p]));
  const active = all.filter(p => !deleted.has(String(p.id))), issues = [], seen = new Set(), totals = { error: 0, warning: 0, info: 0 }, groups = new Map();
  const add = (code, severity, ids, message) => {
    ids = [...new Set(ids.map(String))]; const key = code + ':' + ids.slice().sort().join('|'); if (seen.has(key)) return;
    seen.add(key); totals[severity]++; if (issues.length < limit) issues.push({ key, code, severity, ids, names: ids.map(id => byId.get(id)?.name || id), message });
  };
  for (const p of active) {
    const id = String(p.id), raw = p.parentIds ?? p.parent_ids ?? [], parents = parentIdsOf(p);
    const surnameIssue = descendantSurnameIssue(p);
    if (surnameIssue) add(surnameIssue.code, surnameIssue.severity, [id], surnameIssue.message);
    let validParents = Array.isArray(raw); if (typeof raw === 'string') { try { validParents = Array.isArray(JSON.parse(raw)); } catch { validParents = false; } }
    if (!validParents || parents.some(x => typeof x !== 'string')) add('parent_format', 'error', [id], 'Dữ liệu cha/mẹ không đúng cấu trúc. Cần kiểm tra bản gốc trước khi sửa.');
    if (parents.length > 2) add('parent_count', 'warning', [id], 'Có hơn hai liên kết cha/mẹ trong cấu trúc cũ; cần phân loại cha mẹ ruột, nuôi hoặc giám hộ.');
    if (new Set(parents).size !== parents.length) add('parent_duplicate', 'error', [id], 'Một cha/mẹ được ghi lặp lại.');
    if (!String(p.name || '').trim()) add('missing_name', 'error', [id], 'Hồ sơ chưa có họ tên.');
    const birth = exactYear(p.birth), death = exactYear(p.death);
    if (birth && death && death < birth) add('death_before_birth', 'warning', [id], 'Năm mất sớm hơn năm sinh. Chưa tự sửa vì cần đối chiếu tư liệu.');
    if (birth && birth > year) add('future_birth', 'warning', [id], 'Năm sinh nằm trong tương lai.');
    if (death && death > year) add('future_death', 'warning', [id], 'Năm mất nằm trong tương lai.');
    if (birth && death && death - birth > 120) add('unusual_lifespan', 'warning', [id], 'Khoảng năm sinh–mất lớn hơn 120 năm; cần xác minh.');
    for (const pid of parents) {
      if (pid === id) { add('self_parent', 'error', [id], 'Hồ sơ đang tự liên kết làm cha/mẹ của chính mình.'); continue; }
      const parent = byId.get(String(pid));
      if (!parent) { add('missing_parent', 'error', [id, pid], 'Liên kết cha/mẹ trỏ tới hồ sơ không tồn tại.'); continue; }
      if (deleted.has(String(pid))) { add('archived_parent', 'info', [id, pid], 'Cha/mẹ đang ở thùng rác; liên kết gốc vẫn được giữ để khôi phục.'); continue; }
      const pb = exactYear(parent.birth);
      if (birth && pb && (birth - pb < 12 || birth - pb > 80)) add('parent_age', 'warning', [id, pid], 'Chênh lệch tuổi cha/mẹ–con cần đối chiếu. Có thể là quan hệ nuôi dưỡng hoặc dữ liệu chưa chính xác.');
      if (Number(parent.generation) >= Number(p.generation)) add('generation_order', 'warning', [id, pid], 'Số đời của cha/mẹ không nhỏ hơn số đời của con. Cần kiểm tra cách đánh số đời.');
    }
    const spouseId = p.spouseId ?? p.spouse_id ?? '';
    if (spouseId === id) add('self_spouse', 'error', [id], 'Hồ sơ đang tự liên kết làm phối ngẫu.');
    else if (spouseId && !byId.has(spouseId)) add('missing_spouse', 'error', [id, spouseId], 'Liên kết phối ngẫu trỏ tới hồ sơ không tồn tại.');
    else if (spouseId && !deleted.has(spouseId)) {
      const spouse = byId.get(spouseId), back = spouse.spouseId ?? spouse.spouse_id ?? '';
      if (back !== id) add('asymmetric_spouse', 'warning', [id, spouseId], 'Liên kết phối ngẫu hai chiều chưa thống nhất; không tự ghi đè thông tin.');
    }
    if (birth && foldName(p.name)) { const key = foldName(p.name) + '|' + birth; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(id); }
  }
  // Iterative DFS avoids a stack overflow on deep or malformed imports.
  const done = new Set();
  for (const p of active) {
    const root = String(p.id); if (done.has(root)) continue;
    const path = [], visiting = new Map(), stack = [{ id: root, exit: false }];
    while (stack.length) {
      const item = stack.pop();
      if (item.exit) { visiting.delete(item.id); path.pop(); done.add(item.id); continue; }
      if (visiting.has(item.id)) { add('ancestry_cycle', 'error', path.slice(visiting.get(item.id)), 'Các liên kết cha/mẹ tạo thành vòng lặp. Cần xử lý trước khi khôi phục hoặc mở rộng phả hệ.'); continue; }
      if (done.has(item.id) || !byId.has(item.id)) continue;
      visiting.set(item.id, path.length); path.push(item.id); stack.push({ id: item.id, exit: true });
      for (const id of parentIdsOf(byId.get(item.id)).slice().reverse()) if (typeof id === 'string') stack.push({ id, exit: false });
    }
  }
  for (const ids of groups.values()) if (ids.length > 1) add('possible_duplicate', 'warning', ids, 'Trùng họ tên chuẩn hóa và năm sinh. Đây chỉ là gợi ý rà soát, không tự gộp hồ sơ.');
  return { checkedAt: new Date().toISOString(), people: active.length, deleted: deleted.size, totals, total: Object.values(totals).reduce((a, b) => a + b, 0), issues, truncated: seen.size > issues.length, missingBirth: active.filter(p => !String(p.birth || '').trim()).length, changedRecords: 0 };
}
