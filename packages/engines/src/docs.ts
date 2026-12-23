import { zipSync } from 'fflate';
import { ToolError, baseName, decodeText, encodeText, fail, IMAGE_KINDS, kindOf, L, sniff, stem, textFile, withKind, type FileItem, type Kind, type ToolContext, type ToolResult, type View } from '@jt/core';
import { count, eachNode, ELEMENTS, findAttachment, mapNodes, metaStr, metaText, numberCaptions, overlap, plain, profile, type Doc, type Node, type Profile } from './ast.ts';
import { cleanHtml, htmlPage } from './html.ts';
import { decodeImage, encodeImage } from './image.ts';
import { fromBase64, toBase64 } from './load.ts';
import { pandoc, type PandocAdapter } from './pandoc.ts';
import { typstPdf } from './typst.ts';
import { readZip, unsafePath } from './zip.ts';

/** 읽을 수 있는 형식. 실제 Pandoc 판에서 확인한 것만 적는다. */
const READ: Partial<Record<Kind, string>> = { odt: 'odt', rtf: 'rtf', tex: 'latex', adoc: 'asciidoc', rst: 'rst', org: 'org', textile: 'textile', opml: 'opml', typ: 'typst', pptx: 'pptx', ipynb: 'ipynb' };
/** 쓸 수 있는 형식과 Pandoc 이름 */
const WRITE = { odt: 'odt', rtf: 'rtf', tex: 'latex', adoc: 'asciidoc', rst: 'rst', org: 'org', textile: 'textile', xml: 'jats_archiving', opml: 'opml', typ: 'typst', pptx: 'pptx', ipynb: 'ipynb' } as const;
export const DOC_KINDS: Kind[] = ['md', 'docx', 'html', 'epub', 'txt', 'odt', 'rtf', 'tex', 'adoc', 'rst', 'org', 'textile', 'xml', 'opml', 'typ', 'pptx', 'ipynb', 'json'];
export type DocTarget = 'md' | 'docx' | 'html' | 'epub' | 'pdf' | 'txt' | 'json' | keyof typeof WRITE;
export const DOC_TARGETS: DocTarget[] = ['md', 'docx', 'html', 'epub', 'pdf', 'txt', ...(Object.keys(WRITE) as (keyof typeof WRITE)[]), 'json'];
/** 그림을 파일 안에 담는 형식. 나머지는 옆 폴더에 둔다. */
const EMBEDS: DocTarget[] = ['docx', 'html', 'epub', 'odt', 'rtf', 'pptx', 'ipynb'];
export interface DocOptions {
  mdIn?: 'pandoc' | 'gfm' | 'commonmark'; mdOut?: 'standard' | 'pandoc' | 'gfm'; images?: 'files' | 'embed' | 'drop'; trackChanges?: 'accept' | 'reject' | 'all';
  toc?: boolean; numbering?: boolean; fragment?: boolean; reference?: FileItem; cover?: FileItem; title?: string; author?: string; lang?: string;
  paper?: string; margin?: number; fontSize?: number; font?: 'sans' | 'serif'; leading?: number; pageNumbers?: boolean; verify?: boolean;
  header?: string; footer?: string; columns?: number; titlePage?: boolean; justify?: boolean; indent?: boolean; subtitle?: string; landscape?: boolean;
  /** 표와 그림에 번호 */ captions?: boolean;
}
const MD_IN = { pandoc: 'markdown-raw_attribute+lists_without_preceding_blankline+autolink_bare_uris+task_lists', gfm: 'gfm+footnotes+tex_math_dollars+yaml_metadata_block', commonmark: 'commonmark_x-raw_attribute' };
const MD_OUT = { standard: 'markdown-simple_tables-multiline_tables-grid_tables-fenced_divs-bracketed_spans-header_attributes-link_attributes-fenced_code_attributes-inline_code_attributes-raw_attribute-smart+pipe_tables+task_lists', pandoc: 'markdown-raw_attribute', gfm: 'gfm' };
const enc = new TextEncoder(), dec = new TextDecoder();
const PB_TEX = /^\s*\\(newpage|pagebreak|clearpage)(\{\})?\s*$/, PB_HTML = /^\s*<!--\s*page-?break\s*-->\s*$/i, MATH_ENV = /^\\begin\{(equation|align|gather|multline|eqnarray)\*?\}/;
const INLINE_OK = /^<\/?(u|sub|sup|mark|small|kbd|ins|abbr|b|i|em|strong|s|del)>$/i;

