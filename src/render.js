// 단 하나의 렌더러. 미리보기·썸네일·PNG가 모두 renderCard()를 쓴다.
import { W, H, T, slotsOf, roundPath, bleeds, logoColor } from './template.js';
import { drawLine } from './text.js';
import { cardLines, coverLines, creditLines } from './model.js';

export const assets = { ku: null, word: null, kuCustom: null, wordCustom: null, images: new Map() }; // images: photoId → ImageBitmap
/** 문서에 붙은 작업용 캔버스. Chrome은 캔버스의 CSS(font-smoothing)로 글자 굵기를 정하므로 모든 캔버스에 같은 값을 준다.
 *  지정하지 않으면 macOS에서 글자가 시안보다 약 16% 두껍게 나온다. */
export function workCanvas() { let host = document.getElementById('render-host'); if (!host) { host = document.createElement('div'); host.id = 'render-host'; host.setAttribute('aria-hidden', 'true'); host.style.cssText = 'position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden'; document.body.append(host); } const c = document.createElement('canvas'); host.append(c); return c; }
const shape = s => { if (s.r) return new Path2D(roundPath(s)); const p = new Path2D(); p.rect(s.x, s.y, s.w, s.h); return p; };
/** 크롭: zoom≥1, cx·cy는 0~1 초점. 원본에서 잘라낼 사각형을 돌려준다 */
export function cropRect(iw, ih, slot, p) {
  const k = Math.max(slot.w / iw, slot.h / ih) * Math.max(1, p.zoom || 1), sw = slot.w / k, sh = slot.h / k;
  return { sx: (iw - sw) * (p.cx ?? 0.5), sy: (ih - sh) * (p.cy ?? 0.5), sw, sh, scale: k };
}
const tint = new Map();
export function tinted(img, color, w, h) {
  const k = `${color}|${w}|${h}`; let m = tint.get(img); if (!m) tint.set(img, m = {}); if (m[k]) return m[k];
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, w, h); return m[k] = c;
}
export const fit = (img, b) => { const k = Math.min(b.w / img.width, b.h / img.height), w = Math.round(img.width * k), h = Math.round(img.height * k); return { x: Math.round(b.x + (b.w - w) / 2), y: Math.round(b.y + (b.h - h) / 2), w, h }; };
export const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
/** 로고가 실제로 놓이는 자리. 파일이 없으면 null */
export const logoBox = cover => { const img = cover ? assets.kuCustom || assets.ku : assets.wordCustom || assets.word; return img ? fit(img, cover ? T.ku : T.word) : null; };

