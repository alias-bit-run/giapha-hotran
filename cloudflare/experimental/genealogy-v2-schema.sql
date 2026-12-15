-- EXPERIMENTAL / STAGING ONLY. DO NOT execute against production D1.
-- No application runtime imports or executes this file. The existing people,
-- spouse_id, parent_ids and backup format remain authoritative until an
-- independently verified D1 migration + complete backup/restore rollout.
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS genealogy_v2_partnerships (
  id TEXT PRIMARY KEY,
  person_a TEXT NOT NULL REFERENCES people(id) ON DELETE RESTRICT,
  person_b TEXT NOT NULL REFERENCES people(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL DEFAULT 'spouse' CHECK (kind='spouse'),
  verification TEXT NOT NULL DEFAULT 'proposed' CHECK (verification IN ('proposed','confirmed','disputed')),
  source TEXT NOT NULL DEFAULT '',
  began TEXT NOT NULL DEFAULT '',
  ended TEXT NOT NULL DEFAULT '',
  legacy_reference TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  CHECK (person_a < person_b),
  UNIQUE (person_a,person_b)
);
CREATE INDEX IF NOT EXISTS genealogy_v2_partnership_person_b ON genealogy_v2_partnerships(person_b);

-- One child with one or two KNOWN parents. A NULL second parent explicitly
-- represents unknown/not provided; never invent a placeholder people record.
-- Each child can have multiple sets: biological, adoptive, guardian and unresolved.
CREATE TABLE IF NOT EXISTS genealogy_v2_parent_sets (
  id TEXT PRIMARY KEY,
  child_id TEXT NOT NULL REFERENCES people(id) ON DELETE RESTRICT,
  parent_a TEXT NOT NULL REFERENCES people(id) ON DELETE RESTRICT,
  parent_b TEXT REFERENCES people(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL CHECK (kind IN ('biological','adoptive','guardian','unspecified')),
  verification TEXT NOT NULL DEFAULT 'proposed' CHECK (verification IN ('proposed','confirmed','disputed')),
  source TEXT NOT NULL DEFAULT '',
  began TEXT NOT NULL DEFAULT '',
  ended TEXT NOT NULL DEFAULT '',
  legacy_reference TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  CHECK (child_id <> parent_a),
  CHECK (parent_b IS NULL OR (child_id <> parent_b AND parent_a < parent_b))
);
CREATE UNIQUE INDEX IF NOT EXISTS genealogy_v2_parent_unique
  ON genealogy_v2_parent_sets(child_id,parent_a,coalesce(parent_b,''),kind);
CREATE INDEX IF NOT EXISTS genealogy_v2_parent_person_a ON genealogy_v2_parent_sets(parent_a);
CREATE INDEX IF NOT EXISTS genealogy_v2_parent_person_b ON genealogy_v2_parent_sets(parent_b);

-- Audit trail for future review, confirmation and corrections. No deletes/
-- updates are exposed through the production worker in this change.
CREATE TABLE IF NOT EXISTS genealogy_v2_change_log (
  id TEXT PRIMARY KEY,
  entity_kind TEXT NOT NULL CHECK (entity_kind IN ('partnership','parent_set')),
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('propose','confirm','dispute','correct')),
  actor_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  before_json TEXT NOT NULL DEFAULT '',
  after_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS genealogy_v2_changes_entity
  ON genealogy_v2_change_log(entity_kind,entity_id,created_at);

-- The audit log is created by triggers so INSERT OR IGNORE retries cannot
-- create false "created" events for rows already present.
CREATE TRIGGER IF NOT EXISTS genealogy_v2_audit_partnership_insert
AFTER INSERT ON genealogy_v2_partnerships
WHEN COALESCE((SELECT mode FROM safety_context WHERE id=1),'')<>'restore'
BEGIN
  INSERT INTO genealogy_v2_change_log(id,entity_kind,entity_id,action,actor_id,created_at,before_json,after_json)
  VALUES(lower(hex(randomblob(16))),'partnership',NEW.id,'propose',NEW.created_by,
         strftime('%Y-%m-%dT%H:%M:%fZ','now'),'',
         json_object('person_a',NEW.person_a,'person_b',NEW.person_b,
                     'verification',NEW.verification,'source',NEW.source,
                     'legacy_reference',NEW.legacy_reference));
END;
CREATE TRIGGER IF NOT EXISTS genealogy_v2_audit_parent_set_insert
AFTER INSERT ON genealogy_v2_parent_sets
WHEN COALESCE((SELECT mode FROM safety_context WHERE id=1),'')<>'restore'
BEGIN
  INSERT INTO genealogy_v2_change_log(id,entity_kind,entity_id,action,actor_id,created_at,before_json,after_json)
  VALUES(lower(hex(randomblob(16))),'parent_set',NEW.id,'propose',NEW.created_by,
         strftime('%Y-%m-%dT%H:%M:%fZ','now'),'',
         json_object('child_id',NEW.child_id,'parent_a',NEW.parent_a,'parent_b',NEW.parent_b,
                     'kind',NEW.kind,'verification',NEW.verification,
                     'source',NEW.source,'legacy_reference',NEW.legacy_reference));
END;
