# Project maintenance constraints

Read `docs/PRIMARY-DATA-POLICY.md` before changing data handling or genealogy behavior.

The owner has designated the data currently used by the production website as the primary dataset. Preserve existing identifiers, people, relationships, media, accounts and history. Old Demo labels and seed files do not authorize resetting, reseeding or replacing production data.

All descendants in this project's declared lineage use the Tran surname (Trần). Spouses may have any surname, including Trần. Determine the role from explicit relationship information, not from gender or surname. Never automatically rename people or reclassify an unclear record to satisfy the rule. Existing mismatches go to non-destructive review.

Use separate local/CI databases for test writes. Never run demo SQL against the production D1 database. Do not publish real data, account hashes, private backups or secrets in repository content or public workflow artifacts. Keep application changes backward compatible and verify backup/recovery behavior before migrations. Treat credentials used in isolated browser tests as test-only, never as production credentials.

Record actual code, test and deployment results. Do not mark the broader roadmap in Issue #7 complete based on a narrower release. Preserve the Long–Phượng visual design.
