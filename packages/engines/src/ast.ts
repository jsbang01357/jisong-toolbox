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
/** 변환 앞뒤를 견줄 때 쓰는 요약. 글 자체는 화면에 그대로 내보내지 않는다. */
export interface Profile { stats: Stats; words: Map<string, number>; /** 띄어쓰기를 뺀 글 전체 */ flat: string; headings: string[]; links: string[]; cells: string[] }
export const count = (l: string[]) => { const m = new Map<string, number>(); for (const x of l) m.set(x, (m.get(x) ?? 0) + 1); return m; };
export const overlap = (a: Map<string, number>, b: Map<string, number>) => { let kept = 0, all = 0; for (const [k, n] of a) { all += n; kept += Math.min(n, b.get(k) ?? 0); } return { kept, all }; };
const flat = (s: string) => s.normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
/** 표의 칸을 읽는 순서대로 */
export function cellsOf(t: Node): string[] { const out: string[] = []; const rows = [...(t.c[3]?.[1] ?? []), ...(t.c[4] ?? []).flatMap((b: any) => [...(b[2] ?? []), ...(b[3] ?? [])]), ...(t.c[5]?.[1] ?? [])]; for (const r of rows) for (const c of r[1] ?? []) out.push(plain(c[4])); return out; }
const allText = (x: any): string => { let s = ''; const go = (v: any): void => { if (Array.isArray(v)) v.forEach(go); else if (v?.t === 'Str') s += v.c; else if (v?.t === 'Code' || v?.t === 'CodeBlock') s += ` ${v.c[1]} `; else if (v?.t === 'Cite' || v?.t === 'Math' || v?.t === 'RawInline' || v?.t === 'RawBlock') return; else if (['Space', 'SoftBreak', 'LineBreak'].includes(v?.t)) s += ' '; else if (v?.c) { go(v.c); if (/^(Para|Plain|Header|Table|Div|Figure|Note)$/.test(v.t)) s += ' '; } }; go(x); return s; };
export function profile(doc: Doc): Profile {
  const headings: string[] = [], links: string[] = [], cells: string[] = []; eachNode(doc.blocks, (n) => { if (n.t === 'Header') headings.push(`${n.c[0]}:${flat(plain(n.c[2]))}`); else if (n.t === 'Link' && !/^#/.test(n.c[2][0])) links.push(String(n.c[2][0]).replace(/\/$/, '')); else if (n.t === 'Table') cells.push(...cellsOf(n).map(flat).filter(Boolean)); });
  const words = allText(doc.blocks).split(/\s+/).map(flat).filter(Boolean); return { stats: stats(doc), words: count(words), flat: words.join(''), headings, links, cells };
}
/** 표와 그림의 설명 앞에 번호를 붙인다. */
export function numberCaptions(blocks: Node[], ko: boolean): Node[] {
  let t = 0, f = 0; const put = (cap: any, label: string) => { const first = cap?.[1]?.[0]; return first && (first.t === 'Plain' || first.t === 'Para') ? [cap[0], [{ ...first, c: [{ t: 'Str', c: label }, { t: 'Space' }, ...first.c] }, ...cap[1].slice(1)]] : cap; };
  return mapNodes(blocks, (n) => { if (n.t === 'Table' && plain(n.c[1][1])) return { t: 'Table', c: [n.c[0], put(n.c[1], `${ko ? '표' : 'Table'} ${++t}.`), ...n.c.slice(2)] }; if (n.t === 'Figure' && plain(n.c[1][1])) return { t: 'Figure', c: [n.c[0], put(n.c[1], `${ko ? '그림' : 'Figure'} ${++f}.`), n.c[2]] }; return undefined; });
}
const REF = /^(?:\.\/)+/;
/** 문서가 가리키는 경로로 첨부를 찾는다. 경로가 다르면 파일 이름으로 한 번 더 찾는다. */
export function findAttachment(list: FileItem[] | undefined, url: string): FileItem | undefined {
  let u = url; try { u = decodeURIComponent(url); } catch { /* 이미 풀린 주소 */ }
  u = u.replace(/\\/g, '/').replace(REF, '').normalize('NFC'); const n = (f: FileItem) => f.name.replace(REF, '').normalize('NFC'); const base = u.split('/').pop()!.toLowerCase();
  return list?.find((f) => n(f) === u) ?? list?.find((f) => u.endsWith(`/${n(f)}`) || n(f).endsWith(`/${u}`)) ?? list?.find((f) => n(f).split('/').pop()!.toLowerCase() === base);
}
