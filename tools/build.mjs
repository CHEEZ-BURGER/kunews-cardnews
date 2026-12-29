// dist/ 생성: 앱 실행에 필요한 파일만 복사하고, 상대경로·키 유출 여부를 검사한다. 배포는 하지 않는다.
import { cpSync, rmSync, mkdirSync, writeFileSync, readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), out = join(root, 'dist');
rmSync(out, { recursive: true, force: true }); mkdirSync(out);
for (const f of ['index.html', 'src', 'assets']) cpSync(join(root, f), join(out, f), { recursive: true });
writeFileSync(join(out, '.nojekyll'), '');
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
const files = walk(out), bad = []; let size = 0;
for (const f of files) {
  size += statSync(f).size; if (!/\.(html|css|js)$/.test(f)) continue; const t = readFileSync(f, 'utf8');
  if (/sk-ant-|AIza[\w-]{20}|sk-[A-Za-z0-9]{20}/.test(t)) bad.push(`${f}: API 키로 보이는 문자열`);
  for (const m of t.matchAll(/(?:\b(?:src|href)="|url\(["']?|from ')([^"')]+)/g)) { const u = m[1]; if (/^(data:|#)/.test(u)) continue; if (/^(\/|https?:)/.test(u)) bad.push(`${f}: 절대 경로 ${u}`); else if (!existsSync(join(dirname(f), u))) bad.push(`${f}: 없는 파일 ${u}`); }
}
if (bad.length) { console.error('빌드 검사 실패\n' + bad.join('\n')); process.exit(1); }
console.log(`dist/ 준비 완료: 파일 ${files.length}개, ${(size / 1048576).toFixed(1)}MB`);
