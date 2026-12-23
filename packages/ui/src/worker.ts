/// <reference lib="webworker" />
// 모든 변환은 이 작업자 안에서 돈다. 취소는 작업자를 통째로 끝내는 방식이라 멈추지 않는 WASM도 확실히 멈춘다.
import { execTask, hostIo, toMessage, type AssetLoader, type EngineSettings, type HostBridge, type Platform, type Task } from '@jt/core';
import { drawPage, findText, gunzip, openForReading, pagePieces, sketch } from '@jt/engines';
import { getTool } from '@jt/tools';
import { webIo } from './opfs.ts';

export type ToWorker = { type: 'run'; id: number; task: Task; platform: Platform; settings: EngineSettings; native: string[]; session: string; base: string; versions: Record<string, { v: string; size: number }> } | { type: 'host'; call: number; ok: boolean; value: unknown } | { type: 'view'; call: number; base: string; ask: ViewAsk };
/** Studio 화면이 쪽을 그려 달라고 부르는 일. 문서를 열어 둔 채 여러 번 답한다. */
export type ViewAsk = { op: 'open'; id: number; bytes: Uint8Array } | { op: 'draw'; id: number; page: number; width: number; turn: number } | { op: 'find'; id: number; terms: string[] } | { op: 'close'; id: number };
export type FromWorker = { type: 'progress'; id: number; f: number; m?: { ko: string; en: string } } | { type: 'done'; id: number; result: unknown } | { type: 'fail'; id: number; code: string; message: { ko: string; en: string } } | { type: 'host'; call: number; method: keyof HostBridge; args: unknown[] } | { type: 'view'; call: number; ok: boolean; value: unknown };
const post = (m: FromWorker, t: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, t);
const waiting = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>(); let calls = 0;
const host = (method: keyof HostBridge) => (...args: unknown[]) => new Promise<any>((ok, no) => { const call = ++calls; waiting.set(call, { ok, no }); post({ type: 'host', call, method, args }); });

const open = new Map<number, Awaited<ReturnType<typeof openForReading>>>();
async function view(ask: ViewAsk, base: string): Promise<{ value: unknown; move?: Transferable[] }> {
  if (ask.op === 'open') { const d = await openForReading({ assets: { baseUrl: (x: string) => `${base}${x}/` } } as Parameters<typeof openForReading>[0], { name: '', kind: 'pdf', bytes: ask.bytes }); open.set(ask.id, d); return { value: await sketch(d) }; }
  const d = open.get(ask.id); if (ask.op === 'close') { open.delete(ask.id); await d?.loadingTask.destroy(); return { value: undefined }; } if (!d) throw new Error('closed');
  if (ask.op === 'draw') { const b = await drawPage(d, ask.page, ask.width, ask.turn); return { value: b, move: [b] }; }
  const out: { page: number; x: number; y: number; w: number; h: number }[] = []; for (let page = 0; page < d.numPages && out.length < 1000; page++) for (const b of findText(await pagePieces(d, page), ask.terms)) out.push({ page, x: b.x, y: b.y, w: b.w, h: b.h }); return { value: out };
}
self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === 'host') { const w = waiting.get(data.call); waiting.delete(data.call); if (data.ok) w?.ok(data.value); else w?.no(new Error(String(data.value))); return; }
  if (data.type === 'view') { try { const r = await view(data.ask, data.base); post({ type: 'view', call: data.call, ok: true, value: r.value }, r.move); } catch (e) { post({ type: 'view', call: data.call, ok: false, value: toMessage(e) }); } return; }
  const { id, task, platform, settings, native, session, base, versions } = data; let floor = 0;
  const progress = (f: number, m?: { ko: string; en: string }) => { floor = Math.max(floor, f); post({ type: 'progress', id, f: floor, m }); };
  progress(0); // 제한 시간은 스크립트를 다 읽은 지금부터 센다
  const assets: AssetLoader = {
    baseUrl: (d) => `${base}${d}/`,
    async load(name) {
      const info = versions[`${name}.gz`]; const res = await fetch(`${base}${name}.gz${info ? `?v=${info.v}` : ''}`).catch(() => undefined);
      if (!res?.ok || !res.body) throw Object.assign(new Error(name), { code: 'engine', l10n: { ko: '변환 엔진을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요. 한 번 받은 엔진은 다음부터 오프라인에서도 씁니다.', en: 'The engine could not be loaded. Check your connection. Once downloaded it also works offline.' } });
      const total = info?.size ?? 0; if (total < 2e6 || platform === 'desktop') return gunzip(new Uint8Array(await res.arrayBuffer()));
      const parts: Uint8Array[] = []; let n = 0; const r = res.body.getReader(); const mb = (x: number) => (x / 1048576).toFixed(1);
      for (;;) { const { done, value } = await r.read(); if (done) break; parts.push(value); n += value.length; progress(floor, { ko: `엔진 준비 중 (처음 한 번만) ${mb(Math.min(n, total))}/${mb(total)}MB`, en: `Preparing engine (first time only) ${mb(Math.min(n, total))}/${mb(total)}MB` }); }
      const all = new Uint8Array(n); let i = 0; for (const p of parts) { all.set(p, i); i += p.length; } return gunzip(all);
    },
  };
  const bridge = Object.fromEntries(native.map((k) => [k, host(k as keyof HostBridge)])) as HostBridge;
  try {
    const r = await execTask(getTool, task, { platform, assets, settings, host: native.length ? bridge : undefined, io: platform === 'desktop' ? hostIo(bridge) : webIo(session) }, progress, new AbortController().signal);
    // 입력에서 넘어온 첨부와 겹칠 수 있으므로 같은 버퍼를 두 번 넘기지 않는다.
    const seen = new Set<ArrayBuffer>(); const walk = (fs: typeof r.files) => fs.forEach((f) => { if (f.bytes.buffer instanceof ArrayBuffer && f.bytes.byteLength === f.bytes.buffer.byteLength) seen.add(f.bytes.buffer); if (f.attachments) walk(f.attachments); }); walk(r.files);
    post({ type: 'done', id, result: r }, [...seen]);
  } catch (e) { post({ type: 'fail', id, ...toMessage(e) }); }
};
