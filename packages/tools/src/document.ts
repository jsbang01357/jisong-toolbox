import type { FileItem, Kind, OptionDef, Options, ToolDef } from '@jt/core';
import { convertDocument, META_KEYS, readDocMeta, writeDocMeta, type DocMeta, type DocOptions, type DocTarget } from '@jt/engines';
import { adv, ALL, b, bool, file, L, n, num, s, same, sel, suffix, text } from './helpers.ts';

export const COMPANIONS: Kind[] = ['png', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp', 'bib', 'csl'];
export const mdIn = sel('mdIn', L('마크다운 문법', 'Markdown flavour'), 'pandoc', [['pandoc', L('Pandoc (각주·인용·수식)', 'Pandoc (footnotes, citations, math)')], ['gfm', 'GitHub'], ['commonmark', 'CommonMark']], adv);
export const mdOut = sel('mdOut', L('출력 문법', 'Output flavour'), 'standard', [['standard', L('일반 (어디서나 읽힘)', 'Standard (reads anywhere)')], ['gfm', 'GitHub'], ['pandoc', L('Pandoc (서식 정보까지)', 'Pandoc (keeps attributes)')]], adv);
export const images = sel('images', L('그림', 'Images'), 'files', [['files', L('폴더로 따로 저장', 'Save to a folder')], ['embed', L('글 안에 넣기', 'Embed in the text')], ['drop', L('빼기', 'Leave out')]]);
export const track = sel('trackChanges', L('변경 내용 추적', 'Tracked changes'), 'accept', [['accept', L('모두 수락', 'Accept all')], ['reject', L('모두 거부', 'Reject all')], ['all', L('표시를 남김', 'Keep both')]], adv);
const toc = (d = false) => bool('toc', L('차례 넣기', 'Table of contents'), d); const numbering = bool('numbering', L('제목에 번호 붙이기', 'Number headings'), false, adv);
export const who = [text('title', L('제목 (비우면 문서에서)', 'Title (blank: from the document)'), adv), text('author', L('지은이', 'Author'), adv)];
export const reference = file('reference', L('서식 기준 Word 파일', 'Reference Word file for styles'), ['docx'], { ...adv, hint: L('이 파일의 제목·본문 스타일을 그대로 따릅니다.', 'Headings and body follow the styles in this file.') });
const page: OptionDef[] = [
  sel('paper', L('용지', 'Paper'), 'a4', [['a4', 'A4'], ['a5', 'A5'], ['iso-b5', 'B5'], ['us-letter', 'Letter']]), sel('font', L('글꼴', 'Typeface'), 'sans', [['sans', L('고딕 (Pretendard)', 'Sans (Pretendard)')], ['serif', L('명조 (Noto Serif KR)', 'Serif (Noto Serif KR)')]]),
  num('fontSize', L('글자 크기', 'Font size'), 10.5, 6, 24, { unit: 'pt', step: 0.5 }), num('margin', L('여백', 'Margin'), 25, 5, 60, { unit: 'mm', ...adv }), num('leading', L('줄 간격', 'Line spacing'), 1.7, 1.2, 2.6, { step: 0.1, unit: '×', ...adv }), bool('pageNumbers', L('쪽 번호', 'Page numbers'), true, adv),
];
const opts = (o: Options): DocOptions => ({ ...o, title: s(o, 'title') || undefined, author: s(o, 'author') || undefined }) as unknown as DocOptions;
const OPTIONS: Partial<Record<DocTarget, OptionDef[]>> = { docx: [toc(), numbering, ...who, reference], html: [toc(), bool('fragment', L('본문만 (html·head 태그 없이)', 'Body only (no html/head tags)'), false, adv), numbering, ...who], epub: [toc(true), file('cover', L('표지 그림', 'Cover image'), ['png', 'jpeg']), numbering, ...who], pdf: [...page, toc(), numbering, ...who], md: [images, mdOut], txt: [] };
const from: Partial<Record<Kind, OptionDef[]>> = { md: [mdIn], docx: [track] };
const LOSS = {
  docx: L('글과 구조는 옮기지만 글꼴·색·쪽 배치 같은 Word 서식은 빠집니다. 빠진 것은 변환 뒤 알려 드립니다.', 'Text and structure are kept, but Word styling such as fonts, colours and page layout is dropped. Anything lost is reported.'),
  html: L('스크립트, 양식, 레이아웃은 빠지고 본문만 옮깁니다. 인터넷에 있는 그림은 내려받지 않습니다.', 'Scripts, forms and layout are dropped. Remote images are not downloaded.'),
  epub: L('DRM이 걸린 책은 열 수 없습니다. 책의 디자인은 빠지고 글과 그림만 옮깁니다.', 'DRM-protected books cannot be opened. Book styling is dropped; text and images are kept.'),
};
function doc(from_: Kind, to: DocTarget, name: [string, string], desc: [string, string], extra: Partial<ToolDef> = {}): ToolDef {
  return { id: `${from_}-to-${to}`, category: 'document', name: L(...name), desc: L(...desc), accepts: [from_], companions: from_ === 'md' || from_ === 'html' ? COMPANIONS : undefined, mode: 'each', textInput: from_ === 'md' || from_ === 'html' ? from_ : undefined, options: [...OPTIONS[to]!, ...(from[from_] ?? [])], produces: () => [to as Kind], engine: to === 'pdf' ? 'Pandoc + Typst' : 'Pandoc', support: ALL, heavy: true, run: (ctx, [f], o) => convertDocument(ctx, f, to, opts(o)), ...extra };
}
const MD_SAMPLE = `---\ntitle: 짧은 원고\nauthor: 홍길동\n---\n\n# 첫째 장\n\n각주가 있는 문장이다.[^1] 수식은 $E = mc^2$처럼 쓴다.\n\n| 항목 | 값 |\n|:--|--:|\n| 가 | 1 |\n| 나 | 2 |\n\n- 첫째\n- 둘째\n\n[^1]: 각주 내용이다.\n`;
const TARGETS: DocTarget[] = ['md', 'docx', 'html', 'epub', 'pdf', 'txt'];

export const documentTools: ToolDef[] = [
  doc('docx', 'md', ['Word → Markdown', 'Word → Markdown'], ['Word 문서를 마크다운으로 바꾸고 그림을 따로 꺼냅니다.', 'Turn a Word document into Markdown and extract its images.'], { notice: LOSS.docx, keywords: 'docx md 워드 마크다운' }),
  doc('md', 'docx', ['Markdown → Word', 'Markdown → Word'], ['각주, 표, 수식을 살려 Word 문서로 만듭니다.', 'Create a Word document with footnotes, tables and math.'], { keywords: 'md docx 워드', sample: MD_SAMPLE }),
  doc('md', 'html', ['Markdown → HTML', 'Markdown → HTML'], ['그림까지 한 파일에 담은 웹 페이지로 만듭니다.', 'Create a single self-contained web page.'], { keywords: 'md 웹페이지', sample: MD_SAMPLE }),
  doc('html', 'md', ['HTML → Markdown', 'HTML → Markdown'], ['웹 페이지에서 본문을 꺼내 마크다운으로 바꿉니다.', 'Extract the content of a web page as Markdown.'], { notice: LOSS.html, keywords: 'html md', sample: '<h1>제목</h1><p>본문과 <a href="https://jisong.dev">링크</a></p><ul><li>하나</li><li>둘</li></ul>' }),
  doc('md', 'pdf', ['Markdown → PDF', 'Markdown → PDF'], ['한글 글꼴을 넣어 인쇄용 PDF로 조판합니다.', 'Typeset a print-ready PDF with Korean fonts embedded.'], { keywords: 'md pdf 인쇄 mdpdf', sample: MD_SAMPLE }),
  doc('md', 'epub', ['Markdown → EPUB', 'Markdown → EPUB'], ['원고를 전자책으로 만듭니다. 큰 제목마다 장이 나뉩니다.', 'Build an e-book. Each top-level heading starts a chapter.'], { keywords: 'md 전자책 ebook', sample: MD_SAMPLE }),
  doc('epub', 'md', ['EPUB → Markdown', 'EPUB → Markdown'], ['전자책의 글과 그림을 마크다운으로 꺼냅니다.', 'Extract text and images from an e-book.'], { notice: LOSS.epub, keywords: '전자책 ebook' }),
  doc('docx', 'html', ['Word → HTML', 'Word → HTML'], ['Word 문서를 깨끗한 웹 페이지로 바꿉니다.', 'Turn a Word document into a clean web page.'], { notice: LOSS.docx, keywords: '워드 웹' }),
  {
    id: 'doc-metadata', category: 'document', name: L('문서 메타데이터 편집', 'Edit document metadata'), desc: L('제목, 지은이, 주제어를 보고 고치거나 작성자 흔적을 지웁니다.', 'View and edit title, author and keywords, or remove authorship traces.'), keywords: '속성 작성자 저자 메타 개인정보 docx epub md', accepts: ['docx', 'epub', 'md'], mode: 'each', panel: 'metadata',
    options: [sel('action', L('할 일', 'Action'), 'view', [['view', L('보기만', 'View only')], ['edit', L('고치기', 'Edit')], ['clean', L('모두 지우기', 'Remove all')]]), ...META_KEYS.map((k) => text(k, { title: L('제목', 'Title'), author: L('지은이', 'Author'), subject: L('주제', 'Subject'), keywords: L('주제어', 'Keywords'), description: L('설명', 'Description'), language: L('언어', 'Language'), date: L('날짜', 'Date'), publisher: L('출판사', 'Publisher') }[k], { showIf: (o) => o.action === 'edit', placeholder: '—' }))],
    produces: (k, o) => (o.action === 'view' ? [] : same(k)), engine: 'fflate', support: ALL, notice: L('본문과 서식은 건드리지 않고 문서 정보만 바꿉니다. 고칠 때 빈칸은 원래 값을 그대로 둡니다.', 'Only the document information changes; body and formatting stay untouched. Blank fields keep their current value.'),
    async run(ctx, [f], o) {
      const now = readDocMeta(f); const rows = [...META_KEYS.map((k) => [k, now.meta[k]]), ...now.extra].filter(([, v]) => v); const view = { type: 'table' as const, columns: ['항목 · Field', '값 · Value'], rows, label: L(f.name, f.name) };
      if (o.action === 'view') { if (!rows.length) ctx.note('info', L('저장된 문서 정보가 없습니다.', 'No document information is stored.')); return { files: [], views: [view] }; }
      const clean = o.action === 'clean'; const next: Partial<DocMeta> = clean ? {} : Object.fromEntries(META_KEYS.filter((k) => s(o, k)).map((k) => [k, s(o, k)]));
      const bytes = writeDocMeta(f, next, clean); const out: FileItem = { name: suffix(f, clean ? '_clean' : '_edited', f.kind), kind: f.kind, bytes }; const after = readDocMeta(out);
      return { files: [out], views: [{ ...view, label: L('바뀐 뒤', 'After'), rows: [...META_KEYS.map((k) => [k, after.meta[k]]), ...after.extra].filter(([, v]) => v) }] };
    },
  },
  {
    id: 'doc-batch', category: 'document', name: L('문서 일괄 변환', 'Batch document conversion'), desc: L('섞여 있는 여러 문서를 한 형식으로 한꺼번에 바꿉니다.', 'Convert a mix of documents to one format at once.'), keywords: '대량 폴더 여러 batch folder', accepts: ['md', 'docx', 'html', 'epub', 'txt'], companions: COMPANIONS, mode: 'each', heavy: true,
    options: [sel('to', L('바꿀 형식', 'Output format'), 'md', TARGETS.map((x) => [x, x === 'txt' ? L('텍스트', 'Plain text') : x.toUpperCase()] as [string, string])), toc(), { ...images, showIf: (o: Options) => o.to === 'md' } as OptionDef, ...page.map((x) => ({ ...x, advanced: true, showIf: (o: Options) => o.to === 'pdf' }) as OptionDef), numbering, mdIn, track],
    produces: (_k, o) => [s(o, 'to') as Kind], engine: 'Pandoc + Typst', support: ALL, notice: L('원본과 같은 형식의 파일은 그대로 건너뜁니다.', 'Files already in the target format are skipped.'),
    async run(ctx, [f], o) { const to = s(o, 'to') as DocTarget; if (f.kind === to) { ctx.note('info', L('이미 같은 형식이라 건너뛰었습니다.', 'Skipped: already in this format.')); return { files: [f] }; } return convertDocument(ctx, f, to, { ...opts(o), toc: b(o, 'toc'), fontSize: n(o, 'fontSize'), margin: n(o, 'margin'), leading: n(o, 'leading') }); },
  },
];
export { suffix };
