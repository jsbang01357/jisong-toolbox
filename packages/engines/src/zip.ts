import { Inflate, zipSync, type Zippable } from 'fflate';
import { fail, L, ToolError, type FileItem } from '@jt/core';

export interface ZipLimits { files: number; total: number; ratio: number }
/** 압축 폭탄을 막는 기본 한도. 비율은 1MB보다 큰 항목에만 적용한다(작은 텍스트는 원래 잘 줄어든다). */
export const LIMITS: ZipLimits = { files: 10_000, total: 1024 ** 3, ratio: 200 };
export interface ZipEntry { name: string; size: number; dir: boolean; skipped?: 'path' | 'link' | 'encrypted' | 'method' }

const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32 = (b: Uint8Array, i: number) => (u16(b, i) | (u16(b, i + 2) << 16)) >>> 0;
const damaged = () => fail('zip-damaged', 'ZIP 파일이 손상되었거나 끝까지 받지 못한 파일입니다.', 'The ZIP file is damaged or incomplete.');

function decodeName(raw: Uint8Array, utf8: boolean): string {
  if (!utf8) { try { return new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { return new TextDecoder('euc-kr').decode(raw); } } // 윈도우에서 만든 한글 ZIP
  return new TextDecoder().decode(raw);
}
/** 절대 경로, 드라이브 문자, '..'가 있으면 풀지 않는다. 고쳐서 풀면 다른 파일을 덮을 수 있기 때문이다. */
export function unsafePath(name: string): boolean {
  const p = name.replace(/\\/g, '/');
  return p.startsWith('/') || /^[a-z]:/i.test(p) || /[\u0000-\u001f]/.test(p) || p.split('/').some((x) => x === '..');
}

/** 중앙 디렉터리를 기준으로 읽고, 헤더에 적힌 크기를 믿지 않고 실제로 풀린 크기를 센다. */
export function readZip(b: Uint8Array, limits: ZipLimits = LIMITS, want?: (name: string) => boolean): { files: Map<string, Uint8Array>; entries: ZipEntry[] } {
  let e = b.length - 22; while (e >= 0 && e > b.length - 66000 && u32(b, e) !== 0x06054b50) e--;
  if (e < 0 || u32(b, e) !== 0x06054b50) damaged();
  const count = u16(b, e + 10); let at = u32(b, e + 16);
  if (count === 0xffff || at === 0xffffffff) fail('zip64', 'ZIP64(4GB 초과 또는 65,535개 초과)는 지원하지 않습니다.', 'ZIP64 archives are not supported.');
  if (count > limits.files) fail('zip-limit', `파일이 너무 많습니다 (${count}개, 한도 ${limits.files}개).`, `Too many entries (${count}, limit ${limits.files}).`);
  const files = new Map<string, Uint8Array>(); const entries: ZipEntry[] = []; let total = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > b.length || u32(b, at) !== 0x02014b50) damaged();
    const flags = u16(b, at + 8), method = u16(b, at + 10), csize = u32(b, at + 20), size = u32(b, at + 24);
    const nl = u16(b, at + 28), xl = u16(b, at + 30), cl = u16(b, at + 32), madeBy = b[at + 5], mode = u32(b, at + 38) >>> 16, off = u32(b, at + 42);
    const name = decodeName(b.subarray(at + 46, at + 46 + nl), !!(flags & 0x800)); at += 46 + nl + xl + cl;
    const entry: ZipEntry = { name, size, dir: /[/\\]$/.test(name) }; entries.push(entry);
    if (unsafePath(name)) { entry.skipped = 'path'; continue; }
    if (madeBy === 3 && (mode & 0xf000) === 0xa000) { entry.skipped = 'link'; continue; }
    if (entry.dir) continue;
    if (flags & 1) { entry.skipped = 'encrypted'; continue; }
    if (method !== 0 && method !== 8) { entry.skipped = 'method'; continue; }
    if (want && !want(name)) continue;
    if (off + 30 > b.length || u32(b, off) !== 0x04034b50) damaged();
    const start = off + 30 + u16(b, off + 26) + u16(b, off + 28); const data = b.subarray(start, start + csize);
    if (data.length !== csize) damaged();
    const over = () => { throw new ToolError('zip-bomb', L(`압축을 풀면 비정상적으로 커지는 파일이라 멈췄습니다: ${name}`, `Stopped: this entry expands to an abnormal size: ${name}`)); };
    let out: Uint8Array;
    if (method === 0) { out = data.slice(); total += out.length; if (total > limits.total) over(); }
    else {
      const chunks: Uint8Array[] = []; let n = 0;
      const inf = new Inflate((c) => { n += c.length; total += c.length; if (total > limits.total || (n > 1048576 && n > csize * limits.ratio)) over(); chunks.push(c); });
      try { for (let p = 0; p < data.length || p === 0; p += 65536) inf.push(data.subarray(p, p + 65536), p + 65536 >= data.length); }
      catch (err) { if (err instanceof ToolError) throw err; damaged(); }
      out = new Uint8Array(n); let p = 0; for (const c of chunks) { out.set(c, p); p += c.length; }
    }
    if (out.length !== size) damaged();
    files.set(name.replace(/\\/g, '/'), out);
  }
  return { files, entries };
}

const STORED = /\.(png|jpe?g|webp|avif|gif|heic|zip|docx|xlsx|epub|pdf|gz|mp[34])$/i;
/** 만들 때의 시각은 넣지 않는다. 같은 입력이면 같은 ZIP이 나온다. */
export function writeZip(files: Iterable<[string, Uint8Array]>, o: { level?: 0 | 6 | 9; first?: string } = {}): Uint8Array {
  const z: Zippable = {}; const mtime = new Date(1980, 0, 1, 12);
  const list = [...files]; if (o.first) list.sort((a, b) => Number(b[0] === o.first) - Number(a[0] === o.first));
  for (const [n, b] of list) z[n] = [b, { level: n === o.first || STORED.test(n) ? 0 : (o.level ?? 6), mtime }];
  return zipSync(z);
}
export const flatten = (files: FileItem[]): [string, Uint8Array][] => files.flatMap((f) => { const dir = f.name.includes('/') ? f.name.slice(0, f.name.lastIndexOf('/') + 1) : ''; return [[f.name, f.bytes] as [string, Uint8Array], ...(f.attachments ?? []).map((a) => [dir + a.name, a.bytes] as [string, Uint8Array])]; });
