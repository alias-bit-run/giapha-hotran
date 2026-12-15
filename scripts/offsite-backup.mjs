/**
 * Encrypted offsite backup envelope for full Cloudflare D1 SQL exports.
 * No dependencies, no network access. Never print secrets or plaintext SQL.
 */
import {createCipheriv,createDecipheriv,randomBytes,scryptSync,createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';

export const OFFSITE_FORMAT='giapha-offsite-d1-sql-v1';
const KDF=Object.freeze({N:32768,r:8,p:1,dkLen:32});
const MAX_SQL=200*1024*1024;
const asBuffer=value=>Buffer.isBuffer(value)?value:Buffer.from(value);
const digest=value=>createHash('sha256').update(value).digest('hex');
const phrase=value=>{
 if(typeof value!=='string'||value.length<24||Buffer.byteLength(value,'utf8')>1024)
  throw Error('Mật khẩu sao lưu cần dài tối thiểu 24 ký tự và không quá 1024 byte.');
 return value;
};
function checkSql(bytes){
 if(!bytes.length||bytes.length>MAX_SQL)throw Error('SQL backup is empty or exceeds 200 MB.');
 const top=bytes.subarray(0,Math.min(bytes.length,16384)).toString('utf8');
 if(!/CREATE\s+TABLE|INSERT\s+INTO|PRAGMA\s+foreign_keys/i.test(top))
  throw Error('File does not appear to be a D1 SQL export.');
 if(bytes.includes(0))throw Error('SQL export contains NUL bytes.');
}
export function encryptOffsite(sql,passphrase,options={}){
 const original=asBuffer(sql);checkSql(original);
 const salt=randomBytes(16),iv=randomBytes(12),key=scryptSync(phrase(passphrase),salt,KDF.dkLen,{
  N:KDF.N,r:KDF.r,p:KDF.p,maxmem:128*1024*1024});
 const metadata={
  format:OFFSITE_FORMAT,createdAt:options.createdAt||new Date().toISOString(),
  algorithm:'aes-256-gcm',kdf:'scrypt',params:{N:KDF.N,r:KDF.r,p:KDF.p},
  salt:salt.toString('base64'),iv:iv.toString('base64'),
  plaintextBytes:original.length,sha256:digest(original)
 };
 const aad=Buffer.from(JSON.stringify(metadata),'utf8');
 const cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad);
 const encrypted=Buffer.concat([cipher.update(original),cipher.final()]);
 key.fill(0);
 return Buffer.from(JSON.stringify({...metadata,tag:cipher.getAuthTag().toString('base64'),
  ciphertext:encrypted.toString('base64')}),'utf8');
}
export function decryptOffsite(file,passphrase){
 const input=asBuffer(file);
 if(input.length>Math.ceil(MAX_SQL*1.4)+8192)throw Error('Encrypted backup too large.');
 let obj;
 try{obj=JSON.parse(input.toString('utf8'));}catch{throw Error('Backup JSON is invalid.');}
 if(obj?.format!==OFFSITE_FORMAT||obj.algorithm!=='aes-256-gcm'||obj.kdf!=='scrypt'||
  obj.params?.N!==KDF.N||obj.params?.r!==KDF.r||obj.params?.p!==KDF.p||
  !Number.isInteger(obj.plaintextBytes)||obj.plaintextBytes<1||obj.plaintextBytes>MAX_SQL||
  !/^[a-f0-9]{64}$/.test(obj.sha256)||typeof obj.createdAt!=='string')
  throw Error('Unsupported or malformed offsite backup metadata.');
 const decode=(v,n)=>{
  if(typeof v!=='string'||!new RegExp('^[A-Za-z0-9+/]+={0,2}$').test(v))throw Error('Invalid base64 payload.');
  const b=Buffer.from(v,'base64');if(n!==null&&b.length!==n)throw Error('Invalid encrypted field size.');
  return b;
 };
 const salt=decode(obj.salt,16),iv=decode(obj.iv,12),tag=decode(obj.tag,16),ciphertext=decode(obj.ciphertext,null);
 if(ciphertext.length!==obj.plaintextBytes)throw Error('Encrypted content length mismatch.');
 const meta={format:obj.format,createdAt:obj.createdAt,algorithm:obj.algorithm,
  kdf:obj.kdf,params:obj.params,salt:obj.salt,iv:obj.iv,
  plaintextBytes:obj.plaintextBytes,sha256:obj.sha256};
 const key=scryptSync(phrase(passphrase),salt,KDF.dkLen,{N:KDF.N,r:KDF.r,p:KDF.p,
  maxmem:128*1024*1024});
 try{
  const decipher=createDecipheriv('aes-256-gcm',key,iv);
  decipher.setAAD(Buffer.from(JSON.stringify(meta),'utf8'));decipher.setAuthTag(tag);
  const original=Buffer.concat([decipher.update(ciphertext),decipher.final()]);
  if(original.length!==obj.plaintextBytes||digest(original)!==obj.sha256)
   throw Error('Backup integrity validation failed.');
  checkSql(original);
  return {sql:original,createdAt:meta.createdAt,sha256:meta.sha256};
 }finally{key.fill(0);}
}
async function cli(){
 const [action,input,output]=process.argv.slice(2);
 if(!['encrypt','verify','decrypt'].includes(action)||!input||
  ((action==='encrypt'||action==='decrypt')&&!output)){
  throw Error('Usage: node scripts/offsite-backup.mjs encrypt|verify|decrypt <input> [output]');
 }
 const passphrase=process.env.OFFSITE_BACKUP_PASSPHRASE;
 if(!passphrase)throw Error('OFFSITE_BACKUP_PASSPHRASE must be supplied via secret environment variable.');
 if(action==='encrypt'){
  const result=encryptOffsite(readFileSync(input),passphrase);
  mkdirSync(dirname(output),{recursive:true});writeFileSync(output,result,{mode:0o600,flag:'wx'});
  console.log('Encrypted backup generated; bytes='+result.length+' (plaintext not logged).');
 }else{
  const result=decryptOffsite(readFileSync(input),passphrase);
  if(action==='decrypt'){
   mkdirSync(dirname(output),{recursive:true});writeFileSync(output,result.sql,{mode:0o600,flag:'wx'});
   console.log('Verified and decrypted backup written to a restricted file.');
  }else console.log('Offsite encrypted backup integrity verified; sha256='+result.sha256);
 }
}
if(process.argv[1]&&new URL(import.meta.url).pathname===process.argv[1]){
 cli().catch(e=>{console.error('Offsite backup failed:',e.message);process.exitCode=1;});
}
