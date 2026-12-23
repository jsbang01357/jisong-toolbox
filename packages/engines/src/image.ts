import * as jpegDec from '@jsquash/jpeg/decode.js';
import * as jpegEnc from '@jsquash/jpeg/encode.js';
import * as webpDec from '@jsquash/webp/decode.js';
import * as webpEnc from '@jsquash/webp/encode.js';
import * as avifDec from '@jsquash/avif/decode.js';
import * as avifEnc from '@jsquash/avif/encode.js';
import * as pngDec from '@jsquash/png/decode.js';
import * as pngEnc from '@jsquash/png/encode.js';
import resizeWasm, { initResize } from '@jsquash/resize';
import initOxi, { optimise } from '@jsquash/oxipng/codec/pkg/squoosh_oxipng.js';
import { initWasm as initResvg, Resvg } from '@resvg/resvg-wasm';
import { decodeText, fail, L, ToolError, type FileItem, type Kind, type ToolContext } from '@jt/core';
import { once, toBuffer, wasm } from './load.ts';
import { attachIcc, isSrgb, readMeta } from './imagemeta.ts';

export interface Pixels { width: number; height: number; data: Uint8ClampedArray }
export interface Decoded { px: Pixels; icc?: Uint8Array; hadMeta: boolean }
/** 한 변 16384px, 전체 1억 화소까지. 그보다 크면 메모리가 먼저 바닥난다. */
const MAX_PIXELS = 100_000_000;

if (typeof ImageData === 'undefined') (globalThis as any).ImageData = class { data: Uint8ClampedArray; width: number; height: number; colorSpace = 'srgb'; constructor(d: Uint8ClampedArray, w: number, h?: number) { this.data = d; this.width = w; this.height = h ?? d.length / 4 / w; } };
/** 브라우저의 ImageData는 {...p}로 펼치면 크기가 사라진다. 평범한 객체로 바꿔 쓴다. */
const plain = (p: Pixels): Pixels => ({ width: p.width, height: p.height, data: p.data });
const image = (p: Pixels) => new ImageData(p.data as any, p.width, p.height);

const jpegIn = once(async (a) => jpegDec.init(await wasm(a, 'mozjpeg_dec.wasm') as any));
const jpegOut = once(async (a) => jpegEnc.init(await wasm(a, 'mozjpeg_enc.wasm') as any));
const webpIn = once(async (a) => webpDec.init(await wasm(a, 'webp_dec.wasm') as any));
const webpOut = once(async (a) => webpEnc.init(await wasm(a, 'webp_enc.wasm') as any));
const avifIn = once(async (a) => avifDec.init(await wasm(a, 'avif_dec.wasm') as any));
const avifOut = once(async (a) => avifEnc.init(await wasm(a, 'avif_enc.wasm') as any));
const png = once(async (a) => { const m = await wasm(a, 'png.wasm') as any; await pngDec.init(m); await pngEnc.init(m); });
const resizer = once(async (a) => initResize(await wasm(a, 'resize.wasm')));
const oxi = once(async (a) => initOxi(await wasm(a, 'oxipng.wasm') as any));
const resvg = once(async (a) => { await initResvg(await wasm(a, 'resvg.wasm')); return Promise.all(['Pretendard-Regular.otf', 'Pretendard-Bold.otf'].map((f) => a.load(f))); });

/** 머리글만 보고 크기를 먼저 확인한다. 작은 파일로 거대한 화면을 만드는 공격을 막는다. */
export function peekSize(b: Uint8Array, kind: Kind): { width: number; height: number } | undefined {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  try {
    if (kind === 'png') return { width: v.getUint32(16), height: v.getUint32(20) };
    if (kind === 'gif') return { width: v.getUint16(6, true), height: v.getUint16(8, true) };
    if (kind === 'jpeg') for (let i = 2; i < b.length;) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { height: v.getUint16(i + 5), width: v.getUint16(i + 7) }; if (m === 0xff || m === 0xd8 || (m >= 0xd0 && m <= 0xd9)) { i += m === 0xff ? 1 : 2; continue; } i += 2 + v.getUint16(i + 2); }
    if (kind === 'webp') { const t = String.fromCharCode(...b.subarray(12, 16)); if (t === 'VP8X') return { width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) }; if (t === 'VP8 ') return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff }; if (t === 'VP8L') { const n = v.getUint32(21, true); return { width: 1 + (n & 0x3fff), height: 1 + ((n >> 14) & 0x3fff) }; } }
  } catch { /* 잘린 파일은 디코더가 알려 준다 */ }
  return undefined;
}
const tooBig = (w: number, h: number) => { if (w * h > MAX_PIXELS) fail('too-large', `그림이 너무 큽니다 (${w}×${h}). 1억 화소까지 처리합니다.`, `The image is too large (${w}×${h}). The limit is 100 megapixels.`); };

