import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { HostBridge, NativePandocRequest } from '@jt/core';
import { App, createRunner, flatten, getState, makeFile, say, type AppPlatform, type Dropped, type Engines } from '@jt/ui';
import '@jt/ui/styles.css';

interface Listing { files: { path: string; name: string; size: number }[]; skipped: { name: string; reason: 'permission' | 'count' | 'size' }[] }
const why = { permission: () => say('읽을 권한이 없는 폴더입니다.', 'No permission to read this folder.'), count: () => say('한 번에 5,000개까지 넣을 수 있습니다.', 'Up to 5,000 files at a time.'), size: () => say('1GB가 넘는 파일은 열 수 없습니다.', 'Files over 1 GB cannot be opened.') };
export async function load(l: Listing): Promise<Dropped> {
  const out: Dropped = { files: [], skipped: l.skipped.map((s) => ({ name: s.name, reason: why[s.reason]() })) };
  for (const f of l.files) try { out.files.push(makeFile(f.name.normalize('NFC'), new Uint8Array(await invoke<ArrayBuffer>('read_file', { path: f.path })))); } catch (e) { const m = (e as { l10n?: { ko: string; en: string } }).l10n; out.skipped.push({ name: f.name, reason: m ? say(m.ko, m.en) : say('파일을 읽지 못했습니다.', 'The file could not be read.') }); }
  return out;
}
const enc = new TextEncoder();
const host = (pandoc: boolean): HostBridge => ({
  ...(pandoc ? { async pandoc(q: NativePandocRequest) {
    const files = Object.entries(q.files); const head = enc.encode(JSON.stringify({ from: q.from, to: q.to, flags: q.flags, input: q.input.length, files: files.map(([key, f]) => ({ key, name: f.name, len: f.bytes.length })) }));
    const parts = [new Uint8Array(new Uint32Array([head.length]).buffer), head, q.input, ...files.map(([, f]) => f.bytes)]; const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
    return new Uint8Array(await invoke<ArrayBuffer>('pandoc_convert', all));
  } } : {}),
  ocr: (png, langs) => invoke('vision_ocr', png, { headers: { 'x-langs': langs.join(',') } }),
});
const info = await invoke<{ version: string; pandoc: string | null; selftest: string | null; arch: string }>('info'); const bridge = host(!!info.pandoc);
const base = new URL('engines/', document.baseURI).href; const makeWorker = () => new Worker(new URL('../../../packages/ui/src/worker.ts', import.meta.url), { type: 'module' });
export const exec = createRunner({ platform: 'desktop', host: bridge, settings: () => getState().engine, base, versions: __ENGINES__, makeWorker });
const platform: AppPlatform = {
  kind: 'desktop', version: info.version, host: bridge, pandocVersion: info.pandoc ?? undefined,
  async save(files, _bundle, ask) {
    const t = await invoke<{ id: number; dir: string } | null>('begin_save', { ask: !!ask }); if (!t) return { paths: [], cancelled: true }; const paths: string[] = [];
    try { for (const [name, bytes] of flatten(files)) paths.push(await invoke<string>('write_file', bytes, { headers: { 'x-target': String(t.id), 'x-name': encodeURIComponent(name) } })); } finally { await invoke('end_save', { id: t.id }); }
    return { dir: t.dir, paths };
  },
  async open(o) { const l = await invoke<Listing | null>('pick', { folder: !!o.folder }); return l ? load(l) : undefined; },
  onFiles(cb, over) {
    let off = false; const take = async () => { for (const l of await invoke<Listing[]>('take_opened')) { const d = await load(l); if (!off) cb(d); } };
    const stop = [listen('opened', () => void take()), listen<boolean>('drag', (e) => over(e.payload))]; void take(); return () => { off = true; stop.forEach((p) => void p.then((f) => f())); };
  },
  reveal: (path) => invoke('reveal', { path }),
  outputDir: { get: () => invoke('output_dir'), choose: async () => (await invoke<string | null>('choose_dir')) ?? undefined, reset: () => invoke('reset_dir') },
  quickAction: { installed: () => invoke('quick_action', { on: null }), set: async (on) => { await invoke('quick_action', { on }); } },
  openUrl: (url) => invoke('open_url', { url }),
  onMenu(cb) { const p = listen<string>('menu', (e) => cb(e.payload)); return () => void p.then((f) => f()); },
};
const engines: Engines = { makeWorker, base, versions: __ENGINES__ };
if (info.selftest) void import('./selftest.ts').then((m) => m.selftest({ exec, load, platform, arch: info.arch }));
createRoot(document.getElementById('root')!).render(<StrictMode><App platform={platform} exec={exec} engines={engines} /></StrictMode>);
