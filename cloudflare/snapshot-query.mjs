/* Inputs are server-generated SELECT statements over the fixed table allowlist.
 * D1 allows at most five terms per compound SELECT. Materialized four-way
 * groups prevent flattening while preserving a single-statement snapshot.
 */
export function snapshotQuery(selects, maxBytes, maxRows = 50000) {
  if (!Array.isArray(selects) || !selects.length || selects.length > 100 || !Number.isSafeInteger(maxBytes) || maxBytes < 1 || !Number.isSafeInteger(maxRows) || maxRows < 1) throw Error('Invalid snapshot query configuration');
  const ctes = []; let level = selects.slice(), serial = 0;
  while (level.length > 4) {
    const next = [];
    for (let offset = 0; offset < level.length; offset += 4) {
      const name = 'snapshot_group_' + serial++;
      ctes.push(name + '(t,k,r) AS MATERIALIZED (' + level.slice(offset, offset + 4).join(' UNION ALL ') + ')');
      next.push('SELECT t,k,r FROM ' + name);
    }
    level = next;
  }
  ctes.push('records(t,k,r) AS MATERIALIZED (' + level.join(' UNION ALL ') + ')');
  ctes.push('budget AS (SELECT COALESCE(SUM(length(CAST(r AS BLOB))),0) bytes,COUNT(*) n FROM records)');
  return 'WITH ' + ctes.join(',') + ` SELECT t,k,r FROM records WHERE (SELECT bytes FROM budget)<=${maxBytes} AND (SELECT n FROM budget)<=${maxRows} UNION ALL SELECT '__budget__','',json_object('bytes',bytes,'n',n) FROM budget ORDER BY t,k`;
}
