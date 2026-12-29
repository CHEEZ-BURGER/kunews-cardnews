// .hwp(HWP 5.0) / .hwpx 문단 추출. 브라우저 안에서만 동작하며 파일을 어디로도 보내지 않는다.
// 결과: { paragraphs:[{text, size, bold, inTable}], notes:[경고 문자열] }
import { inflateRaw } from './inflate.js';
import { readZip } from './zip.js';

export class DocError extends Error {}
const ALT = ' 한글에서 전체 선택(⌘/Ctrl+A) 후 복사해 ‘텍스트 붙여넣기’에 넣어 주세요.';

export function detect(u8) {
  const h = (...b) => b.every((x, i) => u8[i] === x);
  if (h(0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1)) return 'hwp';
  if (h(0x50, 0x4B, 0x03, 0x04)) return 'zip';
  if (new TextDecoder('latin1').decode(u8.subarray(0, 23)).startsWith('HWP Document File V3')) return 'hwp3';
  return 'unknown';
}
export function parseDocument(u8) {
  const kind = detect(u8);
  try {
    if (kind === 'hwp') return parseHwp(u8);
    if (kind === 'zip') return parseHwpx(u8);
  } catch (e) {
    if (e instanceof DocError) throw e;
    throw new DocError(`파일을 읽는 중 오류가 났습니다(${e.message}). 파일이 손상되었거나 지원하지 않는 구조입니다.` + ALT);
  }
  if (kind === 'hwp3') throw new DocError('한글 97 이전(HWP 3.x) 형식은 지원하지 않습니다. 한글에서 .hwpx로 다시 저장하거나,' + ALT);
  throw new DocError('.hwp / .hwpx 파일이 아닙니다.' + ALT);
}

/* ───── OLE 복합 문서 ───── */
function openCfb(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), u32 = o => dv.getUint32(o, true);
  const ss = 1 << dv.getUint16(30, true), ms = 1 << dv.getUint16(32, true), cutoff = u32(56), END = 0xFFFFFFFA;
  const at = s => (s + 1) * ss;
  const fatSecs = [];
  for (let i = 0; i < 109; i++) { const s = u32(76 + i * 4); if (s < END) fatSecs.push(s); }
  let d = u32(68), guard = 0;
  while (d < END && guard++ < 10000) { for (let i = 0; i < ss / 4 - 1; i++) { const s = u32(at(d) + i * 4); if (s < END) fatSecs.push(s); } d = u32(at(d) + ss - 4); }
  const fat = []; for (const s of fatSecs) for (let i = 0; i < ss / 4; i++) fat.push(u32(at(s) + i * 4));
  const chain = (s, tbl) => { const r = []; while (s < END) { if (r.length > tbl.length) throw new Error('섹터 체인 오류'); r.push(s); s = tbl[s] ?? 0xFFFFFFFE; } return r; };
  const read = s => { const c = chain(s, fat), o = new Uint8Array(c.length * ss); c.forEach((x, i) => o.set(u8.subarray(at(x), at(x) + ss), i * ss)); return o; };
  const dir = read(u32(48)), dd = new DataView(dir.buffer), ents = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const nl = dd.getUint16(o + 64, true);
    ents.push({ name: nl > 1 ? new TextDecoder('utf-16le').decode(dir.subarray(o, o + nl - 2)) : '', type: dir[o + 66], left: dd.getUint32(o + 68, true), right: dd.getUint32(o + 72, true), child: dd.getUint32(o + 76, true), start: dd.getUint32(o + 116, true), size: dd.getUint32(o + 120, true) });
  }
  const mfb = read(u32(60)), md = new DataView(mfb.buffer), mfat = []; for (let i = 0; i + 4 <= mfb.length; i += 4) mfat.push(md.getUint32(i, true));
  const mini = read(ents[0].start), files = new Map(), seen = new Set();
  (function walk(i, path) {
    const stack = [[i, path]];
    while (stack.length) { const [k, p] = stack.pop(); const e = ents[k]; if (!e || seen.has(k)) continue; seen.add(k); stack.push([e.left, p], [e.right, p]); if (e.type === 1) stack.push([e.child, p + e.name + '/']); else if (e.type === 2) files.set(p + e.name, e); }
  })(ents[0].child, '');
  return { names: [...files.keys()], get(n) {
    const e = files.get(n); if (!e) return null;
    if (e.size >= cutoff) return read(e.start).subarray(0, e.size);
    const c = chain(e.start, mfat), o = new Uint8Array(c.length * ms); c.forEach((x, i) => o.set(mini.subarray(x * ms, x * ms + ms), i * ms)); return o.subarray(0, e.size);
  } };
}

