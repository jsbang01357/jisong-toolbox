import { L, type FileItem, type L10n } from '@jt/core';

/** Pandoc JSON AST. 필요한 만큼만 다룬다. */
export type Node = { t: string; c?: any };
export interface Doc { 'pandoc-api-version': number[]; meta: Record<string, any>; blocks: Node[] }

/** 모든 노드를 돌며 바꾼다. null이면 지우고, 배열이면 펼치고, undefined면 그대로 둔다. */
export function mapNodes(x: any, fn: (n: Node) => Node | Node[] | null | undefined): any {
  if (Array.isArray(x)) return x.flatMap((v) => { if (v && typeof v === 'object' && typeof v.t === 'string') { const r = fn(v); if (r === null) return []; if (Array.isArray(r)) return r; const n = r ?? v; return [r === undefined ? { ...n, ...(n.c !== undefined ? { c: mapNodes(n.c, fn) } : {}) } : n]; } return [mapNodes(v, fn)]; });
  if (x && typeof x === 'object') { if (typeof x.t === 'string') return { ...x, ...(x.c !== undefined ? { c: mapNodes(x.c, fn) } : {}) }; return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, mapNodes(v, fn)])); }
  return x;
}
export function eachNode(x: any, fn: (n: Node) => void): void {
  if (Array.isArray(x)) for (const v of x) eachNode(v, fn);
  else if (x && typeof x === 'object') { if (typeof x.t === 'string') fn(x); for (const v of Object.values(x)) if (typeof v === 'object') eachNode(v, fn); }
}
export function plain(x: any): string {
  let s = ''; const go = (v: any): void => {
    if (Array.isArray(v)) v.forEach(go);
    else if (v?.t === 'Str') s += v.c; else if (v?.t === 'Space' || v?.t === 'SoftBreak' || v?.t === 'LineBreak') s += ' ';
    else if (v?.t === 'Code' || v?.t === 'Math') s += v.c[1]; else if (v?.t === 'MetaString') s += v.c; else if (v?.t === 'Quoted') { s += v.c[0].t === 'SingleQuote' ? '‘' : '“'; go(v.c[1]); s += v.c[0].t === 'SingleQuote' ? '’' : '”'; }
    else if (v?.t !== 'Note' && v?.c) go(v.c);
  }; go(x); return s.trim();
}
export const metaText = (m: any): string => (m ? (m.t === 'MetaList' ? m.c.map(metaText).join(', ') : plain(m)) : '');
export const metaStr = (s: string) => ({ t: 'MetaInlines', c: s.split(' ').flatMap((w, i) => [...(i ? [{ t: 'Space' }] : []), ...(w ? [{ t: 'Str', c: w }] : [])]) });

export const ELEMENTS: [string, L10n, string[]][] = [
  ['heading', L('제목', 'Headings'), ['Header']], ['table', L('표', 'Tables'), ['Table']], ['footnote', L('각주', 'Footnotes'), ['Note']],
  ['citation', L('인용', 'Citations'), ['Cite']], ['image', L('그림', 'Images'), ['Image']], ['link', L('링크', 'Links'), ['Link']],
  ['list', L('목록', 'Lists'), ['BulletList', 'OrderedList', 'DefinitionList']], ['math', L('수식', 'Math'), ['Math']], ['code', L('코드 블록', 'Code blocks'), ['CodeBlock']],
];
export type Stats = Record<string, number>;
export function stats(doc: Doc): Stats {
  const s: Stats = Object.fromEntries(ELEMENTS.map(([k]) => [k, 0])); const by = new Map(ELEMENTS.flatMap(([k, , ts]) => ts.map((t) => [t, k] as const)));
  eachNode(doc.blocks, (n) => { const k = by.get(n.t); if (k && !(k === 'link' && /^#/.test(n.c?.[2]?.[0] ?? ''))) s[k]++; });
  return s;
}
const REF = /^(?:\.\/)+/;
/** 문서가 가리키는 경로로 첨부를 찾는다. 경로가 다르면 파일 이름으로 한 번 더 찾는다. */
export function findAttachment(list: FileItem[] | undefined, url: string): FileItem | undefined {
  let u = url; try { u = decodeURIComponent(url); } catch { /* 이미 풀린 주소 */ }
  u = u.replace(/\\/g, '/').replace(REF, '').normalize('NFC'); const n = (f: FileItem) => f.name.replace(REF, '').normalize('NFC'); const base = u.split('/').pop()!.toLowerCase();
  return list?.find((f) => n(f) === u) ?? list?.find((f) => u.endsWith(`/${n(f)}`) || n(f).endsWith(`/${u}`)) ?? list?.find((f) => n(f).split('/').pop()!.toLowerCase() === base);
}
