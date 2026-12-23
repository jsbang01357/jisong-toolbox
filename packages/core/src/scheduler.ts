import { MB, totalSize } from './io.ts';
import type { Exec, Task } from './job.ts';
import type { ToolDef } from './types.ts';

/** 형식마다 원본보다 메모리를 얼마나 더 쓰는지 어림한 값. docs/audit/benchmarks.md에서 잰 값을 올려 잡았다. */
const FACTOR: Record<string, number> = { image: 14, pdf: 5, document: 8, data: 22, text: 11, dev: 5, prep: 8 };
export function costOf(def: ToolDef | undefined, task: Task): number {
  const n = totalSize(task.inputs); if (def?.stream && task.inputs.some((f) => f.ref)) return 96 * MB; return (def?.heavy ? 200 * MB : 24 * MB) + n * (FACTOR[def?.category ?? ''] ?? 4);
}
interface Waiter { cost: number; priority: number; seq: number; go: () => void }
/** 메모리 예산. 넘치면 앞의 일이 끝날 때까지 기다린다. 혼자서 예산보다 큰 일도 다른 일이 없으면 하나는 돌린다. */
export class Budget {
  private used = 0; private running = 0; private seq = 0; private queue: Waiter[] = [];
  constructor(public limit: number) {}
  get state() { return { used: this.used, running: this.running, waiting: this.queue.length }; }
  private fits = (cost: number) => this.running === 0 || this.used + cost <= this.limit;
  private pump() { this.queue.sort((a, b) => b.priority - a.priority || a.seq - b.seq); while (this.queue.length && this.fits(this.queue[0].cost)) { const w = this.queue.shift()!; this.used += w.cost; this.running++; w.go(); } }
  async acquire(cost: number, priority: number, signal: AbortSignal): Promise<() => void> {
    signal.throwIfAborted();
    await new Promise<void>((ok, no) => { const w: Waiter = { cost, priority, seq: this.seq++, go: () => { signal.removeEventListener('abort', stop); ok(); } }; const stop = () => { const i = this.queue.indexOf(w); if (i >= 0) this.queue.splice(i, 1); no(new DOMException('cancelled', 'AbortError')); }; signal.addEventListener('abort', stop, { once: true }); this.queue.push(w); this.pump(); });
    let done = false; return () => { if (done) return; done = true; this.used -= cost; this.running--; this.pump(); };
  }
}
export const withBudget = (exec: Exec, budget: Budget, find: (id: string) => ToolDef | undefined): Exec => async (task, p, signal) => { const release = await budget.acquire(costOf(find(task.toolId), task), task.priority ?? 0, signal); try { return await exec(task, p, signal); } finally { release(); } };