/* ───── HWP 5.0 레코드 ───── */
function* records(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let p = 0;
  while (p + 4 <= u8.length) { const h = dv.getUint32(p, true); p += 4; let size = h >>> 20; if (size === 0xFFF) { size = dv.getUint32(p, true); p += 4; } yield { tag: h & 0x3FF, level: h >>> 10 & 0x3FF, data: u8.subarray(p, p + size) }; p += size; }
}
const SKIP_CTRL = { 'head': '머리말', 'foot': '꼬리말', 'fn  ': '각주', 'en  ': '미주', 'tcmt': '숨은 설명' };

function parseHwp(u8) {
  const cfb = openCfb(u8), fh = cfb.get('FileHeader');
  if (!fh || !new TextDecoder('latin1').decode(fh.subarray(0, 17)).startsWith('HWP Document File')) throw new DocError('한글 문서가 아니거나 손상된 파일입니다(예: 옛 Word 문서, 받다 만 파일).' + ALT);
  const flags = new DataView(fh.buffer, fh.byteOffset).getUint32(36, true);
  if (flags & 2) throw new DocError('암호가 걸린 문서는 열 수 없습니다. 암호를 해제해 저장하거나,' + ALT);
  if (flags & 4) throw new DocError('배포용(읽기 전용) 문서는 본문이 암호화되어 지원하지 않습니다.' + ALT);
  if (flags & 0x510) throw new DocError('DRM 또는 인증서로 암호화된 문서는 열 수 없습니다. 보안을 해제해 저장하거나,' + ALT);
  const load = n => { const s = cfb.get(n); return s && (flags & 1 ? inflateRaw(s) : s); };
  const shapes = [];
  for (const r of records(load('DocInfo') || new Uint8Array())) if (r.tag === 21) { const d = new DataView(r.data.buffer, r.data.byteOffset, r.data.byteLength); shapes.push({ size: d.getInt32(42, true) / 100, bold: !!(d.getUint32(46, true) & 2) }); }
  const secs = cfb.names.filter(n => /^BodyText\/Section\d+$/.test(n)).sort((a, b) => +a.match(/\d+$/) - +b.match(/\d+$/));
  if (!secs.length) throw new DocError('본문 영역을 찾지 못했습니다.' + ALT);
  const paragraphs = [], found = new Set();
  for (const s of secs) {
    let cur = null; const ctrls = [];
    const flush = () => { if (cur && !cur.skip) pushLines(paragraphs, cur.chars, shapes, cur.inTable); cur = null; };
    for (const r of records(load(s))) {
      while (ctrls.length && ctrls[ctrls.length - 1].level >= r.level) ctrls.pop();
      if (r.tag === 66) { flush(); cur = { chars: [], pos: [], skip: ctrls.some(c => c.id in SKIP_CTRL), inTable: ctrls.some(c => c.id === 'tbl ') }; }
      else if (r.tag === 67 && cur) decodeText(r.data, cur);
      else if (r.tag === 68 && cur) {
        const d = new DataView(r.data.buffer, r.data.byteOffset, r.data.byteLength), runs = [];
        for (let i = 0; i + 8 <= r.data.length; i += 8) runs.push([d.getUint32(i, true), d.getUint32(i + 4, true)]);
        let k = 0; cur.chars.forEach((c, i) => { while (k + 1 < runs.length && runs[k + 1][0] <= cur.pos[i]) k++; c.shape = runs[k]?.[1]; });
      } else if (r.tag === 71) { const id = String.fromCharCode(...r.data.subarray(0, 4)).split('').reverse().join(''); ctrls.push({ level: r.level, id }); found.add(id); }
    }
    flush();
  }
  return finish(paragraphs, found);
}
function decodeText(data, cur) {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let i = 0; i * 2 + 1 < data.length; i++) {
    const c = dv.getUint16(i * 2, true); let ch = null; const at = i;
    if (c >= 32) ch = String.fromCharCode(c);
    else if (c === 9) { ch = '\t'; i += 7; }
    else if (c === 10) ch = '\n';
    else if (c === 24) ch = '-'; else if (c === 30 || c === 31) ch = ' ';
    else if (![0, 13, 25, 26, 27, 28, 29].includes(c)) i += 7; // 인라인·확장 컨트롤은 8글자를 차지
    if (ch) { cur.chars.push({ ch }); cur.pos.push(at); }
  }
}
function pushLines(out, chars, shapes, inTable) {
  let line = [];
  const emit = () => { const vis = line.filter(c => c.ch.trim()), sh = vis.map(c => shapes[c.shape]).filter(Boolean); out.push({ text: line.map(c => c.ch).join(''), size: sh.length ? Math.max(...sh.map(s => s.size)) : 0, bold: sh.length > 0 && sh.every(s => s.bold), inTable }); line = []; };
  for (const c of chars) c.ch === '\n' ? emit() : line.push(c); emit();
}
function finish(paragraphs, found) {
  const notes = [], skipped = Object.keys(SKIP_CTRL).filter(k => found.has(k)).map(k => SKIP_CTRL[k]);
  if (skipped.length) notes.push(`가져오지 않은 부분: ${skipped.join(', ')}. 기사 본문이라면 ‘문단 추가’로 직접 넣어 주세요.`);
  if (paragraphs.some(p => p.inTable && p.text.trim())) notes.push('표 안의 글은 셀 순서대로 문단으로 풀어 넣었습니다. 순서를 확인해 주세요.');
  if (found.has('gso ')) notes.push('문서 안의 그림은 가져오지 않습니다. 사진은 따로 추가해 주세요. (글상자 글은 포함)');
  if (found.has('eqed')) notes.push('수식은 글자로 가져오지 못합니다. 원문과 대조해 주세요.');
  if (!paragraphs.some(p => p.text.trim())) throw new DocError('문서에서 글자를 찾지 못했습니다(그림이나 스캔본만 있을 수 있습니다).' + ALT);
  return { paragraphs, notes };
}

