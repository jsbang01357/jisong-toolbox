import { unzlibSync, zlibSync } from 'fflate';
import type { Kind } from '@jt/core';

/** JPEG·PNG·WebP 컨테이너의 부가 정보만 읽고 쓴다. 화소는 건드리지 않는다. */
export interface ImageMeta { icc?: Uint8Array; exif?: Uint8Array; xmp?: Uint8Array; other: string[]; orientation: number }
const u16 = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u32 = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const l32 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const str = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
export const concat = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
const be32 = (n: number) => new Uint8Array([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const le32 = (n: number) => new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24]);
const EXIF = 'Exif\0\0', XMP = 'http://ns.adobe.com/xap/1.0/\0', ICC = 'ICC_PROFILE\0';

interface Seg { marker: number; start: number; end: number }
function jpegSegments(b: Uint8Array): { segs: Seg[]; sos: number } {
  const segs: Seg[] = []; let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff) { const m = b[i + 1]; if (m === 0xff) { i++; continue; } if (m === 0xda) return { segs, sos: i }; if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; } const end = i + 2 + u16(b, i + 2); segs.push({ marker: m, start: i, end }); i = end; }
  return { segs, sos: i };
}
interface Chunk { type: string; start: number; end: number; data: Uint8Array }
function pngChunks(b: Uint8Array): Chunk[] { const r: Chunk[] = []; for (let i = 8; i + 12 <= b.length;) { const n = u32(b, i); const end = i + 12 + n; r.push({ type: str(b, i + 4, 4), start: i, end, data: b.subarray(i + 8, i + 8 + n) }); i = end; } return r; }
function webpChunks(b: Uint8Array): Chunk[] { const r: Chunk[] = []; for (let i = 12; i + 8 <= b.length;) { const n = l32(b, i + 4); const end = Math.min(b.length, i + 8 + n + (n & 1)); r.push({ type: str(b, i, 4), start: i, end, data: b.subarray(i + 8, i + 8 + n) }); i = end; } return r; }

export function exifOrientation(tiff: Uint8Array | undefined): number {
  if (!tiff || tiff.length < 14) return 1;
  const le = tiff[0] === 0x49; const g16 = (i: number) => (le ? tiff[i] | (tiff[i + 1] << 8) : u16(tiff, i)); const g32 = (i: number) => (le ? l32(tiff, i) : u32(tiff, i));
  const ifd = g32(4); const n = g16(ifd);
  for (let k = 0; k < n && ifd + 14 + k * 12 <= tiff.length; k++) { const e = ifd + 2 + k * 12; if (g16(e) === 0x0112) { const v = g16(e + 8); return v >= 1 && v <= 8 ? v : 1; } }
  return 1;
}
/** 방향 값 하나만 든 EXIF. 화소를 다시 압축하지 않고 개인정보만 뺄 때 사진이 눕지 않게 한다. */
const orientationExif = (o: number) => new Uint8Array([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]);

export function readMeta(b: Uint8Array, kind: Kind): ImageMeta {
  const m: ImageMeta = { other: [], orientation: 1 };
  if (kind === 'jpeg') {
    const icc: [number, Uint8Array][] = [];
    for (const s of jpegSegments(b).segs) {
      const d = b.subarray(s.start + 4, s.end);
      if (s.marker === 0xe1 && str(d, 0, 6) === EXIF) m.exif ??= d.subarray(6);
      else if (s.marker === 0xe1 && str(d, 0, XMP.length) === XMP) m.xmp ??= d.subarray(XMP.length);
      else if (s.marker === 0xe2 && str(d, 0, 12) === ICC) icc.push([d[12], d.subarray(14)]);
      else if (s.marker === 0xed) m.other.push('IPTC/Photoshop'); else if (s.marker === 0xfe) m.other.push('Comment'); else if (s.marker > 0xe2 && s.marker < 0xee) m.other.push(`APP${s.marker - 0xe0}`);
    }
    if (icc.length) m.icc = concat(...icc.sort((a, c) => a[0] - c[0]).map((x) => x[1]));
  } else if (kind === 'png') {
    for (const c of pngChunks(b)) {
      if (c.type === 'eXIf') m.exif = c.data; else if (c.type === 'iCCP') { const z = c.data.indexOf(0); try { m.icc = unzlibSync(c.data.subarray(z + 2)); } catch { /* 깨진 프로파일은 무시 */ } }
      else if (['tEXt', 'zTXt', 'iTXt'].includes(c.type)) { const key = str(c.data, 0, Math.max(0, c.data.indexOf(0))); if (key === 'XML:com.adobe.xmp') m.xmp = c.data; else m.other.push(key); } else if (c.type === 'tIME') m.other.push('tIME');
    }
  } else if (kind === 'webp') for (const c of webpChunks(b)) { if (c.type === 'EXIF') m.exif = str(c.data, 0, 6) === EXIF ? c.data.subarray(6) : c.data; else if (c.type === 'ICCP') m.icc = c.data; else if (c.type === 'XMP ') m.xmp = c.data; }
  m.orientation = exifOrientation(m.exif);
  return m;
}

