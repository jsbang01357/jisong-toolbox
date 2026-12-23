import initTypst, { TypstCompilerBuilder, TypstFontResolverBuilder, type TypstCompiler } from '@myriaddreamin/typst-ts-web-compiler';
import { L, ToolError, type AssetLoader, type ToolContext } from '@jt/core';
import { once, wasm } from './load.ts';

export interface PdfLayout { paper: string; margin: number; fontSize: number; font: 'sans' | 'serif'; leading: number; pageNumbers: boolean; toc: boolean; numbering: boolean; lang: string; title: string; author: string; date: string; header: string; footer: string; columns: number; cover: boolean; justify: boolean; indent: boolean; subtitle: string; landscape: boolean }
const compiler = once(async (a: AssetLoader): Promise<TypstCompiler> => {
  await initTypst({ module_or_path: await wasm(a, 'typst.wasm') }); const b = new TypstCompilerBuilder();
  // 파일과 패키지 접근을 모두 막는다. 넘겨준 원고와 그림 말고는 읽을 수 없다.
  await b.set_access_model({}, () => undefined, () => false, (p: string) => p, () => { throw new Error('blocked'); });
  await b.set_package_registry({}, () => undefined); return b.build();
});
const HANJA = /[\u2e80-\u2fdf\u3005\u3007\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;
const RARE: [RegExp, string, string][] = [[/\p{Emoji_Presentation}/u, '이모지', 'emoji'], [/[\u0600-\u06ff]/, '아랍 문자', 'Arabic'], [/[\u0e00-\u0e7f]/, '태국 문자', 'Thai'], [/[\u0900-\u097f]/, '데바나가리', 'Devanagari'], [/[\u0590-\u05ff]/, '히브리 문자', 'Hebrew']];
const str = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ')}"`;

function preamble(o: PdfLayout, fonts: string[]): string {
  const family = `(${fonts.map((f) => `"${f}"`).join(', ')},)`;
  return `#let horizontalrule = align(center, block(above: 1.6em, below: 1.6em, line(length: 28%, stroke: .6pt + luma(150))))
#set document(title: ${str(o.title)}${o.author ? `, author: ${str(o.author)}` : ''}, date: none)
#set page(paper: ${str(o.paper)}, flipped: ${o.landscape}, margin: ${o.margin}mm, columns: ${o.columns}, numbering: ${o.pageNumbers ? '"1"' : 'none'}${o.header ? `, header: align(right, text(size: .82em, fill: luma(90))[#${str(o.header)}])` : ''}${o.footer ? `, footer: context [#set text(size: .82em, fill: luma(90))\n#grid(columns: (1fr, auto), [#${str(o.footer)}], ${o.pageNumbers ? '[#counter(page).display()]' : '[]'})]` : ''})
#set text(font: ${family}, size: ${o.fontSize}pt, lang: ${str(o.lang)}, fill: rgb("#1c2433"))
#set par(justify: ${o.justify}, first-line-indent: ${o.indent ? '(amount: 1em, all: true)' : '0pt'}, leading: ${(o.leading - 0.75).toFixed(2)}em, spacing: ${(o.leading - 0.45).toFixed(2)}em)
#set heading(numbering: ${o.numbering ? '"1.1"' : 'none'})
#show heading: set block(above: 1.7em, below: .85em)
#show heading.where(level: 1): set text(size: 1.05em)
#show heading.where(level: 2): set text(size: 1.02em)
#show math.equation: set text(font: ("STIX Two Math", ..${family}))
#show raw: set text(font: ("Nanum Gothic Coding", ..${family}), size: 1.02em)
#show raw.where(block: true): it => block(width: 100%, fill: rgb("#f5f7fb"), stroke: .5pt + rgb("#dfe5ef"), radius: 3pt, inset: 8pt, it)
#show link: set text(fill: rgb("#173fb9"))
#show quote.where(block: true): it => block(inset: (left: 1em), stroke: (left: 2pt + rgb("#cdd7e6")), it.body)
#set table(inset: 6pt, stroke: .5pt + rgb("#b9c4d6"), fill: (_, y) => if y == 0 { rgb("#f5f7fb") })
#set table.hline(stroke: none)
#show table: set par(justify: false)
#show figure.where(kind: table): set block(breakable: true)
#show figure.where(kind: table): set figure.caption(position: top)
#show figure.caption: set text(size: .9em, fill: luma(90))
${o.cover && o.title ? `#page(numbering: none, header: none, footer: none, columns: 1)[#v(30%)#align(center)[#text(2.4em, weight: "bold")[#${str(o.title)}]${o.subtitle ? `\n\n#text(1.3em, fill: luma(70))[#${str(o.subtitle)}]` : ''}${o.author ? `\n\n#v(3em)#text(1.15em)[#${str(o.author)}]` : ''}${o.date ? `\n\n#text(1em, fill: luma(90))[#${str(o.date)}]` : ''}]]\n#counter(page).update(1)` : o.title ? `#align(center)[#text(1.75em, weight: "bold")[#${str(o.title)}]${o.subtitle ? `\n\n#text(1.15em, fill: luma(70))[#${str(o.subtitle)}]` : ''}${o.author ? `\n\n#text(1.05em)[#${str(o.author)}]` : ''}${o.date ? `\n\n#text(.95em, fill: luma(90))[#${str(o.date)}]` : ''}]\n#v(1.6em)` : ''}
${o.toc ? '#outline(title: [' + (o.lang === 'ko' ? '차례' : 'Contents') + '], indent: auto)\n#pagebreak()' : ''}
`;
}

/** 본문에 쓰인 글자를 보고 필요한 글꼴만 고른다. */
function pickFonts(ctx: ToolContext, all: string, body: string, serif: boolean, sans: boolean): { need: string[]; names: string[] } {
  const need: string[] = [], names: string[] = []; if (serif) { need.push('NotoSerifKR-Regular.otf', 'NotoSerifKR-Bold.otf'); names.push('Noto Serif KR'); } if (sans) { need.push('Pretendard-Regular.otf', 'Pretendard-Bold.otf'); names.push('Pretendard'); }
  if (sans && HANJA.test(all)) { need.push('NotoSansKR-Regular.otf'); names.push('Noto Sans KR'); }
  if (/\$/.test(body)) need.push('STIXTwoMath-Regular.otf'); if (/`|#raw/.test(body)) need.push('NanumGothicCoding-Regular.ttf');
  const rare = RARE.filter(([re]) => re.test(all)); if (rare.length) ctx.note('warn', L(`내장 글꼴에 없는 글자가 있어 빈칸으로 나올 수 있습니다: ${rare.map((r) => r[1]).join(', ')}`, `Some characters are not in the bundled fonts and may be blank: ${rare.map((r) => r[2]).join(', ')}`)); return { need, names };
}
async function compile(ctx: ToolContext, main: string, need: string[], files: Map<string, Uint8Array>): Promise<Uint8Array> {
  const c = await compiler(ctx.assets); const fb = new TypstFontResolverBuilder(); for (const f of need) fb.add_raw_font(await ctx.assets.load(f));
  c.reset_shadow(); c.set_fonts(await fb.build()); for (const [n, b] of files) c.map_shadow(`/${n}`, b); c.add_source('/main.typ', main);
  let r: { result?: Uint8Array; diagnostics?: unknown }; try { r = c.compile('/main.typ', undefined, 'pdf', 1) as typeof r; } catch (e) { throw typstError(String((e as Error)?.message ?? e)); }
  if (!r?.result) throw typstError(JSON.stringify(r?.diagnostics ?? '')); return new Uint8Array(r.result);
}
/** Pandoc이 만든 Typst 본문을 PDF로 조판한다. */
export async function typstPdf(ctx: ToolContext, body: string, images: Map<string, Uint8Array>, o: PdfLayout): Promise<Uint8Array> {
  const f = pickFonts(ctx, body + o.title + o.header + o.footer, body, o.font === 'serif', o.font === 'sans'); return compile(ctx, preamble(o, f.names) + body, f.need, images);
}
/** 앱이 직접 만든 Typst 원고를 조판한다. text는 글꼴을 고르는 데 쓴다. */
export async function typstRaw(ctx: ToolContext, main: string, text: string, files: Map<string, Uint8Array>): Promise<Uint8Array> { const f = pickFonts(ctx, text, '', /Noto Serif KR/.test(main), true); return compile(ctx, main, f.need, files); }
function typstError(raw: string): ToolError {
  const m = /message: "((?:[^"\\]|\\.)*)"/.exec(raw)?.[1] ?? raw.slice(0, 200);
  if (/decode image/.test(m)) return new ToolError('image-damaged', L('문서에 든 그림 하나가 손상되어 PDF로 넣을 수 없습니다.', 'An image in the document is damaged and cannot be placed in the PDF.'));
  return new ToolError('typst', L(`PDF로 조판하지 못했습니다: ${m}`, `Could not typeset the PDF: ${m}`));
}
