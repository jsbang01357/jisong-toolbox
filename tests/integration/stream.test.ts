// 나눠 처리한 결과가 통째로 처리한 결과와 같은지 확인한다. 조각 경계에서 생기는 문제를 찾으려고 읽는 크기를 일부러 어긋나게 한다.
import { describe, expect, it } from 'vitest';
import { execTask, makeRefFile, memoryIo, checkOptions, sizeOf, type FileItem, type FileIo, type Options } from '@jt/core';
import { CsvStream, guessDelimiter, lineBatches, Seen, streamZip, textChunks } from '@jt/engines';
import { getTool } from '@jt/tools';
import { assets, fixture, ok, str, txt } from '../env.ts';

const asRef = (f: FileItem): FileItem => makeRefFile(f.name, { type: 'blob', blob: new Blob([f.bytes as Uint8Array<ArrayBuffer>]), size: f.bytes.length }, f.bytes.slice(0, 2048));
const big = async (id: string, files: FileItem[], o: Options = {}) => { const def = getTool(id); const notes: string[] = []; const r = await execTask(getTool, { toolId: id, inputs: files.map(asRef), options: checkOptions(def, o), label: '' }, { platform: 'cli', assets, settings: { pandoc: 'builtin', ocr: 'tesseract' } }, () => {}, new AbortController().signal); notes.push(...r.notes.map((n) => n.message.ko)); return { ...r, notes }; };
const ctxOf = (step: number) => ({ io: memoryIo, note: () => {}, progress: () => {} }) as never as Parameters<typeof lineBatches>[0] & { step: number };
/** 앞 4MB 확인 다음부터 정한 크기로만 읽게 한다. */
const slow = (bytes: Uint8Array, step: number) => ({ size: bytes.length, read: async (a: number, b: number) => bytes.slice(a, b), step });

