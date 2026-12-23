// Node 전용. 웹 번들에는 들어가지 않는다(index.ts에서 내보내지 않음).
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { AssetLoader, HostBridge, NativePandocRequest } from '@jt/core';

export const nodeAssets = (dir: string): AssetLoader => ({
  async load(name) { return new Uint8Array(gunzipSync(await readFile(path.join(dir, `${name}.gz`)))); },
  baseUrl: (d) => `${path.join(dir, d)}/`,
});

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
