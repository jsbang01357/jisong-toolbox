import type { ViewAsk } from './worker.ts';
import { say } from './i18n.tsx';

export interface OpenPdf { id: number; pages: [number, number][]; marks: { title: string; level: number; page?: number }[] }
export interface Hit { page: number; x: number; y: number; w: number; h: number }
interface Job { key: string; rank: number; ask: ViewAsk; move?: Transferable[]; ok: (v: any) => void; no: (e: Error) => void }
type Ask<T extends ViewAsk['op']> = Extract<ViewAsk, { op: T }>;

/** PDF 쪽을 그리는 작업자. 한 번에 하나씩 그리고, 지금 보는 쪽을 미리보기보다 먼저 그린다. */
export class PdfViewer {
  private w?: Worker; private ids = 0; private calls = 0; private now?: Job; private wait: Job[] = []; private kept = new Map<string, ImageBitmap>();
  constructor(private make: () => Worker, private base: string) {}
  private worker(): Worker {
    if (this.w) return this.w; const w = (this.w = this.make());
    w.onmessage = ({ data }) => { if (data.type !== 'view') return; const j = this.now; this.now = undefined; if (data.ok) j?.ok(data.value); else j?.no(Object.assign(new Error(say(data.value.message.ko, data.value.message.en)), { code: data.value.code })); this.pump(); };
    w.onerror = (e) => { e.preventDefault?.(); const all = [this.now, ...this.wait]; this.now = undefined; this.wait = []; this.w = undefined; all.forEach((j) => j?.no(new Error(say('쪽을 그리다 멈췄습니다. PDF가 너무 크거나 메모리가 부족할 수 있습니다.', 'Drawing stopped. The PDF may be too large or memory ran out.')))); }; return w;
  }
  private pump() { if (this.now || !this.wait.length) return; let i = 0; this.wait.forEach((j, k) => { if (j.rank < this.wait[i].rank) i = k; }); const j = (this.now = this.wait.splice(i, 1)[0]); this.worker().postMessage({ type: 'view', call: ++this.calls, base: this.base, ask: j.ask }, j.move ?? []); }
  private send<T>(ask: ViewAsk, rank: number, key = '', move?: Transferable[]) { return new Promise<T>((ok, no) => { this.wait.push({ key, rank, ask, move, ok, no }); this.pump(); }); }
  async open(bytes: Uint8Array): Promise<OpenPdf> { const id = ++this.ids; const copy = bytes.slice(); const r = await this.send<Omit<OpenPdf, 'id'>>({ op: 'open', id, bytes: copy }, 0, '', [copy.buffer]); return { id, ...r }; }
  /** 이미 그려 둔 그림이 있으면 바로 준다. */
  ready = (id: number, page: number, width: number, turn = 0) => this.kept.get(`${id}:${page}:${width}:${turn}`);
  async draw(id: number, page: number, width: number, turn = 0, rank = 5): Promise<ImageBitmap> {
    const key = `${id}:${page}:${width}:${turn}`; const have = this.kept.get(key); if (have) { this.kept.delete(key); this.kept.set(key, have); return have; }
    const b = await this.send<ImageBitmap>({ op: 'draw', id, page, width, turn } satisfies Ask<'draw'>, rank, key); this.kept.set(key, b); let px = 0; for (const v of this.kept.values()) px += v.width * v.height;
    for (const [k, v] of this.kept) { if (px < 40_000_000 || k === key) break; px -= v.width * v.height; this.kept.delete(k); } return b;
  }
  /** 화면에서 벗어난 쪽은 아직 시작하지 않았으면 그리지 않는다. */
  skip(id: number, page: number, width: number, turn = 0) { const key = `${id}:${page}:${width}:${turn}`; this.wait = this.wait.filter((j) => { if (j.key !== key || j.rank < 5) return true; j.no(new DOMException('skipped', 'AbortError')); return false; }); }
  find = (id: number, terms: string[]) => this.send<Hit[]>({ op: 'find', id, terms }, 1);
  close(id: number) { for (const k of [...this.kept.keys()]) if (k.startsWith(`${id}:`)) this.kept.delete(k); if (this.w) void this.send({ op: 'close', id }, 9).catch(() => {}); }
  dispose() { this.w?.terminate(); this.w = undefined; const all = [this.now, ...this.wait]; this.now = undefined; this.wait = []; this.kept.clear(); all.forEach((j) => j?.no(new DOMException('closed', 'AbortError'))); }
}
