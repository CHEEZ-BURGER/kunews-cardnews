// 기기 안에서만 도는 규칙 기반 분석. 글과 ‘사진 설명’만 읽으며 사진 속 장면은 보지 않는다(= 사진 내용은 미분석).
import { uid, block, flowBlocks, sentenceEnds, FLOW, titleOpt } from './model.js';
import { slotsOf } from './template.js';

const STOP = new Set('이날 이번 지난 당시 대한 통해 위해 관련 가운데 있다 있는 있었 했다 한다 말했 밝혔 그러 하지만 그리고 또한 또는 우리 모든 여러 다른 같은 때문 경우 이후 이전 사진 모습 장면 기자 고려대 고대신문 오전 오후 있으 없다 된다 됐다 위한 가장 정도 으로 에서 까지 부터 참여 진행 하고 하는 학생 학생들'.split(' '));
const JOSA = /(으로부터|에서부터|이라고|라고|에서는|에게서|으로는|으로서|으로써|이라는|라는|까지|부터|에서|에게|한테|으로|보다|처럼|마다|조차|이나|에는|과의|와의|들이|들은|들을|들의|들도|하고|하며|하는|했다|한다|하게|된다|됐다|되는|은|는|이|가|을|를|의|에|도|로|와|과|만|들)$/;
export function terms(t) {
  const r = new Map();
  for (let w of t.match(/[가-힣]+|[A-Za-z]{2,}|\d+(?:[.,]\d+)*[가-힣%]*/g) || []) { w = w.toLowerCase(); if (/[가-힣]/.test(w) && !/^\d/.test(w)) { for (let k = 0; k < 2 && w.length > 2; k++) { const v = w.replace(JOSA, ''); if (v.length < 2 || v === w) break; w = v; } } if (w.length < 2 || STOP.has(w)) continue; r.set(w, (r.get(w) || 0) + 1); }
  return r;
}
/** 두 글의 겹치는 낱말과 점수. 합성어(푸드트럭 ↔ 트럭)는 부분 일치로 약하게 센다 */
function overlap(q, d, idf) {
  let sc = 0; const hit = [];
  for (const w of q.keys()) { let v = 0, m = w; if (d.has(w)) v = 1; else for (const x of d.keys()) if (w.length >= 2 && x.length >= 2 && (x.includes(w) || w.includes(x)) && Math.min(x.length, w.length) / Math.max(x.length, w.length) >= 0.4) { v = 0.6; m = x; break; } if (v) { sc += v * idf(m); hit.push(m); } }
  return { sc, hit: [...new Set(hit)] };
}

