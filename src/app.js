import { FONTS, T, W, H, TPL_NAME, AID, slotsOf, photoOnly } from './template.js';
import { balanceTitle, clearMetrics, fontOf } from './text.js';
import * as M from './model.js';
import * as A from './analyze.js';
import * as AI from './ai.js';
import { assets, renderCard, toPng, cropRect, workCanvas } from './render.js';
import { parseDocument } from './hwp.js';
import { writeZip } from './zip.js';
import * as S from './store.js';
import { createLibrary } from './library.js';
import { figmaZip, figmaData, scene, toSvg } from './figma.js';
import { verifyAll, inspect, boxes, creditContrast, contrastText, cutText } from './check.js';

const $ = s => document.querySelector(s);
const h = (tag, at = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(at || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k in e && !['list', 'type', 'for'].includes(k)) e[k] = v; else e.setAttribute(k, v === true ? '' : v); } e.append(...kids.flat(9).filter(x => x != null && x !== false)); return e; };
let st = M.newState(), view = 'source', cur = 0, sel = null, slot = 0, tab = 'text', fontsOk = false; const blobs = new Map();
let undo = [], redo = [], lastKey = '', lastAt = 0, dirty = false, link = { id: null, kept: false }; // link: 지금 작업이 보관함의 어느 것인지, 그 뒤로 고친 것이 없는지

/* ───── 상태 변경 ───── */
function change(fn, { key = '', render = true } = {}) {
  const now = Date.now(); if (!key || key !== lastKey || now - lastAt > 1500) { undo.push(JSON.stringify(st)); if (undo.length > 80) undo.shift(); } redo = []; lastKey = key; lastAt = now;
  const r = fn(); cur = Math.max(0, Math.min(cur, st.cards.length - 1)); touched(); render ? draw() : paint(); return r;
}
function step(from, to) { if (!from.length) return; to.push(JSON.stringify(st)); st = JSON.parse(from.pop()); lastKey = ''; cur = Math.max(0, Math.min(cur, st.cards.length - 1)); touched(); draw(); }
let saveT; const saved = m => { const e = $('#saved'); if (e) e.textContent = m; };
function touched() { dirty = true; link.kept = false; saved('저장 중…'); $('#undo').disabled = !undo.length; $('#redo').disabled = !redo.length; clearTimeout(saveT); saveT = setTimeout(saveNow, 700); }
const snapshot = () => ({ state: JSON.parse(JSON.stringify(st)), blobs: [...blobs].filter(([k]) => st.photos.some(p => p.id === k) || k.startsWith('logo-')) });
async function saveNow() { try { await S.autosave({ ...snapshot(), link }); dirty = false; saved('자동 저장됨'); } catch (e) { saved('저장 안 됨'); banner('자동 저장에 실패했습니다. ‘작업 저장’으로 파일을 내려받아 두세요. (' + (e?.message || e) + ')'); } }
let toastT; function toast(m, act) { const t = $('#toast'); t.replaceChildren(h('span', {}, m), act ? h('button', { onclick: () => { t.classList.remove('on'); act[1](); } }, act[0]) : ''); t.classList.toggle('act', !!act); t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), act ? 8000 : 4200); }
function banner(m) { const b = $('#banner'); b.hidden = !m; b.textContent = m || ''; }
function dialog(title, body, buttons) { return new Promise(ok => { const d = $('#dlg'); let r = null; d.replaceChildren(h('div', { class: 'stack' }, h('h2', {}, title), body, h('div', { class: 'row' }, h('span', { class: 'sp' }), buttons.map(([label, val, main]) => h('button', { class: main ? 'main' : '', onclick: () => { r = val; d.close(); } }, label))))); d.onclose = () => ok(r); d.showModal(); }); }
const area = (value, oninput, at = {}) => { const t = h('textarea', { value, rows: 1, ...at }); t.addEventListener('input', () => oninput(t.value, t)); if (!CSS.supports('field-sizing', 'content')) { const f = () => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }; t.addEventListener('input', f); requestAnimationFrame(f); } return t; };

/** 접어 두는 설정. 사용자가 열거나 닫은 상태는 화면을 다시 그려도 유지한다 */
const folds = new Map(), fold = (key, title, kids, open = false) => h('details', { class: 'fold', 'data-fold': key, open: folds.get(key) ?? open }, h('summary', { onclick: e => folds.set(key, !e.currentTarget.parentElement.open) }, title), h('div', { class: 'stack' }, kids));
const menu = (label, kids, cls = '') => h('details', { class: 'menu ' + cls }, h('summary', {}, label), h('div', {}, kids));

