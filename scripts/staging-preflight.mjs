/**
 * Fail-closed preflight for a future Cloudflare staging deployment.
 * This NEVER deploys, migrates, exports or reads D1 rows.
 * Pass actual production and staging Wrangler JSON configs as arguments.
 */
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean=value=>typeof value==='string'?value.trim():'';
function binding(config){
 const matches=Array.isArray(config?.d1_databases)?config.d1_databases.filter(entry=>entry?.binding==='DB'):[];
 return matches.length===1?matches[0]:null;
}
export function verifyStagingIsolation(production,staging){
 const problems=[],checks={workerSeparated:false,databaseSeparated:false,dbNameSeparated:false,routesSeparated:false,sameWorkerCode:false};
 const prodName=clean(production?.name),stageName=clean(staging?.name);
 if(!prodName||!stageName)problems.push('Thiếu tên Worker production hoặc staging.');
 else if(prodName===stageName)problems.push('Staging đang dùng cùng tên Worker production.');
 else checks.workerSeparated=true;
 const prod=binding(production),stage=binding(staging);
 if(!prod||!stage)problems.push('Mỗi môi trường phải có đúng một D1 binding tên DB.');
 else {
  const prodId=clean(prod.database_id),stageId=clean(stage.database_id);
  if(!uuid.test(prodId))problems.push('ID D1 production không hợp lệ; không đoán giá trị.');
  if(!uuid.test(stageId))problems.push('Chưa có ID D1 staging thực hoặc vẫn dùng giá trị ví dụ.');
  if(prodId&&stageId&&prodId===stageId)problems.push('NGUY HIỂM: Staging đang trỏ vào D1 production.');
  else if(uuid.test(prodId)&&uuid.test(stageId))checks.databaseSeparated=true;
  if(!clean(prod.database_name)||!clean(stage.database_name))problems.push('Thiếu tên cơ sở dữ liệu ở một môi trường.');
  else if(clean(prod.database_name)===clean(stage.database_name))problems.push('Staging dùng chung tên cơ sở dữ liệu production.');
  else checks.dbNameSeparated=true;
 }
 const normalRoutes=value=>Array.isArray(value)?value.map(v=>typeof v==='string'?v:(v?.pattern||'')).filter(Boolean):
  typeof value==='string'&&value?[value]:[];
 const prodRoutes=[...normalRoutes(production?.routes),...normalRoutes(production?.route)];
 const stageRoutes=[...normalRoutes(staging?.routes),...normalRoutes(staging?.route)];
 const intersection=stageRoutes.filter(route=>prodRoutes.includes(route));
 if(intersection.length)problems.push('Staging dùng lại route production: '+intersection.join(', '));
 else checks.routesSeparated=true;
 if(!clean(production?.main)||!clean(staging?.main))problems.push('Thiếu tệp Worker chính.');
 else if(clean(production.main)!==clean(staging.main))problems.push('Hai môi trường phải chạy cùng mã Worker để kiểm thử tương thích.');
 else checks.sameWorkerCode=true;
 if(!stageName.includes('staging'))problems.push('Tên Worker thử nghiệm phải có chữ staging để tránh triển khai nhầm.');
 return {ready:problems.length===0,checks,problems,writesPerformed:0};
}

function main(){
 const args=process.argv.slice(2);
 if(args.length!==2){console.error('Cách dùng: node scripts/staging-preflight.mjs wrangler.jsonc wrangler.staging.jsonc');process.exitCode=2;return;}
 try{
  const prod=JSON.parse(readFileSync(resolve(args[0]),'utf8'));
  const stage=JSON.parse(readFileSync(resolve(args[1]),'utf8'));
  const result=verifyStagingIsolation(prod,stage);
  if(!result.ready){for(const reason of result.problems)console.error('BLOCK:',reason);process.exitCode=2;}
  else console.log('PASS: Worker, D1 và route staging tách biệt production; không có thao tác ghi.');
 }catch(error){console.error('BLOCK: Không đọc được cấu hình JSON. Cần cấu hình thật và kiểm tra lại:',error.message);process.exitCode=2;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main();
