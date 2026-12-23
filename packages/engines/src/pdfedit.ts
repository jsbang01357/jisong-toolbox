// PDF 쪽 편집. 첫 파일은 새로 만들지 않고 그 자리에서 고쳐 양식, 링크, 책갈피를 최대한 남긴다.
import { decodePDFRawStream, degrees, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNull, PDFNumber, PDFPageLeaf, PDFRawStream, PDFRef, PDFStream, PDFString, type PDFObject, type PDFPage } from '@cantoo/pdf-lib';
import { fail, L, ToolError, type FileItem, type ToolContext } from '@jt/core';
import { openPdf, PAPER, parsePages, sweep } from './pdf.ts';

const N = (s: string) => PDFName.of(s);
export const MM = 72 / 25.4;
export interface Box { x: number; y: number; w: number; h: number }
/** 읽는 사람에게 보이는 영역. CropBox가 MediaBox 밖으로 나가면 안쪽만 본다. */
export function viewBox(p: PDFPage): Box { const m = p.getMediaBox(), c = p.getCropBox(); const x = Math.max(m.x, c.x), y = Math.max(m.y, c.y); const w = Math.min(m.x + m.width, c.x + c.width) - x, h = Math.min(m.y + m.height, c.y + c.height) - y; return w > 0 && h > 0 ? { x, y, w, h } : { x: m.x, y: m.y, w: m.width, h: m.height }; }
export const angleOf = (p: PDFPage) => ((p.getRotation().angle % 360) + 360) % 360;
/** 눈에 보이는 크기. 돌아간 쪽은 가로세로가 바뀐다. */
export const shownSize = (p: PDFPage): [number, number] => { const b = viewBox(p); return angleOf(p) % 180 ? [b.h, b.w] : [b.w, b.h]; };
/** 보이는 쪽의 왼쪽 아래를 0으로 하는 좌표를 PDF 좌표로 옮기는 행렬 */
export function shownMatrix(p: PDFPage): [number, number, number, number, number, number] { const b = viewBox(p); switch (angleOf(p)) { case 90: return [0, 1, -1, 0, b.x + b.w, b.y]; case 180: return [-1, 0, 0, -1, b.x + b.w, b.y + b.h]; case 270: return [0, -1, 1, 0, b.x, b.y + b.h]; default: return [1, 0, 0, 1, b.x, b.y]; } }
/** 보이는 쪽의 왼쪽 위를 0, 크기를 1로 하는 비율 좌표를 PDF 좌표의 상자로 바꾼다. */
export function fromShown(p: PDFPage, r: Box): Box { const [W, H] = shownSize(p), m = shownMatrix(p); const pt = (u: number, v: number) => [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]]; const [a, b] = [pt(r.x * W, (1 - r.y - r.h) * H), pt((r.x + r.w) * W, (1 - r.y) * H)]; return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) }; }
export const textOf = (o: PDFObject | undefined) => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : o instanceof PDFName ? o.decodeText() : '');