/* ───── 강조 후보 ───── */
const DEC = /(가결|부결|통과|의결|개의했|산회|선출|당선|확정|체결|결정|성사|무산|폐지|신설|인상|인하|중단|취소|넘어섰|달했|기록했|그쳤|늘었|줄었|요구했|촉구했|등록했|제외됐|허용됐|금지)/, FIRST = /(처음|최초|유일|역대|최다|최대|최고)/, NUM = /\d[\d,.]*\s*(%|명|표|원|만|억|개|건|배|시간|년|곳|대|위|명으로)/, SOFT = /(출마|시작됐|시작했|열린다|열렸|열었|치른다|진행된다|진행한다|실시된다|확정되려면|내걸었|내세웠|제시했|설치했|떠올랐|대두됐|지적했|지적도|의견도|진단했|조명했|주목했|공유했|소개했|생겨났|참석했|계획이 없)/, WHEN = /\d+\s*(월|일|시|분|회|차례|매)/, OPIN = /(해야 한다|돼야 한다|되어야 한다|알려야|필요하다|바란다|때문|위해|싶|지켜|않|없|수 있|좋겠|될 것|느꼈|덕분)/;
const balanced = x => ['()', '‘’', '“”', '「」', '『』', '[]'].every(([a, z]) => x.split(a).length === x.split(z).length);
export function emphasisCandidates(st) {
  const title = st.blocks.find(b => b.type === 'title'), tw = title ? terms(title.text) : new Map(), out = [];
  for (const b of st.blocks) {
    if (b.type !== 'body' && b.type !== 'answer') continue; const t = b.text, list = [];
    const add = (s, e, base, why) => { while (s < e && /[\s,]/.test(t[s])) s++; while (e > s && /[\s,.]/.test(t[e - 1])) e--; const x = t.slice(s, e); if (e - s < 9 || e - s > 78 || !balanced(x)) return; let sc = base; const y = [...why];
      if (DEC.test(x)) { sc += 2; y.push(`결과·결정(${x.match(DEC)[1]})`); } else if (SOFT.test(x)) { sc += 1; y.push(`주요 내용(${x.match(SOFT)[1]})`); } if (FIRST.test(x)) { sc += 2; y.push(`‘${x.match(FIRST)[1].trim()}’`); } if (NUM.test(x)) { sc += 1.3; y.push(`핵심 수치(${x.match(NUM)[0]})`); } else if (WHEN.test(x)) { sc += 0.5; y.push(`일정·횟수(${x.match(WHEN)[0]})`); } if (OPIN.test(x)) { sc += base >= 1.5 ? 1 : 0.5; y.push(base >= 1.5 ? '주장·이유가 담긴 발언' : '이유·조건이 담긴 문장'); }
      const k = [...terms(x).keys()].filter(w => tw.has(w)); if (k.length) { sc += Math.min(1.5, k.length * 0.5); y.push(`제목과 겹침(${k.slice(0, 3).join('·')})`); }
      if (e - s > 50) sc -= e - s > 62 ? 1 : 0.5; if (!y.length) return; list.push({ id: uid('m'), b: b.id, s, e, score: +sc.toFixed(2), why: y.join(', '), by: 'local', on: false }); };
    for (const m of t.matchAll(/“([^”]+)”/g)) { let s = m.index + 1, e = m.index + m[0].length - 1; if (e - s > 40) { const c = [...m[1].matchAll(/(지만|으나|는데|보다|라며|면서|, | 만큼)\s*/g)].map(x => s + x.index + x[0].length).filter(x => e - x >= 14); if (c.length) s = c[0]; } add(s, e, 1.6, ['직접 인용']); }
    let s0 = 0; for (const e0 of [...sentenceEnds(t), t.length]) { const x = t.slice(s0, e0); if (!/[“”]/.test(x)) { const cuts = [0, ...[...x.matchAll(/(하는 가운데|가운데|면서|지만|으나|했고|됐고|었고|하자|은 데|,)\s+/g)].filter(m => m[1] !== ',' || /([고며서만자면때데해라]|까지|따라|\d[시분일])$/.test(x.slice(0, m.index))).map(m => m.index + m[0].length) /* ‘찬성 678표, 기권 9표로 가결’이나 ‘아무개, 아무개 씨가’ 같은 나열은 중간에서 자르지 않는다 */, x.length];
      if (x.length > 78) { const m = x.match(/^.{4,50}?(들이|은|는)\s/); if (m && !cuts.includes(m[0].length)) { cuts.push(m[0].length); cuts.sort((a, z) => a - z); } } // 긴 문장은 주어 뒤부터
      let done = false; for (let i = cuts.length - 2; i >= 0; i--) if (x.length - cuts[i] <= 78 && x.length - cuts[i] >= 12 && (i === 0 || !done)) { const at = cuts[i]; const pre = x.slice(at).match(/^(고려대\s\S+(은|는)|이날\s\S+(은|는|에서는)|이번\s\S+(은|는))\s/); add(s0 + at + (pre ? pre[0].length : 0), e0, 0.6, []); done = true; if (at === 0) break; break; } } s0 = e0; }
    list.sort((a, z) => z.score - a.score); const keep = []; for (const m of list) if (!keep.some(k => k.s < m.e && k.e > m.s)) keep.push(m);
    // 문단마다 가장 나은 구절 하나는 켜고, 문단이 길면 130자마다 하나씩 더 켠다. 굵은 글이 문단의 45%를 넘지 않게 한다
    const max = Math.max(1, Math.min(4, Math.round(t.length / 130))); let n = 0, len = 0;
    keep.slice(0, 5).forEach(m => { const k = m.e - m.s; m.on = n < max && m.score >= (n ? 1.6 : 0.6) && (!n || len + k <= t.length * 0.45); if (m.on) { n++; len += k; } out.push(m); });
  }
  return out;
}

