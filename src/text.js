// 조판기: 글자마다 위치를 직접 계산한다. 미리보기와 PNG가 같은 결과를 쓰므로 줄바꿈이 달라질 수 없다.
import { FONTS } from './template.js';
const FAM = `"${FONTS[0].family}"`;
export const fontOf = (weight, size) => `${weight} ${size}px ${FAM}`;
let mctx; const cache = new Map();
const mc = () => mctx || (mctx = document.createElement('canvas').getContext('2d'));
export const clearMetrics = () => { cache.clear(); ink.clear(); };
function width(s, font) { const k = font + '\u0000' + s; let v = cache.get(k); if (v === undefined) { const c = mc(); c.font = font; v = c.measureText(s).width; cache.set(k, v); } return v; }

const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ko', { granularity: 'grapheme' }) : null;
export function graphemes(t) { if (seg) return [...seg.segment(t)].map(s => ({ ch: s.segment, i: s.index })); let i = 0; return Array.from(t, ch => { const r = { ch, i }; i += ch.length; return r; }); }
const CJK = /[\u1100-\u11FF\u2E80-\u9FFF\uA960-\uA97F\uAC00-\uD7FF\uF900-\uFAFF\uFF00-\uFFEF]/, SP = /^[ \t\u3000]$/;
const CLOSE = /^[.,!?:;)\]}”’」』》〉】…‥·%‰℃~"'，．、。？！：；）]/, OPEN = /[(\[{“‘「『《〈【（]$/;
/** a와 b 사이에서 줄을 바꿀 수 있는가. 한글은 글자 단위(시안과 동일), 숫자·로마자는 덩어리 유지, 문장부호는 줄 머리에 두지 않는다. */
function canBreak(a, b, word) {
  if (SP.test(b)) return false;
  if (SP.test(a)) return true;
  if (word || CLOSE.test(b) || OPEN.test(a) || /[”’]$/.test(a)) return false;
  return CJK.test(a) || CJK.test(b);
}
/** 곧은 따옴표(" ' ` ´ ＂ ＇)를 둥근 따옴표로 바꾼다. 글자 수가 같아 카드 범위·강조 위치가 그대로 맞는다. 치수(27")처럼 짝이 없는 것은 둔다 */
const FAKE = /["'`´＂＇]/, DQ = /["＂]/, GAP = /[\s(\[{<「『《〈【“‘\-–—―·…/|,:;]/, smartSeen = new Map();
export function smart(t) {
  if (!t || !FAKE.test(t)) return t || ''; let r = smartSeen.get(t); if (r !== undefined) return r;
  const c = [...t].length === t.length ? t.split('') : Array.from({ length: t.length }, (_, i) => t[i]); let d = false, s = false;
  for (let i = 0; i < c.length; i++) {
    const g = c[i], p = c[i - 1], n = t[i + 1], after = p === undefined || GAP.test(p), before = n === undefined || /[\s)\]}>」』》〉】”’.,!?…:;]/.test(n);
    if (g === '\n') { d = s = false; continue; }
    if (g === '“') d = true; else if (g === '”') d = false; else if (g === '‘') s = true; else if (g === '’') s = false;
    if (!FAKE.test(g)) continue;
    if (DQ.test(g)) { if (!d && /\d/.test(p || '')) continue; d = !(d && !(after && !before)) && !(before && !after); c[i] = d ? '“' : '”'; continue; }
    if (!s && /\d/.test(p || '') && !/[A-Za-z]/.test(n || '')) continue; // 5' 같은 치수
    if (/[A-Za-z\d]/.test(p || '') && /[A-Za-z]/.test(n || '')) { c[i] = '’'; continue; } // don't
    if (after && /^\d\d(?!\d)/.test(t.slice(i + 1)) && !/['’´＇]/.test(t.slice(i + 1).split('\n')[0])) { c[i] = '’'; continue; } // '24년
    s = !(s && !(after && !before)) && !(before && !after); c[i] = s ? '‘' : '’';
  }
  r = c.join(''); if (smartSeen.size > 2000) smartSeen.clear(); smartSeen.set(t, r); return r;
}
export const fakeCount = t => { const r = smart(t); let n = 0; for (let i = 0; i < r.length; i++) if (r[i] !== t[i]) n++; return n; };
/** 줄 첫머리에서 글상자 밖으로 내미는 여는 따옴표(Figma의 ‘매달린 따옴표’와 같은 규칙) */
const HANG = /^[“‘]$/;
// 쉼표·마침표·말줄임표 뒤 공백의 커닝(글꼴 GPOS 값, 2048 기준). Figma와 Safari는 적용하고 Chrome 캔버스는 빼므로 표로 더한다
const TIGHT = /^[,.…․‥]$/, SPACE_KERN = { 400: -3, 600: -45, 700: -65 };
/**
 * @returns [{s,e,glyphs:[{ch,x,weight}],width}]  s,e는 text 기준 원문 위치. 줄들은 [start,end)를 빈틈없이 덮는다.
 */
export function layout(text, start, end, { size, ls = 0, width: maxW, weightAt = () => 400, justify = false, word = false, hang = true }) {
  const gs = graphemes(smart(text).slice(start, end)).map(g => ({ ch: g.ch, i: g.i + start, w: 0, weight: weightAt(g.i + start) }));
  const sp = ls * size, n = gs.length, lines = [];
  for (let k = 0; k < n; k++) { const g = gs[k], f = fontOf(g.weight, size); g.f = f; g.w = g.ch === '\n' ? 0 : width(g.ch === '\t' ? ' ' : g.ch, f); }
  const adv = k => { const g = gs[k], b = gs[k + 1]; return (b && b.weight === g.weight && g.ch !== '\n' && b.ch !== '\n' && !SP.test(g.ch) && !SP.test(b.ch) /* 공백과의 커닝은 Safari만 적용하므로 쓰지 않는다 */ ? width(g.ch + b.ch, g.f) - b.w : g.w + (b && b.ch === ' ' && b.weight === g.weight && TIGHT.test(g.ch) ? SPACE_KERN[g.weight] * size / 2048 : 0)) + sp; };
  let a = 0;
  while (a < n) {
    let out = 0; if (hang) for (let q = a; q < n - 1 && HANG.test(gs[q].ch); q++) out += adv(q);
    let x = -out, k = a, brk = -1, hard = false;
    const lead = lines.length > 0 && !hard;
    for (; k < n; k++) {
      const g = gs[k];
      if (g.ch === '\n') { hard = true; k++; break; }
      if (k > a && canBreak(gs[k - 1].ch, g.ch, word)) brk = k;
      if (!SP.test(g.ch) && x + g.w > maxW + 0.01 && k > a) { k = brk > a ? brk : k; break; }
      x += adv(k);
    }
    let z = k; while (z > a && (SP.test(gs[z - 1].ch) || gs[z - 1].ch === '\n')) z--;
    let y = a; if (lead) while (y < z && SP.test(gs[y].ch)) y++;
    const glyphs = []; let cx = -out;
    for (let q = y; q < z; q++) { glyphs.push({ ch: gs[q].ch, x: cx, weight: gs[q].weight, i: gs[q].i }); cx += q === z - 1 ? gs[q].w : adv(q); }
    if (justify && k < n && !hard) {
      const gaps = glyphs.filter(g => SP.test(g.ch)).length, extra = maxW - cx;
      if (gaps && extra > 0 && extra < maxW * 0.35) { let add = 0; for (const g of glyphs) { g.x += add; if (SP.test(g.ch)) add += extra / gaps; } cx = maxW; }
    }
    lines.push({ s: gs[a].i, e: k < n ? gs[k].i : end, glyphs, width: cx });
    a = k;
  }
  return lines;
}
const ink = new Map();
/** 줄이 실제로 칠하는 범위(기준선 위 t, 아래 b, 왼쪽 l, 오른쪽 r) */
export function lineInk(line, size) {
  let r = null; const c = mc();
  for (const g of line.glyphs) { if (SP.test(g.ch)) continue; const f = fontOf(g.weight, size), k = f + '\u0000' + g.ch; let m = ink.get(k); if (!m) { c.font = f; const q = c.measureText(g.ch); ink.set(k, m = [q.actualBoundingBoxLeft, q.actualBoundingBoxRight, q.actualBoundingBoxAscent, q.actualBoundingBoxDescent]); }
    r ||= { l: 1e9, r: -1e9, t: -1e9, b: -1e9 }; r.l = Math.min(r.l, g.x - m[0]); r.r = Math.max(r.r, g.x + m[1]); r.t = Math.max(r.t, m[2]); r.b = Math.max(r.b, m[3]); }
  return r;
}
export function drawLine(ctx, line, x, baseline, size) {
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  for (const g of line.glyphs) { if (SP.test(g.ch)) continue; const f = fontOf(g.weight, size); if (ctx.__f !== f) { ctx.font = f; ctx.__f = f; } ctx.fillText(g.ch, x + g.x, baseline); }
}
/** 제목: 어절 단위로 최소 줄 수를 구한 뒤 줄 길이가 고르게 되도록 나눈다. ‘…’ 뒤를 우선한다. */
export function balanceTitle(text, opt) {
  const words = text.trim().split(/\s+/); if (words.length < 2) return text.trim();
  const w = s => { const l = layout(s, 0, s.length, { ...opt, width: 1e9 }); return l[0]?.width || 0; };
  const min = layout(text.trim(), 0, text.trim().length, { ...opt, word: true }).length;
  if (min < 2) return text.trim();
  const memo = new Map(), best = (i, n) => {
    const k = i + ',' + n; if (memo.has(k)) return memo.get(k); let r = { c: Infinity };
    if (n === 1) { const s = words.slice(i).join(' '), x = w(s); if (x <= opt.width) r = { c: (opt.width - x) ** 2, s }; }
    else for (let j = i + 1; j <= words.length - n + 1; j++) { const s = words.slice(i, j).join(' '), x = w(s); if (x > opt.width) break; const t = best(j, n - 1), c = (opt.width - x) ** 2 + t.c - (/[…,]$/.test(s) ? 90000 : 0); if (c < r.c) r = { c, s: s + '\n' + t.s }; }
    memo.set(k, r); return r;
  };
  return best(0, min).s || text.trim();
}
