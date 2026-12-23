import { decodePDFRawStream, degrees, EncryptedPDFError, PDFArray, PDFDict, PDFDocument, PDFInvalidObject, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream } from '@cantoo/pdf-lib';
import { fail, L, ToolError, type FileItem, type ToolContext } from '@jt/core';
import { decodeImage, encodeImage, resize, type Pixels } from './image.ts';

export async function openPdf(f: FileItem): Promise<PDFDocument> {
  try { const d = await PDFDocument.load(f.bytes, { updateMetadata: false, throwOnInvalidObject: false }); for (const x of d.getPages()) try { x.getMediaBox(); } catch { x.node.set(PDFName.of('MediaBox'), d.context.obj([0, 0, 612, 792])); } return d; } // 잘린 파일은 열리고도 쪽 목록이 없을 수 있다. 크기가 깨진 쪽은 뷰어들처럼 Letter로 본다
  catch (e) {
    if (e instanceof EncryptedPDFError || /encrypt|password/i.test(String((e as Error).message))) throw new ToolError('pdf-locked', L('암호가 걸린 PDF입니다. ‘PDF 암호 풀기’로 암호를 푼 뒤 넣어 주세요.', 'This PDF is password-protected. Unlock it with "Unlock PDF" first.'));
    throw new ToolError('pdf-damaged', L('PDF가 손상되어 열 수 없습니다.', 'The PDF is damaged and cannot be opened.'));
  }
}
/** 사용자가 아는 암호로 열어 암호 없는 문서로 만든다. */
export async function unlockPdf(f: FileItem, password: string): Promise<PDFDocument> {
  try {
    const d = await PDFDocument.load(f.bytes, { updateMetadata: false, throwOnInvalidObject: false, password });
    // 라이브러리가 읽지 못해 원본 그대로 들고 있는 옛 상호 참조와 암호 사전을 버린다. 남으면 풀어도 다시 잠긴 파일이 된다.
    for (const [r, o] of d.context.enumerateIndirectObjects()) { if (o instanceof PDFInvalidObject) { const b = new Uint8Array(o.sizeInBytes()); o.copyBytesInto(b, 0); if (/\/XRef\b/.test(new TextDecoder('latin1').decode(b))) d.context.delete(r); } else if (o instanceof PDFDict && o.get(PDFName.of('Filter')) === PDFName.of('Standard') && o.has(PDFName.of('O')) && o.has(PDFName.of('U'))) d.context.delete(r); }
    return d;
  }
  catch (e) { if (e instanceof EncryptedPDFError || /encrypt|password/i.test(String((e as Error).message))) throw new ToolError('password', L('암호가 맞지 않습니다.', 'The password is not correct.')); throw new ToolError('pdf-damaged', L('PDF가 손상되었거나 지원하지 않는 방식으로 암호화되어 있습니다.', 'The PDF is damaged or uses an unsupported encryption.')); }
}
/** 읽을 때 딸려 온 옛 상호 참조 스트림은 버린다. 남기면 다음에 열 때 옛 암호 표시나 문서 정보를 다시 읽는다. */
const dropOldXref = (d: PDFDocument) => { for (const [r, o] of d.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream && o.dict.get(PDFName.of('Type')) === PDFName.of('XRef')) d.context.delete(r); return d; };
export const savePdf = async (d: PDFDocument) => new Uint8Array(await dropOldXref(d).save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false }));

