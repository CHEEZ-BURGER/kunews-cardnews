// 고대신문 카드뉴스 편집기의 ‘카드뉴스_Figma.json’을 편집 가능한 Figma 요소로 만든다. 네트워크를 쓰지 않는다.
var FAMILIES = ['GoshinGothic', 'Goshin Gothic', '고신고딕', '고신 고딕'];
var FALLBACK = ['Noto Sans KR', 'Noto Sans CJK KR', 'Apple SD Gothic Neo'];
var norm = function (s) { return String(s).replace(/[\s-]/g, '').toLowerCase(); };
function color(hex) { return { r: parseInt(hex.slice(1, 3), 16) / 255, g: parseInt(hex.slice(3, 5), 16) / 255, b: parseInt(hex.slice(5, 7), 16) / 255 }; }
function solid(hex, alpha) { return { type: 'SOLID', color: color(hex), opacity: alpha === undefined ? 1 : alpha }; }

async function pickFonts(styles, allowOther) {
  var list = await figma.listAvailableFontsAsync(), out = {}, other = false;
  var find = function (families, style) {
    for (var i = 0; i < families.length; i++) for (var k = 0; k < list.length; k++) { var f = list[k].fontName; if (norm(f.family) === norm(families[i]) && norm(f.style) === norm(style)) return f; }
    return null;
  };
  var missing = [];
  for (var w in styles) {
    var f = find(FAMILIES, styles[w]);
    if (!f && allowOther) { f = find(FALLBACK, styles[w]) || find(FALLBACK, Number(w) >= 600 ? 'Bold' : 'Regular'); if (f) other = true; }
    if (f) out[w] = f; else missing.push(styles[w]);
  }
  if (missing.length) throw new Error((allowOther ? '고신고딕과 대신 쓸 글꼴을 모두 찾지 못했습니다: ' : '고신고딕(GoshinGothic) 글꼴을 찾지 못했습니다: ') + missing.join(', ') + '. 글꼴을 설치하고 Figma를 다시 열어 주세요.');
  for (var q in out) await figma.loadFontAsync(out[q]);
  return { map: out, other: other };
}

/* ───── 이 파일이 쓰던 텍스트 스타일·색 연결 ─────
   이름이 아니라 값으로 찾는다. 모양이 달라지는 스타일은 연결하지 않고 알린다. 있던 스타일과 요소는 읽기만 한다. */
