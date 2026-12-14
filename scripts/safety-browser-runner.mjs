import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const file='cloudflare/safety-worker.mjs',original=readFileSync(file,'utf8');
const old="console.error('Safety request failed',e.name);";
assert.ok(original.includes(old),'Expected production-safe logging anchor');
try {
 writeFileSync(file,original.replace(old,"console.error('Isolated safety test failed',e.stack);"));
 execFileSync(process.execPath,['scripts/safety-browser-test.mjs'],{stdio:'inherit',timeout:330000,env:process.env});
} finally {
 writeFileSync(file,original);
}
