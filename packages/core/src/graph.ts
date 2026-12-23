import { baseName, sizeOf, stem, uniqueNames } from './files.ts';
import { accepts, checkOptions, runJob, type Exec, type JobError, type JobProgress } from './job.ts';
import type { RunHooks, JobOutcome } from './queue.ts';
import { L, ToolError, type FileItem, type Json, type Kind, type L10n, type Note, type ToolDef, type View } from './types.ts';
import type { Issue, Workflow } from './workflow.ts';

// 워크플로우 v2: 갈라지고 합쳐지는 단계 그래프. 되돌아가는 길(순환)과 임의 코드는 처음부터 담을 수 없다.
export interface RouteRule { /** 나가는 길 이름 */ port: string; label?: string; kinds?: Kind[]; /** *와 ?만 쓰는 이름 무늬 */ name?: string; minBytes?: number; maxBytes?: number }
interface NodeBase { id: string; label?: string }
export type GraphNode = NodeBase & (
  | { type: 'input'; accepts?: Kind[] }
  | { type: 'tool'; tool: string; options?: Record<string, Json>; /** continue: 된 것만 다음으로(기본), stop: 하나라도 실패하면 전체를 멈춤, pass: 실패한 원본도 다음으로 */ onError?: 'continue' | 'stop' | 'pass'; keep?: boolean }
  | { type: 'route'; rules: RouteRule[] }
  | { type: 'merge'; sort?: 'none' | 'name' }
  | { type: 'check'; minFiles?: number; maxFiles?: number; minBytes?: number; maxBytes?: number; kinds?: Kind[]; /** stop: 맞지 않으면 멈춤, route: 맞지 않는 파일을 fail 길로 */ onFail?: 'stop' | 'route' }
  | { type: 'output'; folder?: string }
);
export interface GraphEdge { from: string; port?: string; to: string }
export interface Graph { version: 2; id: string; name: L10n | string; description?: L10n | string; nodes: GraphNode[]; edges: GraphEdge[] }
export const MAX_NODES = 60;
export const PORTS = (n: GraphNode): string[] => (n.type === 'output' ? [] : n.type === 'route' ? [...n.rules.map((r) => r.port), 'rest'] : n.type === 'check' && n.onFail === 'route' ? ['out', 'fail'] : ['out']);

/** *는 아무 글자나, ?는 한 글자. 되돌아가지 않는 방식이라 오래 걸리지 않는다. */
export function glob(pattern: string, name: string): boolean {
  const p = pattern.normalize('NFC').toLowerCase(), s = name.normalize('NFC').toLowerCase(); let i = 0, j = 0, star = -1, mark = 0;
  while (j < s.length) { if (i < p.length && p[i] !== '*' && (p[i] === '?' || p[i] === s[j])) { i++; j++; } else if (p[i] === '*') { star = i++; mark = j; } else if (star >= 0) { i = star + 1; j = ++mark; } else return false; }
  while (p[i] === '*') i++; return i === p.length;
}
export const matches = (r: RouteRule, f: FileItem) => (!r.kinds?.length || r.kinds.includes(f.kind)) && (!r.name || r.name.split(',').some((x) => glob(x.trim(), baseName(f.name)))) && (r.minBytes === undefined || sizeOf(f) >= r.minBytes) && (r.maxBytes === undefined || sizeOf(f) <= r.maxBytes);

