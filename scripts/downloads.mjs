// release/의 DMG를 웹 배포에 싣는다. Cloudflare 정적 파일은 하나에 25MiB까지라 나눠 두고, apps/web/worker.ts가 받을 때 이어 붙인다.
import { createHash } from 'node:crypto'; import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'; import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), src = path.join(root, 'release'), out = path.join(root, 'apps/web/dist/download'), PART = 20 * 1024 * 1024;
const version = JSON.parse(readFileSync(path.join(root, 'apps/desktop/src-tauri/tauri.conf.json'), 'utf8')).version;
if (!existsSync(path.join(root, 'apps/web/dist/index.html'))) throw new Error('먼저 npm run build를 실행하세요.');
const files = [['arm', 'aarch64'], ['intel', 'x64']].map(([arch, tag]) => {
  const from = path.join(src, `Jisong Toolbox_${version}_${tag}.dmg`); if (!existsSync(from)) throw new Error(`${version} DMG가 없습니다 (${readdirSync(src).join(', ')}). docs/deploy.md대로 앱을 만들어 release/에 넣으세요.`);
  const b = readFileSync(from), name = `Jisong-Toolbox_${version}_${tag}.dmg`, sha256 = createHash('sha256').update(b).digest('hex'), parts = []; mkdirSync(out, { recursive: true });
  for (let i = 0; i * PART < b.length; i++) { const p = `${sha256.slice(0, 12)}.${i}.bin`; writeFileSync(path.join(out, p), b.subarray(i * PART, (i + 1) * PART)); parts.push(p); }
  return { arch, name, size: b.length, sha256, parts };
});
writeFileSync(path.join(out, 'index.json'), JSON.stringify({ version, files })); console.log(files.map((f) => `${f.name} ${(f.size / 1048576).toFixed(1)}MB, ${f.parts.length}조각`).join('\n'));
