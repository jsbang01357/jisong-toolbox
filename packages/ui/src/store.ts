import { useSyncExternalStore } from 'react';
import type { EngineSettings, Json, Lang, Workflow } from '@jt/core';

export interface HistoryItem { at: number; tool?: string; workflow?: string; name?: string; count: number; errors: number; ms: number; files?: string[]; dir?: string }
export interface State {
  lang: Lang; theme: 'system' | 'light' | 'dark'; engine: EngineSettings;
  favorites: string[]; recent: string[]; saved: Record<string, Record<string, Json>>; workflows: Workflow[];
  history: HistoryItem[]; keepHistory: boolean; keepNames: boolean; autoSave: boolean;
}
const KEY = 'jt:state:v1';
const initial: State = { lang: typeof navigator !== 'undefined' && !navigator.language.startsWith('ko') ? 'en' : 'ko', theme: 'system', engine: { pandoc: 'auto', ocr: 'auto' }, favorites: [], recent: [], saved: {}, workflows: [], history: [], keepHistory: true, keepNames: false, autoSave: false };
function load(): State {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); const out = { ...initial } as Record<string, unknown>; for (const [k, d] of Object.entries(initial)) if (v[k] !== undefined && typeof v[k] === typeof d && Array.isArray(v[k]) === Array.isArray(d)) out[k] = v[k]; return out as unknown as State; } catch { return initial; }
}
let state = load(); const subs = new Set<() => void>();
export const getState = () => state;
/** 설정만 저장한다. 파일 내용과 입력한 글은 어디에도 남기지 않는다. */
export function setState(p: Partial<State> | ((s: State) => Partial<State>)) { state = { ...state, ...(typeof p === 'function' ? p(state) : p) }; try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* 저장 공간이 막힌 브라우저에서도 쓸 수 있게 한다 */ } subs.forEach((f) => f()); }
export const useStore = <T,>(pick: (s: State) => T): T => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => pick(state));
if (typeof addEventListener !== 'undefined') addEventListener('storage', (ev) => { const e = ev as StorageEvent; if (e.key === KEY) { state = load(); subs.forEach((f) => f()); } });

export const toggleFavorite = (id: string) => setState((s) => ({ favorites: s.favorites.includes(id) ? s.favorites.filter((x) => x !== id) : [...s.favorites, id] }));
export const touchRecent = (id: string) => setState((s) => ({ recent: [id, ...s.recent.filter((x) => x !== id)].slice(0, 8) }));
export function addHistory(h: Omit<HistoryItem, 'at'>) { const s = getState(); if (!s.keepHistory) return; const { files, name, ...rest } = h; setState({ history: [{ at: Date.now(), ...rest, ...(name ? { name } : {}), ...(s.keepNames && files ? { files: files.slice(0, 20) } : {}) }, ...s.history].slice(0, 200) }); }
export const clearAll = () => { try { localStorage.removeItem(KEY); } catch { /* 위와 같음 */ } state = { ...initial, lang: state.lang, theme: state.theme }; subs.forEach((f) => f()); };
