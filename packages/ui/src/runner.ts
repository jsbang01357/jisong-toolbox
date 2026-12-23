import { Budget, L, MB, TIME_LIMIT, withBudget, timedOut, ToolError, type EngineSettings, type Exec, type HostBridge, type Platform, type TaskResult, type ToolDef } from '@jt/core';
import { findTool } from '@jt/tools';
import { startSession } from './opfs.ts';
import type { FromWorker, ToWorker } from './worker.ts';

interface Slot { w: Worker; busy: boolean; last?: string; used: number; idle?: ReturnType<typeof setTimeout> }
export interface RunnerEnv { platform: Platform; host?: HostBridge; settings: () => EngineSettings; base: string; versions: Record<string, { v: string; size: number }>; makeWorker: () => Worker }
const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency ?? 4) : 4;
const MAX = Math.min(4, Math.max(2, cores - 2));
/** 큰 엔진은 동시에 두 개까지만 띄워 메모리를 아낀다. */
export const lanes = (d: ToolDef) => (d.heavy ? Math.min(2, MAX) : MAX);
const memory = typeof navigator !== 'undefined' ? ((navigator as { deviceMemory?: number }).deviceMemory ?? (matchMedia('(pointer: coarse)').matches ? 2 : 8)) : 8;
/** 동시에 쓸 메모리의 어림 한도. 넘치면 차례를 기다린다. */
export const budget = new Budget(Math.max(400, memory * 220) * MB);
const stopped = () => new DOMException('cancelled', 'AbortError');

export const createRunner = (env: RunnerEnv): Exec => withBudget(rawRunner(env), budget, findTool);
function rawRunner(env: RunnerEnv): Exec {
  const session = startSession();
  const slots: Slot[] = []; const queue: (() => void)[] = []; let ids = 0;
  const kill = (s: Slot) => { clearTimeout(s.idle); s.w.terminate(); const i = slots.indexOf(s); if (i >= 0) slots.splice(i, 1); };
  const take = async (tool: string): Promise<Slot> => {
    for (;;) {
      const free = slots.filter((s) => !s.busy); const s = free.find((x) => x.last === tool) ?? (slots.length < MAX ? undefined : free[0]);
      if (s) { clearTimeout(s.idle); s.busy = true; return s; }
      if (slots.length < MAX) { const n: Slot = { w: env.makeWorker(), busy: true, used: 0 }; slots.push(n); return n; }
      await new Promise<void>((r) => queue.push(r));
    }
  };
  const give = (s: Slot) => { s.busy = false; if (++s.used > 200) kill(s); else s.idle = setTimeout(() => kill(s), 90_000); queue.shift()?.(); };
  return async (task, onProgress, signal) => {
    if (signal.aborted) throw stopped();
    const s = await take(task.toolId); if (signal.aborted) { give(s); throw stopped(); }
    const id = ++ids; const w = s.w; s.last = task.toolId; let timer: ReturnType<typeof setTimeout> | undefined;
    return new Promise<TaskResult>((ok, no) => {
      const end = (die: boolean) => { signal.removeEventListener('abort', cancel); clearTimeout(timer); w.onmessage = w.onerror = null; if (die) { kill(s); queue.shift()?.(); } else give(s); };
      const cancel = () => { end(true); no(stopped()); }; signal.addEventListener('abort', cancel);
      const ms = TIME_LIMIT[task.toolId]; const arm = () => { if (ms) { clearTimeout(timer); timer = setTimeout(() => { end(true); no(timedOut(ms)); }, ms); } };
      w.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        if (data.type === 'host') { const f = env.host?.[data.method] as ((...a: unknown[]) => Promise<unknown>) | undefined; const back = (good: boolean, value: unknown) => w.postMessage({ type: 'host', call: data.call, ok: good, value } satisfies ToWorker); (f ? f(...data.args) : Promise.reject(new Error('unavailable'))).then((v) => back(true, v), (e) => back(false, (e as Error)?.message ?? String(e))); return; }
        if (data.type === 'view' || data.id !== id) return;
        if (data.type === 'progress') { if (data.f === 0 && !data.m) arm(); onProgress(data.f, data.m); } else if (data.type === 'done') { end(false); ok(data.result as TaskResult); } else { end(data.code === 'internal' || data.code === 'memory'); no(new ToolError(data.code, data.message)); }
      };
      w.onerror = (e) => { e.preventDefault?.(); end(true); no(new ToolError('worker', L('처리 중에 멈췄습니다. 파일이 너무 크거나 메모리가 부족할 수 있습니다. 나눠서 다시 해 주세요.', 'Processing stopped. The file may be too large or memory ran out. Try splitting it.'))); };
      w.postMessage({ type: 'run', id, task, platform: env.platform, settings: env.settings(), native: Object.entries(env.host ?? {}).flatMap(([k, f]) => (typeof f === 'function' ? [k] : [])), session, base: env.base, versions: env.versions } satisfies ToWorker);
    });
  };
}