/* ───── HWPX ───── */
function parseHwpx(u8) {
  const zip = readZip(u8), txt = n => { const f = zip.get(n); return f ? new TextDecoder().decode(f()) : null; };
  if (zip.has('word/document.xml')) throw new DocError('Word(.docx) 파일은 지원하지 않습니다.' + ALT);
  const man = txt('META-INF/manifest.xml');
  if (man && /encryption-data/.test(man)) throw new DocError('암호가 걸리거나 배포용인 .hwpx는 열 수 없습니다.' + ALT);
  const names = [...zip.keys()].filter(n => /^Contents\/section\d+\.xml$/i.test(n)).sort((a, b) => +a.match(/(\d+)\.xml/i)[1] - +b.match(/(\d+)\.xml/i)[1]);
  if (!names.length) throw new DocError('.hwpx 본문(Contents/section*.xml)이 없습니다.' + ALT);
  const xml = s => { const d = new DOMParser().parseFromString(s, 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw new Error('XML 구조 오류'); return d; };
  const shapes = {}, head = txt('Contents/header.xml');
  if (head) for (const e of xml(head).getElementsByTagNameNS('*', 'charPr')) shapes[e.getAttribute('id')] = { size: +e.getAttribute('height') / 100, bold: [...e.children].some(c => c.localName === 'bold') };
  const paragraphs = [], found = new Set(), SK = { header: 'head', footer: 'foot', footNote: 'fn  ', endNote: 'en  ', hiddenComment: 'tcmt' };
  const para = (p, inTable) => {
    let chars = []; const nested = [];
    for (const run of p.children) {
      if (run.localName !== 'run') continue; const shape = run.getAttribute('charPrIDRef');
      const add = s => { for (const ch of s) chars.push({ ch, shape }); };
      const text = n => { for (const c of n.childNodes) { if (c.nodeType === 3 || c.nodeType === 4) add(c.nodeValue); else if (c.nodeType === 1) { const l = c.localName; if (l === 'lineBreak') add('\n'); else if (l === 'tab') add('\t'); else if (l === 'nbSpace' || l === 'fwSpace') add(' '); else if (l === 'hyphen') add('-'); else if (l !== 'deleteBegin' && l !== 'deleteEnd') text(c); } } };
      for (const c of run.children) c.localName === 't' ? text(c) : nested.push(c);
    }
    pushLines(paragraphs, chars, shapes, inTable);
    for (const n of nested) sub(n, inTable);
  };
  const sub = (n, inTable) => {
    const l = n.localName;
    if (l in SK) { found.add(SK[l]); return; }
    if (l === 'pic') found.add('gso '); if (l === 'equation') { found.add('eqed'); return; } if (l === 'tbl') inTable = true;
    for (const c of n.children) c.localName === 'p' ? para(c, inTable) : sub(c, inTable);
  };
  for (const n of names) for (const c of xml(txt(n)).documentElement.children) if (c.localName === 'p') para(c, false);
  return finish(paragraphs, found);
}