export async function decodeImage(ctx: ToolContext, f: FileItem): Promise<Decoded> {
  const s = peekSize(f.bytes, f.kind); if (s) tooBig(s.width, s.height);
  const meta = readMeta(f.bytes, f.kind); const buf = toBuffer(f.bytes); let px: Pixels;
  try {
    if (f.kind === 'jpeg') { await jpegIn(ctx.assets); px = await jpegDec.default(buf); }
    else if (f.kind === 'png') { await png(ctx.assets); px = await pngDec.default(buf) as Pixels; }
    else if (f.kind === 'webp') { await webpIn(ctx.assets); px = await webpDec.default(buf); }
    else if (f.kind === 'avif') { await avifIn(ctx.assets); px = (await avifDec.default(buf))!; tooBig(px.width, px.height); }
    else if (f.kind === 'svg') px = await renderSvg(ctx, f.bytes, {});
    else return { px: plain(await systemDecode(f)), hadMeta: false };
  } catch (e) { if (e instanceof ToolError) throw e; throw new ToolError('image-damaged', L('그림이 손상되었거나 지원하지 않는 방식으로 저장되어 있습니다.', 'The image is damaged or uses an unsupported encoding.'), e); }
  return { px: orient(plain(px), meta.orientation), icc: meta.icc, hadMeta: !!(meta.exif || meta.xmp || meta.other.length) };
}
/** GIF·BMP·HEIC·TIFF는 브라우저(또는 macOS WebKit)의 디코더를 빌린다. */
async function systemDecode(f: FileItem): Promise<Pixels> {
  const no = () => new ToolError('no-decoder', L(`이 환경은 ${f.kind.toUpperCase()} 읽기를 지원하지 않습니다.${f.kind === 'heic' ? ' HEIC는 macOS 앱이나 Safari에서 열 수 있습니다.' : ''}`, `This environment cannot read ${f.kind.toUpperCase()} files.${f.kind === 'heic' ? ' Use the macOS app or Safari for HEIC.' : ''}`));
  if (typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') throw no();
  let bmp: ImageBitmap; try { bmp = await createImageBitmap(new Blob([toBuffer(f.bytes)])); } catch { throw no(); }
  tooBig(bmp.width, bmp.height); const c = new OffscreenCanvas(bmp.width, bmp.height); const g = c.getContext('2d')!; g.drawImage(bmp, 0, 0); bmp.close();
  return g.getImageData(0, 0, c.width, c.height);
}
export function orient(p: Pixels, o: number): Pixels {
  if (o <= 1) return p;
  const { width: w, height: h } = p; const swap = o >= 5; const W = swap ? h : w, H = swap ? w : h; const src = new Uint32Array(p.data.buffer, p.data.byteOffset, w * h), dst = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let X = x, Y = y; if (o === 2) X = w - 1 - x; else if (o === 3) { X = w - 1 - x; Y = h - 1 - y; } else if (o === 4) Y = h - 1 - y; else if (o === 5) { X = y; Y = x; } else if (o === 6) { X = h - 1 - y; Y = x; } else if (o === 7) { X = h - 1 - y; Y = w - 1 - x; } else if (o === 8) { X = y; Y = w - 1 - x; } dst[Y * W + X] = src[y * w + x]; }
  return { width: W, height: H, data: new Uint8ClampedArray(dst.buffer) };
}
export const hasAlpha = (p: Pixels) => { for (let i = 3; i < p.data.length; i += 4) if (p.data[i] !== 255) return true; return false; };
export function parseColor(s: string): [number, number, number] { const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(s.trim()); if (!m) return fail('color', `색 값이 올바르지 않습니다: ${s}`, `Invalid colour: ${s}`); const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]; return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]; }
export function flattenAlpha(p: Pixels, color = '#ffffff'): Pixels {
  const c = parseColor(color); const d = new Uint8ClampedArray(p.data);
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; if (a < 1) { for (let k = 0; k < 3; k++) d[i + k] = d[i + k] * a + c[k] * (1 - a); d[i + 3] = 255; } }
  return { width: p.width, height: p.height, data: d };
}
export function crop(p: Pixels, x: number, y: number, w: number, h: number): Pixels {
  x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y)); w = Math.min(p.width - x, Math.round(w)); h = Math.min(p.height - y, Math.round(h));
  if (w < 1 || h < 1) fail('crop', '자를 영역이 그림 밖에 있습니다.', 'The crop area is outside the image.');
  const d = new Uint8ClampedArray(w * h * 4); for (let r = 0; r < h; r++) d.set(p.data.subarray(((y + r) * p.width + x) * 4, ((y + r) * p.width + x + w) * 4), r * w * 4);
  return { width: w, height: h, data: d };
}
export async function resize(ctx: ToolContext, p: Pixels, w: number, h: number): Promise<Pixels> {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); tooBig(w, h); if (w === p.width && h === p.height) return p;
  await resizer(ctx.assets); return plain(await resizeWasm(image(p), { width: w, height: h, method: 'lanczos3', premultiply: true, linearRGB: true }));
}
export type OutKind = 'png' | 'jpeg' | 'webp' | 'avif';
export async function encodeImage(ctx: ToolContext, p: Pixels, kind: OutKind, o: { quality?: number; lossless?: boolean; background?: string; icc?: Uint8Array; optimize?: boolean } = {}): Promise<Uint8Array> {
  const alpha = hasAlpha(p); const q = o.quality ?? 82; let out: Uint8Array;
  if (kind === 'jpeg') { await jpegOut(ctx.assets); if (alpha) { ctx.note('info', L(`JPEG는 투명도를 담지 못해 투명한 부분을 배경색(${o.background ?? '#ffffff'})으로 채웠습니다.`, `JPEG has no transparency, so transparent areas were filled with ${o.background ?? '#ffffff'}.`)); p = flattenAlpha(p, o.background); } out = new Uint8Array(await jpegEnc.default(image(p), { quality: q })); }
  else if (kind === 'png') { await png(ctx.assets); out = new Uint8Array(await pngEnc.default(image(p))); if (o.optimize) { await oxi(ctx.assets); out = optimise(out, 2, false, false); } }
  else if (kind === 'webp') { await webpOut(ctx.assets); out = new Uint8Array(await webpEnc.default(image(p), o.lossless ? { lossless: 1, quality: 80 } : { quality: q })); }
  else { await avifOut(ctx.assets); out = new Uint8Array(await avifEnc.default(image(p), o.lossless ? { lossless: true } : { quality: q, speed: 7 })); if (!isSrgb(o.icc)) ctx.note('warn', L('AVIF에는 색상 프로파일을 옮기지 못해 색이 조금 달라 보일 수 있습니다.', 'The colour profile could not be carried into AVIF, so colours may shift slightly.')); }
  return isSrgb(o.icc) ? out : attachIcc(out, kind, o.icc, { width: p.width, height: p.height, alpha });
}
export async function losslessPng(ctx: ToolContext, b: Uint8Array): Promise<Uint8Array> { await oxi(ctx.assets); return optimise(b, 3, false, false); }