export function isSigned(d: PDFDocument): boolean { const f = d.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict); const fl = f?.lookupMaybe(PDFName.of('SigFlags'), PDFNumber)?.asNumber() ?? 0; return !!(fl & 1) || d.catalog.has(PDFName.of('Perms')); }
export const noteSigned = (ctx: ToolContext) => ctx.note('warn', L('전자서명이 있던 PDF입니다. 고친 파일에서는 서명이 무효입니다.', 'The PDF was signed. The signature is no longer valid.'));
/** '1-3, 5, 8-' 같은 쪽 범위. 적은 순서를 지킨다. */
export function parsePages(spec: string, total: number): number[] {
  const s = spec.trim(); if (!s) return Array.from({ length: total }, (_, i) => i); const out: number[] = [];
  for (const part of s.split(/[,\s]+/).filter(Boolean)) {
    const m = /^(\d+)?(-|~)?(\d+)?$/.exec(part); if (!m || (!m[1] && !m[3])) fail('pages', `쪽 범위를 읽을 수 없습니다: ${part} (예: 1-3, 5, 8-)`, `Cannot read the page range: ${part} (e.g. 1-3, 5, 8-)`);
    const a = m![1] ? Number(m![1]) : 1; const b = m![2] ? (m![3] ? Number(m![3]) : total) : a;
    if (a < 1 || b < 1 || a > total || b > total) fail('pages', `없는 쪽입니다: ${part} (전체 ${total}쪽)`, `Page out of range: ${part} (${total} pages)`);
    const step = a <= b ? 1 : -1; for (let p = a; p !== b + step; p += step) out.push(p - 1);
  }
  return out;
}
export async function pickPages(src: PDFDocument, pages: number[]): Promise<PDFDocument> {
  const d = await PDFDocument.create({ updateMetadata: false }); for (const p of await d.copyPages(src, pages)) d.addPage(p); return d;
}
export async function mergePdfs(ctx: ToolContext, files: FileItem[]): Promise<PDFDocument> {
  const d = await PDFDocument.create({ updateMetadata: false }); let forms = 0, outlines = 0, signs = 0;
  for (const [i, f] of files.entries()) { const s = await openPdf(f).catch((e) => { if (e instanceof ToolError) throw new ToolError(e.code, L(`${f.name}: ${e.l10n.ko}`, `${f.name}: ${e.l10n.en}`)); throw e; }); if (isSigned(s)) signs++; if (s.catalog.has(PDFName.of('AcroForm'))) forms++; if (s.catalog.has(PDFName.of('Outlines'))) outlines++; for (const p of await d.copyPages(s, s.getPageIndices())) d.addPage(p); ctx.progress((i + 1) / files.length); }
  if (signs) noteSigned(ctx); if (forms) ctx.note('warn', L('입력 양식이 있는 PDF는 합친 뒤 양식이 작동하지 않을 수 있습니다.', 'Form fields may stop working after merging.'));
  if (outlines) ctx.note('info', L('책갈피(목차)는 합친 파일로 옮겨지지 않습니다.', 'Bookmarks are not carried into the merged file.'));
  return d;
}
export function rotatePages(d: PDFDocument, pages: number[], angle: number) { for (const i of new Set(pages)) { const p = d.getPage(i); p.setRotation(degrees((((p.getRotation().angle + angle) % 360) + 360) % 360)); } }

const N = (s: string) => PDFName.of(s);
/** 문서 정보, XMP, 편집기 흔적을 지운다. 참조만 끊으면 파일 안에 남으므로 객체까지 삭제한다. */
export function stripPdfMeta(d: PDFDocument, o: { attachments: boolean; scripts: boolean; annotations: boolean }): string[] {
  const c = d.context; const removed: string[] = []; const drop = (dict: PDFDict, key: string, label?: string) => { const v = dict.get(N(key)); if (v === undefined) return; if (v instanceof PDFRef) c.delete(v); dict.delete(N(key)); if (label) removed.push(label); };
  const info = c.trailerInfo.Info; if (info) { const v = info instanceof PDFRef ? c.lookup(info) : info; if (v instanceof PDFDict) for (const k of v.keys()) removed.push(k.decodeText()); if (info instanceof PDFRef) c.delete(info); delete c.trailerInfo.Info; }
  delete c.trailerInfo.ID; drop(d.catalog, 'Metadata', 'XMP'); drop(d.catalog, 'PieceInfo', 'PieceInfo'); const names = d.catalog.lookupMaybe(N('Names'), PDFDict);
  if (o.scripts) { drop(d.catalog, 'OpenAction', 'OpenAction'); drop(d.catalog, 'AA'); if (names) drop(names, 'JavaScript', 'JavaScript'); }
  if (o.attachments) { if (names) drop(names, 'EmbeddedFiles', 'EmbeddedFiles'); drop(d.catalog, 'AF'); }
  if (names && !names.keys().length) d.catalog.delete(N('Names'));
  for (const p of d.getPages()) { for (const k of ['Metadata', 'PieceInfo', 'LastModified', 'Thumb']) drop(p.node, k, `Page ${k}`); if (o.annotations) { const an = p.node.lookupMaybe(N('Annots'), PDFArray); if (an) { const keep = c.obj([]) as PDFArray; for (let i = 0; i < an.size(); i++) { const a = an.lookupMaybe(i, PDFDict); if (a?.get(N('Subtype')) === N('Link') || a?.get(N('Subtype')) === N('Widget')) keep.push(an.get(i)); else { const r = an.get(i); if (r instanceof PDFRef) c.delete(r); removed.push('Annotation'); } } p.node.set(N('Annots'), keep); } } }
  for (const [ref, x] of c.enumerateIndirectObjects()) { // 그림과 글꼴에 따로 붙은 XMP
    const dict = x instanceof PDFStream ? x.dict : x instanceof PDFDict ? x : undefined; if (!dict) continue;
    if (dict.get(N('Type')) === N('Metadata')) { c.delete(ref); removed.push('XMP'); } else { dict.delete(N('Metadata')); dict.delete(N('PieceInfo')); if (o.attachments && dict.get(N('Type')) === N('EmbeddedFile')) c.delete(ref); }
  }
  sweep(d); return [...new Set(removed)];
}
/** 아무 데서도 가리키지 않는 객체를 지운다. 참조만 끊긴 스크립트나 첨부가 파일 안에 남지 않게 한다. */
export function sweep(d: PDFDocument) {
  const c = d.context; const seen = new Set<string>(); const todo: unknown[] = Object.values(c.trailerInfo);
  while (todo.length) { const x = todo.pop(); if (x instanceof PDFRef) { if (!seen.has(x.tag)) { seen.add(x.tag); todo.push(c.lookup(x)); } } else if (x instanceof PDFStream) todo.push(x.dict); else if (x instanceof PDFDict) for (const [, v] of x.entries()) todo.push(v); else if (x instanceof PDFArray) for (let i = 0; i < x.size(); i++) todo.push(x.get(i)); }
  for (const [ref] of c.enumerateIndirectObjects()) if (!seen.has(ref.tag)) c.delete(ref);
}
/** 저장할 때 pdf-lib이 자기 이름을 적지 않도록 빈 정보만 남긴다. */
export async function saveClean(d: PDFDocument) { return savePdf(d); }

