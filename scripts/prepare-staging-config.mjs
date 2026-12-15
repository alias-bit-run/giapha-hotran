/**
 * Fail-closed, manual-only staging config generation.
 * Never calls Cloudflare, provisions a database, or touches production data.
 * Template/production configs are static inputs; output is gitignored.
 */
import {readFileSync,writeFileSync,chmodSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyStagingIsolation} from './staging-preflight.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validateStagingOrigin(origin){
 try {
  if(typeof origin!=='string'||origin.length>300)return false;
  const url=new URL(origin);
  return url.origin===origin&&url.protocol==='https:'&&!url.username&&!url.password&&
   url.hostname.split('.').some(label=>label==='staging'||label.startsWith('staging-')||label.endsWith('-staging'));
 }catch{return false;}
}
export function buildStagingConfig(production,example,{databaseId,origin}){
 if(!uuid.test(databaseId||''))throw Error('BLOCK: Staging D1 UUID must be a real separate UUID.');
 if(!validateStagingOrigin(origin))throw Error('BLOCK: Provide an exact HTTPS origin whose hostname contains staging.');
 if(example.workers_dev!==true||example.routes||example.route)
  throw Error('BLOCK: Staging must use a standalone workers.dev worker, never production routes.');
 const original=example.d1_databases;
 if(!Array.isArray(original)||original.length!==1||original[0].binding!=='DB')
  throw Error('BLOCK: Staging template must bind exactly one D1 named DB.');
 if(!/staging/i.test(example.name||''))throw Error('BLOCK: Staging worker requires a distinctive name.');
 const config={...example,d1_databases:[{...original[0],database_id:databaseId}],
  vars:{APP_ENV:'staging',RELATIONSHIP_V2_STAGE:'enabled',RELATIONSHIP_V2_STAGING_ORIGIN:origin}};
 const checked=verifyStagingIsolation(production,config);
 if(!checked.ready)throw Error('BLOCK: '+checked.problems.join(' '));
 if(config.main!==production.main||config.assets?.directory!==production.assets?.directory)
  throw Error('BLOCK: Staging must use the same Worker and frontend asset build as production.');
 return config;
}
function main(){
 const args=process.argv.slice(2);
 if(args.length!==3){console.error('Usage: node scripts/prepare-staging-config.mjs wrangler.jsonc wrangler.staging.example.jsonc wrangler.staging.generated.jsonc');process.exitCode=2;return;}
 try {
  const production=JSON.parse(readFileSync(resolve(args[0]),'utf8'));
  const example=JSON.parse(readFileSync(resolve(args[1]),'utf8'));
  const config=buildStagingConfig(production,example,{databaseId:process.env.CF_STAGING_D1_ID,origin:process.env.CF_STAGING_ORIGIN});
  const output=resolve(args[2]);
  if(output===resolve(args[0])||output===resolve(args[1])||
     !output.endsWith('wrangler.staging.generated.jsonc'))throw Error('BLOCK: Only generated staging config may be overwritten.');
  writeFileSync(output,JSON.stringify(config,null,2)+'\n',{flag:'w',mode:0o600});
  chmodSync(output,0o600);
  console.log('PASS: Separate staging Worker and D1 configuration generated; no deployment executed.');
 }catch(error){console.error(error.message);process.exitCode=2;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main();
