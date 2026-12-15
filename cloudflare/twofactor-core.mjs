/**
 * RFC 6238 TOTP SHA-1, six digits, 30 second windows.
 * AES-256-GCM encrypts TOTP secrets in D1 using MFA_ENCRYPTION_KEY.
 * Cryptographic helpers have no database or network side effects.
 */
const enc=new TextEncoder(),B32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newTotpSecret(){
 const bytes=crypto.getRandomValues(new Uint8Array(20));
 let bits=0,val=0,str='';
 for(const x of bytes){val=(val<<8)|x;bits+=8;while(bits>=5){str+=B32[(val>>>(bits-=5))&31];}}
 if(bits>0)str+=B32[(val<<(5-bits))&31];
 return str;
}
export function decodeBase32(value){
 if(typeof value!=='string'||value.length<16||value.length>128||!/^[A-Z2-7]+$/.test(value))throw Error('Khóa xác thực không hợp lệ.');
 let bits=0,current=0,out=[];
 for(const c of value){current=(current<<5)|B32.indexOf(c);bits+=5;if(bits>=8){out.push((current>>>(bits-=8))&255);}}
 return new Uint8Array(out);
}
export async function totpAt(secret,step){
 const raw=decodeBase32(secret);
 if(!Number.isSafeInteger(step)||step<0)throw Error('Bước xác thực không hợp lệ.');
 const msg=new Uint8Array(8);
 let n=BigInt(step);
 for(let i=7;i>=0;i--){msg[i]=Number(n&255n);n>>=8n;}
 const key=await crypto.subtle.importKey('raw',raw,{name:'HMAC',hash:'SHA-1'},false,['sign']);
 const mac=new Uint8Array(await crypto.subtle.sign('HMAC',key,msg)),offset=mac[mac.length-1]&15;
 const binary=((mac[offset]&127)<<24)|(mac[offset+1]<<16)|(mac[offset+2]<<8)|mac[offset+3];
 return String(binary%1000000).padStart(6,'0');
}
const constantEqual=(a,b)=>{
 if(typeof a!=='string'||typeof b!=='string')return false;
 let diff=a.length^b.length;
 for(let i=0;i<Math.max(a.length,b.length);i++)diff|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);
 return diff===0;
};
export async function verifyTotp(secret,code,now=Date.now(),lastStep=-1){
 if(typeof code!=='string'||!/^\d{6}$/.test(code))return null;
 if(!Number.isFinite(now)||now<0)return null;
 const current=Math.floor(now/30000);
 for(const step of [current,current-1,current+1]){
  if(step<=lastStep||step<0)continue;
  if(constantEqual(await totpAt(secret,step),code))return step;
 }
 return null;
}
export async function digest(value){
 const bytes=await crypto.subtle.digest('SHA-256',enc.encode(String(value)));
 return [...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('');
}
export function checkEncryptionKey(base64){
 if(typeof base64!=='string'||!/^[A-Za-z0-9+/]{43}=$/.test(base64))
  throw Error('Thiếu MFA_ENCRYPTION_KEY 32 byte base64 trên Cloudflare Worker.');
 let raw;
 try{raw=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));}catch{throw Error('Khóa mã hóa 2FA không hợp lệ.');}
 if(raw.length!==32)throw Error('MFA_ENCRYPTION_KEY phải đúng 32 byte.');
 return raw;
}
export async function sealSecret(secret,base64Key){
 const key=await crypto.subtle.importKey('raw',checkEncryptionKey(base64Key),'AES-GCM',false,['encrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(secret));
 return {iv:btoa(String.fromCharCode(...iv)),cipher:btoa(String.fromCharCode(...new Uint8Array(ciphertext)))};
}
export async function openSecret(record,base64Key){
 if(!record||typeof record.secret_iv!=='string'||typeof record.secret_cipher!=='string')
  throw Error('Dữ liệu bí mật xác thực bị thiếu.');
 const key=await crypto.subtle.importKey('raw',checkEncryptionKey(base64Key),'AES-GCM',false,['decrypt']);
 const unbase64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:unbase64(record.secret_iv)},
  key,unbase64(record.secret_cipher));
 const secret=new TextDecoder('utf-8',{fatal:true}).decode(data);
 decodeBase32(secret);return secret;
}
export function recoveryCodes(count=8){
 if(!Number.isInteger(count)||count<1||count>20)throw Error('Số mã khôi phục không hợp lệ.');
 return Array.from({length:count},()=>{
  const bytes=crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map(b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
 });
}
export async function recoveryHash(code,base64Key){
 const normalized=String(code||'').trim().replaceAll('-','').toUpperCase();
 if(!/^[A-F0-9]{24}$/.test(normalized))return null;
 return digest(base64Key+':recovery:'+normalized);
}
export const totpURI=(secret,email)=>{
 const label=encodeURIComponent('Gia phả họ Trần:'+String(email||''));
 const issuer=encodeURIComponent('Gia phả họ Trần');
 return 'otpauth://totp/'+label+'?secret='+secret+'&issuer='+issuer+'&algorithm=SHA1&digits=6&period=30';
};