const decodeId = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
/** 여러 단계를 거치지 않고 문서 하나를 다른 형식으로. 읽기 → AST 손질 → 쓰기 → 구조 비교 순서다. */
export async function convertDocument(ctx: ToolContext, src: FileItem, to: DocTarget, o: DocOptions = {}): Promise<ToolResult> {
  const pd = await pandoc(ctx); ctx.progress(0.1, L('문서를 읽는 중', 'Reading the document'));
  const { doc, media } = await readDoc(ctx, pd, src, o); return writeDoc(ctx, pd, src, doc, media, to, o);
}
/** 읽어 둔 문서를 손질해서 쓴다. 여러 원고를 합친 문서도 이 길로 나간다. */
export async function writeDoc(ctx: ToolContext, pd: PandocAdapter, src: FileItem, doc: Doc, media: Map<string, Uint8Array>, to: DocTarget, o: DocOptions = {}): Promise<ToolResult> {
  const before = profile(doc);
  ctx.progress(0.4, L('구조를 정리하는 중', 'Preparing the structure'));
  const meta = doc.meta; const isEmptyMeta = (k: string) => !metaText(meta[k]);
  for (const k of ['header-includes', 'include-before', 'include-after', 'css', 'template', 'bibliography', 'csl', 'stylesheet', 'resource-path']) delete meta[k]; // 문서 안의 설정으로 다른 파일을 읽거나 코드를 넣지 못하게 한다
  if (o.title) meta.title = metaStr(o.title); if (o.author) meta.author = metaStr(o.author); if (o.subtitle) meta.subtitle = metaStr(o.subtitle);
  if (o.lang) meta.lang = metaStr(o.lang); else if (isEmptyMeta('lang')) meta.lang = metaStr(/[가-힣]/.test(plain(doc.blocks.slice(0, 40))) ? 'ko' : 'en');
  const cites = !!src.attachments?.some((a) => a.kind === 'bib'); if (before.stats.citation && !cites && to !== 'md') ctx.note('warn', L('인용 표시([@키])가 있지만 참고문헌(.bib) 파일이 없어 글자 그대로 두었습니다.', 'The document has citations but no .bib file was added, so they were left as written.'));
  if (src.kind === 'epub') for (const k of Object.keys(meta)) if (!['title', 'subtitle', 'author', 'creator', 'publisher', 'date', 'lang', 'subject', 'description'].includes(k)) delete meta[k];
  const images = new Map<string, Uint8Array>(); if (o.captions && !['docx', 'pdf'].includes(to)) doc.blocks = numberCaptions(doc.blocks, metaText(meta.lang).startsWith('ko')); const shaped = await shape(ctx, doc, src, to, media, images, o);
  const title = metaText(meta.title) || stem(baseName(src.name)); const name = withKind(src.name, to as Kind);
  const flags: Record<string, string | number | boolean> = { wrap: 'none' }; const files: Record<string, { name: string; bytes: Uint8Array }> = {};
  const bib = src.attachments?.find((a) => a.kind === 'bib'), csl = src.attachments?.find((a) => a.kind === 'csl');
  if (bib && to !== 'md') { flags.citeproc = true; files.bibliography = { name: 'refs.bib', bytes: encodeText(decodeText(bib.bytes).text) }; if (csl) files.csl = { name: 'style.csl', bytes: csl.bytes }; }
  if (o.numbering && to !== 'pdf') flags['number-sections'] = true;
  const write = async (format: string, d = shaped) => { const r = await pd.convert({ from: 'json', to: format, input: enc.encode(JSON.stringify(d)), flags, files }); for (const w of r.warnings) ctx.note('warn', explain(w)); return format.startsWith('docx') || format === 'pptx' ? realAlt(r.output, d) : r.output; };
  ctx.progress(0.55, L('변환하는 중', 'Converting'));
  let out: FileItem; const views: View[] = [];
  if (to === 'docx') {
    flags.standalone = true; if (o.toc) flags['table-of-contents'] = true; if (o.reference) files['reference-doc'] = { name: 'reference.docx', bytes: o.reference.bytes };
    out = { name, kind: 'docx', bytes: await write(o.captions ? 'docx+native_numbering' : 'docx') };
  } else if (to === 'epub') {
    if (isEmptyMeta('title')) shaped.meta.title = metaStr(title); flags.standalone = true; if (o.toc !== false) flags['table-of-contents'] = true; flags['html-math-method'] = 'mathml'; flags['split-level'] = 1;
    if (o.cover) files['epub-cover-image'] = { name: `cover.${o.cover.kind === 'jpeg' ? 'jpg' : 'png'}`, bytes: o.cover.bytes };
    out = { name, kind: 'epub', bytes: await write('epub3') };
  } else if (to === 'html') {
    flags['html-math-method'] = 'mathml'; if (o.toc) shaped.blocks.unshift(...tocBlocks(shaped));
    let body = cleanHtml(dec.decode(await write('html5'))); const heading = !isEmptyMeta('title') ? `<h1 class="title">${cleanHtml(metaText(meta.title).replace(/</g, '&lt;'))}</h1>\n` : ''; body = heading + body;
    out = textFile(name, o.fragment ? body : htmlPage(body, title, metaText(meta.lang)), 'html');
  } else if (to === 'pdf') {
    let blocks = shaped.blocks; if (bib) { const cited = JSON.parse(dec.decode(await write('json'))) as Doc; blocks = cited.blocks; delete flags.citeproc; delete files.bibliography; delete files.csl; }
    // Typst는 @이름과 #위치가 실제로 없으면 조판을 멈춘다. 인용은 글자로 풀고, 갈 곳 없는 내부 링크는 글자만 남긴다.
    const ids = new Set<string>(); eachNode(blocks, (n) => { const id = n.t === 'Header' ? n.c[1][0] : ['Div', 'Span'].includes(n.t) ? n.c[0][0] : ''; if (id) ids.add(id); });
    const settle = (all: boolean): Doc => { const go = (n: Node): Node[] | undefined => (n.t === 'Cite' ? mapNodes(n.c[1], go) : n.t === 'Link' && /^#/.test(n.c[2][0]) && (all || !ids.has(decodeId(n.c[2][0].slice(1)))) ? mapNodes(n.c[1], go) : undefined); return { ...shaped, blocks: mapNodes(blocks, go) }; };
    flags['syntax-highlighting'] = 'idiomatic';
    const layout = { paper: o.paper ?? 'a4', margin: o.margin ?? 25, fontSize: o.fontSize ?? 10.5, font: o.font ?? 'sans', leading: o.leading ?? 1.7, pageNumbers: o.pageNumbers ?? true, toc: !!o.toc, numbering: !!o.numbering, lang: metaText(meta.lang).slice(0, 2) || 'ko', title: metaText(meta.title), author: metaText(meta.author), date: metaText(meta.date), subtitle: metaText(meta.subtitle), header: o.header ?? '', footer: o.footer ?? '', columns: o.columns ?? 1, cover: !!o.titlePage, justify: o.justify ?? true, indent: !!o.indent, landscape: !!o.landscape };
    const set = async (all: boolean) => { const body = dec.decode(await write('typst', settle(all))); ctx.progress(0.75, L('PDF로 조판하는 중', 'Typesetting the PDF')); return typstPdf(ctx, body, images, layout); };
    out = { name, kind: 'pdf', bytes: await set(false).catch((e) => { if (e instanceof ToolError && /label/.test(e.message)) return set(true); throw e; }) };
  } else if (to === 'txt') out = textFile(name, `${dec.decode(await write('plain')).trimEnd()}\n`, 'txt');
  else if (to === 'json') out = textFile(name, `${JSON.stringify(shaped)}\n`, 'json');
  else if (to !== 'md') {
    flags.standalone = true; if (o.toc && to !== 'pptx') flags['table-of-contents'] = true; const bytes = await write(WRITE[to]); const folder = `${stem(baseName(src.name))}_images`;
    out = { name, kind: to, bytes, ...(images.size && !EMBEDS.includes(to) ? { attachments: [...images].map(([n, b]) => ({ name: `${folder}/${n}`, bytes: b, kind: kindOf(n) })) } : {}) };
  } else {
    flags.standalone = Object.keys(meta).some((k) => k !== 'lang'); if (Object.keys(meta).length === 1) delete shaped.meta.lang;
    let text = dec.decode(await write(MD_OUT[o.mdOut ?? 'standard'])); if (/^\[TABLE\]$/m.test(text)) ctx.note('warn', L('마크다운으로 표현할 수 없는 표가 있어 [TABLE]로 남았습니다. 출력 문법을 Pandoc으로 바꾸면 표가 살아납니다.', 'A table could not be expressed and was left as [TABLE]. Switch the output flavour to Pandoc to keep it.'));
    text = text.replace(/^([ \t>]*)(`{3,}|~{3,}) *jtplain[ \t]*$/gm, '$1$2');
    const folder = `${stem(baseName(src.name))}_images`; const att = [...images].map(([n, bytes]) => ({ name: `${folder}/${n}`, bytes, kind: kindOf(n) }));
    out = { ...textFile(name, text.trimEnd() + '\n', 'md'), attachments: att };
    if (!att.length) out.attachments = src.kind === 'md' ? src.attachments : undefined;
  }
  if (!out.bytes.length) fail('empty', '변환 결과가 비어 있습니다. 원본에 본문이 있는지 확인해 주세요.', 'The result is empty. Check that the source has content.');
  ctx.progress(0.9, L('구조가 남아 있는지 확인하는 중', 'Checking the structure'));
  if (o.verify !== false && to !== 'pdf' && to !== 'txt' && to !== 'json') { const again = await readDoc({ ...ctx, note: () => {}, progress: () => {} }, pd, out, { mdIn: o.mdOut === 'gfm' ? 'gfm' : 'pandoc', ids: true }).then((r) => profile(r.doc)).catch(() => undefined); views.push(report(ctx, before, again, to)); if (!again) ctx.note('warn', L('결과를 다시 읽지 못해 구조를 견주지 못했습니다. 결과를 직접 확인해 주세요.', 'The result could not be read back, so its structure was not compared. Please check it.')); }
  else views.push(report(ctx, before, undefined, to));
  ctx.note('info', L(`엔진: Pandoc (${pd.name === 'wasm' ? '내장' : '설치된 버전'})${to === 'pdf' ? ' + Typst' : ''}`, `Engine: Pandoc (${pd.name === 'wasm' ? 'built in' : 'installed'})${to === 'pdf' ? ' + Typst' : ''}`));
  return { files: [out], views };
}

/** Pandoc은 그림 설명 자리에 그림 주소를 적는다. 주소가 그림 데이터라 파일이 부풀고 화면 읽기에도 방해가 되므로 진짜 설명으로 바꾼다. */
function realAlt(bytes: Uint8Array, d: Doc): Uint8Array {
  const alt = new Map<string, string>(); eachNode(d.blocks, (n) => { if (n.t === 'Image' && /^data:/i.test(n.c[2][0])) alt.set(n.c[2][0], plain(n.c[1])); }); if (!alt.size) return bytes; const { files } = readZip(bytes); const out: Record<string, Uint8Array> = {}; let hit = false;
  for (const [n, b] of files) { if (!/^(word\/document|word\/footnotes|ppt\/slides\/slide\d+)\.xml$/.test(n)) { out[n] = b; continue; } const s = dec.decode(b); const t = s.replace(/descr="(data:[^"]*)"/g, (_m, u: string) => { hit = true; return `descr="${(alt.get(u) ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')}"`; }); out[n] = t === s ? b : enc.encode(t); } return hit ? zipSync(out, { level: 6 }) : bytes;
}
const explain = (w: string) => { const m = /^Could not convert TeX math (.*?)(?:, rendering as TeX.*)?$/s.exec(w); return m ? L(`바꿀 수 없는 수식이 있어 TeX 그대로 두었습니다: ${m[1].slice(0, 80)}`, `A formula could not be converted and was left as TeX: ${m[1].slice(0, 80)}`) : L(`Pandoc: ${w.slice(0, 200)}`, `Pandoc: ${w.slice(0, 200)}`); };
/** Pandoc의 읽기 쪽이 알아보지 못해, 결과에 있어도 되읽으면 사라져 보이는 것들 */
const BLIND: Record<string, string[]> = { typ: ['math', 'code', 'link'], tex: ['code'], textile: ['code'], rtf: ['footnote'], ipynb: ['image'] };
function report(ctx: ToolContext, pa: Profile, pb: Profile | undefined, to: string): View {
  const a = pa.stats, b = pb?.stats;
  const rows = ELEMENTS.filter(([k]) => a[k] || b?.[k]).map(([k, label]) => {
    const n = b?.[k]; if (b && BLIND[to]?.includes(k) && (n ?? 0) < a[k]) return [`${label.ko} · ${label.en}`, String(a[k]), '-', '되읽어 확인할 수 없음 · cannot be re-read']; const same = n === undefined || n >= a[k]; const expected = (k === 'citation' && to !== 'md') || (k === 'link' && a[k] - (n ?? 0) <= a.citation);
    if (!same && !expected) ctx.note('warn', L(`${label.ko} ${a[k]}개 중 ${n}개만 결과에서 확인되었습니다. 결과를 살펴봐 주세요.`, `Only ${n} of ${a[k]} ${label.en.toLowerCase()} were found in the result. Please check it.`));
    return [`${label.ko} · ${label.en}`, String(a[k]), n === undefined ? '-' : String(n), n === undefined ? '-' : same ? 'OK' : expected ? '본문에 풀어 씀 · inlined' : '확인 필요 · check'];
  });
  if (pb) { const add = (ko: string, en: string, kept: number, all: number, note: (n: number) => [string, string], tolerate = 0) => { if (!all) return; const good = all - kept <= all * tolerate; rows.push([`${ko} · ${en}`, String(all), String(kept), good ? (kept === all ? 'OK' : `${((kept / all) * 100).toFixed(1)}%`) : '확인 필요 · check']); if (!good) ctx.note('warn', L(...note(all - kept))); }; const w = overlap(pa.words, pb.words); if (w.kept < w.all) for (const [k, n] of pa.words) { const lack = n - Math.min(n, pb.words.get(k) ?? 0); if (lack && pb.flat.includes(k)) w.kept += lack; } // 띄어쓰기만 달라진 낱말은 남은 것으로 본다
    add('본문 낱말', 'Words', w.kept, w.all, () => [`본문 낱말의 ${((w.kept / w.all) * 100).toFixed(1)}%만 결과에서 확인되었습니다. 빠진 글이 없는지 살펴봐 주세요.`, `Only ${((w.kept / w.all) * 100).toFixed(1)}% of the words were found in the result.`], BLIND[to] ? 0.1 : 0.02);
    if (pa.headings.length) { const h = [0, 1, -1].map((k) => overlap(count(pa.headings.map((x) => `${Number(x[0]) + k}${x.slice(1)}`)), count(pb.headings))).reduce((x, y) => (y.kept > x.kept ? y : x)); add('제목 단계', 'Heading levels', h.kept, h.all, (n) => [`제목 ${n}개의 단계나 글이 달라졌습니다.`, `${n} headings changed level or text.`]); }
    if (pa.links.length && !BLIND[to]?.includes('link')) { const l = overlap(count(pa.links), count(pb.links)); add('링크 주소', 'Link targets', l.kept, l.all, (n) => [`링크 주소 ${n}개가 달라졌거나 빠졌습니다.`, `${n} link targets changed or are missing.`]); }
    if (pa.cells.length) { const c = overlap(count(pa.cells), count(pb.cells)); add('표 안의 값', 'Table cells', c.kept, c.all, (n) => [`표 안의 값 ${n}개가 달라졌거나 빠졌습니다.`, `${n} table cells changed or are missing.`]); } }
  return { type: 'table', label: L('구조 비교', 'Structure check'), columns: ['요소 · Element', '원본 · Source', '결과 · Result', '상태 · Status'], rows };
}

export async function readDoc(ctx: ToolContext, pd: PandocAdapter, src: FileItem, o: DocOptions & { ids?: boolean } = {}): Promise<{ doc: Doc; media: Map<string, Uint8Array> }> {
  let from: string, input = src.bytes; let media = new Map<string, Uint8Array>(); const flags: Record<string, string> = {};
  if (!DOC_KINDS.includes(src.kind)) fail('kind', `문서로 읽을 수 없는 형식입니다: ${src.kind.toUpperCase()}`, `This format cannot be read as a document: ${src.kind.toUpperCase()}`);
  if (src.kind === 'json') return { doc: pandocJson(decodeText(src.bytes).text), media };
  if (['docx', 'epub', 'odt', 'pptx'].includes(src.kind)) {
    const zip = readZip(src.bytes); // 압축 폭탄은 Pandoc에 넘기기 전에 여기서 걸린다
    for (const [n, b] of zip.files) if (/\.(xml|rels|opf|ncx)$/i.test(n)) noEntities(dec.decode(b.subarray(0, 4096)));
    media = new Map([...zip.files].filter(([n]) => IMAGE_KINDS.includes(kindOf(n)) || /\.(emf|wmf)$/i.test(n)));
    if (src.kind === 'docx') { if (!zip.files.has('word/document.xml') && ![...zip.files.keys()].some((n) => /^word\/document\d*\.xml$/.test(n))) fail('not-docx', 'Word 문서가 아니거나 손상된 파일입니다.', 'This is not a valid Word document.'); docxWarnings(ctx, zip.files, o); from = 'docx'; flags['track-changes'] = o.trackChanges ?? 'accept'; }
    else if (src.kind !== 'epub') from = READ[src.kind]!;
    else { if ([...zip.files.keys()].some((n) => n === 'META-INF/encryption.xml')) ctx.note('warn', L('암호화된 부분이 있는 EPUB입니다. DRM이 걸린 책은 변환할 수 없습니다.', 'This EPUB has encrypted parts. Books with DRM cannot be converted.')); from = 'epub'; }
  } else {
    const { text, encoding } = decodeText(src.bytes); if (encoding !== 'utf-8') ctx.note('info', L(`${encoding.toUpperCase()}로 저장된 글이라 UTF-8로 바꿔 읽었습니다.`, `The file was read as ${encoding.toUpperCase()} and converted to UTF-8.`));
    input = enc.encode(src.kind === 'txt' ? text.replace(/\r\n?/g, '\n') : text.replace(/^\ufeff/, '')); from = src.kind === 'html' ? 'html' : src.kind === 'xml' ? xmlFormat(text) : READ[src.kind] ?? MD_IN[o.mdIn ?? 'pandoc']; if (['xml', 'opml', 'html'].includes(src.kind)) noEntities(text); if (o.ids && src.kind === 'html') from = 'html'; if (/^(tex|rst|org|adoc)$/.test(src.kind) && INCLUDE.test(text)) ctx.note('warn', L('다른 파일을 불러오는 명령(include, input)은 따르지 않습니다. 그 부분은 빠져 있습니다.', 'Include and input commands are not followed, so those parts are missing.'));
  }
  const tables: string[] = []; if (src.kind === 'md') { const t = dec.decode(input); if (/^ {0,3}<table[\s>]/im.test(t)) input = enc.encode(liftTables(t, tables)); }
  const r = await pd.convert({ from, to: 'json', input, flags }); let doc: Doc;
  try { doc = JSON.parse(dec.decode(r.output)); } catch { return fail('pandoc', '문서 구조를 읽지 못했습니다.', 'Could not read the document structure.'); }
  if (src.kind === 'epub') doc.blocks = dropNav(doc.blocks);
  if (tables.length) { const h = JSON.parse(dec.decode((await pd.convert({ from: 'html', to: 'json', input: enc.encode(tables.map((t, i) => `<div id="jt-table-${i}">${t}</div>`).join('\n')), flags: {} })).output)) as Doc; const back = new Map<string, Node[]>(); for (const b of h.blocks) if (b.t === 'Div') back.set(b.c[0][0].replace('jt-table-', ''), b.c[1]); doc.blocks = mapNodes(doc.blocks, (n) => { if (n.t !== 'Para' && n.t !== 'Plain') return undefined; const m = /^jthtmltable(\d+)x$/.exec(plain(n)); return m ? back.get(m[1]) ?? null : undefined; }); }
  if (!doc.blocks.length) fail('empty', '문서에 읽을 수 있는 본문이 없습니다.', 'The document has no readable content.');
  return { doc, media };
}
/** 마크다운에 HTML로 쓴 표(칸을 합쳤거나 칸 안에 목록이 있는 표)를 자리표시로 바꿔 둔다. 그대로 두면 칸이 풀려 글만 남는다. 코드 블록 안은 건드리지 않는다. */
export function liftTables(text: string, out: string[]): string {
  const res: string[] = []; let fence = '', buf: string[] | undefined, depth = 0;
  for (const line of text.split('\n')) {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]; if (!buf && f) { if (!fence) fence = f; else if (f[0] === fence[0] && f.length >= fence.length) fence = ''; }
    if (!buf && !fence && /^ {0,3}<table[\s>]/i.test(line)) { buf = []; depth = 0; }
    if (!buf) { res.push(line); continue; }
    buf.push(line); depth += (line.match(/<table[\s>]/gi)?.length ?? 0) - (line.match(/<\/table\s*>/gi)?.length ?? 0);
    if (depth <= 0) { const all = buf.join('\n'), cut = all.toLowerCase().lastIndexOf('</table') + all.slice(all.toLowerCase().lastIndexOf('</table')).indexOf('>') + 1; res.push('', `jthtmltable${out.length}x`, '', all.slice(cut)); out.push(all.slice(0, cut)); buf = undefined; }
  }
  if (buf) res.push(...buf); return res.join('\n');
}
const INCLUDE = /^\s*(\\(input|include|subfile|lstinputlisting|verbatiminput)\b|\.\. include::|#\+INCLUDE:|include::)/im;
/** 문서 안에서 스스로 늘어나거나 바깥 파일을 가리키는 XML 개체는 읽지 않는다(XXE, billion laughs). */
function noEntities(xml: string) { if (/<!ENTITY/i.test(xml)) fail('xml-entity', '바깥 파일을 부르거나 크기를 부풀릴 수 있는 XML 개체 선언이 있어 열지 않았습니다.', 'The XML declares entities that could read other files or expand without limit, so it was not opened.'); }
function xmlFormat(t: string): string { const head = t.slice(0, 20_000); if (/docbook\.org|DocBook/.test(head)) return 'docbook'; if (/<FictionBook\b/.test(head)) return 'fb2'; if (/<article\b/.test(head)) return 'jats'; if (/<opml\b/.test(head)) return 'opml'; return fail('xml', 'JATS, DocBook, FB2, OPML이 아닌 XML입니다.', 'This XML is not JATS, DocBook, FB2 or OPML.'); }
function pandocJson(t: string): Doc { let d: Doc; try { d = JSON.parse(t); } catch { return fail('json', 'JSON 형식이 아닙니다.', 'This is not valid JSON.'); } if (!Array.isArray(d?.['pandoc-api-version']) || !Array.isArray(d.blocks) || typeof d.meta !== 'object') fail('json', 'Pandoc 문서 JSON이 아닙니다. 데이터 JSON은 데이터 도구로 열어 주세요.', 'This is not a Pandoc document JSON. Use the data tools for ordinary JSON.'); return d; }
/** Pandoc이 옮기지 않는 부분을 미리 알려 준다. 개수만 말하고 내용은 적지 않는다. */
function docxWarnings(ctx: ToolContext, files: Map<string, Uint8Array>, o: DocOptions) {
  const xml = dec.decode(files.get('word/document.xml') ?? new Uint8Array()); const has = (re: RegExp) => [...files.keys()].some((n) => re.test(n)); const w = (ko: string, en: string) => ctx.note('warn', L(ko, en));
  const textOf = (re: RegExp) => [...files].some(([n, b]) => re.test(n) && /<w:t[ >]/.test(dec.decode(b)));
  if (textOf(/^word\/(header|footer)\d*\.xml$/)) w('머리글과 바닥글은 옮겨지지 않습니다.', 'Headers and footers are not carried over.');
  if (/<w:txbxContent>/.test(xml)) w('글상자 안의 글은 위치가 바뀌거나 빠질 수 있습니다.', 'Text boxes may move or be dropped.');
  if (/<w:(ins|del) /.test(xml)) w(o.trackChanges === 'reject' ? '변경 내용 추적은 모두 거부한 상태로 변환했습니다.' : o.trackChanges === 'all' ? '변경 내용 추적의 추가·삭제를 모두 남겼습니다.' : '변경 내용 추적은 모두 수락한 상태로 변환했습니다.', `Tracked changes were ${o.trackChanges === 'reject' ? 'rejected' : o.trackChanges === 'all' ? 'kept' : 'accepted'}.`);
  if (/<w:comment /.test(dec.decode(files.get('word/comments.xml') ?? new Uint8Array())) && o.trackChanges !== 'all') w('메모(댓글)는 옮겨지지 않습니다.', 'Comments are not carried over.');
  if (has(/^word\/(charts|diagrams)\//)) w('차트와 SmartArt는 옮겨지지 않습니다. Word에서 그림으로 바꾼 뒤 넣어 주세요.', 'Charts and SmartArt are not carried over. Convert them to pictures in Word first.');
  if (has(/^word\/embeddings\//)) w('끼워 넣은 개체(예: 옛 수식 편집기, 엑셀 시트)는 그림이나 빈칸이 될 수 있습니다.', 'Embedded objects may become pictures or be dropped.');
  if (/<w:cols [^>]*w:num="[2-9]/.test(xml)) w('다단 편집은 한 단으로 풀립니다.', 'Multi-column layout becomes a single column.');
}

async function shape(ctx: ToolContext, doc: Doc, src: FileItem, to: DocTarget, media: Map<string, Uint8Array>, images: Map<string, Uint8Array>, o: DocOptions): Promise<Doc> {
  let droppedHtml = 0; const remote = new Set<string>(), missing = new Set<string>(); const resolved = new Map<string, string | null>(); const byBytes = new Map<Uint8Array, string>();
  const pageBreak = (): Node[] => to === 'docx' ? [{ t: 'RawBlock', c: ['openxml', '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'] }] : to === 'pdf' ? [{ t: 'RawBlock', c: ['typst', '#pagebreak(weak: true)'] }] : to === 'md' ? [{ t: 'RawBlock', c: ['html', '<!-- pagebreak -->'] }] : to === 'html' ? [{ t: 'HorizontalRule' }] : to === 'tex' ? [{ t: 'RawBlock', c: ['latex', '\\newpage'] }] : to === 'typ' ? [{ t: 'RawBlock', c: ['typst', '#pagebreak(weak: true)'] }] : to === 'odt' || to === 'rtf' ? [{ t: 'HorizontalRule' }] : [];
  if (to === 'md' && o.mdOut !== 'pandoc') doc.blocks = tidyForMarkdown(doc.blocks, src.kind);
  const urls: string[] = []; eachNode(doc.blocks, (n) => { if (n.t === 'Image' && !urls.includes(n.c[2][0])) urls.push(n.c[2][0]); });
  for (const url of urls) {
    let bytes: Uint8Array | undefined; let name = '';
    if (/^data:/i.test(url)) { const m = /^data:([^;,]*)(;[^,]*)?,(.*)$/s.exec(url); if (m) try { bytes = /base64/i.test(m[2] ?? '') ? fromBase64(m[3].replace(/\s/g, '')) : enc.encode(decodeURIComponent(m[3])); name = `image.${m[1].split('/')[1]?.replace(/\+.*/, '').replace('jpeg', 'jpg') || 'png'}`; } catch { /* 깨진 주소 */ } }
    else if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(url)) { if (/^(https?:)?\/\//i.test(url)) remote.add(url); else missing.add(url); resolved.set(url, null); continue; }
    else if (media.size) { const hit = [...media].find(([n]) => n === url || n.endsWith(`/${url}`)); if (hit) [name, bytes] = hit; }
    else { const a = unsafePath(url) ? undefined : findAttachment(src.attachments, url); if (a) { name = a.name; bytes = a.bytes; } }
    if (!bytes?.length) { missing.add(url); resolved.set(url, null); continue; }
    if (o.images === 'drop' && to === 'md') { resolved.set(url, null); continue; }
    if (to === 'txt') { resolved.set(url, null); continue; }
    let kind = (sniff(bytes) ?? kindOf(name)) as Kind; const fit = await fitImage(ctx, { name, bytes, kind }, to); if (!fit) { missing.add(url); resolved.set(url, null); continue; }
    ({ bytes, kind } = fit); let n = byBytes.get(bytes); if (!n) { n = `image${images.size + 1}.${kind === 'jpeg' ? 'jpg' : kind}`; byBytes.set(bytes, n); images.set(n, bytes); }
    const mime = kind === 'svg' ? 'image/svg+xml' : `image/${kind}`; const data = () => `data:${mime};base64,${toBase64(bytes!)}`;
    if (to === 'pdf') resolved.set(url, n); else if (to !== 'md' && !EMBEDS.includes(to)) resolved.set(url, `${stem(baseName(src.name))}_images/${n}`);
    else if (to === 'md') { if (src.kind === 'md' && !/^data:/i.test(url)) { resolved.set(url, url); images.delete(n); } else resolved.set(url, o.images === 'embed' ? data() : `${stem(baseName(src.name))}_images/${n}`); }
    else resolved.set(url, data()); // data 주소로 넣으면 내장·설치 Pandoc 모두 파일 접근 없이 같은 결과를 낸다
  }
  if (to === 'md' && o.images === 'embed') images.clear();
  const nodes = mapNodes(doc.blocks, (n) => {
    if (n.t === 'Para' || n.t === 'Plain') { const c = n.c.filter((x: Node) => !['SoftBreak', 'Space', 'LineBreak'].includes(x.t)); if (c.length === 1 && c[0].t === 'RawInline' && (PB_TEX.test(c[0].c[1]) || PB_HTML.test(c[0].c[1]))) return pageBreak(); }
    if (n.t === 'RawBlock') {
      const [f, s] = n.c as [string, string]; if (PB_TEX.test(s) || PB_HTML.test(s)) return pageBreak();
      if (/tex/.test(f) && MATH_ENV.test(s)) return to === 'md' ? undefined : { t: 'Para', c: [{ t: 'Math', c: [{ t: 'DisplayMath' }, s.trim().replace(/^\\begin\{equation\*?\}|\\end\{equation\*?\}$/g, '').replace(/\{(align|gather|eqnarray|multline)\*?\}/g, '{aligned}')] }] };
      if (to === 'md' || to === 'html') return undefined; if (/^\s*<!--[\s\S]*-->\s*$/.test(s)) return null; droppedHtml++; return null;
    }
    if (n.t === 'RawInline') { const [f, s] = n.c as [string, string]; if (f === 'html' && /^<br\s*\/?>$/i.test(s)) return { t: 'LineBreak' }; if (to === 'md' || to === 'html' || (to === 'epub' && INLINE_OK.test(s))) return undefined; if (/^<!--/.test(s) || (f === 'html' && INLINE_OK.test(s))) return null; droppedHtml++; return null; }
    if (n.t === 'Link' && !/^(https?:|mailto:|tel:|#|[^:]*$)/i.test(n.c[2][0])) return mapNodes(n.c[1], () => undefined); // javascript: 같은 주소는 글자만 남긴다
    if (n.t === 'Image') {
      const [attr, alt, [url, ttl]] = n.c; const r = resolved.get(url);
      if (r) return { t: 'Image', c: [attr, mapNodes(alt, () => undefined), [r, ttl]] };
      if (remote.has(url)) return to === 'md' ? undefined : { t: 'Link', c: [['', [], []], alt.length ? alt : [{ t: 'Str', c: url }], [url, '']] };
      if (o.images === 'drop' || to === 'txt') return alt.length ? { t: 'Emph', c: alt } : null; if (to === 'md') return undefined;
      return { t: 'Emph', c: [{ t: 'Str', c: '[' }, ...(alt.length ? alt : [{ t: 'Str', c: baseName(url).slice(0, 60) }]), { t: 'Str', c: ']' }] };
    }
    return undefined;
  });
  if (droppedHtml) ctx.note('warn', L(`문서에 직접 쓴 HTML·TeX 코드 ${droppedHtml}곳은 결과에서 뺐습니다.`, `${droppedHtml} raw HTML/TeX fragments were left out.`));
  if (remote.size && to !== 'md') ctx.note('warn', L(`인터넷에 있는 그림 ${remote.size}개는 내려받지 않고 링크로 바꿨습니다.`, `${remote.size} remote images were not downloaded; they were turned into links.`));
  if (missing.size && !(o.images === 'drop')) ctx.note('warn', L(`그림 ${missing.size}개를 찾지 못했습니다. 원고와 함께 그림 파일도 넣어 주세요: ${[...missing].slice(0, 3).map((u) => baseName(u.slice(0, 80))).join(', ')}`, `${missing.size} images were not found. Add the image files together with the document: ${[...missing].slice(0, 3).map((u) => baseName(u.slice(0, 80))).join(', ')}`));
  return { ...doc, blocks: nodes };
}
/** 전자책의 자동 차례와 표지 쪽 링크는 본문이 아니다. */
function dropNav(blocks: Node[]): Node[] {
  let nav = false; const go = (list: Node[]): Node[] => list.flatMap((n) => { const raw = n.t === 'RawBlock' ? String(n.c[1]) : ''; if (/^\s*<nav\b/i.test(raw)) { nav = !/<\/nav>/i.test(raw); return []; } if (/<\/nav>/i.test(raw)) { nav = false; return []; } if (nav) return []; return n.t === 'Div' ? [{ t: 'Div', c: [n.c[0], go(n.c[1])] }] : [n]; }); return go(blocks);
}
/** 마크다운으로 적을 수 없는 껍데기(div, span, 크기 지정, 그림 상자)를 벗겨 HTML 찌꺼기가 남지 않게 한다. */
function tidyForMarkdown(blocks: Node[], from: Kind): Node[] {
  const web = from === 'epub' || from === 'html'; const walk = (list: Node[]): Node[] => list.flatMap((n) => (n.t === 'Div' ? walk(n.c[1]) : [n]));
  return mapNodes(walk(blocks), (n) => {
    if (n.t === 'Div') return mapNodes(walk(n.c[1]), inner); return inner(n);
  }).filter((n: Node) => !((n.t === 'Para' || n.t === 'Plain') && !n.c.length));
  function inner(n: Node): Node | Node[] | null | undefined {
    if (n.t === 'Span') return mapNodes(n.c[1], inner);
    if (web && n.t === 'RawInline' && n.c[0] === 'html' && !INLINE_OK.test(n.c[1]) && !/^<br/i.test(n.c[1])) return null;
    if (web && n.t === 'RawBlock' && n.c[0] === 'html') return null;
    if (n.t === 'CodeBlock') return { t: 'CodeBlock', c: [['', n.c[0][1].length ? [n.c[0][1].find((k: string) => k !== 'sourceCode') ?? 'jtplain'] : ['jtplain'], []], n.c[1]] };
    if (n.t === 'Image') return { t: 'Image', c: [['', [], []], mapNodes(n.c[1], inner), [n.c[2][0], n.c[2][1].replace(/^fig:/, '')]] };
    if (n.t === 'Figure') { const pics: Node[] = []; let other = 0; for (const b of n.c[2] as Node[]) { const list = b.t === 'Plain' || b.t === 'Para' ? b.c : [b]; for (const x of list) if (x.t === 'Image') pics.push(x); else if (!['Space', 'SoftBreak', 'LineBreak'].includes(x.t)) other++; } if (pics.length === 1 && !other) { const cap = (n.c[1][1] as Node[]).flatMap((b) => (b.t === 'Plain' || b.t === 'Para' ? b.c : [])); return { t: 'Para', c: [{ t: 'Image', c: [['', [], []], mapNodes(cap.length ? cap : pics[0].c[1], inner), pics[0].c[2]] }] }; } return undefined; }
    if (n.t === 'Header') return { t: 'Header', c: [n.c[0], [n.c[1][0], [], []], mapNodes(n.c[2], inner)] };
    return undefined;
  }
}
/** 받는 쪽이 못 여는 그림 형식은 PNG로 바꾼다. */
async function fitImage(ctx: ToolContext, f: FileItem, to: DocTarget): Promise<{ bytes: Uint8Array; kind: Kind } | undefined> {
  const ok: Record<string, Kind[]> = { docx: ['png', 'jpeg', 'gif', 'bmp', 'tiff'], epub: ['png', 'jpeg', 'gif', 'svg'], pdf: ['png', 'jpeg', 'gif', 'svg', 'webp'], html: ['png', 'jpeg', 'gif', 'svg', 'webp', 'avif'], odt: ['png', 'jpeg', 'gif', 'svg'], rtf: ['png', 'jpeg'], pptx: ['png', 'jpeg', 'gif'], ipynb: ['png', 'jpeg'], tex: ['png', 'jpeg'] };
  if ((ok[to] ?? IMAGE_KINDS).includes(f.kind)) return f;
  if (!IMAGE_KINDS.includes(f.kind)) { ctx.note('warn', L(`${/\.(emf|wmf)$/i.test(f.name) ? 'EMF/WMF' : f.kind.toUpperCase()} 그림은 바꿀 수 없어 뺐습니다. Word에서 PNG로 바꿔 넣어 주세요.`, `An ${/\.(emf|wmf)$/i.test(f.name) ? 'EMF/WMF' : f.kind.toUpperCase()} image could not be converted and was left out.`)); return undefined; }
  try { const d = await decodeImage(ctx, f); return { bytes: await encodeImage(ctx, d.px, 'png', { icc: d.icc }), kind: 'png' }; } catch { return undefined; }
}
function tocBlocks(doc: Doc): Node[] {
  const items: { level: number; id: string; text: any[] }[] = []; for (const b of doc.blocks) if (b.t === 'Header' && b.c[0] <= 3 && b.c[1][0]) items.push({ level: b.c[0], id: b.c[1][0], text: mapNodes(b.c[2], (n) => (n.t === 'Note' ? null : n.t === 'Link' ? n.c[1] : undefined)) });
  if (!items.length) return []; const build = (from: number, level: number): [Node, number] => { const list: Node[][] = []; let i = from; while (i < items.length && items[i].level >= level) { const cur: Node[] = [{ t: 'Plain', c: [{ t: 'Link', c: [['', [], []], items[i].text, [`#${items[i].id}`, '']] }] }]; const lv = items[i].level; i++; if (i < items.length && items[i].level > lv) { const [sub, n] = build(i, items[i].level); cur.push(sub); i = n; } list.push(cur); } return [{ t: 'BulletList', c: list }, i]; };
  const out: Node[] = []; let i = 0; while (i < items.length) { const [l, n] = build(i, items[i].level); out.push(l); i = n; } return [{ t: 'Div', c: [['toc', ['toc'], []], out] }];
}
