const imageTypes = new Set(['image/jpeg','image/png','image/webp']);
export function validBase64(value, maxBytes) {
  if (typeof value !== 'string' || !value.length || value.length > Math.ceil(maxBytes / 3) * 4 || value.length % 4 || /[^A-Za-z0-9+/=]/.test(value)) return false;
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  return value.indexOf('=') < 0 || value.indexOf('=') === value.length - padding;
}
export function hasSignature(mime, bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length <= 12) return false;
  if (mime === 'image/png') return [137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value);
  if (mime === 'image/jpeg') return bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
  if (mime === 'image/webp') return String.fromCharCode(...bytes.slice(0,4))==='RIFF' && String.fromCharCode(...bytes.slice(8,12))==='WEBP';
  if (mime === 'application/pdf') return String.fromCharCode(...bytes.slice(0,5))==='%PDF-';
  return false;
}
function validImageURL(value) {
  if (value === '') return true;
  if (typeof value !== 'string' || value.length > 700000) return false;
  const comma=value.indexOf(','),mime=value.slice(5,comma-7),encoded=value.slice(comma+1);
  if (comma < 0 || value.slice(0,5)!=='data:' || !value.slice(0,comma).endsWith(';base64') || !imageTypes.has(mime) || !validBase64(encoded,525000)) return false;
  return hasSignature(mime,Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)));
}
// This is format validation, not antivirus scanning. It prevents restoring
// active document MIME types onto the same-origin private image endpoint.
export function mediaProblem(data) {
  try {
    for (const person of data.people || []) if (!validImageURL(person.photo)) return 'Ảnh hồ sơ trong bản sao không đúng định dạng an toàn.';
    for (const post of data.posts || []) if (!validImageURL(post.cover_image)) return 'Ảnh bìa trong bản sao không đúng định dạng an toàn.';
    const metadata=new Map();
    for (const media of data.album_media || []) {
      if (!imageTypes.has(media.mime) || !Number.isSafeInteger(media.size) || media.size < 13 || media.size > 500000) return 'Loại hoặc kích thước ảnh thư viện không hợp lệ.';
      metadata.set(media.id,media);
    }
    for (const payload of data.media_payload || []) {
      const hex=payload.payload_hex,meta=metadata.get(payload.id);
      if (!meta || typeof hex!=='string' || hex.length > 1000000 || hex.length % 2 || /[^0-9a-fA-F]/.test(hex) || hex.length !== meta.size * 2) return 'Dữ liệu ảnh thư viện không khớp kích thước đã khai báo.';
      const bytes=new Uint8Array(meta.size);for(let i=0;i<bytes.length;i++)bytes[i]=parseInt(hex.slice(i*2,i*2+2),16);
      if (!hasSignature(meta.mime,bytes)) return 'Nội dung ảnh thư viện không khớp loại tệp đã khai báo.';
    }
    for (const file of data.contact_files || []) {
      if (!imageTypes.has(file.mime) && file.mime!=='application/pdf') return 'Loại tệp liên hệ không được hỗ trợ.';
      if (!Number.isSafeInteger(file.size) || file.size<13 || file.size>250000 || !validBase64(file.data,250000)) return 'Kích thước hoặc dữ liệu tệp liên hệ không hợp lệ.';
      const bytes=Uint8Array.from(atob(file.data),c=>c.charCodeAt(0));
      if (bytes.length!==file.size || !hasSignature(file.mime,bytes)) return 'Nội dung tệp liên hệ không khớp định dạng hoặc kích thước.';
    }
    return '';
  } catch { return 'Không đọc được dữ liệu ảnh hoặc tệp đính kèm trong bản sao.'; }
}
