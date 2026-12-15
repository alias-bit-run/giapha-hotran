/**
 * One-time upgrade for the owner's explicitly authorized demo database.
 * No automatic migration on deployment or page load. The admin must review
 * the snapshot, reauthenticate, and confirm the exact data revision.
 */
import {V2_SCHEMA_STATEMENTS} from './genealogy-v2-schema.mjs';
import {stageLegacyV2,planLegacyV2} from './relationships-v2-store.mjs';
import {relationshipSchemaReady} from './relationships-v2-api.mjs';
import {siteSnapshot,checkpointStatements,revisionGuard,monitoringReady,
 initializeSafety,audit,sha256} from '../safety-store.mjs';

const DEMO_ORIGIN='https://giapha-hotran.hotran.workers.dev';
export function demoV2Enabled(env,origin) {
 try {
  const url=new URL(origin),configured=new URL(env?.RELATIONSHIP_V2_DEMO_ORIGIN);
  return env?.APP_ENV==='demo' && env?.RELATIONSHIP_V2_DEMO_MODE==='enabled' &&
   url.protocol==='https:' && url.origin===configured.origin &&
   origin===DEMO_ORIGIN && env.RELATIONSHIP_V2_DEMO_ORIGIN===DEMO_ORIGIN;
 }catch {return false;}
}
const sourcePeople=async db=>(await db.prepare('SELECT id,spouse_id,parent_ids FROM people ORDER BY id').all()).results;

export async function demoV2Preview(db,origin) {
 if(!await monitoringReady(db))throw Error('SAFETY_NOT_READY');
 const snap=await siteSnapshot(db,{origin,contentOnly:true});
 const people=await sourcePeople(db);
 const plan=planLegacyV2(people);
 const migrated=await relationshipSchemaReady(db);
 return {
  demo:true,readOnly:true,
  revision:snap.revision,
  fingerprint:snap.backup.sha256,
  peopleCount:people.length,
  schemaReady:migrated,
  summary:plan.summary,
  warnings:plan.warnings.slice(0,20),
  backupBytes:new TextEncoder().encode(JSON.stringify(snap.backup)).length,
  backupRequired:true,
  passwordRequired:true
 };
}
/**
 * Before creating v2 tables, persist a content-only recovery checkpoint in
 * the same D1 batch as the schema; identities, users and sessions are untouched.
 * Source relationship links remain in people and are never overwritten.
 * Retrying after an interrupted backfill is idempotent.
 */
export async function upgradeDemoV2(db,user,input,origin) {
 if(input?.confirm!=='NANG CAP DU LIEU THU'||
    !Number.isSafeInteger(input?.revision)||typeof input?.fingerprint!=='string'||
    !user?.id||!user?.name)throw Error('CONFIRMATION_REQUIRED');
 if(!await monitoringReady(db))throw Error('SAFETY_NOT_READY');
 const before=await siteSnapshot(db,{origin,contentOnly:true});
 if(input.revision!==before.revision||input.fingerprint!==before.backup.sha256)
  throw Error('SNAPSHOT_CHANGED');
 const present=await relationshipSchemaReady(db);
 const people=await sourcePeople(db),plan=planLegacyV2(people);
 if(!present) {
  const key=crypto.randomUUID(),point=crypto.randomUUID();
  // The snapshot has already rejected unknown or partially-created tables.
  const ops=[
   revisionGuard(db,before.revision,key),
   ...checkpointStatements(db,before.backup,user,point),
   ...V2_SCHEMA_STATEMENTS.map(sql=>db.prepare(sql)),
   audit(db,user,'relationship-v2-demo-schema-created',
     {checkpoint:point,peopleCount:people.length,revision:before.revision}),
   db.prepare('DELETE FROM safety_guards WHERE id=?').bind(key),
   db.prepare('DELETE FROM safety_restore_points WHERE id NOT IN (SELECT id FROM safety_restore_points ORDER BY created_at DESC,id DESC LIMIT 3)')
  ];
  await db.batch(ops);
 }
 // Install revision triggers on the new tables before backfilling.
 let ready=false;
 for(let i=0;i<8;i++) {
  if((await initializeSafety(db)).ready) {ready=true;break;}
 }
 if(!ready||!await monitoringReady(db))throw Error('SAFETY_NOT_READY');
 const importResult=await stageLegacyV2(db,people,{
  environment:'authorized-demo',approvedTestData:true,actorId:user.id
 });
 const after=await siteSnapshot(db,{origin,contentOnly:true});
 const expected=plan.summary.partnerships+plan.summary.parentSets;
 const partnerRows=after.backup.data.genealogy_v2_partnerships?.length??0;
 const parentRows=after.backup.data.genealogy_v2_parent_sets?.length??0;
 if(partnerRows+parentRows<expected)throw Error('BACKFILL_INCOMPLETE');
 return {upgraded:true,demo:true,legacyPeopleChanged:0,
  checkpointCreated:!present,peopleCount:people.length,
  relationCount:partnerRows+parentRows,
  ...importResult,
  snapshotHash:after.backup.sha256,
  warnings:plan.warnings.slice(0,20)
 };
}