/* ───── 가져오기 ───── */
async function importDoc(file) {
  try {
    const u = new Uint8Array(await file.arrayBuffer()); let r;
    if (/\.txt$/i.test(file.name)) { let t; if (u[0] === 0xFF && u[1] === 0xFE) t = new TextDecoder('utf-16le').decode(u); else if (u[0] === 0xFE && u[1] === 0xFF) t = new TextDecoder('utf-16be').decode(u); else try { t = new TextDecoder('utf-8', { fatal: true }).decode(u); } catch { t = new TextDecoder('euc-kr').decode(u); } t = t.replace(/^\uFEFF/, ''); if (!t.trim()) throw new Error('파일에 글자가 없습니다.'); if (/[\u0000\uFFFD]/.test(t)) throw new Error('글자 인코딩을 알 수 없습니다. UTF-8로 다시 저장하거나 본문을 복사해 붙여넣어 주세요.'); r = { paragraphs: M.fromPlainText(t), notes: [] }; } else r = parseDocument(u);
    await loadArticle(r, file.name.normalize('NFC').replace(/\.\w+$/, ''));
  } catch (e) { st.notes = [{ err: true, m: `${file.name.normalize('NFC')}: ${e.message}` }]; draw(); }
}
async function loadArticle(r, name) {
  if (st.blocks.length && !await ask('새 원고로 바꾸기', '지금 원고와 카드 구성이 새 원고로 바뀝니다. 사진은 그대로 두며, 실행 취소로 되돌릴 수 있습니다. 지금 작업은 보관함에 넣어 둡니다.', '바꾸기')) return;
  if (st.blocks.length) { if (!await lib.keepFirst()) return; link = { id: null, kept: false }; }
  change(() => { st.name = name; st.blocks = M.classify(r.paragraphs); st.marks = []; st.cards = []; st.notes = r.notes.map(m => ({ m })); st.photos.forEach(p => p.ai = null); st.analysis = { local: false, ai: false }; A.analyzeLocal(st); });
  toast(`문단 ${st.blocks.length}개를 가져왔습니다. 구분이 맞는지 확인해 주세요.`);
}
const ask = async (t, m, yes) => await dialog(t, h('p', {}, m), [['취소', false], [yes, true, true]]);
async function decode(blob, max = 4500) { let b; try { b = await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch { const u = URL.createObjectURL(blob); try { const i = new Image(); i.src = u; await i.decode(); const k = i.width ? Math.max(1, 1200 / i.width) : 1, c = h('canvas', { width: Math.round((i.width || 1200) * k), height: Math.round((i.height || 1200) * k) }); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c; } finally { URL.revokeObjectURL(u); } } const k = max / Math.max(b.width, b.height); if (k < 1) { const s = await createImageBitmap(b, { resizeWidth: Math.round(b.width * k), resizeHeight: Math.round(b.height * k), resizeQuality: 'high' }); b.close(); return s; } return b; }
/** at이 있으면 그 카드의 그 칸에 바로 넣는다. 사진 추가와 배치는 실행 취소 한 번으로 함께 되돌아간다 */
async function addPhotos(files, at = null) {
  const add = [], fail = []; for (const f of files) { try { const img = await decode(f), id = M.uid('ph'); assets.images.set(id, img); blobs.set(id, f); add.push({ id, name: f.name.normalize('NFC'), credit: '', desc: '', cover: false, ai: null, w: img.width, h: img.height }); } catch { fail.push(f.name.normalize('NFC')); } }
  const c = at && st.cards.find(q => q.id === at.id);
  if (add.length) { change(() => { st.photos.push(...add); if (c) { place(c, at.slot, add.map(p => p.id)); cur = st.cards.indexOf(c); slot = Math.min(at.slot, slotsOf(c.tpl).length - 1); tab = 'photo'; } }); if (c) focusKey('credit'); }
  if (fail.length) banner(`열 수 없는 사진: ${fail.join(', ')}. HEIC·RAW는 JPG나 PNG로 바꿔서 넣어 주세요.`); else if (add.length) banner('');
}
/** 사진을 카드의 칸에 놓는다. ‘사진 없음’ 카드는 ‘사진 1장’이 되고, ‘사진 2장’에 여러 장을 넣으면 남은 칸도 채운다 */
function place(c, i, ids) {
  if (c.tpl === 'cover') return A.setCover(st, ids[0]); if (c.tpl === 'X') { c.tpl = '1'; i = 0; }
  const put = (k, pid) => c.photos[k] = { pid, zoom: 1, cx: 0.5, cy: 0.5 }; put(i, ids[0]); if (c.tpl === '2' && ids[1]) put(1 - i, ids[1]); c.photoBy = 'user';
}
const pickFiles = (c, i) => { const f = $('#f-photo'); f._at = c ? { id: c.id, slot: i } : null; f.multiple = !c || c.tpl === '2'; f.click(); };
const decodeAll = async data => { const imgs = new Map(), bad = []; for (const [k, b] of data.blobs) try { imgs.set(k, await decode(b)); } catch { bad.push(data.state.photos.find(p => p.id === k)?.name || k); } return { imgs, bad }; };
/** 저장된 작업을 지금 형식으로 맞춘다 */
function upgrade(data) {
  const base = M.newState(), st = Object.assign(base, data.state, { design: { ...base.design, ...data.state.design } }); if (!(data.state.design?.rev >= 2)) { st.design.rev = 2; if (/^#1d1d1d$/i.test(st.design.logo)) st.design.logo = T.logo; } /* 한때 기본값이던 검정 로고는 분홍으로. rev 2부터는 사용자가 고른 검정을 지킨다 */ if (st.design.gradY === 470 && st.design.gradAlpha === 0.86) Object.assign(st.design, { gradY: T.grad.y0, gradAlpha: T.grad.alpha }); /* 손대지 않은 예전 기본 그라데이션은 원본 값으로 바꾼다 */ /* 로고 색이 따로 없던 예전 작업에는 기본 분홍이 들어간다 */
  return st;
}
/** 보관한 작업 하나를 잠깐 열어 일한다. 그리는 코드가 사진과 로고를 assets에서 찾으므로 바꿔 끼웠다가 반드시 되돌린다 */
async function withWork(data, fn) {
  const { imgs, bad } = await decodeAll(data), was = { ...assets }, s = upgrade(data), pics = new Map([...imgs].filter(([k]) => !k.startsWith('logo-'))); if (s.cards[0] && s.cards[0].photoBy !== 'user') A.applyCover(s);
  clearTimeout(thumbT); Object.assign(assets, { images: pics, kuCustom: imgs.get('logo-ku') || null, wordCustom: imgs.get('logo-word') || null });
  try { return await fn(s, [...bad, ...s.photos.filter(p => !data.blobs.some(([k]) => k === p.id)).map(p => p.name)]); } finally { Object.assign(assets, was); for (const b of pics.values()) b.close?.(); }
}
async function restore(data, to = { id: null, kept: false }) { // 사진을 모두 푼 다음 한 번에 바꾼다. 중간에 실패해도 지금 작업이 반쯤 섞이지 않는다
  const { imgs, bad } = await decodeAll(data); st = upgrade(data); blobs.clear(); assets.images.clear(); assets.kuCustom = assets.wordCustom = null; for (const [k, b] of data.blobs) blobs.set(k, b);
  for (const [k, img] of imgs) if (k === 'logo-ku') assets.kuCustom = img; else if (k === 'logo-word') assets.wordCustom = img; else assets.images.set(k, img);
  const none = st.photos.filter(p => !data.blobs.some(([k]) => k === p.id)).map(p => p.name); banner(bad.length || none.length ? `저장된 사진 중 열지 못한 것: ${[...bad, ...none].join(', ')}. ‘원고·사진’에서 빼고 다시 넣어 주세요.` : '');
  if (st.cards[0]?.photoBy !== 'user') A.applyCover(st); undo = []; redo = []; cur = 0; view = st.cards.length ? 'cards' : 'source'; touched(); link = { ...to }; draw();
}
const lib = createLibrary({ h, ask, dialog, toast, banner, menu, uid: M.uid, withWork, fonts: () => loadFonts(), makeAll: (f, s) => makeAll(f, s), draw: () => { if (view === 'library') draw(); }, current: () => ({ ...snapshot(), link }), setLink: (v, was) => { link = { ...v, kept: v.kept && (!was || JSON.stringify(was) === JSON.stringify(st)) }; saveNow(); }, go: () => go(st.cards.length ? 'cards' : 'source'), open: (d, to) => restore(d, to),
  renamed: (id, n) => { if (link.id === id) { const k = link.kept; change(() => st.name = n); link.kept = k; } }, fresh: () => { restore({ state: M.newState(), blobs: [] }); } });
async function openLib() { try { await lib.load(); go('library'); } catch (e) { banner('보관함을 열지 못했습니다: ' + (e?.message || e)); } }
const minis = new WeakMap(); // 사진마다 한 번만 줄여 둔다. 큰 사진을 화면을 그릴 때마다 줄이면 조작이 굼떠진다
const thumb = (pid, w = 256) => { const i = assets.images.get(pid), c = h('canvas'); if (!i) return c; let m = minis.get(i); if (!m) { m = h('canvas'); const k = Math.min(1, 320 / Math.max(i.width, i.height)); m.width = Math.max(1, Math.round(i.width * k)); m.height = Math.max(1, Math.round(i.height * k)); const x = m.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, m.width, m.height); minis.set(i, m); } const k = Math.min(1, w / Math.max(m.width, m.height)); c.width = Math.max(1, Math.round(m.width * k)); c.height = Math.max(1, Math.round(m.height * k)); c.getContext('2d').drawImage(m, 0, 0, c.width, c.height); return c; };

function build() {
  change(() => {
    if (!st.analysis.local) A.analyzeLocal(st);
    const cover = st.cards.find(c => c.tpl === 'cover'); if (cover) { cover.title = undefined; } const lost = M.compose(st);
    const cv = st.cards[0]; if (!cv.sub && st.subOptions[0]) cv.sub = st.subOptions[0].text;
    const r = A.recommendPhotos(st), des = st.photos.some(p => p.cover); view = 'cards'; cur = 0;
    toast(`카드 ${st.cards.length}장을 만들었습니다. ${st.photos.length ? `사진 ${r.placed}장을 배치했습니다${des ? '(표지는 지정한 사진)' : ''}.` + (r.left.length ? ` ${r.left.length}장은 근거가 부족하거나 맞는 자리가 없어 넣지 않았습니다. 이유는 ‘원고·사진’에 적어 두었습니다.` : '') + (lost ? ` 직접 고른 사진 구성 ${lost}건은 옮길 카드가 없어 빠졌습니다.` : '') : '사진은 아직 없습니다.'}`);
  });
}

/* ───── 화면: 원고·사진 ───── */
function drop(el, fn) { el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('over'); }); el.addEventListener('dragleave', () => el.classList.remove('over')); el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('over'); fn([...e.dataTransfer.files]); }); return el; }
const SEEN = { image: 'AI가 사진과 설명을 봄', desc: 'AI가 설명만 읽음 · 사진 속 내용 미분석', unknown: 'AI 답 반영 · 사진을 첨부했는지는 앱이 알 수 없음' };
const photoStatus = p => p.ai ? h('span', { class: 'tag ai' }, SEEN[p.ai.seen] || SEEN.unknown) : p.desc.trim() ? h('span', { class: 'tag' }, '설명으로만 분석 · 사진 속 내용 미분석') : h('span', { class: 'tag lo' }, '미분석');
let srcOn = 'doc'; // 휴대폰에서 보고 있는 쪽
function viewSource() {
  const paste = h('textarea', { rows: 5, placeholder: '기사 전체를 붙여넣으세요. 줄바꿈 하나를 문단 하나로 읽습니다.', id: 'paste' });
  const credit = M.creditFromArticle(st), rep = A.photoReport(st);
  const has = st.blocks.length, left = h('section', {}, h('div', { class: 'row' }, h('h2', {}, '기사'), has ? h('span', { class: 'mute' }, '제목·본문 구분이 맞는지 확인하세요. 글은 눌러서 고칠 수 있습니다.') : null),
    has ? null : drop(h('div', { class: 'drop' }, h('button', { class: 'main', onclick: () => $('#f-doc').click() }, '한글 파일 열기'), h('span', { class: 'mute' }, '.hwp, .hwpx, .txt를 끌어다 놓아도 됩니다. 파일은 이 브라우저 안에서만 읽습니다.')), f => f[0] && importDoc(f[0])),
    fold(has ? 'newdoc' : 'paste', has ? '다른 기사로 바꾸기' : '파일 대신 텍스트 붙여넣기', [has ? drop(h('div', { class: 'drop' }, h('button', { onclick: () => $('#f-doc').click() }, '한글 파일 열기'), h('span', { class: 'mute' }, '.hwp, .hwpx, .txt를 끌어다 놓아도 됩니다.')), f => f[0] && importDoc(f[0])) : null, h('div', { class: 'stack' }, paste, h('div', {}, h('button', { onclick: () => paste.value.trim() ? loadArticle({ paragraphs: M.fromPlainText(paste.value), notes: [] }, '붙여넣은 기사') : toast('붙여넣은 글이 없습니다.') }, '문단으로 가져오기')))]),
    st.notes.map(n => h('p', { class: 'note' + (n.err ? ' err' : '') }, n.m)),
    st.blocks.length ? h('div', { class: 'blocks' }, st.blocks.map((b, i) => h('div', { class: 'blk ' + b.type },
      h('select', { 'aria-label': `${i + 1}번째 문단 구분`, onchange: e => change(() => { b.type = e.target.value; b.why = b.type === 'omit' ? '직접 제외' : ''; A.analyzeLocal(st); }) }, Object.entries(M.TYPES).map(([k, v]) => h('option', { value: k, selected: k === b.type }, v))),
      h('div', {}, area(b.text, v => change(() => { M.editBlock(st, b.id, v.replace(/\n+/g, ' ')); }, { key: 'blk' + b.id, render: false }), { 'aria-label': `${i + 1}번째 문단` }), b.why && h('span', { class: 'mute' }, b.why), M.smart(b.text) !== M.smart(b.orig) && h('span', { class: 'mute' }, '가져온 원문에서 고침 ', h('button', { class: 'link sm', onclick: () => change(() => M.editBlock(st, b.id, b.orig)) }, '원문으로 되돌리기'))))),
      h('div', { class: 'row', style: 'padding:10px 0' }, h('button', { class: 'sm', onclick: () => change(() => st.blocks.push({ id: M.uid('b'), type: 'body', text: '새 문단', orig: '', why: '' })) }, '문단 추가'))) : h('p', { class: 'mute' }, '기사를 넣으면 제목·부제·소제목·본문·인터뷰로 나눠 보여 줍니다. 전에 저장한 작업이 있으면 이어서 고칠 수 있습니다. ', h('button', { class: 'link', onclick: () => $('#f-project').click() }, '저장한 작업 열기')));
  const right = h('section', {}, h('div', { class: 'row' }, h('h2', {}, '사진'), h('span', { class: 'mute' }, st.photos.length ? `${st.photos.length}장` : '')),
    drop(h('div', { class: 'drop' }, h('button', { onclick: () => pickFiles() }, '사진 추가'), h('span', { class: 'mute' }, st.photos.length ? '카드 편집에서 카드에 바로 넣을 수도 있습니다.' : '여러 장을 한 번에 넣을 수 있습니다. 사진 없이도 만들 수 있습니다.')), f => addPhotos(f)),
    st.photos.some(p => !p.credit.trim()) ? h('div', { class: 'row' }, h('input', { type: 'text', id: 'allcredit', placeholder: '모든 사진에 넣을 출처', value: credit, style: 'flex:1;width:auto', 'aria-label': '모든 사진에 넣을 출처' }), h('button', { onclick: () => { const v = $('#allcredit').value.trim(); if (v) change(() => st.photos.forEach(p => { if (!p.credit.trim()) p.credit = v; })); } }, '빈 출처에 넣기')) : null,
    credit && st.photos.some(p => !p.credit.trim()) ? h('p', { class: 'mute' }, '기사 끝의 사진 크레딧을 불러왔습니다. 사진마다 맞는지 확인해 주세요.') : null,
    !st.photos.length ? null : h('div', { class: 'photos' }, st.photos.map((p, i) => h('div', { class: 'photo' }, thumb(p.id), h('div', { class: 'stack' }, h('div', { class: 'row' }, h('span', { class: 'mute' }, `${i + 1}. ${p.name}`), h('button', { class: 'link sm sp', onclick: () => change(() => { st.photos = st.photos.filter(q => q !== p); A.takeOut(st, p.id, { all: true }); }) }, '빼기')),
      h('input', { type: 'text', placeholder: '출처 (예: 홍길동 기자)', value: p.credit, 'aria-label': `사진 ${i + 1} 출처`, oninput: e => change(() => p.credit = e.target.value, { key: 'cr' + p.id, render: false }) }),
      area(p.desc, v => change(() => { p.desc = v; }, { key: 'ds' + p.id, render: false }), { placeholder: '설명: 누가, 어디서, 무엇을 하는 장면인지', 'aria-label': `사진 ${i + 1} 설명` }),
      h('div', { class: 'row' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: p.cover, onchange: e => change(() => { A.setCover(st, p.id, e.target.checked); }) }), '표지로 쓰기'), h('span', { class: 'sp' }), h('span', { class: 'mute' }, rep[i].at.length ? rep[i].at.map(x => x ? `${x + 1}번 카드` : '표지').join(', ') + '에 사용' : st.cards.length ? '사용 안 함' : '')), fold('why' + p.id, '배치 이유', [h('div', {}, photoStatus(p)), h('p', { class: 'mute why' }, rep[i].m)]))))));
  const n = M.flowBlocks(st).length;
  const make = async () => { if (!st.cards.length || await ask('카드 다시 구성', '카드 순서, 나눔, 사진 배치를 처음부터 다시 만듭니다. 표지 지정, 직접 고른 사진과 크롭·출처, 강조와 부제는 유지됩니다.', '다시 구성')) build(); }, made = st.cards.length;
  const src = h('div', { class: 'source', 'data-on': srcOn }, left, right), pickSrc = k => { srcOn = src.dataset.on = k; src.scrollTop = 0; tabsEl.querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.src === k))); }, tabsEl = h('div', { class: 'tabs srctabs', role: 'tablist', 'aria-label': '원고와 사진' }, [['doc', '기사'], ['photo', st.photos.length ? `사진 ${st.photos.length}장` : '사진']].map(([k, m]) => h('button', { role: 'tab', 'data-src': k, 'aria-selected': String(srcOn === k), onclick: () => pickSrc(k) }, m)));
  return [tabsEl, src, h('div', { class: 'bar' }, !n ? null : menu('초안 설정', [h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.mergeShort, onchange: e => change(() => st.mergeShort = e.target.checked) }), '짧은 문단은 다 들어갈 때 한 카드에 묶기'), h('button', { disabled: !n, onclick: aiDialog }, 'AI 분석(선택)'), h('span', { class: 'mute' }, st.analysis.ai ? 'AI 분석 결과가 반영되어 있습니다.' : 'AI 없이 이 기기 안에서만 분석합니다.')], 'up'), h('span', { class: 'sp' }),
    made ? h('button', { disabled: !n || !fontsOk, onclick: make }, '카드 다시 구성') : h('span', { class: 'mute' }, n ? '' : '기사를 먼저 넣어 주세요.'), h('button', { class: 'main', disabled: !n || !fontsOk, onclick: made ? () => go('cards') : make }, made ? '다음: 카드 편집' : '카드 초안 만들기'))];
}