export interface GraphPlan { issues: Issue[]; /** 실행 순서. 같은 줄에 있는 것은 동시에 돈다. */ layers: string[][]; /** '단계:길' → 나올 수 있는 형식. undefined는 알 수 없음 */ kinds: Record<string, Kind[] | undefined>; accepts: Kind[] | 'any'; saved: string[] }
const key = (id: string, port = 'out') => `${id}:${port}`;
/** 실행 전에 연결, 순환, 형식, 옵션을 모두 확인한다. */
export function planGraph(g: Graph, find: (id: string) => ToolDef | undefined, input?: Record<string, Kind[]>): GraphPlan {
  const issues: Issue[] = []; const add = (step: string | undefined, ko: string, en: string) => { issues.push({ ...(step ? { step } : {}), message: L(ko, en) }); }; const byId = new Map<string, GraphNode>();
  for (const n of g.nodes) { if (byId.has(n.id)) add(n.id, `단계 이름이 겹칩니다: ${n.id}`, `Duplicate step id: ${n.id}`); byId.set(n.id, n); }
  if (g.nodes.length > MAX_NODES) add(undefined, `단계는 ${MAX_NODES}개까지 넣을 수 있습니다.`, `Up to ${MAX_NODES} steps are allowed.`);
  if (!g.nodes.some((n) => n.type === 'input')) add(undefined, '파일을 넣는 단계가 없습니다.', 'There is no input step.'); if (!g.nodes.some((n) => n.type === 'tool')) add(undefined, '도구를 하나 이상 넣어 주세요.', 'Add at least one tool.');
  const edges = g.edges.filter((e) => { const a = byId.get(e.from), b = byId.get(e.to); if (!a || !b) { add(e.to, '없는 단계와 이어져 있습니다.', 'Connected to a missing step.'); return false; } if (b.type === 'input' || a.type === 'output') { add(b.id, '이 방향으로는 이을 수 없습니다.', 'Steps cannot be connected this way.'); return false; } if (!PORTS(a).includes(e.port ?? 'out')) { add(a.id, `없는 길입니다: ${e.port}`, `Unknown port: ${e.port}`); return false; } return true; });
  const wait = new Map(g.nodes.map((n) => [n.id, new Set(edges.filter((e) => e.to === n.id).map((e) => e.from))])); const layers: string[][] = []; const left = new Set(g.nodes.map((n) => n.id));
  while (left.size) { const now = [...left].filter((id) => [...wait.get(id)!].every((x) => !left.has(x))); if (!now.length) { add([...left][0], `되돌아가는 연결이 있어 끝나지 않습니다: ${[...left].join(', ')}`, `The connections form a loop: ${[...left].join(', ')}`); break; } layers.push(now); now.forEach((id) => left.delete(id)); }
  const kinds: GraphPlan['kinds'] = {}; const saved = new Set<string>(); const hasOutput = g.nodes.some((n) => n.type === 'output'); let entry: Kind[] | 'any' | undefined;
  const wants = (id: string, depth = 0): Kind[] | 'any' => { // 이 단계 아래에서 받을 수 있는 형식. 입력 칸의 안내에 쓴다.
    const n = byId.get(id); if (!n || depth > MAX_NODES) return 'any'; if (n.type === 'tool') { const d = find(n.tool); return d ? (d.accepts === 'any' ? 'any' : [...d.accepts, ...(d.companions ?? [])]) : 'any'; } if (n.type === 'output' || n.type === 'route') return 'any'; const next = edges.filter((e) => e.from === id).map((e) => wants(e.to, depth + 1)); return !next.length || next.includes('any') ? 'any' : [...new Set(next.flat() as Kind[])];
  };
  for (const id of layers.flat()) {
    const n = byId.get(id)!; const into = edges.filter((e) => e.to === id); const outs = edges.filter((e) => e.from === id); const got = into.map((e) => kinds[key(e.from, e.port)]); const ks = into.length && got.every((x) => x) ? [...new Set(got.flat() as Kind[])] : undefined;
    if (n.type !== 'input' && !into.length) { add(id, '앞에서 받는 연결이 없습니다.', 'Nothing is connected to this step.'); continue; }
    if (n.type === 'input') { const w = wants(id); const mine = n.accepts?.length ? n.accepts : w; kinds[key(id)] = input?.[id] ?? (mine === 'any' ? undefined : mine); entry = entry === 'any' || mine === 'any' ? 'any' : [...new Set([...(entry ?? []), ...mine])]; if (!outs.length) add(id, '다음 단계로 이어 주세요.', 'Connect this to a next step.'); }
    else if (n.type === 'route') { if (!n.rules.length) add(id, '나누는 조건을 하나 이상 넣어 주세요.', 'Add at least one rule.'); if (new Set(n.rules.map((r) => r.port)).size !== n.rules.length || n.rules.some((r) => r.port === 'rest' || !r.port)) add(id, '길 이름이 겹치거나 비어 있습니다.', 'Rule names must be unique.'); for (const r of n.rules) kinds[key(id, r.port)] = r.kinds?.length ? (ks ? r.kinds.filter((k) => ks.includes(k)) : r.kinds) : ks; const full = new Set(n.rules.filter((r) => r.kinds?.length && !r.name && r.minBytes === undefined && r.maxBytes === undefined).flatMap((r) => r.kinds!)); kinds[key(id, 'rest')] = ks?.filter((k) => !full.has(k)); }
    else if (n.type === 'merge') kinds[key(id)] = ks;
    else if (n.type === 'check') { kinds[key(id)] = n.kinds?.length && ks ? ks.filter((k) => n.kinds!.includes(k)) : ks; kinds[key(id, 'fail')] = ks; if (n.minFiles === undefined && n.maxFiles === undefined && n.minBytes === undefined && n.maxBytes === undefined && !n.kinds?.length) add(id, '확인할 조건을 넣어 주세요.', 'Add a condition to check.'); }
    else if (n.type === 'output') saved.add(id);
    else {
      const d = find(n.tool); if (!d) { add(id, `없는 도구입니다: ${n.tool}`, `Unknown tool: ${n.tool}`); continue; }
      if ((d.accepts !== 'any' && !d.accepts.length) || d.panel === 'diff') add(id, '이 도구는 이어 쓸 수 없습니다.', 'This tool cannot be chained.'); let o = {}; try { o = checkOptions(d, n.options ?? {}); } catch (e) { issues.push({ step: id, message: (e as ToolError).l10n }); }
      const use = ks?.filter((k) => !(d.companions?.includes(k) && !accepts(d, k))); const bad = use?.filter((k) => !accepts(d, k)) ?? []; const show = (x: Kind[]) => x.map((k) => k.toUpperCase()).join('·');
      if (ks && !ks.length) add(id, '앞 단계에서 나오는 파일이 없습니다.', 'The previous step produces no files.'); else if (use && !use.length) add(id, `'${d.name.ko}'이 받을 파일이 없습니다.`, `Nothing here for '${d.name.en}'.`); else if (bad.length && into.every((e) => byId.get(e.from)?.type !== 'input')) add(id, `${show(bad)} 결과를 '${d.name.ko}'에 넣을 수 없습니다. 받는 형식: ${d.accepts === 'any' ? '모두' : show(d.accepts)}`, `'${d.name.en}' cannot read ${show(bad)}. It accepts: ${d.accepts === 'any' ? 'any' : show(d.accepts)}`);
      kinds[key(id)] = [...new Set((use?.filter((k) => accepts(d, k)).length ? use.filter((k) => accepts(d, k)) : [undefined]).flatMap((k) => d.produces(k, o)))]; if (n.keep || (!hasOutput && !outs.length)) saved.add(id);
      if (outs.length && !kinds[key(id)]!.length) add(id, '파일을 만들지 않는 도구라 다음 단계로 이을 수 없습니다.', 'This tool produces no files, so nothing can follow it.');
    }
    if (n.type === 'route' && !outs.length) add(id, '나눈 길을 다음 단계로 이어 주세요.', 'Connect at least one branch.');
  }
  if (!hasOutput && !saved.size && !issues.length) add(undefined, '저장할 결과가 없습니다.', 'Nothing would be saved.');
  return { issues, layers, kinds, accepts: entry ?? 'any', saved: [...saved] };
}