/* ───── 부제 후보: 모두 원문 표현 그대로 ───── */
export function subtitleOptions(st) {
  const subs = st.blocks.filter(b => b.type === 'subtitle'); if (subs.length) return subs.map((b, i) => ({ text: b.text, kind: '기사 부제', why: i ? '기사에 있는 부제' : '기사의 첫 부제(우선 추천)', b: b.id }));
  const title = st.blocks.find(b => b.type === 'title'), tw = title ? terms(title.text) : new Map(), r = [];
  st.blocks.filter(b => b.type === 'heading').forEach(b => r.push({ text: b.text, kind: '원문 구절', why: '기사 부제가 없어 소제목에서 제안', b: b.id, sc: 1.5 + [...terms(b.text).keys()].filter(w => !tw.has(w)).length * 0.1 }));
  st.blocks.filter(b => b.type === 'body').slice(0, 3).forEach((b, bi) => { for (const m of b.text.matchAll(/[^.,“”?!]+/g)) { const x = m[0].trim(); if (x.length < 8 || x.length > 30) continue; let sc = 1 - bi * 0.3; if (NUM.test(x)) sc += 1; if (DEC.test(x)) sc += 1; if (/[다]$/.test(x)) sc -= 0.4; r.push({ text: x, kind: '원문 구절', why: `기사 부제가 없어 본문 ${bi + 1}번째 문단에서 제안`, b: b.id, sc }); } });
  return r.sort((a, z) => z.sc - a.sc).slice(0, 5);
}