/* ───── AI ───── */
async function aiDialog() {
  const words = st.blocks.filter(b => b.type !== 'omit').reduce((a, b) => a + b.text.length, 0); let url = ''; try { url = localStorage.getItem('ai-proxy') || ''; } catch {}
  const u = h('input', { type: 'url', value: url, placeholder: 'https://…' }), code = h('input', { type: 'password', autocomplete: 'off', placeholder: '중계 서버가 요구할 때만' }), ph = h('input', { type: 'checkbox' }), agree = h('input', { type: 'checkbox' }), res = h('textarea', { rows: 4, placeholder: 'AI가 답한 JSON을 붙여넣으세요' });
  let ctl = null; const done = (r, seen) => { change(() => { const rep = AI.applyResult(st, r, { seen }); if (st.cards.length) { for (let i = 0; i < st.cards.length; i++) M.pushOverflow(st, i); A.recommendPhotos(st); } toast(`강조 ${rep.emphasis}건, 부제 ${rep.subtitles}건, 사진 ${rep.photos}장을 반영했습니다.` + (rep.rejected.length ? ` 원문과 다른 구절 ${rep.rejected.length}건은 버렸습니다.` : '') + (rep.noBasis ? ` 사진도 설명도 보내지 않은 ${rep.noBasis}장은 판단에서 뺐습니다.` : '')); }); $('#dlg').close(); }, err = h('p', { class: 'note err', hidden: true }), fail = e => { err.hidden = false; err.textContent = e.message; };
  [u, ph].forEach(x => x.addEventListener('input', () => agree.checked = false)); // 받는 곳이나 보낼 내용이 바뀌면 다시 동의받는다
  const send = h('button', { class: 'main', onclick: async () => { err.hidden = true; if (!agree.checked) return fail(new Error('보낼 내용을 확인하고 동의란에 표시해 주세요.')); send.disabled = true; send.textContent = '분석 중…'; ctl = new AbortController(); try { const seen = ph.checked ? 'image' : 'desc', r = await AI.callProxy(st, u.value.trim(), code.value, ph.checked, { consent: agree.checked, signal: ctl.signal }); if (ctl.signal.aborted) return; try { localStorage.setItem('ai-proxy', u.value.trim()); } catch {} done(r, seen); } catch (e) { fail(e); } send.disabled = false; send.textContent = '동의한 내용 보내기'; } }, '동의한 내용 보내기');
  dialog('AI 분석(선택)', h('div', { class: 'stack' }, h('p', {}, '쓰지 않아도 모든 편집과 내보내기가 됩니다. 아래에서 직접 실행할 때만 기사가 이 브라우저 밖으로 나갑니다.'), err,
    h('h3', {}, '1. 직접 복사해서 쓰기'), h('p', { class: 'mute' }, '요청문에는 기사 전문과 사진 설명이 들어갑니다. 쓰는 AI 서비스에 붙여넣고 사진을 순서대로 첨부한 뒤, 답을 여기에 붙여넣으세요.'), h('div', { class: 'row' }, h('button', { onclick: async () => { const t = await AI.promptText(st); try { await navigator.clipboard.writeText(t); toast('요청문을 복사했습니다.'); } catch { res.value = t; res.select(); toast('자동 복사가 막혀 아래 칸에 넣었습니다. 직접 복사해 주세요.'); } } }, '요청문 복사')), res, h('div', {}, h('button', { onclick: () => { err.hidden = true; try { done(AI.checkResult(AI.parseJson(res.value)), 'unknown'); } catch (e) { fail(e); } } }, '답 반영하기')),
    h('h3', {}, '2. 중계 서버로 보내기'), h('p', { class: 'mute' }, 'API 키는 중계 서버에만 두세요. 여기에는 키를 넣지 마세요. 설치 예시는 server-example 폴더에 있습니다.'), h('label', { class: 'f' }, '중계 서버 주소', u), h('label', { class: 'f' }, '접속 코드 (저장하지 않음)', code), h('label', { class: 'check' }, ph, `사진 ${st.photos.length}장도 보내기 (긴 변 1024px로 줄여서)`), h('label', { class: 'check' }, agree, `기사 ${words.toLocaleString()}자와 사진 설명을 위 주소로 보내고, 그 서버가 AI 회사에 전달하는 데 동의합니다.`), h('div', {}, send)), [['닫기', null]]).then(() => ctl?.abort());
}

