// 도구 정의에서 TOOL_MATRIX.md를 만든다. 손으로 고치지 않는다.
import { writeFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { t, type Kind, type Support } from '@jt/core';
import { CATEGORIES, PRESETS, TOOLS } from '@jt/tools';
const root = path.resolve(import.meta.dirname, '..'); const S: Record<Support, string> = { full: '✅', limited: '🔶', none: '❌' };
const tests = ['document', 'pdf', 'image', 'data', 'workflow', 'stream', 'pdfstudio', 'docstudio', 'prep', 'graphs', 'bookframe', 'medical', 'golden', 'security'].map((f) => readFileSync(path.join(root, `tests/integration/${f}.test.ts`), 'utf8')).join(); const e2e = readFileSync(path.join(root, 'tests/e2e/tools.spec.ts'), 'utf8');
const kinds = (l: Kind[] | 'any') => (l === 'any' ? '모든 파일' : l.length ? l.join(', ') : '입력란');
let out = `# 도구 현황\n\n\`npm run matrix\`로 만드는 파일이다. 도구 정의(\`packages/tools/src\`)를 고친 뒤 다시 만든다.\n\n- ✅ 모두 됨 · 🔶 제한이 있음 · ❌ 안 됨\n- 통합 시험은 Node에서 실제 파일을 변환해 내용을 확인하고, 화면 시험은 배포와 같은 보안 설정의 Chrome에서 돌린다. macOS 앱 시험은 실제 .app 안에서 모든 도구를 돌린다(방법은 [배포 안내](docs/deploy.md)).\n\n`;
let n = 0;
for (const c of CATEGORIES) {
  out += `## ${c.name.ko}\n\n| # | 도구 | id | 받는 것 | 엔진 | 웹 | macOS | CLI | 시험 |\n| --: | --- | --- | --- | --- | :-: | :-: | :-: | --- |\n`;
  for (const t of TOOLS.filter((x) => x.category === c.id)) { const i = new RegExp(`['"]${t.id}['"]`).test(tests), e = new RegExp(`(^|[\\s{,'"])${t.id}['"]?:`, 'm').test(e2e); out += `| ${++n} | ${t.name.ko} | \`${t.id}\` | ${kinds(t.accepts)}${t.textInput ? ' · 붙여넣기' : ''} | ${t.engine} | ${S[t.support.web]} | ${S[t.support.desktop]} | ${S[t.support.cli]} | ${[i && '통합', e && '화면', 'macOS'].filter(Boolean).join(' · ')} |\n`; if (!i || !e) console.warn(`시험이 없는 도구: ${t.id}`); }
  out += '\n';
}
out += `## 🔶인 까닭\n\n- **이미지 도구 (웹, CLI)**: PNG, JPEG, WebP, AVIF, SVG는 어디서나 같다. HEIC와 TIFF는 읽는 쪽이 지원해야 해서 macOS 앱과 Safari에서만 열린다. GIF와 BMP는 모든 브라우저와 앱에서 열리고 CLI에서는 안 된다.\n- **OCR (웹, CLI)**: Tesseract를 쓴다. macOS 앱은 더 정확한 Apple Vision을 쓰고, 원하면 Tesseract로 바꿀 수 있다.\n\n## 잃을 수 있는 것\n\n| 도구 | 설명 |\n| --- | --- |\n${TOOLS.filter((t) => t.notice).map((t) => `| ${t.name.ko} | ${t.notice!.ko} |`).join('\n')}\n\n## 준비된 워크플로우\n\n| 이름 | id | 단계 |\n| --- | --- | --- |\n${PRESETS.map((p) => `| ${t(p.name, 'ko')} | \`${p.id}\` | ${p.steps.map((s) => TOOLS.find((t) => t.id === s.tool)!.name.ko + ((s as { from?: string }).from === 'input' ? ' (처음 파일에서)' : '')).join(' → ')} |`).join('\n')}\n`;
writeFileSync(path.join(root, 'TOOL_MATRIX.md'), out); console.log(`도구 ${n}개`);
