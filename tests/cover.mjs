// 회귀: ‘표지로 쓰기’는 분석 결과보다 우선한다. 실제 버튼과 파일 선택으로 조작한다.
import { run, pics, ART } from './lib.mjs';
await run(async t => {
  const { E, ok, press, p } = t; await t.start(); await t.docs(t.file('기사.txt', ART.join('\n')));
  await t.photos(...await pics(t, [['a.png', 1600, 1200, '#234'], ['b.png', 1200, 1600, '#452'], ['c.png', 1500, 1000, '#724'], ['d.png', 900, 900, '#274'], ['e.png', 2000, 1500, '#542'], ['f.png', 1000, 1500, '#157']]));
  const tick = i => E(`document.querySelectorAll('.photo')[${i}].querySelector('input[type=checkbox]').click()`), cov = () => E('(()=>{const c=cardnews.state.cards[0]?.photos[0];return c?cardnews.state.photos.find(p=>p.id===c.pid).name:null})()');
  const others = () => E('cardnews.state.cards.slice(1).flatMap(c=>c.photos.filter(Boolean)).length');
  await tick(3); await press('카드 초안 만들기'); ok(await cov() === 'd.png', '설명 없이 지정한 사진이 초안 표지에 들어감', await cov()); ok(await others() === 0, '설명 없는 나머지 사진은 추측해 넣지 않음');
  // 크롭·출처 유지
  await E('cardnews.change(()=>{const q=cardnews.state.cards[0].photos[0];q.zoom=1.7;q.cx=.2;q.cy=.8;cardnews.state.photos[3].credit="김사진 기자"})');
  const re = async () => { await press('원고·사진', 'nav'); await press('카드 다시 구성'); await p.waitFor('document.querySelector("#dlg").open'); await press('다시 구성', '#dlg'); await p.waitFor('!document.querySelector("#dlg").open && !!document.querySelector(".cards")'); };
  await re(); ok(await cov() === 'd.png' && await E('(()=>{const q=cardnews.state.cards[0].photos[0];return q.zoom===1.7&&q.cx===.2&&q.cy===.8&&cardnews.state.photos[3].credit==="김사진 기자"})()'), '초안을 다시 만들어도 표지·크롭·출처 유지', await cov());
  await press('원고·사진', 'nav'); await tick(1); ok(await cov() === 'b.png', '지정을 바꾸면 이미 만든 표지에 바로 반영', await cov()); await re(); ok(await cov() === 'b.png', '지정 변경 뒤 다시 구성해도 유지', await cov());
  // 설명이 다른 사진을 가리켜도 지정이 우선
  await E(`cardnews.change(()=>{cardnews.state.photos[0].desc='학생회관 전경과 리모델링 공사 예산 안내';cardnews.state.photos[1].desc='전혀 상관없는 축구 경기'})`); await re(); ok(await cov() === 'b.png', '다른 사진의 관련성이 더 높아도 지정한 사진이 우선', await cov());
  // 카드 화면에서 표지 사진을 직접 고르면 지정도 함께 바뀜
  await E('cardnews.cur=0'); await E(`(()=>{const id=cardnews.state.photos[5].id;const n=[...document.querySelectorAll('.pick button')];const order=n.findIndex(b=>b.dataset.pid===id);if(order<0)throw new Error('사진 선택 버튼 없음');n[order].click()})()`);
  ok(await cov() === 'f.png' && await E('cardnews.state.photos.filter(p=>p.cover).map(p=>p.name).join()') === 'f.png', '표지에서 직접 고른 사진이 지정으로 기록됨'); await re(); ok(await cov() === 'f.png', '직접 고른 표지는 다시 구성해도 유지', await cov());
  // 저장 → 재열기 → 재구성
  await p.downloads(t.tmp); await press('작업 저장'); const { readdirSync, statSync } = await import('node:fs'); let z; for (let i = 0; i < 100 && !(z = readdirSync(t.tmp).find(f => f.endsWith('.zip') && statSync(t.tmp + '/' + f).size > 1000)); i++) await new Promise(r => setTimeout(r, 60)); await new Promise(r => setTimeout(r, 300));
  await E('cardnews.change(()=>{cardnews.state.photos=[];cardnews.state.cards=[]})'); await p.setFiles('#f-project', [t.tmp + '/' + z]); await p.waitFor('document.querySelector("#dlg").open'); await press('열기', '#dlg'); await p.waitFor('cardnews.state.photos.length===6 && cardnews.state.cards.length>0');
  ok(await cov() === 'f.png' && await E('cardnews.assets.images.size') === 6, '작업 파일을 다시 열어도 표지 유지', await cov()); await re(); ok(await cov() === 'f.png', '다시 연 작업을 재구성해도 표지 유지', await cov());
  await new Promise(r => setTimeout(r, 1000)); await t.start('?r=1'); await p.waitFor('cardnews.state.cards.length>0'); ok(await cov() === 'f.png', '새로고침 자동 복원 뒤에도 표지 유지', await cov());
  await press('원고·사진', 'nav'); await tick(5); ok(await cov() !== 'f.png', '지정을 해제하면 표지에서 빠지고 추천으로 돌아감', await cov());
});