/* ───── 화면: 카드 편집 ───── */
const card = () => st.cards[cur];
let stage, thumbsEl, frame, showTab = () => {}; const minicards = new Map(); // 카드 id → 마지막 썸네일. 다시 그리는 동안 깜박이지 않게 한다
const goCard = i => { cur = i; slot = 0; sel = null; draw(); };
const dropped = e => e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes('text/x-photo');
/** 파일이나 사진 목록에서 끌어 온 사진을 카드에 놓는다 */
function dropPhoto(e, c, i) { const id = e.dataTransfer.getData('text/x-photo'), f = [...e.dataTransfer.files]; if (id) change(() => { place(c, i, [id]); cur = st.cards.indexOf(c); slot = Math.min(i, Math.max(0, slotsOf(c.tpl).length - 1)); tab = 'photo'; }); else if (f.length) addPhotos(f, { id: c.id, slot: i }); }
function viewCards() {
  if (!st.cards.length) return h('div', { class: 'pad stack' }, h('p', {}, '아직 카드가 없습니다. 원고를 넣고 카드 초안을 만들어 주세요.'), h('div', {}, h('button', { class: 'main', onclick: () => go('source') }, '원고·사진으로 가기')));
  thumbsEl = h('div', { class: 'thumbs', 'aria-label': '카드 목록', onkeydown: e => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key], i = cur + d; if (d && st.cards[i]) { e.preventDefault(); goCard(i); thumbsEl.children[i].focus(); } } }, st.cards.map((c, i) => { const cv = h('canvas', { width: 300, height: 400 }), old = minicards.get(c.id); if (old) cv.getContext('2d').drawImage(old, 0, 0); const b = h('button', { class: 'th', draggable: i > 0, 'aria-current': String(i === cur), onclick: () => goCard(i) }, cv, h('span', {}, `${i + 1}. ${TPL_NAME[c.tpl].replace('본문-', '').replace('종합 ', '')}`, h('i', { class: 'bad', 'data-bad': i })));
    b.ondragstart = e => { e.dataTransfer.setData('text/x-card', i); b.classList.add('drag'); }; b.ondragend = () => b.classList.remove('drag'); b.ondragover = e => { const ph = dropped(e); if (ph || i && e.dataTransfer.types.includes('text/x-card')) { e.preventDefault(); b.classList.add(ph ? 'put' : 'to'); } }; b.ondragleave = () => b.classList.remove('to', 'put'); b.ondrop = e => { e.preventDefault(); b.classList.remove('to', 'put'); if (dropped(e)) return dropPhoto(e, c, c.tpl === '2' && c.photos[0] && !c.photos[1] ? 1 : 0); move(+e.dataTransfer.getData('text/x-card'), i); }; return b; }));
  stage = h('canvas', { width: W, height: H, 'data-key': 'stage', 'aria-label': `${cur + 1}번 카드 미리보기. 글이나 사진을 누르면 바로 고칠 수 있습니다` });
  frame = h('div', { class: 'frame' }, stage, h('div', { class: 'marks' }), slotTools()); stagePointer(stage); frameDrop(frame);
  const inner = cur > 0, last = cur === st.cards.length - 1;
  return h('div', { class: 'cards' }, h('div', { class: 'rail' }, thumbsEl, h('div', { class: 'adds' }, h('button', { class: 'sm', id: 'addcard', title: '지금 카드 뒤에 빈 카드를 넣습니다', onclick: () => change(() => { st.cards.splice(cur + 1, 0, M.newCard()); cur++; }) }, '+ 빈 카드'), h('button', { class: 'sm', id: 'addfull', title: '지금 카드 뒤에 글 없이 사진이 꽉 찬 카드를 넣습니다', onclick: () => change(() => { st.cards.splice(cur + 1, 0, { ...M.newCard('full'), photoBy: 'user' }); cur++; slot = 0; tab = 'photo'; }) }, '+ 꽉 찬 사진'))),
    h('div', { class: 'stage' }, h('div', { class: 'cardbar' }, h('button', { class: 'sm', 'aria-label': '이전 카드', disabled: !inner, onclick: () => goCard(cur - 1) }, '‹'), h('strong', {}, `${cur + 1} / ${st.cards.length}`), h('button', { class: 'sm', 'aria-label': '다음 카드', disabled: last, onclick: () => goCard(cur + 1) }, '›'), h('span', { class: 'sp' }),
        h('button', { class: 'sm', 'aria-label': '이 카드를 앞으로 옮기기', disabled: cur < 2, onclick: () => move(cur, cur - 1) }, '앞으로'), h('button', { class: 'sm', 'aria-label': '이 카드를 뒤로 옮기기', disabled: !inner || last, onclick: () => move(cur, cur + 1) }, '뒤로'), h('button', { class: 'sm', 'aria-label': '이 카드 삭제', disabled: !inner, onclick: () => { const t = card().segs.length; change(() => st.cards.splice(cur, 1)); toast(t ? '카드와 그 안의 글을 뺐습니다.' : '카드를 뺐습니다.', ['되돌리기', () => step(undo, redo)]); } }, '삭제')),
      h('div', { class: 'wrap' }, frame), h('div', { class: 'foot' }, h('div', { id: 'stagemsg', role: 'status' }), h('button', { class: 'sm', onclick: () => go('export') }, '다음: 내보내기'))), inspector());
}
/** 미리보기 위의 사진 단추. PNG에는 나오지 않는다 */
function slotTools() {
  const c = card(); if (c.hide.photo) return null; const at = (s, more = '') => `left:${s.x / W * 100}%;top:${s.y / H * 100}%;width:${s.w / W * 100}%;height:${s.h / H * 100}%;${more}`;
  if (c.tpl === 'X') return h('div', { class: 'slot none', style: at(T.photo1[0]) }, h('button', { class: 'sm', 'data-add': 0, onclick: () => pickFiles(c, 0) }, '+ 사진 넣기'));
  return slotsOf(c.tpl).map((s, i) => { const p = c.photos[i], name = c.tpl === '2' ? (i ? '오른쪽 사진' : '왼쪽 사진') : '사진';
    if (!p) return h('div', { class: 'slot empty', 'data-slot': i, style: at(s) }, h('div', {}, h('button', { class: 'main', 'data-add': i, onclick: () => pickFiles(c, i) }, '사진 넣기'), st.photos.length ? h('button', { class: 'sm', onclick: () => { slot = i; tab = 'photo'; draw(); } }, '넣어 둔 사진 고르기') : null, h('span', {}, '끌어다 놓아도 됩니다')));
    return h('div', { class: 'slot full' + (c.tpl === 'full' ? ' bleed' : '') + (tab === 'photo' && slot === i ? ' on' : ''), 'data-slot': i, style: at(c.tpl === 'cover' ? { ...s, h: 1040 } : s) }, h('div', { class: 'tools', role: 'group', 'aria-label': name }, h('button', { 'data-swap': i, title: '컴퓨터에서 새 사진을 골라 바꿉니다', onclick: () => pickFiles(c, i) }, '바꾸기'), h('button', { 'aria-label': `${name} 축소`, onclick: () => zoomTo(i, p.zoom / 1.15) }, '−'), h('button', { 'aria-label': `${name} 확대`, onclick: () => zoomTo(i, p.zoom * 1.15) }, '+'), h('button', { 'aria-label': `${name} 빼기`, onclick: () => removePhoto(i) }, '빼기'))); });
}
function zoomTo(i, z) { const c = card(), p = c.photos[i]; if (!p) return; change(() => { p.zoom = Math.max(1, Math.min(4, Math.round(z * 100) / 100)); c.photoBy = 'user'; }, { key: 'zoom' + i, render: false }); if (slot !== i || tab !== 'photo') { slot = i; tab = 'photo'; draw(); } }
function removePhoto(i) { const c = card(); change(() => { if (c.tpl === 'cover') st.photos.forEach(q => q.cover = false); c.photos[i] = null; c.photoBy = 'user'; slot = i; tab = 'photo'; }); }
function frameDrop(el) {
  const at = e => { const c = card(), r = el.getBoundingClientRect(); return c.tpl === '2' && (e.clientX - r.left) * W / r.width > 750 ? 1 : 0; }, off = () => el.querySelector('.dropat')?.remove();
  el.ondragover = e => { if (!dropped(e)) return; e.preventDefault(); const c = card(), s = c.tpl === 'X' ? T.photo1[0] : slotsOf(c.tpl)[at(e)]; let d = el.querySelector('.dropat'); if (!d) el.append(d = h('div', { class: 'dropat' }, h('span', {}, '여기에 놓기'))); d.style.cssText = `left:${s.x / W * 100}%;top:${s.y / H * 100}%;width:${s.w / W * 100}%;height:${s.h / H * 100}%`; };
  el.ondragleave = e => { if (!el.contains(e.relatedTarget)) off(); }; el.ondrop = e => { if (!dropped(e)) return; e.preventDefault(); off(); dropPhoto(e, card(), at(e)); };
}
/** 오른쪽 칸. 세 묶음을 모두 만들어 두고, 미리보기에서 누른 것에 맞는 묶음을 보인다 */
function inspector() {
  const cover = card().tpl === 'cover', P = { text: [cover ? '제목·부제' : '글', cover ? coverPanel() : [textPanel(), !photoOnly(card().tpl) && markPanel()].filter(Boolean)], photo: ['사진·출처', photoPanel()], more: ['세부 설정', [cover || photoOnly(card().tpl) ? null : placePanel(), layerPanel(), h('section', {}, h('h3', {}, '모든 카드에 적용'), h('p', { class: 'mute' }, '배경·글·로고 색, 표지 그라데이션, 로고 파일을 바꿉니다.'), h('div', {}, h('button', { class: 'sm', onclick: designDialog }, '디자인 설정 열기')))]] }, keys = Object.keys(P);
  const show = showTab = (k, focus) => { const same = tab === k; tab = k; el.querySelectorAll('[data-tab]').forEach(b => { const on = b.dataset.tab === k; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); }); el.querySelectorAll('[data-panel]').forEach(p => p.hidden = p.dataset.panel !== k); frame.querySelectorAll('.slot.full').forEach(x => x.classList.toggle('on', k === 'photo' && +x.dataset.slot === slot)); if (!same) el.scrollTop = 0; };
  const el = h('aside', { class: 'insp' }, h('div', { class: 'tabbar' }, h('div', { class: 'tabs', role: 'tablist', 'aria-label': '카드 설정', onkeydown: e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); show(keys[(keys.indexOf(tab) + d + keys.length) % keys.length], true); } } }, keys.map(k => h('button', { role: 'tab', id: 'tab-' + k, 'data-tab': k, 'aria-controls': 'panel-' + k, 'aria-selected': String(tab === k), tabIndex: tab === k ? 0 : -1, onclick: () => show(k) }, P[k][0])))), keys.map(k => h('div', { role: 'tabpanel', id: 'panel-' + k, 'data-panel': k, 'aria-labelledby': 'tab-' + k, hidden: tab !== k }, P[k][1])));
  return el;
}
/* 화면을 다시 그려도 쓰던 칸과 커서를 지킨다 */
const keyed = k => $(`#view [data-key="${k}"]`);
function focusKey(k, a, z = a) { const e = keyed(k); if (!e) return; e.focus({ preventScroll: true }); if (a != null && e.setSelectionRange) e.setSelectionRange(a, z); e.scrollIntoView?.({ block: 'nearest' }); paintMarks(); }
/** 미리보기에 놓인 글 덩어리와 그 글을 고치는 칸의 짝 */
function textBoxes() {
  const c = card(); if (!c || c.hide.text) return [];
  if (c.tpl === 'cover') { const l = M.coverLines(c); return [{ key: 'title', base: 0, x: T.title.x, size: T.title.size, lh: T.title.lh, lines: l.title }, { key: 'sub', base: 0, x: T.sub.x, size: T.sub.size, lh: 74, lines: l.sub }]; }
  const all = M.cardLines(st, c); return c.segs.map((s, k) => ({ key: 'seg' + k, k, base: s.s, x: T.text.x, size: T.text.size, lh: T.text.lh, lines: all.filter(l => l.seg === k) })).filter(b => b.lines.length);
}
/** 카드 좌표 → 글 칸과 글자 위치 */
function textAt(x, y, only) {
  const all = textBoxes(), ys = all.flatMap(b => b.lines.map(l => [l.baseline - b.size * 1.1, l.baseline + b.size * 0.5])).flat(), inside = ys.length && y > Math.min(...ys, card().tpl === 'cover' ? 1300 : H) && y < Math.max(...ys) && x > 60 && x < W - 60; // 줄 사이나 문단 사이를 눌러도 가까운 줄로 본다
  let best = null; for (const b of all) { if (only && b.key !== only) continue; for (const l of b.lines) { const d = Math.abs(y - (l.baseline - b.size * 0.36)); if ((only || inside) && (!best || d < best.d)) best = { b, l, d }; } }
  if (!best) return null; const { b, l } = best, g = l.glyphs; let i = g.length ? g.at(-1).i + g.at(-1).ch.length : l.s;
  for (let k = 0; k < g.length; k++) if (x - b.x < (g[k].x + (g[k + 1]?.x ?? l.width)) / 2) { i = g[k].i; break; }
  return { key: b.key, at: i - b.base };
}
/** 고치는 중인 글의 커서와 선택 범위를 미리보기에도 보인다 */
function paintMarks() {
  const box = frame?.querySelector('.marks'), t = document.activeElement, key = t?.dataset?.key, b = view === 'cards' && t?.tagName === 'TEXTAREA' && textBoxes().find(q => q.key === key); if (!box) return; if (!b) { if (!box.contains(t)) box.replaceChildren(); return; }
  const a = t.selectionStart + b.base, z = t.selectionEnd + b.base, xAt = (l, i) => l.glyphs.find(g => g.i >= i)?.x ?? l.width, bar = (l, x, w, c) => h('i', { class: c, style: `left:${(b.x + x) / W * 100}%;top:${(l.baseline - b.size * 0.95) / H * 100}%;height:${b.size * 1.22 / H * 100}%;${c === 'sel' ? `width:${w / W * 100}%` : ''}` }), out = [];
  if (a === z) { const l = b.lines.find((q, n) => a >= q.s && (a < q.e || n === b.lines.length - 1)) || b.lines[0]; out.push(bar(l, xAt(l, a), 0, 'caret')); }
  else { let first; for (const l of b.lines) { const s = Math.max(a, l.s), e = Math.min(z, l.e); if (e <= s) continue; const x0 = xAt(l, s), x1 = e >= l.e ? l.width : xAt(l, e); first ||= [l, x0]; out.push(bar(l, x0, x1 - x0, 'sel')); }
    if (first && b.k != null && canBold(b.k)) out.push(h('button', { class: 'bold', style: `left:${Math.min(80, (b.x + first[1]) / W * 100)}%;top:${(first[0].baseline - b.size * 1.05) / H * 100}%`, onpointerdown: e => e.preventDefault(), onmousedown: e => e.preventDefault(), onclick: boldSel }, '굵게/해제')); }
  box.replaceChildren(...out);
}
const canBold = k => ['body', 'answer'].includes(M.block(st, card().segs[k]?.b)?.type);
/** 지금 고치는 글 칸(버튼을 눌러 초점이 옮겨졌어도 마지막 선택을 쓴다) */
const liveSel = () => { const t = document.activeElement; if (t?.dataset?.seg != null) sel = { k: +t.dataset.seg, a: t.selectionStart, z: t.selectionEnd }; };
function boldSel() { liveSel(); const c = card(), s = sel && c.segs[sel.k]; if (!s || sel.z <= sel.a) return toast('굵게 할 글을 먼저 드래그해 선택하세요. 미리보기에서 선택해도 됩니다.'); if (!canBold(sel.k)) return toast('소제목과 질문은 이미 굵은 글씨입니다.'); const { k, a, z } = sel; change(() => M.toggleRange(st, s.b, s.s + a, s.s + z)); focusKey('seg' + k, a, z); }
function splitSel() { liveSel(); const c = card(), s = sel && c.segs[sel.k]; if (!s) return toast('나눌 자리를 글에서 먼저 누르세요. 미리보기에서 눌러도 됩니다.'); const p = s.s + sel.a; if (p <= c.segs[0].s && sel.k === 0 || p >= s.e && sel.k === c.segs.length - 1) return toast('나눌 위치를 글 중간에 두세요.'); change(() => M.splitCard(st, cur, sel.k, p)); toast('커서 뒤의 글을 다음 카드로 나눴습니다.', ['되돌리기', () => step(undo, redo)]); }
function move(a, b) { if (!(a > 0 && b > 0) || a === b) return; change(() => { const [c] = st.cards.splice(a, 1); st.cards.splice(b, 0, c); cur = b; }); }
function coverPanel() {
  const c = card(), ti = st.blocks.find(b => b.type === 'title');
  return [h('section', {}, h('h3', {}, '제목'), area(c.title || '', v => change(() => c.title = v, { key: 'title', render: false }), { rows: 3, 'data-key': 'title', 'aria-label': '표지 제목' }), h('p', { class: 'mute' }, '줄바꿈은 그대로 표지에 반영됩니다.'), h('div', { class: 'row' }, h('button', { class: 'sm', onclick: () => change(() => c.title = balanceTitle(c.title.replace(/\s+/g, ' '), M.titleOpt())) }, '줄 고르게 나누기'), ti && h('button', { class: 'sm', onclick: () => change(() => c.title = balanceTitle(ti.text, M.titleOpt())) }, '기사 제목으로 되돌리기'))),
    h('section', {}, h('h3', {}, '부제'), area(c.sub || '', v => change(() => c.sub = v, { key: 'sub', render: false }), { 'data-key': 'sub', 'aria-label': '표지 부제' }), st.subOptions.map(o => h('button', { class: 'opt', onclick: () => change(() => c.sub = o.text) }, h('span', {}, o.text), h('span', { class: 'mute' }, h('span', { class: 'tag' + (o.kind === 'AI 제안' ? ' ai' : '') }, o.kind), ' ', o.why))))];
}
/** 사진 수를 카드 모양 그림으로 보인다 */
const pict = t => { const e = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); e.setAttribute('viewBox', '0 0 27 36'); e.setAttribute('aria-hidden', 'true'); e.innerHTML = '<rect x="1" y="1" width="25" height="34" rx="3.5" fill="none" stroke="currentColor" stroke-width="1.6"/>' + { X: '', 1: '<rect x="5" y="6" width="17" height="11" rx="1.5" fill="currentColor"/>', 2: '<rect x="5" y="6" width="7.8" height="11" rx="1.5" fill="currentColor"/><rect x="14.2" y="6" width="7.8" height="11" rx="1.5" fill="currentColor"/>' }[t] + '<path d="M5.5 22h16M5.5 26h16M5.5 30h9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".55"/>'; if (photoOnly(t)) e.innerHTML = t === 'full' ? '<rect x="1" y="1" width="25" height="34" rx="3.5" fill="currentColor"/>' : '<rect x="1" y="1" width="25" height="34" rx="3.5" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="3.8" y="5.5" width="19.4" height="22" rx="1.5" fill="currentColor"/><path d="M10 31h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".55"/>'; return e; };
function tplPanel() { const c = card(); return h('div', { class: 'tpls', role: 'group', 'aria-label': '사진 수' }, (c.segs.length ? ['X', '1', '2'] : photoOnly(c.tpl) ? ['full', 'big'] : ['X', '1', '2', 'full', 'big']).map(t => h('button', { 'aria-pressed': String(c.tpl === t), onclick: () => change(() => { c.tpl = t; c.photoBy = 'user'; slot = 0; }) }, pict(t), { X: '사진 없음', 1: '사진 1장', 2: '사진 2장', full: '전면 사진', big: '큰 상자' }[t]))); }
const pushOver = () => { change(() => M.pushOverflow(st, cur)); toast('넘치는 글을 다음 카드로 옮겼습니다.', ['되돌리기', () => step(undo, redo)]); };
function textPanel() {
  const c = card(), nx = st.cards[cur + 1], hold = { onpointerdown: e => e.preventDefault(), onmousedown: e => e.preventDefault() };
  return h('section', {}, c.segs.length ? h('div', { class: 'textbar' }, h('button', { class: 'sm', id: 'bold', title: '⌘/Ctrl+B', ...hold, onclick: boldSel }, h('b', {}, '굵게'), '/해제'), h('button', { class: 'sm', id: 'split', title: '커서 뒤의 글을 새 카드로 옮깁니다', ...hold, onclick: splitSel }, '커서에서 카드 나누기')) : null,
    c.segs.map((s, k) => { const b = M.block(st, s.b); if (!b) return null; const t = area(b.text.slice(s.s, s.e), v => change(() => { M.editRange(st, b.id, s.s, s.e, v.replace(/\n/g, ' ')); }, { key: 'seg' + b.id, render: false }), { 'data-seg': k, 'data-key': 'seg' + k, 'aria-label': `${M.TYPES[b.type]} 글` }), keep = () => { sel = { k, a: t.selectionStart, z: t.selectionEnd }; }; ['select', 'keyup', 'mouseup', 'focus', 'blur', 'input'].forEach(e => t.addEventListener(e, keep));
      t.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); keep(); boldSel(); } });
      return h('div', { class: 'seg' }, h('div', { class: 'row mute' }, h('span', { class: 'tag' }, M.TYPES[b.type]), s.s === 0 && s.e >= b.text.length ? `원문 ${st.blocks.indexOf(b) + 1}번째 문단` : `원문 ${st.blocks.indexOf(b) + 1}번째 문단 ${s.s + 1}~${s.e}자 / ${b.text.length}자`), t); }),
    c.segs.length ? null : h('p', { class: 'mute' }, photoOnly(c.tpl) ? '사진만 보여 주는 카드라 글을 넣지 않습니다.' : '이 카드에는 글이 없습니다. 앞뒤 카드를 나누거나 합쳐 글을 옮기세요.'),
    !photoOnly(c.tpl) && fold('flow', '앞뒤 카드와 글 옮기기', h('div', { class: 'row' }, h('button', { class: 'sm', disabled: !nx || photoOnly(nx.tpl), onclick: () => change(() => M.mergeNext(st, cur)) }, '다음 카드와 합치기'), h('button', { class: 'sm', disabled: !nx, onclick: () => change(() => { if (!M.shiftLine(st, cur, 1)) toast('다음 카드로 이어지는 같은 문단이 없습니다.'); }) }, '끝 줄 보내기'), h('button', { class: 'sm', disabled: !nx, onclick: () => change(() => { if (!M.shiftLine(st, cur, -1)) toast('다음 카드에서 이어지는 같은 문단이 없습니다.'); }) }, '다음 카드 첫 줄 가져오기'))));
}
function placePanel() { const c = card(); return h('section', {}, h('h3', {}, '글 위치'), h('label', { class: 'f' }, `글 시작 위치 (기본 ${M.baseTop(c)})`, h('input', { type: 'range', min: 250, max: 1400, step: 1, value: M.textTop(c), oninput: e => change(() => { c.textY = +e.target.value === M.baseTop(c) ? null : +e.target.value; }, { key: 'ty', render: false }), onchange: draw })), c.textY != null && h('div', {}, h('button', { class: 'sm', onclick: () => change(() => c.textY = null) }, '기본 위치로'))); }
function markPanel() {
  const c = card(), ms = st.marks.filter(m => c.segs.some(s => s.b === m.b && m.s < s.e && m.e > s.s)).sort((a, b) => a.b === b.b ? a.s - b.s : 0);
  return h('section', {}, h('h3', {}, '굵게 강조할 구절'), ms.length ? ms.map(m => { const b = M.block(st, m.b); return h('div', { class: 'mk' }, h('input', { type: 'checkbox', checked: m.on, 'aria-label': '강조 적용', onchange: e => change(() => { m.on = e.target.checked; m.touched = true; }) }), h('div', {}, h('b', {}, b.text.slice(m.s, m.e)), fold('mk' + m.id, '이유·범위 바꾸기', [h('span', { class: 'mute' }, h('span', { class: 'tag' + (m.by === 'ai' ? ' ai' : '') }, { ai: 'AI', local: '규칙', user: '직접' }[m.by]), ' ', m.why, ' '), h('button', { class: 'link sm', onclick: () => { const s = sel && c.segs[sel.k]; if (!s || s.b !== m.b || sel.z <= sel.a) return toast('같은 문단에서 새 범위를 드래그해 선택한 뒤 누르세요.'); change(() => { m.s = s.s + sel.a; m.e = s.s + sel.z; m.on = true; m.by = 'user'; m.why = '범위를 직접 고침'; }); } }, '선택한 글로 범위 바꾸기')]))); }) : h('p', { class: 'mute' }, '이 카드에서 추천할 구절을 찾지 못했습니다. 위에서 직접 선택해 강조할 수 있습니다.'));
}
function photoPanel() {
  const c = card(), cover = c.tpl === 'cover', n = slotsOf(c.tpl).length; slot = Math.min(slot, Math.max(0, n - 1));
  const cand = A.photoCandidates(st)[cur], p = c.photos[slot], ph = n && p && st.photos.find(x => x.id === p.pid), used = new Map(); st.cards.forEach((q, i) => M.usedPhotos(q).forEach(x => used.set(x.pid, [...(used.get(x.pid) || []), i + 1])));
  const list = [...st.photos].sort((a, b) => (cand.find(x => x.pid === b.id)?.sc || 0) - (cand.find(x => x.pid === a.id)?.sc || 0));
  let warn = null; if (ph) { const s = slotsOf(c.tpl)[slot], r = cropRect(ph.w, ph.h, s, p); if (r.scale > 1.25) warn = h('p', { class: 'note' }, `원본보다 ${r.scale.toFixed(1)}배 확대되어 흐릴 수 있습니다.`); }
  const hints = ph && !ph.credit.trim() ? [...new Set([M.creditFromArticle(st), ...st.photos.map(q => q.credit.trim())])].filter(Boolean).slice(0, 4) : [];
  const pick = h('div', { class: 'pick' }, h('button', { class: 'new', id: 'newphoto', onclick: () => pickFiles(c, slot) }, h('b', {}, '+'), h('span', {}, '새 사진')), list.map(x => { const k = cand.find(q => q.pid === x.id), u = used.get(x.id), b = h('button', { 'data-pid': x.id, draggable: true, 'aria-pressed': String(!!ph && p.pid === x.id), 'aria-label': `${x.name} 넣기`, title: [x.name, x.credit, k?.why].filter(Boolean).join('\n'), onclick: () => { change(() => { place(c, slot, [x.id]); }); if (!x.credit.trim()) focusKey('credit'); } }, thumb(x.id, 220), h('span', {}, h('span', { class: 'tag ' + (!k ? '' : k.conf === '높음' ? 'hi' : k.conf === '낮음' ? 'lo' : '') }, k ? `${k.by} 추천 ${k.conf}` : x.ai || x.desc.trim() ? '관련 근거 없음' : '미분석'), u && h('span', { class: 'mute' }, ` ${u.join(', ')}번`))); b.ondragstart = e => e.dataTransfer.setData('text/x-photo', x.id); return b; }));
  const why = list.map(x => [x, cand.find(q => q.pid === x.id)]).filter(([, k]) => k?.why);
  const quick = ph ? h('div', { class: 'quick' }, h('button', { onclick: () => pickFiles(c, slot) }, '사진 바꾸기'), h('button', { onclick: () => removePhoto(slot) }, '빼기')) : null; // 휴대폰에서는 사진 위 단추가 사진을 가리므로 여기에 둔다
  return [cover ? quick && h('section', { class: 'quickonly' }, quick) : h('section', {}, tplPanel(), n === 2 && h('div', { class: 'row' }, h('div', { class: 'pair', role: 'group', 'aria-label': '고칠 칸' }, [0, 1].map(i => h('button', { class: 'sm', 'aria-pressed': String(slot === i), onclick: () => { slot = i; draw(); } }, i ? '오른쪽 칸' : '왼쪽 칸'))), h('button', { class: 'sm sp', onclick: () => change(() => { c.photos.reverse(); }) }, '좌우 바꾸기')), quick),
    ph ? h('section', {}, h('label', { class: 'f' }, '사진 출처', h('input', { type: 'text', value: ph.credit, 'data-key': 'credit', 'aria-label': '사진 출처', placeholder: '예: 홍길동 기자', oninput: e => change(() => ph.credit = e.target.value, { key: 'cr' + ph.id, render: false }) })), hints.length ? h('div', { class: 'row', id: 'crhints' }, hints.map(v => h('button', { class: 'sm', title: '이 출처 넣기', onclick: () => change(() => ph.credit = v) }, v))) : null, creditBox()) : null,
    h('section', {}, h('h3', {}, ph ? '다른 사진으로 바꾸기' : n === 2 ? `${slot ? '오른쪽' : '왼쪽'} 칸에 넣을 사진` : '넣을 사진'), pick, why.length ? fold('pickwhy', '추천 이유', h('div', { class: 'iss' }, why.map(([x, k]) => h('div', {}, h('span', { class: 'mute' }, `${x.name}: ${k.why}`))))) : null),
    ph ? h('section', {}, h('label', { class: 'f' }, '확대', h('input', { type: 'range', id: 'zoom', min: 1, max: 4, step: 0.01, value: p.zoom, oninput: e => change(() => { p.zoom = +e.target.value; c.photoBy = 'user'; }, { key: 'zoom' + slot, render: false }), onchange: draw })), h('p', { class: 'mute' }, '미리보기에서 사진을 끌면 보이는 자리가 바뀝니다. 확대는 휠이나 두 손가락, 미세 조정은 화살표 키로 합니다.'), warn, h('div', { class: 'row' }, h('button', { class: 'sm', onclick: () => change(() => { p.zoom = 1; p.cx = p.cy = 0.5; }) }, '자르기 처음대로'), h('button', { class: 'sm', onclick: () => removePhoto(slot) }, '사진 빼기'))) : null];
}
/** 출처 표시 방식·대비·잘림. 글자를 치거나 사진을 끄는 동안에도 paint()가 이 칸만 새로 그린다 */
const fitCr = i => { const c = card(); let ok; change(() => { ok = M.fitCredit(st, c, i); c.photoBy = 'user'; }); toast(ok ? '출처 문구를 그대로 두고 모두 보이게 맞췄습니다.' : '가장 작은 글자와 가장 많은 줄로도 다 들어가지 않습니다. 문구를 직접 줄여 주세요.'); };
const creditBox = () => h('div', { id: 'crtools', class: 'stack' }, creditTools());
function creditTools() {
  const c = card(), n = slotsOf(c.tpl).length, p = c.photos[slot]; if (!n || !M.usedPhotos(c).length) return [];
  if (c.hide.credit) return [h('p', { class: 'note' }, '이 카드는 ‘세부 설정’의 레이어에서 사진 출처 표시를 꺼 두었습니다.')];
  const pair = M.creditPair(st, c), once = pair === 'same' && !c.creditEach, all = M.creditLines(st, c), me = all.find(x => x.slot === slot), con = me && creditContrast(st, c).find(x => x.slot === slot), sty = M.creditStyle(p), set = (o, opt) => change(() => { M.setCreditStyle(p, o); c.photoBy = 'user'; }, opt);
  return [
    c.tpl === '2' && h('div', { class: 'stack', id: 'crpair' },
      pair === 'same' ? [h('p', { class: 'mute' }, once ? '두 사진의 출처가 같아 왼쪽 사진에 한 번만 표시합니다.' : '두 사진의 출처가 같지만 각 사진에 따로 표시합니다.'), h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'creach', checked: !!c.creditEach, onchange: e => change(() => { if (e.target.checked) c.creditEach = true; else delete c.creditEach; c.photoBy = 'user'; }) }), '같은 출처도 두 사진에 각각 표시')]
        : pair === 'differ' ? h('p', { class: 'mute' }, '두 사진의 출처가 서로 달라 각 사진에 따로 표시합니다.') : h('p', { class: 'mute' }, '사진과 출처가 있는 칸에만 출처를 표시합니다.'),
      fold('crspec', '두 사진 출처 위치 안내', h('p', { class: 'mute' }, '같은 출처를 한 번만 적는 것은 문구가 반복되지 않게 하는 편집기 기본 방식입니다. 원본 템플릿 PDF의 ‘사진 2장’에는 출처가 없습니다. 지금 위치는 ‘사진 1장’을 본떠 정한 것으로, 확정된 규격이 아닙니다.'))),
    !me ? once && slot === 1 && h('p', { class: 'mute' }, '이 사진의 출처는 왼쪽 사진에 함께 표시됩니다. 모양은 왼쪽 칸에서 바꿀 수 있습니다.') : [
      con?.low ? h('div', { class: 'note', id: 'crlow', title: contrastText(con) }, h('p', {}, `출처 ${con.total}자 중 ${con.low}자가 배경에 묻힙니다.`), h('div', { class: 'row' }, ['shade', 'box', 'ink'].filter(k => k !== sty.aid).map(k => h('button', { class: 'sm', 'data-fix': k, onclick: () => set({ aid: k }) }, { shade: '위쪽 어둡게', box: '글자 뒤 바탕', ink: '검정 글자' }[k])))) : null,
      me.cut ? h('div', { class: 'note err', id: 'crcut' }, `출처가 길어 ${cutText(me)} `, h('button', { class: 'sm', onclick: () => fitCr(slot) }, '잘리지 않게 맞추기')) : null,
      fold('crstyle', '출처 모양·크기', [h('div', { class: 'stack', style: 'gap:4px' }, h('span', { class: 'mute' }, '출처 모양'), h('div', { class: 'tpls two' }, Object.entries(AID).map(([k, v]) => h('button', { class: 'sm', 'data-aid': k, 'aria-pressed': String(sty.aid === k), onclick: () => set({ aid: k }) }, v)))),
      h('div', { class: 'crsize' }, h('label', { class: 'f' }, `출처 글자 크기 (기본 ${T.credit.size})`, h('input', { type: 'range', id: 'crsize', min: T.credit.minSize, max: T.credit.size, step: 0.1, value: sty.size, oninput: e => set({ size: +e.target.value }, { key: 'crs', render: false }), onchange: draw })), h('label', { class: 'f' }, '최대 줄 수', h('select', { id: 'crlines', onchange: e => set({ lines: +e.target.value }) }, Array.from({ length: T.credit.maxLines - T.credit.lines + 1 }, (_, i) => i + T.credit.lines).map(k => h('option', { value: k, selected: k === sty.lines }, k + '줄'))))),
      p.cr ? h('div', {}, h('button', { class: 'sm', id: 'crreset', onclick: () => change(() => { delete p.cr; }) }, '출처를 기본 모양으로')) : null])]].flat(9).filter(Boolean);
}
function layerPanel() { const c = card(), L = c.tpl === 'cover' ? { photo: '배경 사진', gradient: '그라데이션', logo: '흰 로고', text: '글', credit: '사진 출처' } : { bg: '배경색', photo: '사진', logo: '영문 로고', ...(photoOnly(c.tpl) ? {} : { text: '글' }), credit: '사진 출처' }; return h('section', {}, h('h3', {}, '레이어 보이기'), h('p', { class: 'mute' }, '끄면 이 카드의 PNG에서도 빠집니다.'), h('div', { class: 'row', style: 'gap:14px' }, Object.entries(L).map(([k, v]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !c.hide[k], onchange: e => change(() => { if (e.target.checked) delete c.hide[k]; else c.hide[k] = true; }) }), v)))); }
function stagePointer(cv) {
  let g = null; const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; }, hit = (x, y) => slotsOf(card().tpl).findIndex((s, i) => card().photos[i] && x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h);
  const pan = (p, i, dx, dy) => { const ph = assets.images.get(p.pid), s = slotsOf(card().tpl)[i], r = cropRect(ph.width, ph.height, s, p), cl = v => Math.max(0, Math.min(1, v)); if (ph.width - r.sw > 0.5) p.cx = cl(p.cx - dx / r.scale / (ph.width - r.sw)); if (ph.height - r.sh > 0.5) p.cy = cl(p.cy - dy / r.scale / (ph.height - r.sh)); };
  cv.tabIndex = 0; let tx = null, pinch = null; const pts = new Map(); cv.onmousedown = e => { if (tx) e.preventDefault(); };
  const crAt = (x, y) => M.creditLines(st, card()).find(c => c.lines.some(l => x > l.x - 10 && x < l.x + l.width + 10 && y > l.baseline - c.size && y < l.baseline + c.size * 0.4));
  cv.onpointerdown = e => {
    if (e.button) return; const [x, y] = pos(e); pts.set(e.pointerId, [x, y]);
    if (pts.size === 2) { const [a, b] = [...pts.values()], i = g ? g.i : hit((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); tx = g = null; if (i >= 0) { slot = i; cv.setPointerCapture(e.pointerId); lastKey = ''; pinch = { i, d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, z: card().photos[i].zoom }; } return; }
    if (pts.size > 2) return; const t = textAt(x, y), touch = e.pointerType === 'touch';
    if (t) { e.preventDefault(); tx = { ...t, touch, a: t.at, z: t.at }; if (!touch) { showTab('text'); focusKey(t.key, t.at); } cv.setPointerCapture(e.pointerId); return; }
    const i = hit(x, y); if (i < 0) { const k = slotsOf(card().tpl).findIndex(s => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h); if (k < 0) showTab('text'); else { slot = k; tab = 'photo'; draw(); } return; }
    slot = i; g = { x, y, i, moved: false, cr: crAt(x, y) }; cv.focus({ preventScroll: true }); cv.setPointerCapture(e.pointerId);
  };
  cv.onpointermove = e => {
    const [x, y] = pos(e); if (pts.has(e.pointerId)) pts.set(e.pointerId, [x, y]);
    if (pinch) { const [a, b] = [...pts.values()], p = card().photos[pinch.i]; if (b && p) { frame.classList.add('panning'); change(() => { p.zoom = Math.max(1, Math.min(4, Math.round(pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d * 100) / 100)); card().photoBy = 'user'; }, { key: 'pinch' + cur, render: false }); } return; }
    if (tx) { const t = textAt(x, y, tx.key); if (t) { tx.a = Math.min(t.at, tx.at); tx.z = Math.max(t.at, tx.at); if (!tx.touch) focusKey(tx.key, tx.a, tx.z); } return; }
    if (!g) { const t = !!textAt(x, y); cv.classList.toggle('type', t); cv.classList.toggle('grab', !t && hit(x, y) >= 0); return; }
    const p = card().photos[g.i]; if (!g.moved && Math.hypot(x - g.x, y - g.y) < 6) return; frame.classList.add('panning'); change(() => { pan(p, g.i, x - g.x, y - g.y); card().photoBy = 'user'; }, { key: 'pan' + cur, render: false }); g.x = x; g.y = y; g.moved = true;
  };
  cv.onpointerup = cv.onpointercancel = e => {
    pts.delete(e.pointerId); if (pinch) { pinch = null; lastKey = ''; tab = 'photo'; draw(); return; }
    if (tx) { const q = tx; tx = null; if (q.touch && e.type === 'pointerup') { showTab('text'); focusKey(q.key, q.a, q.z); } paintMarks(); return; } if (!g) return; const q = g; g = null; lastKey = ''; tab = 'photo'; draw(); if (!q.moved && q.cr) focusKey('credit', 0, 1e6); };
  cv.ondblclick = e => { const t = textAt(...pos(e)), el = t && keyed(t.key); if (!el) return; const v = el.value; let a = t.at, z = t.at; while (a > 0 && !/\s/.test(v[a - 1])) a--; while (z < v.length && !/\s/.test(v[z])) z++; focusKey(t.key, a, z); };
  cv.addEventListener('wheel', e => { const [x, y] = pos(e), i = hit(x, y); if (i < 0 || tab !== 'photo' && !e.ctrlKey || textAt(x, y)) return; e.preventDefault(); zoomTo(i, card().photos[i].zoom * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.01 : 0.003))); }, { passive: false });
  cv.onkeydown = e => { const d = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key], p = card().photos[slot]; if (d && p) { e.preventDefault(); change(() => { pan(p, slot, ...d); card().photoBy = 'user'; }, { key: 'pan', render: false }); } };
}

