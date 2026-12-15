import test from 'node:test';
import assert from 'node:assert/strict';
import {newTotpSecret,totpAt,verifyTotp,sealSecret,openSecret,recoveryCodes,recoveryHash,
 checkEncryptionKey,totpURI} from './twofactor-core.mjs';
const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',key=Buffer.alloc(32,42).toString('base64');
test('RFC 6238 SHA1 sample counters use correct 6-digit suffixes',async()=>{
 for(const [t,suffix] of [[59, '287082'],[1111111109,'081804'],[1111111111,'050471'],
  [1234567890,'005924']])assert.equal(await totpAt(secret,Math.floor(t/30)),suffix);
});
test('accepts one time step on either side, rejects malformed and replayed codes',async()=>{
 const moment=59000,code=await totpAt(secret,1);
 assert.equal(await verifyTotp(secret,code,moment),1);
 assert.equal(await verifyTotp(secret,code,89000),1);
 assert.equal(await verifyTotp(secret,code,moment,1),null);
 assert.equal(await verifyTotp(secret,code,180000),null);
 assert.equal(await verifyTotp(secret,'12345',moment),null);
 assert.equal(await verifyTotp(secret,'1234567',moment),null);
 assert.equal(await verifyTotp(secret,'12345X',moment),null);
});
test('AES-GCM encrypts secret with fresh nonce; tampering or wrong key cannot decrypt',async()=>{
 const seed=newTotpSecret();assert.match(seed,/^[A-Z2-7]{32}$/);
 const one=await sealSecret(seed,key),two=await sealSecret(seed,key);
 assert.notEqual(one.iv,two.iv);
 assert.notEqual(one.cipher,two.cipher);
 assert.equal(await openSecret({secret_iv:one.iv,secret_cipher:one.cipher},key),seed);
 await assert.rejects(openSecret({secret_iv:one.iv,secret_cipher:one.cipher},
  Buffer.alloc(32,12).toString('base64')));
 const raw=Buffer.from(one.cipher,'base64');raw[0]^=1;
 await assert.rejects(openSecret({secret_iv:one.iv,secret_cipher:raw.toString('base64')},key));
});
test('rejects missing, malformed and short encryption keys',()=>{
 for(const value of ['', 'weak',Buffer.alloc(16,1).toString('base64')])
  assert.throws(()=>checkEncryptionKey(value));
 assert.equal(checkEncryptionKey(key).length,32);
});
test('recovery codes have strong randomness and are hashed with a dedicated key',async()=>{
 const codes=recoveryCodes(12);
 assert.equal(new Set(codes).size,12);
 assert.ok(codes.every(c=>/^[A-F0-9]{24}$/.test(c)));
 const hash=await recoveryHash(codes[0],key);
 assert.match(hash,/^[a-f0-9]{64}$/);
 assert.notEqual(hash,codes[0]);
 assert.equal(await recoveryHash(codes[0].toLowerCase(),key),hash);
 assert.equal(await recoveryHash('something',key),null);
});
test('otpauth URI uses standard fields and UTF8-safe account display label',()=>{
 const uri=totpURI(secret,'a@example.org');
 assert.ok(uri.startsWith('otpauth://totp/'));
 assert.ok(uri.includes('secret='+secret));
 assert.ok(uri.includes('algorithm=SHA1&digits=6&period=30'));
 assert.ok(uri.includes('Gia%20ph%E1%BA%A3'));
});
