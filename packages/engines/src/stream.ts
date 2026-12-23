// 파일을 통째로 올리지 않고 조각으로 읽고 쓴다. 여기 있는 것만 '나눠 처리'라고 부른다.
import { Deflate, Inflate } from 'fflate';
import { chunksOf, fail, L, MB, safeName, ToolError, type FileItem, type Kind, type Reader, type Sink, type ToolContext } from '@jt/core';
import { LIMITS, unsafePath, type ZipEntry, type ZipLimits } from './zip.ts';

/** 앞부분으로 인코딩을 고른다. 끝이 글자 중간에서 잘릴 수 있어 마지막 몇 바이트는 봐준다. */
export function sniffEncoding(head: Uint8Array, whole: boolean): 'utf-8' | 'utf-16le' | 'utf-16be' | 'euc-kr' {
  if (head[0] === 0xff && head[1] === 0xfe) return 'utf-16le'; if (head[0] === 0xfe && head[1] === 0xff) return 'utf-16be';
  for (const e of ['utf-8', 'euc-kr'] as const) try { new TextDecoder(e, { fatal: true }).decode(head, { stream: !whole }); return e; } catch { /* 다음 */ }
  return fail('encoding', '글자 인코딩을 알 수 없습니다. UTF-8이나 CP949(EUC-KR)로 저장한 파일을 넣어 주세요.', 'Unknown text encoding. Save the file as UTF-8 or CP949 (EUC-KR).');
}
export async function* textChunks(ctx: ToolContext, r: Reader): AsyncGenerator<string> {
  const head = await r.read(0, Math.min(r.size, 4 * MB)); const enc = sniffEncoding(head, r.size <= head.length); if (enc !== 'utf-8') ctx.note('info', L(`${enc === 'euc-kr' ? 'CP949' : 'UTF-16'}로 저장된 글이라 UTF-8로 바꿔 읽었습니다.`, `Read as ${enc === 'euc-kr' ? 'CP949' : 'UTF-16'} and converted to UTF-8.`));
  const d = new TextDecoder(enc, { fatal: true }); let at = 0;
  try { for await (const c of chunksOf(r)) { at += c.length; const t = d.decode(c, { stream: true }); ctx.progress(at / r.size); if (t) yield t; } const t = d.decode(); if (t) yield t; }
  catch (e) { if (e instanceof TypeError) fail('encoding', `파일 중간(${Math.round(at / MB)}MB 부근)에 읽을 수 없는 글자가 있습니다. 인코딩이 섞였거나 손상된 파일입니다.`, `Unreadable characters near ${Math.round(at / MB)} MB. The file mixes encodings or is damaged.`); throw e; }
}
/** 줄을 묶음으로 준다. 모두 이으면 글 전체를 줄바꿈으로 나눈 것과 같다. */
export async function* lineBatches(ctx: ToolContext, r: Reader): AsyncGenerator<string[]> {
  let rest = '', cr = false; for await (let t of textChunks(ctx, r)) { if (cr) { t = `\r${t}`; cr = false; } if (t.endsWith('\r')) { t = t.slice(0, -1); cr = true; } const l = (rest + t).split(/\r\n|\n|\r/); rest = l.pop()!; if (rest.length > 256 * MB) fail('line', '한 줄이 256MB가 넘어 나눠 처리할 수 없습니다.', 'A single line exceeds 256 MB.'); if (l.length) yield l; } yield cr ? [rest, ''] : [rest];
}
/** 글을 모아 두었다가 1MB씩 쓴다. */
export class TextOut { private buf: string[] = []; private n = 0; private enc = new TextEncoder(); constructor(private sink: Sink, bom = false) { if (bom) this.buf.push('\ufeff'); } async add(s: string) { this.buf.push(s); this.n += s.length; if (this.n > MB) await this.flush(); } async flush() { if (this.buf.length) await this.sink.write(this.enc.encode(this.buf.join(''))); this.buf = []; this.n = 0; } async close() { await this.flush(); return this.sink.close(); } }
/** 실패하거나 취소하면 쓰다 만 파일을 지운다. */
export async function withSink(ctx: ToolContext, name: string, kind: Kind, body: (s: Sink) => Promise<FileItem>): Promise<FileItem> { const s = await ctx.io.sink(name, kind); try { return await body(s); } catch (e) { await s.abort().catch(() => {}); throw e; } }

