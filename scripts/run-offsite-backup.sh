#!/usr/bin/env bash
# Full D1 remote backup -> local authenticated encryption -> independent S3 storage.
# Never store or log plaintext SQL outside the ephemeral runner.
set -Eeuo pipefail
set +x
umask 077
: "${CLOUDFLARE_ACCOUNT_ID:?Missing CLOUDFLARE_ACCOUNT_ID secret}"
: "${CLOUDFLARE_API_TOKEN:?Missing CLOUDFLARE_API_TOKEN secret}"
: "${OFFSITE_BACKUP_PASSPHRASE:?Missing OFFSITE_BACKUP_PASSPHRASE secret}"
: "${AWS_ACCESS_KEY_ID:?Missing AWS_ACCESS_KEY_ID secret}"
: "${AWS_SECRET_ACCESS_KEY:?Missing AWS_SECRET_ACCESS_KEY secret}"
: "${OFFSITE_S3_BUCKET:?Missing OFFSITE_S3_BUCKET variable}"
: "${OFFSITE_S3_ENDPOINT:?Missing OFFSITE_S3_ENDPOINT variable}"
if [ "${#OFFSITE_BACKUP_PASSPHRASE}" -lt 24 ]; then
  echo "Encryption passphrase is too short (minimum 24 characters)." >&2
  exit 1
fi
if ! command -v aws >/dev/null 2>&1; then
  echo "AWS CLI is required on the backup runner." >&2
  exit 1
fi
dir="$(mktemp -d "${RUNNER_TEMP:-/tmp}/giapha-offsite.XXXXXX")"
trap 'rm -rf -- "$dir"' EXIT
sql="$dir/export.sql"
encrypted="$dir/backup.gpbackup"
download="$dir/remote.gpbackup"
npx --yes wrangler@4 d1 export giapha-hotran-db --remote --skip-confirmation --output="$sql" >/dev/null
test -s "$sql"
node scripts/offsite-backup.mjs encrypt "$sql" "$encrypted"
rm -f -- "$sql"
node scripts/offsite-backup.mjs verify "$encrypted"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
object="giapha-d1/${stamp}-${GITHUB_RUN_ID:-manual}.gpbackup"
remote="s3://${OFFSITE_S3_BUCKET}/${object}"
aws --endpoint-url "$OFFSITE_S3_ENDPOINT" --region "${OFFSITE_S3_REGION:-us-east-1}" \
  s3 cp "$encrypted" "$remote" --only-show-errors
aws --endpoint-url "$OFFSITE_S3_ENDPOINT" --region "${OFFSITE_S3_REGION:-us-east-1}" \
  s3 cp "$remote" "$download" --only-show-errors
node scripts/offsite-backup.mjs verify "$download"
echo "Encrypted offsite D1 backup uploaded and roundtrip verified: ${object}"
