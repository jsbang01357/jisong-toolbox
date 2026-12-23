// 이름과 저장소가 따로인 점검용 앱을 만들어, 실제 .app 안에서 모든 도구를 돌린다. --skip-build를 주면 만들어 둔 것을 쓰고, --intel을 주면 Intel판을 만든다.
import { execFileSync } from 'node:child_process'; import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import path from 'node:path';
const here = import.meta.dirname, target = path.join(here, 'src-tauri/target-check'), tmp = mkdtempSync(path.join(tmpdir(), 'jt-selftest-')), fx = path.join(tmp, 'fixtures'), log = path.join(tmp, 'log.txt'); const triple = process.argv.includes('--intel') ? 'x86_64-apple-darwin' : '';
try {
  const conf = path.join(tmp, 'check.json'); writeFileSync(conf, JSON.stringify({ productName: 'Toolbox Check', identifier: 'dev.jisong.toolbox.check', bundle: { fileAssociations: [] } }));
  if (!process.argv.includes('--skip-build')) execFileSync('npx', ['tauri', 'build', '--bundles', 'app', '-c', conf, ...(triple ? ['--target', triple] : []), '--', '--features', 'selftest'], { cwd: here, stdio: 'inherit', env: { ...process.env, CARGO_TARGET_DIR: target } });
  cpSync(path.join(here, '../../tests/fixtures'), fx, { recursive: true });
  for (const k of ['heic', 'gif', 'bmp', 'tiff']) execFileSync('/usr/bin/sips', ['-s', 'format', k, path.join(fx, 'photo.png'), '--out', path.join(fx, `p.${k}`)], { stdio: 'ignore' });
  // open으로 띄워 Finder에서 여는 것과 같은 길로 파일을 넘긴다
  execFileSync('/usr/bin/open', ['-n', '-W', '-a', path.join(target, triple, 'release/bundle/macos/Toolbox Check.app'), '--stdout', log, '--env', `JT_SELFTEST=${fx}`, '--env', `JT_SELFTEST_OUT=${path.join(tmp, 'out')}`, path.join(fx, 'manuscript.docx'), path.join(fx, 'p.heic')], { timeout: 180_000 });
  const out = readFileSync(log, 'utf8'); console.log(out); process.exitCode = out.includes('SELFTEST OK') ? 0 : 1;
} finally { rmSync(tmp, { recursive: true, force: true }); }
