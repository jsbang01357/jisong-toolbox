// 앱 껍데기는 설치할 때, 엔진은 처음 쓸 때 보관한다. 사용자의 파일은 여기를 지나가지 않는다.
const BUILD = __BUILD__, SHELL = __SHELL__, ENGINES = __ENGINE_URLS__, PDFJS = __PDFJS__;
const APP = `jt-app-${BUILD}`, ENG = 'jt-engines', PDF = `jt-pdfjs-${PDFJS}`; const abs = (p) => new URL(p, self.registration.scope).href;
self.addEventListener('install', (e) => e.waitUntil(caches.open(APP).then((c) => c.addAll(SHELL.map((p) => new Request(abs(p), { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  // 바로 앞 판은 남긴다. 열려 있던 창이 예전 조각 파일을 뒤늦게 부를 수 있다.
  const apps = (await caches.keys()).filter((k) => k.startsWith('jt-app-') && k !== APP); await Promise.all(apps.slice(0, -1).map((k) => caches.delete(k)));
  await Promise.all((await caches.keys()).filter((k) => k.startsWith('jt-pdfjs-') && k !== PDF).map((k) => caches.delete(k)));
  const eng = await caches.open(ENG), keep = new Set(ENGINES.map(abs)); await Promise.all((await eng.keys()).filter((r) => !keep.has(r.url)).map((r) => eng.delete(r))); await self.clients.claim();
})()));
const first = async (name, req) => { const c = await caches.open(name); const hit = await c.match(req); if (hit) return hit; const res = await fetch(req); if (res.ok && res.status === 200) await c.put(req, res.clone()).catch(() => {}); return res; };
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return; const p = u.href.slice(self.registration.scope.length);
  if (p.startsWith('engines/pdfjs/')) return e.respondWith(first(PDF, e.request)); if (p.startsWith('engines/')) return e.respondWith(first(ENG, e.request));
  if (p.startsWith('samples/')) return e.respondWith(first(APP, e.request)); if (e.request.mode === 'navigate') return e.respondWith(fetch(e.request).catch(async () => (await caches.match(abs('./'))) ?? Response.error()));
  if (p.startsWith('assets/') || SHELL.includes(p)) e.respondWith(caches.match(e.request).then((h) => h ?? fetch(e.request)));
});
