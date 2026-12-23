import { accepts, checkOptions, runJob, type Exec, type JobError, type JobProgress } from './job.ts';
import { uniqueNames } from './files.ts';
import { L, ToolError, t, type FileItem, type Json, type Kind, type L10n, type Note, type ToolDef, type View } from './types.ts';

export interface WorkflowStep {
  id: string;
  tool: string;
  options?: Record<string, Json>;
  /** 어느 단계의 결과를 받을지. 비우면 바로 앞 단계, 'input'이면 처음 넣은 파일. 같은 곳에서 두 단계가 받으면 동시 출력이 된다. */
  from?: string;
  /** 다음 단계로 넘기면서 이 단계의 결과도 저장한다. */
  keep?: boolean;
}
export interface Workflow { version: 1; id: string; name: L10n | string; description?: L10n | string; steps: WorkflowStep[] }
export interface Issue { step?: string; message: L10n }
export interface Plan { issues: Issue[]; kinds: Record<string, Kind[]>; leaves: string[]; accepts: Kind[] | 'any' }

const sourceOf = (wf: Workflow, i: number) => wf.steps[i].from ?? (i === 0 ? 'input' : wf.steps[i - 1].id);
const show = (ks: Kind[]) => ks.map((k) => k.toUpperCase()).join('·');

/** 실행하기 전에 단계 사이의 형식이 맞는지 모두 확인한다. */
export function planWorkflow(wf: Workflow, find: (id: string) => ToolDef | undefined, input?: Kind[]): Plan {
  const issues: Issue[] = []; const kinds: Record<string, Kind[]> = {}; const seen = new Set<string>(['input']); const used = new Set<string>();
  if (!wf.steps.length) issues.push({ message: L('단계를 하나 이상 넣어 주세요.', 'Add at least one step.') });
  const entry = wf.steps.filter((_, i) => sourceOf(wf, i) === 'input').map((s) => find(s.tool)).filter((d): d is ToolDef => !!d);
  let entryKinds: Kind[] | 'any' = 'any';
  for (const d of entry) if (d.accepts !== 'any') entryKinds = entryKinds === 'any' ? d.accepts : entryKinds.filter((k) => (d.accepts as Kind[]).includes(k));
  if (entry.length > 1 && entryKinds !== 'any' && !entryKinds.length) issues.push({ message: L('처음 파일을 받는 단계들이 서로 다른 형식을 요구합니다.', 'The first steps require different input types.') });
  wf.steps.forEach((s, i) => {
    const add = (ko: string, en: string) => issues.push({ step: s.id, message: L(ko, en) });
    const def = find(s.tool); const src = sourceOf(wf, i);
    if (seen.has(s.id)) add(`단계 이름이 겹칩니다: ${s.id}`, `Duplicate step id: ${s.id}`);
    if (!def) { add(`없는 도구입니다: ${s.tool}`, `Unknown tool: ${s.tool}`); seen.add(s.id); return; }
    if (!seen.has(src)) add('앞에 있는 단계의 결과만 받을 수 있습니다.', 'A step can only read from an earlier step.');
    if (src !== 'input') used.add(src);
    if (def.accepts !== 'any' && !def.accepts.length) add('입력 파일이 없는 도구는 연결할 수 없습니다.', 'Tools without file input cannot be chained.');
    if (def.panel === 'diff') add('비교 도구는 연결할 수 없습니다.', 'The compare tool cannot be chained.');
    let options = {};
    try { options = checkOptions(def, s.options ?? {}); } catch (e) { issues.push({ step: s.id, message: (e as ToolError).l10n }); }
    const inKinds: Kind[] | undefined = src === 'input' ? (input ?? (entryKinds === 'any' ? undefined : entryKinds)) : kinds[src];
    if (src !== 'input' && inKinds && !inKinds.length) add('앞 단계가 파일을 만들지 않아 이어받을 수 없습니다.', 'The previous step does not produce a file.');
    const primary = inKinds?.filter((k) => !(def.companions?.includes(k) && !accepts(def, k)));
    const bad = primary?.filter((k) => !accepts(def, k)) ?? [];
    if (bad.length || (inKinds?.length && !primary?.length)) add(`${show(bad.length ? bad : inKinds!)} 결과를 '${def.name.ko}'에 넣을 수 없습니다. 받는 형식: ${def.accepts === 'any' ? '모두' : show(def.accepts)}`, `'${def.name.en}' cannot read ${show(bad.length ? bad : inKinds!)}. It accepts: ${def.accepts === 'any' ? 'any' : show(def.accepts)}`);
    kinds[s.id] = [...new Set((primary?.length ? primary : [undefined]).flatMap((k) => def.produces(k, options)))];
    seen.add(s.id);
  });
  return { issues, kinds, leaves: wf.steps.filter((s) => !used.has(s.id)).map((s) => s.id), accepts: entryKinds };
}

