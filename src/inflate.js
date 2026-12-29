// raw DEFLATE 해제기. HWP 스트림은 끝에 여분 바이트가 붙는 경우가 있어 브라우저 DecompressionStream 대신 사용한다.
const LB = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
const LX = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
const DB = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
const DX = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
const ORD = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
function table(lens) {
  const count = new Uint16Array(16), symbol = new Uint16Array(lens.length), offs = new Uint16Array(16);
  for (const l of lens) count[l]++;
  count[0] = 0;
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
  for (let i = 0; i < lens.length; i++) if (lens[i]) symbol[offs[lens[i]]++] = i;
  return { count, symbol };
}
const FL = table([...Array(288)].map((_, i) => i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8));
const FD = table(Array(30).fill(5));

export function inflateRaw(src, maxOut = 200 * 1024 * 1024) {
  let out = new Uint8Array(Math.max(1024, src.length * 4)), n = 0, pos = 0, bit = 0, cnt = 0;
  const need = k => { if (n + k > maxOut) throw new Error('압축 해제 크기가 너무 큽니다'); if (n + k > out.length) { const t = new Uint8Array(Math.max(out.length * 2, n + k)); t.set(out); out = t; } };
  const bits = k => { let v = bit; while (cnt < k) { if (pos >= src.length) throw new Error('압축 데이터가 중간에 끝났습니다'); v |= src[pos++] << cnt; cnt += 8; } bit = v >>> k; cnt -= k; return v & ((1 << k) - 1); };
  const decode = h => { let code = 0, first = 0, index = 0; for (let len = 1; len < 16; len++) { code |= bits(1); const c = h.count[len]; if (code - c < first) return h.symbol[index + code - first]; index += c; first = (first + c) << 1; code <<= 1; } throw new Error('압축 데이터가 손상되었습니다'); };
  let last;
  do {
    last = bits(1); const type = bits(2);
    if (type === 0) {
      bit = cnt = 0; const len = src[pos] | src[pos + 1] << 8; pos += 4;
      if (pos + len > src.length) throw new Error('압축 데이터가 중간에 끝났습니다');
      need(len); out.set(src.subarray(pos, pos + len), n); n += len; pos += len;
    } else if (type < 3) {
      let L = FL, D = FD;
      if (type === 2) {
        const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, lens = new Array(19).fill(0);
        for (let i = 0; i < nc; i++) lens[ORD[i]] = bits(3);
        const C = table(lens), all = [];
        while (all.length < nl + nd) { const s = decode(C); if (s < 16) all.push(s); else { const p = s === 16 ? all[all.length - 1] : 0; let r = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); while (r--) all.push(p); } }
        L = table(all.slice(0, nl)); D = table(all.slice(nl, nl + nd));
      }
      for (;;) {
        const s = decode(L);
        if (s < 256) { need(1); out[n++] = s; } else if (s === 256) break;
        else { const len = LB[s - 257] + bits(LX[s - 257]), ds = decode(D), dist = DB[ds] + bits(DX[ds]); if (!(dist <= n)) throw new Error('압축 데이터가 손상되었습니다'); need(len); for (let i = 0; i < len; i++, n++) out[n] = out[n - dist]; }
      }
    } else throw new Error('압축 데이터가 손상되었습니다');
  } while (!last);
  return out.subarray(0, n);
}
