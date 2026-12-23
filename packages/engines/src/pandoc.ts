import { File, OpenFile, PreopenDirectory, WASI, ConsoleStdout, type Inode } from '@bjorn3/browser_wasi_shim';
import { fail, L, ToolError, type ToolContext } from '@jt/core';
import { toBuffer, wasm } from './load.ts';

/** 실행 환경과 상관없는 변환 요청. 옵션 이름은 pandoc의 defaults 파일과 같다. */
export interface PandocRequest {
  from: string; to: string; input: Uint8Array;
  flags?: Record<string, string | number | boolean>;
  /** 옵션 이름 → 파일 */
  files?: Record<string, { name: string; bytes: Uint8Array }>;
}
export interface PandocAdapter { name: 'wasm' | 'native'; convert(req: PandocRequest): Promise<{ output: Uint8Array; warnings: string[] }> }

const LISTS = new Set(['bibliography']);
class WasmPandoc implements PandocAdapter {
  name = 'wasm' as const;
  private inst?: Promise<{ ex: any; fs: Map<string, Inode> }>;
  constructor(private ctx: ToolContext) {}
  private boot() {
    return (this.inst ??= wasm(this.ctx.assets, 'pandoc.wasm').then(async (mod) => {
      const args = ['pandoc.wasm', '+RTS', '-H64m', '-RTS']; const root = new PreopenDirectory('/', new Map()); const enc = new TextEncoder();
      const quiet = () => ConsoleStdout.lineBuffered(() => {}); // 문서 내용이 콘솔에 남지 않게 버린다
      const wasi = new WASI(args, [], [new OpenFile(new File([])), quiet(), quiet(), root], { debug: false });
      const inst = await WebAssembly.instantiate(mod, { wasi_snapshot_preview1: wasi.wasiImport }); const ex = inst.exports as any;
      wasi.initialize(inst as any); ex.__wasm_call_ctors();
      const view = () => new DataView(ex.memory.buffer);
      const argv = ex.malloc(4 * (args.length + 1));
      args.forEach((a, i) => { const b = enc.encode(`${a}\0`); const p = ex.malloc(b.length); new Uint8Array(ex.memory.buffer).set(b, p); view().setUint32(argv + 4 * i, p, true); });
      view().setUint32(argv + 4 * args.length, 0, true);
      const pc = ex.malloc(4), pv = ex.malloc(4); view().setUint32(pc, args.length, true); view().setUint32(pv, argv, true);
      ex.hs_init_with_rtsopts(pc, pv);
      return { ex, fs: root.dir.contents as Map<string, Inode> };
    }).catch((e) => { this.inst = undefined; throw e; }));
  }
  async convert(req: PandocRequest) {
    const { ex, fs } = await this.boot(); const out = new File([]), err = new File([]), warn = new File([]);
    fs.clear(); fs.set('stdin', new File([])); fs.set('stdout', new File([])); fs.set('stderr', err); fs.set('warnings', warn); fs.set('output', out);
    fs.set('input', new File(toBuffer(req.input), { readonly: true }));
    const o: Record<string, unknown> = { ...req.flags, from: req.from, to: req.to, 'input-files': ['input'], 'output-file': 'output' };
    if (o['html-math-method']) o['html-math-method'] = { method: o['html-math-method'] };
    for (const [k, f] of Object.entries(req.files ?? {})) { fs.set(`f_${f.name}`, new File(toBuffer(f.bytes), { readonly: true })); o[k] = LISTS.has(k) ? [`f_${f.name}`] : `f_${f.name}`; }
    const json = new TextEncoder().encode(JSON.stringify(o)); const p = ex.malloc(json.length); new Uint8Array(ex.memory.buffer).set(json, p);
    try { ex.convert(p, json.length); }
    catch (e) { this.inst = undefined; throw pandocError(new TextDecoder().decode(err.data) || (e as Error).message); } // 한 번 멈춘 인스턴스는 다시 쓰지 않는다
    const text = new TextDecoder().decode(err.data).trim();
    const written = fs.get('output') as File;
    if (!written.data.length && (text || !out.data.length) && req.to !== 'markdown') { if (text) throw pandocError(text); }
    let warnings: string[] = [];
    try { warnings = (JSON.parse(new TextDecoder().decode(warn.data) || '[]') as { verbosity: string; pretty: string }[]).filter((w) => w.verbosity !== 'INFO').map((w) => w.pretty); } catch { /* 경고가 없을 때 */ }
    fs.clear();
    return { output: new Uint8Array(written.data), warnings };
  }
}
class NativePandoc implements PandocAdapter {
  name = 'native' as const;
  constructor(private run: NonNullable<NonNullable<ToolContext['host']>['pandoc']>) {}
  async convert(req: PandocRequest) { return { output: await this.run({ from: req.from, to: req.to, input: req.input, flags: req.flags ?? {}, files: req.files ?? {} }), warnings: [] }; }
}
function pandocError(msg: string): ToolError {
  const m = msg.trim().split('\n')[0].slice(0, 300);
  if (/memory|heap/i.test(msg)) return new ToolError('memory', L('문서가 너무 커서 메모리가 부족합니다. 나눠서 변환하거나 데스크톱 앱의 설치된 Pandoc을 써 주세요.', 'The document is too large for the available memory. Split it, or use an installed Pandoc in the desktop app.'));
  if (/couldn't unpack|not enough bytes|zip archive|Did not find end of central/i.test(msg)) return new ToolError('damaged', L('문서 파일이 손상되어 읽을 수 없습니다.', 'The document is damaged and cannot be read.'));
  return new ToolError('pandoc', L(`문서를 변환하지 못했습니다: ${m}`, `Could not convert the document: ${m}`));
}

let shared: WasmPandoc | undefined; let nativeOk: boolean | undefined;
/** 설정이 auto이고 설치된 Pandoc이 있으면 그것을, 아니면 내장 WASM을 쓴다. 웹은 항상 WASM이다. */
export async function pandoc(ctx: ToolContext): Promise<PandocAdapter> {
  const builtin = () => (shared ??= new WasmPandoc(ctx));
  const run = ctx.host?.pandoc;
  if (ctx.settings.pandoc === 'builtin' || !run) {
    if (ctx.settings.pandoc === 'native') fail('no-pandoc', '설치된 Pandoc을 찾지 못했습니다. 설정에서 내장 엔진을 골라 주세요.', 'No installed Pandoc was found. Choose the built-in engine in Settings.');
    return builtin();
  }
  if (nativeOk === undefined) { try { await run({ from: 'markdown', to: 'plain', input: new TextEncoder().encode('ok'), flags: {}, files: {} }); nativeOk = true; } catch { nativeOk = false; } }
  if (!nativeOk) { if (ctx.settings.pandoc === 'native') fail('no-pandoc', '설치된 Pandoc(3.8 이상)을 실행하지 못했습니다.', 'Could not run an installed Pandoc (3.8 or later).'); return builtin(); }
  const native = new NativePandoc(run);
  if (ctx.settings.pandoc === 'native') return native;
  // 자동일 때는 설치된 판이 이 문서에서 실패해도 내장 엔진으로 한 번 더 해 본다. 문서 자체의 문제라면 내장 엔진이 이유를 알려 준다.
  const auto: PandocAdapter = { name: 'native', convert: (req) => native.convert(req).catch(() => { ctx.signal.throwIfAborted(); auto.name = 'wasm'; return builtin().convert(req); }) };
  return auto;
}
