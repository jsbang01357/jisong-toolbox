import YAML from 'yaml';
import { decodeText, encodeText, fail, type FileItem } from '@jt/core';
import { readZip, writeZip } from './zip.ts';

export type DocMeta = Record<'title' | 'author' | 'subject' | 'keywords' | 'description' | 'language' | 'date' | 'publisher', string>;
export const META_KEYS: (keyof DocMeta)[] = ['title', 'author', 'subject', 'keywords', 'description', 'language', 'date', 'publisher'];
const dec = new TextDecoder(); const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const un = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const get = (s: string, tag: string) => un(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(s)?.[1] ?? '').trim();
function set(s: string, tag: string, value: string, close: string, attrs = ''): string {
  const re = new RegExp(`<${tag}((?:\\s[^>]*)?)>[\\s\\S]*?</${tag}>|<${tag}((?:\\s[^>]*)?)/>`); if (!value) return s.replace(re, '');
  if (re.test(s)) return s.replace(re, (_m, a, b) => `<${tag}${a ?? b ?? ''}>${xml(value)}</${tag}>`); return s.replace(close, () => `<${tag}${attrs}>${xml(value)}</${tag}>${close}`);
}
const DOCX: Partial<Record<keyof DocMeta, string>> = { title: 'dc:title', author: 'dc:creator', subject: 'dc:subject', keywords: 'cp:keywords', description: 'dc:description', language: 'dc:language' };
const EPUB: Partial<Record<keyof DocMeta, string>> = { title: 'dc:title', author: 'dc:creator', subject: 'dc:subject', description: 'dc:description', language: 'dc:language', date: 'dc:date', publisher: 'dc:publisher' };
const opfPath = (files: Map<string, Uint8Array>) => /full-path="([^"]+)"/.exec(dec.decode(files.get('META-INF/container.xml') ?? new Uint8Array()))?.[1] ?? fail('epub', 'EPUB 구조가 올바르지 않습니다.', 'The EPUB structure is invalid.');
const FRONT = /^\ufeff?---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
const empty = (): DocMeta => Object.fromEntries(META_KEYS.map((k) => [k, ''])) as DocMeta;

export function readDocMeta(f: FileItem): { meta: DocMeta; extra: [string, string][] } {
  const meta = empty(); const extra: [string, string][] = [];
  if (f.kind === 'docx') { const { files } = readZip(f.bytes); const core = dec.decode(files.get('docProps/core.xml') ?? new Uint8Array()), app = dec.decode(files.get('docProps/app.xml') ?? new Uint8Array()); for (const [k, t] of Object.entries(DOCX)) meta[k as keyof DocMeta] = get(core, t); for (const [l, v] of [['마지막 수정자 · Last modified by', get(core, 'cp:lastModifiedBy')], ['만든 날 · Created', get(core, 'dcterms:created')], ['고친 날 · Modified', get(core, 'dcterms:modified')], ['회사 · Company', get(app, 'Company')], ['프로그램 · Application', get(app, 'Application')], ['편집 시간(분) · Editing time', get(app, 'TotalTime')]]) if (v) extra.push([l, v]); }
  else if (f.kind === 'epub') { const { files } = readZip(f.bytes); const opf = dec.decode(files.get(opfPath(files)) ?? new Uint8Array()); for (const [k, t] of Object.entries(EPUB)) meta[k as keyof DocMeta] = get(opf, t); }
  else { const m = FRONT.exec(decodeText(f.bytes).text); if (m) { let y: any; try { y = YAML.parse(m[1]) ?? {}; } catch { return fail('yaml', '문서 앞의 YAML 머리말을 읽을 수 없습니다.', 'The YAML front matter cannot be parsed.'); } for (const [k, v] of Object.entries(y)) { const s = Array.isArray(v) ? v.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ') : v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''); const key = k === 'lang' ? 'language' : k; if (key in meta) meta[key as keyof DocMeta] = s; else extra.push([k, s]); } } }
  return { meta, extra };
}
/** 메타데이터만 고친다. 본문과 서식은 한 글자도 다시 쓰지 않는다. clean이면 편집자·회사·시간 기록까지 지운다. */
export function writeDocMeta(f: FileItem, next: Partial<DocMeta>, clean: boolean): Uint8Array {
  if (f.kind === 'docx') {
    const { files } = readZip(f.bytes); const NS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"></cp:coreProperties>';
    let core = files.has('docProps/core.xml') ? dec.decode(files.get('docProps/core.xml')) : fail('docx-core', '이 Word 파일에는 문서 속성이 없습니다. Word에서 한 번 저장한 뒤 넣어 주세요.', 'This Word file has no document properties. Save it once in Word first.'); if (!/<\/cp:coreProperties>/.test(core)) core = NS;
    if (clean) { for (const t of ['cp:lastModifiedBy', 'cp:revision', 'dcterms:created', 'dcterms:modified', 'cp:lastPrinted', 'cp:category', 'cp:contentStatus', ...Object.values(DOCX)]) core = set(core, t, '', ''); const app = files.get('docProps/app.xml'); if (app) files.set('docProps/app.xml', encodeText(['Company', 'Manager', 'TotalTime', 'Template', 'HyperlinkBase'].reduce((s, t) => set(s, t, '', ''), dec.decode(app)))); if (files.has('docProps/custom.xml')) files.set('docProps/custom.xml', encodeText(dec.decode(files.get('docProps/custom.xml')).replace(/<property [\s\S]*<\/property>/, ''))); }
    for (const [k, t] of Object.entries(DOCX)) if (next[k as keyof DocMeta] !== undefined) core = set(core, t, next[k as keyof DocMeta]!, '</cp:coreProperties>');
    files.set('docProps/core.xml', encodeText(core)); return writeZip(files, { first: '[Content_Types].xml' });
  }
  if (f.kind === 'epub') { const { files } = readZip(f.bytes); const p = opfPath(files); let opf = dec.decode(files.get(p)); const close = /<\/(?:opf:)?metadata>/.exec(opf)?.[0] ?? '</metadata>'; if (clean) for (const t of ['dc:contributor', 'dc:rights', 'dc:source', 'dc:publisher', 'dc:description', 'dc:subject', 'dc:creator']) opf = set(opf, t, '', ''); for (const [k, t] of Object.entries(EPUB)) if (next[k as keyof DocMeta] !== undefined && !(['title', 'language'].includes(k) && !next[k as keyof DocMeta])) opf = set(opf, t, next[k as keyof DocMeta]!, close); files.set(p, encodeText(opf)); return writeZip(files, { first: 'mimetype' }); }
  const { text } = decodeText(f.bytes); const m = FRONT.exec(text); const doc = m && !clean ? YAML.parseDocument(m[1]) : new YAML.Document({}); for (const k of META_KEYS) { const v = next[k]; if (v === undefined) continue; const key = k === 'language' ? 'lang' : k; if (v) doc.set(key, k === 'keywords' ? v.split(/\s*,\s*/) : v); else doc.delete(key); }
  const body = (m ? text.slice(m[0].length) : text).replace(/^\ufeff/, ''); const y = doc.toString({ lineWidth: 0 }).trim(); return encodeText(y && y !== '{}' ? `---\n${y}\n---\n${m ? '' : '\n'}${body}` : body);
}