/* ───── 화면: 검토·내보내기 ───── */
function viewExport() {
  if (!st.cards.length) return viewCards();
  const v = verifyAll(st), jump = i => h('button', { class: 'link sm sp', onclick: () => { cur = i; go('cards'); } }, '카드 보기'), iss = (l, c) => l.map(x => h('div', {}, h('span', { class: 'tag ' + c }, c === 'lo' ? '확인' : c ? '오류' : '참고'), h('span', {}, x.m), x.card != null && jump(x.card)));
  const cols = ['#cf0f45', '#1f5fae', '#2b7a3f', '#9a5b00', '#7a3fa0', '#0b7a7a'];
  const trace = h('div', { class: 'trace' }, st.blocks.map(b => { if (!M.FLOW.has(b.type)) return h('p', { class: 'om' }, `[${M.TYPES[b.type]}] ${b.text}`); const ss = st.cards.flatMap((c, i) => c.segs.filter(s => s.b === b.id).map(s => ({ ...s, i }))).sort((a, z) => a.s - z.s), o = []; let at = 0; const miss = (s, e) => e > s && o.push(h('span', { class: 'miss' }, b.text.slice(s, e))); for (const s of ss) { miss(at, s.s); o.push(h('span', { class: 'pc', style: `border-color:${cols[s.i % 6]}`, onclick: () => { cur = s.i; go('cards'); } }, h('sup', { style: `color:${cols[s.i % 6]}` }, s.i + 1), b.text.slice(s.s, s.e))); at = Math.max(at, s.e); } miss(at, b.text.length); return h('p', { style: b.type === 'heading' || b.type === 'question' ? 'font-weight:600' : '' }, o); }));
  const n = v.errors.length + v.warns.length, step = t => h('li', {}, t);
  return h('div', { class: 'export' }, h('section', {}, h('h2', {}, n || !v.same ? `내보내기 전에 확인할 것 ${n + (v.same ? 0 : 1)}건` : '바로 내보낼 수 있습니다'),
      h('p', { class: 'note ' + (v.same ? 'ok' : 'err') }, v.same ? `카드에 놓인 글 ${v.drawnLen.toLocaleString()}자가 가져온 원문과 순서까지 같습니다(공백${v.fake ? '과 따옴표 모양' : ''} 제외).` : `카드의 글이 가져온 원문과 다릅니다. 원문 ${v.srcLen.toLocaleString()}자, 카드 ${v.drawnLen.toLocaleString()}자. 처음 달라지는 곳: 원문 “${v.diff[0]}” / 카드 “${v.diff[1]}”`), n ? h('div', { class: 'iss' }, iss(v.errors, 'lo bad'), iss(v.warns, 'lo')) : null),
    h('div', { class: 'ways' }, h('section', { class: 'way' }, h('h2', {}, `PNG 이미지 ${st.cards.length}장`), h('p', { class: 'mute' }, '올리거나 전달할 완성본입니다. 1500×2000, 번호순 파일명으로 저장합니다.'), h('div', { class: 'row' }, h('button', { class: 'main', disabled: !fontsOk, onclick: () => exportAll('zip') }, 'ZIP으로 모두 내보내기'), h('button', { disabled: !fontsOk, onclick: () => exportAll('files') }, 'PNG 낱장으로 받기'))),
      h('section', { class: 'way' }, h('h2', {}, 'Figma에서 고칠 파일'), h('p', { class: 'mute' }, '글, 사진, 출처, 로고가 따로 들어 있어 Figma에서 하나씩 고칠 수 있습니다. 기사와 사진이 담기며, 파일로만 저장하고 어디에도 보내지 않습니다.'), h('div', { class: 'row' }, h('button', { disabled: !fontsOk, onclick: () => exportAll('figma') }, 'Figma용으로 내보내기')))),
    h('p', { id: 'progress', role: 'status' }),
    h('section', {}, fold('figma', 'Figma로 가져오는 방법과 달라지는 점', [h('ol', {}, [step('받은 ZIP의 압축을 풀고, Figma 데스크톱 앱에서 카드뉴스 템플릿을 복제한 사본을 엽니다. 사본에서 하면 쓰던 텍스트 스타일과 색이 연결됩니다(새 파일도 됩니다). 고신고딕(GoshinGothic) 글꼴이 설치되어 있어야 합니다.'), step('Figma 메뉴에서 플러그인(Plugins) > 개발(Development) > 매니페스트에서 플러그인 가져오기(Import plugin from manifest…)를 누르고 ‘플러그인/manifest.json’을 고릅니다. 처음 한 번만 하면 됩니다.'), step('플러그인 > 개발 > ‘고대신문 카드뉴스 가져오기’를 실행하고 ‘카드뉴스_Figma.json’을 고릅니다.'), step('줄바꿈이나 글자가 달라진 카드가 있으면 창에 나옵니다. 그 카드는 PNG와 나란히 놓고 확인하세요.')]),
        h('p', {}, h('b', {}, '그대로 옮기는 것: '), '카드 크기와 위치, 문단별 글과 서식·강조, 사진 전체와 자른 위치, 출처, 그라데이션, 벡터 로고. 값이 같은 텍스트 스타일과 색은 연결합니다.'), h('p', {}, h('b', {}, '달라질 수 있는 것: '), '본문 줄바꿈은 Figma가 다시 계산합니다. 직접 교체한 로고는 이미지로 들어가고, 사진은 긴 변 4096px 이하로 저장됩니다. 꺼 둔 레이어와 빈 사진 칸은 넣지 않습니다.'), h('p', {}, h('b', {}, '옮기지 못하는 것: '), '원문 대조와 실행 취소 기록. Figma에서 고친 내용은 이 편집기로 돌아오지 않으니 ‘작업 저장’ 파일도 보관하세요.'), h('p', { class: 'mute' }, '플러그인을 쓸 수 없으면 ZIP의 SVG 파일을 Figma에 끌어다 놓으세요. 글이 줄마다 나뉠 수 있습니다.')]),
      v.infos.length ? fold('infos', `카드에 넣지 않은 글과 참고 ${v.infos.length}건`, h('div', { class: 'iss' }, iss(v.infos, ''))) : null,
      st.photos.length ? fold('reasons', '사진 배치 이유', h('div', { class: 'iss' }, A.photoReport(st).map((r, i) => h('div', {}, h('span', { class: 'tag' }, r.at.length ? r.at.map(x => x + 1 + '번').join(', ') : '안 씀'), h('span', {}, `${st.photos[i].name}: ${r.m}`))))) : null,
      fold('trace', '카드별 원문 범위', [h('p', { class: 'mute' }, '번호는 카드 순서입니다. 누르면 해당 카드로 이동합니다. 어느 카드에도 없는 글은 붉은 바탕으로 보입니다.'), trace], !v.same)));
}
export async function makeAll(onStep, s = st) { const r = []; for (const [i, c] of s.cards.entries()) { onStep?.(i); const p = await toPng(s, c); r.push({ ...p, name: `${String(i + 1).padStart(2, '0')}_${TPL_NAME[c.tpl]}.png` }); await new Promise(q => setTimeout(q)); } return r; }
async function exportAll(mode) {
  if (!await loadFonts()) return; const v = verifyAll(st);
  if (v.errors.length || v.warns.length || !v.same) { const go = await dialog('내보내기 전에 확인하세요', h('div', { class: 'stack' }, !v.same && h('p', { class: 'note err' }, '카드의 글이 가져온 원문과 완전히 같지 않습니다.'), h('ul', {}, [...v.errors, ...v.warns].slice(0, 14).map(x => h('li', {}, x.m))), v.errors.length + v.warns.length > 14 && h('p', { class: 'mute' }, `그 밖에 ${v.errors.length + v.warns.length - 14}건`)), [['돌아가서 고치기', false, true], ['확인했고 그대로 내보내기', true]]); if (!go) return; }
  const pr = $('#progress');
  try {
    if (mode === 'figma') { const r = await figmaZip(st, i => pr.textContent = `${i + 1} / ${st.cards.length}장 옮기는 중…`); S.download(r.blob, `${(st.name || '카드뉴스').replace(/[\\/:*?"<>|]/g, '_')}_Figma.zip`); folds.set('figma', true); const f = $('[data-fold=figma]'); if (f) f.open = true; pr.textContent = `카드 ${r.cards}장, 요소 ${r.layers}개를 Figma용으로 내보냈습니다. 아래 순서대로 가져오세요.`; return; }
    const r = await makeAll(i => pr.textContent = `${i + 1} / ${st.cards.length}장 만드는 중…`), bad = r.filter(x => x.diff || x.width !== W || x.height !== H), base = (st.name || '카드뉴스').replace(/[\\/:*?"<>|]/g, '_');
    if (bad.length) { pr.textContent = `저장을 멈췄습니다. 미리보기와 다른 PNG가 있습니다: ${bad.map(x => x.name).join(', ')}`; return; }
    if (mode === 'zip') { const files = []; for (const x of r) files.push({ name: x.name, data: new Uint8Array(await x.blob.arrayBuffer()) }); S.download(writeZip(files), `${base}_카드뉴스.zip`); } else for (const x of r) { S.download(x.blob, x.name); await new Promise(q => setTimeout(q, 350)); }
    pr.textContent = `${r.length}장을 내보냈습니다. 모두 1500×2000이며 미리보기와 픽셀이 같습니다.` + (mode === 'files' ? ' 일부만 받아졌다면 브라우저의 여러 파일 다운로드 허용을 확인하세요.' : '');
  } catch (e) { pr.textContent = `내보내지 못했습니다: ${e.message}`; }
}

/* ───── 디자인 ───── */
function designDialog() {
  const d = st.design, color = (k, l) => h('label', { class: 'f' }, l, h('input', { type: 'color', value: d[k], oninput: e => change(() => d[k] = e.target.value, { key: 'd' + k, render: false }) })), lg = (k, l, cur) => h('div', { class: 'row' }, h('span', {}, l), h('span', { class: 'mute' }, cur), h('span', { class: 'sp' }), h('button', { class: 'sm', onclick: () => { $('#f-logo').dataset.k = k; $('#f-logo').click(); } }, '파일로 교체'), h('button', { class: 'sm', onclick: () => { blobs.delete('logo-' + k); assets[k + 'Custom'] = null; touched(); paint(); $('#dlg').close(); designDialog(); } }, '기본으로'));
  dialog('디자인', h('div', { class: 'stack' }, h('div', { class: 'row', style: 'gap:24px' }, color('bg', '내지 배경'), color('ink', '본문'), color('logo', '내지 로고'), color('pink', '표지 그라데이션')), h('label', { class: 'f' }, '표지 그라데이션 시작 높이', h('input', { type: 'range', min: 0, max: 1500, value: d.gradY, oninput: e => change(() => d.gradY = +e.target.value, { key: 'gy', render: false }) })), h('label', { class: 'f' }, '표지 그라데이션 세기', h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: d.gradAlpha, oninput: e => change(() => d.gradAlpha = +e.target.value, { key: 'ga', render: false }) })), lg('ku', '표지 로고', assets.kuCustom ? '교체한 파일' : assets.ku ? '고대신문 심볼(심볼_monoB_RGB.png)' : '파일 없음: 넣어 주세요'), lg('word', '내지 영문 로고', assets.wordCustom ? '교체한 파일' : assets.word ? '정식 로고(타이포(한줄)_monoB_RGB.png)' : '파일 없음: 넣어 주세요'), h('p', { class: 'mute' }, '투명 배경 SVG나 PNG를 쓰세요. 표지에서는 흰색, 내지에서는 위의 ‘내지 로고’ 색으로 칠해집니다.')), [['시안 값으로 되돌리기', 'reset'], ['닫기', null, true]]).then(r => { if (r === 'reset') change(() => st.design = M.newState().design); });
}

