import Papa from 'papaparse';
import YAML from 'yaml';
import { decodeText, fail, L, ToolError, type FileItem, type ToolContext } from '@jt/core';
import { readZip } from './zip.ts';
import { toBuffer } from './load.ts';

export type Rows = string[][];
export function parseCsv(ctx: ToolContext, f: FileItem, delimiter = ''): Rows {
  const { text, encoding } = decodeText(f.bytes); if (encoding !== 'utf-8') ctx.note('info', L(`${encoding.toUpperCase()}로 저장된 파일이라 UTF-8로 바꿔 읽었습니다.`, `The file was ${encoding.toUpperCase()}; it was read as UTF-8.`));
  const r = Papa.parse<string[]>(text.replace(/^\ufeff/, ''), { delimiter: delimiter || (f.kind === 'tsv' ? '\t' : ''), skipEmptyLines: 'greedy' });
  const q = r.errors.find((e) => e.type === 'Quotes'); if (q) fail('csv', `${(q.row ?? 0) + 1}행의 따옴표가 닫히지 않았습니다.`, `Unclosed quote on row ${(q.row ?? 0) + 1}.`);
  if (!r.data.length) fail('empty', '표에 내용이 없습니다.', 'The table is empty.');
  const w = r.data[0].length, odd = r.data.filter((x) => x.length !== w).length; if (odd) ctx.note('warn', L(`열 개수가 첫 행(${w}개)과 다른 행이 ${odd}개 있습니다. 넘치는 값은 버리지 않습니다.`, `${odd} rows have a different number of columns than the first row (${w}). Extra values are kept.`));
  return r.data;
}
export const toCsv = (rows: Rows, o: { delimiter?: string; quoteAll?: boolean; guard?: boolean } = {}) => `${Papa.unparse(o.guard ? rows.map((r) => r.map((c) => (/^[=+@\t\r]|^-(?!\d)/.test(c) ? `'${c}` : c))) : rows, { delimiter: o.delimiter ?? ',', quotes: !!o.quoteAll, newline: '\r\n' })}\r\n`;