// ── 책갈피
export interface Mark { title: string; level: number; page?: number; ref?: PDFRef }
function destRef(d: PDFDocument, v: PDFObject | undefined, names: Map<string, PDFObject>): PDFRef | undefined {
  const x = v instanceof PDFRef ? d.context.lookup(v) : v; if (x instanceof PDFArray) { const r = x.get(0); return r instanceof PDFRef ? r : undefined; }
  if (x instanceof PDFDict) return destRef(d, x.get(N('D')), names); if (x instanceof PDFString || x instanceof PDFHexString || x instanceof PDFName) { const n = names.get(textOf(x)); return n ? destRef(d, n, new Map()) : undefined; } return undefined;
}
export function nameTree(d: PDFDocument, root: PDFDict | undefined): Map<string, PDFObject> { const out = new Map<string, PDFObject>(); const seen = new Set<PDFDict>(); const walk = (n?: PDFDict) => { if (!n || seen.has(n) || seen.size > 20000) return; seen.add(n); const l = n.lookupMaybe(N('Names'), PDFArray); if (l) for (let i = 0; i + 1 < l.size(); i += 2) out.set(textOf(l.lookup(i)), l.get(i + 1)); const k = n.lookupMaybe(N('Kids'), PDFArray); if (k) for (let i = 0; i < k.size(); i++) walk(k.lookupMaybe(i, PDFDict)); }; walk(root); return out; }
export function destNames(d: PDFDocument): Map<string, PDFObject> { const m = nameTree(d, d.catalog.lookupMaybe(N('Names'), PDFDict)?.lookupMaybe(N('Dests'), PDFDict)); const old = d.catalog.lookupMaybe(N('Dests'), PDFDict); if (old) for (const [k, v] of old.entries()) m.set(k.decodeText(), v); return m; }
export function readMarks(d: PDFDocument): Mark[] {
  const at = new Map(d.getPages().map((p, i) => [p.ref.tag, i])); const names = destNames(d); const out: Mark[] = []; const seen = new Set<unknown>();
  const walk = (n: PDFDict | undefined, level: number) => { while (n && !seen.has(n) && out.length < 20000 && level < 20) { seen.add(n); const a = n.lookupMaybe(N('A'), PDFDict); const ref = destRef(d, n.get(N('Dest')) ?? (a?.get(N('S')) === N('GoTo') ? a.get(N('D')) : undefined), names); out.push({ title: textOf(n.lookup(N('Title'))) || '…', level, ref, page: ref && at.get(ref.tag) }); walk(n.lookupMaybe(N('First'), PDFDict), level + 1); n = n.lookupMaybe(N('Next'), PDFDict); } };
  walk(d.catalog.lookupMaybe(N('Outlines'), PDFDict)?.lookupMaybe(N('First'), PDFDict), 0); return out;
}
export function writeMarks(d: PDFDocument, marks: Mark[]) {
  const c = d.context; d.catalog.delete(N('Outlines')); if (!marks.length) return; const pages = d.getPages(); const root = c.obj({ Type: 'Outlines' }) as PDFDict; const rootRef = c.register(root); interface Node { ref: PDFRef; dict: PDFDict; kids: Node[]; count: number } const top: Node = { ref: rootRef, dict: root, kids: [], count: 0 }; const path: Node[] = [top]; let last = -1;
  for (const m of marks) { const level = Math.max(0, Math.min(m.level, last + 1)); last = level; const dict = c.obj({}) as PDFDict; dict.set(N('Title'), PDFHexString.fromText(m.title)); const ref = m.ref ?? (m.page !== undefined ? pages[m.page]?.ref : undefined); if (ref) dict.set(N('Dest'), c.obj([ref, N('XYZ'), PDFNull, PDFNull, PDFNull])); const node: Node = { ref: c.register(dict), dict, kids: [], count: 0 }; path.length = level + 1; path[level].kids.push(node); path.push(node); }
  const link = (n: Node): number => { let total = 0; n.kids.forEach((k, i) => { k.dict.set(N('Parent'), n.ref); if (i) k.dict.set(N('Prev'), n.kids[i - 1].ref); if (n.kids[i + 1]) k.dict.set(N('Next'), n.kids[i + 1].ref); total += 1 + link(k); }); if (n.kids.length) { n.dict.set(N('First'), n.kids[0].ref); n.dict.set(N('Last'), n.kids.at(-1)!.ref); n.dict.set(N('Count'), c.obj(n === top ? n.kids.length : -n.kids.length)); } return total; }; link(top); d.catalog.set(N('Outlines'), rootRef);
}
/** '제목 | 쪽' 줄. 앞의 두 칸(또는 탭)마다 한 단계 깊어진다. */
export function parseMarks(spec: string, total: number): Mark[] {
  return spec.split(/\r?\n/).filter((l) => l.trim()).map((l) => { const m = /^([ \t]*)(.*?)\s*\|\s*(\d+)\s*$/.exec(l); if (!m || !m[2].trim()) return fail('marks', `책갈피는 '제목 | 쪽' 꼴로 적어 주세요: ${l.trim().slice(0, 60)}`, `Write bookmarks as 'Title | page': ${l.trim().slice(0, 60)}`); const p = Number(m[3]); if (p < 1 || p > total) fail('pages', `없는 쪽입니다: ${p} (전체 ${total}쪽)`, `Page out of range: ${p} (${total} pages)`); return { title: m[2].trim(), level: Math.floor(m[1].replace(/\t/g, '  ').length / 2), page: p - 1 }; });
}
export const marksText = (m: Mark[]) => m.map((x) => `${'  '.repeat(x.level)}${x.title} | ${x.page === undefined ? '-' : x.page + 1}`).join('\n');

