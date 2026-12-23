import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { engines, pdfjsVersion, shared } from '../../scripts/vite.shared.ts';
/** 빌드에 나온 파일 목록을 서비스 워커에 적어 넣는다. */
const serviceWorker = (): Plugin => { const files: string[] = []; return { name: 'jt-sw', apply: 'build', writeBundle(_o, b) { files.push(...Object.keys(b)); }, closeBundle() { if (!files.length) return; const dist = path.join(import.meta.dirname, 'dist'); const list = ['./', 'icon.svg', 'manifest.webmanifest', ...files.filter((f) => f !== 'index.html')]; const id = createHash('sha256').update(list.join() + readFileSync(path.join(dist, 'index.html'), 'utf8')).update(Buffer.concat(readdirSync(path.join(dist, 'samples')).sort().map((f) => readFileSync(path.join(dist, 'samples', f))))).digest('hex').slice(0, 10); writeFileSync(path.join(dist, 'sw.js'), readFileSync(path.join(import.meta.dirname, 'src/sw.js'), 'utf8').replace('__BUILD__', JSON.stringify(id)).replace('__SHELL__', JSON.stringify(list)).replace('__ENGINE_URLS__', JSON.stringify(Object.entries(engines).map(([f, e]) => `engines/${f}?v=${e.v}`))).replace('__PDFJS__', JSON.stringify(pdfjsVersion))); } }; };
export default defineConfig({ root: import.meta.dirname, ...shared({ base: './', outDir: 'dist' }), plugins: [...(shared({ base: './', outDir: 'dist' }).plugins as Plugin[]), serviceWorker()] });
