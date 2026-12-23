// 성능 측정. 사례마다 따로 띄운 프로세스에서 돌려 시간과 최대 메모리를 잰다. 합성 자료만 쓴다.
// 쓰는 법: npm run bench -- [--out docs/audit/bench.json] [--only 이름]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { runJob, textFile, type FileItem, type Kind, type Options } from '@jt/core';
import { findTool } from '@jt/tools';
import { exec, fixture, root } from '../tests/env.ts';

const MB = 1048576; const bin = (n: number) => { const b = new Uint8Array(n); let s = 12345; for (let i = 0; i < n; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; b[i] = s >>> 24; } return b; };
const csv = (size: number) => { const rows = ['번호,이름,도시,값']; let n = 20; for (let i = 0; n < size; i++) { const r = `${i},사람${i % 5000},서울특별시,${(i * 7) % 1000}.5`; rows.push(r); n += Buffer.byteLength(r) + 1; } return rows.join('\n'); };
const prose = (paras: number) => `# 긴 원고\n\n${Array.from({ length: paras }, (_, i) => `${i % 20 === 0 ? `## ${i / 20 + 1}장\n\n` : ''}이 문단은 성능을 재려고 만든 글이다. ${i}번째 문단이며 **굵은 글**과 [링크](https://example.com/${i})가 들어 있다.`).join('\n\n')}\n`;
const f = (name: string, kind: Kind, bytes: Uint8Array): FileItem => ({ name, kind, bytes });
type Case = [string, () => FileItem[], Options?];
export const CASES: Record<string, Case> = {
  'pandoc 첫 실행 (짧은 글 → HTML)': ['md-to-html', () => [textFile('a.md', '# 가\n\n나', 'md')]],
  'typst 첫 실행 (짧은 글 → PDF)': ['md-to-pdf', () => [textFile('a.md', '# 가\n\n나', 'md')]],
  'Word → Markdown (작은 문서)': ['docx-to-md', () => [fixture('manuscript.docx')]],
  'Markdown → Word (문단 3,000개)': ['md-to-docx', () => [textFile('a.md', prose(3000), 'md')]],
  'Markdown → PDF (문단 3,000개)': ['md-to-pdf', () => [textFile('a.md', prose(3000), 'md')]],
  'PDF → PNG 150dpi (2쪽)': ['pdf-to-image', () => [fixture('manuscript.pdf')]],
  'OCR (스캔 1쪽)': ['pdf-ocr', () => [fixture('scan.pdf')]],
  '이미지 → WebP (0.5MB)': ['image-convert', () => [fixture('photo.png')]],
  'CSV → JSON 10MB': ['csv-json', () => [textFile('a.csv', csv(10 * MB), 'csv')]],
  'CSV → JSON 100MB': ['csv-json', () => [textFile('a.csv', csv(100 * MB), 'csv')]],
  '줄 중복 제거 100MB': ['dedupe-lines', () => [textFile('a.txt', csv(100 * MB), 'txt')]],
  'SHA-256 100MB': ['hash', () => [f('a.bin', 'other', bin(100 * MB))], { algo: 'SHA-256' }],
  'SHA-256 500MB': ['hash', () => [f('a.bin', 'other', bin(500 * MB))], { algo: 'SHA-256' }],
  'ZIP 만들기 100MB': ['zip-create', () => [f('a.bin', 'other', bin(100 * MB))]],
  '작은 글 1,000개 정리': ['text-normalize', () => Array.from({ length: 1000 }, (_, i) => textFile(`n/${i}.txt`, `ＡＢＣ ${i}\u200b`, 'txt'))],
};
const arg = (k: string) => { const i = process.argv.indexOf(k); return i < 0 ? undefined : process.argv[i + 1]; };
if (arg('--case')) {
  const [id, make, o] = CASES[arg('--case')!]; const input = make(); const def = findTool(id)!; const t = performance.now(); let r; let error = '';
  try { r = await runJob(def, input, o ?? {}, exec, { concurrency: 4 }); error = r.errors[0]?.message.ko ?? ''; } catch (e) { error = (e as Error).message; }
  console.log(JSON.stringify({ ms: Math.round(performance.now() - t), rssMB: Math.round(process.resourceUsage().maxRSS / 1024), inMB: +(input.reduce((n, x) => n + x.bytes.length, 0) / MB).toFixed(1), out: r?.files.length ?? 0, ...(error ? { error: error.slice(0, 160) } : {}) })); process.exit(0);
}
if (process.argv[1]?.endsWith('bench.ts')) {
  const only = arg('--only'); const res: Record<string, unknown> = {};
  for (const k of Object.keys(CASES).filter((x) => !only || x.includes(only))) { let line = ''; try { line = execFileSync(process.execPath, [...process.execArgv, import.meta.filename, '--case', k], { encoding: 'utf8', timeout: 120_000, stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n').at(-1)!; res[k] = JSON.parse(line); } catch (e) { res[k] = { error: /TIMEDOUT/.test(String(e)) ? '2분을 넘김' : '프로세스가 끝남 (메모리 부족 가능성)' }; } console.log(k, JSON.stringify(res[k])); }
  const out = arg('--out'); if (out) { const p = path.resolve(root, out); const old = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {}; writeFileSync(p, `${JSON.stringify({ ...old, ...res }, null, 2)}\n`); }
}