// ── 쪽 순서
/** 한 칸. file과 page는 0부터, rotate는 더 돌릴 각도, crop은 위·오른쪽·아래·왼쪽을 자를 mm */
export interface Slot { file?: number; page?: number; blank?: [number, number]; rotate?: number; crop?: [number, number, number, number] }
/** '1:1-3, blank, 2:5r90, 4[10/10/10/10]' — 앞의 숫자는 파일 순서(하나면 생략), r은 더 돌릴 각도, []는 자를 여백(mm) */
export function parsePlan(spec: string, counts: number[]): Slot[] {
  const out: Slot[] = []; for (const raw of spec.split(/[,\n]+/)) { const t = raw.trim(); if (!t) continue; const bl = /^blank(?::(\w+)|:(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?))?$/i.exec(t); if (bl) { const size = bl[2] ? [Number(bl[2]) * MM, Number(bl[3]) * MM] as [number, number] : bl[1] ? PAPER[bl[1].toLowerCase()] ?? fail('paper', `모르는 용지입니다: ${bl[1]}`, `Unknown paper size: ${bl[1]}`) : [0, 0] as [number, number]; out.push({ blank: size }); continue; }
    const m = /^(?:(\d+):)?([\d~-]+|all)(?:r(-?\d+))?(?:\[([\d.]+)\/([\d.]+)\/([\d.]+)\/([\d.]+)\])?$/i.exec(t); if (!m) return fail('plan', `순서를 읽을 수 없습니다: ${t}`, `Cannot read the order: ${t}`); const file = m[1] ? Number(m[1]) - 1 : 0; if (counts[file] === undefined) fail('plan', `${file + 1}번째 파일이 없습니다.`, `There is no file ${file + 1}.`); const r = Number(m[3] ?? 0); if (r % 90) fail('angle', '90도 단위로만 돌릴 수 있습니다.', 'Rotation must be a multiple of 90.');
    for (const page of parsePages(m[2] === 'all' ? '' : m[2], counts[file])) out.push({ file, page, ...(r ? { rotate: ((r % 360) + 360) % 360 } : {}), ...(m[4] ? { crop: [m[4], m[5], m[6], m[7]].map(Number) as Slot['crop'] } : {}) }); if (out.length > 20000) fail('too-many', '2만 쪽까지만 만들 수 있습니다.', 'The limit is 20,000 pages.'); }
  if (!out.length) fail('pages', '남는 쪽이 없습니다.', 'No pages are left.'); return out;
}
/** 앞면만 먼저, 뒷면만 나중에 스캔한 묶음을 바른 순서로 섞는다. 뒷면은 보통 거꾸로 쌓인다. */
export function duplexOrder(total: number, reversed: boolean): number[] { const half = Math.ceil(total / 2); const back = Array.from({ length: total - half }, (_, i) => half + i); if (reversed) back.reverse(); return Array.from({ length: half }, (_, i) => [i, ...(back[i] !== undefined ? [back[i]] : [])]).flat(); }
export const planText = (s: Slot[], files: number) => s.map((x) => (x.blank ? (x.blank[0] ? `blank:${(x.blank[0] / MM).toFixed(1)}x${(x.blank[1] / MM).toFixed(1)}` : 'blank') : `${files > 1 ? `${x.file! + 1}:` : ''}${x.page! + 1}${x.rotate ? `r${x.rotate}` : ''}${x.crop ? `[${x.crop.join('/')}]` : ''}`)).join(', ');

