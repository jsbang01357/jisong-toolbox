import { describe, expect, it } from 'vitest';
import { checkOptions, decodeText, makeFile, parseWorkflow, planTasks, planWorkflow, safeName, uniqueNames, withKind } from '@jt/core';
import { findTool, getTool, PRESETS, searchTools, TOOLS } from '@jt/tools';
import { fixture, str, txt } from '../env.ts';

/** 0.1.0에서 꺼내 둔 도구 약속. 사용자가 저장한 워크플로우와 스크립트가 여기에 기대므로 고치지 않는다. */
const v1 = JSON.parse(txt(fixture('v1-tools.json'))) as { tools: { id: string; category: string; mode: string; accepts: string[] | 'any'; options: Record<string, unknown> }[]; presets: { id: string; steps: string[] }[] };

describe('파일', () => {
  it('머리말 크기가 다른 BMP도 알아본다 (macOS는 124바이트로 저장한다)', () => { for (const h of [12, 40, 108, 124]) { const b = new Uint8Array(60); b.set([0x42, 0x4d]); b[14] = h; expect(makeFile('a.bmp', b).kind).toBe('bmp'); } expect(() => makeFile('a.bmp', new Uint8Array(60).fill(0x42))).toThrow(); });
  it('확장자와 다른 내용은 막고, 그림은 실제 형식으로 고친다', () => {
    expect(() => makeFile('a.pdf', new TextEncoder().encode('hello'))).toThrow(/내용이 다르거나/);
    expect(makeFile('a.png', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])).kind).toBe('jpeg');
  });
  it('인코딩을 알아낸다', () => {
    expect(decodeText(new Uint8Array([0xb0, 0xa1])).text).toBe('가'); expect(decodeText(new Uint8Array([0xff, 0xfe, 0x00, 0xac])).text).toBe('가');
    expect(() => decodeText(new Uint8Array([0xff, 0xff, 0x80]))).toThrow();
  });
  it('이름을 안전하게 만든다', () => {
    expect(safeName('../../etc/passwd')).toBe('etc/passwd'); expect(safeName('a\\..\\b:c?.txt')).toBe('a/b_c_.txt'); expect(safeName('가.txt'.normalize('NFD'))).toBe('가.txt'); expect(safeName('..')).toBe('untitled');
    expect(uniqueNames([{ name: 'a.md' }, { name: 'A.md' }, { name: 'a.md' }]).map((x) => x.name)).toEqual(['a.md', 'A (2).md', 'a (3).md']); expect(withKind('v1.2/x.y.docx', 'jpeg')).toBe('v1.2/x.y.jpg');
  });
});
describe('도구 목록', () => {
  it('0.1.0의 도구 52개가 같은 id, 옵션, 기본값으로 남아 있다', () => {
    expect(v1.tools).toHaveLength(52); for (const o of v1.tools) { const d = getTool(o.id); expect(d.mode, o.id).toBe(o.mode); expect(d.category, o.id).toBe(o.category); if (d.accepts !== 'any') expect(d.accepts, o.id).toEqual(expect.arrayContaining(o.accepts as string[])); for (const [k, v] of Object.entries(o.options)) { const x = d.options.find((q) => q.key === k)!; expect(x, `${o.id}.${k}`).toBeTruthy(); if (v === 'file') expect(x.type).toBe('file'); else if (Array.isArray(v)) { expect((x as { default: unknown }).default, `${o.id}.${k}`).toBe(v[0]); expect((x as { choices: { value: string }[] }).choices.map((c) => c.value), `${o.id}.${k}`).toEqual(expect.arrayContaining(v[1] as string[])); } else expect((x as { default: unknown }).default, `${o.id}.${k}`).toBe(v); } }
    for (const p of v1.presets) expect(PRESETS.find((x) => x.id === p.id)?.steps.map((s) => s.tool), p.id).toEqual(p.steps);
  });
  it('모든 도구의 정의가 온전하다', () => {
    expect(new Set(TOOLS.map((x) => x.id)).size).toBe(TOOLS.length);
    for (const d of TOOLS) { expect(d.name.ko && d.name.en && d.desc.ko && d.desc.en, d.id).toBeTruthy(); expect(() => checkOptions(d, {}), d.id).not.toThrow(); expect(new Set(d.options.map((o) => o.key)).size, d.id).toBe(d.options.length); const k = d.accepts === 'any' ? 'txt' : d.accepts[0]; expect(Array.isArray(d.produces(k, checkOptions(d, {}))), d.id).toBe(true); }
  });
  it('한국어와 영어로 찾는다', () => { expect(searchTools('워드 마크다운')[0].id).toBe('docx-to-md'); expect(searchTools('unzip').map((x) => x.id)).toContain('zip-extract'); expect(searchTools('없는도구xyz')).toEqual([]); });
  it('옵션 값을 확인한다', () => { const d = getTool('image-convert'); expect(() => checkOptions(d, { quality: 500 })).toThrow(/품질/); expect(() => checkOptions(d, { format: 'exe' })).toThrow(); expect(() => checkOptions(d, { nope: 1 })).toThrow(); expect(checkOptions(d, { quality: '70', lossless: 'true' })).toMatchObject({ quality: 70, lossless: true }); });
  it('받지 않는 파일은 이유를 알리고, 딸린 파일은 함께 보낸다', () => { const d = getTool('md-to-docx'); const r = planTasks(d, [str('# a', 'md', 'a.md'), str('x', 'bib', 'r.bib'), str('x', 'csv', 'c.csv')], {}); expect(r.tasks).toHaveLength(1); expect(r.tasks[0].inputs[0].attachments?.[0].name).toBe('r.bib'); expect(r.errors[0].message.ko).toContain('CSV'); expect(planTasks(getTool('pdf-merge'), [], {}).errors[0].code).toBe('no-input'); });
});
describe('워크플로우 검증', () => {
  it('기본 프리셋은 모두 통과한다', () => { for (const w of PRESETS) expect(planWorkflow(w, findTool).issues, w.id).toEqual([]); });
  it('형식이 맞지 않으면 실행 전에 막는다', () => {
    const w = (steps: object[]) => parseWorkflow(JSON.stringify({ version: 1, name: 't', steps }));
    expect(planWorkflow(w([{ id: 'a', tool: 'docx-to-md' }, { id: 'b', tool: 'pdf-merge' }]), findTool).issues[0].message.ko).toContain("MD 결과를 'PDF 병합'에 넣을 수 없습니다");
    expect(planWorkflow(w([{ id: 'a', tool: 'text-count' }, { id: 'b', tool: 'text-normalize' }]), findTool).issues[0].message.ko).toContain('파일을 만들지 않아');
    expect(planWorkflow(w([{ id: 'a', tool: 'nope' }]), findTool).issues).toHaveLength(1); expect(planWorkflow(w([{ id: 'a', tool: 'csv-json', from: 'b' }, { id: 'b', tool: 'csv-json' }]), findTool).issues.length).toBeGreaterThan(0);
    expect(planWorkflow(w([{ id: 'a', tool: 'md-to-docx' }, { id: 'b', tool: 'pdf-rotate', from: 'input' }]), findTool).issues.length).toBeGreaterThan(0);
    expect(planWorkflow(PRESETS[4], findTool).leaves).toEqual(['docx', 'html']); expect(planWorkflow(PRESETS[0], findTool, ['pdf']).issues.length).toBeGreaterThan(0);
  });
  it('가져온 파일을 믿지 않는다', () => { expect(() => parseWorkflow('{')).toThrow(); expect(() => parseWorkflow('{"version":2,"name":"x","steps":[]}')).toThrow(); expect(() => parseWorkflow(JSON.stringify({ version: 1, name: 'x', steps: [{ id: {}, tool: 'x' }] }))).toThrow(); });
});
