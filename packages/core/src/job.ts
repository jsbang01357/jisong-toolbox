import { baseName, extOf, uniqueNames } from './files.ts';
import { L, ToolError, type AssetLoader, type EngineSettings, type FileItem, type HostBridge, type Kind, type L10n, type Note, type Options, type Platform, type ToolContext, type ToolDef, type ToolResult, type View } from './types.ts';

/** 도구를 한 번 부르는 단위. 웹은 작업자(worker)에, CLI는 같은 프로세스에서 실행한다. */
export interface Task { toolId: string; inputs: FileItem[]; options: Options; label: string }
export interface TaskResult extends ToolResult { notes: Note[] }
export type Exec = (task: Task, onProgress: (f: number, m?: L10n) => void, signal: AbortSignal) => Promise<TaskResult>;

/** 사용자가 쓴 정규표현식처럼 끝나지 않을 수 있는 작업의 제한 시간(ms). 따로 띄운 작업자에서 돌리고 넘으면 끝낸다. */
export const TIME_LIMIT: Record<string, number> = { 'regex-test': 5000, 'batch-rename': 5000 };
export const timedOut = () => new ToolError('timeout', L('5초 안에 끝나지 않아 멈췄습니다. 패턴이 지나치게 되돌아가지 않는지 확인해 주세요.', 'Stopped after 5 seconds. Check the pattern for excessive backtracking.'));

export interface JobError { file: string; code: string; message: L10n }
export interface JobResult { files: FileItem[]; views: View[]; notes: Note[]; errors: JobError[]; cancelled: boolean; ms: number }
export interface JobProgress { fraction: number; done: number; total: number; message?: L10n }

export const accepts = (def: ToolDef, k: Kind) => def.accepts === 'any' || def.accepts.includes(k);

export function defaults(def: ToolDef): Options {
  return Object.fromEntries(def.options.flatMap((o) => (o.type === 'file' ? [] : [[o.key, o.default]])));
}
/** 저장된 프리셋이나 CLI 인자처럼 바깥에서 온 값을 정의에 맞게 확인한다. */
export function checkOptions(def: ToolDef, given: Options): Options {
  const out = defaults(def);
  for (const [k, v] of Object.entries(given)) {
    const o = def.options.find((x) => x.key === k);
    if (!o) throw new ToolError('option', L(`${def.name.ko}: 모르는 옵션입니다: ${k}`, `${def.name.en}: unknown option: ${k}`));
    const bad = (why: string): never => { throw new ToolError('option', L(`${o.label.ko}: 값이 올바르지 않습니다 (${why})`, `${o.label.en}: invalid value (${why})`)); };
    if (o.type === 'bool') out[k] = typeof v === 'boolean' ? v : v === 'true' ? true : v === 'false' ? false : bad(String(v));
    else if (o.type === 'number') { const n = typeof v === 'number' ? v : Number(v); if (v === '' || !Number.isFinite(n) || (o.min !== undefined && n < o.min) || (o.max !== undefined && n > o.max)) bad(`${o.min ?? ''}~${o.max ?? ''}`); out[k] = n; }
    else if (o.type === 'select') { if (!o.choices.some((c) => c.value === v)) bad(o.choices.map((c) => c.value).join(', ')); out[k] = v; }
    else if (o.type === 'file') { if (typeof v !== 'object' || v === null || !o.accept.includes(v.kind)) bad(o.accept.join(', ')); out[k] = v; }
    else out[k] = String(v ?? '');
  }
  return out;
}

export function planTasks(def: ToolDef, inputs: FileItem[], options: Options): { tasks: Task[]; errors: JobError[] } {
  const errors: JobError[] = [];
  const primary: FileItem[] = [], extra: FileItem[] = [];
  for (const f of inputs) {
    if (accepts(def, f.kind)) primary.push(f);
    else if (def.companions?.includes(f.kind)) extra.push(f);
    else errors.push({ file: f.name, code: 'unsupported', message: L(`이 도구는 ${extOf(f.name).toUpperCase() || '이 형식'} 파일을 받지 않습니다.`, `This tool does not accept ${extOf(f.name).toUpperCase() || 'this type of'} files.`) });
  }
  const noInput = def.accepts !== 'any' && def.accepts.length === 0;
  if (noInput) return { tasks: [{ toolId: def.id, inputs: [], options, label: def.id }], errors };
  if (!primary.length) return { tasks: [], errors: errors.length ? errors : [{ file: '', code: 'no-input', message: L('파일이나 글을 먼저 넣어 주세요.', 'Add a file or some text first.') }] };
  const min = def.minFiles ?? 1;
  if (def.mode === 'all') {
    if (primary.length < min) return { tasks: [], errors: [...errors, { file: '', code: 'too-few', message: L(`파일이 ${min}개 이상 필요합니다.`, `At least ${min} files are required.`) }] };
    return { tasks: [{ toolId: def.id, inputs: primary, options, label: baseName(primary[0].name) }], errors };
  }
  return { tasks: primary.map((f) => ({ toolId: def.id, inputs: [extra.length ? { ...f, attachments: [...(f.attachments ?? []), ...extra] } : f], options, label: f.name })), errors };
}

