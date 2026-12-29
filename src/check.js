// 눈에 보이는 결과 검사: 글자가 실제로 차지하는 칸을 재서 잘림·겹침·출처 잘림·글꼴에 없는 글자를 찾는다. 원문 대조(verify)와는 별개다.
import { W, H, T, slotsOf, bleeds } from './template.js';
import * as M from './model.js';
import { lineInk } from './text.js';
import { assets, logoBox, backdrop } from './render.js';
import { hasGlyph } from './coverage.js';

const hits = (a, b, m = 0) => a.x < b.x + b.w - m && b.x < a.x + a.w - m && a.y < b.y + b.h - m && b.y < a.y + a.h - m;
const NAME = { text: '글', title: '제목', sub: '부제', photo: '사진', logo: '로고', credit: '사진 출처' };
export const missingGlyphs = t => [...new Set([...t].filter(c => !/\s/.test(c) && !hasGlyph(c.codePointAt(0))))];
/** 카드에 실제로 그려지는 것들의 사각형 */
export function boxes(st, card) {
  const o = [], hide = card.hide || {}, cover = card.tpl === 'cover', ink = (kind, l, x, size) => { const k = lineInk(l, size); if (k) o.push({ kind, x: x + k.l, y: l.baseline - k.t, w: k.r - k.l, h: k.t + k.b, t: l.glyphs.map(g => g.ch).join('') }); };
  if (!hide.text) { if (cover) { const l = M.coverLines(card); l.sub.forEach(x => ink('sub', x, T.sub.x, T.sub.size)); l.title.forEach(x => ink('title', x, T.title.x, T.title.size)); } else M.cardLines(st, card).forEach(x => ink('text', x, T.text.x, T.text.size)); }
  if (!hide.photo && !bleeds(card.tpl)) slotsOf(card.tpl).forEach(s => o.push({ kind: 'photo', x: s.x, y: s.y, w: s.w, h: s.h }));
  if (!hide.logo) { const b = logoBox(cover); if (b) o.push({ kind: 'logo', ...b }); }
  for (const c of M.creditLines(st, card)) c.lines.forEach(l => ink('credit', l, l.x, c.size));
  return o;
}
const LIN = Array.from({ length: 256 }, (_, v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), lum = (r, g, b) => 0.2126 * LIN[r] + 0.7152 * LIN[g] + 0.0722 * LIN[b], seenC = new Map();
/** 출처 글자마다 바로 뒤 배경과의 대비(WCAG 비율). 지금 크롭·그라데이션·보완이 모두 반영된 그림을 잰다.
 *  글자 칸에서 대비가 낮은 쪽 20% 지점을 쓰므로 작은 반짝임 하나로는 경고하지 않는다 */
export function creditContrast(st, card) {
  if (!M.usedPhotos(card).every(p => assets.images.has(p.pid))) return [];
  const cr = M.creditLines(st, card), key = JSON.stringify([card.tpl, card.photos, card.hide, st.design, cr.map(c => [c.slot, c.text, c.size, c.lines.length])]); if (seenC.has(key)) return seenC.get(key);
  const out = cr.map(c => {
    const v = parseInt(c.color.slice(1), 16), tl = lum(v >> 16, v >> 8 & 255, v & 255); let min = 21, low = 0, total = 0;
    for (const l of c.lines) {
      const b = { x: Math.floor(l.x), y: Math.floor(l.baseline - c.size * 0.8), w: Math.ceil(l.width) + 2, h: Math.ceil(c.size * 0.95) }, px = backdrop(st, card, b);
      l.glyphs.forEach((g, i) => { if (!g.ch.trim()) return; const x0 = Math.round(g.x), x1 = Math.min(b.w, Math.round(l.glyphs[i + 1]?.x ?? l.width) + 1), r = []; for (let y = 0; y < b.h; y += 2) for (let x = x0; x < x1; x++) { const k = (y * b.w + x) * 4, q = lum(px[k], px[k + 1], px[k + 2]); r.push((Math.max(q, tl) + 0.05) / (Math.min(q, tl) + 0.05)); } r.sort((a, z) => a - z); const m = r[Math.floor(r.length * 0.2)] ?? 21; min = Math.min(min, m); total++; if (m < T.credit.minContrast) low++; });
    }
    return { slot: c.slot, text: c.text, min, low, total };
  });
  if (seenC.size > 300) seenC.clear(); seenC.set(key, out); return out;
}
const side = (card, slot) => card.tpl === '2' ? (slot ? '오른쪽 ' : '왼쪽 ') : '';
/** 전면 사진 카드의 흰 로고가 밝은 사진에 묻히는 비율. 원본 로고 색은 바꾸지 않고 알리기만 한다 */
const seenL = new Map();
export function logoLost(st, card) {
  const b = card.tpl === 'full' && !card.hide.logo && !card.hide.photo && assets.images.has(card.photos[0]?.pid) && logoBox(false); if (!b) return 0; const key = JSON.stringify([card.photos[0], card.hide]); if (seenL.has(key)) return seenL.get(key);
  const px = backdrop(st, card, b); let low = 0; for (let i = 0; i < px.length; i += 4) if (1.05 / (lum(px[i], px[i + 1], px[i + 2]) + 0.05) < T.credit.minContrast) low++;
  if (seenL.size > 300) seenL.clear(); const r = low / (px.length / 4); seenL.set(key, r); return r;
}
export const contrastText = c => `글자 ${c.total}자 중 ${c.low}자가 배경에 묻혀 읽기 어렵습니다(최저 대비 ${c.min.toFixed(1)}:1, 기준 ${T.credit.minContrast}:1).`;
export const cutText = c => `“${c.text.slice(c.lines.at(-1).e).trim().slice(0, 16)}…”부터 잘립니다.`;
export function inspect(st, card) {
  const b = boxes(st, card), r = [], seen = new Set(), add = (t, m) => { if (!seen.has(m)) { seen.add(m); r.push({ t, m }); } };
  for (const x of b) if (x.x < 0 || x.y < 0 || x.x + x.w > W || x.y + x.h > H) add('clip', `${NAME[x.kind]}이(가) 카드 밖으로 잘립니다.`);
    else if (['text', 'title', 'sub'].includes(x.kind) && x.x + x.w > T.text.x + T.text.w + 6) add('clip', `${NAME[x.kind]}이(가) 오른쪽 여백을 넘습니다.`);
  for (let i = 0; i < b.length; i++) for (let k = i + 1; k < b.length; k++) { const p = b[i], q = b[k]; if (p.kind === 'photo' && ['photo', 'credit'].includes(q.kind)) continue; /* 사진 출처는 원래 사진 안에 놓인다 */ if (hits(p, q, 0.5)) add('overlap', p.kind === q.kind ? `${NAME[p.kind]} 줄끼리 겹칩니다.` : `${NAME[p.kind]}과(와) ${NAME[q.kind]}이(가) 겹칩니다.`); }
  const ph = b.filter(x => x.kind === 'photo'); if (ph.length) for (const q of b) if (q.kind === 'credit' && !ph.some(p => q.x >= p.x && q.y >= p.y && q.x + q.w <= p.x + p.w && q.y + q.h <= p.y + p.h)) add('clip', '사진 출처가 사진 밖으로 나갑니다.');
  for (const c of M.creditLines(st, card)) if (c.cut) add('creditcut', `${side(card, c.slot)}사진 출처가 길어 ${cutText(c)} 카드의 ‘사진’ 칸에서 ‘잘리지 않게 맞추기’를 쓸 수 있습니다.`);
  for (const c of creditContrast(st, card)) if (c.low) add('contrast', `${side(card, c.slot)}사진 출처의 ${contrastText(c)}`);
  const lost = logoLost(st, card); if (lost > 0.2) add('logo', `흰 로고 자리의 ${Math.round(lost * 100)}%가 밝은 사진에 묻힙니다. 사진의 위치나 크기를 바꿔 보세요.`);
  const txt = b.filter(x => x.t).map(x => x.t).join(''), no = missingGlyphs(txt); if (no.length) add('glyph', `글꼴에 없는 글자: ${no.slice(0, 8).join(' ')} (기기 글꼴로 대신 그려 브라우저마다 다를 수 있습니다)`);
  return r;
}
/** 원문 대조 + 화면 검사 + 고정 자산 검사 */
export function verifyAll(st) {
  const v = M.verify(st);
  st.cards.forEach((c, i) => inspect(st, c).forEach(x => (['glyph', 'contrast', 'logo'].includes(x.t) ? v.warns : v.errors).push({ ...x, card: i, m: `${i + 1}번 카드: ${x.m}` })));
  if (st.cards.some(c => c.tpl === 'cover' && !c.hide.logo) && !(assets.kuCustom || assets.ku)) v.errors.push({ t: 'asset', m: '표지 로고 파일을 불러오지 못해 빠져 있습니다. ‘디자인’에서 파일을 넣어 주세요.' });
  if (st.cards.some(c => c.tpl !== 'cover' && !c.hide.logo) && !(assets.wordCustom || assets.word)) v.errors.push({ t: 'asset', m: '내지 영문 로고 파일을 불러오지 못해 빠져 있습니다. ‘디자인’에서 파일을 넣어 주세요.' });
  return v;
}
