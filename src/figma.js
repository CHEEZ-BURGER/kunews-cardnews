// Figma 편집용 내보내기. 카드를 그림이 아니라 요소 목록(scene)으로 풀어 플러그인용 데이터와 SVG로 만든다. 밖으로 보내지 않고 파일로만 저장한다.
import { W, H, T, capOf, roundPath, SMOOTH, FONTS, TPL_NAME, slotsOf, bleeds, logoColor } from './template.js';
import { smart } from './text.js';
import * as M from './model.js';
import { assets, cropRect, fit, tinted, rgb, aidShape, assertDrawable } from './render.js';
import { LOGO_PATH } from './logo-paths.js';
import { writeZip } from './zip.js';

export const FAMILY = 'GoshinGothic', LS = '\u2028'; // LS: 한 문단 안의 줄바꿈
const STYLE = { 400: 'Regular', 600: 'SemiBold', 700: 'Bold' };
const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();

/** 줄을 고정해야 하는 글(제목·부제·출처): 자동으로 넘어간 자리에 줄바꿈 문자를 넣는다 */
function fixedText(src, lines) {
  let t = ''; lines.forEach((l, i) => { const raw = src.slice(l.s, l.e), hard = raw.endsWith('\n'); t += i === lines.length - 1 ? raw.trimEnd() : raw.replace(/\s+$/, '') + (hard ? '\n' : LS); }); return t;
}
const runsOf = (n, weightAt) => { const r = []; for (let i = 0; i < n; i++) { const w = weightAt(i), z = r.at(-1); if (z && z.weight === w) z.e = i + 1; else r.push({ s: i, e: i + 1, weight: w }); } return r; };
/** y는 첫 줄 대문자 윗선. Figma의 ‘Cap height to baseline’ 트림과 같은 기준이다 */
const textLayer = (name, role, text, lines, o) => ({ kind: 'text', name, role, text, x: o.x, y: lines[0].baseline - capOf(o.size), w: o.w, size: o.size, lh: o.lh, ls: o.ls, align: o.align || 'LEFT', color: o.color, runs: o.runs || [{ s: 0, e: text.length, weight: o.weight }], breaks: o.breaks, hang: role !== 'credit' && lines.some(l => l.glyphs[0]?.x < 0), lines: lines.map(l => ({ baseline: l.baseline, width: l.width, glyphs: l.glyphs })) });

