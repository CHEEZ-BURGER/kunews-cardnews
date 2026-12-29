// Figma ‘카드뉴스’ 양식 실측값. (2026-12 시안 PNG 4장과 겹쳐 비교해 확정, docs/시안-실측.md 참고)
export const W = 1500, H = 2000;
export const FONTS = [ // 고신고딕 v2.350, SIL OFL 1.1
  { family: 'GoshinCard', weight: 400, file: 'GoshinGothic-Regular.woff2' },
  { family: 'GoshinCard', weight: 600, file: 'GoshinGothic-SemiBold.woff2' },
  { family: 'GoshinCard', weight: 700, file: 'GoshinGothic-Bold.woff2' }];
export const CAP = 1448 / 2048;           // 대문자 높이. Figma ‘Cap height to baseline’ 트림 기준
/** Figma는 줄 상자를 대문자 높이로 자를 때 그 높이를 정수로 반올림한다. PDF 기준선: 사진1 본문 1153+33=1186, 사진2·X 본문 1147+33=1180, 제목 1255+83=1338 */
export const capOf = size => Math.round(size * CAP);
/** 모서리 다듬기 60%(iOS식 연속 곡선). PDF 3·4쪽 사진 경로의 제어점을 반지름 15로 나눈 값. 곡선은 모서리에서 반지름의 1.6배까지 이어진다 */
export const SMOOTH = 0.6;
const Q = [1.6, 1.040053, 0.75992, 0.546007, 0.108993, 0.357847, 0.204867];
/** 둥근 상자의 SVG 경로. PNG·Figma용 SVG가 함께 쓴다. topOnly면 위쪽 두 모서리만 둥글다 */
export function roundPath({ x, y, w, h, r }, topOnly = false) {
  const f = v => +v.toFixed(4), R = x + w, B = y + h, [p, a, b, c, d, e, g] = Q.map(v => v * Math.min(r, w / 3.2, h / 3.2)), C = (...n) => 'C' + n.map(f).join(' ');
  const low = topOnly ? `V${f(B)}H${f(x)}` : `V${f(B - p)}${C(R, B - a, R, B - b, R - d, B - c)}${C(R - g, B - e, R - e, B - g, R - c, B - d)}${C(R - b, B, R - a, B, R - p, B)}H${f(x + p)}${C(x + a, B, x + b, B, x + c, B - d)}${C(x + e, B - g, x + g, B - e, x + d, B - c)}${C(x, B - b, x, B - a, x, B - p)}`;
  return `M${f(x + p)} ${f(y)}H${f(R - p)}${C(R - a, y, R - b, y, R - c, y + d)}${C(R - e, y + g, R - g, y + e, R - d, y + c)}${C(R, y + b, R, y + a, R, y + p)}${low}V${f(y + p)}${C(x, y + a, x, y + b, x + d, y + c)}${C(x + g, y + e, x + e, y + g, x + c, y + d)}${C(x + b, y, x + a, y, x + p, y)}Z`;
}
export const T = {
  bg: '#FFFAFB', ink: '#1D1D1D', pink: '#FF205C',
  logo: '#FF205C',        // 내지 한 줄 영문 로고. 전체 템플릿 PDF의 내지(2·3·4·5·7·8·15쪽)와 첨부 PNG 값, 사용자 확인
  textTop: { 1: 1153, 2: 1147, X: 1147 }, // 글 시작 위치. PDF 3쪽(사진1) 기준선 1186, 4·5쪽(사진2·사진X) 1180
  text: { x: 120, w: 1260, size: 46, lh: 75, ls: -0.02, regular: 400, strong: 600 },
  gapHeadBody: 102,      // 소제목 기준선 → 본문 첫 기준선 (시안 3)
  gapPara: 102,          // 같은 카드 안 문단 간격(시안에 없음: 위 값을 준용)
  gapBeforeHead: 122,    // 본문 뒤에 소제목이 올 때(시안에 없음)
  maxBaseline: 1738,     // 소제목+본문 7줄의 마지막 기준선. 아래 로고(1849~)와의 여백 확보
  sub: { x: 120, baseline: 1192, size: 60, ls: -0.03, weight: 400 },
  title: { x: 120, y: 1255, w: 1260, size: 117, lh: 146.25, ls: -0.03, weight: 700, maxBaseline: 1780 },
  photo1: [{ x: 102, y: 250, w: 1296, h: 774, r: 15 }],
  photo2: [{ x: 102, y: 250, w: 638, h: 774, r: 15 }, { x: 760, y: 250, w: 643, h: 774, r: 15 }],
  cover: { x: 0, y: 0, w: W, h: H, r: 0 },
  photoBig: [{ x: 63, y: 250, w: 1375, h: 1500, r: 15 }], // PDF 2쪽 ‘인포그래픽’
  // 전체 템플릿 PDF 1쪽의 그라데이션 함수 값: y 620 #601026 불투명도 0 → y 2000 #FF205C 불투명도 0.9
  grad: { y0: 620, y1: 2000, alpha: 0.9, dark: [96 / 255, 16 / 32, 38 / 92] }, // dark: 끝 색에 대한 시작 색의 비율
  ku: { x: 1264, y: 1821, w: 116, h: 102 },
  word: { x: 544, y: 1851, w: 412, h: 49 }, // 정식 로고(3100×356)를 넣으면 544,1852 412×47. 시안·완성본 3장과 일치
  // 사진 출처: PDF 1쪽(표지)·3쪽(사진1) 값. 흰색, 왼쪽 정렬, 사진 안 왼쪽 위. inX·inY = 사진 모서리에서 글 시작점·기준선까지(120−102, 298−250)
  // 사진2의 출처는 PDF에 없다. inX·inY를 준용한 자리는 추정이며 원본 규격이 아니다. lh(줄 간격)와 아래 AID·한도도 편집기가 정한 값이다
  credit: { size: 33.3, ls: -0.03, weight: 400, color: '#FFFFFF', coverX: 120, coverBaseline: 278, coverW: 1260, inX: 18, inY: 48, lh: 42, minSize: 24, lines: 2, maxLines: 8, minContrast: 3 },
};
/** 사진 출처 가독성 보완. 기본('')은 흰 글자뿐이고 사용자가 고를 때만 쓴다 */
export const AID = { '': '기본 모양', shade: '사진 위쪽 어둡게', box: '글자 뒤 바탕', ink: '검정 글자' };
export const TPL_NAME = { cover: '종합 앞표지', X: '본문-사진X', 1: '본문-사진1', 2: '본문-사진2', full: '사진만', big: '인포그래픽' };
/** 글 없이 사진만 놓는 카드. full: PDF 10쪽 ‘사진만 앞표지’(전면 사진·흰 한 줄 로고), big: PDF 2쪽 ‘인포그래픽’(큰 사진 상자·분홍 로고) */
export const photoOnly = tpl => tpl === 'full' || tpl === 'big';
/** 사진이 카드 전체를 덮는 양식. 출처 자리(120, 278)와 폭이 같다(PDF 1·10쪽) */
export const bleeds = tpl => tpl === 'cover' || tpl === 'full';
export const logoColor = (tpl, d) => bleeds(tpl) ? '#FFFFFF' : d.logo || T.logo;
export const slotsOf = tpl => bleeds(tpl) ? [T.cover] : tpl === 'big' ? T.photoBig : tpl === '1' ? T.photo1 : tpl === '2' ? T.photo2 : [];
