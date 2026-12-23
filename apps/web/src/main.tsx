import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MIME, type Exec, type FileItem } from '@jt/core';
import { App, createRunner, type AppPlatform, type Engines } from '@jt/ui';
import '@jt/ui/styles.css';

const base = new URL('engines/', document.baseURI).href;
const makeWorker = () => new Worker(new URL('../../../packages/ui/src/worker.ts', import.meta.url), { type: 'module' });
const exec: Exec = createRunner({ platform: 'web', settings: () => ({ pandoc: 'builtin', ocr: 'tesseract' }), base, versions: __ENGINES__, makeWorker });
function download(f: FileItem) { const a = document.createElement('a'); const u = URL.createObjectURL(f.ref?.type === 'blob' ? f.ref.blob : new Blob([f.bytes as BlobPart], { type: MIME[f.kind] })); a.href = u; a.download = f.name.split('/').pop()!; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60_000); }
const platform: AppPlatform = {
  kind: 'web', version: __VERSION__, macApp: 'download/',
  async save(files, bundle) {
    if (files.length === 1 && !files[0].attachments?.length) { download(files[0]); return { paths: [] }; }
    const r = await exec({ toolId: 'zip-create', inputs: files, options: { name: bundle, level: '6' }, label: bundle }, () => {}, new AbortController().signal); download(r.files[0]); return { paths: [] };
  },
};
// 엔진은 쓸 때 받는다. 여기서 미리 다 받아 두면 인터넷 없이도 모든 도구가 돈다.
const list = Object.entries(__ENGINES__).map(([f, e]) => ({ url: `${base}${f}?v=${e.v}`, size: e.size })); const offline = 'caches' in window && 'serviceWorker' in navigator && import.meta.env.PROD;
const engines: Engines = { makeWorker,
  base, versions: __ENGINES__,
  ...(offline ? {
    async cached() { const c = await caches.open('jt-engines'); let have = 0; for (const x of list) if (await c.match(x.url)) have++; return { have, total: list.length }; },
    async downloadAll(on) { await navigator.serviceWorker.ready; const c = await caches.open('jt-engines'); const SMALL = 20_000, total = list.reduce((n, x) => n + x.size, 0) + __PDFJS__.length * SMALL; let done = 0; for (const x of list) { if (!(await c.match(x.url))) await c.add(x.url); done += x.size; on(done, total); } 
      // 작은 파일이 200개라 하나씩 받으면 40초 가까이 걸린다. 응답은 끝까지 읽어야 다음 요청이 밀리지 않는다.
      const rest = [...__PDFJS__]; await Promise.all(Array.from({ length: 8 }, async () => { for (let p; (p = rest.shift()); ) { const r = await fetch(base + p); if (!r.ok) throw new Error(`HTTP ${r.status}`); await r.arrayBuffer(); done += SMALL; on(done, total); } }));
    },
  } : {}),
};
if (offline) void navigator.serviceWorker.register(new URL('sw.js', document.baseURI)).catch(() => {});
createRoot(document.getElementById('root')!).render(<StrictMode><App platform={platform} exec={exec} engines={engines} /></StrictMode>);
