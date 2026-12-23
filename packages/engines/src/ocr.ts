import TesseractCore from 'tesseract.js-core/tesseract-core-simd-lstm.js';
import { fail, L, ToolError, type ToolContext } from '@jt/core';
import { once, wasm } from './load.ts';
import { encodeImage, flattenAlpha, resize, type Pixels } from './image.ts';

const engine = once(async (a) => {
  const mod = await wasm(a, 'tesseract.wasm'); const M = await (TesseractCore as any)({ instantiateWasm: (imports: WebAssembly.Imports, done: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) => { WebAssembly.instantiate(mod, imports).then((i) => done(i, mod)); return {}; }, TesseractProgress: () => {}, print: () => {}, printErr: () => {} });
  return { M, api: undefined as any, langs: '', loaded: new Set<string>() };
});
/** Apple 엔진이 안 되는 것을 확인한 작업. 쪽마다 다시 시도하지 않고 한 번만 알린다. */
const broken = new WeakSet<ToolContext>();
export interface OcrResult { text: string; confidence: number; engine: 'tesseract' | 'vision' }
export async function ocr(ctx: ToolContext, px: Pixels, langs: string[]): Promise<OcrResult> {
  px = flattenAlpha(px); const small = Math.min(px.width, px.height); if (small < 900 && px.width * px.height < 4_000_000) { const k = Math.min(3, 1200 / small); px = await resize(ctx, px, px.width * k, px.height * k); } // 글자 높이가 30px쯤 될 때 가장 잘 읽는다
  const png = await encodeImage(ctx, px, 'png');
  if (ctx.host?.ocr && ctx.settings.ocr !== 'tesseract' && !broken.has(ctx)) { try { const r = await ctx.host.ocr(png, langs); return { ...r, text: r.text.normalize('NFC'), engine: 'vision' }; } catch (e) { if (ctx.settings.ocr === 'native') throw new ToolError('vision', L('이 Mac에서는 Apple 글자 인식을 쓸 수 없습니다. 설정에서 자동이나 Tesseract로 바꿔 주세요.', 'Apple text recognition does not work on this Mac. Choose Automatic or Tesseract in Settings.'), e); broken.add(ctx); ctx.note('info', L('Apple 글자 인식을 쓸 수 없어 Tesseract로 읽었습니다.', 'Apple text recognition was unavailable, so Tesseract was used.')); } }
  const e = await engine(ctx.assets); const { M } = e;
  for (const l of langs) if (!e.loaded.has(l)) { M.FS.writeFile(`/${l}.traineddata`, await ctx.assets.load(`${l}.traineddata`)); e.loaded.add(l); }
  const key = langs.join('+'); if (e.langs !== key) { e.api?.End(); e.api = new M.TessBaseAPI(); if (e.api.Init('/', key, 1) !== 0) fail('ocr', '글자 인식 엔진을 시작하지 못했습니다.', 'Could not start the OCR engine.'); e.langs = key; e.api.SetVariable('preserve_interword_spaces', '1'); }
  M.FS.writeFile('/input', png); if (e.api.SetImageFile(1, 0) === 1) fail('ocr', '그림을 읽지 못했습니다.', 'Could not read the image.'); e.api.Recognize(null);
  const text = String(e.api.GetUTF8Text()).normalize('NFC'); const confidence = e.api.MeanTextConf(); e.api.Clear(); M.FS.unlink('/input'); return { text: tidy(text), confidence, engine: 'tesseract' };
}
const tidy = (t: string) => t.replace(/[ \t]+$/gm, '').replace(/ {2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
export const OCR_LANGS = L('한국어 + 영어', 'Korean + English');
