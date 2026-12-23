import { describe, expect, it } from 'vitest';
import { cleanHtml, findJsonError, mapNodes, parseJson, parsePages, readZip, reformatJson, stringify, toCsv, typed, unsafePath, writeZip } from '@jt/engines';
import { pandocArgs } from '@jt/engines/node.ts';
import { calculateSettlement } from '@jt/tools/lib/settlement.ts';
import { applyBasicCleaningOptions, cleanAiMode, markdownToPlainText, markdownToWordText } from '@jt/tools/lib/textCleaner.ts';
import { parseExpense } from '@jt/tools/data.ts';
import parity from '../fixtures/jcloud-parity.json';
import { fixture, txt } from '../env.ts';

describe('jCloud에서 옮긴 코드', () => {
  it.each((parity.cleaner as any[]).map((c, i) => [i, c]))('텍스트 클리너 %i', (_i, c: any) => { expect(c.fn === 'ai' ? cleanAiMode(c.text, c.numbered) : c.fn === 'basic' ? applyBasicCleaningOptions(c.text, c.options) : c.fn === 'plain' ? markdownToPlainText(c.text, c.options) : markdownToWordText(c.text, c.options)).toBe(c.out); });
  it.each((parity.settlement as any[]).map((c, i) => [i, c]))('정산 %i', (_i, c: any) => { expect(calculateSettlement(c.people, c.rows)).toEqual(c.out); });
  it('정산 한 줄 읽기', () => { const p = ['지송', '민수', '서연']; expect(parseExpense('저녁 지송 50,000원', p)).toEqual({ 항목: '저녁', 돈낸사람: '지송', 비용: 50000, n빵할사람: '' }); expect(parseExpense('택시 민수 12000 민수,서연', p).n빵할사람).toBe('민수,서연'); });
});
describe('ZIP 보호', () => {
  it('경로 탈출과 링크를 풀지 않는다', () => { const r = readZip(fixture('evil.zip').bytes); expect([...r.files.keys()]).toEqual(['ok.txt']); expect(r.entries.map((e) => e.skipped)).toEqual(['path', 'path', undefined, 'link']); for (const p of ['../a', 'a/../../b', '/etc', 'C:\\x', 'a\0b', '..\\x']) expect(unsafePath(p), p).toBe(true); expect(unsafePath('a/..b/c')).toBe(false); });
  it('압축 폭탄을 멈춘다', () => { expect(() => readZip(fixture('bomb.zip').bytes)).toThrow(/비정상적으로/); expect(() => readZip(writeZip([['a', new Uint8Array(3000)]]), { files: 10, total: 1000, ratio: 200 })).toThrow(); expect(() => readZip(writeZip([['a', new Uint8Array(1)], ['b', new Uint8Array(1)]]), { files: 1, total: 1e6, ratio: 200 })).toThrow(/너무 많습니다/); });
  it('헤더에 적힌 크기를 속여도 잡는다', () => { const z = writeZip([['a.txt', new TextEncoder().encode('hello hello hello hello')]]); const v = new DataView(z.buffer, z.byteOffset); for (let i = 0; i < z.length - 46; i++) if (v.getUint32(i, true) === 0x02014b50) v.setUint32(i + 24, 5, true); expect(() => readZip(z)).toThrow(/손상/); expect(() => readZip(z.subarray(0, 30))).toThrow(/손상/); });
  it('한글 이름이 왕복한다', () => { const r = readZip(fixture('sample.zip').bytes); expect(txt({ bytes: r.files.get('폴더/가.txt')! } as any)).toBe('가'); });
});
describe('데이터', () => {
  it('쪽 범위', () => { expect(parsePages('1-3, 5, 8-', 10)).toEqual([0, 1, 2, 4, 7, 8, 9]); expect(parsePages('3-1', 5)).toEqual([2, 1, 0]); expect(parsePages('', 2)).toEqual([0, 1]); expect(() => parsePages('11', 10)).toThrow(/없는 쪽/); expect(() => parsePages('a', 10)).toThrow(); expect(() => parsePages('0', 10)).toThrow(); });
  it('숫자처럼 보이는 글자를 지킨다', () => { expect(['007', '12345678901234567890', '1.50', '1e3', '-5', '3.14', ''].map(typed)).toEqual(['007', '12345678901234567890', '1.50', '1e3', -5, 3.14, null]); });
  it('JSON 표기를 바꾸지 않는다', () => { const s = '{"b":1.0,"a":[1,2,{}],"c":12345678901234567890,"d":"x\\"{,"}'; const p = reformatJson(s, '  '); expect(p).toBe('{\n  "b": 1.0,\n  "a": [\n    1,\n    2,\n    {}\n  ],\n  "c": 12345678901234567890,\n  "d": "x\\"{,"\n}'); expect(reformatJson(p, '')).toBe(s); expect(stringify(parseJson(s), 0)).toContain('12345678901234567890'); });
  it('JSON 오류 위치', () => { expect(() => parseJson('{\n  "a": 1,\n  "b": oops\n}')).toThrow(/3행/); expect(findJsonError('[1,2,]')).toBe(5); expect(findJsonError('{"a":1}')).toBe(7); });
  it('수식처럼 보이는 CSV 값을 막는다', () => { expect(toCsv([['=1+1', '-5', '@x', '가,나']], { guard: true })).toBe(`'=1+1,-5,'@x,"가,나"\r\n`); });
});
describe('HTML·Pandoc 안전', () => {
  it('스크립트와 외부 불러오기를 뺀다', () => { const h = cleanHtml('<p onclick="x()">a</p><script>x</script><iframe src="//e"></iframe><a href="javascript:x">b</a><img src="https://t/p.gif"><img src="data:image/png;base64,AA=="><svg onload=x></svg><form action="x"><input type="text"></form><style>*{}</style><math><mi>x</mi></math>'); expect(h).not.toMatch(/onclick|script|iframe|https:|svg|form|style>/); expect(h).toContain('data:image/png'); expect(h).toContain('<mi>x</mi>'); });
  it('허용하지 않은 Pandoc 옵션은 만들 수 없다', () => { const b = { from: 'markdown', to: 'docx', input: new Uint8Array(), flags: {}, files: {} }; expect(pandocArgs({ ...b, flags: { wrap: 'none' } }, '/t')).toContain('--sandbox'); expect(() => pandocArgs({ ...b, flags: { 'lua-filter': 'x.lua' } }, '/t')).toThrow(); expect(() => pandocArgs({ ...b, from: 'markdown --lua-filter=x' }, '/t')).toThrow(); expect(() => pandocArgs({ ...b, to: '/tmp/writer.lua' }, '/t')).toThrow(); expect(() => pandocArgs({ ...b, files: { 'extract-media': { name: 'x', bytes: new Uint8Array() } } }, '/t')).toThrow(); });
  it('AST를 바꿔도 나머지는 그대로다', () => { expect(mapNodes([{ t: 'Para', c: [{ t: 'Str', c: 'a' }, { t: 'Space' }] }], (n) => (n.t === 'Space' ? null : undefined))).toEqual([{ t: 'Para', c: [{ t: 'Str', c: 'a' }] }]); });
});
