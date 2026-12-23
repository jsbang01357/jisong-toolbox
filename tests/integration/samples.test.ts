import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { accepts, checkOptions, defaults, makeFile, planGraph, runGraph, type FileItem } from '@jt/core';
import { DOC_SAMPLE, FLOW_SAMPLES, findTool, GRAPHS, HOME_SAMPLES, SAMPLE_FILES, SAMPLES, TOOLS } from '@jt/tools';
import { describe, expect, it } from 'vitest';
import { exec, koNotes, ok, root, txt } from '../env.ts';

const dir = path.join(root, 'apps/web/public/samples'); const get = (l: string[]): FileItem[] => l.map((n) => makeFile(n, new Uint8Array(readFileSync(path.join(dir, SAMPLE_FILES[n])))));
describe('예시 파일', () => {
  it('목록과 폴더가 같고 가볍다', () => { expect(readdirSync(dir).sort()).toEqual(Object.values(SAMPLE_FILES).sort()); expect(readdirSync(dir).reduce((n, f) => n + statSync(path.join(dir, f)).size, 0)).toBeLessThan(1_000_000); for (const f of Object.values(SAMPLE_FILES)) expect(f, 'Cloudflare가 .html 주소를 바꾸고 점으로 시작하는 파일은 올리지 않는다').toMatch(/^[a-z][a-z0-9.-]*(?<!\.html)$/); });
  it('모든 도구와 워크플로우에 예시가 있고, 쓰지 않는 예시가 없다', () => { expect(Object.keys(SAMPLES).sort()).toEqual(TOOLS.map((t) => t.id).sort()); expect(Object.keys(FLOW_SAMPLES).sort()).toEqual(GRAPHS.map((g) => g.id).sort()); const used = new Set([...Object.values(SAMPLES), ...Object.values(FLOW_SAMPLES), ...HOME_SAMPLES, DOC_SAMPLE].flatMap((x) => x.files)); expect([...used].sort()).toEqual(Object.keys(SAMPLE_FILES).sort()); });
  it('실제처럼 보이는 개인정보가 없다', () => { const all = Object.keys(SAMPLE_FILES).filter((n) => /\.(md|txt|csv|json|tsv)$/.test(n)).map((n) => txt(get([n])[0])).join('\n'); for (const m of all.match(/01\d-\d{4}-\d{4}/g) ?? []) expect(m).toMatch(/^010-0000-/); for (const m of all.match(/\S+@\S+\.\S+/g) ?? []) expect(m).toContain('example.com'); });
  for (const t of TOOLS) it(`도구 ${t.id}`, async () => { const s = SAMPLES[t.id], files = get(s.files); for (const f of files) expect(accepts(t, f.kind) || t.companions?.includes(f.kind), f.name).toBeTruthy(); const o = checkOptions(t, { ...defaults(t), ...s.set }); const r = await ok(t.id, files, o); expect(r.files.length + r.views.length).toBeGreaterThan(0); }, 60_000);
  for (const g of GRAPHS) it(`워크플로우 ${g.id}`, async () => { const files = get(FLOW_SAMPLES[g.id].files), a = planGraph(g, findTool).accepts; for (const f of files) expect(a === 'any' || a.includes(f.kind), f.name).toBeTruthy(); const r = await runGraph(g, files, findTool, exec); expect(r.errors.map((e) => `${e.file} ${e.message.ko}`)).toEqual([]); expect(r.files.length).toBeGreaterThan(0); }, 90_000);
  it('나눈 장에 그림이 따라간다', async () => { const r = await runGraph(GRAPHS.find((g) => g.id === 'split-chapters')!, get(['여행기.docx']), findTool, exec); expect(r.errors).toEqual([]); expect(txt(r.files.find((f) => f.name.includes('떠나는 날') && f.kind === 'html')!)).toContain('src="data:image/png;base64,'); });
  it('예시가 보여 주려는 것이 실제로 나온다', async () => {
    const one = async (id: string) => { const t = findTool(id)!; return ok(id, get(SAMPLES[id].files), checkOptions(t, { ...defaults(t), ...SAMPLES[id].set })); };
    expect(txt((await one('pdf-ocr')).files[0])).toContain('22,000'); expect(txt((await one('csv-json')).files[0])).toContain('나래'); expect(txt((await one('dedupe-rows')).files[0]).match(/가영/g)).toHaveLength(1); expect((await one('pdf-attachments')).files[0].name).toContain('harvest.csv'); expect(JSON.stringify((await one('pdf-attachments')).files.length)).toBe('1');
    expect((await one('file-join')).files[0].bytes).toEqual(get(['밭 사진.jpg'])[0].bytes); expect(JSON.stringify((await one('pii-scan')).views)).toContain('전화'); const repo = await one('ai-repo'); expect(repo.files.map(txt).join()).not.toContain('this-file-is-left-out'); expect(repo.files.map(txt).join()).toContain('math.ceil'); expect(JSON.stringify((await one('settlement')).views)).toContain('31,000'); expect(koNotes(await one('deid-assist'))).toBeTruthy();
  }, 60_000);
});
