import { build } from 'esbuild';
import { chmod, readFile } from 'node:fs/promises';
// 그림 처리용 네이티브 모듈(@napi-rs/canvas)만 node_modules에서 불러오고 나머지는 한 폴더로 묶는다.
await build({ entryPoints: { jt: 'src/main.ts', limited: 'src/limited.ts' }, outdir: 'dist', outExtension: { '.js': '.mjs' }, bundle: true, splitting: true, format: 'esm', platform: 'node', target: 'node22', minify: false, define: { JT_VERSION: JSON.stringify(JSON.parse(await readFile(`${import.meta.dirname}/package.json`, 'utf8')).version) }, external: ['@napi-rs/canvas', 'canvas'], conditions: ['node', 'import'], banner: { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);const __dirname=import.meta.dirname,__filename=import.meta.filename;" }, absWorkingDir: import.meta.dirname, logLevel: 'warning' });
await chmod(`${import.meta.dirname}/dist/jt.mjs`, 0o755);
