import test from 'node:test';
import assert from 'node:assert/strict';
import {encryptOffsite,decryptOffsite,OFFSITE_FORMAT} from './offsite-backup.mjs';
const sql=Buffer.from(
  'PRAGMA foreign_keys=OFF;\nBEGIN TRANSACTION;\nCREATE TABLE "people"("id" TEXT,"name" TEXT);\n'+
  'INSERT INTO people VALUES (\'private-id\',\'Nguyễn Thị 🌳\');\nCOMMIT;\n','utf8');
const pass='ci-synthetic-offsite-encryption-passphrase-very-long';
test('encrypted offsite SQL is restorable, authenticated, and keeps private records out of plaintext',()=>{
 const data=encryptOffsite(sql,pass,{createdAt:'2026-12-15T00:00:00Z'});
 const str=data.toString('utf8');
 assert.ok(!str.includes('private-id'));assert.ok(!str.includes('Nguyễn Thị'));
 const obj=JSON.parse(str);assert.equal(obj.format,OFFSITE_FORMAT);
 assert.equal(obj.algorithm,'aes-256-gcm');assert.equal(obj.kdf,'scrypt');
 assert.equal(obj.plaintextBytes,sql.length);
 assert.deepEqual(decryptOffsite(data,pass).sql,sql);
});
test('nonce and salt are unique, ciphertext differs for each run',()=>{
 const a=JSON.parse(encryptOffsite(sql,pass)),b=JSON.parse(encryptOffsite(sql,pass));
 assert.notEqual(a.iv,b.iv);assert.notEqual(a.salt,b.salt);assert.notEqual(a.ciphertext,b.ciphertext);
});
test('wrong password and one-bit ciphertext tampering cannot yield plaintext',()=>{
 const data=encryptOffsite(sql,pass);assert.throws(()=>decryptOffsite(data,'some-other-long-password-12345678'));
 const obj=JSON.parse(data);
 const body=Buffer.from(obj.ciphertext,'base64');body[0]^=1;obj.ciphertext=body.toString('base64');
 assert.throws(()=>decryptOffsite(Buffer.from(JSON.stringify(obj)),pass));
});
test('metadata, salt, tag and KDF tampering are all rejected',()=>{
 const original=JSON.parse(encryptOffsite(sql,pass));
 for(const patch of [
  {sha256:'0'.repeat(64)},{plaintextBytes:1},{createdAt:'2030-01-01T00:00:00Z'},
  {params:{N:1,r:8,p:1}},{salt:'AQ=='},{tag:'AQ=='},
  {format:'other-format'},{kdf:'pbkdf2'}
 ]){
  const attempt=Buffer.from(JSON.stringify({...original,...patch}));
  assert.throws(()=>decryptOffsite(attempt,pass),JSON.stringify(patch));
 }
});
test('refuse weak passwords, binary SQL and missing schema',()=>{
 assert.throws(()=>encryptOffsite(sql,'weak'),/tối thiểu/);
 assert.throws(()=>encryptOffsite(Buffer.from('not a sql dump'),pass),/D1 SQL/);
 assert.throws(()=>encryptOffsite(Buffer.from('CREATE TABLE x(id);\x00'),pass),/NUL/);
 assert.throws(()=>encryptOffsite(Buffer.alloc(0),pass),/empty/);
 assert.throws(()=>decryptOffsite(Buffer.from('{bad'),pass),/JSON/);
});
test('large restoration KDF parameters are never accepted before scrypt',()=>{
 const original=JSON.parse(encryptOffsite(sql,pass));
 original.params.N=4294967295;original.params.p=100000;
 assert.throws(()=>decryptOffsite(Buffer.from(JSON.stringify(original)),pass),/Unsupported/);
});
