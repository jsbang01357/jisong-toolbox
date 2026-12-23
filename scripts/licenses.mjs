// 앱에 실제로 들어가는 라이브러리, 엔진, 글꼴의 고지문을 모은다. 결과는 웹과 macOS 앱에 함께 들어간다.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'); const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const texts = (dir) => readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice|ofl)/i.test(f) && !/\.(js|ts|html)$/i.test(f)).map((f) => { try { return readFileSync(path.join(dir, f), 'utf8').trim(); } catch { return ''; } }).filter(Boolean);
const items = new Map();
// npm: 의존성을 따라가며 모은다
const find = (name, from) => { for (let d = from; ; d = path.dirname(d)) { const p = path.join(d, 'node_modules', name); if (existsSync(path.join(p, 'package.json'))) return p; if (d === root || d === '/') return; } };
// exceljs는 이미 묶인 브라우저판만 쓴다. Node판에서만 쓰는 의존성은 앱에 들어가지 않는다.
const SKIP = new Set(['unzipper', 'archiver', 'fast-csv', 'tmp']);
const walk = (name, from) => { if (SKIP.has(name)) return; const dir = find(name, from); if (!dir) return; const p = json(path.join(dir, 'package.json')); const id = `${p.name} ${p.version}`; if (items.has(id)) return; items.set(id, { license: typeof p.license === 'string' ? p.license : p.license?.type ?? p.licenses?.map((l) => l.type).join(' OR ') ?? '', url: (typeof p.repository === 'string' ? p.repository : p.repository?.url ?? p.homepage ?? '').replace(/^git\+/, ''), texts: texts(dir) }); for (const d of Object.keys(p.dependencies ?? {})) walk(d, dir); };
for (const d of Object.keys(json(path.join(root, 'package.json')).dependencies)) walk(d, root);
// Rust: 실제로 링크되는 것만 (빌드 도구 제외)
const meta = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', '--filter-platform', 'aarch64-apple-darwin', '--manifest-path', path.join(root, 'apps/desktop/src-tauri/Cargo.toml')], { maxBuffer: 1 << 28, encoding: 'utf8' }));
const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n])); const pk = new Map(meta.packages.map((p) => [p.id, p])); const seen = new Set();
const go = (id) => { if (seen.has(id)) return; seen.add(id); for (const d of nodes.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) go(d.pkg); }; go(meta.resolve.root);
for (const id of seen) { const p = pk.get(id); if (id !== meta.resolve.root) items.set(`${p.name} ${p.version} (Rust)`, { license: p.license ?? '', url: p.repository ?? '', texts: texts(path.dirname(p.manifest_path)) }); }
const missing = [...items].filter(([, v]) => !v.license && !v.texts.length).map(([k]) => k); if (missing.length) { console.error(`라이선스를 확인할 수 없는 것: ${missing.join(', ')}`); process.exit(1); }
const EXTRA = `지송 툴박스에 들어 있는 다른 사람의 저작물
Third-party software in Jisong Toolbox

엔진과 자료
-----------
Pandoc (pandoc.wasm)       GPL-2.0-or-later   https://github.com/jgm/pandoc  (소스 코드: 같은 주소의 해당 판 태그)
Typst (typst.wasm)         Apache-2.0         https://github.com/typst/typst , https://github.com/Myriad-Dreamin/typst.ts
Tesseract OCR              Apache-2.0         https://github.com/tesseract-ocr/tesseract
Tesseract 한국어·영어 모델   Apache-2.0         https://github.com/tesseract-ocr/tessdata_best
resvg                      MPL-2.0            https://github.com/thx/resvg-js
MozJPEG                    IJG, BSD-3-Clause, zlib   https://github.com/mozilla/mozjpeg
libwebp                    BSD-3-Clause       https://chromium.googlesource.com/webm/libwebp
libavif / libaom           BSD-2-Clause       https://github.com/AOMediaCodec/libavif , https://aomedia.googlesource.com/aom
OxiPNG                     MIT                https://github.com/shssoichiro/oxipng
Squoosh codecs             Apache-2.0         https://github.com/GoogleChromeLabs/squoosh
PDF.js, CMap, 표준 글꼴      Apache-2.0, BSD-3-Clause, OFL-1.1/GPL+FE(Liberation, Foxit)   https://github.com/mozilla/pdf.js

글꼴 (SIL Open Font License 1.1)
-------------------------------
Pretendard                 Copyright (c) 2021, Kil Hyung-jin (https://github.com/orioncactus/pretendard)
Noto Sans KR, Noto Serif KR   Copyright 2014-2022 Adobe (http://www.adobe.com/)
Nanum Gothic Coding        Copyright (c) 2010, NAVER Corporation (https://www.navercorp.com/)
STIX Two Math              Copyright 2001-2021 The STIX Fonts Project Authors (https://github.com/stipub/stixfonts)

This software is based in part on the work of the Independent JPEG Group.
`;
const bodies = new Map(); for (const [k, v] of items) for (const t of v.texts) bodies.set(t, [...(bodies.get(t) ?? []), k]);
const list = [...items].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}  —  ${v.license || '(아래 전문 참고)'}${v.url ? `  ${v.url}` : ''}`);
const common = ['GPL-2.0', 'OFL-1.1', 'Apache-2.0', 'MPL-2.0'].map((n) => `${'='.repeat(78)}\n${n}\n${'='.repeat(78)}\n${readFileSync(path.join(root, 'licenses', `${n}.txt`), 'utf8').trim()}`);
writeFileSync(path.join(root, 'apps/web/public/THIRD_PARTY_NOTICES.txt'), `${EXTRA}\n라이브러리 (${items.size}개)\n-----------\n${list.join('\n')}\n\n${common.join('\n\n')}\n\n${[...bodies].map(([t, ks]) => `${'='.repeat(78)}\n${ks.join(', ')}\n${'='.repeat(78)}\n${t}`).join('\n\n')}\n`);
const kinds = {}; for (const v of items.values()) kinds[v.license] = (kinds[v.license] ?? 0) + 1; console.log(items.size, '개', kinds);