/** 글과 로고 아래에 깔리는 것 전부(배경·사진·그라데이션·출처 보완). 출처 대비 검사도 이 그림을 그대로 잰다 */
function drawBase(c, st, card) {
  const d = st.design, hide = card.hide || {}, cover = card.tpl === 'cover', slots = slotsOf(card.tpl);
  // 1 배경
  c.fillStyle = hide.bg ? '#FFFFFF' : bleeds(card.tpl) ? T.ink : d.bg; c.fillRect(0, 0, W, H);
  // 2 사진
  if (!hide.photo) slots.forEach((s, i) => {
    const p = card.photos[i], img = p && assets.images.get(p.pid);
    if (img) { const r = cropRect(img.width, img.height, s, p); c.save(); c.clip(shape(s)); c.drawImage(img, r.sx, r.sy, r.sw, r.sh, s.x, s.y, s.w, s.h); c.restore(); }
  });
  // 3 그라데이션(표지): 투명한 어두운 자주 → 분홍(PDF 원본의 함수 값)
  if (cover && !hide.gradient) { const g = c.createLinearGradient(0, d.gradY, 0, T.grad.y1), [r, gg, b] = rgb(d.pink); g.addColorStop(0, `rgba(${[r, gg, b].map((v, i) => Math.round(v * T.grad.dark[i])).join()},0)`); g.addColorStop(1, `rgba(${r},${gg},${b},${d.gradAlpha})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  // 사용자가 고른 출처 가독성 보완
  for (const x of creditLines(st, card)) {
    const q = aidShape(x); if (!q) continue;
    if (x.aid === 'shade') { const s = x.area, g = c.createLinearGradient(0, q.y, 0, q.y + q.h); q.stops.forEach(([at, al]) => g.addColorStop(at, shade(al))); c.save(); c.clip(shape(s)); c.fillStyle = g; c.fillRect(q.x, q.y, q.w, q.h); c.restore(); }
    else { c.fillStyle = shade(q.alpha); c.fill(shape(q)); }
  }
}
/** 출처 보완의 모양. PNG와 Figma 내보내기가 같은 값을 쓴다 */
export function aidShape(x) {
  if (x.aid === 'shade') { const s = x.area, hold = x.lines.at(-1).baseline + 14, end = hold + 170; return { x: s.x, y: s.y, w: s.w, h: end - s.y, stops: [[0, 0.68], [(hold - s.y) / (end - s.y), 0.68], [1, 0]] }; }
  if (x.aid === 'box') { const y = x.lines[0].baseline - x.size * 0.86 - 8, w = Math.max(...x.lines.map(l => l.width)); return { x: x.lines[0].x - 12, y, w: w + 24, h: x.lines.at(-1).baseline + x.size * 0.26 + 8 - y, r: 6, alpha: 0.72 }; }
  return null;
}
const shade = a => `rgba(${rgb(T.ink).join()},${a})`;
let bdc;
/** 카드에서 글자를 뺀 바탕의 한 부분을 픽셀로 돌려준다 */
export function backdrop(st, card, b) {
  bdc ||= document.createElement('canvas'); bdc.width = b.w; bdc.height = b.h; const c = bdc.getContext('2d', { willReadFrequently: true }); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.setTransform(1, 0, 0, 1, -b.x, -b.y); drawBase(c, st, card); return c.getImageData(0, 0, b.w, b.h).data;
}

export function renderCard(st, card, canvas, { guides = false } = {}) {
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  canvas.style.webkitFontSmoothing = 'antialiased'; canvas.style.textRendering = 'geometricPrecision';
  const c = canvas.getContext('2d', { willReadFrequently: true }); c.__f = null; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.clearRect(0, 0, W, H); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  const d = st.design, hide = card.hide || {}, cover = card.tpl === 'cover';
  drawBase(c, st, card);
  // 4 로고
  if (!hide.logo) { const custom = cover ? assets.kuCustom : assets.wordCustom, img = custom || (cover ? assets.ku : assets.word); if (img) { const b = fit(img, cover ? T.ku : T.word); c.drawImage(tinted(img, logoColor(card.tpl, d), b.w, b.h), b.x, b.y); } }
  // 5 글
  let over = 0;
  if (cover) { const l = coverLines(card); over = l.overflow ? 1 : 0; if (!hide.text) { c.fillStyle = '#FFFFFF'; l.sub.forEach(x => drawLine(c, x, T.sub.x, x.baseline, T.sub.size)); l.title.forEach(x => drawLine(c, x, T.title.x, x.baseline, T.title.size)); } }
  else { const l = cardLines(st, card); over = l.filter(x => x.baseline > T.maxBaseline).length; if (!hide.text) { c.fillStyle = d.ink; l.forEach(x => drawLine(c, x, T.text.x, x.baseline, T.text.size)); } }
  // 6 사진 출처
  for (const x of creditLines(st, card)) { c.fillStyle = x.color; x.lines.forEach(l => drawLine(c, l, l.x, l.baseline, x.size)); }
  // 편집 안내(미리보기에서만, PNG에는 쓰지 않음)
  if (guides && over && !cover) { c.fillStyle = 'rgba(200,30,30,.10)'; c.fillRect(0, T.maxBaseline + 16, W, H); c.fillStyle = '#C81E1E'; c.fillRect(0, T.maxBaseline + 14, W, 3); }
  return { over };
}
/** 메모리가 모자라면 Safari가 풀어 둔 그림을 버려, 그려도 아무것도 나오지 않는다. 사진이 빠진 PNG를 조용히 저장하지 않도록 확인한다 */
export function assertDrawable(...imgs) {
  for (const img of imgs) { if (!img) continue; const k = document.createElement('canvas'); k.width = k.height = 16; const x = k.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 16, 16); if (!x.getImageData(0, 0, 16, 16).data.some((v, i) => i % 4 === 3 && v)) throw new Error('브라우저 메모리가 부족해 사진이나 로고를 그리지 못했습니다. ‘저장’으로 작업을 보관하고 페이지를 새로 고친 뒤 다시 해 주세요.'); }
}
function usedImages(st, card) {
  const hide = card.hide || {}, cover = card.tpl === 'cover', logo = cover ? assets.kuCustom || assets.ku : assets.wordCustom || assets.word, b = !hide.logo && logoBox(cover);
  return [...(hide.photo ? [] : slotsOf(card.tpl).map((s, i) => assets.images.get(card.photos[i]?.pid))), b && tinted(logo, logoColor(card.tpl, st.design), b.w, b.h)];
}
export async function toPng(st, card) {
  const c = workCanvas(); try { return await encode(st, card, c); } finally { c.remove(); }
}
async function encode(st, card, c) {
  renderCard(st, card, c); assertDrawable(...usedImages(st, card));
  const blob = await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('PNG를 만들지 못했습니다')), 'image/png'));
  // 저장될 PNG를 다시 풀어 화면 렌더링과 픽셀 단위로 비교
  const bm = await createImageBitmap(blob, { colorSpaceConversion: 'none' }), k = document.createElement('canvas'); k.width = bm.width; k.height = bm.height; const x = k.getContext('2d', { willReadFrequently: true }); x.drawImage(bm, 0, 0);
  const a = c.getContext('2d').getImageData(0, 0, W, H).data, b = x.getImageData(0, 0, W, H).data; let bad = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) bad++;
  return { blob, width: bm.width, height: bm.height, diff: bad };
}
