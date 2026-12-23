import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { makeRefFile, REF_MIN, type FileItem, type HostBridge, type NativePandocRequest } from '@jt/core';
import { App, createRunner, getState, makeFile, say, type AppPlatform, type Dropped, type Engines, type WatchRule } from '@jt/ui';
import '@jt/ui/styles.css';

interface Listing { files: { path: string; name: string; size: number }[]; skipped: { name: string; reason: 'permission' | 'count' | 'size' }[] }
const why = { permission: () => say('읽을 권한이 없는 폴더입니다.', 'No permission to read this folder.'), count: () => say('한 번에 5,000개까지 넣을 수 있습니다.', 'Up to 5,000 files at a time.'), size: () => say('64GB가 넘는 파일은 열 수 없습니다.', 'Files over 64 GB cannot be opened.') };
export async function load(l: Listing): Promise<Dropped> {
  const range = (path: string, start: number, end: number) => invoke<ArrayBuffer>('read_range', { path, start, end }).then((b) => new Uint8Array(b)); const out: Dropped = { files: [], skipped: l.skipped.map((s) => ({ name: s.name, reason: why[s.reason]() })) };
  for (const f of l.files) try { const name = f.name.normalize('NFC'); if (f.size > REF_MIN) { out.files.push(makeRefFile(name, { type: 'path', path: f.path, size: f.size }, await range(f.path, 0, 4096))); continue; } out.files.push(makeFile(name, new Uint8Array(await invoke<ArrayBuffer>('read_file', { path: f.path })))); } catch (e) { const m = (e as { l10n?: { ko: string; en: string } }).l10n; out.skipped.push({ name: f.name, reason: m ? say(m.ko, m.en) : say('파일을 읽지 못했습니다.', 'The file could not be read.') }); }
  return out;
}
const enc = new TextEncoder();
/** [머리말 길이 4바이트][머리말 JSON][내용들] */
const pack = (head: object, parts: Uint8Array[]) => { const h = enc.encode(JSON.stringify(head)); const l = [new Uint8Array(new Uint32Array([h.length]).buffer), h, ...parts]; const all = new Uint8Array(l.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of l) { all.set(p, at); at += p.length; } return all; };
const book: HostBridge['bookframe'] = async (q) => { const b = new Uint8Array(await invoke<ArrayBuffer>('bookframe_build', pack({ config: JSON.parse(q.config), files: q.files.map((f) => ({ name: f.name, len: f.bytes.length })) }, q.files.map((f) => f.bytes)))); const n = new DataView(b.buffer).getUint32(0, true); return { report: new TextDecoder().decode(b.subarray(4, 4 + n)), pdf: b.slice(4 + n) }; };
const host = (pandoc: boolean): HostBridge => ({
  ...(pandoc ? { async pandoc(q: NativePandocRequest) {
    const files = Object.entries(q.files); return new Uint8Array(await invoke<ArrayBuffer>('pandoc_convert', pack({ from: q.from, to: q.to, flags: q.flags, input: q.input.length, files: files.map(([key, f]) => ({ key, name: f.name, len: f.bytes.length })) }, [q.input, ...files.map(([, f]) => f.bytes)])));
  } } : {}),
  readRange: async (path, start, end) => new Uint8Array(await invoke<ArrayBuffer>('read_range', { path, start, end })), tempOpen: () => invoke('temp_open'), tempWrite: (id, b) => invoke('temp_write', b, { headers: { 'x-id': String(id) } }), tempClose: (id, keep) => invoke('temp_close', { id, keep }),
  ocr: (png, langs) => invoke('vision_ocr', png, { headers: { 'x-langs': langs.join(',') } }),
});
const info = await invoke<{ version: string; pandoc: string | null; selftest: string | null; arch: string }>('info'); const bridge = host(!!info.pandoc); if (await invoke<string | null>('bookframe_get')) bridge.bookframe = book;
const base = new URL('engines/', document.baseURI).href; const makeWorker = () => new Worker(new URL('../../../packages/ui/src/worker.ts', import.meta.url), { type: 'module' });
export const exec = createRunner({ platform: 'desktop', host: bridge, settings: () => getState().engine, base, versions: __ENGINES__, makeWorker });
const spread = (files: FileItem[]) => files.flatMap((f) => { const dir = f.name.slice(0, f.name.lastIndexOf('/') + 1); return [f, ...(f.attachments ?? []).map((a) => ({ ...a, name: dir + a.name }))]; });
/** 디스크에 있는 큰 결과는 화면을 거치지 않고 앱이 바로 옮겨 적는다. */
const write = async (id: number, files: FileItem[]) => { const paths: string[] = []; for (const f of spread(files)) paths.push(f.ref?.type === 'path' ? await invoke<string>('write_ref', { id, name: f.name, path: f.ref.path }) : await invoke<string>('write_file', f.ref?.type === 'blob' ? new Uint8Array(await f.ref.blob.arrayBuffer()) : f.bytes, { headers: { 'x-target': String(id), 'x-name': encodeURIComponent(f.name) } })); return paths; };
const RULE: Record<string, [string, string]> = { nested: ['지켜볼 폴더와 결과 폴더는 서로 안에 있을 수 없습니다. 결과가 다시 처리되어 끝나지 않습니다.', 'The two folders cannot be inside each other, or results would be processed again.'], loop: ['다른 규칙과 이어져 끝없이 도는 구성입니다. 결과 폴더를 바꿔 주세요.', 'With your other rules this would loop forever. Choose another results folder.'], 'no-folder': ['폴더가 없습니다. 지웠거나 옮겼는지 확인해 주세요.', 'The folder no longer exists.'], 'not-allowed': ['폴더 고르기 창에서 고른 폴더만 쓸 수 있습니다.', 'Choose the folder with the folder picker.'], 'too-many': ['규칙은 20개까지 만들 수 있습니다.', 'Up to 20 rules.'] };
const rule = <T,>(p: Promise<T>) => p.catch((e) => { const m = RULE[String(e)]; throw new Error(m ? say(...m) : String(e)); });
const platform: AppPlatform = {
  kind: 'desktop', version: info.version, host: bridge, pandocVersion: info.pandoc ?? undefined,
  async save(files, _bundle, ask) {
    const t = await invoke<{ id: number; dir: string } | null>('begin_save', { ask: !!ask }); if (!t) return { paths: [], cancelled: true }; let paths: string[];
    try { paths = await write(t.id, files); } finally { await invoke('end_save', { id: t.id }); }
    return { dir: t.dir, paths };
  },
  async open(o) { const l = await invoke<Listing | null>('pick', { folder: !!o.folder, source: !!o.source }); return l ? load(l) : undefined; },
  onFiles(cb, over, source) {
    let off = false; void invoke('expect_source', { on: !!source }); const take = async () => { for (const l of await invoke<Listing[]>('take_opened')) { const d = await load(l); if (!off) cb(d); } };
    const stop = [listen('opened', () => void take()), listen<boolean>('drag', (e) => over(e.payload))]; void take(); return () => { off = true; stop.forEach((p) => void p.then((f) => f())); };
  },
  reveal: (path) => invoke('reveal', { path }),
  outputDir: { get: () => invoke('output_dir'), choose: async () => (await invoke<string | null>('choose_dir')) ?? undefined, reset: () => invoke('reset_dir') },
  quickAction: { installed: () => invoke('quick_action', { on: null }), set: async (on) => { await invoke('quick_action', { on }); } },
  bookframe: { get: async () => { const p = (await invoke<string | null>('bookframe_get')) ?? undefined; if (p) bridge.bookframe = book; return p; }, choose: async () => { const p = await invoke<string | null>('bookframe_choose').catch((e) => { throw new Error(String(e) === 'not-bookframe' ? say('이름이 bookframe인 실행 파일을 골라 주세요. 보통 BookFrame 폴더의 .venv/bin 안에 있습니다.', 'Choose the program file named bookframe, usually in .venv/bin of the BookFrame folder.') : String(e)); }); if (p) bridge.bookframe = book; return p ?? undefined; }, forget: async () => { await invoke('bookframe_forget'); delete bridge.bookframe; } },
  watch: {
    list: () => invoke('watch_list'), put: (r) => rule(invoke('watch_put', { rule: r })), remove: (id) => invoke('watch_remove', { id }), pick: async () => (await invoke<string | null>('watch_pick')) ?? undefined,
    onTake(cb) { let off = false; const p = listen<{ rule: WatchRule; files: Listing }>('watch', async (e) => { if (off) return; const d = await load(e.payload.files); if (d.files.length) await cb(e.payload.rule, d); else await invoke('watch_done', { id: e.payload.rule.id, count: 0, error: d.skipped[0]?.reason ?? null, at: Date.now() }); }); void p.then(() => { if (!off) void invoke('watch_ready'); }); return () => { off = true; void p.then((f) => f()); }; },
    async done(r, files, error) { let count = 0, why = error; if (files.length) try { const id = await rule(invoke<number>('watch_save', { id: r.id })); try { count = (await write(id, files)).length; } finally { await invoke('end_save', { id }); } } catch (e) { why = (e as Error).message ?? String(e); } await invoke('watch_done', { id: r.id, count, error: why ?? null, at: Date.now() }); },
  },
  notify: (title, body) => invoke('notify', { title, body }), badge: (running, waiting) => invoke('badge', { running, waiting }),
  openUrl: (url) => invoke('open_url', { url }),
  onMenu(cb) { const p = listen<string>('menu', (e) => cb(e.payload)); return () => void p.then((f) => f()); },
};
const engines: Engines = { makeWorker, base, versions: __ENGINES__ };
if (info.selftest) void import('./selftest.ts').then((m) => m.selftest({ exec, load, platform, arch: info.arch }));
createRoot(document.getElementById('root')!).render(<StrictMode><App platform={platform} exec={exec} engines={engines} /></StrictMode>);