/** 카드 한 장의 요소 목록(아래에서 위 순서). 꺼 둔 레이어와 빈 사진 칸은 PNG와 같이 넣지 않는다 */
export function scene(st, card, i) {
  const d = st.design, hide = card.hide || {}, cover = card.tpl === 'cover', L = [];
  const name = `${String(i + 1).padStart(2, '0')}_${TPL_NAME[card.tpl]}`, bg = hide.bg ? '#FFFFFF' : bleeds(card.tpl) ? T.ink : d.bg;
  if (!hide.photo) slotsOf(card.tpl).forEach((s, k) => {
    const p = card.photos[k], img = p && assets.images.get(p.pid); if (!img) return; const r = cropRect(img.width, img.height, s, p);
    L.push({ kind: 'image', name: bleeds(card.tpl) ? '배경 사진' : card.tpl === '2' ? (k ? '오른쪽 사진' : '왼쪽 사진') : '사진', x: s.x, y: s.y, w: s.w, h: s.h, r: s.r, image: p.pid, crop: { x: r.sx / img.width, y: r.sy / img.height, w: r.sw / img.width, h: r.sh / img.height } });
  });
  if (cover && !hide.gradient) { const c = rgb(d.pink); L.push({ kind: 'gradient', name: '그라데이션', x: 0, y: d.gradY, w: W, h: H - d.gradY, r: 0, stops: [{ at: 0, color: hex(...c.map((v, k) => v * T.grad.dark[k])), alpha: 0 }, { at: 1, color: d.pink, alpha: d.gradAlpha }] }); }
  const credits = M.creditLines(st, card);
  for (const x of credits) { const q = aidShape(x), n = side(card, x.slot); if (!q) continue; if (x.aid === 'shade') L.push({ kind: 'gradient', name: `${n}출처 보완(위쪽 어둡게)`, x: q.x, y: q.y, w: q.w, h: q.h, r: x.area.r || 0, topOnly: true, stops: q.stops.map(([at, alpha]) => ({ at, color: T.ink, alpha })) }); else L.push({ kind: 'rect', name: `${n}출처 보완(바탕)`, x: q.x, y: q.y, w: q.w, h: q.h, r: q.r, color: T.ink, alpha: q.alpha }); }
  if (!hide.logo) {
    const key = cover ? 'ku' : 'word', own = assets[key + 'Custom'], color = logoColor(card.tpl, d), nm = cover ? 'KU 로고' : '한 줄 로고';
    if (own) L.push({ kind: 'image', name: nm, ...fit(own, cover ? T.ku : T.word), r: 0, image: `logo-${key}-${color}`, crop: { x: 0, y: 0, w: 1, h: 1 } }); else if (assets[key]) { const q = LOGO_PATH[key]; L.push({ kind: 'vector', name: nm, x: q.x, y: q.y, w: q.w, h: q.h, d: q.d, color }); }
  }
  if (!hide.text) {
    if (cover) {
      const c = M.coverLines(card), one = (nm, role, src, lines, o, lh) => lines.length && L.push(textLayer(nm, role, fixedText(smart(src), lines), lines, { ...o, w: T.title.w, lh, color: '#FFFFFF' }));
      one('부제', 'sub', card.sub || '', c.sub, T.sub, 74); one('제목', 'title', card.title || '', c.title, T.title, T.title.lh);
    } else {
      const all = M.cardLines(st, card);
      card.segs.forEach((sg, k) => {
        const b = M.block(st, sg.b), lines = all.filter(l => l.seg === k); if (!b || !lines.length) return;
        const from = lines[0].glyphs[0]?.i ?? sg.s, text = smart(b.text).slice(from, sg.e).trimEnd(), wt = M.weightFn(st, b), head = b.type === 'heading' || b.type === 'question';
        L.push(textLayer(M.TYPES[b.type], 'text', text, lines, { ...T.text, align: head ? 'LEFT' : 'JUSTIFIED', color: d.ink, runs: runsOf(text.length, q => wt(from + q)), breaks: lines.slice(1).map(l => l.glyphs[0].i - from) }));
      });
    }
  }
  for (const x of credits) L.push(textLayer(`${side(card, x.slot)}사진 출처`, 'credit', fixedText(smart(x.text), x.lines), x.lines, { x: x.lines[0].x, w: bleeds(card.tpl) ? T.credit.coverW : x.area.w - T.credit.inX * 2, size: x.size, lh: T.credit.lh * x.size / T.credit.size, ls: T.credit.ls, weight: T.credit.weight, color: x.color }));
  for (const l of L) if (l.r) l.smooth = SMOOTH;
  return { name, tpl: card.tpl, w: W, h: H, bg, layers: L };
}
const side = (card, slot) => card.tpl === '2' ? (slot ? '오른쪽 ' : '왼쪽 ') : '';