/* ───── 그리기 ───── */
let thumbT;
const fillRange = e => e.style.setProperty('--p', (e.value - e.min) / (e.max - e.min) * 100 + '%'), fillRanges = () => document.querySelectorAll('input[type=range]').forEach(fillRange);
function paint() {
  if (view !== 'cards' || !st.cards.length || !stage) return; const c = card(), { over } = renderCard(st, c, stage, { guides: true }), is = inspect(st, c), miss = M.usedPhotos(c).findIndex(p => !st.photos.find(q => q.id === p.pid)?.credit.trim()), fix = [];
  const say = (m, label, fn, bad = true) => fix.push(h('div', { class: bad ? 'bad' : '' }, h('span', {}, m), label && h('button', { class: 'sm', onclick: fn }, label)));
  const toCredit = i => { slot = i; tab = 'photo'; draw(); };
  if (over) c.tpl === 'cover' ? say('표지 글이 영역을 넘칩니다. 글이나 줄바꿈을 줄여 주세요.') : say(`붉은 선 아래로 ${over}줄이 넘칩니다.`, '다음 카드로 넘기기', pushOver);
  for (const x of is) { const i = /^오른쪽/.test(x.m) ? 1 : 0; if (over && x.t !== 'creditcut' && x.t !== 'contrast') continue; x.t === 'creditcut' ? say(`${c.tpl === '2' ? (i ? '오른쪽 ' : '왼쪽 ') : ''}사진 출처가 길어 잘립니다.`, '모두 보이게', () => fitCr(i)) : x.t === 'contrast' ? say(`${c.tpl === '2' ? (i ? '오른쪽 ' : '왼쪽 ') : ''}사진 출처가 배경에 묻힙니다.`, '보완하기', () => toCredit(i)) : say(x.m); }
  if (miss >= 0 && !c.hide.credit) say(`${c.tpl === '2' ? (c.photos[1]?.pid === M.usedPhotos(c)[miss].pid ? '오른쪽 ' : '왼쪽 ') : ''}사진 출처가 비어 있습니다.`, '출처 입력', () => { toCredit(c.photos.findIndex(p => p === M.usedPhotos(c)[miss])); focusKey('credit'); });
  $('#stagemsg').replaceChildren(...fix); const z = $('#zoom'); if (z && c.photos[slot] && document.activeElement !== z) z.value = c.photos[slot].zoom;
  fillRanges(); const cb = $('#crtools'); if (cb && document.activeElement?.id !== 'crsize') cb.replaceChildren(...creditTools()); paintMarks(); clearTimeout(thumbT); thumbT = setTimeout(paintThumbs, 120);
}
let tmp;
function paintThumbs() { tmp ||= workCanvas(); [...(thumbsEl?.children || [])].forEach((el, i) => { const c = st.cards[i]; if (!c) return; const { over } = renderCard(st, c, tmp, { guides: true }), x = el.firstChild.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(tmp, 0, 0, 300, 400); minicards.set(c.id, el.firstChild); const n = c.tpl !== 'cover' && M.usedPhotos(c).some(p => !st.photos.find(q => q.id === p.pid)?.credit.trim()); el.querySelector('i').textContent = over ? '넘침' : (k => k ? { overlap: '겹침', clip: '잘림', creditcut: '출처 잘림', contrast: '출처 흐림', logo: '로고 흐림' }[k.t] : '')(inspect(st, c).find(x => x.t !== 'glyph')) || (n ? '출처 없음' : ''); }); }
function draw() {
  const main = $('#view'), keep = ['.insp', '.thumbs', '.source>section', '.source>section+section', '.source'].map(s => main.querySelector(s)?.scrollTop), top = main.scrollTop, was = main.dataset.v, ac = document.activeElement, at = main.contains(ac) && ac.dataset?.key ? [ac.dataset.key, ac.selectionStart, ac.selectionEnd] : null, id = main.contains(ac) && ac.id;
  $('#lib').setAttribute('aria-pressed', String(view === 'library')); document.querySelectorAll('nav [data-view]').forEach(b => b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  main.replaceChildren(...[{ source: viewSource, cards: viewCards, export: viewExport, library: lib.view }[view]()].flat()); main.dataset.v = view;
  if (was === view) { main.scrollTop = top; ['.insp', '.thumbs', '.source>section', '.source>section+section', '.source'].forEach((s, i) => { const e = main.querySelector(s); if (e && keep[i]) e.scrollTop = keep[i]; }); const e = at ? keyed(at[0]) : id && document.getElementById(id); if (e) { e.focus({ preventScroll: true }); if (at && at[1] != null && e.setSelectionRange) try { e.setSelectionRange(at[1], at[2]); } catch {} } } else main.scrollTop = 0;
  if (view === 'cards') thumbsEl?.children[cur]?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); paint();
}
const go = v => { view = v; draw(); };

