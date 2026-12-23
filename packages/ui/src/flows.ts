import { findGraph } from '@jt/tools';
import { useStore } from './store.ts';
export function useFlow(id: string) { const mine = useStore((s) => s.flows); return { g: mine.find((q) => q.id === id) ?? findGraph(id), own: mine.some((q) => q.id === id) }; }
