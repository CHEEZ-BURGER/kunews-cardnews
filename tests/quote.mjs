// 따옴표: 곧은 따옴표를 둥근 따옴표로 그리고, 줄 첫머리의 여는 따옴표를 글상자 밖으로 내미는지. 가상 기사만 쓴다.
import { run } from './lib.mjs'; import { INK } from './layout.mjs';
const LONG = '"공사 기간에 연습할 곳이 없다"고 했다. 학교는 "대체 공간을 \'먼저\' 마련하겠다"고 답했다. '.repeat(5).trim();
const ART = ['"새 단장" 앞둔 학생회관', "'24년 예산 확정", LONG, '예산은 어디에', "연합회는 '연습 시간'을 나누자고 했다. 27\" 모니터 두 대도 옮긴다. “이미 둥근” 따옴표는 그대로 둔다. 이전 비용은 학교가 모두 부담한다."];
await run(async t => {
  const { E, ok, press, p } = t; await t.start(); await t.docs(t.file('따옴표.txt', ART.join('\n'))); await press('카드 초안 만들기'); await p.waitFor('cardnews.state.cards.length>1');
  const b = await E('cardnews.state.blocks.map(b=>[b.text,b.orig])'); ok(b.every((x, i) => x[1] === ART[i] && x[0].length === x[1].length), '가져온 원문은 글자 그대로 보관'); ok(b[0][0] === '“새 단장” 앞둔 학생회관' && b[1][0] === '’24년 예산 확정' && b[2][0].startsWith('“공사') && b[2][0].includes('‘먼저’') && b[4][0].includes('‘연습 시간’') && b[4][0].includes('27" 모니터'), '둥근 따옴표로 바꾸고 치수 표시는 둠', b.map(x => x[0].slice(0, 40)));
  const v = await E('(()=>{const v=cardnews.verifyAll(cardnews.state);return{same:v.same,e:v.errors.map(x=>x.m),w:v.warns.map(x=>x.t),q:v.infos.find(x=>x.t==="quote")?.m}})()'); ok(v.same && !v.e.length && !v.w.includes('edited') && /개를 둥근 따옴표/.test(v.q), '원문 대조가 그대로 맞고 바꾼 개수를 알림', v);
  const LN = "(()=>{const s=cardnews.state;return s.cards.slice(1).flatMap(c=>cardnews.M.cardLines(s,c)).map(l=>({t:l.glyphs.map(g=>g.ch).join(''),x:l.glyphs.map(g=>g.x),w:l.width}))})()", l = await E(LN), q = l.filter(x => /^[“‘]/.test(x.t));
  ok(q.length >= 2 && q.every(x => x.x[0] < -5 && Math.abs(x.x[1]) < 0.01), `줄 첫머리의 여는 따옴표 ${q.length}개가 밖으로 나가고 첫 글자가 줄에 맞음`, q); ok(l.filter(x => !/^[“‘]/.test(x.t)).every(x => x.x[0] === 0) && l.every(x => x.w <= 1260.02), '다른 줄은 그대로이고 오른쪽 끝을 넘지 않음');
  const k = await E(INK); ok(k.every(c => !c.outside && !c.bad.length && !c.no.length && !c.is.length), '그린 글자가 계산한 칸과 맞고 잘림·겹침 없음', k);
  await E(`cardnews.change(()=>{const s=cardnews.state;s.cards[0].title='"첫 줄"\\n"둘째 줄"'})`); const c = await E('cardnews.M.coverLines(cardnews.state.cards[0]).title.map(l=>[l.glyphs.map(g=>g.ch).join(""),l.glyphs[0].x,l.glyphs[1].x])'); ok(c.length === 2 && c[0][0] === '“첫 줄”' && c[1][0] === '“둘째 줄”' && c.every(x => x[1] < -10 && Math.abs(x[2]) < 0.01), '표지에 직접 친 곧은 따옴표도 바뀌고 줄마다 매달림', c);
  await E(`cardnews.change(()=>{const s=cardnews.state,b=s.blocks[4];cardnews.M.editBlock(s,b.id,b.text.replace(/[‘’]/g,"'"))})`); ok(await E('(()=>{const v=cardnews.verifyAll(cardnews.state);return v.same&&!v.warns.some(x=>x.t==="edited")})()'), '따옴표 모양만 다르면 고친 문단으로 보지 않음');
});
