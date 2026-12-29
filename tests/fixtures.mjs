// 시험용 문서를 코드로 만든다(실제 기사 없음). HWP 5.0은 최소 OLE 구조로 쓴다.
import { deflateRawSync } from 'node:zlib'; import { writeZip } from '../src/zip.js';
const END = 0xFFFFFFFE, FREE = 0xFFFFFFFF;
export function makeHwp(paras, { flags = 1 } = {}) {
  const rec = (tag, level, d) => { const big = d.length >= 0xFFF, h = Buffer.alloc(big ? 8 : 4); h.writeUInt32LE((tag | level << 10 | (big ? 0xFFF : d.length) << 20) >>> 0); if (big) h.writeUInt32LE(d.length, 4); return Buffer.concat([h, d]); };
  let sec = Buffer.concat(paras.flatMap(t => [rec(66, 0, Buffer.alloc(24)), rec(67, 1, Buffer.from(t + '\r', 'utf16le'))])); if (flags & 1) sec = deflateRawSync(sec);
  const pad = b => Buffer.concat([b, Buffer.alloc(Math.max(0, 4096 - b.length))]), fh = Buffer.alloc(256); fh.write('HWP Document File', 'latin1'); fh.writeUInt32LE(0x05010000, 32); fh.writeUInt32LE(flags, 36);
  const streams = [pad(fh), pad(sec)], fat = [0xFFFFFFFD, END], body = [], start = []; let n = 2;
  for (const s of streams) { const k = Math.ceil(s.length / 512); start.push(n); for (let i = 0; i < k; i++) fat.push(i === k - 1 ? END : n + i + 1); n += k; body.push(s, Buffer.alloc(k * 512 - s.length)); } if (n > 128) throw new Error('시험 문서가 너무 큼');
  const ent = (name, type, right, child, st, size) => { const e = Buffer.alloc(128); e.write(name, 'utf16le'); e.writeUInt16LE(name.length * 2 + 2, 64); e[66] = type; e[67] = 1; e.writeUInt32LE(FREE, 68); e.writeUInt32LE(right, 72); e.writeUInt32LE(child, 76); e.writeUInt32LE(st, 116); e.writeUInt32LE(size, 120); return e; };
  const dir = Buffer.concat([ent('Root Entry', 5, FREE, 1, END, 0), ent('FileHeader', 2, 2, FREE, start[0], streams[0].length), ent('BodyText', 1, FREE, 3, 0, 0), ent('Section0', 2, FREE, FREE, start[1], streams[1].length)]), F = Buffer.alloc(512, 0xFF); fat.forEach((v, i) => F.writeUInt32LE(v, i * 4));
  const H = Buffer.alloc(512); Buffer.from('D0CF11E0A1B11AE1', 'hex').copy(H); [[24, 0x3E], [26, 3], [28, 0xFFFE], [30, 9], [32, 6]].forEach(([o, v]) => H.writeUInt16LE(v, o)); H.writeUInt32LE(1, 44); H.writeUInt32LE(1, 48); H.writeUInt32LE(4096, 56); H.writeUInt32LE(END, 60); H.writeUInt32LE(END, 68); H.fill(0xFF, 76); H.writeUInt32LE(0, 76);
  return Buffer.concat([H, F, dir, ...body]);
}
const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export async function makeHwpx(paras, { locked = false } = {}) {
  const ns = 'xmlns:hs="s" xmlns:hp="p" xmlns:hh="h"', e = s => new TextEncoder().encode(s), P = (t, i) => `<hp:p><hp:run charPrIDRef="${i ? 0 : 1}"><hp:t>${esc(t)}</hp:t></hp:run></hp:p>`;
  const z = writeZip([{ name: 'mimetype', data: e('application/hwp+zip') }, ...(locked ? [{ name: 'META-INF/manifest.xml', data: e('<m><file-entry><encryption-data checksum="x"/></file-entry></m>') }] : []), { name: 'Contents/header.xml', data: e(`<hh:head ${ns}><hh:charPr id="0" height="1000"/><hh:charPr id="1" height="2000"><hh:bold/></hh:charPr></hh:head>`) }, { name: 'Contents/section0.xml', data: e(`<hs:sec ${ns}>${paras.map(P).join('')}</hs:sec>`) }]);
  return Buffer.from(await z.arrayBuffer());
}
/** JPEG에 EXIF 회전값을 넣는다 */
export function withOrientation(jpg, o) { const t = Buffer.from('4578696600004D4D002A00000008000101120003000000010000000000000000', 'hex'); t[25] = o; const h = Buffer.alloc(4); h.writeUInt16BE(0xFFE1); h.writeUInt16BE(t.length + 2, 2); return Buffer.concat([jpg.subarray(0, 2), h, t, jpg.subarray(2)]); }
const S = i => `${i + 1}번째 문장은 가상의 도서관 이전 계획과 예산 ${i + 3}억 원의 쓰임을 설명하며 “자리가 줄지 않게 하겠다. 약속한다”는 답을 (괄호까지) 함께 적었다.`;
export const LONG = ['가상대 도서관 새 건물로 이전 … 열람석 두 배', '이전 비용 62억 원', '공사 끝까지 일부 층은 개방', '가상대 도서관이 새 건물로 옮긴다. 열람석은 1200석으로 늘어난다.', '언제 어디로 옮기나', Array.from({ length: 24 }, (_, i) => S(i)).join(' '), '책은 어떻게 옮기나', Array.from({ length: 9 }, (_, i) => S(i + 30)).join(' '), '짧은 문단 하나다.', '또 짧은 문단이다.', '“끝까지 살피겠다”고 했다.', 'Q. ' + Array.from({ length: 11 }, (_, i) => S(i + 50)).join(' ') + ' 어떻게 보나?', '한 번에 답하기 어렵다. ' + Array.from({ length: 8 }, (_, i) => S(i + 70)).join(' '), 'Q. 마지막으로 하고 싶은 말은?', '차례차례 옮기겠다.', '글 | 홍길동 기자 hong@'];
