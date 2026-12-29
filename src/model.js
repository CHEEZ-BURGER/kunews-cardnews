// 원고 모델: 블록(원문 문단) ← 카드 세그먼트(블록 안 [s,e) 범위). 카드가 글을 복사해 갖지 않으므로 원문 추적이 가능하다.
import { T, slotsOf, AID, capOf, photoOnly, bleeds } from './template.js';
import { layout, balanceTitle, smart, fakeCount } from './text.js';
export { smart };

let seq = 0; export const uid = p => p + Date.now().toString(36) + (seq++).toString(36);
export const TYPES = { title: '제목', subtitle: '부제', heading: '소제목', body: '본문', question: '질문', answer: '답변', omit: '카드에 넣지 않음' };
export const FLOW = new Set(['heading', 'body', 'question', 'answer']);
export const newState = () => ({ v: 1, name: '', notes: [], blocks: [], marks: [], photos: [], cards: [], subOptions: [], mergeShort: true, design: { bg: T.bg, ink: T.ink, pink: T.pink, logo: T.logo, rev: 2, gradY: T.grad.y0, gradAlpha: T.grad.alpha }, analysis: { local: false, ai: false } });
const strip = s => s.replace(/\s+/g, '');

/* ───── 문단 분류 ───── */
const META = [
  [/^\s*\d+(\.\d+)?\s*매(\s*\(.*\))?\s*$/, '원고 분량 표기'],
  [/^\s*\(?\s*공백\s*(포함|제외).*자\)?\s*$/, '원고 분량 표기'],
  [/^\s*글\s*[|ㅣ│·=:／/]\s*.+/, '글 크레딧(기본 제외)'],
  [/^\s*(사진|그래픽|인포그래픽|일러스트|삽화)\s*[|ㅣ│·=:／/]\s*.+/, '사진 크레딧(사진 출처로 사용)'],
  [/^\s*[가-힣]{2,4}(·[가-힣]{2,4})*\s*(수습|인턴|선임)?기자\s*[\w.+-]*@?[\w.-]*\s*$/, '글 크레딧(기본 제외)'],
  [/^\s*https?:\/\/\S+\s*$/, '링크'],
  [/홈페이지에서 (읽|보|확인)/, '홈페이지 안내 문구']];
