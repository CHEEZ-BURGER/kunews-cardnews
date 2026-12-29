// 편집기를 HTML 한 파일로 묶는다. 서버 없이 더블클릭이나 북마크(file://)로 열린다.  node tools/single.mjs "저장할 파일.html"
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'; import { join, resolve, dirname } from 'node:path'; import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), out = process.argv[2]; if (!out) { console.error('저장할 파일 이름을 적어 주세요.'); process.exit(1); }
const read = f => readFileSync(join(root, f)), uri = (type, b) => `data:${type};base64,${Buffer.from(b).toString('base64')}`;
/** 바꿀 자리가 정확히 한 곳이 아니면 원본이 달라진 것이니 멈춘다 */
const swap = (s, a, b) => { if (s.split(a).length !== 2) throw new Error('묶는 자리를 찾지 못했습니다: ' + a); return s.replace(a, () => b); };
const css = read('src/style.css').toString().replace(/url\(\.\.\/(assets\/fonts\/[\w-]+\.woff2)\)/g, (_, f) => `url(${uri('font/woff2', read(f))})`);
const ASSET = {}; for (const f of ['ku-mark.png', 'wordmark.png']) ASSET[f] = uri('image/png', read('assets/logo/' + f)); for (const f of readdirSync(join(root, 'src/figma-plugin'))) ASSET[f] = uri('text/plain', read('src/figma-plugin/' + f));
const imports = {}; for (const f of readdirSync(join(root, 'src')).filter(f => f.endsWith('.js'))) {
  let s = read('src/' + f).toString();
  if (f === 'app.js') s = swap(s, 'new URL(`../assets/logo/${n}`, import.meta.url)', 'globalThis.__asset[n]'); if (f === 'figma.js') s = swap(s, 'new URL(`./figma-plugin/${f}`, import.meta.url)', 'globalThis.__asset[f]');
  if (/import\.meta|import\(/.test(s)) throw new Error(f + ': 한 파일로 묶을 수 없는 불러오기');
  imports['kn/' + f] = uri('text/javascript', s.replace(/from '\.\/([\w-]+\.js)'/g, "from 'kn/$1'"));
}
let html = read('index.html').toString();
html = swap(html, '<link rel="stylesheet" href="./src/style.css">', `<style>${css}</style>\n<script>globalThis.__asset=${JSON.stringify(ASSET)}</script>\n<script type="importmap">${JSON.stringify({ imports })}</script>`);
html = swap(html, '<script type="module" src="./src/app.js"></script>', '<script type="module">import "kn/app.js"</script>');
html = swap(html, '<link rel="icon" href="data:,">', `<link rel="icon" href="${ASSET['ku-mark.png']}">`);
if (/(?:src|href)="\.\.?\//.test(html)) throw new Error('바깥 파일을 가리키는 주소가 남았습니다.'); writeFileSync(out, html); console.log(`${out}  ${(Buffer.byteLength(html) / 1048576).toFixed(1)}MB`);
