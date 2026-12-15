import {sha256,fail,monitoringReady,siteSnapshot,validateArchive,audit,revisionGuard,personGuard} from './safety-store.mjs';

// A portable full backup for the selected pair, at the exact preview revision.
// No merge, archive, or restore operation is performed here.
export async function prepareDuplicateBackup(db,user,input,origin){
 const ids=[input?.keepId,input?.otherId],versions=input?.recordVersions;
 if(ids.some(id=>typeof id!=='string'||!id||id.length>128)||ids[0]===ids[1])
  fail('Cặp hồ sơ không hợp lệ.',400);
 if(!Number.isSafeInteger(input.revision)||input.revision<0||!versions||
    ids.some(id=>!Object.hasOwn(versions,id)||!Number.isSafeInteger(versions[id])||versions[id]<0)||
    input.confirm!=='PREPARE DUPLICATE BACKUP')
  fail('Cần xác nhận bản xem trước và phiên bản hai hồ sơ.',409);
 if(!await monitoringReady(db))fail('Cần khởi tạo An toàn dữ liệu trước khi sao lưu.',503);
 const records=(await db.prepare('SELECT p.id,v.version,(t.person_id IS NOT NULL) archived FROM people p '+
  'LEFT JOIN safety_person_versions v ON v.person_id=p.id LEFT JOIN safety_trash t ON t.person_id=p.id WHERE p.id IN (?,?)').bind(...ids).all()).results;
 if(records.length!==2)fail('Không tìm thấy đủ hai hồ sơ.',404);
 if(records.some(p=>p.archived||p.version!==versions[p.id]))fail('Hồ sơ đã thay đổi; hãy kiểm tra lại.',409);
 const {backup,revision}=await siteSnapshot(db,{origin});
 if(revision!==input.revision)fail('Dữ liệu đã thay đổi sau khi xem trước; hãy kiểm tra lại.',409);
 backup.scope='site-with-accounts';
 // The existing restore validator must accept the same snapshot. This does
 // not guarantee an actual restore, or that the browser will save the file.
 const validation=await validateArchive(backup);
 const proof=crypto.randomUUID();
 backup.mergeProof=proof;
 const proofHash=await sha256(proof);
 const id=crypto.randomUUID(),a=id+'-a',b=id+'-b';
 try{
  await db.batch([
   revisionGuard(db,revision,id),personGuard(db,ids[0],versions[ids[0]],a),
   personGuard(db,ids[1],versions[ids[1]],b),
   audit(db,user,'duplicate-backup-prepared',{id,ids,proofHash,revision,versions:Object.fromEntries(ids.map(x=>[x,versions[x]])),
    sha256:backup.sha256,restorePreviewValidated:true,downloadVerified:false}),
   db.prepare('DELETE FROM safety_guards WHERE id IN (?,?,?)').bind(id,a,b)
  ]);
 }catch{fail('Dữ liệu đã thay đổi hoặc không thể ghi nhật ký; chưa phát hành bản sao.',409);}
 return {backup,receipt:{id,ids,revision,sha256:backup.sha256,warnings:validation.warnings,
  restorePreviewValidated:true,downloadVerified:false,canMerge:false}};
}
