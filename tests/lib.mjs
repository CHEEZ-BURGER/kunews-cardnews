// 공통 시험 도구. 엔진(chrome|webkit)을 바꿔 같은 시험을 돌린다.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join, resolve } from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'; import { serve } from '../tools/server.mjs';
export const root = resolve(fileURLToPath(import.meta.url), '../..');
export const engineArg = () => (process.argv.find(a => a.startsWith('--engine=')) || '--engine=chrome').split('=')[1];
export async function open(engine = engineArg()) {
  const { launch } = await import(`../tools/${engine}.mjs`), tmp = mkdtempSync(join(tmpdir(), 'cardnews-t-')), site = await serve(process.argv.includes('--dist') ? join(root, 'dist') : root, 0, '/repo-name/'), p = await launch({ width: 1440, height: 900 });
  const one = process.argv.find(a => a.startsWith('--single=')), t = { p, tmp, url: one ? pathToFileURL(resolve(one.slice(9))).href : site.url, engine, n: 0, fail: 0, E: s => p.eval(s),
    ok(c, m, x = '') { t.n++; if (!c) t.fail++; console.log(`${c ? '통과' : '실패'} [${engine}] ${m}${c ? '' : '  → ' + (typeof x === 'string' ? x : JSON.stringify(x))}`); },
    async start(q = '') { await p.goto(t.url + q); await p.waitFor('document.documentElement.dataset.ready==="1"'); },
    async docs(...f) { const k = await p.eval('cardnews.state.blocks[0]?.id||""'); await p.setFiles('#f-doc', f); await p.waitFor(`document.querySelector('#dlg').open||(cardnews.state.blocks[0]?.id||"")!==${JSON.stringify(k)}||cardnews.state.notes.some(n=>n.err)`); if (await p.eval('document.querySelector("#dlg").open')) { await t.press('바꾸기', '#dlg'); await p.waitFor(`(cardnews.state.blocks[0]?.id||"")!==${JSON.stringify(k)}`); } },
    async photos(...f) { const k = await p.eval('cardnews.state.photos.length'); await p.setFiles('#f-photo', f); await p.waitFor(`cardnews.state.photos.length===${k + f.length}||!document.querySelector('#banner').hidden`); },
    press: (label, within = 'body') => p.eval(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(within + ' button')})].find(b=>b.textContent.trim().startsWith(${JSON.stringify(label)}));if(!b)throw new Error('버튼 없음: '+${JSON.stringify(label)});if(b.disabled)throw new Error('비활성: '+b.textContent);b.click();return true})()`),
    file(name, data) { const f = join(tmp, name); writeFileSync(f, data); return f; },
    async done() { t.ok(!p.logs.length, '콘솔 오류 없음', p.logs); await p.close(); site.server.close(); rmSync(tmp, { recursive: true, force: true }); console.log(`[${engine}] ${t.n}개 중 ${t.n - t.fail}개 통과`); process.exitCode = t.fail ? 1 : 0; } };
  return t;
}
export async function run(fn) { const t = await open(); const kill = setTimeout(() => { console.log('실패 전체 시간 초과'); process.exit(2); }, 100000); try { await fn(t); } catch (e) { t.ok(false, '중단 없이 끝남', e.stack); } await t.done(); clearTimeout(kill); }
/** 시험용 사진(합성). 원본에 좌표 무늬가 있어 크롭을 비교할 수 있다 */
export async function pics(t, list) { const r = []; for (const [name, w, h, c, type = 'image/png'] of list) { const b = await t.E(`(async()=>{const k=document.createElement('canvas');k.width=${w};k.height=${h};const x=k.getContext('2d');x.fillStyle='${c}';x.fillRect(0,0,${w},${h});x.fillStyle='rgba(255,255,255,.5)';for(let i=0;i<12;i++)for(let j=0;j<9;j++)if((i*3+j*5)%4)x.fillRect(i*${w}/12,j*${h}/9,${w}/26,${h}/20);return k.toDataURL('${type}',.92).split(',')[1]})()`); r.push(t.file(name, Buffer.from(b, 'base64'))); } return r; }
export const ART = ['학생회관 리모델링 내달 착공 … 동아리방 임시 이전', '예산 42억 원 확정', '학생회관 리모델링 공사가 내달 2일 시작된다. 학교 측은 총 42억 원의 예산을 확정했다. 공사는 네 단계로 나눠 진행한다.', '동아리방 어디로 가나', '동아리방 34곳은 체육관 지하와 제2과학관으로 나눠 옮긴다. 동아리연합회는 지난달 이전 대상과 순서를 정했다. 짐을 옮기는 날에는 학교가 화물차 세 대를 지원한다. 홍길순(가상대 시험25) 씨는 “연습 시간이 겹치지 않도록 예약표를 먼저 만들어야 한다”고 말했다. 학교는 다음 주 설명회를 열어 공간 배정표를 공개하기로 했다. 배정에 이의가 있는 동아리는 일주일 안에 의견을 낼 수 있다. 연합회는 접수한 의견을 모아 최종안을 확정한다. 이전 비용은 학교가 모두 부담한다.', 'Q. 공사 기간 연습 공간은?', 'A. 체육관 지하를 임시로 쓴다.', 'Q. 완공은 언제인가?', '내년 8월이다. 늦어지면 바로 알리겠다.', '글 | 홍길동 기자 hong@', '사진 | 김사진 기자 photo@'];