const isQ = t => /^\s*(Q\s*[.:)\d]|문\s*[.:)]|[-–—―─]\s*\S)/.test(t), isA = t => /^\s*(A\s*[.:)\d]|답\s*[.:)])/.test(t);
const endsSentence = t => /[.?!。][”"’')\]]*\s*$/.test(t);

export function classify(paragraphs) {
  const ps = paragraphs.map(p => ({ ...p, text: p.text.replace(/\u00A0/g, ' ') })).filter(p => p.text.trim());
  const blocks = ps.map(p => ({ id: uid('b'), type: 'body', text: smart(p.text.trim()), orig: p.text.trim(), why: '', bold: !!p.bold, size: p.size || 0 }));
  for (const b of blocks) for (const [re, why] of META) if (re.test(b.text) && b.text.length < 90) { b.type = 'omit'; b.why = why; break; }
  const live = blocks.filter(b => b.type !== 'omit'); if (!live.length) return blocks;
  const short = b => b.text.length <= 60 && !endsSentence(b.text);
  let i = 0;
  if (live[0].text.length <= 90 && !endsSentence(live[0].text) || live.length > 1 && live[0].size > live[1].size) { live[0].type = 'title'; i = 1; }
  while (i && i < live.length && short(live[i]) && !isQ(live[i].text)) { live[i].type = 'subtitle'; i++; if (i > 8) break; }
  // 문서 전체가 짧은 줄뿐이면 부제로 몰지 않는다
  if (i >= live.length) for (const b of live.slice(2)) b.type = 'body';
  let interview = false;
  for (; i < live.length; i++) {
    const b = live[i], next = live[i + 1], after = live[i + 2];
    if (isQ(b.text)) { b.type = 'question'; interview = true; continue; }
    if (isA(b.text)) { b.type = 'answer'; continue; }
    // 앞이 긴 문단이고 짧은 줄이 딱 둘 이어진 뒤 긴 문단이 오면 두 줄짜리 소제목이다
    if (short(b) && next && short(next) && !isQ(next.text) && !isA(next.text) && after && !short(after) && !isQ(after.text) && !isA(after.text) && i && !short(live[i - 1])) { b.type = next.type = 'heading'; next.cont = true; interview = false; i++; continue; }
    if (short(b) && next && (!short(next) || isQ(next.text))) { // 짧은 줄이 이어지면 소제목이 아니라 본문으로 본다
      b.type = 'heading'; interview = false; continue; }
    b.type = interview ? 'answer' : 'body';
  }
  return blocks;
}
export function fromPlainText(t) { return t.replace(/\r\n?/g, '\n').split('\n').map(text => ({ text, size: 0, bold: false, inTable: false })); }
export const creditFromArticle = st => { const b = st.blocks.find(b => /^\s*사진\s*[|ㅣ│·=:／/]/.test(b.text)); return b ? b.text.replace(/^\s*사진\s*[|ㅣ│·=:／/]\s*/, '').replace(/\s+[\w.+-]+@[\w.-]*\s*$/, '').trim() : ''; };

/* ───── 조회 ───── */
export const block = (st, id) => st.blocks.find(b => b.id === id);
export const flowBlocks = st => st.blocks.filter(b => FLOW.has(b.type) && b.text);
export const weightFn = (st, b) => {
  if (b.type === 'heading' || b.type === 'question') return () => T.text.strong;
  const ms = st.marks.filter(m => m.on && m.b === b.id); return i => ms.some(m => i >= m.s && i < m.e) ? T.text.strong : T.text.regular;
};
export const segLines = (st, seg) => { const b = block(st, seg.b); return b ? layout(b.text, seg.s, seg.e, { size: T.text.size, ls: T.text.ls, width: T.text.w, weightAt: weightFn(st, b), justify: b.type !== 'heading' && b.type !== 'question' }) : []; };
const isHead = b => b.type === 'heading' || b.type === 'question';
const gapBetween = (p, b) => b.type === 'heading' ? (b.cont && p.type === 'heading' ? T.text.lh : T.gapBeforeHead) : isHead(p) ? (p.type === 'question' ? T.text.lh + 6 : T.gapHeadBody) : T.gapPara;
export const baseTop = c => T.textTop[c.tpl] ?? T.textTop.X;
export const textTop = c => c.textY ?? baseTop(c);

/** 카드 본문의 줄 위치 계산(렌더러·넘침 검사 공용) */
export function cardLines(st, card) {
  let y = textTop(card) + capOf(T.text.size), prev = null; const out = [];
  for (const [k, sg] of card.segs.entries()) {
    const b = block(st, sg.b); if (!b) continue; const ls = segLines(st, sg); if (!ls.length) continue;
    if (prev) y += gapBetween(prev, b);
    ls.forEach((l, i) => { if (i) y += T.text.lh; out.push({ ...l, seg: k, b: b.id, baseline: Math.round(y) }); });
    prev = b;
  }
  return out;
}
export const overflowOf = (st, card) => { const l = cardLines(st, card); return l.filter(x => x.baseline > T.maxBaseline).length; };
const roomFor = (st, card, b) => { // 이 카드에 b를 몇 줄 더 넣을 수 있나
  const l = cardLines(st, card), last = l[l.length - 1], first = last ? last.baseline + gapBetween(block(st, card.segs.at(-1).b), b) : textTop(card) + capOf(T.text.size);
  return Math.max(0, Math.floor((T.maxBaseline - first + 0.5) / T.text.lh) + 1);
};

/* ───── 분할 ───── */
export function sentenceEnds(t) { // 인용문 안쪽은 제외
  const r = []; let depth = 0;
  for (let i = 0; i < t.length; i++) { const c = t[i]; if ('“‘「『('.includes(c)) depth++; else if ('”’」』)'.includes(c)) depth = Math.max(0, depth - 1); else if ('.?!。'.includes(c) && !depth) { let j = i + 1; while (j < t.length && '”’"\')'.includes(t[j])) j++; if (j < t.length && /\s/.test(t[j])) { while (j < t.length && /\s/.test(t[j])) j++; r.push(j); } } }
  return r;
}
/** 문단 [s,e)에서 첫 카드에 들어갈 끝 위치. rows=첫 카드 여유 줄, full=다음 카드들의 줄 수 */
function cutPoint(st, b, s, e, rows, full) {
  const lines = segLines(st, { b: b.id, s, e }); if (lines.length <= rows) return e; if (rows < 1) return s;
  const hard = lines[rows - 1].e, need = 1 + Math.ceil((lines.length - rows) / full), ideal = s + (e - s) * Math.min(1, rows / (rows + (need - 1) * full));
  const fits = p => segLines(st, { b: b.id, s: p, e }).length <= (need - 1) * full;
  const c = sentenceEnds(b.text).filter(p => p > s && p <= hard && (p - s) >= (hard - s) * 0.35);
  const ok = c.filter(fits); // 문장 끝에서 나누되 카드 수가 늘지 않는 지점을 우선
  const pick = ok.length ? ok : c.filter(p => p - s >= (hard - s) * 0.6);
  if (pick.length) return pick.reduce((a, p) => Math.abs(p - ideal) < Math.abs(a - ideal) ? p : a);
  if (lines.length - rows === 1 && rows > 2) return lines[rows - 2].e; // 마지막 한 줄만 넘어가는 것 방지
  return hard;
}
export const newCard = (tpl = 'X') => ({ id: uid('c'), tpl, segs: [], photos: [null, null], textY: null, hide: {} });

export function flow(st, blocks) {
  const cards = []; let cur = null; const open = () => { cur = newCard(); cards.push(cur); };
  const full = roomFor(st, newCard(), { type: 'body' });
  for (const b of blocks) {
    const len = b.text.length, prev = cur && block(st, cur.segs.at(-1).b);
    if (isHead(b)) { if (!cur || !(prev.type === 'heading' && (b.type === 'question' || b.cont))) open(); } // 한 장에 다 안 들어가는 긴 질문은 아래에서 본문처럼 이어 붙인다
    else if (!cur || !isHead(prev)) { // 앞 문단이 이미 있는 카드: 통째로 들어갈 때만 합친다
      const need = segLines(st, { b: b.id, s: 0, e: len }).length;
      if (!(cur && st.mergeShort && need <= roomFor(st, cur, b))) open();
    }
    let s = 0, guard = 0;
    while (s < len && guard++ < 500) { const rows = cur.segs.length ? roomFor(st, cur, b) : full, e = cutPoint(st, b, s, len, rows, full); if (e > s) cur.segs.push({ b: b.id, s, e }); if (e <= s && !cur.segs.length) throw new Error('카드에 글이 들어가지 않습니다'); s = e; if (s < len) open(); }
  }
  return cards;
}
export function compose(st) {
  const title = st.blocks.find(b => b.type === 'title'), old = st.cards.find(c => c.tpl === 'cover'), cover = newCard('cover');
  cover.title = old?.title ?? (title ? balanceTitle(title.text, titleOpt()) : ''); cover.sub = old?.sub ?? '';
  if (old) { cover.photos = old.photos; cover.hide = old.hide; cover.photoBy = old.photoBy; }
  // 글이 없는 사진 카드는 바로 앞에 있던 글 뒤로 되돌려 놓는다
  const solo = []; let tail = null; for (const c of st.cards) { if (photoOnly(c.tpl)) solo.push([c, tail]); else if (c.segs.length) tail = c.segs.at(-1); }
  const mine = st.cards.filter(c => c.tpl !== 'cover' && !photoOnly(c.tpl) && c.photoBy === 'user'); st.cards = [cover, ...flow(st, flowBlocks(st))];
  // 사용자가 직접 정한 사진 구성(크롭 포함)은 같은 글이 가장 많이 놓인 새 카드로 옮긴다
  const lost = [], share = (a, b) => a.segs.reduce((n, x) => n + b.segs.reduce((k, y) => k + (x.b === y.b ? Math.max(0, Math.min(x.e, y.e) - Math.max(x.s, y.s)) : 0), 0), 0);
  for (const o of mine) { let best = null, top = 0; for (const c of st.cards.slice(1)) { const n = c.photoBy === 'user' ? 0 : share(o, c); if (n > top) { top = n; best = c; } } if (best) { best.tpl = o.tpl; best.photos = o.photos; best.photoBy = 'user'; if (o.hide.photo) best.hide.photo = true; if (o.hide.credit) best.hide.credit = true; if (o.creditEach) best.creditEach = true; } else if (o.photos.some(Boolean)) lost.push(o); }
  for (const [c, g] of solo.reverse()) { const k = g ? st.cards.findIndex(q => q.segs.some(x => x.b === g.b && x.s < g.e && x.e >= g.e)) : 0; st.cards.splice(k < 0 ? st.cards.length : k + 1, 0, c); }
  return lost.length;
}
export const titleOpt = () => ({ size: T.title.size, ls: T.title.ls, width: T.title.w, weightAt: () => T.title.weight });

/* ───── 편집 ───── */
const splice = (a, b) => { let p = 0; const m = Math.min(a.length, b.length); while (p < m && a[p] === b[p]) p++; let q = 0; while (q < m - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++; return { p, del: a.length - p - q, ins: b.length - p - q }; };
/** 문단의 [s,e)를 text로 바꾼다. 카드 범위·강조가 함께 이동하며, 카드들이 문단을 빈틈없이 덮는 상태가 유지된다. */
export function editRange(st, id, s, e, text) {
  const b = block(st, id); if (!b) return; const old = b.text.slice(s, e); if (old === text) return;
  const { p: q, del, ins } = splice(old, text), p = s + q, end = p + del, d = ins - del, len = b.text.length, toPrev = p === e && p > s;
  const map = x => x === 0 ? 0 : x === len ? len + d : x < p ? x : x > end ? x + d : del ? (x === p ? p : x === end ? end + d : p + ins) : toPrev ? x + d : x;
  b.text = b.text.slice(0, p) + text.slice(q, q + ins) + b.text.slice(end);
  for (const m of st.marks) if (m.b === id) { m.s = m.s < p ? m.s : m.s >= end ? m.s + d : p + ins; m.e = m.e <= p ? m.e : m.e >= end ? m.e + d : p; }
  st.marks = st.marks.filter(m => m.e > m.s);
  for (const c of st.cards) { for (const g of c.segs) if (g.b === id) { g.s = map(g.s); g.e = map(g.e); } c.segs = c.segs.filter(g => g.b !== id || g.e > g.s); }
}
export const editBlock = (st, id, text) => { const b = block(st, id); if (b) editRange(st, id, 0, b.text.length, text); };
/** 넘치는 줄을 다음 카드로 보낸다. 다음 카드도 넘치면 이어서 처리 */
export function pushOverflow(st, idx) {
  let moved = 0;
  for (let i = idx, g = 0; i < st.cards.length && g < 200; i++, g++) {
    const c = st.cards[i]; if (c.tpl === 'cover') continue; const over = cardLines(st, c).filter(l => l.baseline > T.maxBaseline); if (!over.length) break;
    const f = over[0]; let k = f.seg, at = f.s;
    if (at <= c.segs[k].s) { at = c.segs[k].s; while (k > 0 && isHead(block(st, c.segs[k - 1].b))) { k--; at = c.segs[k].s; } }
    if (k === 0 && at <= c.segs[0].s) break;
    splitCard(st, i, k, at); moved++;
    const tail = st.cards[i + 1], nx = st.cards[i + 2], a = tail.segs.at(-1);
    if (nx && nx.segs[0] && nx.segs[0].b === a.b && nx.segs[0].s === a.e) { mergeNext(st, i + 1, true); }
  }
  return moved;
}
export function splitCard(st, i, k, at) {
  const c = st.cards[i], sg = c.segs[k], n = newCard(); n.textY = c.textY;
  const tail = at > sg.s ? [{ b: sg.b, s: at, e: sg.e }] : [{ ...sg }];
  n.segs = [...tail.filter(x => x.e > x.s), ...c.segs.slice(k + 1)];
  c.segs = [...c.segs.slice(0, k), ...(at > sg.s ? [{ b: sg.b, s: sg.s, e: at }] : [])];
  if (!n.segs.length) return false; st.cards.splice(i + 1, 0, n); return true;
}
export function mergeNext(st, i, keepNext) {
  const a = st.cards[i], b = st.cards[i + 1]; if (!b || [a, b].some(c => c.tpl === 'cover' || photoOnly(c.tpl))) return false;
  const x = a.segs.at(-1), y = b.segs[0], segs = x && y && x.b === y.b && x.e === y.s ? [...a.segs.slice(0, -1), { ...x, e: y.e }, ...b.segs.slice(1)] : [...a.segs, ...b.segs];
  if (keepNext || !a.photos.some(Boolean)) { a.photos = b.photos; a.tpl = b.tpl; a.hide = b.hide; if (b.creditEach) a.creditEach = true; else delete a.creditEach; }
  a.segs = segs; st.cards.splice(i + 1, 1); return true;
}
/** 카드 끝 줄을 다음 카드로(+1) / 다음 카드 첫 줄을 이 카드로(-1). 같은 문단이 이어질 때만 */
export function shiftLine(st, i, dir) {
  const a = st.cards[i], b = st.cards[i + 1], x = a?.segs.at(-1), y = b?.segs[0]; if (!x || !y || x.b !== y.b || x.e !== y.s) return false;
  const l = segLines(st, dir > 0 ? x : y); if (l.length < 2) return false; const at = dir > 0 ? l.at(-1).s : l[0].e; x.e = at; y.s = at; return true;
}
export function toggleRange(st, b, s, e) { // 겹치는 강조가 구간을 모두 덮으면 해제, 아니면 추가
  const t = block(st, b).text; while (s < e && /\s/.test(t[s])) s++; while (e > s && /\s/.test(t[e - 1])) e--; if (e <= s) return;
  const on = i => st.marks.some(m => m.on && m.b === b && i >= m.s && i < m.e); let all = true; for (let i = s; i < e; i++) if (!on(i)) { all = false; break; }
  if (all) { const add = []; for (const m of st.marks) if (m.on && m.b === b && m.s < e && m.e > s) { m.touched = true; if (m.e > e) add.push({ ...m, id: uid('m'), s: e }); if (m.s < s) m.e = s; else m.on = false; } st.marks.push(...add); }
  else st.marks.push({ id: uid('m'), b, s, e, on: true, by: 'user', why: '직접 지정' });
}

/* ───── 검증 ───── */
export function verify(st) {
  const E = [], WN = [], I = [], ref = (b, s, e) => `“${b.text.slice(s, Math.min(e, s + 28))}${e - s > 28 ? '…' : ''}”`;
  const order = flowBlocks(st), pos = new Map(order.map((b, i) => [b.id, i])), cov = new Map(order.map(b => [b.id, []]));
  let last = [-1, 0]; const no = i => `${i + 1}번 카드`;
  st.cards.forEach((c, i) => c.segs.forEach(s => {
    const b = block(st, s.b); if (!b || !cov.has(s.b)) { E.push({ t: 'order', card: i, m: `${no(i)}에 ‘${b ? TYPES[b.type] : '삭제된 문단'}’으로 분류된 글이 들어 있습니다.` }); return; }
    cov.get(s.b).push({ ...s, card: i }); const p = pos.get(s.b);
    if (p < last[0] || p === last[0] && s.s < last[1]) E.push({ t: 'order', card: i, m: `순서 오류: ${no(i)}의 ${ref(b, s.s, s.e)}가 원문보다 뒤에 놓였습니다.` }); last = [p, s.e];
  }));
  for (const b of order) {
    const r = cov.get(b.id).sort((a, z) => a.s - z.s); let at = 0;
    for (const s of r) { if (s.s > at && b.text.slice(at, s.s).trim()) E.push({ t: 'missing', m: `누락: ${ref(b, at, s.s)}` }); if (s.s < at) E.push({ t: 'dup', card: s.card, m: `중복: ${no(s.card)}의 ${ref(b, s.s, Math.min(at, s.e))}` }); at = Math.max(at, s.e); }
    if (at < b.text.length && b.text.slice(at).trim()) E.push({ t: 'missing', b: b.id, m: `누락: ${ref(b, at, b.text.length)}` });
  }
  // 실제로 화면에 놓인 글자와 가져온 원문을 따로 대조
  const drawn = strip(st.cards.map(c => cardLines(st, c).map(l => l.glyphs.map(g => g.ch).join('')).join('')).join('')), src = strip(order.map(b => smart(b.orig)).join('')), fake = order.reduce((n, b) => n + fakeCount(b.orig), 0);
  const same = drawn === src; let diffAt = -1; if (!same) { diffAt = 0; while (drawn[diffAt] === src[diffAt]) diffAt++; }
  for (const b of st.blocks) if (b.type !== 'omit' && smart(b.text) !== smart(b.orig)) WN.push({ t: 'edited', b: b.id, m: b.orig ? `가져온 원문과 다르게 고친 문단: ${ref(b, 0, b.text.length)}` : `직접 추가한 문단: ${ref(b, 0, b.text.length)}` });
  st.cards.forEach((c, i) => {
    if (c.tpl === 'cover') {
      const ti = st.blocks.find(b => b.type === 'title'), l = coverLines(c);
      if (!c.title?.trim()) E.push({ t: 'title', card: i, m: '표지 제목이 비어 있습니다.' });
      else if (ti && strip(smart(ti.text)) !== strip(smart(c.title))) WN.push({ t: 'title', card: i, m: '표지 제목이 기사 제목과 다릅니다.' });
      if (l.overflow) E.push({ t: 'overflow', card: i, m: '표지 글이 정해진 영역을 넘칩니다. 줄바꿈이나 글을 조정해 주세요.' });
      if (!c.sub?.trim()) WN.push({ t: 'sub', card: i, m: '표지 부제가 비어 있습니다.' });
      if (!c.photos[0]) WN.push({ t: 'photo', card: i, m: '표지 사진이 없습니다.' });
    } else {
      const o = overflowOf(st, c); if (o) E.push({ t: 'overflow', card: i, m: `넘침: ${no(i)}에서 ${o}줄이 글 영역 아래로 넘칩니다.` });
      if (!c.segs.length && !photoOnly(c.tpl)) WN.push({ t: 'empty', card: i, m: `${no(i)}에 글이 없습니다.` });
      const n = slotsOf(c.tpl).length; for (let k = 0; k < n; k++) if (!c.photos[k]) E.push({ t: 'photo', card: i, m: `${no(i)}의 사진 ${n > 1 ? k + 1 + '번 ' : ''}칸이 비어 있습니다.` });
      if (c.segs.length && isHead(block(st, c.segs.at(-1).b) || {})) WN.push({ t: 'head', card: i, m: `${no(i)}가 소제목·질문으로 끝납니다.` });
    }
    if (!c.hide.credit && !c.creditEach && creditPair(st, c) === 'same') I.push({ card: i, m: `${no(i)}: 두 사진의 출처가 같아 왼쪽 사진에 한 번만 표시합니다. 카드의 ‘사진’ 칸에서 각각 표시로 바꿀 수 있습니다.` });
    if (c.hide.credit && usedPhotos(c).length) WN.push({ t: 'credit', card: i, m: `${no(i)}의 사진 출처 표시가 꺼져 있습니다.` });
    if (c.hide.text) E.push({ t: 'hidden', card: i, m: `${no(i)}의 글 레이어가 꺼져 있습니다.` });
  });
  const use = new Map(); st.cards.forEach((c, i) => usedPhotos(c).forEach(p => use.set(p.pid, [...(use.get(p.pid) || []), i])));
  for (const [pid, at] of use) { const p = st.photos.find(x => x.id === pid); if (!p) continue; if (!p.credit.trim()) E.push({ t: 'credit', card: at[0], m: `출처 누락: ${[...new Set(at)].map(no).join(', ')}의 ‘${p.name}’` }); if (at.length > 1) WN.push({ t: 'repeat', card: at[1], m: `같은 사진 반복: ‘${p.name}’ (${at.map(no).join(', ')})` }); }
  const om = st.blocks.filter(b => b.type === 'omit'); if (om.length) I.push({ m: `카드에 넣지 않은 문단 ${om.length}개: ${om.map(b => b.why || b.text.slice(0, 14)).join(', ')}` });
  const subs = st.blocks.filter(b => b.type === 'subtitle'), cs = strip(smart(st.cards.find(c => c.tpl === 'cover')?.sub || '')), un = subs.filter(b => strip(smart(b.text)) !== cs); if (un.length) I.push({ m: `표지에 쓰지 않은 기사 부제 ${un.length}개: ${un.map(b => `“${b.text}”`).join(', ')}` });
  if (fake) I.push({ t: 'quote', m: `원문의 곧은 따옴표 ${fake}개를 둥근 따옴표(“ ” ‘ ’)로 바꿨습니다.` });
  return { fake, errors: E, warns: WN, infos: I, same, drawnLen: drawn.length, srcLen: src.length, diffAt, diff: same ? null : [src.slice(Math.max(0, diffAt - 8), diffAt + 16), drawn.slice(Math.max(0, diffAt - 8), diffAt + 16)] };
}
export const creditText = c => { c = c.trim(); return !c ? '' : /^(사진|그래픽|인포그래픽|일러스트|삽화|제공|출처)/.test(c) ? c : `사진 | ${c}`; };
/** 사진 자리마다 붙는 출처 설정 p.cr = {aid,size,lines}. 없으면 원본 모양. 사진과 함께 움직이므로 좌우를 바꿔도 따라간다 */
export function creditStyle(p) {
  const q = p?.cr || {}, K = T.credit, n = (v, lo, hi, d) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d;
  return { aid: q.aid && Object.hasOwn(AID, q.aid) ? q.aid : '', size: n(q.size, K.minSize, K.size, K.size), lines: Math.round(n(q.lines, K.lines, K.maxLines, K.lines)) };
}
export function setCreditStyle(p, o) { // 기본값과 같은 항목은 남기지 않는다
  const v = { ...creditStyle(p), ...o }, d = creditStyle(null); p.cr = Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== d[k])); if (!Object.keys(p.cr).length) delete p.cr;
}
const creditTexts = (st, card) => slotsOf(card.tpl).map((_, i) => { const p = !card.hide.photo && card.photos[i] && st.photos.find(q => q.id === card.photos[i].pid); return p ? creditText(p.credit) : ''; });
/** 사진2에서 두 사진의 출처가 어떤 관계인가: same | differ | ''(한쪽이라도 사진·출처가 없음) */
export const creditPair = (st, card) => { const [a, b] = creditTexts(st, card); return card.tpl !== '2' || !a || !b ? '' : a === b ? 'same' : 'differ'; };
/** 사진 출처 줄. 렌더러와 검사가 같은 결과를 쓴다. cut: 허용한 줄 수를 넘어 그리지 못한 글이 있음 */
export function creditLines(st, card) {
  if (card.hide.credit || !usedPhotos(card).length) return []; const cover = bleeds(card.tpl), K = T.credit, tx = creditTexts(st, card), once = creditPair(st, card) === 'same' && !card.creditEach;
  return slotsOf(card.tpl).flatMap((s, slot) => {
    const text = tx[slot]; if (!text || once && slot) return []; // 출처가 같으면 왼쪽 사진에 한 번만(기본). creditEach면 각각
    const { aid, size, lines } = creditStyle(card.photos[slot]), x = cover ? K.coverX : s.x + K.inX, y = cover ? K.coverBaseline : s.y + K.inY, l = layout(text, 0, text.length, { size, ls: K.ls, width: cover ? K.coverW : s.w - K.inX * 2, weightAt: () => K.weight, word: true, hang: false });
    return [{ text, slot, area: s, aid, size, color: aid === 'ink' ? T.ink : K.color, cut: l.length > lines, lines: l.slice(0, lines).map((q, i) => ({ ...q, x, baseline: y + i * K.lh * size / K.size })) }];
  });
}
/** 출처가 모두 보이는 가장 원본에 가까운 설정을 찾는다. 줄을 먼저 늘리고, 그래도 안 되면 글자를 줄인다. 문구는 건드리지 않는다 */
export function fitCredit(st, card, slot) {
  const p = card.photos[slot], K = T.credit, cut = () => creditLines(st, card).find(c => c.slot === slot)?.cut; if (!p) return false;
  for (const size of [K.size, 30, 27, K.minSize]) for (let lines = K.lines; lines <= K.maxLines; lines++) { setCreditStyle(p, { size, lines }); if (!cut()) return true; }
  return false; // 가장 많이 보이는 설정(최소 글자·최대 줄)으로 남는다
}
export const usedPhotos = c => c.hide.photo ? [] : c.photos.slice(0, slotsOf(c.tpl).length).filter(Boolean);
export function coverLines(c) {
  const t = c.title || '', s = c.sub || '', tl = t ? layout(t, 0, t.length, { ...titleOpt(), word: true }) : [], sl = s ? layout(s, 0, s.length, { size: T.sub.size, ls: T.sub.ls, width: T.title.w, weightAt: () => T.sub.weight, word: true }) : [];
  const title = tl.map((l, i) => ({ ...l, baseline: Math.round(T.title.y + capOf(T.title.size) + i * T.title.lh) }));
  const sub = sl.map((l, i) => ({ ...l, baseline: T.sub.baseline - (sl.length - 1 - i) * 74 })); // 부제가 두 줄이면 위로 쌓는다
  return { title, sub, overflow: title.some(l => l.baseline > T.title.maxBaseline || l.width > T.title.w + 1) || sub.length > 2 };
}
