// Node 전용. 웹 번들에는 들어가지 않는다(index.ts에서 내보내지 않음).
import { execFile } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { memoryIo, REF_MIN, type AssetLoader, type FileIo, type HostBridge, type NativePandocRequest } from '@jt/core';

export const nodeAssets = (dir: string): AssetLoader => ({
  async load(name) { return new Uint8Array(gunzipSync(await readFile(path.join(dir, `${name}.gz`)))); },
  baseUrl: (d) => `${path.join(dir, d)}/`,
});

/** 파일을 조각으로 읽고, 결과는 임시 폴더에 쓴다. clean을 부르거나 프로그램이 끝나면 지운다. */
export function nodeIo(): FileIo & { clean(): void } {
  let dir: string | undefined; let n = 0; const clean = () => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = undefined; }; process.once('exit', clean);
  return {
    clean,
    open(f) { if (f.ref?.type !== 'path') return memoryIo.open(f); const { path: p, size } = f.ref; return { size, async read(a, b) { const h = await open(p, 'r'); try { const out = new Uint8Array(Math.max(0, Math.min(b, size) - a)); let at = 0; while (at < out.length) { const { bytesRead } = await h.read(out, at, out.length - at, a + at); if (!bytesRead) break; at += bytesRead; } return at === out.length ? out : out.subarray(0, at); } finally { await h.close(); } } }; },
    async sink(name, kind) {
      dir ??= await mkdtemp(path.join(tmpdir(), 'jt-big-')); const p = path.join(dir, String(++n)); const h = await open(p, 'wx', 0o600); let size = 0;
      return { write: async (c) => { for (let i = 0; i < c.length; ) { const r = await h.write(c, i); i += r.bytesWritten; } size += c.length; }, close: async () => { await h.close(); if (size >= REF_MIN) return { name, kind, bytes: new Uint8Array(), ref: { type: 'path', path: p, size } }; const bytes = new Uint8Array(await readFile(p)); await rm(p, { force: true }); return { name, kind, bytes }; }, abort: async () => { await h.close().catch(() => {}); await rm(p, { force: true }); } };
    },
  };
}
// 허용한 옵션만 인자로 바꾼다. Lua 필터, --metadata-file, --extract-media 같은 것은 아예 전달할 길이 없다.
const FLAG = new Set(['wrap', 'standalone', 'table-of-contents', 'number-sections', 'citeproc', 'track-changes', 'html-math-method', 'split-level', 'syntax-highlighting']);
const FILE = new Set(['bibliography', 'csl', 'reference-doc', 'epub-cover-image']);
const FORMAT = /^[a-z0-9_]+([+-][a-z0-9_]+)*$/;
export function pandocArgs(req: NativePandocRequest, dir: string): string[] {
  if (!FORMAT.test(req.from) || !FORMAT.test(req.to)) throw new Error('format');
  const args = ['--sandbox', `--from=${req.from}`, `--to=${req.to}`, `--output=${path.join(dir, 'output')}`];
  for (const [k, v] of Object.entries(req.flags)) { if (!FLAG.has(k)) throw new Error(`flag: ${k}`); if (v === false) continue; if (k === 'html-math-method') args.push(`--${v}`); else args.push(v === true ? `--${k}` : `--${k}=${v}`); }
  for (const k of Object.keys(req.files)) { if (!FILE.has(k)) throw new Error(`file: ${k}`); args.push(`--${k}=${path.join(dir, `f_${k}${path.extname(req.files[k].name).replace(/[^.a-z0-9]/gi, '')}`)}`); }
  return [...args, path.join(dir, 'input')];
}
export const PANDOC_PATHS = ['/opt/homebrew/bin/pandoc', '/usr/local/bin/pandoc', '/usr/bin/pandoc'];
export function nodeHost(bin = PANDOC_PATHS.find((p) => existsSync(p))): HostBridge | undefined {
  if (!bin) return undefined;
  return { async pandoc(req) {
    const dir = await mkdtemp(path.join(tmpdir(), 'jt-'));
    try {
      await writeFile(path.join(dir, 'input'), req.input, { mode: 0o600 });
      for (const [k, f] of Object.entries(req.files)) await writeFile(path.join(dir, `f_${k}${path.extname(f.name).replace(/[^.a-z0-9]/gi, '')}`), f.bytes, { mode: 0o600 });
      const args = pandocArgs(req, dir);
      await new Promise<void>((ok, no) => execFile(bin, args, { cwd: dir, env: { HOME: dir, PATH: '/usr/bin:/bin', LANG: 'en_US.UTF-8' }, timeout: 180_000, maxBuffer: 1 << 20 }, (e, _o, err) => (e ? no(new Error(String(err).slice(0, 500) || e.message)) : ok())));
      return new Uint8Array(await readFile(path.join(dir, 'output')));
    } finally { await rm(dir, { recursive: true, force: true }); }
  } };
}