/** RFC 4180 CSV를 조각난 글에서 읽는다. 따옴표 안의 줄바꿈도 값으로 본다. */
export class CsvStream {
  private row: string[] = []; private cell = ''; private quoted = false; private was = false; private pend = ''; constructor(private delim: string) {}
  push(t: string, end = false): string[][] {
    t = this.pend + t; this.pend = ''; const out: string[][] = []; const d = this.delim; let i = 0; const n = t.length;
    while (i < n) {
      if (this.quoted) { const q = t.indexOf('"', i); if (q < 0) { this.cell += t.slice(i); i = n; } else if (q + 1 >= n && !end) { this.cell += t.slice(i, q); this.pend = '"'; i = n; } else if (t[q + 1] === '"') { this.cell += t.slice(i, q + 1); i = q + 2; } else { this.cell += t.slice(i, q); this.quoted = false; i = q + 1; } continue; }
      const c = t[i]; if (c === '"' && !this.cell && !this.was) { this.quoted = true; this.was = true; i++; continue; }
      if (c === d) { this.row.push(this.cell); this.cell = ''; this.was = false; i++; continue; }
      if (c === '\n' || c === '\r') { if (c === '\r') { if (i + 1 >= n && !end) { this.pend = '\r'; break; } if (t[i + 1] === '\n') i++; } i++; this.flush(out); continue; }
      let j = i + 1; while (j < n && t[j] !== d && t[j] !== '\n' && t[j] !== '\r') j++; this.cell += t.slice(i, j); i = j;
    }
    if (end) { if (this.quoted) fail('csv', '따옴표가 닫히지 않은 CSV입니다.', 'The CSV has an unclosed quote.'); if (this.cell || this.row.length || this.was) this.flush(out); } return out;
  }
  private flush(out: string[][]) { this.row.push(this.cell); if (this.row.length > 1 || this.row[0] !== '' || this.was) out.push(this.row); this.row = []; this.cell = ''; this.was = false; }
}
export const guessDelimiter = (head: string): string => { const l = head.split(/\r?\n/).slice(0, 10).filter(Boolean); return [',', '\t', ';', '|'].map((d) => [d, Math.min(...l.map((x) => x.split(d).length))] as const).sort((a, b) => b[1] - a[1])[0][0]; };
export async function* csvRows(ctx: ToolContext, r: Reader, delim?: string): AsyncGenerator<string[][]> { let p: CsvStream | undefined; for await (let t of textChunks(ctx, r)) { if (!p) { t = t.replace(/^\ufeff/, ''); p = new CsvStream(delim || guessDelimiter(t.slice(0, 65536))); } const rows = p.push(t); if (rows.length) yield rows; } const last = p?.push('', true); if (last?.length) yield last; }

/** 겹치는 줄을 찾을 때 줄 전체 대신 106비트 지문만 기억한다. 글자를 담아 두는 것보다 메모리를 훨씬 덜 쓴다. */
export class Seen { private a = new Map<number, number | number[]>(); private count = 0; get size() { return this.count; } add(s: string): boolean { const [x, y] = finger(s); const v = this.a.get(x); if (v === undefined) { this.a.set(x, y); this.count++; return true; } if (typeof v === 'number') { if (v === y) return false; this.a.set(x, [v, y]); this.count++; return true; } if (v.includes(y)) return false; v.push(y); this.count++; return true; } }
export function finger(s: string): [number, number] { let a = 0xdeadbeef, b = 0x41c6ce57, c = 0x9e3779b9, d = 0x85ebca6b; for (let i = 0; i < s.length; i++) { const k = s.charCodeAt(i); a = Math.imul(a ^ k, 2654435761); b = Math.imul(b ^ k, 1597334677); c = Math.imul(c ^ k, 2246822519); d = Math.imul(d ^ k, 3266489917); a = (a << 13) | (a >>> 19); c = (c << 17) | (c >>> 15); } const mix = (x: number, y: number) => { x = Math.imul(x ^ (x >>> 16), 2246822507) ^ Math.imul(y ^ (y >>> 13), 3266489909); y = Math.imul(y ^ (y >>> 16), 2246822507) ^ Math.imul(x ^ (x >>> 13), 3266489909); return 4294967296 * (2097151 & y) + (x >>> 0); }; return [mix(a, b), mix(c, d ^ s.length)]; }

