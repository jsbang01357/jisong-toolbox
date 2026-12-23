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

export async function openForReading(ctx: ToolContext, f: FileItem): Promise<PDFDocumentProxy> {
  const p = await pdfjs(); if (typeof OffscreenCanvas === 'undefined') node = await nodeCanvas(); const b = (d: string) => ctx.assets.baseUrl(`pdfjs/${d}`);
  try { return await p.getDocument({ data: f.bytes.slice(), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, enableXfa: false, verbosity: 0, cMapUrl: b('cmaps'), cMapPacked: true, standardFontDataUrl: b('standard_fonts'), wasmUrl: b('wasm'), iccUrl: b('iccs'), useWorkerFetch: false, CanvasFactory: Factory, ownerDocument: undefined, isOffscreenCanvasSupported: typeof OffscreenCanvas !== 'undefined' } as any).promise; }
  catch (e) { const n = (e as Error).name; if (n === 'PasswordException') throw new ToolError('pdf-locked', L('암호가 걸린 PDF입니다. 암호를 풀어 다시 저장한 뒤 넣어 주세요.', 'This PDF is password-protected. Remove the password first.')); throw new ToolError('pdf-damaged', L('PDF가 손상되어 열 수 없습니다.', 'The PDF is damaged and cannot be opened.')); }
}
export async function renderPage(doc: PDFDocumentProxy, index: number, dpi: number): Promise<Pixels> {
  const page = await doc.getPage(index + 1); const vp = page.getViewport({ scale: dpi / 72 }); const w = Math.ceil(vp.width), h = Math.ceil(vp.height);
  if (w * h > 100_000_000) fail('too-large', `${index + 1}쪽이 너무 큽니다 (${w}×${h}). 해상도를 낮춰 주세요.`, `Page ${index + 1} is too large (${w}×${h}). Lower the resolution.`);
  const canvas = await makeCanvas(w, h); const g = canvas.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  await page.render({ canvas: null, canvasContext: g, viewport: vp, background: '#fff' } as any).promise; const d = g.getImageData(0, 0, w, h); page.cleanup(); canvas.width = canvas.height = 0;
  return { width: w, height: h, data: new Uint8ClampedArray(d.data.buffer, d.data.byteOffset, d.data.byteLength) };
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
