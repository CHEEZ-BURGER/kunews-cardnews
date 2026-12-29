// 테스트 전용: tools/webkit.swift를 컴파일해 chrome.mjs와 같은 모양의 page 객체로 감싼다. (macOS + Xcode 명령줄 도구 필요, 설치하는 것은 없음)
import { spawn, spawnSync } from 'node:child_process'; import { createHash } from 'node:crypto'; import { readFileSync, existsSync, mkdirSync, renameSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { createInterface } from 'node:readline';
const SRC = new URL('./webkit.swift', import.meta.url);
export function binary() {
  if (process.platform !== 'darwin') throw new Error('WebKit 시험은 macOS에서만 됩니다'); const d = join(tmpdir(), 'cardnews-webkit'); mkdirSync(d, { recursive: true }); const bin = join(d, 'wk-' + createHash('sha1').update(readFileSync(SRC)).digest('hex').slice(0, 12));
  if (!existsSync(bin)) { const t = bin + '.' + process.pid, r = spawnSync('xcrun', ['swiftc', '-O', '-swift-version', '5', SRC.pathname.replace(/%20/g, ' '), '-o', t], { encoding: 'utf8' }); if (r.status) throw new Error('WebKit 구동기 컴파일 실패\n' + r.stderr); renameSync(t, bin); } return bin;
}
export async function launch() {
  const p = spawn(binary(), [], { stdio: ['pipe', 'pipe', 'ignore'] }), pend = new Map(), logs = [], requests = []; let id = 0, up; const ready = new Promise(r => up = r);
  createInterface({ input: p.stdout }).on('line', l => { const m = JSON.parse(l); if (m.ready) return up(); if (m.log) return logs.push(m.log); const q = pend.get(m.id); pend.delete(m.id); m.error ? q.no(new Error(m.error)) : q.ok(m.value); });
  p.on('exit', () => { for (const q of pend.values()) q.no(new Error('WebKit 종료')); }); await ready;
  const send = (cmd, o = {}) => new Promise((ok, no) => { pend.set(++id, { ok, no }); p.stdin.write(JSON.stringify({ id, cmd, ...o }) + '\n'); });
  const page = { engine: 'webkit', logs, requests,
    async goto(u) { await page.eval('window.__old=1').catch(() => {}); await send('goto', { url: u }); await page.waitFor(`!window.__old && document.readyState==='complete' && location.href.startsWith(${JSON.stringify(u.split('#')[0])})`); },
    eval: async c => JSON.parse(await send('eval', { code: c })),
    async waitFor(c, ms = 20000) { const end = Date.now() + ms; let e; for (;;) { try { if (await page.eval(c)) return; } catch (x) { e = x; } if (Date.now() > end) throw new Error('시간 초과: ' + c + (e ? ' / ' + e.message : '')); await new Promise(r => setTimeout(r, 50)); } },
    async setFiles(s, files) { await send('files', { files }); await page.eval(`document.querySelector(${JSON.stringify(s)}).click()`); },
    downloads: dir => send('downloads', { dir }), async screenshot() { return Buffer.from(await send('shot'), 'base64'); },
    async close() { const g = new Promise(r => p.once('exit', r)); p.stdin.write('{"cmd":"quit"}\n'); await g; } };
  return page;
}
