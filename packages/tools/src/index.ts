import { L, ToolError, type Category, type L10n, type ToolDef } from '@jt/core';
import { dataTools } from './data.ts'; import { devTools } from './dev.ts'; import { documentTools } from './document.ts'; import { docStudioTools } from './docstudio.ts'; import { imageTools } from './image.ts'; import { pdfTools } from './pdf.ts';
import { medicalTools } from './medical.ts'; import { pdfStudioTools } from './pdfstudio.ts'; import { prepTools } from './prep.ts'; import { textTools } from './text.ts';
export * from './presets.ts'; export * from './graphs.ts';

export const TOOLS: ToolDef[] = [...documentTools, ...docStudioTools, ...pdfTools, ...pdfStudioTools, ...imageTools, ...textTools, ...dataTools, ...devTools, ...prepTools, ...medicalTools];
const byId = new Map(TOOLS.map((x) => [x.id, x]));
export const findTool = (id: string): ToolDef | undefined => byId.get(id);
export const getTool = (id: string): ToolDef => byId.get(id) ?? (() => { throw new ToolError('unknown-tool', L(`없는 도구입니다: ${id}`, `Unknown tool: ${id}`)); })();
export const CATEGORIES: { id: Category; name: L10n }[] = [{ id: 'document', name: L('문서 변환', 'Documents') }, { id: 'pdf', name: L('PDF', 'PDF') }, { id: 'image', name: L('이미지', 'Images') }, { id: 'text', name: L('텍스트', 'Text') }, { id: 'data', name: L('데이터', 'Data') }, { id: 'dev', name: L('파일·개발', 'Files and dev') }, { id: 'prep', name: L('AI 자료 준비', 'AI preparation') }, { id: 'medical', name: L('의료 텍스트', 'Clinical text') }];
/** 띄어 쓴 낱말이 모두 들어 있는 도구. 이름에 맞는 것이 먼저 나온다. */
/** 첫 검색어는 그 도구의 다른 이름으로 본다. ‘합치기’라고 치면 이름이 ‘PDF 병합’인 도구가 먼저 나온다. */
export function searchTools(q: string, list = TOOLS): ToolDef[] {
  const words = q.toLowerCase().normalize('NFC').split(/\s+/).filter(Boolean); if (!words.length) return list;
  const score = (d: ToolDef) => { const alias = (d.keywords ?? '').toLowerCase().split(' ')[0], name = `${d.name.ko} ${d.name.en}`.toLowerCase(), all = `${name} ${d.desc.ko} ${d.desc.en} ${d.keywords ?? ''} ${d.id}`.toLowerCase(); return words.every((w) => all.includes(w)) ? words.reduce((k, w) => k + (name.startsWith(w) || alias === w ? 4 : name.includes(w) ? 3 : (d.keywords ?? '').toLowerCase().includes(w) ? 2 : 1), 0) : 0; };
  return list.map((d) => [d, score(d)] as const).filter(([, k]) => k).sort((x, y) => y[1] - x[1]).map(([d]) => d);
}
export * from './templates.ts';
export * from './samples.ts';
