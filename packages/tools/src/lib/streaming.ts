// 큰 글과 표를 나눠 읽어 처리한다. 결과는 통째로 처리할 때와 같아야 하고, tests/integration/stream.test.ts가 둘을 비교한다.
import { formatBytes, sizeOf, type FileItem, type Kind, type Options, type ToolContext, type ToolResult, type View } from '@jt/core';
import { csvRows, lineBatches, rowsToObjects, Seen, stringify, TextOut, toCsv, withSink, type Rows } from '@jt/engines';
import { b, count, L, n, s, suffix } from '../helpers.ts';
import { ToolError } from '@jt/core';

const done = (f: FileItem, out: FileItem, more: { label: ReturnType<typeof L>; value: string }[] = []): View => ({ type: 'stats', items: [...more, { label: L('원본 크기', 'Input size'), value: formatBytes(sizeOf(f)) }, { label: L('결과 크기', 'Output size'), value: formatBytes(sizeOf(out)) }] });
/** 줄 묶음마다 같은 처리를 한다. 앞뒤 줄을 보지 않는 처리에만 쓴다. */
export async function eachLine(ctx: ToolContext, f: FileItem, add: string, fn: (l: string[]) => string): Promise<ToolResult> {
  const out = await withSink(ctx, suffix(f, add), f.kind, async (k) => { const w = new TextOut(k); let first = true; for await (let l of lineBatches(ctx, ctx.io.open(f))) { if (first) l = [l[0].replace(/^\ufeff/, ''), ...l.slice(1)]; await w.add((first ? '' : '\n') + fn(l)); first = false; } return w.close(); }); return { files: [out], views: [done(f, out)] };
}
export async function dedupeLines(ctx: ToolContext, f: FileItem, o: Options): Promise<ToolResult> {
  const seen = new Seen(); let all = 0, kept = 0; const out = await withSink(ctx, suffix(f, ''), f.kind, async (k) => { const w = new TextOut(k); for await (let l of lineBatches(ctx, ctx.io.open(f))) { if (!all) l = [l[0].replace(/^\ufeff/, ''), ...l.slice(1)]; all += l.length; const keep = l.filter((x) => { if (!x.trim()) return !b(o, 'blank'); let q = b(o, 'trim') ? x.trim() : x; if (b(o, 'case')) q = q.toLowerCase(); return seen.add(q); }); if (keep.length) await w.add((kept ? '\n' : '') + keep.join('\n')); kept += keep.length; } return w.close(); });
  return { files: [out], views: [done(f, out, [{ label: L('원본 줄', 'Lines before'), value: count(all) }, { label: L('남은 줄', 'Lines after'), value: count(kept) }, { label: L('지운 줄', 'Removed'), value: count(all - kept) }])] };
}
const full = (r: string[]) => r.some((c) => c.trim() !== ''); // Papa의 greedy와 같게, 모두 빈 행은 건너뛴다
const preview = (rows: Rows, total: number): View => ({ type: 'table', columns: rows[0] ?? [], rows: rows.slice(1, 101), total: Math.max(0, total - 1) });
export async function csvToJson(ctx: ToolContext, f: FileItem, o: Options): Promise<ToolResult> {
  const ind = n(o, 'indent'); const pad = ind ? `\n${' '.repeat(ind)}` : ''; let head: string[] | undefined, total = 0, odd = 0; const first: Rows = [];
  const out = await withSink(ctx, suffix(f, '', 'json'), 'json', async (k) => { const w = new TextOut(k); await w.add('['); let any = false;
    for await (const part of csvRows(ctx, ctx.io.open(f), s(o, 'delimiter') || (f.kind === 'tsv' ? '\t' : ''))) { let rows = part.filter(full); if (!rows.length) continue; if (!head) { rowsToObjects(ctx, [rows[0]], false); head = rows[0]; first.push(head); total++; rows = rows.slice(1); } odd += rows.filter((r) => r.length !== head!.length).length; total += rows.length; if (first.length < 101) first.push(...rows.slice(0, 101 - first.length)); const objs = rowsToObjects({ ...ctx, note: () => {} }, [head, ...rows], b(o, 'types')); if (!objs.length) continue; await w.add((any ? ',' : '') + objs.map((x) => pad + (ind ? stringify(x, ind).replace(/\n/g, pad) : stringify(x, 0))).join(',')); any = true; }
    await w.add(any && ind ? '\n]\n' : ']\n'); return w.close(); });
  if (!head) throw new ToolError('empty', L('표에 내용이 없습니다.', 'The table is empty.')); if (odd) ctx.note('warn', L(`열 개수가 첫 행(${(head as string[]).length}개)과 다른 행이 ${odd}개 있습니다.`, `${odd} rows have a different number of columns than the first row.`)); return { files: [out], views: [preview(first, total)] };
}
export async function dedupeRows(ctx: ToolContext, f: FileItem, o: Options): Promise<ToolResult> {
  const seen = new Seen(); const d = f.kind === 'tsv' ? '\t' : ','; let head: string[] | undefined, idx: number[] = [], total = 0, kept = 0; const first: Rows = [];
  const out = await withSink(ctx, suffix(f, ''), f.kind as Kind, async (k) => { const w = new TextOut(k, b(o, 'bom'));
    for await (const part of csvRows(ctx, ctx.io.open(f), s(o, 'delimiter') || (f.kind === 'tsv' ? '\t' : ''))) { let rows = part.filter(full); if (!rows.length) continue; if (!head) { head = rows[0]; const h = head; const want = s(o, 'columns').split(',').map((x) => x.trim()).filter(Boolean); idx = want.length ? want.map((q) => { const i = h.findIndex((y) => y.trim() === q); if (i < 0) throw new ToolError('column', L(`'${q}' 열이 없습니다. 있는 열: ${h.join(', ')}`, `No column named '${q}'. Available: ${h.join(', ')}`)); return i; }) : h.map((_, i) => i); first.push(h); await w.add(toCsv([h], { delimiter: d })); rows = rows.slice(1); } total += rows.length; const keep = rows.filter((r) => seen.add(JSON.stringify(idx.map((i) => (b(o, 'loose') ? (r[i] ?? '').trim().toLowerCase() : (r[i] ?? '')))))); kept += keep.length; if (first.length < 101) first.push(...keep.slice(0, 101 - first.length)); if (keep.length) await w.add(toCsv(keep, { delimiter: d })); } return w.close(); });
  if (!head) throw new ToolError('empty', L('표에 내용이 없습니다.', 'The table is empty.')); return { files: [out], views: [done(f, out, [{ label: L('원본 행', 'Rows before'), value: count(total) }, { label: L('남은 행', 'Rows after'), value: count(kept) }, { label: L('지운 행', 'Removed'), value: count(total - kept) }]), preview(first, kept + 1)] };
}
export async function reDelimit(ctx: ToolContext, f: FileItem, o: Options): Promise<ToolResult> {
  const toTsv = f.kind === 'csv', kind: Kind = toTsv ? 'tsv' : 'csv'; const first: Rows = []; let total = 0; const out = await withSink(ctx, suffix(f, '', kind), kind, async (k) => { const w = new TextOut(k, b(o, 'bom')); for await (const part of csvRows(ctx, ctx.io.open(f), toTsv ? '' : '\t')) { const rows = part.filter(full); if (!rows.length) continue; total += rows.length; if (first.length < 101) first.push(...rows.slice(0, 101 - first.length)); await w.add(toCsv(rows, { delimiter: toTsv ? '\t' : ',', quoteAll: b(o, 'quote') })); } return w.close(); }); if (!total) throw new ToolError('empty', L('표에 내용이 없습니다.', 'The table is empty.')); return { files: [out], views: [preview(first, total)] };
}