/* ───── 사진 추천 ───── */
export const cardText = (st, c) => c.tpl === 'cover' ? [c.title, c.sub, flowBlocks(st)[0]?.text].join(' ') : c.segs.map(s => block(st, s.b)?.text.slice(s.s, s.e)).join(' ');
/** 카드별 후보. AI 결과가 있으면 그것을, 없으면 설명 글과 카드 글의 낱말 겹침을 쓴다. */
export function photoCandidates(st) {
  const docs = st.cards.map(c => terms(cardText(st, c))), N = docs.length || 1, df = new Map(); for (const d of docs) for (const w of d.keys()) df.set(w, (df.get(w) || 0) + 1);
  const idf = w => Math.log(1 + N / ((df.get(w) || 0) + 0.5));
  return st.cards.map((c, i) => {
    const r = [];
    for (const p of st.photos) {
      if (p.ai) { const lv = { high: 3, medium: 2, low: 1 }[p.ai.confidence] || 0, on = c.tpl === 'cover' ? p.ai.role === 'cover' : c.segs.some(s => p.ai.blocks.includes(s.b)); if (on && lv) r.push({ pid: p.id, sc: lv * 3, conf: ['', '낮음', '보통', '높음'][lv], why: p.ai.reason, by: 'AI' }); continue; }
      if (!p.desc.trim()) continue;
      const q = terms(p.desc), { sc, hit } = overlap(q, docs[i], idf), cover = c.tpl === 'cover', wide = /전경|전체|단체|가득|모인|모여|운집|현장/.test(p.desc) ? 1 : 0;
      if (!hit.length) continue; const s = cover ? sc * 0.8 + wide : sc;
      r.push({ pid: p.id, sc: +s.toFixed(2), conf: hit.length >= 3 && s >= 4 ? '높음' : hit.length >= 2 || s >= 2.4 ? '보통' : '낮음', why: `설명과 겹치는 말: ${hit.slice(0, 5).join(', ')}`, by: '설명' });
    }
    return r.sort((a, z) => z.sc - a.sc);
  });
}
const place = pid => ({ pid, zoom: 1, cx: 0.5, cy: 0.5 }), coverOf = st => st.cards.find(c => c.tpl === 'cover');
/** 자동 배치된 자리에서만 사진을 빼고 빈 칸을 없앤다. 사용자가 정한 카드는 all일 때만 비운다 */
export function takeOut(st, pid, { all = false } = {}) {
  for (const c of st.cards) { if (!c.photos.some(p => p?.pid === pid)) continue; if (c.photoBy === 'user' && !all) continue; const r = c.photos.map(p => p?.pid === pid ? null : p); if (c.photoBy === 'user' || c.tpl === 'cover') { c.photos = r; continue; } const k = r.filter(Boolean); c.photos = [k[0] || null, k[1] || null]; c.tpl = k.length ? String(k.length) : 'X'; }
}
/** 표지 지정은 분석·관련성 점수보다 우선한다. 이미 만든 카드가 있으면 바로 반영하고, 같은 사진이면 크롭을 지킨다 */
export function applyCover(st) {
  const c = coverOf(st), p = st.photos.find(q => q.cover); if (!c || !p) return false;
  if (c.photos[0]?.pid !== p.id) { st.cards.forEach(q => q !== c && takeOut({ cards: [q] }, p.id)); c.photos = [place(p.id), null]; } c.photoBy = 'user'; return true;
}
export function setCover(st, pid, on = true) {
  const was = st.photos.find(q => q.cover)?.id; st.photos.forEach(q => q.cover = on && q.id === pid);
  if (on) return applyCover(st); const c = coverOf(st); if (!c || was !== pid || c.photos[0]?.pid !== pid) return false;
  c.photos = [null, null]; c.photoBy = ''; const used = new Set(st.cards.flatMap(q => q.photos.filter(Boolean).map(p => p.pid))), x = photoCandidates(st)[st.cards.indexOf(c)].find(k => k.conf !== '낮음' && k.pid !== pid && !used.has(k.pid)); if (x) { c.photos = [place(x.pid), null]; c.photoBy = 'auto'; } return true;
}
/** 확신이 ‘낮음’인 사진은 자동으로 넣지 않는다. 한 사진은 한 번만. 사용자가 정한 카드는 건드리지 않는다 */
export function recommendPhotos(st) {
  applyCover(st); const cand = photoCandidates(st), used = new Set(), put = st.cards.map(() => []);
  st.cards.forEach((c, i) => { if (c.photoBy === 'user') { put[i] = null; c.photos.forEach(p => p && used.add(p.pid)); } });
  const all = cand.flatMap((r, i) => r.map(x => ({ ...x, i }))).filter(x => x.conf !== '낮음');
  const take = (list, cap) => { for (const x of list) { if (used.has(x.pid) || !put[x.i] || put[x.i].length >= cap) continue; put[x.i].push(x); used.add(x.pid); } };
  take(all.filter(x => x.i === 0).sort((a, z) => z.sc - a.sc), 1);
  const inner = all.filter(x => x.i > 0).sort((a, z) => z.sc - a.sc);
  take(inner, 1); take(inner, 2); // 모든 카드에 한 장씩 먼저, 남은 관련 사진만 두 장 구성으로
  st.cards.forEach((c, i) => { if (!put[i]) return; const old = new Map(c.photos.filter(Boolean).map(p => [p.pid, p])), p = put[i].map(x => old.get(x.pid) || place(x.pid)); c.photos = [p[0] || null, p[1] || null]; if (c.tpl !== 'cover') c.tpl = p.length ? String(p.length) : 'X'; c.photoBy = p.length ? 'auto' : ''; });
  return { placed: used.size, left: st.photos.filter(p => !used.has(p.id)) };
}
/** 사진마다 ‘왜 여기에 있는지, 왜 없는지’를 한 줄로. 모르면 모른다고 적는다 */
export function photoReport(st) {
  const cand = st.cards.length ? photoCandidates(st) : [];
  return st.photos.map(p => {
    const at = st.cards.flatMap((c, i) => c.photos.slice(0, slotsOf(c.tpl).length).some(x => x?.pid === p.id) ? [i] : []), no = at.map(i => i + 1 + '번').join(', '), best = cand.flatMap((r, i) => r.filter(x => x.pid === p.id).map(x => ({ ...x, i }))).sort((a, z) => z.sc - a.sc)[0];
    let m; if (p.cover) m = at.includes(0) || !st.cards.length ? '직접 지정한 표지 사진. 추천 점수와 관계없이 씁니다.' : '표지로 지정했지만 아직 카드가 없습니다.';
    else if (at.length) { const i = at[0], x = cand[i].find(k => k.pid === p.id); m = st.cards[i].photoBy === 'user' ? `${no} 카드에 직접 배치` : `${no} 카드에 추천 배치(확신 ${x?.conf || '확인 필요'}). ${x?.why || ''}`; }
    else if (p.ai) m = best ? `넣지 않음: AI 확신 ${best.conf}. ${best.why}` : `넣지 않음: AI가 맞는 문단을 찾지 못함. ${p.ai.reason}`;
    else if (!p.desc.trim()) m = '근거 없음: 설명이 없고 사진 내용도 분석하지 않아 추천하지 않습니다. 설명을 적거나 카드에서 직접 고르세요.';
    else m = !st.cards.length ? '설명 글로 추천할 예정(사진 속 내용은 미분석)' : !best ? '넣지 않음: 설명과 겹치는 기사 내용을 찾지 못함' : best.conf === '낮음' ? `넣지 않음: 근거가 약함(${best.why})` : '넣지 않음: 맞는 카드에 이미 다른 사진이 있음';
    return { id: p.id, at, m };
  });
}
export function analyzeLocal(st) {
  const keep = st.marks.filter(m => m.by !== 'local' || m.touched); // 사용자가 켜거나 끈 것은 다시 분석해도 그대로 둔다
  st.marks = [...keep, ...emphasisCandidates(st).filter(m => !keep.some(k => k.b === m.b && k.s < m.e && k.e > m.s))];
  st.subOptions = subtitleOptions(st); st.analysis.local = true;
}
