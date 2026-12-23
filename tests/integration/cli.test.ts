import { execFile, execFileSync } from 'node:child_process';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { root } from '../env.ts';

const jt = (args: string[], input: string) => new Promise<{ code: number; out: string; err: string }>((ok) => { const p = execFile(process.execPath, [path.join(root, 'apps/cli/dist/jt.mjs'), ...args], (e, out, err) => ok({ code: e ? Number(e.code) : 0, out, err })); p.stdin!.end(input); });
describe('명령줄', () => {
  beforeAll(() => { execFileSync(process.execPath, ['build.mjs'], { cwd: path.join(root, 'apps/cli') }); }, 30_000);
  it('끝나지 않는 정규표현식을 5초 뒤 멈춘다', async () => { const r = await jt(['run', 'regex-test', '-', '--set', 'pattern=(a+)+$'], `${'a'.repeat(40)}b`); expect(r.code).toBe(1); expect(r.err).toContain('5초 안에 끝나지 않아'); }, 15_000);
  it('보통 정규표현식과 틀린 패턴', async () => { const r = await jt(['run', 'regex-test', '-', '--json', '--set', 'pattern=\\d'], 'a1b2'); expect(r.code).toBe(0); expect(JSON.parse(r.out).errors).toEqual([]); const b = await jt(['run', 'regex-test', '-', '--set', 'pattern=('], 'a'); expect(b.code).toBe(1); expect(b.err).toContain('패턴이 올바르지'); });
});