var KEEP = 'styles-v1';
function near(a, b, d) { return Math.abs(a - b) <= d; }
function hexOf(c) { return '#' + [c.r, c.g, c.b].map(function (v) { return ('0' + Math.round(v * 255).toString(16)).slice(-2); }).join('').toUpperCase(); }
function plain(p) { return p && p.type === 'SOLID' && p.visible !== false && (p.opacity === undefined || p.opacity === 1); }
function lhPx(s) { var v = s.lineHeight; return !v ? null : v.unit === 'PIXELS' ? v.value : v.unit === 'PERCENT' ? s.fontSize * v.value / 100 : null; }
function lsPct(s) { var v = s.letterSpacing; return !v ? 0 : v.unit === 'PERCENT' ? v.value : v.value / s.fontSize * 100; }
function textInfo(s) { return { id: s.id, key: s.key, name: s.name, remote: !!s.remote, font: s.fontName, size: s.fontSize, lh: lhPx(s), ls: lsPct(s), trim: s.leadingTrim === 'CAP_HEIGHT', plain: (!s.textCase || s.textCase === 'ORIGINAL') && (!s.textDecoration || s.textDecoration === 'NONE'), n: 0 }; }
/** Figma Buzz에는 id로 스타일을 읽는 기능이 없다. 쓰인 스타일의 id(S:키,번호)에서 키를 꺼내 불러온다 */
async function styleOf(id) {
  if (figma.getStyleByIdAsync) return await figma.getStyleByIdAsync(id);
  var m = /^S:([^,]+),/.exec(id), s = m ? await figma.importStyleByKeyAsync(m[1]) : null; return s && s.id === id ? s : null;
}
async function collect() {
  var out = { text: [], paint: [], vars: [] }, T = {}, P = {}, V = {}, bound = {}, pages = figma.root ? figma.root.children : [figma.currentPage], i, k;
  var addText = function (s) { if (s && s.type === 'TEXT' && !T[s.id]) out.text.push(T[s.id] = textInfo(s)); }, addPaint = function (s) { if (s && s.type === 'PAINT' && !P[s.id] && s.paints.length === 1 && plain(s.paints[0])) out.paint.push(P[s.id] = { id: s.id, key: s.key, name: s.name, remote: !!s.remote, hex: hexOf(s.paints[0].color), n: 0 }); };
  try { (await figma.getLocalTextStylesAsync()).forEach(addText); } catch (e) {}
  try { (await figma.getLocalPaintStylesAsync()).forEach(addPaint); } catch (e) {}
  // 라이브러리 스타일은 파일 안의 요소가 쓰고 있는 것만 알 수 있다
  var useT = {}, useP = {}, useV = {}, bump = function (o, id) { if (typeof id === 'string' && id) o[id] = (o[id] || 0) + 1; };
  try { figma.skipInvisibleInstanceChildren = true; } catch (e) {}
  for (i = 0; i < pages.length; i++) {
    try { if (pages[i].loadAsync) await pages[i].loadAsync(); } catch (e) { continue; }
    var nodes = []; try { nodes = pages[i].findAll(function (q) { return 'fills' in q; }); } catch (e) {}
    for (k = 0; k < nodes.length; k++) { try {
      var q = nodes[k], f = q.fills, one = Array.isArray(f) && f.length === 1 && plain(f[0]) ? f[0] : null; bump(useP, q.fillStyleId);
      if (one && one.boundVariables && one.boundVariables.color) { var id = one.boundVariables.color.id; bump(useV, id); V[id] = hexOf(one.color); bound[id] = one; }
      if (q.type === 'TEXT') { if (typeof q.textStyleId === 'string') bump(useT, q.textStyleId); else q.getStyledTextSegments(['textStyleId', 'fillStyleId']).forEach(function (g) { bump(useT, g.textStyleId); bump(useP, g.fillStyleId); }); }
    } catch (e) {} }
  }
  for (k in useT) { try { addText(await styleOf(k)); } catch (e) {} if (T[k]) T[k].n = useT[k]; }
  for (k in useP) { try { addPaint(await styleOf(k)); } catch (e) {} if (P[k]) P[k].n = useP[k]; }
  // Buzz에는 색 변수를 읽는 기능도 없다. 같은 색을 쓰는 요소의 연결을 그대로 옮긴다(변수 이름은 알 수 없다)
  if (!figma.variables) { for (k in useV) out.vars.push({ id: k, name: '색 변수 ' + V[k], remote: false, hex: V[k], n: useV[k], paint: JSON.parse(JSON.stringify(bound[k])) }); return out; }
  for (k in useV) { try { var v = await figma.variables.getVariableByIdAsync(k); if (v) out.vars.push({ id: v.id, key: v.key, name: v.name, remote: !!v.remote, hex: V[k], n: useV[k], v: v }); } catch (e) {} }
  try { // 이 파일에만 있는 색 변수(다른 변수를 가리키는 값은 건너뛴다)
    var loc = await figma.variables.getLocalVariablesAsync('COLOR');
    for (k = 0; k < loc.length; k++) { if (useV[loc[k].id]) continue; var c = await figma.variables.getVariableCollectionByIdAsync(loc[k].variableCollectionId), val = c && loc[k].valuesByMode[c.defaultModeId]; if (val && val.r !== undefined && (val.a === undefined || val.a === 1)) out.vars.push({ id: loc[k].id, key: loc[k].key, name: loc[k].name, remote: false, hex: hexOf(val), n: 0, v: loc[k] }); }
  } catch (e) {}
  return out;
}
/** 라이브러리 스타일은 키를 기억해 두면 새 파일에서도 불러올 수 있다. 이 컴퓨터의 플러그인 저장 공간에만 남는다 */
async function remember(S) {
  var old = null; try { old = await figma.clientStorage.getAsync(KEEP); } catch (e) {} old = old || { text: [], paint: [], vars: [] };
  ['text', 'paint', 'vars'].forEach(function (k) { S[k].forEach(function (x) { if (!x.remote || !x.key) return; var y = {}; for (var q in x) if (q !== 'v' && q !== 'id') y[q] = x[q]; old[k] = old[k].filter(function (z) { return z.key !== x.key; }).concat([y]); }); });
  try { await figma.clientStorage.setAsync(KEEP, old); } catch (e) {} return old;
}
function best(list) { return list.sort(function (a, b) { return b.n - a.n; })[0] || null; }
function fitsText(x, l, font) { return x.plain && famOf(x.font.family) === famOf(font.family) && norm(x.font.style) === norm(font.style) && near(x.size, l.size, 0.05); }
function famOf(f) { return FAMILIES.some(function (q) { return norm(q) === norm(f); }) ? 'goshin' : norm(f); } // 고신고딕은 설치 방식에 따라 이름이 한글이거나 영문이다
function sameSpace(x, l) { return x.lh !== null && near(x.lh, l.lh, 0.26) && near(x.ls, l.ls * 100, 0.06); }
/** 한 줄짜리 글은 줄 간격이 달라도 모양이 같다. 자간만 같으면 연결하고 자리는 addText가 맞춘다 */
function lone(l) { return l.lines === 1 && l.runs.length === 1; }
/** 카드에 실제로 쓰이는 글 모양과 색마다 연결할 스타일을 미리 정한다 */
async function linker(data, fonts, make, notes) {
  if (make && !figma.createTextStyle) { make = false; notes.push('Figma Buzz에서는 플러그인이 새 스타일을 만들 수 없어, 맞는 스타일이 없는 것은 값으로만 넣었습니다.'); }
  var S = await collect(), kept = await remember(S), text = {}, paint = {}, used = {}, miss = {}, close = {}, i, k;
  var hit = function (x) { used[x.name] = (used[x.name] || 0) + 1; };
  var importOf = { text: function (x) { return figma.importStyleByKeyAsync(x.key); }, paint: function (x) { return figma.importStyleByKeyAsync(x.key); }, vars: function (x) { return figma.variables.importVariableByKeyAsync(x.key); } };
  var find = async function (kind, ok) { var a = best(S[kind].filter(ok)); if (a) return a; var b = best(kept[kind].filter(ok)); if (!b) return null; try { var r = await importOf[kind](b); if (!r) return null; var y = {}; for (var q in b) y[q] = b[q]; y.id = r.id; if (kind === 'vars') y.v = r; if (kind === 'text' && !ok(textInfo(r))) return null; if (kind === 'paint' && !(r.paints.length === 1 && hexOf(r.paints[0].color) === b.hex)) return null; S[kind].push(y); return y; } catch (e) { return null; } };
  var LABEL = { title: '제목', sub: '부제', text: '본문', credit: '사진 출처' }, COLOR = { '#1D1D1D': '검정', '#FFFAFB': '배경', '#FF205C': '분홍', '#FFFFFF': '흰색' };
  var tk = function (l, w) { return [w, l.size, Math.round(l.lh * 100) / 100, l.ls, lone(l)].join('|'); };
  var wantColor = async function (hex) {
    if (hex in paint) return; paint[hex] = null; var ok = function (x) { return x.hex === hex; }, s = await find('paint', ok), v = s ? null : await find('vars', ok);
    if (s) paint[hex] = { name: s.name, id: s.id }; else if (v) paint[hex] = { name: v.name, v: v.v, paint: v.paint };
    else if (make) { try { var p = figma.createPaintStyle(); p.name = '카드뉴스/' + (COLOR[hex] || hex); p.paints = [solid(hex)]; paint[hex] = { name: p.name, id: p.id }; } catch (e) {} }
  };
  for (i = 0; i < data.cards.length; i++) {
    await wantColor(data.cards[i].bg);
    for (k = 0; k < data.cards[i].layers.length; k++) {
      var l = data.cards[i].layers[k]; if ((l.kind === 'vector' || l.kind === 'text') && l.color) await wantColor(l.color); if (l.kind !== 'text') continue;
      for (var j = 0; j < l.runs.length; j++) {
        var w = l.runs[j].weight, id = tk(l, w); if (id in text) continue; text[id] = null; var font = fonts[w];
        var x = await find('text', function (y) { return fitsText(y, l, font) && sameSpace(y, l); });
        if (!x && lone(l)) x = await find('text', function (y) { return fitsText(y, l, font) && near(y.ls, l.ls * 100, 0.06); });
        if (!x) { var c = best(S.text.filter(function (y) { return fitsText(y, l, font); })); if (c) close[c.name] = (LABEL[l.role] || l.name); }
        if (!x && make) { try { var t = figma.createTextStyle(); t.name = '카드뉴스/' + (LABEL[l.role] || l.name) + (l.role === 'text' && w >= 600 ? ' 굵게' : '') + (l.role === 'credit' && l.size < 33 ? ' ' + l.size : ''); t.fontName = font; t.fontSize = l.size; t.lineHeight = { unit: 'PIXELS', value: l.lh }; t.letterSpacing = { unit: 'PERCENT', value: l.ls * 100 }; try { t.leadingTrim = 'CAP_HEIGHT'; } catch (e) {} x = textInfo(t); S.text.push(x); } catch (e) {} }
        text[id] = x;
      }
    }
  }
  for (k in close) notes.push('‘' + k + '’ 텍스트 스타일은 글꼴과 크기가 ' + close[k] + '과(와) 같지만 줄 간격이나 자간이 달라 연결하지 않았습니다.');
  return {
    /** 성공하면 true. 연결하지 못하면 직접 넣은 값이 그대로 남는다 */
    fill: async function (node, hex) {
      var p = paint[hex]; if (!p) { miss[(COLOR[hex] || '색') + ' ' + hex] = 1; return false; }
      try { if (p.id) await node.setFillStyleIdAsync(p.id); else if (p.paint) node.fills = [p.paint]; else node.fills = [figma.variables.setBoundVariableForPaint(solid(hex), 'color', p.v)]; hit(p); return true; } catch (e) { miss[p.name] = 1; return false; }
    },
    text: async function (node, l) {
      var xs = l.runs.map(function (r) { return text[tk(l, r.weight)]; }), trims = xs.filter(Boolean).map(function (x) { return x.trim; });
      // 자르기 기준이 섞이면 글 위치가 어긋난다. 그때는 카드 규격(대문자 높이 기준)과 같은 것만 연결한다
      if (trims.indexOf(false) >= 0 && (trims.indexOf(true) >= 0 || xs.indexOf(null) >= 0)) xs = xs.map(function (x) { return x && x.trim ? x : null; });
      for (var i = 0; i < xs.length; i++) { var x = xs[i], r = l.runs[i]; if (!x) { miss[(LABEL[l.role] || l.name) + ' 글 모양'] = 1; continue; } try { await figma.loadFontAsync(x.font); if (xs.length === 1) await node.setTextStyleIdAsync(x.id); else await node.setRangeTextStyleIdAsync(r.s, r.e, x.id); hit(x); } catch (e) { miss[x.name] = 1; } }
    },
    report: function () { return { used: Object.keys(used).map(function (k) { return k + ' ' + used[k] + '곳'; }), missed: Object.keys(miss) }; }
  };
}
/** Buzz는 새 요소를 ‘지금 보고 있는 카드’에 붙인다. 그 카드가 잠긴 템플릿이면 새 요소 대신 템플릿 자체가 돌아와, 이어서 고치거나 지우면 템플릿이 망가진다.
    그래서 새 카드로 초점을 옮긴 뒤 만들고, 정말 새 카드 안에 생긴 새 요소인지 확인하기 전에는 아무것도 쓰지 않는다 */
