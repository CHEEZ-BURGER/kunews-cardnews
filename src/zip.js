// 최소 ZIP 읽기(저장/deflate)와 쓰기(저장, UTF-8 파일명)
import { inflateRaw } from './inflate.js';
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
export const crc32 = u => { let c = ~0; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ c >>> 8; return ~c >>> 0; };

export function readZip(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let e = u8.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('ZIP 목록이 없습니다');
  const map = new Map(); let p = dv.getUint32(e + 16, true);
  for (let i = dv.getUint16(e + 10, true); i--;) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP 목록 손상');
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    map.set(new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl)), () => { const s = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), d = u8.subarray(s, s + size); if (method === 0) return d; if (method === 8) return inflateRaw(d); throw new Error('지원하지 않는 ZIP 압축 방식'); });
    p += 46 + nl + xl + cl;
  }
  return map;
}
export function writeZip(files, date = new Date()) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  const t = date.getHours() << 11 | date.getMinutes() << 5 | date.getSeconds() >> 1, d = date.getFullYear() - 1980 << 9 | date.getMonth() + 1 << 5 | date.getDate();
  for (const { name, data } of files) {
    const n = enc.encode(name), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46)), crc = crc32(data);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(10, t, true); h.setUint16(12, d, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, n.length, true);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(12, t, true); c.setUint16(14, d, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    parts.push(h.buffer, n, data); cen.push(c.buffer, n); off += 30 + n.length + data.length;
  }
  const size = cen.reduce((a, b) => a + b.byteLength, 0), z = new DataView(new ArrayBuffer(22));
  z.setUint32(0, 0x06054b50, true); z.setUint16(8, files.length, true); z.setUint16(10, files.length, true); z.setUint32(12, size, true); z.setUint32(16, off, true);
  return new Blob([...parts, ...cen, z.buffer], { type: 'application/zip' });
}