export function unpredict(d: Uint8Array, w: number, colors: number, bpc: number): Uint8Array {
  const bpp = Math.max(1, (colors * bpc) >> 3), row = (w * colors * bpc + 7) >> 3, h = Math.floor(d.length / (row + 1)); const o = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) { const f = d[y * (row + 1)]; for (let x = 0; x < row; x++) { const v = d[y * (row + 1) + 1 + x], a = x >= bpp ? o[y * row + x - bpp] : 0, b = y ? o[(y - 1) * row + x] : 0, c = x >= bpp && y ? o[(y - 1) * row + x - bpp] : 0; let p = 0; if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1; else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; } o[y * row + x] = v + p; } }
  return o;
}
/** 그림을 다시 압축해 용량을 줄인다. 글자와 도형은 그대로 두므로 검색과 인쇄 품질이 유지된다. */
export async function compressPdf(ctx: ToolContext, d: PDFDocument, o: { quality: number; maxPixels: number; gray: boolean }): Promise<{ images: number; changed: number }> {
  const c = d.context; const list = c.enumerateIndirectObjects().filter(([, x]) => x instanceof PDFRawStream && x.dict.get(N('Subtype')) === N('Image')) as [PDFRef, PDFRawStream][]; let changed = 0;
  const masks = new Set(list.map(([, s]) => s.dict.get(N('SMask'))).filter((x) => x instanceof PDFRef).map(String));
  for (const [i, [ref, s]] of list.entries()) {
    ctx.progress(0.05 + (0.85 * i) / list.length, L(`그림 ${i + 1}/${list.length}`, `Image ${i + 1}/${list.length}`)); if (s.contents.length < 8192 || masks.has(String(ref))) continue;
    const dict = s.dict; const num = (k: string) => dict.lookupMaybe(N(k), PDFNumber)?.asNumber() ?? 0; const w = num('Width'), h = num('Height'), bpc = num('BitsPerComponent') || 8;
    if (!w || !h || w * h > 1e8 || dict.has(N('Mask')) || dict.has(N('Decode')) || String(dict.get(N('ImageMask'))) === 'true') continue;
    let f = dict.lookup(N('Filter')); if (f instanceof PDFArray) f = f.size() === 1 ? f.lookup(0) : undefined; let cs = dict.lookup(N('ColorSpace')); let n = 0;
    if (cs === N('DeviceRGB') || cs === N('CalRGB')) n = 3; else if (cs === N('DeviceGray') || cs === N('CalGray')) n = 1; else if (cs instanceof PDFArray && cs.lookup(0) === N('ICCBased')) { const st = cs.lookup(1); n = st instanceof PDFStream ? (st.dict.lookupMaybe(N('N'), PDFNumber)?.asNumber() ?? 0) : 0; } else if (cs instanceof PDFArray && /Cal(RGB|Gray)/.test(String(cs.get(0)))) n = /RGB/.test(String(cs.get(0))) ? 3 : 1;
    if (n !== 1 && n !== 3) continue; // CMYK·인덱스 색은 색이 틀어질 수 있어 건드리지 않는다
    let px: Pixels;
    try {
      if (f === N('DCTDecode')) px = (await decodeImage(ctx, { name: 'x.jpg', kind: 'jpeg', bytes: s.contents })).px;
      else if (f === N('FlateDecode') && bpc === 8) {
        let raw = decodePDFRawStream(PDFRawStream.of(dict.clone(c), s.contents)).decode(); const dp = dict.lookupMaybe(N('DecodeParms'), PDFDict); const pred = dp?.lookupMaybe(N('Predictor'), PDFNumber)?.asNumber() ?? 1;
        if (pred >= 10 && raw.length === h * (w * n + 1)) raw = unpredict(raw, w, n, 8); else if (raw.length < w * h * n) continue;
        const a = new Uint8ClampedArray(w * h * 4); for (let k = 0, q = 0; k < w * h; k++) { a[k * 4] = raw[q]; a[k * 4 + 1] = raw[n === 3 ? q + 1 : q]; a[k * 4 + 2] = raw[n === 3 ? q + 2 : q]; a[k * 4 + 3] = 255; q += n; } px = { width: w, height: h, data: a };
      } else continue;
    } catch { continue; }
    const k = Math.min(1, Math.sqrt(o.maxPixels / (px.width * px.height))); if (k < 0.95) px = await resize(ctx, px, px.width * k, px.height * k);
    if (o.gray && n === 3) { const a = px.data; for (let q = 0; q < a.length; q += 4) a[q] = a[q + 1] = a[q + 2] = 0.2126 * a[q] + 0.7152 * a[q + 1] + 0.0722 * a[q + 2]; }
    const jpg = await encodeImage(ctx, px, 'jpeg', { quality: o.quality }); if (jpg.length > s.contents.length * 0.92) continue;
    const nd = dict.clone(c); nd.set(N('Filter'), N('DCTDecode')); nd.delete(N('DecodeParms')); nd.set(N('Width'), c.obj(px.width)); nd.set(N('Height'), c.obj(px.height)); nd.set(N('BitsPerComponent'), c.obj(8)); nd.set(N('Length'), c.obj(jpg.length));
    if (n === 1) nd.set(N('ColorSpace'), N('DeviceRGB')); c.assign(ref, PDFRawStream.of(nd, jpg)); changed++;
  }
  return { images: list.length, changed };
}

