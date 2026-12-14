PHASE 5.4 - Deployment and stability update (not production certified)
Use Node.js 24 or newer. From the extracted root: npm ci; npm run build.
Run node cloudflare/test.mjs cloudflare/demo-d1.sql (SQLite adapter tests).
For a fresh LOCAL database only: npx wrangler d1 execute giapha-hotran-db --local --file=cloudflare/demo-d1.sql
For existing databases, never reimport demo SQL. Check whether media_payload exists; apply cloudflare/migration-4.6.sql only if missing, after backup.
Keep existing .dev.vars and local .wrangler state when updating. Never share or commit secrets. For a fresh admin, set ADMIN_BOOTSTRAP_TOKEN to a random secret of at least 32 characters.
Run npx wrangler dev --local --ip 127.0.0.1 --port 8787 after building. Test with demo data. Run npx wrangler deploy --dry-run before any real deployment.
No remote deployment or remote database changes performed. Frontend build blocked in author environment by missing npm cache and Node 22 (Capacitor requires 24). Actual Workers and mobile browser tests pending. Unknown API routes now return 404; full route coverage is not certified. Content-only backups exclude account and community records; use separate protected D1 backups for full disaster recovery. TEST-LOCAL.bat does not initialize or overwrite databases. Relationship validation is not concurrency-safe. Restore requires a manually downloaded backup before overwriting selected content. Do not use real family data until these issues are resolved.

5.4: CHECK-DEPLOY.bat performs local checks and dry-run only.

PHASE 6.0 - Online deployment candidate, NOT production certified.
1. Install Node 24. Run CHECK-DEPLOY.bat. Stop if any check fails.
2. Verify local UI with TEST-LOCAL.bat and a separate demo database.
3. Verify the account and database ID in wrangler.jsonc. For initial admin only, configure ADMIN_BOOTSTRAP_TOKEN via wrangler secret put; use a random secret of at least 32 characters. Never share it.
4. DEPLOY-ONLINE.bat repeats checks, requires explicit DEPLOY confirmation, exports the remote database to private-backups, applies the additive media table migration, and deploys. Keep the SQL backup private: it contains sensitive records. Never import demo SQL remotely. D1 export may fail for some databases; the script stops on failure.
5. Open the URL printed by Wrangler, check /api/health (503 if required tables are absent), then test login, permissions, mobile UI, CRUD, media and backup/restore using non-sensitive data. Health checks table presence only, not full schema or UI.
6. Do not use real family data until outstanding issues listed above are resolved. No remote actions were executed by the author. Windows deployment script was not executed in the Linux author environment.