function setPages(d: PDFDocument, refs: PDFRef[]) { const c = d.context; const root = d.catalog.Pages(); const rootRef = d.catalog.get(N('Pages')) as PDFRef; const kids = c.obj([]) as PDFArray; for (const r of refs) { (c.lookup(r) as PDFDict).set(N('Parent'), rootRef); kids.push(r); } root.set(N('Kids'), kids); root.set(N('Count'), c.obj(refs.length)); (d as unknown as { pageCount: number }).pageCount = refs.length; (d as unknown as { pageCache: { invalidate(): void } }).pageCache.invalidate(); }
/** 위 갈래에서 물려받는 값을 쪽마다 적어, 자리를 옮겨도 모양이 바뀌지 않게 한다. */
function settle(p: PDFPage) { for (const k of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) { const v = p.node.getInheritableAttribute(N(k)); if (v !== undefined && !p.node.has(N(k))) p.node.set(N(k), v); } }
export function trimPage(p: PDFPage, [t, r, b, l]: [number, number, number, number], trimBox = false) { const [W, H] = shownSize(p); const box = fromShown(p, { x: (l * MM) / W, y: (t * MM) / H, w: 1 - ((l + r) * MM) / W, h: 1 - ((t + b) * MM) / H }); if ((l + r) * MM >= W - 5 || (t + b) * MM >= H - 5) fail('margin', '자르는 폭이 쪽보다 큽니다.', 'The margins are larger than the page.'); p.setCropBox(box.x, box.y, box.w, box.h); if (trimBox) p.setTrimBox(box.x, box.y, box.w, box.h); }

