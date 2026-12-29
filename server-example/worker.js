// 선택 기능용 중계 서버 예시(Cloudflare Workers). API 키는 이 서버의 비밀 변수에만 둔다.
// 설정: ALLOWED_ORIGIN(예: https://계정.github.io), 비밀 변수 ANTHROPIC_API_KEY, ACCESS_CODE
import Anthropic from '@anthropic-ai/sdk';
import { TASK } from './task.js';

const str = { type: 'string' }, obj = p => ({ type: 'object', additionalProperties: false, required: Object.keys(p), properties: p }), list = items => ({ type: 'array', items });
const SCHEMA = obj({
  subtitles: list(obj({ text: str, evidence: str })),
  emphasis: list(obj({ blockId: str, quote: str, reason: str })),
  photos: list(obj({ photoId: str, blockIds: list(str), role: { type: 'string', enum: ['cover', 'body'] }, confidence: { type: 'string', enum: ['high', 'medium', 'low'] }, reason: str })),
});
async function same(a, b) { const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), [x, y] = await Promise.all([h(a), h(b)]); let d = 0; x.forEach((v, i) => d |= v ^ y[i]); return d === 0; }

export default {
  async fetch(req, env) {
    const cors = { 'access-control-allow-origin': env.ALLOWED_ORIGIN, 'access-control-allow-headers': 'content-type,x-access-code', 'access-control-allow-methods': 'POST', vary: 'origin' };
    const say = (s, m) => new Response(m, { status: s, headers: { ...cors, 'content-type': 'text/plain; charset=utf-8' } });
    if (req.headers.get('origin') !== env.ALLOWED_ORIGIN) return new Response('허용되지 않은 출처', { status: 403 });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return say(405, 'POST만 가능합니다');
    if (!env.ACCESS_CODE || !await same(req.headers.get('x-access-code') || '', env.ACCESS_CODE)) return say(401, '접속 코드가 다릅니다');
    if (Number(req.headers.get('content-length') || 0) > 20_000_000) return say(413, '사진이 너무 많습니다');
    let d; try { d = await req.json(); } catch { return say(400, '요청 형식 오류'); }
    if (!Array.isArray(d.blocks) || !Array.isArray(d.photos) || d.blocks.length > 300 || d.photos.length > 30) return say(400, '문단이나 사진 수가 한도를 넘었습니다');
    const content = [];
    for (const p of d.photos) { content.push({ type: 'text', text: `${p.id} 설명: ${p.description || '(없음)'}` }); if (p.jpegBase64) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: p.jpegBase64 } }); }
    content.push({ type: 'text', text: '문단:\n' + JSON.stringify(d.blocks) });
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    try {
      const m = await client.beta.messages.stream({
        model: 'claude-opus-5-6', max_tokens: 32000, system: TASK, messages: [{ role: 'user', content }],
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      }).finalMessage();
      if (m.stop_reason !== 'end_turn') return say(502, `분석이 끝까지 되지 않았습니다(${m.stop_reason})`);
      return new Response(m.content.filter(b => b.type === 'text').map(b => b.text).join(''), { headers: { ...cors, 'content-type': 'application/json; charset=utf-8' } });
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) return say(429, '요청이 많습니다. 잠시 뒤 다시 시도하세요');
      if (e instanceof Anthropic.APIError) return say(502, `AI 서비스 오류 ${e.status ?? ''}`);
      return say(500, '중계 서버 오류');
    }
  },
};