describe('나눠 처리', () => {
  const people = Array.from({ length: 3000 }, (_, i) => `${i % 700},"이름, ${i % 700}","두 줄\n값 ""${i % 700}""",0${i % 700},${i % 700}.5`).join('\r\n');
  const csv = str(`번호,이름,메모,코드,점수\r\n${people}\r\n`, 'csv', 'big.csv');
  for (const [id, o] of [['csv-json', {}], ['csv-json', { indent: 0, types: false }], ['tsv-csv', {}], ['tsv-csv', { quote: true, bom: false }], ['dedupe-rows', {}], ['dedupe-rows', { columns: '코드', loose: false }]] as [string, Options][])
    it(`${id} ${JSON.stringify(o)}: 통째와 같다`, async () => { const a = await ok(id, [csv], o); const b = await big(id, [csv], o); expect(txt(b.files[0])).toBe(txt(a.files[0])); expect(b.files[0].name).toBe(a.files[0].name); });
  const lines = str(`\ufeff가나다  \r\n\r\nABC\u200b\r가나다\nabc\r\n끝  `, 'txt', 'a.txt');
  for (const [id, o] of [['dedupe-lines', {}], ['dedupe-lines', { case: true, blank: true }], ['text-normalize', { quotes: 'curly', case: 'upper' }], ['unicode-normalize', { form: 'NFD' }]] as [string, Options][])
    it(`${id} ${JSON.stringify(o)}: 통째와 같다`, async () => { const a = await ok(id, [lines], o); const b = await big(id, [lines], o); expect(txt(b.files[0]).replace(/\r\n?/g, '\n')).toBe(txt(a.files[0]).replace(/\r\n?/g, '\n')); });
  it('정렬처럼 전체가 필요한 일은 통째로 한다', async () => { const b = await big('dedupe-lines', [lines], { sort: 'asc' }); expect(txt(b.files[0])).toBe(txt((await ok('dedupe-lines', [lines], { sort: 'asc' })).files[0])); });
  it('해시가 같다', async () => { const f = fixture('manuscript.pdf'); expect(txt((await big('hash', [f])).files[0])).toBe(txt((await ok('hash', [f])).files[0])); });
  it('ZIP을 만들고 풀면 원본과 같다', async () => {
    const fs = [fixture('manuscript.pdf'), fixture('notes.txt'), fixture('그림.png'), { ...fixture('notes.txt'), name: 'sub/notes.txt' }, fixture('notes.txt')]; const z = (await big('zip-create', fs)).files[0]; for (const run of [ok, big]) { const u = await run('zip-extract', [z], { folder: false }); expect(u.files.map((f) => f.name).sort()).toEqual(['manuscript.pdf', 'notes (2).txt', 'notes.txt', 'sub/notes.txt', '그림.png'].sort()); expect(Buffer.from(u.files.find((f) => f.name === 'manuscript.pdf')!.bytes).equals(Buffer.from(fs[0].bytes))).toBe(true); }
  });
  it('위험한 ZIP은 나눠 풀 때도 막는다', async () => { await expect(big('zip-extract', [fixture('bomb.zip')])).rejects.toMatchObject({ code: 'zip-bomb' }); const a = await ok('zip-extract', [fixture('evil.zip')]); const b = await big('zip-extract', [fixture('evil.zip')]); expect(b.files.map((f) => f.name)).toEqual(a.files.map((f) => f.name)); expect(b.notes.join()).toContain('위험한 경로'); });
  it('손상된 ZIP을 알린다', async () => { const f = fixture('sample.zip'); await expect(big('zip-extract', [{ ...f, bytes: f.bytes.slice(0, -30) }])).rejects.toMatchObject({ code: 'zip-damaged' }); });
  it('파일을 나누고 이으면 원본과 같다', async () => { const src = { name: 'x.bin', kind: 'other' as const, bytes: Uint8Array.from({ length: 2_500_000 }, (_, i) => (i * 31) & 255) }; const parts = (await big('file-split', [src], { size: 1 })).files; expect(parts.map((f) => f.name)).toEqual(['x.bin.001', 'x.bin.002', 'x.bin.003']); for (const run of [ok, big]) { const r = (await run('file-join', [parts[2], parts[0], parts[1]])).files[0]; expect(r.name).toBe('x.bin'); expect(Buffer.from(r.bytes).equals(Buffer.from(src.bytes))).toBe(true); } expect((await ok('file-join', [parts[0], parts[2]])).notes[0].level).toBe('warn'); });
  it('조각 크기가 달라도 줄과 칸이 갈라지지 않는다', () => { const src = '\ufeff'.slice(1) + 'a,"b\r\n""c""",d\r\n\r\n"",x,\r끝,"",z\n'; const want = [['a', 'b\r\n"c"', 'd'], ['', 'x', ''], ['끝', '', 'z']]; for (let k = 1; k < 12; k++) { const p = new CsvStream(','); const got: string[][] = []; for (let i = 0; i < src.length; i += k) got.push(...p.push(src.slice(i, i + k))); got.push(...p.push('', true)); expect(got).toEqual(want); } });
  it('닫히지 않은 따옴표를 알린다', () => { const p = new CsvStream(','); p.push('a,"b\nc'); expect(() => p.push('', true)).toThrow(); });
  it('CP949와 UTF-16도 나눠 읽는다', async () => { const a = await ok('csv-json', [fixture('people-cp949.csv')]); expect(txt((await big('csv-json', [fixture('people-cp949.csv')])).files[0])).toBe(txt(a.files[0])); const u = Buffer.from('\ufeff가,나\r\n1,2\r\n', 'utf16le'); const out: string[] = []; for await (const t of textChunks(ctxOf(1), slow(new Uint8Array(u), 1))) out.push(t); expect(out.join('')).toContain('가,나'); });
  it('구분 기호를 알아본다', () => { expect(guessDelimiter('a;b;c\n1;2;3')).toBe(';'); expect(guessDelimiter('a\tb\n1,5\t2')).toBe('\t'); });
  it('지문으로 겹침을 찾는다', () => { const s = new Seen(); let n = 0; for (let i = 0; i < 200_000; i++) if (s.add(`줄 ${i}`)) n++; expect(n).toBe(200_000); expect(s.add('줄 5')).toBe(false); });
  it('취소하면 멈추고 쓰던 것을 지운다', async () => { let aborted = 0; const io: FileIo = { open: memoryIo.open, sink: async () => ({ write: async () => { throw new DOMException('x', 'AbortError'); }, close: async () => { throw new Error(); }, abort: async () => { aborted++; } }) }; await expect(execTask(getTool, { toolId: 'zip-create', inputs: [asRef(fixture('notes.txt'))], options: { name: 'a', level: '6' }, label: '' }, { platform: 'cli', assets, io, settings: { pandoc: 'builtin', ocr: 'tesseract' } }, () => {}, new AbortController().signal)).rejects.toThrow(); expect(aborted).toBe(1); });
  it('한도를 넘으면 까닭을 알린다', async () => { const huge = { name: 'a.pdf', kind: 'pdf' as const, bytes: new Uint8Array(), ref: { type: 'blob' as const, blob: new Blob(), size: 5e9 } }; expect(sizeOf(huge)).toBe(5e9); await expect(execTask(getTool, { toolId: 'pdf-compress', inputs: [huge], options: {}, label: '' }, { platform: 'web', assets, settings: { pandoc: 'builtin', ocr: 'tesseract' } }, () => {}, new AbortController().signal)).rejects.toMatchObject({ code: 'too-large' }); void streamZip; });
});
