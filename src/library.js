// 보관함: 카드뉴스 여러 건을 이 브라우저에 저장하고, 폴더로 정리하고, 골라서 한꺼번에 내보낸다. 외부로 전송하지 않는다.
import * as S from './store.js';
import { readZip, writeZip, crc32 } from './zip.js';
import { figmaFile, pluginFiles, BATCH_GUIDE } from './figma.js';
import { verifyAll } from './check.js';
import { renderCard, workCanvas } from './render.js';
import { W, H } from './template.js';

const MAX = 1.2e9, enc = new TextEncoder(), STOP = new Error('멈춤');
export const safe = s => (s || '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 80) || '카드뉴스';
const sigOf = state => crc32(enc.encode(JSON.stringify({ ...state, name: '' })));
const day = t => new Date(t).toLocaleDateString('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric' });
/** 같은 폴더 안에서 이름이 겹치면 번호를 붙인다. 맥과 윈도우는 대소문자를 구분하지 않는다 */
const namer = () => { const used = new Set(); return (dir, name) => { let n = name, i = 2; while (used.has((dir + '/' + n).toLowerCase())) n = `${name} (${i++})`; used.add((dir + '/' + n).toLowerCase()); return n; }; };

/** app: {h, dialog, ask, toast, banner, menu, draw, current, open, withWork, makeAll, uid} */
export function createLibrary(app) {
  const { h, ask, toast, banner } = app, sel = new Set(); let ix = { folders: [], items: [] }, at = null, result = null; // at: null 전체, '' 폴더 없음, 이름
  const load = async () => { ix = await S.libIndex(); for (const id of sel) if (!ix.items.some(x => x.id === id)) sel.delete(id); if (at && !ix.folders.includes(at)) at = null; };
  const update = async fn => { ix = await S.libUpdate(fn); app.draw(); };
  const thumbOf = state => { const c = state.cards[0]; if (!c) return ''; const k = workCanvas(); renderCard(state, c, k); const t = h('canvas', { width: 240, height: 320 }), x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(k, 0, 0, 240, 320); k.remove(); return t.toDataURL('image/jpeg', 0.8); };
  const entry = (id, state, folder, thumb) => ({ id, name: (state.name || state.blocks.find(b => b.type === 'title')?.text || '카드뉴스').normalize('NFC').slice(0, 80), folder, at: Date.now(), cards: state.cards.length, thumb, sig: sigOf(state) });

  /** 지금 작업을 보관함에 넣는다. 이미 보관한 작업이면 그 자리에 덮어쓴다 */
  async function keep() {
    const { state, blobs, link } = app.current(); if (!state.blocks.length && !state.cards.length && !state.photos.length) return null;
    if (link.id && link.kept) return link.id; const id = link.id || app.uid('w'), e = entry(id, state, '', thumbOf(state));
    ix = await S.libPut(e, { state, blobs }); app.setLink({ id, kept: true }, state); try { navigator.storage?.persist?.(); } catch {} return id;
  }
  /** 다른 작업으로 바꾸기 전에 지금 작업을 넣어 둔다. 못 넣으면 바꾸지 않는다 */
  async function keepFirst() { try { await keep(); return true; } catch (e) { banner('지금 작업을 보관함에 넣지 못해 멈췄습니다. ‘작업 저장’으로 파일을 받아 두고 다시 해 주세요. (' + (e?.message || e) + ')'); return false; } }
  async function openItem(id) { if (app.current().link.id === id) return app.go(); if (!await keepFirst()) return; const d = await S.libLoad(id); if (!d) { banner('보관한 작업을 찾지 못했습니다.'); return; } await app.open(d, { id, kept: true }); }

  /** 화면을 막고 하나씩 처리한다. 처리하는 동안 사진 자료를 바꿔 끼우므로 편집 화면을 만질 수 없어야 한다 */
  async function busy(title, fn) {
    const d = document.querySelector('#dlg'), p = h('p', { role: 'status', id: 'busy' }, '준비하는 중…'); let stop = false; const end = () => { stop = true; p.textContent = '멈추는 중…'; };
    d.replaceChildren(h('div', { class: 'stack' }, h('h2', {}, title), p, h('div', { class: 'row' }, h('span', { class: 'sp' }), h('button', { onclick: end }, '멈추기')))); d.oncancel = e => { e.preventDefault(); end(); }; d.showModal();
    try { return await fn(m => { if (stop) throw STOP; p.textContent = m; }); } catch (e) { if (e === STOP) { toast('멈췄습니다. 내려받은 파일은 없습니다.'); return null; } throw e; }
    finally { d.oncancel = null; await new Promise(r => { if (!d.open) return r(); d.onclose = r; d.close(); }); }
  }

  /** 예전에 받은 작업 파일(여러 개)과 일괄 다운로드 묶음을 보관함으로 가져온다 */
  async function importFiles(files) {
    const seen = new Set(ix.items.map(x => x.sig)), bad = []; let n = 0, same = 0; result = null;
    try { await busy('작업 파일 가져오기', async say => {
      for (const f of files) try {
        say(`‘${f.name.normalize('NFC')}’ 읽는 중…`); const z = readZip(new Uint8Array(await f.arrayBuffer())), inner = z.has('project.json') ? [['', f]] : [...z.keys()].filter(k => /_작업\.zip$/.test(k.normalize('NFC'))).map(k => [k.normalize('NFC'), new Blob([z.get(k)()])]);
        if (!inner.length) throw new Error('이 편집기의 작업 파일이 아닙니다');
        for (const [path, b] of inner) { const d = await S.fromFile(b), parts = path.split('/'), folder = parts.length > 2 ? parts.at(-3) : at || '', sig = sigOf(d.state); if (seen.has(sig)) { same++; continue; } say(`‘${d.state.name || f.name.normalize('NFC')}’ 넣는 중…`); const data = { state: d.state, blobs: [...d.blobs] }; if (!d.state.name) d.state.name = f.name.normalize('NFC').replace(/(_작업)?\.zip$/i, ''); const thumb = await app.withWork(data, async s => thumbOf(s)); ix = await S.libPut(entry(app.uid('w'), d.state, folder, thumb), data); seen.add(sig); n++; }
      } catch (e) { if (e === STOP) throw e; bad.push(`${f.name.normalize('NFC')}: ${e.message}`); }
    }); } finally { await load(); }
    if (bad.length) result = { t: `${n}건을 넣었고 ${bad.length}개 파일은 넣지 못했습니다.`, bad }; app.draw(); if (!bad.length && n + same) toast(`${n}건을 보관함에 넣었습니다.${same ? ` 이미 있는 ${same}건은 건너뛰었습니다.` : ''}`);
  }

  /** 고른 작업을 하나씩 열어 원문·화면 검사를 하고, 문제가 있으면 알린 뒤 내보낸다 */
  async function batch(kind) {
    const list = ix.items.filter(x => sel.has(x.id)); if (!list.length) return; const cur = app.current(); result = null;
    if (cur.link.id && !cur.link.kept && sel.has(cur.link.id)) { try { await keep(); } catch (e) { return banner('지금 고친 내용을 보관하지 못해 멈췄습니다. (' + e.message + ')'); } } // 고치던 내용도 반영한다
    try {
      if (!await app.fonts()) return; const issues = new Map(), fail = [], out = new Set(); const title = kind === 'figma' ? 'Figma용으로 묶기' : '일괄 다운로드';
      const each = async (say, items, what, fn) => { for (const [i, x] of items.entries()) try { say(`${i + 1} / ${items.length}건 ${what} 중: ${x.name}`); const d = await S.libLoad(x.id); if (!d) throw new Error('저장된 내용을 찾지 못했습니다'); await app.withWork(d, (s, lost) => fn(x, s, d, lost)); } catch (e) { if (e === STOP) throw e; fail.push(`${x.name}: ${e.message}`); out.add(x.id); } };
      if (await busy(title, async say => { await each(say, list, '확인', async (x, s, d, lost) => { if (!s.cards.length) throw new Error('카드를 아직 만들지 않았습니다'); const v = verifyAll(s), n = [...lost.map(q => `열지 못한 사진: ${q}`), ...(v.same ? [] : ['카드의 글이 원문과 다릅니다.']), ...v.errors.map(q => q.m), ...v.warns.map(q => q.m)]; if (n.length) issues.set(x.id, n); }); return true; }) === null) return;
      let go = list.filter(x => !out.has(x.id)); const clean = go.filter(x => !issues.has(x.id));
      if (issues.size) { const r = await app.dialog('내보내기 전에 확인하세요', h('div', { class: 'stack' }, h('p', {}, `${go.length}건 중 ${issues.size}건에 확인할 것이 있습니다.`), h('ul', {}, go.filter(x => issues.has(x.id)).slice(0, 12).map(x => h('li', {}, h('b', {}, x.name), `: ${issues.get(x.id)[0]}${issues.get(x.id).length > 1 ? ` 외 ${issues.get(x.id).length - 1}건` : ''}`)))), [['돌아가기', false], ...(clean.length ? [[`문제없는 ${clean.length}건만`, 'clean']] : []), ['확인했고 모두 내보내기', 'all', true]]); if (!r) return; if (r === 'clean') go = clean; }
      if (!go.length) { result = { t: '내보낼 수 있는 작업이 없습니다.', bad: fail }; return app.draw(); }
      const files = [], name = namer(); let size = 0, cards = 0, done = 0; const add = (n, data) => { size += data.length; if (size > MAX) throw Object.assign(new Error('한 번에 담기에는 너무 큽니다. 몇 건씩 나눠 내보내 주세요.'), { big: true }); files.push({ name: n, data }); };
      const ok = await busy(title, async say => {
        await each(say, go, '만드는', async (x, s, d) => {
          const dir = x.folder ? safe(x.folder) : '', base = name(dir, safe(x.name)), mine = []; let c = 0;
          if (kind === 'figma') { const f = await figmaFile(s, { name: x.name, label: [dir, base].filter(Boolean).join('/') }, i => say(`${x.name}: ${i + 1} / ${s.cards.length}장`)); mine.push([`가져올 파일/${[dir, base].filter(Boolean).join(' - ')}.json`, f.data]); c = f.cards; }
          else {
            const p = [dir, base].filter(Boolean).join('/') + '/', r = await app.makeAll(i => say(`${x.name}: ${i + 1} / ${s.cards.length}장`), s); if (r.some(q => q.diff || q.width !== W || q.height !== H)) throw new Error('미리보기와 다른 PNG가 있어 넣지 않았습니다');
            for (const q of r) mine.push([p + q.name, new Uint8Array(await q.blob.arrayBuffer())]); c = r.length; mine.push([`${p}${base}_작업.zip`, new Uint8Array(await (await S.toFile(d.state, new Map(d.blobs))).arrayBuffer())]);
          }
          if (size + mine.reduce((a, m) => a + m[1].length, 0) > MAX) throw new Error('한 번에 담기에는 너무 커서 뺐습니다. 따로 내보내 주세요'); mine.forEach(m => add(...m)); cards += c; done++;
        });
        if (!done) return false; if (kind === 'figma') { add('먼저 읽어 주세요.txt', enc.encode('\uFEFF' + BATCH_GUIDE)); for (const f of await pluginFiles()) add(f.name, f.data); }
        say('파일로 묶는 중…'); const t = new Date(), stamp = [t.getFullYear(), t.getMonth() + 1, t.getDate()].map(v => String(v).padStart(2, '0')).join(''); S.download(writeZip(files), `카드뉴스_${done}건_${stamp}${kind === 'figma' ? '_Figma' : ''}.zip`); return true;
      });
      if (ok === null) return; result = { t: done ? `${done}건, 카드 ${cards}장을 ${kind === 'figma' ? 'Figma용으로 묶었습니다.' : '내려받았습니다.'}` : '내보내지 못했습니다.', bad: fail, figma: kind === 'figma' && done > 0 }; app.draw(); document.querySelector('#libmsg')?.scrollIntoView({ block: 'nearest' });
    } catch (e) { banner('내보내지 못했습니다: ' + e.message); }
  }

  async function askText(title, value, yes) { const i = h('input', { type: 'text', value, maxLength: 60, 'aria-label': title, onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); document.querySelector('#dlg button.main').click(); } } }); const p = app.dialog(title, i, [['취소', false], [yes, true, true]]); i.focus(); i.select(); return await p && i.value.normalize('NFC').trim().replace(/\s+/g, ' ') || ''; }
  const has = n => ix.folders.some(f => safe(f).toLowerCase() === safe(n).toLowerCase());
  async function newFolder(move) { const n = await askText('새 폴더', '', '만들기'); if (!n) return; if (has(n)) return toast('같은 이름의 폴더가 있습니다.'); const ids = move ? [...sel] : []; if (!move) at = n; await update(x => { x.folders.push(n); x.items.forEach(q => { if (ids.includes(q.id)) q.folder = n; }); }); if (move) { sel.clear(); app.draw(); toast(`${ids.length}건을 ‘${n}’ 폴더로 옮겼습니다.`); } }
  async function moveTo(f) { const ids = [...sel]; sel.clear(); await update(x => x.items.forEach(q => { if (ids.includes(q.id)) q.folder = f; })); toast(f ? `${ids.length}건을 ‘${f}’ 폴더로 옮겼습니다.` : `${ids.length}건을 폴더에서 뺐습니다.`); }
  async function renameFolder() { const old = at, n = await askText('폴더 이름 바꾸기', old, '바꾸기'); if (!n || n === old) return; if (has(n) && safe(n).toLowerCase() !== safe(old).toLowerCase()) return toast('같은 이름의 폴더가 있습니다.'); at = n; await update(x => { x.folders = x.folders.map(f => f === old ? n : f); x.items.forEach(q => { if (q.folder === old) q.folder = n; }); }); }
  async function dropFolder() { const old = at; if (!await ask('폴더 없애기', `‘${old}’ 폴더만 없애고, 안의 카드뉴스는 ‘폴더 없음’에 그대로 둡니다.`, '없애기')) return; at = null; await update(x => { x.folders = x.folders.filter(f => f !== old); x.items.forEach(q => { if (q.folder === old) q.folder = ''; }); }); }
  async function rename(x) { const n = await askText('이름 바꾸기', x.name, '바꾸기'); if (!n || n === x.name) return; ix = await S.libRename(x.id, n); app.renamed(x.id, n); app.draw(); }
  async function remove() { const ids = [...sel], c = app.current(); if (!await ask('보관함에서 지우기', `고른 ${ids.length}건을 이 브라우저의 보관함에서 지웁니다. 되돌릴 수 없으니 필요하면 먼저 내려받으세요.`, '지우기')) return; ix = await S.libDelete(ids); if (ids.includes(c.link.id)) app.setLink({ id: null, kept: false }); sel.clear(); app.draw(); toast(`${ids.length}건을 지웠습니다.`); }

  function view() {
    const cur = app.current(), list = ix.items.filter(x => at === null || x.folder === at).sort((a, b) => b.at - a.at), chip = (label, v, n) => h('button', { class: 'chip', 'aria-pressed': String(at === v), onclick: () => { at = v; sel.clear(); app.draw(); } }, label, h('span', {}, n)), num = v => ix.items.filter(x => x.folder === v).length;
    const all = list.length && list.every(x => sel.has(x.id)), empty = !cur.state.blocks.length && !cur.state.cards.length && !cur.state.photos.length;
    const box = x => h('article', { class: 'work' + (sel.has(x.id) ? ' on' : ''), 'data-id': x.id }, h('button', { class: 'cover', 'aria-label': `‘${x.name}’ 열기`, onclick: () => openItem(x.id) }, x.thumb ? h('img', { src: x.thumb, alt: '' }) : h('span', { class: 'mute' }, '카드 없음')), h('input', { type: 'checkbox', checked: sel.has(x.id), 'aria-label': `‘${x.name}’ 고르기`, onchange: e => { e.target.checked ? sel.add(x.id) : sel.delete(x.id); app.draw(); } }),
      h('button', { class: 'name', title: '이름 바꾸기', onclick: () => rename(x) }, x.name), h('span', { class: 'mute' }, [cur.link.id === x.id ? '편집 중' : '', at === null && x.folder, `${x.cards}장`, day(x.at)].filter(Boolean).join(' · ')));
    const n = sel.size;
    return h('div', { class: 'lib' }, h('div', { class: 'row' }, h('h2', {}, '보관함'), h('span', { class: 'sp' }), h('button', { disabled: empty || !!(cur.link.id && cur.link.kept), onclick: async () => { try { const had = !!cur.link.id; await keep(); app.draw(); toast(had ? '보관한 작업에 고친 내용을 저장했습니다.' : '지금 작업을 보관함에 넣었습니다.'); } catch (e) { banner('보관하지 못했습니다: ' + e.message); } } }, '지금 작업 보관'), h('button', { disabled: empty, onclick: async () => { if (await keepFirst()) app.fresh(); } }, '새 작업'), h('button', { onclick: () => document.querySelector('#f-library').click() }, '작업 파일 불러오기')),
      h('div', { class: 'chips', role: 'group', 'aria-label': '폴더' }, chip('전체', null, ix.items.length), ix.folders.map(f => chip(f, f, num(f))), ix.folders.length ? chip('폴더 없음', '', num('')) : null, h('button', { class: 'chip add', onclick: () => newFolder(false) }, '+ 새 폴더')),
      at ? h('div', { class: 'row' }, h('button', { class: 'link sm', onclick: renameFolder }, '폴더 이름 바꾸기'), h('button', { class: 'link sm', onclick: dropFolder }, '폴더 없애기')) : null,
      list.length ? h('div', { class: 'row pickbar' }, h('button', { class: 'sm', onclick: () => { all ? sel.clear() : list.forEach(x => sel.add(x.id)); app.draw(); } }, all ? '선택 해제' : '모두 선택'), h('span', { class: 'mute' }, n ? `${n}건 선택` : '내려받을 카드뉴스를 고르세요.'), h('span', { class: 'sp' }), n ? [app.menu('폴더로 옮기기', [ix.folders.map(f => h('button', { onclick: () => moveTo(f) }, f)), h('button', { onclick: () => moveTo('') }, '폴더에서 빼기'), h('button', { onclick: () => newFolder(true) }, '+ 새 폴더')]), h('button', { onclick: remove }, '지우기'), h('button', { onclick: () => batch('figma') }, 'Figma용으로 묶기'), h('button', { class: 'main', onclick: () => batch('png') }, '일괄 다운로드')] : null) : null,
      result ? h('div', { id: 'libmsg', class: 'note ' + (result.bad.length ? 'err' : 'ok'), role: 'status' }, h('p', {}, result.t), result.bad.length ? h('ul', {}, result.bad.map(b => h('li', {}, b))) : null, result.figma ? h('ol', {}, ['받은 ZIP의 압축을 풀고, Figma 데스크톱 앱에서 템플릿 사본을 엽니다.', 'ZIP 안의 새 ‘플러그인’으로 ‘고대신문 카드뉴스 가져오기’를 실행합니다.', '‘가져올 파일’ 폴더에서 ⌘A로 모두 고르고 ‘가져오기’를 누릅니다. 카드뉴스마다 한 줄씩 들어갑니다.'].map(s => h('li', {}, s))) : null) : null,
      list.length ? h('div', { class: 'works' }, list.map(box)) : h('p', { class: 'mute' }, ix.items.length ? '이 폴더는 비어 있습니다. 다른 폴더에서 카드뉴스를 골라 옮겨 넣으세요.' : '아직 보관한 카드뉴스가 없습니다. 지금 작업을 보관하거나, 전에 받은 ‘_작업.zip’ 파일을 여러 개 한꺼번에 불러오세요.'),
      h('p', { class: 'mute' }, '이 브라우저 안에만 저장됩니다. 방문 기록을 지우면 함께 사라질 수 있으니 ‘일괄 다운로드’로 가끔 백업하세요. 받은 ZIP을 그대로 불러오면 폴더까지 돌아옵니다.'));
  }
  return { load, view, keep, keepFirst, openItem, importFiles, batch, sel, get index() { return ix; } };
}