const riff = (chunks: Uint8Array[]) => { const body = concat(bytes('WEBP'), ...chunks); return concat(bytes('RIFF'), le32(body.length), body); };
const rchunk = (t: string, d: Uint8Array) => concat(bytes(t), le32(d.length), d, new Uint8Array(d.length & 1));
function crc(b: Uint8Array): number { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; }
const pchunk = (t: string, d: Uint8Array) => { const td = concat(bytes(t), d); return concat(be32(d.length), td, be32(crc(td))); };

/** 화소를 다시 압축하지 않고 EXIF·GPS·XMP·IPTC·주석을 지운다. 색상 프로파일과 회전 방향은 남긴다. */
export function stripMeta(b: Uint8Array, kind: Kind): Uint8Array {
  const { orientation } = readMeta(b, kind); const keep = orientation !== 1 ? orientationExif(orientation) : undefined;
  if (kind === 'jpeg') {
    const { segs, sos } = jpegSegments(b); const out = [b.subarray(0, 2)];
    if (keep) out.push(concat(new Uint8Array([0xff, 0xe1, 0, keep.length + 8]), bytes(EXIF), keep));
    for (const s of segs) { const icc = s.marker === 0xe2 && str(b, s.start + 4, 12) === ICC; if (s.marker === 0xfe || (s.marker >= 0xe1 && s.marker <= 0xef && s.marker !== 0xee && !icc)) continue; out.push(b.subarray(s.start, s.end)); }
    out.push(b.subarray(sos, jpegEnd(b, sos))); // 끝 표시 뒤에 붙은 데이터(모션 포토 등)도 버린다
    return concat(...out);
  }
  if (kind === 'png') {
    const drop = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']); const out = [b.subarray(0, 8)]; let pending = keep;
    for (const c of pngChunks(b)) {
      if (drop.has(c.type)) continue;
      if (c.type === 'IDAT' && pending) { out.push(pchunk('eXIf', pending)); pending = undefined; }
      out.push(b.subarray(c.start, c.end)); if (c.type === 'IEND') break;
    }
    return concat(...out);
  }
  if (kind === 'webp') {
    const cs = webpChunks(b).filter((c) => c.type !== 'XMP ' && c.type !== 'EXIF').map((c) => { if (c.type !== 'VP8X') return b.subarray(c.start, c.end); const d = c.data.slice(); d[0] = (d[0] & ~0x0c) | (keep ? 0x08 : 0); return rchunk('VP8X', d); });
    if (keep) cs.push(rchunk('EXIF', keep)); return riff(cs);
  }
  return b;
}
function jpegEnd(b: Uint8Array, sos: number): number {
  let i = sos; while (i + 1 < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m === 0xd9) return i + 2; if (m === 0 || m === 0xff || (m >= 0xd0 && m <= 0xd7)) { i += m === 0xff ? 1 : 2; continue; } i += 2 + u16(b, i + 2); }
  return b.length;
}
/** 새로 압축한 그림에 원본의 색상 프로파일을 다시 넣는다. */
export function attachIcc(b: Uint8Array, kind: Kind, icc: Uint8Array | undefined, size: { width: number; height: number; alpha: boolean }): Uint8Array {
  if (!icc) return b;
  if (kind === 'jpeg') { const max = 65519, n = Math.ceil(icc.length / max); if (n > 255) return b; const segs = Array.from({ length: n }, (_, k) => { const d = icc.subarray(k * max, (k + 1) * max); const len = d.length + 16; return concat(new Uint8Array([0xff, 0xe2, len >> 8, len & 255]), bytes(ICC), new Uint8Array([k + 1, n]), d); }); const at = b[2] === 0xff && b[3] === 0xe0 ? 4 + u16(b, 4) : 2; return concat(b.subarray(0, at), ...segs, b.subarray(at)); }
  if (kind === 'png') { const cs = pngChunks(b).filter((c) => !['iCCP', 'sRGB', 'gAMA', 'cHRM'].includes(c.type)); return concat(b.subarray(0, 8), b.subarray(cs[0].start, cs[0].end), pchunk('iCCP', concat(bytes('icc\0\0'), zlibSync(icc))), ...cs.slice(1).map((c) => b.subarray(c.start, c.end))); }
  if (kind === 'webp') { const cs = webpChunks(b).filter((c) => c.type !== 'VP8X' && c.type !== 'ICCP'); const w = size.width - 1, h = size.height - 1; const vp8x = new Uint8Array([0x20 | (size.alpha ? 0x10 : 0), 0, 0, 0, w & 255, (w >> 8) & 255, w >> 16, h & 255, (h >> 8) & 255, h >> 16]); return riff([rchunk('VP8X', vp8x), rchunk('ICCP', icc), ...cs.map((c) => b.subarray(c.start, c.end))]); }
  return b;
}
/** 프로파일 설명에 sRGB가 있으면 일반 화면 색으로 본다. */
export const isSrgb = (icc?: Uint8Array) => !icc || /s\0?R\0?G\0?B/.test(Array.from(icc.subarray(0, 4096), (x) => String.fromCharCode(x)).join(''));
