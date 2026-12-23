// 하는 일은 하나, 나눠 올린 DMG를 이어 붙여 내보내는 것이다. 나머지 주소는 이 코드를 거치지 않고 정적 파일이 바로 나간다.
interface Env { ASSETS: { fetch(url: URL | Request): Promise<Response> } }
interface Index { files: { name: string; size: number; sha256: string; parts: string[] }[] }
declare class FixedLengthStream extends TransformStream<Uint8Array, Uint8Array> { constructor(size: number) }

export default {
  async fetch(req: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
    const url = new URL(req.url); if (!url.pathname.endsWith('.dmg')) return env.ASSETS.fetch(req);
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    const get = (p: string) => env.ASSETS.fetch(new URL(`/download/${p}`, url)); const index = await get('index.json'); const f = index.ok ? ((await index.json()) as Index).files.find((x) => url.pathname === `/download/${x.name}`) : undefined;
    if (!f) return new Response('Not found', { status: 404 });
    const etag = `"${f.sha256}"`; const headers = { 'Content-Type': 'application/x-apple-diskimage', 'Content-Disposition': `attachment; filename="${f.name}"`, 'Content-Length': String(f.size), 'Cache-Control': 'public, no-cache', ETag: etag, 'X-Content-Type-Options': 'nosniff', 'Strict-Transport-Security': 'max-age=31536000' };
    if (req.headers.get('If-None-Match')?.includes(etag)) return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': headers['Cache-Control'] } });
    if (req.method === 'HEAD') return new Response(null, { headers });
    const { readable, writable } = new FixedLengthStream(f.size);
    ctx.waitUntil((async () => { try { for (const p of f.parts) { const r = await get(p); if (!r.ok || !r.body) throw new Error(p); await r.body.pipeTo(writable, { preventClose: true }); } await writable.close(); } catch (e) { await writable.abort(e).catch(() => {}); } })());
    return new Response(readable, { headers });
  },
};