/** SVG 안의 외부 주소와 스크립트는 resvg가 아예 읽지 않는다. */
export async function renderSvg(ctx: ToolContext, svg: Uint8Array, o: { width?: number; height?: number; scale?: number; background?: string }): Promise<Pixels> {
  const fonts = await resvg(ctx.assets); const { text } = decodeText(svg); let r: InstanceType<typeof Resvg>;
  const fit = o.width ? { mode: 'width' as const, value: o.width } : o.height ? { mode: 'height' as const, value: o.height } : { mode: 'zoom' as const, value: o.scale ?? 1 };
  try { r = new Resvg(text, { fitTo: fit, background: o.background, font: { fontBuffers: fonts, defaultFontFamily: 'Pretendard', sansSerifFamily: 'Pretendard', serifFamily: 'Pretendard', monospaceFamily: 'Pretendard' } }); }
  catch (e) { throw new ToolError('svg', L(`SVG를 읽을 수 없습니다: ${String((e as Error).message ?? e).slice(0, 200)}`, `Could not read the SVG: ${String((e as Error).message ?? e).slice(0, 200)}`)); }
  tooBig(r.width * (o.scale ?? 1), r.height * (o.scale ?? 1));
  if (/(?:xlink:)?href\s*=\s*["']\s*https?:/i.test(text)) ctx.note('warn', L('SVG가 인터넷에 있는 그림을 가리키고 있어 그 부분은 비워 두었습니다.', 'The SVG references remote images; they were left out.'));
  const img = r.render(); const d = new Uint8ClampedArray(img.pixels); const px = { width: img.width, height: img.height, data: d }; img.free(); r.free();
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; if (a && a < 255) for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, (d[i + k] * 255) / a); } // resvg는 알파를 미리 곱한 값을 준다
  return px;
}
/** Windows 아이콘. 크기별 PNG를 그대로 담는다. */
export function makeIco(pngs: { size: number; bytes: Uint8Array }[]): Uint8Array {
  const head = 6 + 16 * pngs.length; const out = new Uint8Array(head + pngs.reduce((n, p) => n + p.bytes.length, 0)); const v = new DataView(out.buffer);
  v.setUint16(2, 1, true); v.setUint16(4, pngs.length, true); let at = head;
  pngs.forEach((p, i) => { const e = 6 + 16 * i; out[e] = out[e + 1] = p.size >= 256 ? 0 : p.size; v.setUint16(e + 4, 1, true); v.setUint16(e + 6, 32, true); v.setUint32(e + 8, p.bytes.length, true); v.setUint32(e + 12, at, true); out.set(p.bytes, at); at += p.bytes.length; });
  return out;
}