export const PAPER: Record<string, [number, number]> = { a4: [595.28, 841.89], a5: [419.53, 595.28], b5: [498.9, 708.66], letter: [612, 792] };
/** JPEG는 다시 압축하지 않고 그대로 넣는다. */
export async function imagesToPdf(ctx: ToolContext, files: FileItem[], o: { size: string; margin: number; orientation: string }): Promise<PDFDocument> {
  const d = await PDFDocument.create({ updateMetadata: false });
  for (const [i, f] of files.entries()) {
    const { readMeta } = await import('./imagemeta.ts'); const direct = (f.kind === 'jpeg' && readMeta(f.bytes, 'jpeg').orientation === 1);
    let img; if (direct) { try { img = await d.embedJpg(f.bytes); } catch { /* 아래에서 다시 */ } }
    if (!img) { const dec = await decodeImage(ctx, f); img = f.kind === 'jpeg' || f.kind === 'heic' ? await d.embedJpg(await encodeImage(ctx, dec.px, 'jpeg', { quality: 92 })) : await d.embedPng(await encodeImage(ctx, dec.px, 'png')); }
    const m = (o.margin * 72) / 25.4; let [W, H] = PAPER[o.size] ?? [img.width * 0.75 + 2 * m, img.height * 0.75 + 2 * m];
    if (PAPER[o.size] && (o.orientation === 'landscape' || (o.orientation === 'auto' && img.width > img.height))) [W, H] = [H, W];
    const k = Math.min((W - 2 * m) / img.width, (H - 2 * m) / img.height); if (k <= 0) fail('margin', '여백이 종이보다 큽니다.', 'The margin is larger than the page.');
    d.addPage([W, H]).drawImage(img, { x: (W - img.width * k) / 2, y: (H - img.height * k) / 2, width: img.width * k, height: img.height * k }); ctx.progress((i + 1) / files.length);
  }
  return d;
}
