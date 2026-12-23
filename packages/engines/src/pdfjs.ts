import type { PDFDocumentProxy } from 'pdfjs-dist';
import { fail, L, ToolError, type FileItem, type ToolContext } from '@jt/core';
import type { Pixels } from './image.ts';

let lib: Promise<typeof import('pdfjs-dist')> | undefined;
const pdfjs = () => (lib ??= (async () => {
  if (typeof DOMMatrix === 'undefined') { const c = await nodeCanvas(); Object.assign(globalThis, { DOMMatrix: c.DOMMatrix, Path2D: c.Path2D }); if (typeof ImageData === 'undefined') (globalThis as any).ImageData = c.ImageData; }
  // 이미 worker 안이므로 pdf.js가 다시 worker를 띄우지 않고 같은 스레드에서 돌게 한다.
  const w = await import('pdfjs-dist/legacy/build/pdf.worker.mjs' as string); (globalThis as any).pdfjsWorker = w; return import('pdfjs-dist/legacy/build/pdf.mjs' as string);
})());
const nodeCanvas = () => import(/* @vite-ignore */ ['@napi-rs', 'canvas'].join('/')) as Promise<any>;
async function makeCanvas(w: number, h: number): Promise<any> { return typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : (await nodeCanvas()).createCanvas(w, h); }
let node: any; class Factory { create(w: number, h: number) { const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : node.createCanvas(w, h); return { canvas, context: canvas.getContext('2d') }; } reset(c: any, w: number, h: number) { c.canvas.width = w; c.canvas.height = h; } destroy(c: any) { c.canvas.width = c.canvas.height = 0; } }