export type NodeState = 'waiting' | 'running' | 'done' | 'partial' | 'failed' | 'skipped';
export interface NodeReport { state: NodeState; in: number; out: number; ms: number; errors: JobError[]; progress: number }
export interface GraphRun extends JobOutcome { nodes: Record<string, NodeReport>; errors: (JobError & { step: string })[] }
export interface GraphHooks extends Partial<Omit<RunHooks, 'onProgress'>> { concurrency?: (d: ToolDef) => number; onProgress?: (p: JobProgress & { nodes: Record<string, NodeReport> }) => void }
interface Memo { out: Map<string, FileItem[]>; failed: Map<string, FileItem[]>; nodes: Record<string, NodeReport>; saved: Map<string, FileItem[]>; notes: Note[]; views: View[] }

/** 앞이 끝난 단계부터 동시에 돌린다. inputs는 입력 단계 이름별 파일이다. 배열을 주면 모든 입력 단계가 받는 형식만 골라 갖는다. */
export async function runGraph(g: Graph, inputs: FileItem[] | Record<string, FileItem[]>, find: (id: string) => ToolDef | undefined, exec: Exec, h: GraphHooks = {}, memo?: Memo): Promise<GraphRun> {
  const start = performance.now(); const outer = h.signal ?? new AbortController().signal; const stop = new AbortController(); const signal = AbortSignal.any([outer, stop.signal]); const feeds = g.nodes.filter((n) => n.type === 'input');
  const given: Record<string, FileItem[]> = Array.isArray(inputs) ? Object.fromEntries(feeds.map((n) => [n.id, n.type === 'input' && n.accepts?.length ? inputs.filter((f) => n.accepts!.includes(f.kind)) : inputs])) : inputs;
  const plan = planGraph(g, find); if (plan.issues.length) throw new ToolError('workflow', plan.issues[0].message); if (!Object.values(given).some((x) => x.length)) throw new ToolError('no-input', L('파일을 먼저 넣어 주세요.', 'Add files first.'));
  // 다시 돌릴 때는 끝난 단계의 결과를 그대로 쓰고, 실패한 파일과 그 아래만 다시 한다.
  const m: Memo = memo ?? { out: new Map(), failed: new Map(), nodes: Object.fromEntries(g.nodes.map((n) => [n.id, { state: 'waiting', in: 0, out: 0, ms: 0, errors: [], progress: 0 }])), saved: new Map(), notes: [], views: [] };
  const redo = new Set<string>(); if (memo) for (const id of plan.layers.flat()) if (['failed', 'partial', 'skipped', 'waiting'].includes(m.nodes[id].state) || g.edges.some((e) => e.to === id && redo.has(e.from))) redo.add(id); const total = plan.layers.flat().length; let halted: L10n | undefined;
  const emit = (message?: L10n) => { const v = Object.values(m.nodes); h.onProgress?.({ fraction: v.reduce((n, x) => n + x.progress, 0) / total, done: v.filter((x) => !['waiting', 'running'].includes(x.state)).length, total, message, nodes: { ...m.nodes } }); };
  const put = (id: string, p: Partial<NodeReport>) => { m.nodes[id] = { ...m.nodes[id], ...p }; }; const jobs = new Map<string, Promise<void>>();
  const step = async (n: GraphNode): Promise<void> => {
    const into = g.edges.filter((e) => e.to === n.id); await Promise.all([...new Set(into.map((e) => e.from))].map((x) => jobs.get(x))); if (signal.aborted) return; if (memo && !redo.has(n.id)) return;
    const seen = new Set<FileItem>(); const files = into.flatMap((e) => m.out.get(key(e.from, e.port)) ?? []).filter((f) => !seen.has(f) && !!seen.add(f)); const t = performance.now(); const done = (outs: Record<string, FileItem[]>, state: NodeState = 'done', extra: Partial<NodeReport> = {}) => { for (const [p, fs] of Object.entries(outs)) m.out.set(key(n.id, p), fs); put(n.id, { state, in: n.type === 'input' ? 0 : files.length, out: Object.values(outs).reduce((k, x) => k + x.length, 0), ms: performance.now() - t, progress: 1, ...extra }); emit(); };
    if (n.type === 'input') return done({ out: given[n.id] ?? [] }); if (!files.length) return done(Object.fromEntries(PORTS(n).map((p) => [p, []])), 'skipped', { errors: [] });
    if (n.type === 'route') { const outs: Record<string, FileItem[]> = Object.fromEntries(PORTS(n).map((p) => [p, []])); for (const f of files) outs[n.rules.find((r) => matches(r, f))?.port ?? 'rest'].push(f); return done(outs); }
    if (n.type === 'merge') return done({ out: n.sort === 'name' ? [...files].sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true })) : files });
    if (n.type === 'check') {
      const ok = files.filter((f) => (!n.kinds?.length || n.kinds.includes(f.kind)) && (n.minBytes === undefined || sizeOf(f) >= n.minBytes) && (n.maxBytes === undefined || sizeOf(f) <= n.maxBytes)); const bad = files.filter((f) => !ok.includes(f)); const count = (n.minFiles === undefined || ok.length >= n.minFiles) && (n.maxFiles === undefined || ok.length <= n.maxFiles);
      if (count && !bad.length) return done({ out: files, fail: [] }); if (n.onFail === 'route') return done(count ? { out: ok, fail: bad } : { out: [], fail: files }, 'partial', { errors: [] });
      const e = { file: bad[0]?.name ?? '', code: 'check', message: L(count ? `조건에 맞지 않는 파일이 ${bad.length}개 있어 멈췄습니다.` : `파일이 ${ok.length}개라 정한 개수와 달라 멈췄습니다.`, count ? `Stopped: ${bad.length} files did not pass the check.` : `Stopped: ${ok.length} files do not match the expected count.`) }; done({ out: [], fail: [] }, 'failed', { errors: [e] }); halted = e.message; stop.abort(); return;
    }
    if (n.type === 'output') { const dir = n.folder?.trim() ? `${n.folder.trim().replace(/^\/+|\/+$/g, '')}/` : ''; m.saved.set(n.id, files.map((f) => (dir ? { ...f, name: dir + f.name } : f))); return done({}, 'done', { out: files.length }); }
    const d = find(n.tool)!; const retrying = memo && m.failed.get(n.id)?.length && !into.some((e) => redo.has(e.from)); const taken = (f: FileItem) => accepts(d, f.kind) || !!d.companions?.includes(f.kind); // 같은 곳에서 갈라진 다른 도구가 받는 파일이면 여기서는 말없이 뺀다
    const peers = g.edges.filter((e) => e.to !== n.id && into.some((x) => x.from === e.from && (x.port ?? 'out') === (e.port ?? 'out'))).map((e) => g.nodes.find((x) => x.id === e.to)).flatMap((x) => (x?.type === 'tool' ? [find(x.tool)] : [])); const todo = retrying ? m.failed.get(n.id)! : files.filter((f) => taken(f) || !peers.some((p) => p && (accepts(p, f.kind) || p.companions?.includes(f.kind)))); if (!todo.length) return done({ out: [] }, 'skipped', { errors: [] }); const kept = retrying ? (m.out.get(key(n.id)) ?? []) : []; put(n.id, { state: 'running', in: todo.length, errors: [], progress: 0 }); emit();
    const r = await runJob(d, todo, n.options ?? {}, exec, { signal, gate: h.gate, priority: h.priority, concurrency: h.concurrency?.(d) ?? 1, onProgress: (p) => { put(n.id, { progress: Math.min(0.99, p.fraction) }); emit(p.message ?? d.name); } }); if (signal.aborted && !r.files.length) return;
    m.failed.set(n.id, r.failed ?? []); const pass = n.onError === 'pass' ? (r.failed ?? []) : []; const out = uniqueNames([...kept, ...r.files, ...pass]); if (plan.saved.includes(n.id)) { m.saved.set(n.id, uniqueNames([...kept, ...r.files])); m.views.push(...r.views); } m.notes.push(...r.notes);
    done({ out }, r.errors.length ? (r.files.length || r.views.length ? 'partial' : 'failed') : 'done', { errors: r.errors }); if (r.errors.length && n.onError === 'stop') { halted = L(`'${d.name.ko}'에서 실패해 멈췄습니다.`, `Stopped because '${d.name.en}' failed.`); stop.abort(); }
  };
  for (const id of plan.layers.flat()) { const n = g.nodes.find((x) => x.id === id)!; jobs.set(id, step(n)); } emit(); await Promise.all(jobs.values());
  const errors = plan.layers.flat().flatMap((id) => m.nodes[id].errors.map((e) => ({ ...e, step: id }))); if (halted && !errors.length) errors.push({ file: '', code: 'stopped', message: halted, step: '' }); const cancelled = outer.aborted;
  return { files: uniqueNames(plan.layers.flat().flatMap((id) => m.saved.get(id) ?? [])), views: m.views, notes: m.notes, errors, cancelled, ms: performance.now() - start, nodes: m.nodes, ...(errors.length && !cancelled ? { retry: (h2: RunHooks) => runGraph(g, inputs, find, exec, { ...h, ...h2 }, m) } : {}) };
}

