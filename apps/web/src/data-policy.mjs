/* Owner-approved policy: current production records are the primary dataset.
 * This module only diagnoses; it never rewrites names or infers kinship from a surname.
 */
export const PRIMARY_DATA_POLICY = Object.freeze({
  version: 'tran-primary-v1',
  mode: 'primary',
  surname: 'Trần',
  preserveExistingRecords: true,
  spouseSurnames: 'unrestricted'
});
const normalize = value => String(value ?? '').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd')
  .toLowerCase().replace(/\s+/g, ' ').trim();
// Only explicitly declared legacy labels are recognized. Missing or mixed roles
// must be reviewed by a person, not guessed from parent links, gender or surname.
const descendants = new Set(['hau due', 'con trai', 'con gai', 'truong nam', 'truong nu', 'thu nam', 'thu nu', 'con ut']);
const spouses = new Set(['phoi ngau', 'hon phoi', 'vo', 'chong', 'con dau', 'con re']);
export function lineageRoleOf(person) {
  const role = normalize(person?.relation);
  if (spouses.has(role)) return 'spouse';
  if (descendants.has(role)) return 'descendant';
  return 'unclassified';
}
export function hasTranSurname(name) {
  return normalize(name).split(' ')[0] === 'tran';
}
export function descendantSurnameIssue(person) {
  if (lineageRoleOf(person) !== 'descendant' || !String(person?.name ?? '').trim() || hasTranSurname(person.name)) return null;
  return {
    code: 'descendant_surname',
    severity: 'warning',
    message: 'Hồ sơ đang được ghi là hậu duệ nhưng họ chưa phải Trần. Hãy kiểm tra họ tên và vai trò theo quy ước dòng họ; không tự đổi tên hoặc chuyển thành phối ngẫu.'
  };
}