export const toMessage = (e: unknown): { code: string; message: L10n } => {
  if (e instanceof ToolError) return { code: e.code, message: e.l10n };
  const x = e as { code?: string; l10n?: L10n; message?: string } | undefined;
  if (x?.l10n) return { code: x.code ?? 'error', message: x.l10n };
  const m = x?.message ?? String(e);
  return { code: 'internal', message: L(`처리하지 못했습니다: ${m}`, `Could not process the file: ${m}`) };
};

/** 파일 하나가 실패해도 나머지는 계속한다. */
export async function runJob(def: ToolDef, inputs: FileItem[], given: Options, exec: Exec, o: { concurrency?: number; signal?: AbortSignal; onProgress?: (p: JobProgress) => void } = {}): Promise<JobResult> {
  const start = performance.now(); const signal = o.signal ?? new AbortController().signal;
  const options = checkOptions(def, given);
  const { tasks, errors } = planTasks(def, inputs, options);
  const part = tasks.map(() => 0); const results: (TaskResult | undefined)[] = []; let done = 0, next = 0;
  const emit = (message?: L10n) => o.onProgress?.({ fraction: tasks.length ? part.reduce((a, b) => a + b, 0) / tasks.length : 1, done, total: tasks.length, message });
  const lane = async () => {
    while (next < tasks.length && !signal.aborted) {
      const i = next++;
      try { results[i] = await exec(tasks[i], (f, m) => { part[i] = Math.min(0.99, Math.max(part[i], f)); emit(m); }, signal); }
      catch (e) { if (signal.aborted) return; errors.push({ file: def.mode === 'each' ? tasks[i].label : '', ...toMessage(e) }); }
      part[i] = 1; done++; emit();
    }
  };
  await Promise.all(Array.from({ length: Math.min(tasks.length, Math.max(1, o.concurrency ?? 1)) }, lane));
  const ok = results.filter((r): r is TaskResult => !!r);
  return { files: uniqueNames(ok.flatMap((r) => r.files)), views: ok.flatMap((r) => r.views ?? []), notes: ok.flatMap((r) => r.notes), errors, cancelled: signal.aborted, ms: performance.now() - start };
}

export interface ExecEnv { platform: Platform; assets: AssetLoader; host?: HostBridge; settings: EngineSettings }
/** 실제 실행. worker와 CLI가 함께 쓴다. */
export async function execTask(find: (id: string) => ToolDef, task: Task, env: ExecEnv, onProgress: (f: number, m?: L10n) => void, signal: AbortSignal): Promise<TaskResult> {
  const def = find(task.toolId); const notes: Note[] = [];
  if (def.support[env.platform] === 'none') throw new ToolError('platform', L('이 환경에서는 쓸 수 없는 도구입니다.', 'This tool is not available on this platform.'));
  const ctx: ToolContext = {
    ...env, signal,
    progress: (f, m) => { signal.throwIfAborted(); onProgress(f, m); },
    note: (level, message) => notes.push({ level, message, file: def.mode === 'each' ? task.inputs[0]?.name : undefined }),
  };
  const r = await def.run(ctx, task.inputs, task.options);
  signal.throwIfAborted();
  // 글만 다듬는 도구를 거쳐도 문서에 딸린 그림이 사라지지 않게 한다.
  const src = task.inputs.length === 1 ? task.inputs[0] : undefined;
  if (src?.attachments?.length) for (const f of r.files) if (!f.attachments && f.kind === src.kind && ['md', 'html'].includes(f.kind)) f.attachments = src.attachments;
  return { ...r, notes };
}