/** 값이 똑같이 되돌아올 때만 숫자로 본다. 전화번호와 앞자리 0, 긴 식별번호가 망가지지 않는다. */
export const typed = (s: string): string | number | boolean | null => (s === '' ? null : s === 'true' ? true : s === 'false' ? false : /^-?(0|[1-9]\d*)(\.\d+)?$/.test(s) && String(Number(s)) === s ? Number(s) : s);
export function rowsToObjects(ctx: ToolContext, rows: Rows, types: boolean): Record<string, unknown>[] {
  const seen = new Map<string, number>(); const head = rows[0].map((h, i) => { const k = h.trim() || `column${i + 1}`; const n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return n > 1 ? `${k}_${n}` : k; });
  if ([...seen.values()].some((n) => n > 1)) ctx.note('warn', L('이름이 같은 열이 있어 뒤에 번호를 붙였습니다.', 'Duplicate column names were numbered.'));
  // 첫 행보다 긴 행의 값도 버리지 않는다
  return rows.slice(1).map((r) => { const o = Object.create(null); head.forEach((h, i) => { const v = r[i] ?? ''; o[h] = types ? typed(v) : v; }); for (let i = head.length; i < r.length; i++) if (r[i] !== '') { let k = `column${i + 1}`; while (k in o) k += '_'; o[k] = types ? typed(r[i]) : r[i]; } return o; });
}
/** 한 객체 안에 같은 이름이 두 번 나오는 곳의 수. 표준 파서는 마지막 값만 남기고 말없이 버린다. */
export function repeatedKeys(text: string): number {
  let n = 0, last: string | undefined; const st: (Set<string> | null)[] = [];
  for (const [t] of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\],:]/g)) { if (t === '{') st.push(new Set()); else if (t === '[') st.push(null); else if (t === '}' || t === ']') st.pop(); else if (t === ':' && last !== undefined) { const top = st.at(-1); if (top) { if (top.has(last)) n++; top.add(last); } } last = t[0] === '"' ? (t.includes('\\') ? String(JSON.parse(t)) : t.slice(1, -1)) : undefined; }
  return n;
}
/** 겹친 이름을 알린다. kept면 결과에도 그대로 남아 있다. */
export function noteRepeated(ctx: ToolContext, text: string, kept = false) { const n = repeatedKeys(text); if (n) ctx.note('warn', kept ? L(`같은 이름이 겹친 곳이 ${n}군데 있습니다. 값은 그대로 두었지만, 많은 프로그램이 마지막 것만 읽습니다.`, `${n} keys are repeated inside the same object. They were kept, but most programs read only the last one.`) : L(`같은 이름이 겹친 곳이 ${n}군데 있어 마지막 값만 담았습니다.`, `${n} keys are repeated inside the same object. Only the last value of each was kept.`)); }
const cell = (v: unknown): string => (v === null || v === undefined ? '' : typeof v === 'object' ? stringify(v, 0) : String(v));
export function objectsToRows(ctx: ToolContext, data: unknown): Rows {
  let v = data; if (v && typeof v === 'object' && !Array.isArray(v)) { const arrays = Object.values(v).filter(Array.isArray); v = arrays.length === 1 ? arrays[0] : [v]; }
  if (!Array.isArray(v) || !v.length) return fail('shape', '표로 만들려면 [{…}, {…}] 같은 배열이 필요합니다.', 'An array such as [{…}, {…}] is required to build a table.');
  if (v.every(Array.isArray)) return v.map((r: unknown[]) => r.map(cell));
  if (!v.every((x) => x && typeof x === 'object')) return [['value'], ...v.map((x) => [cell(x)])];
  const keys = [...new Set(v.flatMap((x) => Object.keys(x as object)))]; if (v.some((x) => Object.values(x as object).some((y) => y && typeof y === 'object'))) ctx.note('info', L('안쪽에 겹친 값은 JSON 글자로 한 칸에 넣었습니다.', 'Nested values were stored as JSON text in a single cell.'));
  return [keys, ...v.map((x) => keys.map((k) => cell((x as Record<string, unknown>)[k])))];
}

