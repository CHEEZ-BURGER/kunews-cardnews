// 저장: 이 브라우저의 IndexedDB(자동)와 작업 파일(.zip, 직접 저장). 외부로 전송하지 않는다.
import { readZip, writeZip } from './zip.js';
const open = () => new Promise((ok, no) => { const r = indexedDB.open('kunews-cardnews', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function tx(mode, fn) { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } }
export const autosave = data => tx('readwrite', s => s.put(data, 'work'));
export const autoload = () => tx('readonly', s => s.get('work'));
export const autoclear = () => tx('readwrite', s => s.delete('work'));
/* 보관함: 목록('lib')과 작업('lib:번호')을 따로 둔다. 목록은 한 거래 안에서 읽고 고쳐 써서 창이 여러 개여도 서로 지우지 않는다 */
const LIB = { folders: [], items: [] };
export const libIndex = async () => await tx('readonly', s => s.get('lib')) || structuredClone(LIB);
export const libLoad = id => tx('readonly', s => s.get('lib:' + id));
export async function libUpdate(fn, also) { let out; await tx('readwrite', s => { const q = s.get('lib'); q.onsuccess = () => { out = q.result || structuredClone(LIB); fn(out); s.put(out, 'lib'); also?.(s); }; }); return out; }
export const libPut = (e, data) => libUpdate(x => { const i = x.items.findIndex(q => q.id === e.id); if (i < 0) x.items.push(e); else x.items[i] = { ...e, folder: x.items[i].folder }; if (e.folder && !x.folders.includes(e.folder)) x.folders.push(e.folder); }, s => s.put(data, 'lib:' + e.id));
export const libDelete = ids => libUpdate(x => { x.items = x.items.filter(q => !ids.includes(q.id)); }, s => ids.forEach(id => s.delete('lib:' + id)));
export const libRename = (id, name) => libUpdate(x => { const e = x.items.find(q => q.id === id); if (e) e.name = name; }, s => { const q = s.get('lib:' + id); q.onsuccess = () => { if (q.result) { q.result.state.name = name; s.put(q.result, 'lib:' + id); } }; });
export async function toFile(state, blobs) {
  const files = [{ name: 'project.json', data: new TextEncoder().encode(JSON.stringify(state)) }];
  for (const [id, b] of blobs) files.push({ name: `files/${id}`, data: new Uint8Array(await b.arrayBuffer()) });
  files.push({ name: 'types.json', data: new TextEncoder().encode(JSON.stringify(Object.fromEntries([...blobs].map(([k, b]) => [k, b.type])))) });
  return writeZip(files);
}
export async function fromFile(file) {
  const z = readZip(new Uint8Array(await file.arrayBuffer())), js = n => { if (!z.has(n)) throw new Error('이 편집기의 작업 파일이 아닙니다.'); return JSON.parse(new TextDecoder().decode(z.get(n)())); };
  const state = js('project.json'), types = js('types.json'), blobs = new Map();
  if (state.v !== 1 || !Array.isArray(state.blocks) || !Array.isArray(state.cards)) throw new Error('작업 파일 형식이 맞지 않습니다.');
  for (const [n, get] of z) if (n.startsWith('files/')) { const id = n.slice(6); blobs.set(id, new Blob([get()], { type: types[id] || '' })); }
  return { state, blobs };
}
/** 파일마다 숨은 프레임에서 저장한다. 같은 창에서 연달아 누르면 Safari 등이 앞선 저장을 취소해 일부 파일이 빠진다 */
export function download(blob, name) {
  const f = document.createElement('iframe'); f.hidden = true; document.body.append(f); const d = f.contentDocument, a = d.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; d.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); f.remove(); }, 60000);
}
