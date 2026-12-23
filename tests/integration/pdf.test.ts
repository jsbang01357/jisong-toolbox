import { PDFDocument, PDFName } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import { fixture, koNotes, makeExec, ok, run, str, txt } from '../env.ts';
const open = (b: Uint8Array) => PDFDocument.load(b, { updateMetadata: false }); const pdf = () => fixture('manuscript.pdf');
const pages = async (b: Uint8Array) => (await open(b)).getPageCount();
const big = async (n: number) => { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([200 + i, 300]); return { name: 'n.pdf', kind: 'pdf' as const, bytes: new Uint8Array(await d.save()) }; };

describe('PDF', () => {
  it('병합', async () => { const r = await ok('pdf-merge', [pdf(), fixture('scan.pdf')], { name: '합본' }); expect(r.files[0].name).toBe('합본.pdf'); expect(await pages(r.files[0].bytes)).toBe(3); });
  it('분할', async () => { const f = await big(5); expect((await ok('pdf-split', [f], { size: 2 })).files.length).toBe(3); const r = await ok('pdf-split', [f], { by: 'ranges', ranges: '1-2; 4' }); expect(await Promise.all(r.files.map((x) => pages(x.bytes)))).toEqual([2, 1]); });
  it('회전과 추출', async () => {
    const r = await ok('pdf-rotate', [pdf()], { angle: '90', pages: '2' }); const d = await open(r.files[0].bytes); expect([0, 1].map((i) => d.getPage(i).getRotation().angle)).toEqual([0, 90]);
    const w = async (o: object) => { const x = await open((await ok('pdf-extract', [await big(5)], o as never)).files[0].bytes); return x.getPages().map((p) => p.getWidth() - 199); }; expect(await w({ pages: '3,1' })).toEqual([3, 1]); expect(await w({ pages: '2-4', invert: true })).toEqual([1, 5]); expect((await run('pdf-extract', [pdf()], { pages: '9' })).errors[0].message.ko).toContain('없는 쪽');
  });
  it('압축해도 글자는 그대로다', async () => {
    const src = (await ok('image-to-pdf', [fixture('photo.png')])).files[0]; const r = await ok('pdf-compress', [src], { level: 'strong' }); expect(r.files[0].bytes.length).toBeLessThan(src.bytes.length * 0.7);
    const t = await ok('pdf-compress', [pdf()]); expect(txt((await ok('pdf-to-text', t.files)).files[0])).toContain('첫째 장: 구조');
  });
  it('이미지로', async () => { const r = await ok('pdf-to-image', [pdf()], { format: 'jpeg', dpi: 72, pages: '1' }); expect(r.files).toHaveLength(1); expect(r.files[0].bytes[0]).toBe(0xff); });
  it('텍스트 추출, 스캔본이면 OCR을 권한다', async () => { const r = await ok('pdf-to-text', [pdf()], { format: 'md' }); expect(txt(r.files[0])).toMatch(/# 첫째 장: 구조[\s\S]*漢字/); const s = await run('pdf-to-text', [fixture('scan.pdf')]); expect(koNotes(s) + s.errors.map((e) => e.message.ko)).toContain('OCR'); });
  it('OCR: Apple 엔진이 안 되면 자동은 한 번 알리고 넘어가고, 고정은 이유를 말한다', async () => {
    let calls = 0; const host = { ocr: async () => { calls++; throw new Error('CRImageReaderError'); } }; const a = await run('pdf-ocr', [fixture('scan.pdf')], {}, makeExec({ ocr: 'auto' }, host));
    expect(txt(a.files[0])).toContain('환자는 어제부터 기침이 있었다.'); expect(a.notes.filter((n) => /Tesseract로 읽었습니다/.test(n.message.ko))).toHaveLength(1); expect(calls).toBe(1);
    const b = await run('pdf-ocr', [fixture('scan.pdf')], {}, makeExec({ ocr: 'native' }, host)); expect(b.errors[0].code).toBe('vision');
  }, 60_000);
  it('OCR: 한국어와 영어', async () => { for (const n of ['scan.pdf', 'scan.jpg']) { const t = txt((await ok('pdf-ocr', [fixture(n)])).files[0]); expect(t).toContain('환자는 어제부터 기침이 있었다.'); expect(t).toContain('The quick brown fox jumps over the lazy dog.'); expect(t).toContain('12345'); } });
  it('메타데이터, 스크립트, 첨부를 지운다', async () => {
    const d = await open(pdf().bytes); d.setTitle('비밀 제목'); d.setAuthor('비밀 저자'); d.addJavaScript('x', 'app.alert(1)'); await d.attach(new Uint8Array([1, 2]), 'a.bin'); const src = { name: 'm.pdf', kind: 'pdf' as const, bytes: new Uint8Array(await d.save({ useObjectStreams: false })) };
    const r = await ok('pdf-clean-metadata', [src], { attachments: true }); const x = await open(r.files[0].bytes); expect([x.getTitle(), x.getAuthor(), x.getProducer(), x.getCreator()].filter(Boolean)).toEqual([]); expect(x.catalog.get(PDFName.of('Metadata'))).toBeUndefined(); expect(x.catalog.get(PDFName.of('Names'))).toBeUndefined();
    const raw = new TextDecoder('latin1').decode(new Uint8Array(await x.save({ useObjectStreams: false }))); expect(raw).not.toMatch(/app\.alert|JavaScript|EmbeddedFile/);
  });
  it('이미지 → PDF', async () => { const r = await ok('image-to-pdf', [fixture('photo-gps.jpg'), fixture('logo-alpha.png'), fixture('icon.svg')]); const d = await open(r.files[0].bytes); expect(d.getPageCount()).toBe(3); expect(new TextDecoder('latin1').decode(r.files[0].bytes)).not.toContain('TestPhone'); });
  it('PDF가 아닌 파일과 암호 걸린 파일을 설명한다', async () => {
    expect((await run('pdf-merge', [pdf(), { name: 'x.pdf', kind: 'pdf', bytes: str('%PDF-1.7 broken').bytes }])).errors).toHaveLength(1);
    const d = await PDFDocument.create(); d.addPage(); d.encrypt({ userPassword: 'x', ownerPassword: 'y' }); const r = await run('pdf-rotate', [{ name: 'l.pdf', kind: 'pdf', bytes: new Uint8Array(await d.save()) }]); expect(r.errors[0].message.ko).toContain('암호');
  });
});