export interface Organized { doc: PDFDocument; lost: { marks: number; links: number; forms: number; tags: boolean; signed: boolean } }
export async function organize(ctx: ToolContext, files: FileItem[], slots: Slot[]): Promise<Organized> {
  const used = [...new Set(slots.flatMap((s) => (s.file === undefined ? [] : [s.file])))]; const base = used.length ? used[0] : 0; const d = await openPdf(files[base]); const c = d.context; const pages = d.getPages(); pages.forEach(settle); const lost = { marks: 0, links: 0, forms: 0, tags: false, signed: isSigned(d) }; const taken = new Set<number>(); const others = new Map<number, PDFDocument>();
  const refs: PDFRef[] = []; const marks: Mark[] = []; const own = readMarks(d); const seenMark = new Map<string, PDFRef>(); let size: [number, number] = pages[0] ? shownSize(pages[0]) : PAPER.a4;
  const place = async (s: Slot): Promise<PDFRef> => {
    if (s.blank) { const node = PDFPageLeaf.withContextAndParent(c, d.catalog.get(N('Pages')) as PDFRef); node.set(N('MediaBox'), c.obj([0, 0, ...PAPER.a4])); return c.register(node); }
    let p: PDFPage; if (s.file === base && !taken.has(s.page!)) { taken.add(s.page!); p = pages[s.page!]; } else { let src = d; if (s.file !== base) { src = others.get(s.file!) ?? (await openPdf(files[s.file!]).catch((e) => { if (e instanceof ToolError) throw new ToolError(e.code, L(`${files[s.file!].name}: ${e.l10n.ko}`, `${files[s.file!].name}: ${e.l10n.en}`)); throw e; })); others.set(s.file!, src); } [p] = await d.copyPages(src, [s.page!]); if (s.file !== base) { const m = readMarks(src).filter((x) => x.page === s.page); for (const x of m) seenMark.set(`${s.file}:${x.title}:${x.page}`, p.ref); } c.assign(p.ref, p.node); }
    return p.ref;
  };
  for (const [i, s] of slots.entries()) { refs.push(await place(s)); if (i % 20 === 0) ctx.progress((0.9 * i) / slots.length); }
  const gone = pages.filter((_, i) => !taken.has(i)); setPages(d, refs);
  // 같은 쪽을 여러 번 쓸 때 먼저 돌린 것이 복사본에 묻지 않도록, 모두 놓은 뒤에 돌리고 자른다.
  const placed = d.getPages(); for (const [i, s] of slots.entries()) { const p = placed[i]; if (s.blank) { const [w, h] = s.blank[0] ? s.blank : size; p.setMediaBox(0, 0, w, h); continue; } if (s.rotate) p.setRotation(degrees((angleOf(p) + s.rotate) % 360)); if (s.crop) trimPage(p, s.crop); size = shownSize(p); }
  if (own.length) { const alive = own.filter((m) => !m.ref || m.page === undefined || taken.has(m.page)); lost.marks = own.length - alive.length; marks.push(...alive); }
  for (const [k, src] of others) for (const m of readMarks(src)) { const ref = seenMark.get(`${k}:${m.title}:${m.page}`); if (ref) marks.push({ title: m.title, level: m.level, ref }); }
  if (own.length && !lost.marks && !others.size) { /* 책갈피가 그대로면 손대지 않는다 */ } else writeMarks(d, marks);
  if (gone.length) { lost.links = dropPages(d, gone.map((p) => p.ref)).links; lost.tags = !!d.catalog.get(N('StructTreeRoot')); d.catalog.delete(N('StructTreeRoot')); d.catalog.delete(N('MarkInfo')); d.catalog.delete(N('PageLabels')); }
  lost.forms = pruneFields(d); if ([...others.values()].some((s) => s.catalog.has(N('AcroForm')))) lost.forms++; if (gone.length) sweep(d); return { doc: d, lost };
}
/** 지운 쪽을 가리키는 링크를 끊고 쪽 객체를 없앤다. 그래야 지운 내용이 파일 안에 남지 않는다. */
function dropPages(d: PDFDocument, refs: PDFRef[]) { const c = d.context; const dead = new Set(refs.map((r) => r.tag)); let links = 0; const names = destNames(d); for (const p of d.getPages()) { const an = p.node.lookupMaybe(N('Annots'), PDFArray); if (!an) continue; for (let i = an.size() - 1; i >= 0; i--) { const a = an.lookupMaybe(i, PDFDict); if (a?.get(N('Subtype')) !== N('Link')) continue; const act = a.lookupMaybe(N('A'), PDFDict); const r = destRef(d, a.get(N('Dest')) ?? act?.get(N('D')), names); if (r && dead.has(r.tag)) { an.remove(i); links++; } } } for (const r of refs) c.delete(r); const o = d.catalog.get(N('OpenAction')); if (o) { const r = destRef(d, o, names); if (r && dead.has(r.tag)) d.catalog.delete(N('OpenAction')); } return { links }; }
/** 남은 쪽에 자리가 없는 양식 칸을 목록에서 뺀다. 적어 둔 값이 파일에 남지 않게 한다. */
export function pruneFields(d: PDFDocument): number { const form = d.catalog.lookupMaybe(N('AcroForm'), PDFDict); const fields = form?.lookupMaybe(N('Fields'), PDFArray); if (!form || !fields) return 0; const alive = new Set<string>(); for (const p of d.getPages()) { const an = p.node.lookupMaybe(N('Annots'), PDFArray); if (an) for (let i = 0; i < an.size(); i++) { const r = an.get(i); if (r instanceof PDFRef) alive.add(r.tag); } } let lost = 0; const seen = new Set<string>(); const keep = (r: PDFObject): boolean => { if (!(r instanceof PDFRef) || seen.has(r.tag)) return false; seen.add(r.tag); const f = d.context.lookupMaybe(r, PDFDict); if (!f) return false; const kids = f.lookupMaybe(N('Kids'), PDFArray); if (!kids) return alive.has(r.tag); for (let i = kids.size() - 1; i >= 0; i--) if (!keep(kids.get(i))) kids.remove(i); return kids.size() > 0; }; for (let i = fields.size() - 1; i >= 0; i--) if (!keep(fields.get(i))) { fields.remove(i); lost++; } if (!fields.size()) d.catalog.delete(N('AcroForm')); return lost; }
export function isSigned(d: PDFDocument): boolean { const f = d.catalog.lookupMaybe(N('AcroForm'), PDFDict); const fl = f?.lookupMaybe(N('SigFlags'), PDFNumber)?.asNumber() ?? 0; return !!(fl & 1) || d.catalog.has(N('Perms')); }
export function warnLost(ctx: ToolContext, l: Organized['lost']) {
  if (l.signed) ctx.note('warn', L('전자서명이 있던 PDF입니다. 고친 파일에서는 서명이 무효입니다.', 'The PDF was signed. The signature is no longer valid.')); if (l.marks) ctx.note('warn', L(`뺀 쪽을 가리키던 책갈피 ${l.marks}개를 지웠습니다.`, `${l.marks} bookmarks pointing to removed pages were dropped.`)); if (l.links) ctx.note('warn', L(`뺀 쪽으로 가던 링크 ${l.links}개를 끊었습니다.`, `${l.links} links to removed pages were dropped.`)); if (l.forms) ctx.note('warn', L('일부 입력 양식은 옮겨지지 않았거나 작동하지 않을 수 있습니다.', 'Some form fields were not kept or may not work.')); if (l.tags) ctx.note('info', L('쪽을 빼면서 접근성 태그를 지웠습니다. 화면 읽기 프로그램이 읽는 순서가 달라질 수 있습니다.', 'Accessibility tags were removed along with the pages.'));
}

