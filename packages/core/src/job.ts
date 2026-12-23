import { baseName, extOf, uniqueNames } from './files.ts';
import { loadItem, LOAD_LIMIT, memoryIo, STREAM_LIMIT } from './io.ts';
import { L, ToolError, type AssetLoader, type EngineSettings, type FileIo, type FileItem, type HostBridge, type Kind, type L10n, type Note, type Options, type Platform, type ToolContext, type ToolDef, type ToolResult, type View } from './types.ts';

/** 도구를 한 번 부르는 단위. 웹은 작업자(worker)에, CLI는 같은 프로세스에서 실행한다. */
export interface Task { toolId: string; inputs: FileItem[]; options: Options; label: string; /** 큰 수가 먼저다. */ priority?: number }
export interface TaskResult extends ToolResult { notes: Note[] }
export type Exec = (task: Task, onProgress: (f: number, m?: L10n) => void, signal: AbortSignal) => Promise<TaskResult>;

/** 사용자가 쓴 정규표현식처럼 끝나지 않을 수 있는 작업의 제한 시간(ms). 따로 띄운 작업자에서 돌리고 넘으면 끝낸다. */
export const TIME_LIMIT: Record<string, number> = { 'regex-test': 5000, 'batch-rename': 5000, 'pii-scan': 60_000 };
export const timedOut = (ms = 5000) => new ToolError('timeout', L(`${ms / 1000}초 안에 끝나지 않아 멈췄습니다. 패턴이 지나치게 되돌아가지 않는지 확인해 주세요.`, `Stopped after ${ms / 1000} seconds. Check the pattern for excessive backtracking.`));

export interface JobError { file: string; code: string; message: L10n }
export interface JobResult { files: FileItem[]; views: View[]; notes: Note[]; errors: JobError[]; cancelled: boolean; ms: number; /** 실패한 입력. 이것만 다시 돌릴 수 있다. */ failed?: FileItem[] }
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
    // 여러 원고를 함께 쓰는 도구에는 그림이나 참고문헌을 첫 원고에 딸려 보낸다.
    return { tasks: [{ toolId: def.id, inputs: extra.length ? [{ ...primary[0], attachments: [...(primary[0].attachments ?? []), ...extra] }, ...primary.slice(1)] : primary, options, label: baseName(primary[0].name) }], errors };
  }
  return { tasks: primary.map((f) => ({ toolId: def.id, inputs: [extra.length ? { ...f, attachments: [...(f.attachments ?? []), ...extra] } : f], options, label: f.name })), errors };
}

export const toMessage = (e: unknown): { code: string; message: L10n } => {
  if (e instanceof ToolError) return { code: e.code, message: e.l10n };
  const x = e as { code?: string; l10n?: L10n; message?: string } | undefined;
  if (x?.l10n) return { code: x.code ?? 'error', message: x.l10n };
  const m = x?.message ?? String(e);
  if (/quota|no space|ENOSPC|disk-full/i.test(`${(e as Error)?.name} ${m}`)) return { code: 'disk-full', message: L('결과를 담을 공간이 모자랍니다. 디스크를 비우거나 파일을 나눠서 해 주세요. 브라우저의 시크릿 창은 큰 결과를 담지 못하니 보통 창이나 Mac 앱을 써 주세요.', 'There is not enough space for the result. Free up disk space or split the file. Private windows cannot hold large results; use a normal window or the Mac app.') };
  if (/out of memory|allocation failed|Invalid array length|Array buffer allocation/i.test(m)) return { code: 'memory', message: L('메모리가 모자랍니다. 파일을 나누거나 Mac 앱, 명령줄을 써 주세요.', 'Not enough memory. Split the file, or use the Mac app or the command line.') };
  return { code: 'internal', message: L(`처리하지 못했습니다: ${m}`, `Could not process the file: ${m}`) };
};