/** 자바스크립트 숫자로 담지 못하는 큰 정수를 지키려고 YAML 파서의 BigInt를 쓴다. JSON은 YAML의 부분집합이다. */
export function parseJson(text: string): unknown { const t = text.replace(/^\ufeff/, ''); try { const v = JSON.parse(t); return /\d{16,}/.test(t) ? YAML.parse(t, { intAsBigInt: true, uniqueKeys: false, maxAliasCount: 0 }) : v; } catch (e) { throw jsonError(t, e as Error); } }
export function jsonError(text: string, e: Error): ToolError {
  let pos = Number(/position (\d+)/.exec(e.message)?.[1] ?? NaN); if (Number.isNaN(pos)) pos = findJsonError(text); const before = text.slice(0, pos); const line = before.split('\n').length, col = pos - before.lastIndexOf('\n');
  return new ToolError('json', L(`JSON 문법 오류: ${line}행 ${col}번째 글자 근처`, `JSON syntax error near line ${line}, column ${col}`));
}
/** Safari는 오류 위치를 알려 주지 않으므로 직접 찾는다. */
export function findJsonError(s: string): number {
  let i = 0; const ws = () => { while (/[ \t\r\n]/.test(s[i] ?? '')) i++; }; const bad = (): never => { throw i; };
  const val = (d: number): void => {
    ws(); if (d > 5000) bad(); const c = s[i];
    if (c === '{' || c === '[') { const close = c === '{' ? '}' : ']'; i++; ws(); if (s[i] === close) { i++; return; } for (;;) { if (c === '{') { ws(); if (s[i] !== '"') bad(); st(); ws(); if (s[i] !== ':') bad(); i++; } val(d + 1); ws(); if (s[i] === ',') { i++; ws(); if (s[i] === close) bad(); continue; } if (s[i] === close) { i++; return; } bad(); } }
    if (c === '"') return st(); const m = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(s.slice(i, i + 400)); if (!m) bad(); i += m![0].length;
  };
  const st = () => { const at = i; i++; while (i < s.length && s[i] !== '"') { if (s[i] === '\\') i++; else if (s[i] < ' ') bad(); i++; } if (i >= s.length) { i = at; bad(); } i++; };
  try { val(0); ws(); if (i < s.length) bad(); return s.length; } catch (e) { if (typeof e === 'number') return e; throw e; }
}
export function stringify(v: unknown, indent: number): string { const big = new Map<string, string>(); const tag = `\u0001big${Math.random().toString(36).slice(2)}:`; const s = JSON.stringify(v, (_k, x) => { if (typeof x !== 'bigint') return x; if (Number.isSafeInteger(Number(x))) return Number(x); const k = `${tag}${x}`; big.set(k, String(x)); return k; }, indent); return big.size ? s.replace(new RegExp(`"\\\\u0001big[a-z0-9]+:(-?\\d+)"`, 'g'), '$1') : s; }
/** 값을 해석하지 않고 토큰 사이의 공백만 바꾼다. 1.0이나 큰 숫자의 표기가 그대로 남는다. */
export function reformatJson(s: string, indent: string): string {
  const tokens = s.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g) ?? []; const out: string[] = []; let depth = 0;
  const nl = () => { if (indent) out.push('\n', indent.repeat(depth)); }; const isOpen = (k?: string) => k === '{' || k === '[', isClose = (k?: string) => k === '}' || k === ']';
  tokens.forEach((k, i) => {
    if (isOpen(k)) { out.push(k); if (!isClose(tokens[i + 1])) { depth++; nl(); } }
    else if (isClose(k)) { if (!isOpen(tokens[i - 1])) { depth--; nl(); } out.push(k); }
    else if (k === ',') { out.push(k); nl(); } else if (k === ':') out.push(indent ? ': ' : ':'); else out.push(k);
  });
  return out.join('');
}
/** 값의 표기는 그대로 두고 키 순서만 바꾼다. 문법 검사를 마친 글에만 쓴다. */
export function sortJson(s: string): string {
  const k = s.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g) ?? []; let i = 0;
  const val = (): string => {
    const t = k[i++]; if (t === '[') { const a: string[] = []; while (k[i] !== ']') { a.push(val()); if (k[i] === ',') i++; } i++; return `[${a.join(',')}]`; }
    if (t !== '{') return t; const a: [string, string, string][] = []; while (k[i] !== '}') { const key = k[i]; i += 2; a.push([JSON.parse(key), key, val()]); if (k[i] === ',') i++; } i++;
    return `{${a.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)).map(([, x, y]) => `${x}:${y}`).join(',')}}`;
  }; return val();
}
export function parseYaml(text: string): unknown { try { const docs = YAML.parseAllDocuments(text, { intAsBigInt: true }); const e = (docs as any[]).flatMap((d) => d.errors)[0]; if (e) throw e; const out = (docs as any[]).map((d) => d.toJS({ maxAliasCount: 100 })); return out.length > 1 ? out : out[0]; } catch (e: any) { const p = e.linePos?.[0]; throw new ToolError('yaml', L(`YAML 문법 오류${p ? `: ${p.line}행 ${p.col}번째 글자 근처` : ''}`, `YAML syntax error${p ? ` near line ${p.line}, column ${p.col}` : ''}`)); } }
export const toYaml = (v: unknown) => YAML.stringify(v, { lineWidth: 0 });