export interface WorkflowResult { files: FileItem[]; views: View[]; notes: Note[]; errors: (JobError & { step: string })[]; cancelled: boolean; ms: number }
export async function runWorkflow(wf: Workflow, inputs: FileItem[], find: (id: string) => ToolDef | undefined, exec: Exec, o: { concurrency?: (d: ToolDef) => number; signal?: AbortSignal; onProgress?: (p: JobProgress & { step: number; steps: number }) => void } = {}): Promise<WorkflowResult> {
  const start = performance.now(); const plan = planWorkflow(wf, find, [...new Set(inputs.map((f) => f.kind))].filter((k) => { const d = find(wf.steps[0]?.tool); return !d || accepts(d, k) || !d.companions?.includes(k); }));
  if (plan.issues.length) throw new ToolError('workflow', plan.issues[0].message);
  const out: Record<string, FileItem[]> = { input: inputs }; const keep: { step: string; files: FileItem[] }[] = [];
  const notes: Note[] = [], views: View[] = [], errors: WorkflowResult['errors'] = [];
  for (const [i, s] of wf.steps.entries()) {
    if (o.signal?.aborted) break;
    const def = find(s.tool)!; const src = out[sourceOf(wf, i)];
    if (!src.length) { out[s.id] = []; continue; } // 앞 단계가 모두 실패한 가지는 건너뛴다. 이유는 errors에 이미 있다.
    const r = await runJob(def, src, s.options ?? {}, exec, { signal: o.signal, concurrency: o.concurrency?.(def) ?? 1, onProgress: (p) => o.onProgress?.({ ...p, fraction: (i + p.fraction) / wf.steps.length, step: i + 1, steps: wf.steps.length, message: p.message ?? L(`${i + 1}단계 · ${def.name.ko}`, `Step ${i + 1} · ${def.name.en}`) }) });
    out[s.id] = r.files; notes.push(...r.notes); errors.push(...r.errors.map((e) => ({ ...e, step: s.id })));
    if (plan.leaves.includes(s.id) || s.keep) { keep.push({ step: s.id, files: r.files }); views.push(...r.views); }
  }
  return { files: uniqueNames(keep.flatMap((k) => k.files)), views, notes, errors, cancelled: !!o.signal?.aborted, ms: performance.now() - start };
}

/** 가져온 프리셋 파일을 믿지 않고 모양부터 확인한다. */
export function parseWorkflow(json: string): Workflow {
  const bad = (ko: string, en: string): never => { throw new ToolError('workflow-file', L(ko, en)); };
  let v: any; try { v = JSON.parse(json); } catch { bad('워크플로우 파일이 올바른 JSON이 아닙니다.', 'The workflow file is not valid JSON.'); }
  if (v?.version !== 1 || !Array.isArray(v.steps) || !v.name || v.steps.length > 50) bad('워크플로우 파일 형식이 아닙니다.', 'Not a workflow file.');
  const str = (x: unknown) => (typeof x === 'string' && x.length < 200 ? x : bad('워크플로우 파일에 잘못된 값이 있습니다.', 'The workflow file contains an invalid value.')) as string;
  const loc = (x: any): L10n | string => (typeof x === 'string' ? str(x) : L(str(x?.ko), str(x?.en)));
  return { version: 1, id: v.id ? str(v.id) : 'imported', name: loc(v.name), ...(v.description ? { description: loc(v.description) } : {}), steps: v.steps.map((s: any) => ({
    id: str(s.id), tool: str(s.tool), ...(s.from ? { from: str(s.from) } : {}), ...(s.keep ? { keep: true } : {}),
    options: Object.fromEntries(Object.entries(s.options ?? {}).filter(([, x]) => x === null || ['string', 'number', 'boolean'].includes(typeof x))) as Record<string, Json>,
  })) };
}
export const workflowName = (w: Workflow, lang: 'ko' | 'en') => t(w.name, lang);
