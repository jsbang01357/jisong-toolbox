import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { runJob, type FileItem, type JobProgress, type Options, type ToolDef } from '@jt/core';
import { getTool } from '@jt/tools';
import { useApp } from './context.ts';
import { useT } from './i18n.tsx';
import { Ico, type Name } from './icons.tsx';
import type { Outcome } from './Results.tsx';
import { lanes } from './runner.ts';
import { addHistory } from './store.ts';

/** 되돌리기와 다시 하기. 같은 tag로 이어진 변경은 한 번에 되돌린다. */
export function useHistory<T>(first: T, limit = 40, empty?: T) {
  const [h, set] = useState<{ past: T[]; now: T; next: T[] }>({ past: [], now: first, next: [] }); const last = useRef<{ tag: string; at: number }>(undefined);
  const put = useCallback((f: T | ((v: T) => T), tag = '') => set((s) => { const now = typeof f === 'function' ? (f as (v: T) => T)(s.now) : f; if (now === s.now) return s; if (empty !== undefined && s.now === empty) return { past: [], now, next: [] }; /* 처음 연 상태가 바닥이다. 되돌리다가 연 파일까지 닫히지 않게 한다. */ const t = Date.now(); const join = tag && last.current?.tag === tag && t - last.current.at < 900; last.current = { tag, at: t }; return { past: join ? s.past : [...s.past, s.now].slice(-limit), now, next: [] }; }), [limit, empty]);
  const undo = useCallback(() => { last.current = undefined; set((s) => (s.past.length ? { past: s.past.slice(0, -1), now: s.past.at(-1)!, next: [s.now, ...s.next] } : s)); }, []); const redo = useCallback(() => { last.current = undefined; set((s) => (s.next.length ? { past: [...s.past, s.now], now: s.next[0], next: s.next.slice(1) } : s)); }, []);
  const reset = useCallback((v: T) => { last.current = undefined; set({ past: [], now: v, next: [] }); }, []); return { value: h.now, all: h, put, undo, redo, reset, canUndo: h.past.length > 0, canRedo: h.next.length > 0 };
}
/** 도구 하나를 화면 안에서 돌린다. 새로 시작하면 앞의 것은 멈춘다. */
export function useTool() {
  const { exec, toast } = useApp(); const { x } = useT(); const [busy, setBusy] = useState<string>(), [prog, setProg] = useState<JobProgress>(); const ctl = useRef<AbortController>(undefined); useEffect(() => () => ctl.current?.abort(), []);
  const run = useCallback(async (d: ToolDef | string, files: FileItem[], o: Options = {}, quiet = false): Promise<Outcome | undefined> => {
    const def = typeof d === 'string' ? getTool(d) : d; ctl.current?.abort(); const c = new AbortController(); ctl.current = c; setBusy(def.id); setProg(undefined);
    try { const r = await runJob(def, files, o, exec, { signal: c.signal, concurrency: lanes(def), onProgress: (p) => { if (ctl.current === c) setProg(p); } }); if (c.signal.aborted) { if (!quiet && ctl.current === c) toast(x('취소했습니다.', 'Cancelled.')); return; } if (!quiet) addHistory({ tool: def.id, count: r.files.length, errors: r.errors.length, ms: r.ms, files: files.map((f) => f.name) }); return r; }
    catch (e) { if (!c.signal.aborted && !quiet) toast((e as Error).message); return; } finally { if (ctl.current === c) { setBusy(undefined); setProg(undefined); } }
  }, [exec, x, toast]); return { run, busy, prog, cancel: () => ctl.current?.abort() };
}
export const useLeaveGuard = (on: boolean) => useEffect(() => { if (!on) return; const f = (e: BeforeUnloadEvent) => { e.preventDefault(); }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [on]);
export interface Pane { id: string; label: string; icon: Name; body: ReactNode; className?: string }
/** 왼쪽·가운데·오른쪽 세 칸. 좁은 화면에서는 한 칸씩 골라 본다. */
export function Panes({ panes, first }: { panes: Pane[]; first: string }) {
  const { x } = useT(); const [now, setNow] = useState(first);
  return <><div className="j-tabs jt-panetabs" role="group" aria-label={x('보일 칸', 'Panel to show')}>{panes.map((p) => <button key={p.id} type="button" className="j-tab" aria-pressed={now === p.id} onClick={() => setNow(p.id)}><Ico name={p.icon} size={18} />{p.label}</button>)}</div>
    <div className="jt-panes">{panes.map((p) => <section key={p.id} className={`jt-pane jt-pane--${p.id} ${p.className ?? ''}`} aria-label={p.label} data-now={now === p.id || undefined}>{p.body}</section>)}</div></>;
}
export function Tabs<T extends string>({ value, set, list, label }: { value: T; set: (v: T) => void; list: [T, string][]; label: string }) {
  return <div className="j-tabs" role="tablist" aria-label={label} onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; e.preventDefault(); const i = (list.findIndex(([v]) => v === value) + d + list.length) % list.length; set(list[i][0]); (e.currentTarget.children[i] as HTMLElement).focus(); }}>{list.map(([v, l]) => <button key={v} type="button" role="tab" className="j-tab" aria-selected={v === value} tabIndex={v === value ? 0 : -1} onClick={() => set(v)}>{l}</button>)}</div>;
}
