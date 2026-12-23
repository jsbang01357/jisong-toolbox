// 큰 파일 측정. 만들어 둔 jt를 실제 파일로 돌리고 시간과 최대 메모리를 잰다. 합성 자료는 끝나면 지운다.
// 쓰는 법: npm run build && npm run bench:large -- [--max 1024] [--out docs/audit/large.json]
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, mkdirSync, mkdtempSync, openSync, readdirSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), jt = path.join(root, 'apps/cli/dist/jt.mjs'); const arg = (k: string) => { const i = process.argv.indexOf(k); return i < 0 ? undefined : process.argv[i + 1]; }; const max = Number(arg('--max') ?? 1024); const dir = mkdtempSync(path.join(tmpdir(), 'jt-bench-')); const MB = 1048576; const res: Record<string, unknown> = {};
const fill = (name: string, mb: number, part: (i: number) => Buffer) => { const p = path.join(dir, name); const f = openSync(p, 'w'); let n = 0; for (let i = 0; n < mb * MB; i++) n += writeSync(f, part(i)); closeSync(f); return p; };
const noise = Buffer.alloc(4 * MB); for (let i = 0, s = 12345; i < noise.length; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; noise[i] = s >>> 24; }
const rows = (i: number) => Buffer.from(`${i ? '' : '번호,이름,도시,값\n'}${Array.from({ length: 20000 }, (_, k) => `${i * 20000 + k},사람${k % 5000},서울특별시,${(k * 7) % 1000}.5`).join('\n')}\n`);
const go = (name: string, args: string[], inputs: string[]) => { const out = path.join(dir, `o${Object.keys(res).length}`); mkdirSync(out); const t = performance.now(); const r = spawnSync('/usr/bin/time', ['-l', process.execPath, jt, 'run', ...args, ...inputs, '-o', out, '--json'], { encoding: 'utf8', maxBuffer: 1 << 28, cwd: dir }); const rss = Math.round(Number(/(\d+)\s+maximum resident/.exec(r.stderr)?.[1] ?? 0) / MB); const size = (p: string): number => readdirSync(p, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(p, e.name)) : statSync(path.join(p, e.name)).size), 0); res[name] = { ms: Math.round(performance.now() - t), rssMB: rss, exit: r.status, outMB: +(size(out) / MB).toFixed(1), ...(r.status ? { error: r.stderr.split('\n')[0].slice(0, 200) } : {}) }; console.log(name, JSON.stringify(res[name])); rmSync(out, { recursive: true, force: true }); };
try {
  for (const mb of [10, 100, 500, 1024].filter((x) => x <= max)) {
    const b = fill('a.bin', mb, (i) => { noise.writeUInt32LE(i, 0); return noise; }); go(`SHA-256 ${mb}MB`, ['hash'], [b]); go(`ZIP 만들기 ${mb}MB`, ['zip-create'], [b]); go(`파일 나누기 ${mb}MB`, ['file-split', '--set', 'size=100'], [b]); rmSync(b);
    const c = fill('a.csv', mb, rows); go(`CSV → JSON ${mb}MB`, ['csv-json'], [c]); go(`CSV → TSV ${mb}MB`, ['tsv-csv'], [c]); if (mb <= 500) go(`줄 중복 제거 ${mb}MB`, ['dedupe-lines'], [c]);
    if (mb === 500) { const p = spawn(process.execPath, [jt, 'run', 'csv-json', c, '-o', path.join(dir, 'x')], { stdio: 'ignore' }); await new Promise((r) => setTimeout(r, 2500)); const t = performance.now(); p.kill('SIGINT'); const code = await new Promise((r) => p.once('exit', r)); res['취소 (500MB CSV를 바꾸는 중)'] = { ms: Math.round(performance.now() - t), exit: code }; console.log('취소', JSON.stringify(res['취소 (500MB CSV를 바꾸는 중)'])); }
    rmSync(c);
  }
  const many = path.join(dir, 'many'); mkdirSync(many); for (let i = 0; i < 10000; i++) { if (i % 1000 === 0) mkdirSync(path.join(many, `${i / 1000}`)); writeFileSync(path.join(many, `${Math.floor(i / 1000)}`, `${i}.txt`), `ＡＢＣ ${i}\u200b\n`); }
  go('작은 글 1,000개 정리', ['text-normalize'], [path.join(many, '0')]); go('파일 10,000개 목록', ['file-list'], [many]);
} finally { rmSync(dir, { recursive: true, force: true }); }
const o = arg('--out'); if (o) writeFileSync(path.resolve(root, o), `${JSON.stringify(res, null, 2)}\n`);
