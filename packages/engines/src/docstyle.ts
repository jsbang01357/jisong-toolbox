// 문서 서식 묶음. 같은 이름으로 PDF(Typst)와 Word(서식 기준 파일) 양쪽에 쓴다.
import { zipSync } from 'fflate';
import { type ToolContext } from '@jt/core';
import type { DocOptions } from './docs.ts';
import { pandoc } from './pandoc.ts';
import { readZip } from './zip.ts';

interface Look { pdf: DocOptions; word: { body: string; head: string; size: number; line: number; margin: number; indent?: boolean; color: string; sizes: [number, number, number]; page?: [number, number] } }
export const STYLES = {
  report: { pdf: { font: 'sans', fontSize: 10.5, leading: 1.65, margin: 25, toc: true, titlePage: true, numbering: true, pageNumbers: true, captions: true }, word: { body: '맑은 고딕', head: '맑은 고딕', size: 10.5, line: 1.5, margin: 25, color: '1B3A6B', sizes: [18, 14, 12] } },
  paper: { pdf: { font: 'serif', fontSize: 9.5, leading: 1.55, margin: 20, columns: 2, numbering: true, pageNumbers: true, captions: true }, word: { body: '바탕', head: '맑은 고딕', size: 10, line: 1.6, margin: 25, indent: true, color: '000000', sizes: [14, 12, 11] } },
  minutes: { pdf: { font: 'sans', fontSize: 10, leading: 1.55, margin: 20, pageNumbers: true }, word: { body: '맑은 고딕', head: '맑은 고딕', size: 10, line: 1.35, margin: 20, color: '222222', sizes: [15, 12, 11] } },
  technical: { pdf: { font: 'sans', fontSize: 10, leading: 1.6, margin: 22, toc: true, numbering: true, pageNumbers: true, captions: true }, word: { body: '맑은 고딕', head: '맑은 고딕', size: 10, line: 1.4, margin: 22, color: '1D5B4F', sizes: [17, 13.5, 11.5] } },
  proposal: { pdf: { font: 'serif', fontSize: 10.5, leading: 1.7, margin: 25, toc: true, titlePage: true, numbering: true, pageNumbers: true, captions: true }, word: { body: '바탕', head: '맑은 고딕', size: 11, line: 1.6, margin: 25, color: '000000', sizes: [16, 13, 11.5] } },
  manuscript: { pdf: { font: 'serif', fontSize: 10.5, leading: 1.85, margin: 22, paper: 'a5', indent: true, pageNumbers: true, titlePage: true }, word: { body: '바탕', head: '바탕', size: 11, line: 1.8, margin: 30, indent: true, color: '000000', sizes: [18, 14, 12] } },
} satisfies Record<string, Look>;
export type StyleId = keyof typeof STYLES;

const enc = new TextEncoder(), dec = new TextDecoder(); const half = (pt: number) => String(Math.round(pt * 2)); const twip = (mm: number) => String(Math.round((mm / 25.4) * 1440));
const fonts = (f: string) => `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:eastAsia="${f}" w:cs="${f}"/>`;
const made = new Map<string, Uint8Array>();
/** Pandoc의 기본 Word 서식에 글꼴, 간격, 여백, 쪽 번호를 입혀 서식 기준 파일을 만든다. */
export async function referenceDocx(ctx: ToolContext, id: StyleId): Promise<Uint8Array> {
  const had = made.get(id); if (had) return had; const w: Look['word'] = STYLES[id].word; const pd = await pandoc({ ...ctx, settings: { ...ctx.settings, pandoc: 'builtin' } }); const { output } = await pd.convert({ from: 'markdown', to: 'docx', input: enc.encode('x\n'), flags: { standalone: true } }); const files = Object.fromEntries(readZip(output).files);
  let st = dec.decode(files['word/styles.xml']); const block = (sid: string, fn: (s: string) => string) => { st = st.replace(new RegExp(`<w:style [^>]*w:styleId="${sid}"[\\s\\S]*?</w:style>`), fn); };
  const line = `w:line="${Math.round(w.line * 240)}" w:lineRule="auto"`;
  st = st.replace(/<w:rFonts [^>]*Theme[^>]*\/>/g, '').replace(/(<w:rPrDefault>\s*<w:rPr>)/, `$1${fonts(w.body)}`).replace(/<w:sz w:val="24"\s*\/>\s*<w:szCs w:val="24"\s*\/>/, `<w:sz w:val="${half(w.size)}"/><w:szCs w:val="${half(w.size)}"/>`).replace(/w:eastAsia="zh-CN"/, 'w:eastAsia="ko-KR"').replace(/(<w:pPrDefault>\s*<w:pPr>)\s*<w:spacing [^>]*\/>/, `$1<w:spacing w:after="0" ${line}/>`);
  block('BodyText', (s) => s.replace(/<w:pPr>[\s\S]*?<\/w:pPr>/, `<w:pPr><w:spacing w:before="0" w:after="${w.indent ? 0 : 120}"/>${w.indent ? `<w:ind w:firstLineChars="100" w:firstLine="${half(w.size * 10)}"/>` : ''}<w:jc w:val="both"/></w:pPr>`)); block('Compact', (s) => s.replace(/<w:pPr>[\s\S]*?<\/w:pPr>/, '<w:pPr><w:spacing w:before="20" w:after="20" w:line="264" w:lineRule="auto"/><w:ind w:firstLineChars="0" w:firstLine="0"/><w:jc w:val="left"/></w:pPr>'));
  w.sizes.forEach((z, i) => block(`Heading${i + 1}`, (s) => s.replace(/<w:rPr>[\s\S]*?<\/w:rPr>/, `<w:rPr>${fonts(w.head)}<w:b/><w:color w:val="${w.color}"/><w:sz w:val="${half(z)}"/><w:szCs w:val="${half(z)}"/></w:rPr>`).replace(/<w:spacing [^>]*\/>/, `<w:spacing w:before="${[480, 320, 240][i]}" w:after="${[180, 120, 80][i]}"/>`)));
  block('Title', (s) => s.replace(/<w:rPr>[\s\S]*?<\/w:rPr>/, `<w:rPr>${fonts(w.head)}<w:b/><w:sz w:val="${half(w.sizes[0] + 6)}"/><w:szCs w:val="${half(w.sizes[0] + 6)}"/></w:rPr>`));
  files['word/styles.xml'] = enc.encode(st);
  files['word/footer1.xml'] = enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>');
  files['word/_rels/document.xml.rels'] = enc.encode(dec.decode(files['word/_rels/document.xml.rels']).replace('</Relationships>', '<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Id="rIdJtFooter" Target="footer1.xml"/></Relationships>'));
  files['[Content_Types].xml'] = enc.encode(dec.decode(files['[Content_Types].xml']).replace('</Types>', '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>'));
  const m = twip(w.margin); const [pw, ph] = w.page ?? [210, 297]; files['word/document.xml'] = enc.encode(dec.decode(files['word/document.xml']).replace(/<w:sectPr>[\s\S]*?<\/w:sectPr>/, `<w:sectPr><w:footerReference xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" w:type="default" r:id="rIdJtFooter"/><w:pgSz w:w="${twip(pw)}" w:h="${twip(ph)}"/><w:pgMar w:top="${m}" w:right="${m}" w:bottom="${m}" w:left="${m}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>`));
  const out = zipSync(files, { level: 6 }); made.set(id, out); return out;
}
