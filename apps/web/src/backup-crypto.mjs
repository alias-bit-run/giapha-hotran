// Bounded linear base64 validation v2
/* The archive password never leaves the browser. Shared with Node WebCrypto tests. */
const encoder = new TextEncoder();
export const MAX_ARCHIVE_BYTES = 8000000;
export const ENCRYPTED_FORMAT = 'giapha-encrypted-v1';
const ITERATIONS = 310000;
const aad = encoder.encode(ENCRYPTED_FORMAT + ':AES-256-GCM:PBKDF2-SHA256');
function bytesToBase64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); }
function fromBase64(s, max) {
  if (typeof s !== 'string' || s.length > max * 4 / 3 + 8 || s.length % 4 || /[^A-Za-z0-9+/=]/.test(s)) throw Error('Tệp mã hóa không hợp lệ.');
  const padding=s.endsWith('==')?2:s.endsWith('=')?1:0, first=s.indexOf('=');
  if(first>=0&&first!==s.length-padding)throw Error('Tệp mã hóa không hợp lệ.');
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}
async function keyFor(password, salt) {
  if (typeof password !== 'string' || password.length < 16 || password.length > 200) throw Error('Mật khẩu bảo vệ bản sao cần từ 16 đến 200 ký tự.');
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function encryptArchive(archive, password) {
  if (!crypto?.subtle) throw Error('Trình duyệt cần HTTPS và hỗ trợ mã hóa để tải bản sao an toàn.');
  if(!archive||typeof archive!=='object'||Array.isArray(archive))throw Error('Thiếu nội dung sao lưu.');
  const raw = encoder.encode(JSON.stringify(archive));
  if (raw.length > MAX_ARCHIVE_BYTES) throw Error('Bản sao vượt 8 MB. Cần dùng bản xuất D1 SQL được bảo vệ riêng.');
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, await keyFor(password, salt), raw);
  return { format: ENCRYPTED_FORMAT, cipher: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iterations: ITERATIONS, salt: bytesToBase64(salt), iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(encrypted)) };
}
export async function decryptArchive(envelope, password) {
  if (envelope?.format !== ENCRYPTED_FORMAT || envelope.cipher !== 'AES-256-GCM' || envelope.kdf !== 'PBKDF2-SHA256' || envelope.iterations !== ITERATIONS) throw Error('Không nhận dạng được định dạng mã hóa.');
  const salt = fromBase64(envelope.salt, 16), iv = fromBase64(envelope.iv, 12), encrypted = fromBase64(envelope.ciphertext, MAX_ARCHIVE_BYTES + 16);
  if (salt.length !== 16 || iv.length !== 12 || encrypted.length < 17 || encrypted.length > MAX_ARCHIVE_BYTES + 16) throw Error('Tệp mã hóa không hợp lệ hoặc quá lớn.');
  try {
    const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, await keyFor(password, salt), encrypted);
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
  } catch { throw Error('Mật khẩu bảo vệ không đúng hoặc tệp đã bị thay đổi.'); }
}
