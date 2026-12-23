import { describe, expect, it } from 'vitest';
import { runWorkflow, type Workflow } from '@jt/core';
import { readZip } from '@jt/engines';
import { findTool, PRESETS } from '@jt/tools';
import { exec, fixture, str, txt } from '../env.ts';
const go = async (i: number, files: Parameters<typeof runWorkflow>[1]) => { const r = await runWorkflow(PRESETS[i], files, findTool, exec); expect(r.errors).toEqual([]); return r; };
describe('기본 워크플로우', () => {
  it('Word → 마크다운 → 정리 → EPUB, 그림까지 따라간다', async () => { const r = await go(0, [fixture('manuscript.docx')]); expect(r.files.map((f) => f.kind).sort()).toEqual(['epub', 'md']); const z = readZip(r.files.find((f) => f.kind === 'epub')!.bytes); expect([...z.files.keys()].some((k) => /media.*png/.test(k))).toBe(true); });
  it('PDF들 → 텍스트 → ZIP', async () => { const r = await go(1, [fixture('manuscript.pdf'), { ...fixture('manuscript.pdf'), name: '둘.pdf' }]); expect(r.files).toHaveLength(1); expect([...readZip(r.files[0].bytes).files.keys()]).toEqual(['manuscript.md', '둘.md']); });
  it('사진들 → WebP, 위치 정보 없음', async () => { const r = await go(2, [fixture('photo-gps.jpg'), fixture('photo.png')]); expect(r.files.map((f) => f.kind)).toEqual(['webp', 'webp']); for (const f of r.files) expect(new TextDecoder('latin1').decode(f.bytes)).not.toMatch(/EXIF|TestPhone/); });
  it('CSV 중복 제거 → JSON', async () => { const r = await go(3, [str('a,b\n1,2\n1,2\n3,4', 'csv', 'x.csv')]); expect(JSON.parse(txt(r.files[0]))).toHaveLength(2); });
  it('원고 → Word와 HTML', async () => { const r = await go(4, [fixture('manuscript.md'), fixture('그림.png'), fixture('refs.bib')]); expect(r.files.map((f) => f.kind)).toEqual(['docx', 'html']); expect(txt(r.files[1])).toContain('data:image/png'); });
  it('맞지 않는 입력은 시작 전에 멈추고, 취소도 된다', async () => {
    await expect(runWorkflow(PRESETS[0], [fixture('manuscript.pdf')], findTool, exec)).rejects.toThrow(/넣을 수 없습니다/);
    const c = new AbortController(); const wf: Workflow = PRESETS[2]; const r = await runWorkflow(wf, [fixture('photo.png')], findTool, exec, { signal: c.signal, onProgress: () => c.abort() }); expect(r.cancelled).toBe(true); expect(r.files).toEqual([]);
  });
});
