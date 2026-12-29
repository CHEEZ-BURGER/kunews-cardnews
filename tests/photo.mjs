// 글 없는 사진 카드(전면 사진·큰 상자), 굵게 추천 기준, 두 줄 소제목·인포그래픽 표기 분류. 사용: node tests/photo.mjs [--engine=webkit]
import { run, pics } from './lib.mjs';
const LONG = '가상대학교 총학생회가 지난 7일 정기 회의를 열었다. 참석자들은 도서관 이용 시간을 두고 의견을 나눴다. 김가상 회장은 “시험 기간만이라도 열람실을 새벽까지 열어 두면 좋겠다”고 말했다. 학교 측은 인력 문제로 당장은 늘릴 계획이 없다는 입장이다.';
const ART = ['가상대 도서관 이용 시간 논의', LONG, '‘새벽’ 집행부 출신 ‘가람’', 'vs 자연대 출신 ‘누리’', LONG.replace('총학생회', '선거관리위원회'), '이번 행사에서는 학생들이 도서관을 둘러보며 좌석과 조명, 환기 상태를 하나씩 살폈다.', '인포그래픽 | 홍길동 기자 press@'];
await run(async t => {
  const { E, ok, p, press } = t; await t.start();
  await E(`(()=>{document.querySelector('#paste').value=${JSON.stringify(ART.join('\n'))};[...document.querySelectorAll('button')].find(b=>b.textContent==='문단으로 가져오기').click()})()`); await p.waitFor('cardnews.state.blocks.length>0');
  await t.photos(...await pics(t, [['dark.png', 1800, 2400, '#000510'], ['light.png', 1600, 1000, '#ffffff']])); await press('카드 초안 만들기'); await p.waitFor('cardnews.state.cards.length>1');
  const ty = await E('cardnews.state.blocks.map(b=>b.type)'); ok(ty.join() === 'title,body,heading,heading,body,body,omit', '두 줄 소제목과 인포그래픽 표기를 가려냄', ty);
  ok(await E("(()=>{const s=cardnews.state,h=s.blocks.filter(b=>b.type==='heading').map(b=>b.id),c=s.cards.filter(c=>c.segs.some(g=>h.includes(g.b))),l=c.length===1?cardnews.M.cardLines(s,c[0]):[];return c.length===1&&c[0].segs.length>=3&&l[1].baseline-l[0].baseline===75})()"), '두 줄 소제목은 한 카드에 줄 간격 75로 이어짐');
  const mk = await E("cardnews.state.blocks.filter(b=>b.type==='body').map(b=>{const m=cardnews.state.marks.filter(m=>m.b===b.id&&m.on);return[b.text.length,m.length,m.reduce((n,x)=>n+x.e-x.s,0),m.map(x=>b.text.slice(x.s,x.e))]})");
  ok(mk[0][1] >= 1 && mk[1][1] >= 1 && mk.every(m => !m[1] || m[1] === 1 || m[2] <= m[0] * 0.45), '문단마다 굵은 구절이 있고 절반을 넘지 않음', mk);
  ok(await E("cardnews.state.marks.every(m=>{const b=cardnews.M.block(cardnews.state,m.b);return m.e>m.s&&m.e<=b.text.length&&!/^[\\s,]|[\\s,.]$/.test(b.text.slice(m.s,m.e))})"), '추천 구절은 원문 안의 범위이고 앞뒤에 빈칸·쉼표가 없음');
  // 전면 사진 카드
  const n = await E('cardnews.state.cards.length'), src = await E("JSON.stringify(cardnews.state.cards.map(c=>c.segs))"); await E('cardnews.cur=1'); await E("document.querySelector('#addfull').click()");
  ok(await E(`cardnews.state.cards.length===${n + 1}&&cardnews.state.cards[2].tpl==='full'&&cardnews.cur===2`), '‘꽉 찬 사진’이 지금 카드 뒤에 들어감'); ok(await E("cardnews.verifyAll(cardnews.state).errors.some(e=>e.card===2&&/사진.*비어/.test(e.m))"), '사진이 없으면 내보내기 전에 알림');
  await E("(()=>{const i=cardnews.state.photos[0].id;document.querySelector(`.pick [data-pid=\"${i}\"]`).click()})()"); await E("cardnews.change(()=>{cardnews.state.photos[0].credit='홍길동 기자'})");
  const look = "(()=>{const s=cardnews.state,c=document.createElement('canvas');document.body.append(c);cardnews.renderCard(s,s.cards[2],c);const x=c.getContext('2d'),px=(a,b)=>[...x.getImageData(a,b,1,1).data].slice(0,3),d=x.getImageData(544,1852,412,47).data;let w=0,k=0;for(let i=0;i<d.length;i+=4){if(d[i]>240&&d[i+1]>240&&d[i+2]>240)w++;if(d[i]>240&&d[i+1]<60)k++}c.remove();const l=cardnews.M.creditLines(s,s.cards[2])[0];return{e:[px(2,2),px(1497,1997)],w,k,x:l.lines[0].x,y:l.lines[0].baseline}})()", a = await E(look);
  ok(a.x === 120 && a.y === 278 && a.w > 1500 && !a.k && a.e.every(c => c.join() !== '255,250,251'), '전면 사진: 네 끝까지 사진, 흰 한 줄 로고, 출처는 (120, 278)', a);
  await E("[...document.querySelectorAll('.tpls button')].find(b=>b.textContent==='큰 상자').click()"); const b = await E(look); ok(b.x === 81 && b.y === 298 && b.k > 800 && b.e.every(c => c.join() === '255,250,251'), '큰 상자: 바탕색 위 1375×1500 사진과 분홍 로고', b);
  ok(await E("(async()=>{const q=await cardnews.toPng(cardnews.state,cardnews.state.cards[2]);return q.diff===0&&q.width===1500&&q.height===2000})()"), 'PNG가 미리보기와 같고 1500×2000'); await E("[...document.querySelectorAll('.tpls button')].find(b=>b.textContent==='전면 사진').click()");
  const v = await E('(v=>({same:v.same,e:v.errors,w:v.warns.filter(x=>x.card===2)}))(cardnews.verifyAll(cardnews.state))'); ok(v.same && !v.e.length && !v.w.length, '사진 카드가 끼어도 원문 순서와 검사가 그대로', v);
  await E("(()=>{const s=cardnews.state;cardnews.change(()=>{s.cards[2].photos[0].pid=s.photos[1].id;s.photos[1].credit='시험'})})()"); ok(await E("cardnews.verifyAll(cardnews.state).warns.some(w=>w.card===2&&/흰 로고/.test(w.m))"), '밝은 사진에 흰 로고가 묻히면 경고'); 
  await E("cardnews.change(()=>{const s=cardnews.state;s.cards[2].photos[0].pid=s.photos[0].id})");
  // 글을 합치거나 초안을 다시 만들어도 사진 카드가 글을 삼키거나 사라지지 않는다
  ok(await E("(()=>{const s=cardnews.state,k=JSON.stringify(s.cards);const r=[cardnews.M.mergeNext(s,1),cardnews.M.mergeNext(s,2)];return r.every(x=>x===false)&&JSON.stringify(s.cards)===k})()"), '사진 카드와 글 카드는 합쳐지지 않음');
  const re = await E("(()=>{const s=cardnews.state,was=s.cards[1].segs.at(-1);cardnews.change(()=>cardnews.M.compose(s));const i=s.cards.findIndex(c=>c.tpl==='full');return{i,ph:s.cards[i]?.photos[0]?.pid===s.photos[0].id,same:cardnews.verifyAll(s).same,n:s.cards.filter(c=>c.tpl==='full').length}})()"); ok(re.i === 2 && re.ph && re.same && re.n === 1, '초안을 다시 만들어도 같은 글 뒤에 남음', re);
  ok(await E("JSON.stringify(cardnews.state.cards.filter(c=>c.tpl!=='full').map(c=>c.segs))") === src, '글 카드의 나눔은 그대로');
  const back = await E("(async()=>{const S=await import('./src/store.js').catch(()=>null);return S?1:0})()").catch(() => 0); if (back) ok(await E("(async()=>{const S=await import('./src/store.js'),b=await S.toFile(cardnews.state,new Map()),r=await S.fromFile(b);return JSON.stringify(r.state)===JSON.stringify(cardnews.state)})()"), '작업 ZIP으로 저장했다가 그대로 다시 읽음');
  const sc = await E("(()=>{const s=cardnews.figma.scene(cardnews.state,cardnews.state.cards[2],2);return[s.name,s.layers.map(l=>l.name+(l.color||''))]})()"); ok(sc[0] === '03_사진만' && sc[1].join() === '배경 사진,한 줄 로고#FFFFFF,사진 출처#FFFFFF', 'Figma에도 사진·흰 로고·출처로 나감', sc);
});
