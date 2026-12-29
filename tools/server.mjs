// 개발용 정적 서버. 127.0.0.1에만 열린다.  node tools/server.mjs [폴더] [포트]
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8' };
/** prefix: GitHub Pages의 /저장소이름/ 하위 경로를 흉내 낼 때 사용 */
export function serve(root, port = 0, prefix = '/') {
  root = resolve(root);
  const server = http.createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (!p.startsWith(prefix)) throw 0;
      p = '/' + p.slice(prefix.length);
      if (p.endsWith('/')) p += 'index.html';
      const f = resolve(join(root, p));
      if (f !== root && !f.startsWith(root + sep)) throw 0;
      if (!(await stat(f)).isFile()) throw 0;
      res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(await readFile(f));
    } catch { res.writeHead(404); res.end('404'); }
  });
  return new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => ok({ server, url: `http://127.0.0.1:${server.address().port}${prefix}` })); });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.argv[2] || resolve(fileURLToPath(import.meta.url), '../..');
  serve(root, Number(process.argv[3] || process.env.PORT || 4173)).then(({ url }) => console.log(`카드뉴스 편집기: ${url}  (종료: Ctrl+C)`))
    .catch(e => { console.error(e.code === 'EADDRINUSE' ? '포트가 사용 중입니다. 예: node tools/server.mjs . 4180' : e); process.exit(1); });
}
