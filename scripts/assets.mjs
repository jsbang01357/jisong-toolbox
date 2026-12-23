// 엔진 자산(WASM, OCR 모델, 글꼴)을 assets/engines에 모은다. 앱은 여기 있는 것만 쓰고 CDN에 접속하지 않는다.
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, stat, symlink, writeFile, lstat } from 'node:fs/promises';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import path from 'node:path';

const gz = promisify(gzip);
const root = path.resolve(import.meta.dirname, '..');
const nm = (p) => path.join(root, 'node_modules', p);
const out = path.join(root, 'assets/engines');
const exists = (p) => stat(p).then(() => true, () => false);
await mkdir(out, { recursive: true });

// 크거나 압축이 잘 되는 것은 .gz로 둔다. Cloudflare 정적 자산은 파일당 25MiB까지라 pandoc.wasm(62MB)은 그대로 올릴 수 없다.
const packed = {
  'pandoc.wasm': 'pandoc-wasm/src/pandoc.wasm',
  'typst.wasm': '@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm',
  'tesseract.wasm': 'tesseract.js-core/tesseract-core-simd-lstm.wasm',
  'resvg.wasm': '@resvg/resvg-wasm/index_bg.wasm',
  'mozjpeg_dec.wasm': '@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm',
  'mozjpeg_enc.wasm': '@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm',
  'webp_dec.wasm': '@jsquash/webp/codec/dec/webp_dec.wasm',
  'webp_enc.wasm': '@jsquash/webp/codec/enc/webp_enc_simd.wasm',
  'avif_dec.wasm': '@jsquash/avif/codec/dec/avif_dec.wasm',
  'avif_enc.wasm': '@jsquash/avif/codec/enc/avif_enc.wasm',
  'png.wasm': '@jsquash/png/codec/pkg/squoosh_png_bg.wasm',
  'oxipng.wasm': '@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm',
  'resize.wasm': '@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm',
  'Pretendard-Regular.otf': 'pretendard/dist/public/static/Pretendard-Regular.otf',
  'Pretendard-Bold.otf': 'pretendard/dist/public/static/Pretendard-Bold.otf',
};
// npm에 정적 OTF가 없는 글꼴은 원 저장소의 고정 태그에서 받고 해시로 확인한다. 모두 SIL OFL 1.1.
const RAW = 'https://raw.githubusercontent.com';
const fonts = {
  'STIXTwoMath-Regular.otf': [`${RAW}/stipub/stixfonts/v2.13b171/fonts/static_otf/STIXTwoMath-Regular.otf`, '3a5f3f26f40d5698b3c62dd085d48d6663696a3f80825aab8b553d5097518e8c'],
  'NotoSansKR-Regular.otf': [`${RAW}/notofonts/noto-cjk/Sans2.004/Sans/SubsetOTF/KR/NotoSansKR-Regular.otf`, '69975a0ac8472717870aefeab0a4d52739308d90856b9955313b2ad5e0148d68'],
  'NanumGothicCoding-Regular.ttf': [`${RAW}/google/fonts/main/ofl/nanumgothiccoding/NanumGothicCoding-Regular.ttf`, 'a3939976d382ec93c640c834380e56432523b38cce42e0f49514031f0236f026'],
  'NotoSerifKR-Regular.otf': [`${RAW}/notofonts/noto-cjk/Serif2.003/Serif/SubsetOTF/KR/NotoSerifKR-Regular.otf`, '5ea012e15cb7eacc1f680aee1703f3b164791b1443ea3e52b65080cca5d179cf'],
  'NotoSerifKR-Bold.otf': [`${RAW}/notofonts/noto-cjk/Serif2.003/Serif/SubsetOTF/KR/NotoSerifKR-Bold.otf`, '263408609ef416d597718ea91055379867d3e7086fa32f049996995d4e715e55'],
};

const pack = async (name, bytes) => { const z = await gz(bytes, { level: 9 }); await writeFile(path.join(out, `${name}.gz`), z); return z.length; };
await Promise.all([
  ...Object.entries(packed).map(async ([name, src]) => { if (!(await exists(path.join(out, `${name}.gz`)))) await pack(name, await readFile(nm(src))); }),
  ...Object.entries(fonts).map(async ([name, [url, sha]]) => {
    if (await exists(path.join(out, `${name}.gz`))) return;
    const res = await fetch(url); if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer()); const got = createHash('sha256').update(bytes).digest('hex');
    if (got !== sha) throw new Error(`${name}: 해시가 다릅니다 (${got})`);
    await pack(name, bytes);
  }),
  cp(nm('@tesseract.js-data/kor/4.0.0_best_int/kor.traineddata.gz'), path.join(out, 'kor.traineddata.gz')),
  cp(nm('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'), path.join(out, 'eng.traineddata.gz')),
  cp(nm('pdfjs-dist/cmaps'), path.join(out, 'pdfjs/cmaps'), { recursive: true }),
  cp(nm('pdfjs-dist/standard_fonts'), path.join(out, 'pdfjs/standard_fonts'), { recursive: true }),
  cp(nm('pdfjs-dist/wasm'), path.join(out, 'pdfjs/wasm'), { recursive: true }),
  cp(nm('pdfjs-dist/iccs'), path.join(out, 'pdfjs/iccs'), { recursive: true }),
]);
// 웹 앱의 public에서 같은 폴더를 가리키게 한다.
const link = path.join(root, 'apps/web/public/engines');
await mkdir(path.dirname(link), { recursive: true });
if (await lstat(link).then(() => true, () => false)) await rm(link, { recursive: true });
await symlink(path.relative(path.dirname(link), out), link);
console.log('assets/engines 준비 끝');
