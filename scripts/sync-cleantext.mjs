// CleanText의 순수 함수만 복사한다. 원본 저장소는 읽기만 하고, 정한 커밋의 내용을 그대로 가져온다. 사용법: npm run sync:cleantext [-- 경로 [커밋]]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), src = path.resolve(process.argv[2] ?? path.join(root, '../cleantext')), rev = process.argv[3] ?? '4359fb0'; const out = path.join(root, 'packages/cleantext/src');
/** 첫 줄만 더한다. 원본은 타입 검사 기준이 달라 여기서는 검사하지 않는다. 해시는 이 줄을 뺀 원본의 것이다. */
const HEAD = '// @ts-nocheck CleanText에서 복사함. 직접 고치지 말고 npm run sync:cleantext를 쓴다.\n';
const git = (...a) => execFileSync('git', ['-C', src, ...a], { maxBuffer: 1 << 26 }); const commit = git('rev-parse', `${rev}^{commit}`).toString().trim(); const files = {}; await mkdir(out, { recursive: true });
for (const f of ['constants.ts', 'deidentifier.ts', 'excelExporter.ts', 'labParser.ts', 'textCleaner.ts']) { const b = git('show', `${commit}:src/core/${f}`); await writeFile(path.join(out, f), Buffer.concat([Buffer.from(HEAD), b])); files[f] = createHash('sha256').update(b).digest('hex'); }
await writeFile(path.join(out, 'upstream.json'), `${JSON.stringify({ project: 'cleantext', commit, files }, null, 2)}\n`); console.log(commit);