export interface Sheet { name: string; rows: Rows }
const pad = (n: number) => String(n).padStart(2, '0');
function excelCell(v: any): string {
  if (v === null || v === undefined) return ''; if (v instanceof Date) { const d = `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`; const t = v.getUTCHours() + v.getUTCMinutes() + v.getUTCSeconds() ? ` ${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}:${pad(v.getUTCSeconds())}` : ''; return v.getUTCFullYear() < 1900 ? t.trim() : d + t; }
  if (typeof v === 'object') { if ('richText' in v) return v.richText.map((r: any) => r.text).join(''); if ('error' in v) return v.error; if ('formula' in v || 'sharedFormula' in v) return excelCell(v.result); if ('text' in v) return excelCell(v.text); return ''; }
  return typeof v === 'number' ? String(Number(v.toPrecision(15))) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v);
}
const excel = () => import('exceljs/dist/exceljs.min.js' as string).then((m) => m.default ?? m);
export async function readXlsx(ctx: ToolContext, f: FileItem): Promise<Sheet[]> {
  const { files } = readZip(f.bytes); if (![...files.keys()].some((n) => n.startsWith('xl/'))) fail('not-xlsx', 'Excel(.xlsx) 파일이 아닙니다. 옛 .xls는 Excel에서 .xlsx로 저장해 주세요.', 'This is not an .xlsx file. Save old .xls files as .xlsx first.');
  const E = await excel(); const wb = new E.Workbook(); try { await wb.xlsx.load(toBuffer(f.bytes)); } catch { fail('xlsx', 'Excel 파일을 읽지 못했습니다. 암호가 걸렸거나 손상된 파일일 수 있습니다.', 'Could not read the Excel file. It may be protected or damaged.'); }
  let formulas = 0, blank = 0, hidden = 0; const sheets: Sheet[] = wb.worksheets.map((ws: any) => { if (ws.state !== 'visible') hidden++; const rows: Rows = []; const w = ws.actualColumnCount ? ws.columnCount : 0; ws.eachRow({ includeEmpty: true }, (row: any) => { const r: string[] = []; for (let c = 1; c <= w; c++) { const x = row.getCell(c); if (x.isMerged && x.master !== x) { r.push(''); continue; } const v = x.value; if (v && typeof v === 'object' && ('formula' in v || 'sharedFormula' in v)) { formulas++; if (v.result === undefined) blank++; } r.push(excelCell(v)); } rows.push(r); }); while (rows.length && rows.at(-1)!.every((x) => !x)) rows.pop(); return { name: ws.name, rows }; });
  if (formulas) ctx.note('info', L(`수식 ${formulas}개는 마지막으로 계산된 값으로 옮겼습니다.`, `${formulas} formulas were replaced by their last calculated values.`)); if (blank) ctx.note('warn', L(`계산된 값이 저장되지 않은 수식 ${blank}개는 빈칸입니다. Excel에서 한 번 저장한 뒤 다시 넣어 주세요.`, `${blank} formulas have no saved value and are blank. Open and save the file in Excel first.`)); if (hidden) ctx.note('info', L(`숨긴 시트 ${hidden}개도 함께 처리했습니다.`, `${hidden} hidden sheets were included.`));
  return sheets.filter((s) => s.rows.length);
}
export async function writeXlsx(sheets: Sheet[], o: { numbers: boolean }): Promise<Uint8Array> {
  const E = await excel(); const wb = new E.Workbook(); const used = new Set<string>();
  for (const s of sheets) { let name = s.name.replace(/[[\]:*?/\\]/g, '_').slice(0, 31) || 'Sheet'; for (let i = 2; used.has(name.toLowerCase()); i++) name = `${name.slice(0, 27)} (${i})`; used.add(name.toLowerCase()); const ws = wb.addWorksheet(name); for (const r of s.rows) ws.addRow(r.map((c) => (o.numbers ? typed(c) : c === '' ? null : c))); ws.getRow(1).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }]; ws.columns?.forEach((col: any, i: number) => { col.width = Math.min(50, Math.max(8, ...s.rows.slice(0, 200).map((r) => [...(r[i] ?? '')].reduce((n, ch) => n + (ch > '\u1100' ? 2 : 1), 2)))); }); }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
