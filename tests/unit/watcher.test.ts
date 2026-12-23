import { describe, expect, it, vi } from 'vitest';
import { JobQueue, type Exec, type FileItem } from '@jt/core';
import { fixture, exec } from '../env.ts';
vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} }); vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} })); vi.stubGlobal('navigator', { language: 'ko', hardwareConcurrency: 4 });
const { takeFiles } = await import('../../packages/ui/src/watcher.ts'); type Rule = Parameters<typeof takeFiles>[2];
const rule = (flow: string): Rule => ({ id: 'r', flow, from: '/a', to: '/b', on: true, existing: false }); const box = () => { const calls: [string[], string | undefined][] = []; return { calls, watch: { done: async (_r: Rule, f: FileItem[], e?: string) => { calls.push([f.map((x) => x.name), e]); } } as unknown as Parameters<typeof takeFiles>[0] }; };
describe('폴더에서 온 파일', () => {
  it('처리한 결과를 한 번 저장한다', async () => { const { calls, watch } = box(); await takeFiles(watch, exec, rule('word-md-pdf'), [fixture('manuscript.docx')]); expect(calls).toHaveLength(1); expect(calls[0][0].map((n) => n.split('.').pop()).sort()).toEqual(['md', 'pdf']); expect(calls[0][1]).toBeUndefined(); }, 60_000);
  it('실패하거나 워크플로우가 없으면 이유를 남긴다', async () => { const { calls, watch } = box(); const bad: Exec = async () => { throw new Error('안 됨'); }; await takeFiles(watch, bad, rule('word-md-pdf'), [fixture('manuscript.docx')]); await takeFiles(watch, bad, rule('지운-것'), [fixture('manuscript.docx')]); expect(calls.map(([f]) => f.length)).toEqual([0, 0]); expect(calls[0][1]).toBeTruthy(); expect(calls[1][1]).toMatch(/지워/); });
});
describe('작업 큐', () => { it('보는 쪽이 오류를 내도 일은 돈다', async () => { const log = vi.spyOn(console, 'error').mockImplementation(() => {}); const q = new JobQueue(1); q.subscribe(() => { throw new Error('화면 오류'); }); let ran = false; q.add({ title: 'x', run: async () => { ran = true; return { files: [], views: [], notes: [], errors: [], ms: 0, cancelled: false } as never; } }); await new Promise((r) => setTimeout(r, 10)); expect(ran).toBe(true); expect(q.jobs[0].state).toBe('completed'); log.mockRestore(); }); });