/** 내용, 링크, 메모를 함께 줄이거나 늘려 모든 쪽을 한 크기로 맞춘다. */
export function resizePages(d: PDFDocument, pages: number[], size: [number, number] | 'first', fit: 'contain' | 'none', turn: boolean) {
  const all = d.getPages(); const base = size === 'first' ? shownSize(all[0]) : size; for (const i of pages) { const p = all[i]; const flip = angleOf(p) % 180 !== 0; const [sw, sh] = shownSize(p); let [W, H] = base; if (turn && (sw > sh) !== (W > H)) [W, H] = [H, W]; if (flip) [W, H] = [H, W]; let b = viewBox(p); if (fit === 'contain') { const k = Math.min(W / b.w, H / b.h); if (Math.abs(k - 1) > 1e-3) { p.scaleContent(k, k); p.scaleAnnotations(k, k); b = { x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k }; } } const x = b.x - (W - b.w) / 2, y = b.y - (H - b.h) / 2; for (const key of ['BleedBox', 'TrimBox', 'ArtBox']) p.node.delete(N(key)); p.setMediaBox(x, y, W, H); p.setCropBox(x, y, W, H); } }

export interface Info { title: string; author: string; subject: string; keywords: string; creator: string; producer: string }
export function readInfo(d: PDFDocument): Info { return { title: d.getTitle() ?? '', author: d.getAuthor() ?? '', subject: d.getSubject() ?? '', keywords: d.getKeywords() ?? '', creator: d.getCreator() ?? '', producer: d.getProducer() ?? '' }; }
/** 문서 정보를 고친다. 옛 값이 남아 있는 XMP는 어긋나지 않게 지운다. */
export function writeInfo(d: PDFDocument, v: Partial<Info>): boolean { const info = d.context.trailerInfo.Info; const dict = info ? (d.context.lookup(info) as PDFDict | undefined) : undefined; const set = (k: string, s?: string) => { if (s === undefined) return; if (s === '') dict?.delete(N(k)); else if (dict) dict.set(N(k), PDFHexString.fromText(s)); else { const n = d.context.obj({}) as PDFDict; n.set(N(k), PDFHexString.fromText(s)); d.context.trailerInfo.Info = d.context.register(n); return void writeInfo(d, v); } }; set('Title', v.title); set('Author', v.author); set('Subject', v.subject); set('Keywords', v.keywords); set('Creator', v.creator); const had = d.catalog.has(N('Metadata')); d.catalog.delete(N('Metadata')); sweep(d); return had; }

