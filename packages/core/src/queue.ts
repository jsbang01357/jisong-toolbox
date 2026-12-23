import type { JobProgress, JobResult } from './job.ts';
import type { L10n } from './types.ts';

export type JobState = 'pending' | 'running' | 'paused' | 'completed' | 'partial' | 'failed' | 'cancelled';
export interface RunHooks { signal: AbortSignal; onProgress: (p: JobProgress) => void; gate: () => Promise<void>; priority: number }
export type JobOutcome = JobResult & { /** 실패한 것만 다시 할 때 부른다. 없으면 다시 할 것이 없다. */ retry?: (h: RunHooks) => Promise<JobOutcome> };
export interface JobSpec { title: L10n | string; detail?: string; link?: string; priority?: number; run(h: RunHooks): Promise<JobOutcome>; onDone?(r: JobOutcome): void }
export interface QueueJob { id: number; title: L10n | string; detail?: string; link?: string; state: JobState; priority: number; progress: number; message?: L10n; done: number; total: number; added: number; started?: number; ended?: number; result?: JobOutcome; error?: string }
interface Slot { job: QueueJob; spec: JobSpec; ctl: AbortController; wake?: () => void; held: boolean }

/** 여러 일을 차례로 돌린다. 파일과 결과는 이 창의 메모리에만 있어 창을 닫으면 사라진다. 그래서 다시 시작해도 이어 할 수 있다고 말하지 않는다. */
export class JobQueue {
  private slots: Slot[] = []; private subs = new Set<() => void>(); private ids = 0; private snapshot: QueueJob[] = [];
  constructor(public parallel = 2) {}
  get jobs(): readonly QueueJob[] { return this.snapshot; }
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  // 보는 쪽에서 난 오류로 일이 멈추면 안 된다
  private emit() { this.snapshot = this.slots.map((s) => s.job); for (const f of [...this.subs]) try { f(); } catch (e) { console.error(e); } }
  private set(s: Slot, p: Partial<QueueJob>) { s.job = { ...s.job, ...p }; this.emit(); }
  private find = (id: number) => this.slots.find((s) => s.job.id === id);
  add(spec: JobSpec): number { const id = ++this.ids; this.slots.push({ spec, ctl: new AbortController(), held: false, job: { id, title: spec.title, detail: spec.detail, link: spec.link, state: 'pending', priority: spec.priority ?? 0, progress: 0, done: 0, total: 0, added: Date.now() } }); this.emit(); this.pump(); return id; }
  /** 동시에 할 일 수를 바꾼 뒤 부른다. */ kick() { this.pump(); }
  private pump() { for (;;) { if (this.slots.filter((s) => s.job.state === 'running').length >= this.parallel) return; const next = this.slots.filter((s) => s.job.state === 'pending').sort((a, b) => b.job.priority - a.job.priority || a.job.id - b.job.id)[0]; if (!next) return; void this.start(next, next.spec.run); } }
  private async start(s: Slot, run: JobSpec['run']) {
    this.set(s, { state: 'running', started: Date.now(), ended: undefined, error: undefined, progress: 0 }); let at = 0;
    const hooks: RunHooks = { signal: s.ctl.signal, priority: s.job.priority, onProgress: (p) => { const now = Date.now(); if (s.job.state === 'running' && now - at < 80 && p.done === s.job.done) return; at = now; if (['running', 'paused'].includes(s.job.state)) this.set(s, { progress: p.fraction, message: p.message, done: p.done, total: p.total }); }, gate: async () => { while (s.held && !s.ctl.signal.aborted) await new Promise<void>((r) => { s.wake = r; }); } };
    try { const r = await run(hooks); const state: JobState = r.cancelled || s.ctl.signal.aborted ? 'cancelled' : r.errors.length ? (r.files.length || r.views.length ? 'partial' : 'failed') : 'completed'; this.set(s, { state, result: r, progress: state === 'cancelled' ? s.job.progress : 1, ended: Date.now() }); if (state !== 'cancelled') s.spec.onDone?.(r); }
    catch (e) { this.set(s, { state: s.ctl.signal.aborted ? 'cancelled' : 'failed', error: (e as Error).message, ended: Date.now() }); }
    s.held = false; this.pump();
  }
  cancel(id: number) { const s = this.find(id); if (!s) return; if (s.job.state === 'pending') this.set(s, { state: 'cancelled', ended: Date.now() }); else if (['running', 'paused'].includes(s.job.state)) { s.ctl.abort(); s.wake?.(); } }
  /** 하던 조각은 끝내고 다음 조각부터 멈춘다. */
  pause(id: number) { const s = this.find(id); if (s?.job.state === 'running') { s.held = true; this.set(s, { state: 'paused' }); this.pump(); } }
  resume(id: number) { const s = this.find(id); if (s?.job.state === 'paused') { s.held = false; this.set(s, { state: 'running' }); s.wake?.(); } }
  /** 실패한 것만 다시 한다. 이미 된 결과와 합치는 일은 retry를 만든 쪽이 한다. */
  retry(id: number) { const s = this.find(id); if (!s || !this.canRetry(s.job)) return; const again = s.job.state === 'cancelled' ? undefined : s.job.result?.retry; s.ctl = new AbortController(); s.held = false; void this.start(s, again ?? s.spec.run); }
  canRetry(j: QueueJob) { return ['partial', 'failed', 'cancelled'].includes(j.state); }
  setPriority(id: number, priority: number) { const s = this.find(id); if (s) this.set(s, { priority }); }
  /** 끝난 일을 목록과 메모리에서 지운다. */
  remove(id: number) { const s = this.find(id); if (!s || ['running', 'paused'].includes(s.job.state)) return; this.slots = this.slots.filter((x) => x !== s); this.emit(); }
  clear() { this.slots = this.slots.filter((s) => ['running', 'paused', 'pending'].includes(s.job.state)); this.emit(); }
}