/** 파일 하나가 실패해도 나머지는 계속한다. */
export async function runJob(def: ToolDef, inputs: FileItem[], given: Options, exec: Exec, o: { concurrency?: number; signal?: AbortSignal; onProgress?: (p: JobProgress) => void; /** 조각을 시작하기 전에 기다린다. 잠시 멈추기에 쓴다. */ gate?: () => Promise<void>; priority?: number } = {}): Promise<JobResult> {
  const start = performance.now(); const signal = o.signal ?? new AbortController().signal;
  const options = checkOptions(def, given);
  const { tasks, errors } = planTasks(def, inputs, options);
  const part = tasks.map(() => 0); const results: (TaskResult | undefined)[] = []; const failed: FileItem[] = []; let done = 0, next = 0;
  const emit = (message?: L10n) => o.onProgress?.({ fraction: tasks.length ? part.reduce((a, b) => a + b, 0) / tasks.length : 1, done, total: tasks.length, message });
  const lane = async () => {
    while (next < tasks.length && !signal.aborted) {
      await o.gate?.(); if (signal.aborted || next >= tasks.length) return;
      const i = next++;
      try { results[i] = await exec(o.priority ? { ...tasks[i], priority: o.priority } : tasks[i], (f, m) => { part[i] = Math.min(0.99, Math.max(part[i], f)); emit(m); }, signal); }
      catch (e) { if (signal.aborted) return; failed.push(...tasks[i].inputs); errors.push({ file: def.mode === 'each' ? tasks[i].label : '', ...toMessage(e) }); }
      part[i] = 1; done++; emit();
    }
  };
  await Promise.all(Array.from({ length: Math.min(tasks.length, Math.max(1, o.concurrency ?? 1)) }, lane));
  const ok = results.filter((r): r is TaskResult => !!r);
  return { files: uniqueNames(ok.flatMap((r) => r.files)), views: ok.flatMap((r) => r.views ?? []), notes: ok.flatMap((r) => r.notes), errors, cancelled: signal.aborted, ms: performance.now() - start, ...(failed.length ? { failed } : {}) };
}

export interface ExecEnv { platform: Platform; assets: AssetLoader; host?: HostBridge; settings: EngineSettings; io?: FileIo }
/** 실제 실행. worker와 CLI가 함께 쓴다. */
export async function execTask(find: (id: string) => ToolDef, task: Task, env: ExecEnv, onProgress: (f: number, m?: L10n) => void, signal: AbortSignal): Promise<TaskResult> {
  const def = find(task.toolId); const notes: Note[] = [];
  if (def.support[env.platform] === 'none') throw new ToolError('platform', L('이 환경에서는 쓸 수 없는 도구입니다.', 'This tool is not available on this platform.'));
  const ctx: ToolContext = {
    ...env, io: env.io ?? memoryIo, signal,
    progress: (f, m) => { signal.throwIfAborted(); onProgress(f, m); },
    note: (level, message) => notes.push({ level, message, file: def.mode === 'each' ? task.inputs[0]?.name : undefined }),
  };
  let inputs = task.inputs; let r: ToolResult | undefined;
  if (inputs.some((f) => f.ref) || inputs.some((f) => f.attachments?.some((a) => a.ref))) {
    if (def.stream) { const big = inputs.find((f) => (f.ref?.size ?? 0) > STREAM_LIMIT[env.platform]); if (big) throw new ToolError('too-large', L('이 환경에서 다룰 수 있는 크기를 넘는 파일입니다. 나눠서 넣어 주세요.', 'The file exceeds what this platform can handle. Split it first.')); r = await def.stream(ctx, inputs, task.options); }
    if (!r) inputs = await Promise.all(inputs.map((f) => loadItem(ctx.io, f, LOAD_LIMIT[env.platform])));
  }
  r ??= await def.run(ctx, inputs, task.options);
  signal.throwIfAborted();
  // 글만 다듬는 도구를 거쳐도 문서에 딸린 그림이 사라지지 않게 한다.
  const src = task.inputs.length === 1 ? task.inputs[0] : undefined;
  if (src?.attachments?.length) for (const f of r.files) if (!f.attachments && f.kind === src.kind && ['md', 'html'].includes(f.kind)) f.attachments = src.attachments;
  return { ...r, notes };
}