/** 열린 뒤에 깨진 쪽을 만나면 라이브러리 오류 대신 몇 쪽이 문제인지 알린다. */
function named(doc: PDFDocumentProxy): PDFDocumentProxy {
  const get = doc.getPage.bind(doc);
  doc.getPage = async (n) => { const bad = (e: unknown): never => { if (e instanceof ToolError || (e as Error)?.name === 'AbortError') throw e; throw new ToolError('pdf-damaged', L(`${n}쪽이 손상되어 읽을 수 없습니다.`, `Page ${n} is damaged and cannot be read.`)); }; const p = await get(n).catch(bad); const t = p.getTextContent.bind(p), o = p.getOperatorList.bind(p); p.getTextContent = (a) => t(a).catch(bad); p.getOperatorList = (a) => o(a).catch(bad); return p; };
  return doc;
}
export async function openForReading(ctx: ToolContext, f: FileItem): Promise<PDFDocumentProxy> {
  const p = await pdfjs(); if (typeof OffscreenCanvas === 'undefined') node = await nodeCanvas(); const b = (d: string) => ctx.assets.baseUrl(`pdfjs/${d}`);
  try { return named(await p.getDocument({ data: f.bytes.slice(), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, enableXfa: false, verbosity: 0, cMapUrl: b('cmaps'), cMapPacked: true, standardFontDataUrl: b('standard_fonts'), wasmUrl: b('wasm'), iccUrl: b('iccs'), useWorkerFetch: false, CanvasFactory: Factory, ownerDocument: undefined, isOffscreenCanvasSupported: typeof OffscreenCanvas !== 'undefined' } as any).promise); }
  catch (e) { const n = (e as Error).name; if (n === 'PasswordException') throw new ToolError('pdf-locked', L('암호가 걸린 PDF입니다. 암호를 풀어 다시 저장한 뒤 넣어 주세요.', 'This PDF is password-protected. Remove the password first.')); throw new ToolError('pdf-damaged', L('PDF가 손상되어 열 수 없습니다.', 'The PDF is damaged and cannot be opened.')); }
}
export async function renderPage(doc: PDFDocumentProxy, index: number, dpi: number): Promise<Pixels> {
  const page = await doc.getPage(index + 1); const vp = page.getViewport({ scale: dpi / 72 }); const w = Math.ceil(vp.width), h = Math.ceil(vp.height);
  if (w * h > 100_000_000) fail('too-large', `${index + 1}쪽이 너무 큽니다 (${w}×${h}). 해상도를 낮춰 주세요.`, `Page ${index + 1} is too large (${w}×${h}). Lower the resolution.`);
  const canvas = await makeCanvas(w, h); const g = canvas.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  await page.render({ canvas: null, canvasContext: g, viewport: vp, background: '#fff' } as any).promise; const d = g.getImageData(0, 0, w, h); page.cleanup(); canvas.width = canvas.height = 0;
  return { width: w, height: h, data: new Uint8ClampedArray(d.data.buffer, d.data.byteOffset, d.data.byteLength) };
}
/** 화면에 보여 줄 한 쪽. width는 만들 그림의 너비(px), turn은 더 돌릴 각도다. 작업자 안에서만 쓴다. */
export async function drawPage(doc: PDFDocumentProxy, index: number, width: number, turn = 0): Promise<ImageBitmap> {
  const page = await doc.getPage(index + 1); const rotation = (page.rotate + turn + 360) % 360; const one = page.getViewport({ scale: 1, rotation }); const scale = Math.min(width / one.width, Math.sqrt(24_000_000 / (one.width * one.height))); const vp = page.getViewport({ scale, rotation }); const canvas = new OffscreenCanvas(Math.max(1, Math.round(vp.width)), Math.max(1, Math.round(vp.height))); const g = canvas.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas: null, canvasContext: g, viewport: vp, background: '#fff' } as any).promise; page.cleanup(); return canvas.transferToImageBitmap();
}
export interface Sketch { pages: [number, number][]; marks: { title: string; level: number; page?: number }[] }
/** 쪽 크기(보이는 방향, pt)와 책갈피만 읽는다. */
export async function sketch(doc: PDFDocumentProxy): Promise<Sketch> {
  const pages: Sketch['pages'] = []; for (let i = 1; i <= doc.numPages; i++) { const v = (await doc.getPage(i)).getViewport({ scale: 1 }); pages.push([v.width, v.height]); }
  const marks: Sketch['marks'] = []; const walk = async (l: any[], level: number): Promise<void> => { for (const o of l) { if (marks.length >= 3000 || level > 12) return; let page: number | undefined; try { const d = typeof o.dest === 'string' ? await doc.getDestination(o.dest) : o.dest; const ref = d?.[0]; page = typeof ref === 'number' ? ref : ref ? await doc.getPageIndex(ref) : undefined; } catch { /* 끊긴 책갈피는 쪽 없이 보여 준다 */ } marks.push({ title: String(o.title ?? ''), level, page }); if (o.items?.length) await walk(o.items, level + 1); } }; try { await walk((await doc.getOutline()) ?? [], 0); } catch { /* 책갈피가 망가져도 쪽은 보여 준다 */ } return { pages, marks };
}
export interface Line { text: string; size: number; y: number; x: number }
/** 글자 조각을 줄로 모은다. 낱말 사이가 벌어진 곳에만 칸을 넣고, 세로 간격이 크면 문단을 나눈다. */
export async function pageLines(doc: PDFDocumentProxy, index: number): Promise<Line[]> {
  const page = await doc.getPage(index + 1); const { items } = await page.getTextContent({ includeMarkedContent: false }); const lines: (Line & { end: number })[] = [];
  for (const it of items as any[]) {
    if (!it.str && !it.hasEOL) continue; const [a, b, , , x, y] = it.transform; const size = Math.hypot(a, b) || it.height || 1; const l = lines.at(-1);
    if (l && Math.abs(l.y - y) < Math.max(l.size, size) * 0.5 && x >= l.end - size) { const gap = x - l.end; if (gap > size * 0.18 && !/\s$/.test(l.text) && !/^\s/.test(it.str)) l.text += gap > size * 3 ? '\t' : ' '; l.text += it.str; l.end = x + it.width; l.size = Math.max(l.size, it.str.trim() ? size : 0); }
    else if (it.str.trim()) lines.push({ text: it.str, size, x, y, end: x + it.width });
  }
  page.cleanup(); return lines.map((l) => ({ text: l.text.normalize('NFC').replace(/[ \u00a0]+$/g, ''), size: l.size, x: l.x, y: l.y })).filter((l) => l.text.trim());
}
/** 글자 조각과 자리. 보이는 쪽의 왼쪽 위가 0, 크기가 1인 비율이다. */
export interface Piece { text: string; x: number; y: number; w: number; h: number; /** 글이 가로로 놓였는지 */ flat: boolean }
export async function pagePieces(doc: PDFDocumentProxy, index: number): Promise<Piece[]> {
  const page = await doc.getPage(index + 1); const vp = page.getViewport({ scale: 1 }); const { items } = await page.getTextContent({ includeMarkedContent: false }); const out: Piece[] = [];
  for (const it of items as any[]) { if (!it.str) continue; const m = it.transform; const size = Math.hypot(m[2], m[3]) || it.height || 1, len = Math.hypot(m[0], m[1]) || 1; const ux = m[0] / len, uy = m[1] / len, vx = m[2] / size, vy = m[3] / size; const pts = [[0, -0.25 * size], [it.width, -0.25 * size], [0, size], [it.width, size]].map(([a, b]) => vp.convertToViewportPoint(m[4] + ux * a + vx * b, m[5] + uy * a + vy * b)); const xs = pts.map((p) => p[0] / vp.width), ys = pts.map((p) => p[1] / vp.height); const x = Math.min(...xs), y = Math.min(...ys); const w = Math.max(...xs) - x, h = Math.max(...ys) - y; out.push({ text: it.str, x, y, w, h, flat: w * vp.width >= h * vp.height * 0.8 || it.str.length < 2 }); }
  page.cleanup(); return out;
}
export const pdfOps = async () => (await pdfjs()).OPS as unknown as Record<string, number>;