/** 메모. 비율 좌표로 받은 자리에 PDF 표준 주석을 단다. */
export interface Remark { page: number; kind: 'highlight' | 'box' | 'note'; at: Box; text?: string; color?: [number, number, number] }
export function addRemarks(d: PDFDocument, list: Remark[]) { const c = d.context; for (const r of list) { const p = d.getPage(r.page); const b = fromShown(p, r.at); const rect = [b.x, b.y, b.x + b.w, b.y + b.h]; const col = r.color ?? (r.kind === 'box' ? [0.86, 0.15, 0.15] : [1, 0.86, 0.2]); const dict = c.obj({ Type: 'Annot', Subtype: r.kind === 'highlight' ? 'Highlight' : r.kind === 'box' ? 'Square' : 'Text', Rect: rect, C: col, F: 4 }) as PDFDict; if (r.text) dict.set(N('Contents'), PDFHexString.fromText(r.text));
  if (r.kind === 'highlight') dict.set(N('QuadPoints'), c.obj([rect[0], rect[3], rect[2], rect[3], rect[0], rect[1], rect[2], rect[1]])); if (r.kind === 'note') { dict.set(N('Name'), N('Comment')); dict.set(N('Rect'), c.obj([b.x, b.y + b.h - 20, b.x + 20, b.y + b.h])); } else { const body = r.kind === 'highlight' ? `/G gs ${col.join(' ')} rg 0 0 ${b.w} ${b.h} re f` : `${col.join(' ')} RG 1.5 w .75 .75 ${Math.max(1, b.w - 1.5)} ${Math.max(1, b.h - 1.5)} re S`; const ap = c.stream(body, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, b.w, b.h], Resources: r.kind === 'highlight' ? { ExtGState: { G: { BM: 'Multiply', ca: 0.6 } } } : {} }); dict.set(N('AP'), c.obj({ N: c.register(ap) })); if (r.kind === 'box') dict.set(N('BS'), c.obj({ W: 1.5 })); }
  p.node.addAnnot(c.register(dict)); } }

/** 안에 붙은 파일을 꺼낸다. 문서에 붙은 것과 쪽에 붙은 것(클립)을 모두 본다. */
export function readAttachments(d: PDFDocument): { name: string; bytes?: Uint8Array }[] {
  const specs: PDFDict[] = []; const add = (v: PDFObject | undefined) => { const x = v instanceof PDFRef ? d.context.lookup(v) : v; if (x instanceof PDFDict && !specs.includes(x)) specs.push(x); }; for (const v of nameTree(d, d.catalog.lookupMaybe(N('Names'), PDFDict)?.lookupMaybe(N('EmbeddedFiles'), PDFDict)).values()) add(v);
  for (const p of d.getPages()) { const an = p.node.lookupMaybe(N('Annots'), PDFArray); if (an) for (let i = 0; i < an.size(); i++) { const a = an.lookupMaybe(i, PDFDict); if (a?.get(N('Subtype')) === N('FileAttachment')) add(a.get(N('FS'))); } }
  return specs.map((s) => { const name = textOf(s.lookup(N('UF'))) || textOf(s.lookup(N('F'))) || 'attachment'; const ef = s.lookupMaybe(N('EF'), PDFDict); const st = ef?.lookup(N('UF')) ?? ef?.lookup(N('F')); try { return { name, bytes: st instanceof PDFRawStream ? decodePDFRawStream(st).decode() : undefined }; } catch { return { name }; } });
}
export const isStream = (x: unknown): x is PDFStream => x instanceof PDFStream;