async function loadFonts() {
  try { const r = await Promise.all(FONTS.map(f => document.fonts.load(fontOf(f.weight, 46), '가A1'))); fontsOk = r.every(x => x.length); } catch { fontsOk = false; }
  if (!fontsOk) banner('고신고딕을 불러오지 못했습니다. 줄바꿈이 달라질 수 있어 카드 만들기와 내보내기를 막았습니다. assets/fonts 폴더와 주소를 확인해 주세요.'); else clearMetrics(); return fontsOk;
}
const logo = async n => { const i = new Image(); i.src = new URL(`../assets/logo/${n}`, import.meta.url); await i.decode(); return i; };
async function init() {
  document.querySelectorAll('nav [data-view]').forEach(b => b.onclick = () => go(b.dataset.view));
  $('#undo').onclick = () => step(undo, redo); $('#redo').onclick = () => step(redo, undo); $('#design').onclick = designDialog;
  $('#save').onclick = async () => { const d = snapshot(); S.download(await S.toFile(d.state, new Map(d.blobs)), `${(st.name || '카드뉴스').replace(/[\\/:*?"<>|]/g, '_')}_작업.zip`); try { if (await lib.keep()) toast('작업 파일을 받고 보관함에도 넣었습니다.', ['보관함 보기', openLib]); if (view === 'library') draw(); } catch (e) { banner('파일은 받았지만 보관함에는 넣지 못했습니다: ' + (e?.message || e)); } }; $('#lib').onclick = $('#lib2').onclick = openLib; $('#open').onclick = () => $('#f-project').click();
  const file = (id, fn) => $(id).onchange = async e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) await fn(f); };
  file('#f-doc', f => importDoc(f[0])); file('#f-photo', f => addPhotos(f, $('#f-photo')._at));
  file('#f-project', async f => { try { const d = await S.fromFile(f[0]); if ((st.blocks.length || st.photos.length) && !await ask('작업 열기', '지금 작업이 파일의 내용으로 바뀝니다. 지금 작업은 보관함에 넣어 둡니다.', '열기')) return; if (!await lib.keepFirst()) return; await restore({ state: d.state, blobs: [...d.blobs] }); } catch (e) { banner('작업 파일을 열지 못했습니다: ' + e.message); } });
  file('#f-library', f => lib.importFiles(f).catch(e => banner('가져오지 못했습니다: ' + e.message)));
  file('#f-logo', async f => { const k = $('#f-logo').dataset.k; try { assets[k + 'Custom'] = await decode(f[0]); blobs.set('logo-' + k, f[0]); touched(); paint(); $('#dlg').close(); toast('로고를 바꿨습니다.'); } catch { toast('로고 파일을 열 수 없습니다.'); } });
  addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); e.shiftKey ? step(redo, undo) : step(undo, redo); } });
  addEventListener('click', e => document.querySelectorAll('.menu[open]').forEach(m => { if (!m.contains(e.target) || e.target.closest('.menu button')) m.open = false; }));
  addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.menu[open]').forEach(m => { m.open = false; m.firstElementChild.focus(); }); });
  document.addEventListener('input', e => { if (e.target.type === 'range') fillRange(e.target); });
  // 휴대폰 글자판이 올라오면 남은 높이에 맞춘다. 두 손가락으로 화면을 키운 동안에는 건드리지 않는다
  const vv = window.visualViewport, fit = () => { if (vv.scale > 1.05) return; const kb = innerWidth <= 680 && document.documentElement.clientHeight - vv.height > 150; document.body.classList.toggle('kb', kb); if (kb) { document.body.style.setProperty('--vvh', vv.height + 'px'); scrollTo(0, 0); requestAnimationFrame(() => { const t = document.activeElement; if (t?.dataset?.key) t.scrollIntoView({ block: 'nearest' }); }); } else document.body.style.removeProperty('--vvh'); };
  if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', () => { if (document.body.classList.contains('kb') && vv.scale <= 1.05) scrollTo(0, 0); }); }
  ['selectionchange', 'keyup', 'focusin', 'focusout'].forEach(n => document.addEventListener(n, () => requestAnimationFrame(paintMarks)));
  addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])].filter(x => x.type.startsWith('image/')); if (!f.length || $('#dlg').open) return; if (view === 'cards' && st.cards.length) { e.preventDefault(); addPhotos(f, { id: card().id, slot }); } else if (view === 'source') { e.preventDefault(); addPhotos(f); } });
  addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => e.preventDefault()); addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
  $('#undo').disabled = $('#redo').disabled = true;
  await loadFonts(); const gone = []; for (const [k, f, n] of [['ku', 'ku-mark.png', '표지 로고'], ['word', 'wordmark.png', '내지 영문 로고']]) try { assets[k] = await logo(f); } catch { gone.push(`${n}(assets/logo/${f})`); } if (gone.length) banner(`${gone.join(', ')} 파일을 불러오지 못했습니다. 로고 없이 그려지니 ‘더보기 > 디자인 설정’에서 파일을 넣어 주세요.`);
  let old = null; try { old = await S.autoload(); } catch {} if (old?.state?.v === 1 && (old.state.blocks.length || old.state.photos.length)) { try { await restore(old, old.link); toast('이 브라우저에 저장된 작업을 불러왔습니다.'); } catch { draw(); } } else draw();
  document.documentElement.dataset.ready = '1';
}
// 테스트가 실제 앱 상태를 읽고 조작하는 통로
window.cardnews = { get state() { return st; }, set state(v) { st = v; draw(); }, get cur() { return cur; }, set cur(v) { cur = v; draw(); }, M, A, AI, assets, T, renderCard, toPng, makeAll, parseDocument, writeZip, change, build, go, lib, openLib, get link() { return link; }, addPhotos, verifyAll, inspect, boxes, creditContrast, S, figma: { figmaZip, figmaData, scene, toSvg } };
init();