function born(ctx, parent, create) {
  if (!ctx.old) return create();
  figma.currentPage.focusedNode = parent; var now = figma.currentPage.focusedNode; if (!now || now.id !== parent.id) throw new Error('새 카드로 초점을 옮기지 못해 멈췄습니다.');
  var n = create(); if (ctx.old[n.id] || !n.parent || n.parent.id !== parent.id) throw new Error('새 요소가 다른 카드에 생겨 멈췄습니다.'); return n;
}
/** 이번에 만든 카드만 지운다. 있던 요소가 하나라도 들어 있으면 지우지 않는다 */
function discard(f, ctx) { if (ctx.old && (ctx.old[f.id] || f.findAll(function (q) { return ctx.old[q.id]; }).length)) return false; f.remove(); return true; }
function place(node, l, parent) { parent.appendChild(node); node.name = l.name; if (l.kind !== 'text' && l.kind !== 'vector') node.resize(l.w, l.h); node.x = l.x; node.y = l.y; return node; }

/** 줄이 바뀌는 자리가 편집기와 같은지 앞에서부터 잘라 넣어 보며 센다. Figma는 줄 위치를 알려 주지 않는다 */
function movedBreaks(t, l, fonts, linesOf, ctx) {
  if (!l.breaks || !l.breaks.length) return 0;
  var p = t.clone(); if (ctx.old && ctx.old[p.id]) throw new Error('글을 복제하지 못해 멈췄습니다.'); // Buzz에서는 복제한 글이 카드 밖(페이지)에 생긴다
  var moved = 0, count = function (end) {
    p.characters = l.text.slice(0, end); for (var i = 0; i < l.runs.length; i++) { var r = l.runs[i]; if (r.s < end) p.setRangeFontName(r.s, Math.min(r.e, end), fonts[r.weight]); } return linesOf(p);
  };
  try { for (var i = 0; i < l.breaks.length; i++) { var b = l.breaks[i], e = b, n = b + 1; while (e > 0 && /\s/.test(l.text[e - 1])) e--; while (n < l.text.length && /[!-~”’」』》〉】…·]/.test(l.text[n])) n++; if (count(e) !== i + 1 || count(n) !== i + 2) moved++; } } finally { p.remove(); }
  return moved;
}
async function addText(l, parent, ctx, cardName) {
  var fonts = ctx.fonts, notes = ctx.notes;
  var t = born(ctx, parent, function () { return figma.createText(); }); parent.appendChild(t); t.name = l.name;
  t.fontName = fonts[l.runs[0].weight]; t.characters = l.text; t.fontSize = l.size;
  t.letterSpacing = { unit: 'PERCENT', value: l.ls * 100 }; t.lineHeight = { unit: 'PIXELS', value: l.lh };
  t.textAlignHorizontal = l.align; t.fills = [solid(l.color)];
  for (var i = 0; i < l.runs.length; i++) t.setRangeFontName(l.runs[i].s, l.runs[i].e, fonts[l.runs[i].weight]);
  try { t.leadingTrim = 'CAP_HEIGHT'; } catch (e) {}
  var hang = function () { if (!l.hang) return true; try { if (t.hangingPunctuation !== true) t.hangingPunctuation = true; return t.hangingPunctuation === true; } catch (e) { return false; } }; hang(); // 매달린 따옴표
  var cap = l.size * 1448 / 2048, lh = l.lh, trim, ink = function () { try { var b = t.absoluteRenderBounds; return b ? b.y : null; } catch (e) { return null; } };
  var settle = function () { trim = t.leadingTrim === 'CAP_HEIGHT'; t.textAutoResize = 'HEIGHT'; t.resize(l.w, t.height); t.x = l.x; if (lone(l)) lh = lhPx(t) || l.size * 1.2; t.y = trim ? l.y : l.y - (lh - cap) / 2; };
  settle(); var seen = trim ? ink() : null;
  if (ctx.link) {
    await ctx.link.text(t, l); await ctx.link.fill(t, l.color); hang(); settle();
    // 스타일의 줄 간격이나 자르기 기준이 달라도 글자가 보이는 자리는 연결하기 전과 같게 둔다
    var now = seen === null || trim ? null : ink(); if (now !== null) t.y += seen - now;
  }
  var linesOf = function (q) { return Math.round((q.height - (trim ? cap : lh)) / lh) + 1; }, lines = linesOf(t), moved = movedBreaks(t, l, fonts, linesOf, ctx);
  if (!hang()) notes.push(cardName + ' ‘' + l.name + '’: 매달린 따옴표를 켜지 못했습니다. 글자 설정에서 직접 켜 주세요.');
  if (t.characters !== l.text) notes.push(cardName + ' ‘' + l.name + '’: 글자가 원래와 다릅니다.');
  if (lines !== l.lines) notes.push(cardName + ' ‘' + l.name + '’: 줄 수가 ' + l.lines + '줄에서 ' + lines + '줄로 달라졌습니다.');
  else if (moved) notes.push(cardName + ' ‘' + l.name + '’: 줄 수는 같지만 줄바꿈 자리가 ' + moved + '곳 달라졌습니다.');
}
async function addLayer(l, parent, ctx, cardName) {
  if (l.kind === 'text') return await addText(l, parent, ctx, cardName);
  if (l.kind === 'vector') { var v = born(ctx, parent, function () { return figma.createVector(); }); v.vectorPaths = [{ windingRule: 'NONZERO', data: l.d }]; v.fills = [solid(l.color)]; v.strokes = []; place(v, l, parent); if (ctx.link) await ctx.link.fill(v, l.color); return; }
  var r = place(born(ctx, parent, function () { return figma.createRectangle(); }), l, parent);
  if (l.r) { if (l.topOnly) { r.topLeftRadius = l.r; r.topRightRadius = l.r; } else r.cornerRadius = l.r; try { r.cornerSmoothing = l.smooth || 0; } catch (e) {} }
  if (l.kind === 'rect') r.fills = [solid(l.color, l.alpha)];
  if (l.kind === 'gradient') r.fills = [{ type: 'GRADIENT_LINEAR', gradientTransform: [[0, 1, 0], [-1, 0, 1]], gradientStops: l.stops.map(function (s) { var c = color(s.color); return { position: s.at, color: { r: c.r, g: c.g, b: c.b, a: s.alpha } }; }) }];
  if (l.kind === 'image') r.fills = [{ type: 'IMAGE', scaleMode: 'CROP', imageHash: ctx.hash(l.image), imageTransform: [[l.crop.w, 0, l.crop.x], [0, l.crop.h, l.crop.y]] }];
}
async function run(msg) {
  var data = msg.data; if (!data || data.format !== 'kunews-cardnews-figma' || data.version !== 1) throw new Error('카드뉴스 편집기에서 내보낸 ‘카드뉴스_Figma.json’이 아닙니다.');
  var picked = await pickFonts(data.styles, msg.allowOther), hashes = {}, notes = [], made = [], failed = [];
  if (picked.other) notes.push('고신고딕이 없어 다른 글꼴로 넣었습니다. 줄바꿈과 모양이 달라집니다.');
  var ctx = { fonts: picked.map, notes: notes, hash: function (id) { if (!hashes[id]) { if (!msg.images[id]) throw new Error('사진 자료가 없습니다.'); hashes[id] = figma.createImage(msg.images[id]).hash; } return hashes[id]; } };
  if (msg.link !== false) { figma.ui.postMessage({ type: 'scan' }); ctx.link = await linker(data, picked.map, !!msg.make, notes); }
  var buzz = figma.editorType === 'buzz', left = 0, top = 0, row = null, back = null;
  if (buzz) {
    ctx.old = {}; figma.currentPage.findAll(function (q) { ctx.old[q.id] = 1; return false; }); back = figma.currentPage.focusedNode;
  }
  if (!buzz) { var kids = figma.currentPage.children; for (var k = 0; k < kids.length; k++) { if (data.label) { top = Math.max(top, kids[k].y + kids[k].height + 300); left = k ? Math.min(left, kids[k].x) : kids[k].x; } else left = Math.max(left, kids[k].x + kids[k].width + 200); } } // 여러 건을 가져올 때는 아래에 한 줄씩
  for (var i = 0; i < data.cards.length; i++) {
    var c = data.cards[i], f = null; figma.ui.postMessage({ type: 'step', i: i + 1, n: data.cards.length });
    try {
      f = buzz ? figma.buzz.createFrame() : figma.createFrame();
      if (buzz && (ctx.old[f.id] || f.type !== 'FRAME')) { f = null; throw new Error('새 카드가 만들어지지 않아 멈췄습니다.'); }
      // 있던 줄에 섞이지 않게 맨 아래 새 줄에 모은다. 줄은 비면 저절로 사라지므로 그때는 다시 만든다. 안 되면 마지막 줄 끝에 남는다
      if (buzz) { try { if (!row || row.removed) { row = figma.createCanvasRow(); row.name = data.label || data.name || '카드뉴스'; } row.appendChild(f); } catch (x) { row = null; } }
      f.name = (data.label ? data.label + '/' : '') + c.name; f.resize(c.w, c.h); f.clipsContent = true; f.fills = [solid(c.bg)]; if (ctx.link) await ctx.link.fill(f, c.bg);
      if (!buzz) { f.x = left + i * (c.w + 100); f.y = top; }
      for (var j = 0; j < c.layers.length; j++) await addLayer(c.layers[j], f, ctx, c.name);
      made.push(f);
    } catch (e) { if (f && buzz) { try { figma.currentPage.focusedNode = made[0] || back; } catch (x) {} }
      failed.push(c.name + ': ' + (e && e.message ? e.message : e) + (f && !discard(f, ctx) ? ' 있던 요소가 섞여 지우지 않았습니다. 실행 취소로 되돌려 주세요.' : '')); }
    await new Promise(function (r) { setTimeout(r, 0); });
  }
  if (made.length) { if (buzz) figma.currentPage.focusedNode = made[0]; figma.currentPage.selection = made; figma.viewport.scrollAndZoomIntoView(made); }
  figma.ui.postMessage({ type: 'done', made: made.length, total: data.cards.length, failed: failed, notes: notes, styles: ctx.link ? ctx.link.report() : null });
}
figma.showUI(__html__, { width: 380, height: 560 });
figma.ui.onmessage = function (msg) {
  if (msg.type === 'import') run(msg).catch(function (e) { figma.ui.postMessage({ type: 'error', message: e && e.message ? e.message : String(e) }); });
  if (msg.type === 'close') figma.closePlugin();
};
