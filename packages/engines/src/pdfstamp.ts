// 쪽 위에 글과 그림을 얹는다. 글자는 Typst로 조판한 투명한 쪽을 겹쳐 한글 글꼴이 파일 안에 들어가게 한다.
import { degrees, PDFDocument, type PDFPage } from '@cantoo/pdf-lib';
import { L, type FileItem, type ToolContext } from '@jt/core';
import { decodeImage, encodeImage } from './image.ts';
import { angleOf, MM, shownSize, viewBox } from './pdfedit.ts';
import { typstRaw } from './typst.ts';

const q = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, '\\n')}"`;
const hex = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#444444');
/** 돌아간 쪽에서도 읽는 방향으로 바르게 놓이도록 겹친다. */
function lay(p: PDFPage, o: Parameters<PDFPage['drawPage']>[0]) { const b = viewBox(p), a = angleOf(p), [w, h] = shownSize(p); const [x, y] = a === 90 ? [b.x + b.w, b.y] : a === 180 ? [b.x + b.w, b.y + b.h] : a === 270 ? [b.x, b.y + b.h] : [b.x, b.y]; p.drawPage(o, { x, y, width: w, height: h, rotate: degrees(a) }); }
/** marks[i]는 pages[i]에 얹을 Typst 내용이다. 비어 있으면 그 쪽은 건너뛴다. */
export async function overlay(ctx: ToolContext, d: PDFDocument, pages: number[], marks: string[], opacity = 1) {
  const use = pages.map((p, i) => [p, marks[i]] as const).filter(([, m]) => m); if (!use.length) return; const src = use.map(([p, m]) => { const [w, h] = shownSize(d.getPage(p)); return `#page(width: ${w.toFixed(3)}pt, height: ${h.toFixed(3)}pt, margin: 0pt, fill: none)[${m}]`; }).join('\n'); void opacity;
  const o = await PDFDocument.load(await typstRaw(ctx, `#set text(lang: "ko")\n${src}`, use.map(([, m]) => m).join(''), new Map())); const em = await d.embedPages(o.getPages()); use.forEach(([p], i) => lay(d.getPage(p), em[i]));
}
export interface HeadFoot { hl: string; hc: string; hr: string; fl: string; fc: string; fr: string; size: number; margin: number; side: number; color: string; font: 'sans' | 'serif'; start: number; mirror: boolean }
export async function headFoot(ctx: ToolContext, d: PDFDocument, pages: number[], o: HeadFoot, title: string) {
  const total = pages.length + o.start - 1; const fill = (s: string, n: number) => s.replaceAll('{n}', String(n)).replaceAll('{total}', String(total)).replaceAll('{title}', title);
  const cell = (s: string, at: string, dx: string, dy: string, n: number) => (s.trim() ? `#place(${at}, dx: ${dx}, dy: ${dy})[#text(size: ${o.size}pt, fill: rgb("${hex(o.color)}"), font: ${o.font === 'serif' ? '"Noto Serif KR"' : '"Pretendard"'})[#${q(fill(s, n))}]]` : '');
  await overlay(ctx, d, pages, pages.map((_p, i) => { const n = i + o.start; const m = `${o.margin}mm`, sd = `${o.side}mm`; const flip = o.mirror && n % 2 === 0; const [hl, hr, fl, fr] = flip ? [o.hr, o.hl, o.fr, o.fl] : [o.hl, o.hr, o.fl, o.fr]; return cell(hl, 'top + left', sd, m, n) + cell(o.hc, 'top + center', '0pt', m, n) + cell(hr, 'top + right', `-${sd}`, m, n) + cell(fl, 'bottom + left', sd, `-${m}`, n) + cell(o.fc, 'bottom + center', '0pt', `-${m}`, n) + cell(fr, 'bottom + right', `-${sd}`, `-${m}`, n); }));
}
export interface Mark2 { text: string; image?: FileItem; opacity: number; size: number; angle: number; tile: boolean; color: string; position: string }
export async function watermark(ctx: ToolContext, d: PDFDocument, pages: number[], o: Mark2) {
  if (o.image) {
    const direct = o.image.kind === 'jpeg'; const img = direct ? await d.embedJpg(o.image.bytes).catch(async () => d.embedPng(await encodeImage(ctx, (await decodeImage(ctx, o.image!)).px, 'png'))) : await d.embedPng(await encodeImage(ctx, (await decodeImage(ctx, o.image)).px, 'png')); 
    for (const i of pages) { const p = d.getPage(i); const [W, H] = shownSize(p); const w = (W * o.size) / 100, h = (w * img.height) / img.width; const spots: [number, number][] = []; if (o.tile) for (let y = 0; y < H; y += h * 1.6) for (let x = 0; x < W; x += w * 1.4) spots.push([x, y]); else { const [v, k] = o.position.split('-'); const m = 12 * MM; spots.push([k === 'left' ? m : k === 'right' ? W - w - m : (W - w) / 2, v === 'top' ? H - h - m : v === 'bottom' ? m : (H - h) / 2]); }
      const b = viewBox(p), a = angleOf(p); for (const [u, v] of spots) { const [x, y] = a === 90 ? [b.x + b.w - v, b.y + u] : a === 180 ? [b.x + b.w - u, b.y + b.h - v] : a === 270 ? [b.x + v, b.y + b.h - u] : [b.x + u, b.y + v]; p.drawImage(img, { x, y, width: w, height: h, opacity: o.opacity / 100, rotate: degrees(a) }); } } return;
  }
  const t = `text(size: ${o.size}pt, weight: "bold", font: "Pretendard", fill: rgb("${hex(o.color)}").transparentize(${100 - o.opacity}%))[#${q(o.text)}]`; const rot = `rotate(${-o.angle}deg, ${t})`; const step = Math.max(80, o.size * o.text.length * 0.9);
  const one = o.tile ? `#place(top + left)[#block(width: 100%, height: 100%, clip: true)[#for y in range(0, 40) { for x in range(0, 30) { place(top + left, dx: x * ${step.toFixed(0)}pt - calc.rem(y, 2) * ${(step / 2).toFixed(0)}pt, dy: y * ${(o.size * 4).toFixed(0)}pt)[#${rot}] } }]]` : (() => { const [v, k] = o.position.split('-'); return `#place(${v === 'top' ? 'top' : v === 'bottom' ? 'bottom' : 'horizon'} + ${k ?? 'center'}, dx: ${k === 'left' ? '12mm' : k === 'right' ? '-12mm' : '0pt'}, dy: ${v === 'top' ? '12mm' : v === 'bottom' ? '-12mm' : '0pt'})[#${rot}]`; })();
  if (o.tile && pages.length > 200) ctx.note('info', L('쪽이 많아 조금 걸릴 수 있습니다.', 'This may take a while for many pages.')); await overlay(ctx, d, pages, pages.map(() => one));
}
/** 자리에 글을 쓴다. 자리는 보이는 쪽의 비율 좌표(왼쪽 위가 0)다. */
export async function writeText(ctx: ToolContext, d: PDFDocument, list: { page: number; x: number; y: number; w: number; text: string; size: number; color: string }[]) { const pages = [...new Set(list.map((t) => t.page))]; await overlay(ctx, d, pages, pages.map((p) => { const [W, H] = shownSize(d.getPage(p)); return list.filter((t) => t.page === p).map((t) => `#place(top + left, dx: ${(t.x * W).toFixed(2)}pt, dy: ${(t.y * H).toFixed(2)}pt)[#block(width: ${Math.max(20, t.w * W).toFixed(2)}pt)[#set par(leading: .55em)\n#text(size: ${t.size}pt, font: "Pretendard", fill: rgb("${hex(t.color)}"))[#${q(t.text)}]]]`).join(''); })); }