const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; t[i] = c; } return t; })();
const crc = (c: number, b: Uint8Array) => { for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return c; };
const le = (...v: [number, 2 | 4][]) => { const b = new Uint8Array(v.reduce((n, [, k]) => n + k, 0)); const d = new DataView(b.buffer); let i = 0; for (const [x, k] of v) { if (k === 2) d.setUint16(i, x, true); else d.setUint32(i, x >>> 0, true); i += k; } return b; };
const STORED = /\.(png|jpe?g|webp|avif|gif|heic|zip|docx|xlsx|epub|pdf|gz|mp[34]|mov|dmg)$/i;
/** 큰 파일을 나눠 ZIP으로 묶는다. 크기를 모르는 채 쓰므로 data descriptor를 붙인다. */
export async function streamZip(ctx: ToolContext, files: { name: string; item: FileItem }[], out: Sink, level: 0 | 6 | 9 = 6): Promise<void> {
  let at = 0; const w = async (b: Uint8Array) => { at += b.length; if (at > 0xffffffff) fail('zip64', 'ZIP은 4GB까지만 만들 수 있습니다. 파일을 나눠서 묶어 주세요.', 'ZIP files are limited to 4 GB. Split the files.'); await out.write(b); }; const dir: Uint8Array[] = []; const all = files.reduce((n, f) => n + ctx.io.open(f.item).size, 0) || 1; let read = 0; const enc = new TextEncoder(); if (files.length > 65534) fail('zip-limit', '한 ZIP에는 65,534개까지 넣을 수 있습니다.', 'A ZIP can hold up to 65,534 files.');
  for (const f of files) {
    const name = enc.encode(f.name), off = at, r = ctx.io.open(f.item); const store = level === 0 || STORED.test(f.name); const head: [number, 2 | 4][] = [[20, 2], [0x808, 2], [store ? 0 : 8, 2], [0x6000, 2], [0x21, 2]]; await w(le([0x04034b50, 4], ...head, [0, 4], [0, 4], [0, 4], [name.length, 2], [0, 2])); await w(name);
    let c = -1, size = 0, packed = 0; const q: Uint8Array[] = []; const z = store ? undefined : new Deflate({ level }, (b) => { q.push(b); }); const drain = async () => { while (q.length) { const b = q.shift()!; packed += b.length; await w(b); } };
    for await (const b of chunksOf(r)) { c = crc(c, b); size += b.length; read += b.length; if (z) { z.push(b); await drain(); } else { packed += b.length; await w(b); } ctx.progress((0.99 * read) / all); } if (z) { z.push(new Uint8Array(), true); await drain(); }
    c = ~c >>> 0; await w(le([0x08074b50, 4], [c, 4], [packed, 4], [size, 4])); dir.push(le([0x02014b50, 4], [20, 2], ...head, [c, 4], [packed, 4], [size, 4], [name.length, 2], [0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [off, 4]), name);
  }
  const start = at; for (const b of dir) await w(b); await w(le([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [at - start, 4], [start, 4], [0, 2]));
}
const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8); const u32 = (b: Uint8Array, i: number) => (u16(b, i) | (u16(b, i + 2) << 16)) >>> 0;
/** 큰 ZIP을 목록부터 읽고 항목마다 나눠 푼다. 안전 검사는 readZip과 같다. */
export async function streamUnzip(ctx: ToolContext, f: FileItem, limits: ZipLimits = LIMITS, nameOf: (n: string) => string = (n) => n): Promise<{ files: FileItem[]; entries: ZipEntry[] }> {
  const r = ctx.io.open(f); const damaged = () => fail('zip-damaged', 'ZIP 파일이 손상되었거나 끝까지 받지 못한 파일입니다.', 'The ZIP file is damaged or incomplete.'); const tail = await r.read(Math.max(0, r.size - 66000), r.size); let e = tail.length - 22; while (e >= 0 && u32(tail, e) !== 0x06054b50) e--; if (e < 0) damaged();
  const count = u16(tail, e + 10), size = u32(tail, e + 12), at0 = u32(tail, e + 16); if (count === 0xffff || at0 === 0xffffffff) fail('zip64', 'ZIP64(4GB 초과 또는 65,535개 초과)는 지원하지 않습니다.', 'ZIP64 archives are not supported.'); if (count > limits.files) fail('zip-limit', `파일이 너무 많습니다 (${count}개, 한도 ${limits.files}개).`, `Too many entries (${count}, limit ${limits.files}).`); if (size > 64 * MB || at0 + size > r.size) damaged();
  const b = await r.read(at0, at0 + size); const entries: ZipEntry[] = [], files: FileItem[] = []; let at = 0, total = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > b.length || u32(b, at) !== 0x02014b50) damaged(); const flags = u16(b, at + 8), method = u16(b, at + 10), csize = u32(b, at + 20), usize = u32(b, at + 24), nl = u16(b, at + 28), xl = u16(b, at + 30), cl = u16(b, at + 32), made = b[at + 5], mode = u32(b, at + 38) >>> 16, off = u32(b, at + 42), raw = b.subarray(at + 46, at + 46 + nl); at += 46 + nl + xl + cl;
    let name: string; try { name = new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { name = new TextDecoder('euc-kr').decode(raw); } const en: ZipEntry = { name, size: usize, dir: /[/\\]$/.test(name) }; entries.push(en); if (unsafePath(name)) { en.skipped = 'path'; continue; } if (made === 3 && (mode & 0xf000) === 0xa000) { en.skipped = 'link'; continue; } if (en.dir) continue; if (flags & 1) { en.skipped = 'encrypted'; continue; } if (method !== 0 && method !== 8) { en.skipped = 'method'; continue; }
    const h = await r.read(off, off + 30); if (h.length < 30 || u32(h, 0) !== 0x04034b50) damaged(); const start = off + 30 + u16(h, 26) + u16(h, 28); if (start + csize > r.size) damaged(); const over = (): never => { throw new ToolError('zip-bomb', L(`압축을 풀면 비정상적으로 커지는 파일이라 멈췄습니다: ${name}`, `Stopped: this entry expands to an abnormal size: ${name}`)); };
    const target = safeName(nameOf(name)); const { kindOf } = await import('@jt/core');
    files.push(await withSink(ctx, target, kindOf(target), async (s) => { let n = 0; const q: Uint8Array[] = []; const inf = method === 8 ? new Inflate((c) => { n += c.length; total += c.length; if (total > limits.total || (n > MB && n > csize * limits.ratio)) over(); q.push(c); }) : undefined;
      for (let p = 0; p < csize; p += MB) { const c = await r.read(start + p, start + Math.min(csize, p + MB)); if (inf) { try { inf.push(c, p + MB >= csize); } catch (x) { if (x instanceof ToolError) throw x; damaged(); } while (q.length) await s.write(q.shift()!); } else { n += c.length; total += c.length; if (total > limits.total) over(); await s.write(c); } ctx.progress(Math.min(0.99, (start + p) / r.size)); } if (n !== usize) damaged(); return s.close(); }));
  }
  return { files, entries };
}
/** 큰 파일을 정한 크기로 자른다. 순서대로 이어 붙이면 원본과 같다. */
export async function streamSplit(ctx: ToolContext, f: FileItem, size: number, nameOf: (i: number, n: number) => string): Promise<FileItem[]> { const r = ctx.io.open(f); const n = Math.ceil(r.size / size); if (n > 999) fail('too-many', `조각이 ${n}개나 됩니다. 크기를 키워 주세요.`, `This would create ${n} parts. Use a larger size.`); const out: FileItem[] = []; for (let i = 0; i < n; i++) out.push(await withSink(ctx, nameOf(i, n), 'other', async (s) => { for (let p = i * size; p < Math.min(r.size, (i + 1) * size); p += 4 * MB) { await s.write(await r.read(p, Math.min(r.size, (i + 1) * size, p + 4 * MB))); ctx.progress(p / r.size); } return s.close(); })); return out; }