/** 예전(v1) 워크플로우를 그래프로 옮긴다. 하는 일은 같다. */
export function toGraph(w: Workflow): Graph {
  const nodes: GraphNode[] = [{ id: 'in', type: 'input' }]; const edges: GraphEdge[] = []; const id = (s: string) => (s === 'input' ? 'in' : s === 'in' ? 'in_' : s); const used = new Set<string>();
  w.steps.forEach((s, i) => { const from = s.from ?? (i ? w.steps[i - 1].id : 'input'); used.add(from); nodes.push({ id: id(s.id), type: 'tool', tool: s.tool, ...(s.options && Object.keys(s.options).length ? { options: s.options } : {}), ...(s.keep ? { keep: true } : {}) }); edges.push({ from: id(from), to: id(s.id) }); });
  const ends = w.steps.filter((s) => !used.has(s.id)); for (const s of ends) { const n = nodes.find((x) => x.id === id(s.id)); if (n?.type === 'tool') n.keep = true; } return { version: 2, id: w.id, name: w.name, ...(w.description ? { description: w.description } : {}), nodes, edges };
}
const KINDS = /^[a-z]{2,8}$/;
/** 가져온 파일을 믿지 않고 모양부터 확인한다. v1 파일은 그래프로 옮겨 돌려준다. */
export function parseGraph(json: string, parseV1: (j: string) => Workflow): Graph {
  const bad = (ko = '워크플로우 파일 형식이 아닙니다.', en = 'Not a workflow file.'): never => { throw new ToolError('workflow-file', L(ko, en)); }; if (json.length > 1_000_000) bad(); let v: any; try { v = JSON.parse(json); } catch { bad('워크플로우 파일이 올바른 JSON이 아닙니다.', 'The workflow file is not valid JSON.'); }
  if (v?.version === 1) return toGraph(parseV1(json)); if (v?.version !== 2 || !Array.isArray(v.nodes) || !Array.isArray(v.edges) || !v.name || v.nodes.length > MAX_NODES || v.edges.length > 300) bad();
  const str = (x: unknown): string => (typeof x === 'string' && x.length < 200 ? x : bad('워크플로우 파일에 잘못된 값이 있습니다.', 'The workflow file contains an invalid value.')); const num = (x: unknown): number | undefined => (x === undefined || x === null ? undefined : typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : bad('워크플로우 파일에 잘못된 숫자가 있습니다.', 'The workflow file contains an invalid number.')); const loc = (x: any): L10n | string => (typeof x === 'string' ? str(x) : L(str(x?.ko), str(x?.en))); const kinds = (x: any): Kind[] | undefined => (Array.isArray(x) && x.length ? x.map((k) => (KINDS.test(str(k)) ? k as Kind : bad())) : undefined); const one = <T extends string>(x: unknown, l: T[]): T | undefined => (x === undefined ? undefined : l.includes(x as T) ? (x as T) : bad());
  const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined)) as T;
  const nodes = v.nodes.map((n: any): GraphNode => { const base = { id: str(n?.id), label: n.label === undefined ? undefined : str(n.label) };
    if (n.type === 'input') return clean({ ...base, type: 'input' as const, accepts: kinds(n.accepts) }); if (n.type === 'merge') return clean({ ...base, type: 'merge' as const, sort: one(n.sort, ['none', 'name']) }); if (n.type === 'output') return clean({ ...base, type: 'output' as const, folder: n.folder === undefined ? undefined : str(n.folder) });
    if (n.type === 'route') return clean({ ...base, type: 'route' as const, rules: (Array.isArray(n.rules) && n.rules.length <= 20 ? n.rules : bad() as never).map((r: any) => clean({ port: str(r?.port), label: r.label === undefined ? undefined : str(r.label), kinds: kinds(r.kinds), name: r.name === undefined ? undefined : str(r.name), minBytes: num(r.minBytes), maxBytes: num(r.maxBytes) })) });
    if (n.type === 'check') return clean({ ...base, type: 'check' as const, minFiles: num(n.minFiles), maxFiles: num(n.maxFiles), minBytes: num(n.minBytes), maxBytes: num(n.maxBytes), kinds: kinds(n.kinds), onFail: one(n.onFail, ['stop', 'route']) });
    if (n.type !== 'tool') bad(); return clean({ ...base, type: 'tool' as const, tool: str(n.tool), options: ((o) => (Object.keys(o).length ? o : undefined))(Object.fromEntries(Object.entries(n.options ?? {}).filter(([, x]) => x === null || ['string', 'number', 'boolean'].includes(typeof x))) as Record<string, Json>), onError: one(n.onError, ['continue', 'stop', 'pass']), keep: n.keep ? true : undefined }); });
  return { version: 2, id: v.id ? str(v.id) : 'imported', name: loc(v.name), ...(v.description ? { description: loc(v.description) } : {}), nodes, edges: v.edges.map((e: any) => clean({ from: str(e?.from), port: e.port === undefined ? undefined : str(e.port), to: str(e?.to) })) };
}
export const graphFileName = (g: Graph) => `${stem(typeof g.name === 'string' ? g.name : g.name.ko)}.workflow.json`;
