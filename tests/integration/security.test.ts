// 악의적인 입력을 흉내 낸다. 바깥으로 나가지 않고, 코드를 돌리지 않고, 다른 파일을 읽지 않고, 내용을 오류에 적지 않는다.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { zipSync } from 'fflate';
import type { FileItem } from '@jt/core';
import { ignoreRules, readZip } from '@jt/engines';
import { nodeHost } from '@jt/engines/node.ts';
import { fixture, makeExec, ok, run, str, txt } from '../env.ts';
const g = (n: string): FileItem => ({ ...fixture(`golden/${n}`), name: n }); const dec = new TextDecoder(); const enc = new TextEncoder();
const text = (f: FileItem): string => (['docx', 'epub', 'zip'].includes(f.kind) ? [...readZip(f.bytes).files].filter(([n]) => /\.(xml|x?html|css|opf|rels)$/.test(n)).map(([, b]) => dec.decode(b)).join('\n') : dec.decode(f.bytes));
let net: ReturnType<typeof vi.spyOn>; beforeAll(() => { net = vi.spyOn(globalThis, 'fetch').mockImplementation(async (u) => { if (/^https?:/.test(String(u))) throw new Error(`바깥 접속: ${u}`); throw new Error('fetch'); }); }); afterAll(() => { expect(net.mock.calls.filter(([u]: unknown[]) => /^https?:/.test(String(u)))).toEqual([]); net.mockRestore(); });
const native = nodeHost(); const execs = [['내장', undefined], ...(native?.pandoc ? [['설치된 것', makeExec({ pandoc: 'native' }, native)] as const] : [])] as const;
describe('문서에 숨긴 코드와 주소', () => {
  for (const [name, e] of execs) for (const [id, file] of [['html-to-md', 'evil.html'], ['md-to-html', 'evil.md'], ['md-to-docx', 'evil.md'], ['md-to-epub', 'evil.md'], ['markdown-preview', 'evil.md']] as const) it(`${name} · ${id}`, async () => { const r = await ok(id, [g(file)], {}, e); const t = [...r.files.map(text), ...r.views.map((v) => ('html' in v ? v.html : ''))].join('\n'); expect(t).not.toMatch(/<script[\s>]|onerror\s*=\s*["']?alert|javascript:alert|<iframe|<meta[^>]+refresh|@import url\(https/i); expect(t).not.toMatch(/root:.*:0:0/); expect(t).not.toMatch(/<(img|image|link|use)[^>]+(src|href)=["']https?:/i); });
  it('PDF 조판은 바깥 파일을 읽지 않는다', async () => { const r = await run('md-to-pdf', [g('evil.md')]); for (const f of r.files) { const p = await ok('pdf-to-text', [f]); expect(txt(p.files[0])).not.toMatch(/root:|\/bin\/(sh|zsh)/); } });
  it('SVG의 스크립트와 바깥 그림은 돌지도 불리지도 않는다', async () => { const r = await run('svg-to-png', [g('evil.svg')]); if (r.files.length) expect(r.files[0].bytes.length).toBeLessThan(5000); else expect(r.errors[0].message.ko).toMatch(/[가-힣]/); });
  it('XXE가 든 Word는 열지 않는다', async () => { for (const [, e] of execs) { const r = await run('docx-to-md', [g('xxe.docx')], {}, e); expect(r.files).toHaveLength(0); expect(r.errors[0].message.ko).not.toMatch(/root:/); } });
  it('PDF의 자바스크립트와 자동 실행은 점검에서 알리고, 메타데이터를 지우면 사라진다', async () => { const r = await ok('pdf-inspect', [g('evil.pdf')]); expect(JSON.stringify(r.views)).toMatch(/JavaScript|스크립트/); const c = await ok('pdf-redact', [g('evil.pdf')], { terms: 'Active' }); expect(dec.decode(c.files[0].bytes)).not.toMatch(/submitForm|\/Launch|example\.invalid/); });
});
describe('압축', () => {
  it('폭탄과 경로 탈출을 막는다', async () => { const t = performance.now(); const b = await run('zip-extract', [fixture('bomb.zip')]); expect(b.files.length).toBe(0); expect(performance.now() - t).toBeLessThan(5000); const e = await run('zip-extract', [fixture('evil.zip')]); for (const f of e.files) expect(f.name).not.toMatch(/(^|\/)\.\.(\/|$)|^\//); });
  it('문서로 꾸민 폭탄도 막는다', async () => { const big = new Uint8Array(300 << 20); const z = zipSync({ 'word/document.xml': [big, { level: 9 }], '[Content_Types].xml': enc.encode('<x/>') }); const r = await run('docx-to-md', [{ name: 'b.docx', kind: 'docx', bytes: z }]); expect(r.files).toHaveLength(0); expect(r.errors[0].code).not.toBe('internal'); });
});
describe('개인정보와 오류', () => {
  it('오류 문구에 파일 내용이 없다', async () => { const s = '비밀문장_가나다라_9988'; for (const [id, f] of [['json-format', str(`{"a": ${s}`, 'json')], ['json-yaml', str(`a: [${s}`, 'yaml')], ['csv-json', str('')], ['docx-to-md', { name: 'x.docx', kind: 'docx', bytes: enc.encode(s) } as FileItem], ['bib-convert', str(`@article{${s}`, 'bib')], ['lab-table', str(s)], ['ai-chats', str(`{"${s}":1}`, 'json')]] as const) { const r = await run(id, [f as FileItem]).catch((e) => ({ errors: [{ message: { ko: String(e.l10n?.ko ?? e.message) } }] })); for (const e of r.errors) expect(e.message.ko, id).not.toContain('9988'); } });
  it('남이 쓴 무시 규칙으로 멈추게 할 수 없다', () => { const t = performance.now(); const x = ignoreRules([{ dir: '', text: `${'*a'.repeat(40)}*b\n${'**/a'.repeat(30)}\n[a-\n[z-a]` }]); expect(x(`${'a'.repeat(400)}`)).toBe(false); expect(performance.now() - t).toBeLessThan(500); });
  it('무시 규칙이 git과 같게 맞는다', () => { const c: [string, string, boolean][] = [['*.log', 'a/b.log', true], ['/x', 'a/x', false], ['/x', 'x', true], ['build/', 'a/build/c.js', true], ['build/', 'build', false], ['a/**/b', 'a/b', true], ['a/**/b', 'a/x/y/b', true], ['a/**', 'a/x/y', true], ['**/c', 'x/c', true], ['f?o', 'foo', true], ['f?o', 'f/o', false], ['[!a]x', 'bx', true], ['[!a]x', 'ax', false], ['[a-c]x', 'cx', true], ['a*/z', 'ab/z', true], ['a*/z', 'a/b/z', false], ['\\#a', '#a', true], ['ab', 'xab', false], ['*.log\n!k.log', 'k.log', false]]; for (const [r, p, want] of c) expect(ignoreRules([{ dir: '', text: r }])(p), `${r} ↔ ${p}`).toBe(want); expect(ignoreRules([{ dir: 'sub/', text: '/x' }])('sub/x')).toBe(true); });
  it('되돌아가는 정규표현식은 사용자 규칙에서도 멈춘다', async () => { const r = await run('regex-test', [str('ab')], { pattern: '(' }); expect(r.errors).toHaveLength(1); });
});
