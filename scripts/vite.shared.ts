// 웹과 데스크톱이 함께 쓰는 Vite 설정.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin, UserConfig } from 'vite';

export const root = path.resolve(import.meta.dirname, '..'); const dir = path.join(root, 'assets/engines');
if (!existsSync(path.join(dir, 'pandoc.wasm.gz'))) throw new Error('엔진 파일이 없습니다. 먼저 npm run assets를 실행하세요.');
const hash = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex').slice(0, 10);
export const engines = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.gz')).map((f) => { const b = readFileSync(path.join(dir, f)); return [f, { v: hash(b), size: b.length }]; }));
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
export const pdfjs = walk(path.join(dir, 'pdfjs')).map((p) => path.relative(dir, p)); export const pdfjsVersion = hash(pdfjs.join() + readFileSync(path.join(root, 'node_modules/pdfjs-dist/package.json'), 'utf8'));
export const version = (JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string }).version;
/** jSquash 등이 기본 경로로 부르는 WASM은 쓰지 않는다. 같은 파일이 두 번 들어가지 않게 뺀다. */
const noDuplicateWasm = (): Plugin => ({ name: 'no-duplicate-wasm', enforce: 'pre', transform(code, id) { if (!/node_modules/.test(id) || !code.includes('.wasm')) return; const out = code.replace(/new URL\(\s*(["'])[^"']+\.wasm\1\s*,\s*import\.meta\.url\s*\)(\.href)?/g, '""'); return out === code ? undefined : { code: out, map: null }; } });
/** Typst가 자리표시 함수를 문자열로 만드는 곳을 정해진 함수로 바꾼다. 덕분에 CSP에서 unsafe-eval을 열지 않아도 된다. */
const typstWithoutEval = (): Plugin => ({ name: 'typst-without-eval', enforce: 'pre', transform(code, id) {
  if (!id.includes('typst_ts_web_compiler.mjs')) return; const out = code.replace(/new Function\((?=getStringFromWasm0)/g, '__fixed('); if (out === code) throw new Error('Typst 접착 코드가 바뀌었습니다. scripts/vite.shared.ts의 typstWithoutEval을 확인하세요.');
  return { code: `function __fixed(...a) { const b = a.at(-1); if (b === 'return 0') return () => 0; if (b === 'return true') return () => true; if (a.length === 2 && b === 'return ' + a[0]) return (x) => x; return () => { throw new Error('blocked'); }; }\n${out}`, map: null };
} });
// 변환 라이브러리는 작업자에서만 돈다. 화면 쪽 묶음에서는 이름만 있는 빈 모듈로 바꿔 첫 화면을 가볍게 한다. 새 이름을 쓰면 빌드가 MISSING_EXPORT로 알려 준다.
const HEAVY = ['@cantoo/pdf-lib', 'sanitize-html', 'marked', 'diff', 'papaparse', 'yaml', 'exifr', 'hash-wasm', 'qrcode', 'fflate', '@bjorn3/browser_wasi_shim', '@resvg/resvg-wasm']; const HEAVY_PATH = /^(@jsquash\/|@myriaddreamin\/|tesseract\.js-core|pdfjs-dist|exceljs)/;
const names: Record<string, string[]> = Object.fromEntries(await Promise.all(HEAVY.map(async (p) => [p, Object.keys(await import(p))])));
const workerOnly = (): Plugin => ({
  name: 'worker-only', enforce: 'pre',
  resolveId(id) { return HEAVY.includes(id) || HEAVY_PATH.test(id) ? `\0stub:${id}` : undefined; },
  load(id) { if (!id.startsWith('\0stub:')) return; const n = (names[id.slice(6)] ?? ['initResize', 'optimise', 'TypstCompilerBuilder', 'TypstFontResolverBuilder']).filter((k) => k !== 'default' && /^[A-Za-z_$][\w$]*$/.test(k)); return `class Stub { constructor() {} }\nexport default Stub;\n${n.length ? `export { ${n.map((k) => `Stub as ${k}`).join(', ')} };` : ''}`; },
});
export const shared = (o: { base: string; outDir: string }): UserConfig => ({
  base: o.base, publicDir: path.join(root, 'apps/web/public'), plugins: [workerOnly(), react()],
  define: { __ENGINES__: JSON.stringify(engines), __VERSION__: JSON.stringify(version), __PDFJS__: JSON.stringify(pdfjs) },
  worker: { format: 'es', plugins: () => [noDuplicateWasm(), typstWithoutEval()] },
  build: { target: ['chrome120', 'safari17', 'firefox121'], outDir: o.outDir, emptyOutDir: true, copyPublicDir: true, chunkSizeWarningLimit: 3000, sourcemap: false },
  server: { fs: { allow: [root] } }, preview: { port: 4180 },
});
