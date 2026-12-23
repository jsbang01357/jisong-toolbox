import { describe, expect, it } from 'vitest';
import { readZip } from '@jt/engines';
import { nodeHost } from '@jt/engines/node.ts';
import { PDFDocument } from '@cantoo/pdf-lib';
import { fixture, koNotes, makeExec, ok, run, str, txt } from '../env.ts';

const has = (t: string, ...xs: string[]) => { for (const x of xs) expect(t).toContain(x); };
const zipText = (b: Uint8Array, name: string | RegExp) => { const { files } = readZip(b); const k = [...files.keys()].find((x) => (typeof name === 'string' ? x === name : name.test(x)))!; return new TextDecoder().decode(files.get(k)); };
const BODY = ['# 첫째 장: 구조', '**굵은 글**', '*기울임*', '~~취소선~~', '[링크](https://example.com/경로)', '漢字', '| 항목 | 수량 | 비고 |', '- [x] 끝낸 일', '> 인용문이다.', 'print("안녕 <세상>")', '[^1]: 첫 각주 내용.'];
const HTML = /<(figure|div|span|nav)\b/;

describe('DOCX', () => {
  it('Markdown으로 옮기면 구조가 모두 남는다', async () => {
    const r = await ok('docx-to-md', [fixture('manuscript.docx')]); const t = txt(r.files[0]);
    has(t, ...BODY, '![그림 설명](manuscript_images/image1.png)', '$E = mc^{2}$'); expect(t).not.toMatch(HTML);
    expect(r.files[0].attachments![0].bytes.length).toBeGreaterThan(1000); expect(r.notes.filter((n) => n.level === 'warn')).toEqual([]);
  });
  it('변경 추적은 골라서 반영하고, 옮길 수 없는 것은 알린다', async () => {
    const a = await ok('docx-to-md', [fixture('reviewed.docx')]); has(txt(a.files[0]), '추가된말'); expect(txt(a.files[0])).not.toContain('지운말'); expect(koNotes(a)).toMatch(/머리글[\s\S]*변경 내용/); expect(koNotes(a)).not.toContain('메모(댓글)');
    const b = await ok('docx-to-md', [fixture('reviewed.docx')], { trackChanges: 'reject' }); expect(txt(b.files[0])).not.toContain('추가된말');
  });
  it('그림을 문서 안에 넣거나 뺄 수 있다', async () => { expect(txt((await ok('docx-to-md', [fixture('manuscript.docx')], { images: 'embed' })).files[0])).toContain('data:image/png;base64,'); const d = await ok('docx-to-md', [fixture('manuscript.docx')], { images: 'drop' }); expect(d.files[0].attachments ?? []).toEqual([]); });
  it('HTML은 스스로 완결되고 스크립트가 없다', async () => { const t = txt((await ok('docx-to-html', [fixture('manuscript.docx')])).files[0]); has(t, '<h1', '<table', '<math', 'data:image/png'); expect(t).not.toMatch(/<script|src="http/); });
  it('손상된 파일을 알린다', async () => { const b = fixture('manuscript.docx').bytes.slice(0, 20000); const r = await run('docx-to-md', [{ name: 'x.docx', kind: 'docx', bytes: b }]); expect(r.files).toEqual([]); expect(r.errors[0].message.ko).not.toMatch(/undefined|\bat\b /); });
});
describe('Markdown', () => {
  it('Word: 제목 스타일, 표, 각주, 그림, 차례, 인용', async () => {
    const r = await ok('md-to-docx', [fixture('manuscript.md'), fixture('그림.png'), fixture('refs.bib')], { toc: true, title: '새 제목' }); const x = zipText(r.files[0].bytes, 'word/document.xml');
    has(x, 'w:val="Heading1"', '<w:tbl>', 'w:footnoteReference', '<m:oMath', 'TOC \\o', '새 제목', 'Kim'); expect([...readZip(r.files[0].bytes).files.keys()].some((k) => /media\/.+\.png/.test(k))).toBe(true); expect(zipText(r.files[0].bytes, 'word/footnotes.xml')).toContain('첫 각주');
  });
  it('참조 Word 문서의 서식을 쓴다', async () => { const ref = fixture('manuscript.docx'); const r = await ok('md-to-docx', [str('# 가', 'md')], { reference: ref }); expect(zipText(r.files[0].bytes, 'word/styles.xml').length).toBeGreaterThan(500); });
  it('없는 그림은 경고하고 계속한다', async () => { const r = await ok('md-to-docx', [str('![x](없음.png) 글', 'md')]); expect(koNotes(r)).toContain('없음.png'); });
  it('EPUB: 규격대로 mimetype이 먼저이고 표지가 들어간다', async () => {
    const r = await ok('md-to-epub', [fixture('manuscript.md'), fixture('그림.png'), fixture('refs.bib')], { cover: fixture('photo.png'), title: '책 제목' }); const b = r.files[0].bytes; expect(new TextDecoder().decode(b.subarray(30, 58))).toBe('mimetypeapplication/epub+zip'); expect(b[8]).toBe(0);
    has(zipText(b, /content\.opf$/), '책 제목', 'cover-image', '<dc:language>ko');
  });
  it('PDF: 글꼴이 들어가고 글자를 다시 꺼낼 수 있다', async () => {
    const r = await ok('md-to-pdf', [fixture('manuscript.md'), fixture('그림.png'), fixture('refs.bib')], { font: 'serif', paper: 'a5', toc: true }); const d = await PDFDocument.load(r.files[0].bytes); expect(d.getPage(0).getWidth()).toBeCloseTo(419.5, 0); expect(d.getTitle()).toBe('합성 원고');
    has((await ok('pdf-to-text', r.files)).files.map(txt).join(), '첫째 장: 구조', '漢字', '첫 각주 내용');
  });
  it('PDF: 참고문헌이 없는 @이름, 갈 곳 없는 링크, 겹친 이름표가 있어도 조판한다', async () => {
    const t = async (md: string, extra = [] as ReturnType<typeof fixture>[]) => txt((await ok('pdf-to-text', (await ok('md-to-pdf', [str(md, 'md'), ...extra])).files)).files[0]);
    has(await t('# 가 {#x}\n\n@홍길동 님께 [@kim2020]처럼 [여기](#없음), [저기](#x)'), '홍길동', 'kim2020', '여기', '저기'); has(await t('# 가 {#x}\n\n# 나 {#x}\n\n[저기](#x)'), '저기'); has(await t('[@kim2020; @none]', [fixture('refs.bib')]), 'Synthetic Study');
    has(await t('메일 a@b.kr, #해시태그, $5와 \\$, <tag>, `#set page()`, *a*_b_ \\\\ [x]{.y}'), 'a@b.kr', '#해시태그', '#set page()');
  });
  it('PDF 조판이 파일이나 인터넷을 읽지 못한다', async () => { const r = await run('md-to-pdf', [str('```{=typst}\n#read("/etc/passwd")\n```\n\n본문', 'md')]); const out = r.files.length ? txt((await ok('pdf-to-text', r.files)).files[0]) : ''; expect(out).not.toContain('root:'); });
  it('HTML: 원본의 스크립트를 뺀다', async () => { const t = txt((await ok('md-to-html', [str('# a\n\n<script>alert(1)</script>\n\n<b onclick="x()">b</b> [y](javascript:z)', 'md')])).files[0]); expect(t).not.toMatch(/<script|onclick|javascript:/); });
  it('외부 파일을 끌어오는 머리말은 무시한다', async () => { const r = await ok('md-to-html', [str('---\ntitle: 제목\nbibliography: /etc/passwd\ncss: https://evil.example/x.css\nheader-includes: "<script>1</script>"\n---\n\n본문', 'md')]); expect(txt(r.files[0])).not.toMatch(/evil|<script|root:/); });
});
describe('HTML·EPUB', () => {
  it('HTML → Markdown', async () => { const t = txt((await ok('html-to-md', [fixture('page.html')])).files[0]); has(t, '# 웹 문서', '[좋은 링크](https://example.com)', '| 가  | 나  |', 'a < b'); expect(t).not.toMatch(/javascript:|alert|onclick/); });
  it('EPUB → Markdown', async () => { const r = await ok('epub-to-md', [fixture('book.epub')]); const t = txt(r.files[0]); has(t, ...BODY.filter((x) => !x.includes('print')), '``` python', '![그림 설명](book_images/image1.png)'); expect(t).not.toMatch(HTML); expect(r.notes.filter((n) => n.level === 'warn')).toEqual([]); });
});
describe('메타데이터', () => {
  it.each(['manuscript.docx', 'book.epub', 'manuscript.md'])('%s 고치기', async (n) => {
    const r = await ok('doc-metadata', [fixture(n)], { action: 'edit', title: '바꾼 <제목> & 끝', author: '새 저자' }); const v = JSON.stringify((await ok('doc-metadata', r.files, { action: 'view' })).views); has(v, '바꾼 <제목> & 끝', '새 저자');
    if (n !== 'manuscript.md') expect(txt((await ok(n.endsWith('docx') ? 'docx-to-md' : 'epub-to-md', r.files)).files[0])).toContain('첫째 장');
  });
  it('지우면 편집자와 회사도 사라진다', async () => { const r = await ok('doc-metadata', [fixture('reviewed.docx')], { action: 'clean' }); const all = [...readZip(r.files[0].bytes).files].filter(([k]) => k.startsWith('docProps')).map(([, v]) => new TextDecoder().decode(v)).join(); expect(all).not.toMatch(/숨은|저자|Company>[^<]/); expect(r.files[0].name).not.toBe('reviewed.docx'); });
});
describe('일괄 변환', () => {
  it.each(['md', 'docx', 'html', 'epub', 'pdf', 'txt'])('여러 형식을 %s로', async (to) => {
    const r = await ok('doc-batch', ['manuscript.docx', 'book.epub', 'page.html', 'notes.txt'].map(fixture), { to }); expect(r.files).toHaveLength(4); expect(new Set(r.files.map((f) => f.name)).size).toBe(4); for (const f of r.files) { expect(f.kind).toBe(to); expect(f.bytes.length).toBeGreaterThan(20); }
  });
  it('하나가 실패해도 나머지는 끝낸다', async () => { const r = await run('doc-batch', [{ name: 'bad.docx', kind: 'docx', bytes: new Uint8Array([80, 75, 3, 4, 0, 0]) }, fixture('notes.txt')], { to: 'md' }); expect(r.files).toHaveLength(1); expect(r.errors[0].file).toBe('bad.docx'); });
});
const host = nodeHost();
describe.skipIf(!host)('설치된 Pandoc', () => {
  const native = makeExec({ pandoc: 'native' }, host);
  it.each([['docx-to-md', 'manuscript.docx'], ['epub-to-md', 'book.epub'], ['html-to-md', 'page.html']])('내장 엔진과 같은 본문을 낸다: %s', async (id, f) => { const a = await ok(id, [fixture(f)]), b = await ok(id, [fixture(f)], {}, native); expect(koNotes(b)).toMatch(/엔진: Pandoc \((?!내장)/); const norm = (t: string) => t.replace(/\s+/g, ' '); expect(norm(txt(b.files[0]))).toBe(norm(txt(a.files[0]))); });
  it('Word를 만든다', async () => { const r = await ok('md-to-docx', [fixture('manuscript.md'), fixture('그림.png'), fixture('refs.bib')], {}, native); expect([...readZip(r.files[0].bytes).files.keys()].some((k) => /media\//.test(k))).toBe(true); });
  it('설치된 것이 실패하면 자동일 때 내장으로 이어 간다', async () => { const e = makeExec({ pandoc: 'auto' }, { pandoc: async (q) => { if (new TextDecoder().decode(q.input) === 'ok') return new Uint8Array(); throw new Error('boom'); } }); expect(txt((await ok('html-to-md', [fixture('page.html')], {}, e)).files[0])).toContain('# 웹 문서'); });
});