/** 자르지 않은 사진 전체를 넣어 Figma에서도 자르기를 바꿀 수 있게 한다. Figma 한도(긴 변 4096px)를 넘으면 줄인다 */
async function encodeImage(src) {
  assertDrawable(src);
  const k = Math.min(1, 4096 / Math.max(src.width, src.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k));
  const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data; let alpha = false; for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { alpha = true; break; }
  const type = alpha ? 'image/png' : 'image/jpeg', b = await new Promise((ok, no) => c.toBlob(v => v ? ok(v) : no(new Error('사진을 변환하지 못했습니다')), type, 0.95));
  const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(b); });
  return { type, w: c.width, h: c.height, data };
}
export async function figmaData(st, onStep) {
  const cards = [], images = {};
  for (const [i, c] of st.cards.entries()) {
    onStep?.(i); const s = scene(st, c, i); cards.push(s);
    for (const l of s.layers) if (l.kind === 'image' && !images[l.image]) { const m = /^logo-(ku|word)-(#.*)$/.exec(l.image); images[l.image] = await encodeImage(m ? tinted(assets[m[1] + 'Custom'], m[2], l.w * 4, l.h * 4) : assets.images.get(l.image)); }
    await new Promise(r => setTimeout(r));
  }
  return { format: 'kunews-cardnews-figma', version: 1, name: st.name || '카드뉴스', family: FAMILY, styles: STYLE, cards, images };
}

/* ───── SVG(플러그인을 쓸 수 없을 때의 예비) ───── */
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), n = v => +v.toFixed(3);
export function toSvg(card, images) {
  const defs = [], body = [`<rect id="배경" width="${W}" height="${H}" fill="${card.bg}"/>`];
  card.layers.forEach((l, i) => {
    const id = `id="${esc(l.name)}"`, box = l.kind === 'text' ? '' : `x="${n(l.x)}" y="${n(l.y)}" width="${n(l.w)}" height="${n(l.h)}"`;
    const paint = fill => body.push(l.r ? `<path ${id} d="${roundPath(l, l.topOnly)}" ${fill}/>` : `<rect ${id} ${box} ${fill}/>`);
    if (l.kind === 'image') { const m = images[l.image], c = l.crop; defs.push(`<pattern id="p${i}" patternContentUnits="objectBoundingBox" width="1" height="1"><use xlink:href="#i${i}" transform="matrix(${1 / (c.w * m.w)} 0 0 ${1 / (c.h * m.h)} ${-c.x / c.w} ${-c.y / c.h})"/></pattern><image id="i${i}" width="${m.w}" height="${m.h}" preserveAspectRatio="none" xlink:href="data:${m.type};base64,${m.data}"/>`); paint(`fill="url(#p${i})"`); }
    if (l.kind === 'gradient') { defs.push(`<linearGradient id="g${i}" gradientUnits="userSpaceOnUse" x1="0" y1="${n(l.y)}" x2="0" y2="${n(l.y + l.h)}">${l.stops.map(s => `<stop offset="${n(s.at)}" stop-color="${s.color}" stop-opacity="${s.alpha}"/>`).join('')}</linearGradient>`); paint(`fill="url(#g${i})"`); }
    if (l.kind === 'rect') paint(`fill="${l.color}" fill-opacity="${l.alpha}"`);
    if (l.kind === 'vector') body.push(`<path ${id} transform="translate(${l.x} ${l.y})" d="${l.d}" fill="${l.color}"/>`);
    if (l.kind === 'text') body.push(`<text ${id} fill="${l.color}" xml:space="preserve" style="white-space:pre" font-family="${FAMILY}" font-size="${l.size}" letter-spacing="${l.ls}em">${l.lines.map(q => {
      const run = []; for (const g of q.glyphs) { const z = run.at(-1); if (z && z.w === g.weight) z.t += g.ch; else run.push({ w: g.weight, t: g.ch, x: g.x }); }
      return run.map((r, k) => `<tspan x="${n(l.x + r.x)}" y="${n(q.baseline)}" font-weight="${r.w}"${gap(q, l) ? ` word-spacing="${gap(q, l)}"` : ''}>${esc(r.t)}</tspan>`).join('');
    }).join('')}</text>`);
  });
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">\n${body.join('\n')}\n<defs>${defs.join('\n')}</defs>\n</svg>\n`;
}
/** 양쪽 맞춤으로 늘어난 공백 폭. 줄에서 공백의 실제 폭과 본래 폭의 차이 */
function gap(line, l) { if (l.align !== 'JUSTIFIED' || line.width < l.w - 0.01) return 0; const g = line.glyphs, k = g.findIndex((q, i) => q.ch === ' ' && g[i + 1]); return k < 0 ? 0 : n(g[k + 1].x - g[k].x - spaceOf(g[k].weight, l.size) - l.ls * l.size); }
let sx; const spaceOf = (w, size) => { sx ||= document.createElement('canvas').getContext('2d'); sx.font = `${w} ${size}px "${FONTS[0].family}"`; return sx.measureText(' ').width; };

export const GUIDE = `고대신문 카드뉴스를 Figma에서 고치기
=====================================

이 묶음은 그림이 아니라 글, 사진, 출처, 로고가 따로 들어 있는 편집용 자료입니다.
기사와 사진이 들어 있으니 넘겨줄 사람을 확인하고 보내세요.

준비물
- Figma 데스크톱 앱(로컬 플러그인은 웹 브라우저판에서 쓸 수 없습니다)
- 고신고딕(GoshinGothic) Regular, SemiBold, Bold 글꼴

방법 1. 플러그인으로 가져오기 (권장)
 1) 이 ZIP의 압축을 풉니다. ‘플러그인’ 폴더는 지우지 말고 한곳에 두세요.
 2) Figma 앱에서 카드뉴스 템플릿 파일을 복제한 사본을 엽니다(파일 메뉴의 복제). 원본에서는 하지 마세요.
    사본에서 하면 그 파일이 쓰던 텍스트 스타일과 색(예: mono-B, mono-W)이 연결됩니다. 새 파일에서도 할 수 있습니다.
 3) 메뉴에서 플러그인(Plugins) > 개발(Development) > 매니페스트에서 플러그인 가져오기
    (Import plugin from manifest…)를 누르고 ‘플러그인/manifest.json’을 고릅니다. 처음 한 번만 하면 됩니다.
 4) 플러그인 > 개발 > ‘고대신문 카드뉴스 가져오기’를 실행합니다.
 5) ‘카드뉴스_Figma.json’을 고르고 ‘가져오기’를 누릅니다.
    ‘이 파일에서 쓰던 텍스트 스타일·색 연결하기’는 켜 둡니다. 맞는 스타일이 없을 때 새로 만들려면 그 아래 항목도 켭니다.
 6) 끝나면 줄바꿈이나 글자가 원래와 다른 카드가 있는지 창에 나옵니다. 그 카드는 PNG와 나란히 놓고 확인하세요.

방법 2. SVG로 가져오기 (플러그인을 쓸 수 없을 때)
 ‘SVG’ 폴더의 파일을 Figma 캔버스로 끌어다 놓습니다. 글이 줄마다 나뉠 수 있고 양쪽 맞춤이 풀릴 수 있어
 문장을 고칠 일이 많으면 방법 1이 낫습니다.
 Figma가 SVG의 자간을 0%로 바꿔 줄이 길어지고 긴 출처의 끝이 잘릴 수 있습니다. 가져온 뒤 글을 선택해
 자간을 본문 -2%, 표지 제목·부제와 출처 -3%로 지정하세요.

그대로 옮겨지는 것 (방법 1)
- 카드 크기 1500×2000, 각 요소의 위치와 크기, 배경색
- 문단별 글상자, 글자 크기·굵기·자간·줄 간격·양쪽 맞춤·색, 부분 강조
- 사진 전체와 자른 위치(이미지 자르기에서 다시 조정 가능), 모서리 둥글기(반지름 15, 다듬기 60%)
- 출처와 출처 보완, 표지 그라데이션, 벡터 로고
- 텍스트 스타일과 색: 글꼴·크기·줄 간격·자간·색이 같은 것만 연결합니다. 다르면 모양을 지키려고 값으로 넣고 창에 알립니다.

옮겨지지 않거나 달라질 수 있는 것
- 본문 줄바꿈은 Figma가 다시 계산하므로 한두 글자 차이로 달라질 수 있습니다.
  플러그인이 줄이 바뀌는 자리를 편집기와 대조해 달라진 카드를 알려 줍니다. 필요하면 그 자리에 직접 줄바꿈을 넣으세요.
- 편집기의 추천, 원문 대조, 실행 취소 기록은 옮겨지지 않습니다.
- Figma에서 고친 내용은 편집기로 되돌아오지 않습니다. 편집기에서 다시 고칠 수 있게 ‘작업 저장’ 파일도 보관하세요.
- 사진은 긴 변 4096px 이하로 다시 저장됩니다.
- 직접 바꿔 넣은 로고는 벡터가 아니라 이미지로 들어갑니다.
- 편집기에서 꺼 둔 레이어와 비어 있는 사진 칸은 넣지 않습니다.
- 두 사진에 한 번만 표시한 출처는 하나의 글로 들어갑니다.
`;
export const BATCH_GUIDE = `카드뉴스 여러 건을 Figma로 한꺼번에 가져오기
=====================================

기사와 사진이 들어 있으니 넘겨줄 사람을 확인하고 보내세요.
Figma 데스크톱 앱과 고신고딕(GoshinGothic) Regular, SemiBold, Bold 글꼴이 필요합니다.

 1) 이 ZIP의 압축을 풉니다.
 2) Figma 앱에서 카드뉴스 템플릿 파일을 복제한 사본을 엽니다. 원본에서는 하지 마세요.
 3) 메뉴에서 플러그인(Plugins) > 개발(Development) > 매니페스트에서 플러그인 가져오기를 누르고
    이 ZIP의 ‘플러그인/manifest.json’을 고릅니다. 예전 플러그인은 여러 파일을 받지 못합니다.
 4) 플러그인 > 개발 > ‘고대신문 카드뉴스 가져오기’를 실행합니다.
 5) ‘가져올 파일’ 폴더에서 파일을 모두 고르고(⌘A) ‘가져오기’를 누릅니다.

카드뉴스마다 새 줄에 들어가고, 카드 이름 앞에 ‘폴더/카드뉴스 이름/’이 붙습니다.
글자나 줄바꿈이 달라진 카드가 있으면 창에 나옵니다.
Figma에서 고친 내용은 편집기로 돌아오지 않습니다.
`;
const slimOf = data => ({ ...data, cards: data.cards.map(c => ({ ...c, layers: c.layers.map(l => l.kind === 'text' ? { ...l, lines: l.lines.length } : l) })) });
export async function pluginFiles() {
  const get = async f => { const r = await fetch(new URL(`./figma-plugin/${f}`, import.meta.url)); if (!r.ok) throw new Error(`플러그인 파일을 읽지 못했습니다(${f})`); return new Uint8Array(await r.arrayBuffer()); };
  return Promise.all(['manifest.json', 'code.js', 'ui.html'].map(async f => ({ name: `플러그인/${f}`, data: await get(f) })));
}
/** 여러 건을 묶을 때 쓰는 한 건 분량의 데이터. label은 Figma에서 카드 이름 앞에 붙는 ‘폴더/카드뉴스 이름’ */
export async function figmaFile(st, { name, label }, onStep) { const data = await figmaData(st, onStep); return { data: new TextEncoder().encode(JSON.stringify({ ...slimOf(data), name, label })), cards: data.cards.length }; }
/** 플러그인·데이터·SVG·안내문을 한 ZIP으로 */
export async function figmaZip(st, onStep) {
  const enc = new TextEncoder(), data = await figmaData(st, onStep), slim = slimOf(data);
  const files = [{ name: '먼저 읽어 주세요.txt', data: enc.encode('\uFEFF' + GUIDE) }, { name: '카드뉴스_Figma.json', data: enc.encode(JSON.stringify(slim)) }];
  files.push(...await pluginFiles());
  for (const c of data.cards) files.push({ name: `SVG/${c.name}.svg`, data: enc.encode(toSvg(c, data.images)) });
  return { blob: writeZip(files), cards: data.cards.length, layers: data.cards.reduce((a, c) => a + c.layers.length, 0) };
}
