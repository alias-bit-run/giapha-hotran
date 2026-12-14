import test from 'node:test';
import assert from 'node:assert/strict';
import { PRIMARY_DATA_POLICY, lineageRoleOf, hasTranSurname, descendantSurnameIssue } from '../apps/web/src/data-policy.mjs';
import { reviewGenealogy } from '../apps/web/src/data-quality.mjs';

const person = (id, name, relation, rest = {}) => ({ id, name, relation, parentIds: [], spouseId: '', generation: 2, birth: '', death: '', ...rest });

test('current production dataset is primary and existing records must be preserved', () => {
  assert.equal(PRIMARY_DATA_POLICY.mode, 'primary');
  assert.equal(PRIMARY_DATA_POLICY.surname, 'Trần');
  assert.equal(PRIMARY_DATA_POLICY.preserveExistingRecords, true);
  assert.equal(PRIMARY_DATA_POLICY.spouseSurnames, 'unrestricted');
  assert.ok(Object.isFrozen(PRIMARY_DATA_POLICY));
});

test('male and female descendants use the same Tran rule', () => {
  for (const gender of ['male', 'female']) {
    assert.equal(descendantSurnameIssue(person('a', 'Trần Minh An', 'Hậu duệ', { gender })), null);
    assert.equal(descendantSurnameIssue(person('a', 'Nguyễn Minh An', 'Hậu duệ', { gender }))?.code, 'descendant_surname');
  }
});

test('spouses can have any surname including Tran regardless of gender or parent links', () => {
  for (const name of ['Đỗ Kim Linh', 'Nguyễn An', 'Lê Minh', 'Trần Mai', 'Smith An']) {
    for (const gender of ['male', 'female']) {
      const p = person('s', name, 'Phối ngẫu', { gender, parentIds: ['father', 'mother'] });
      assert.equal(lineageRoleOf(p), 'spouse');
      assert.equal(descendantSurnameIssue(p), null);
    }
  }
});

test('case, whitespace and Unicode normalization do not modify original spelling', () => {
  for (const name of ['Trần An', 'TRẦN AN', '  trần\tAn ', 'Trần An'.normalize('NFD'), 'Tran An']) {
    const p = Object.freeze(person('a', name, '  HẬU   DUỆ '));
    assert.equal(hasTranSurname(name), true);
    assert.equal(descendantSurnameIssue(p), null);
    assert.equal(p.name, name);
  }
});

test('surname comparison matches a whole first token, not a prefix or middle name', () => {
  for (const name of ['Trầnson An', 'Tranvan An', 'Lê Trần An', 'Nguyễn An', '']) assert.equal(hasTranSurname(name), false);
});

test('blank names retain the existing missing-name diagnostic without duplicate surname warning', () => {
  const r = reviewGenealogy([person('a', ' ', 'Hậu duệ')]);
  assert.equal(r.issues.filter(x => x.code === 'missing_name').length, 1);
  assert.equal(r.issues.some(x => x.code === 'descendant_surname'), false);
});

test('unknown, mixed and adoptive labels are not classified by guessing', () => {
  for (const relation of ['', 'Thành viên', 'Con nuôi', 'Hậu duệ / Phối ngẫu', 'Chưa xác định']) {
    for (const name of ['Trần An', 'Nguyễn An']) {
      const p = person('a', name, relation, { parentIds: ['known-parent'], spouseId: 's' });
      assert.equal(lineageRoleOf(p), 'unclassified');
      assert.equal(descendantSurnameIssue(p), null);
    }
  }
  assert.equal(lineageRoleOf(null), 'unclassified');
  assert.equal(descendantSurnameIssue(null), null);
});

test('explicit legacy descendant and spouse labels are handled without surname inference', () => {
  for (const role of ['Con trai', 'Con gái', 'Trưởng nam', 'Trưởng nữ', 'Thứ nam', 'Thứ nữ', 'Con út']) {
    assert.equal(lineageRoleOf({ relation: role }), 'descendant');
  }
  for (const role of ['Hôn phối', 'Vợ', 'Chồng', 'Con dâu', 'Con rể']) {
    assert.equal(descendantSurnameIssue(person('s', 'Nguyễn An', role)), null);
    assert.equal(lineageRoleOf({ relation: role }), 'spouse');
  }
});

test('diagnostic is a non-blocking warning and retains record identity and original name', () => {
  const r = reviewGenealogy([person('original-id', 'Nguyễn An', 'Hậu duệ')]);
  assert.equal(r.totals.error, 0);
  assert.equal(r.totals.warning, 1);
  assert.equal(r.changedRecords, 0);
  assert.deepEqual(r.issues[0].ids, ['original-id']);
  assert.deepEqual(r.issues[0].names, ['Nguyễn An']);
  assert.equal(r.issues[0].severity, 'warning');
  assert.match(r.issues[0].message, /không tự đổi tên/);
});

test('inspection never renames people, changes roles, breaks links or replaces other facts', () => {
  const rows = [person('d', 'Nguyễn Văn A', 'Hậu duệ', { spouseId: 's', bio: 'Bản ghi đang dùng' }), person('s', 'Đỗ B', 'Phối ngẫu', { spouseId: 'd' })];
  const before = JSON.stringify(rows);
  for (const p of rows) { Object.freeze(p.parentIds); Object.freeze(p); }
  Object.freeze(rows);
  const r = reviewGenealogy(rows);
  assert.equal(JSON.stringify(rows), before);
  assert.equal(r.changedRecords, 0);
  assert.equal(r.issues.filter(x => x.code === 'descendant_surname').length, 1);
});

test('archived records remain excluded from active review without deletion', () => {
  const rows = [person('d', 'Nguyễn An', 'Hậu duệ')];
  const r = reviewGenealogy(rows, { deletedIds: ['d'] });
  assert.equal(r.issues.length, 0);
  assert.equal(r.deleted, 1);
  assert.equal(rows.length, 1);
});

test('all surname discrepancies are counted even when report output is truncated', () => {
  const rows = Array.from({ length: 25 }, (_, i) => person(String(i), 'Nguyễn ' + i, 'Hậu duệ'));
  const r = reviewGenealogy(rows, { limit: 3 });
  assert.equal(r.totals.warning, 25);
  assert.equal(r.issues.length, 3);
  assert.equal(r.truncated, true);
  assert.equal(r.changedRecords, 0);
});
