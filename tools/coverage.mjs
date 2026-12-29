// 글꼴(woff2)의 cmap을 읽어 고신고딕에 실제로 들어 있는 글자 범위를 src/coverage.js로 만든다. 글꼴 파일을 바꾸면 다시 실행한다.
import { readFileSync, writeFileSync } from 'node:fs'; import { brotliDecompressSync } from 'node:zlib';
const KNOWN = 'cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'.match(/.{4}(?: |$)/g).map(s => s.slice(0, 4));
function chars(file) {
  const b = readFileSync(file); if (b.toString('latin1', 0, 4) !== 'wOF2') throw new Error('woff2가 아님'); const n = b.readUInt16BE(12), size = b.readUInt32BE(20); let p = 48, off = 0, at = null;
  const u128 = () => { let v = 0; for (;;) { const x = b[p++]; v = v * 128 + (x & 127); if (!(x & 128)) return v; } };
  for (let i = 0; i < n; i++) { const f = b[p++], k = f & 63; let tag = KNOWN[k]; if (k === 63) { tag = b.toString('latin1', p, p + 4); p += 4; } let len = u128(); const v = f >> 6, tr = tag === 'glyf' || tag === 'loca' ? v !== 3 : v !== 0; if (tr) len = u128(); if (tag === 'cmap') at = off; off += len; }
  const d = brotliDecompressSync(b.subarray(p, p + size)).subarray(at), set = new Set(), m = d.readUInt16BE(2);
  for (let i = 0; i < m; i++) { const o = d.readUInt32BE(8 + i * 8), fmt = d.readUInt16BE(o);
    if (fmt === 12) { const g = d.readUInt32BE(o + 12); for (let k = 0; k < g; k++) { const a = d.readUInt32BE(o + 16 + k * 12), z = d.readUInt32BE(o + 20 + k * 12); for (let c = a; c <= z; c++) set.add(c); } }
    else if (fmt === 4) { const s = d.readUInt16BE(o + 6) / 2, E = o + 14, S = E + s * 2 + 2, D = S + s * 2, R = D + s * 2; for (let k = 0; k < s; k++) { const e = d.readUInt16BE(E + k * 2), a = d.readUInt16BE(S + k * 2), dl = d.readUInt16BE(D + k * 2), r = d.readUInt16BE(R + k * 2); for (let c = a; c <= e && c < 65535; c++) { let g = r ? d.readUInt16BE(R + k * 2 + r + (c - a) * 2) : c; if (!r || g) g = (g + dl) & 65535; if (g) set.add(c); } } } }
  return set;
}
const dir = new URL('../assets/fonts/', import.meta.url), sets = ['Regular', 'SemiBold', 'Bold'].map(w => chars(new URL(`GoshinGothic-${w}.woff2`, dir))), all = [...sets[0]].filter(c => sets.every(s => s.has(c))).sort((a, b) => a - b), r = [];
for (const c of all) r.length && r.at(-1)[1] === c - 1 ? r.at(-1)[1] = c : r.push([c, c]);
writeFileSync(new URL('../src/coverage.js', import.meta.url), `// tools/coverage.mjs가 만든 파일: 고신고딕 세 굵기에 모두 들어 있는 글자 범위(${all.length}자)\nexport const RANGES = '${r.map(([a, z]) => a === z ? a.toString(36) : a.toString(36) + '-' + z.toString(36)).join(' ')}'.split(' ').map(x => { const [a, z] = x.split('-').map(v => parseInt(v, 36)); return [a, z ?? a]; });\nexport const hasGlyph = c => { let lo = 0, hi = RANGES.length - 1; while (lo <= hi) { const m = lo + hi >> 1, [a, z] = RANGES[m]; if (c < a) hi = m - 1; else if (c > z) lo = m + 1; else return true; } return false; };\n`);
console.log(sets.map(s => s.size), all.length, r.length);
