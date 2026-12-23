import { sizeOf } from './files.ts';
import { L, ToolError, type FileIo, type FileItem, type HostBridge, type Kind, type Platform, type Reader, type Sink } from './types.ts';

export const MB = 1048576;
/** 이보다 큰 파일은 화면 쪽 메모리에 올리지 않고 자리(ref)만 들고 다닌다. */
export const REF_MIN = 32 * MB;
/** 통째로 올려야 하는 도구가 한 번에 받는 크기. docs/audit/benchmarks.md의 측정에 따라 정했다. */
export const LOAD_LIMIT: Record<Platform, number> = { web: 1024 * MB, desktop: 1024 * MB, cli: 1024 * MB };
/** 나눠 처리하는 도구가 받는 크기. */
export const STREAM_LIMIT: Record<Platform, number> = { web: 4096 * MB - 1, desktop: 64 * 1024 * MB, cli: 64 * 1024 * MB };

export function join(parts: Uint8Array[]): Uint8Array { if (parts.length === 1) return parts[0]; const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; }
const memoryReader = (f: FileItem): Reader => ({ size: f.bytes.length, read: async (a, b) => f.bytes.subarray(a, b) });
export const blobReader = (b: Blob): Reader => ({ size: b.size, read: async (x, y) => new Uint8Array(await b.slice(x, y).arrayBuffer()) });
/** 디스크에 쓸 수 없는 곳의 기본 통로. 조각을 모아 하나로 만든다. */
export function memorySink(name: string, kind: Kind): Sink { let parts: Uint8Array[] = []; return { write: async (c) => { parts.push(c.slice()); }, close: async () => { const bytes = join(parts.length ? parts : [new Uint8Array()]); parts = []; return { name, kind, bytes }; }, abort: async () => { parts = []; } }; }
export const memoryIo: FileIo = { open: (f) => { if (!f.ref) return memoryReader(f); if (f.ref.type === 'blob') return blobReader(f.ref.blob); throw new ToolError('io', L('이 환경에서는 디스크의 파일을 바로 읽을 수 없습니다.', 'Files on disk cannot be read directly here.')); }, sink: async (n, k) => memorySink(n, k) };

/** 데스크톱: 읽기는 허락받은 파일만, 쓰기는 앱의 임시 폴더에만 한다. */
export const hostIo = (h: HostBridge): FileIo => ({
  open: (f) => (f.ref?.type === 'path' && h.readRange ? { size: f.ref.size, read: (a, b) => h.readRange!((f.ref as { path: string }).path, a, b) } : memoryIo.open(f)),
  async sink(name, kind) {
    if (!h.tempOpen || !h.tempWrite || !h.tempClose) return memorySink(name, kind); const t = await h.tempOpen(name); let size = 0;
    return { write: async (c) => { size += c.length; await h.tempWrite!(t.id, c); }, close: async () => { await h.tempClose!(t.id, true); return { name, kind, bytes: new Uint8Array(), ref: { type: 'path', path: t.path, size } }; }, abort: () => h.tempClose!(t.id, false) };
  },
});
/** 통째로 필요한 도구를 위해 올린다. 한도를 넘으면 까닭과 할 일을 알린다. */
export async function loadItem(io: FileIo, f: FileItem, limit = LOAD_LIMIT.web): Promise<FileItem> {
  const { ref, ...rest } = f; const attachments = f.attachments?.some((a) => a.ref) ? await Promise.all(f.attachments.map((a) => loadItem(io, a, limit))) : f.attachments; if (!ref) return attachments === f.attachments ? f : { ...f, attachments };
  if (ref.size > limit) throw new ToolError('too-large', L(`이 도구는 파일을 통째로 메모리에 올려야 해서 ${Math.round(limit / MB).toLocaleString()}MB까지만 받습니다. 파일을 나눠서 넣어 주세요.`, `This tool must load the whole file, so the limit is ${Math.round(limit / MB).toLocaleString()} MB. Split the file first.`));
  const r = io.open(f); const out = new Uint8Array(ref.size); for (let i = 0; i < ref.size; i += 32 * MB) out.set(await r.read(i, Math.min(ref.size, i + 32 * MB)), i); return { ...rest, bytes: out, ...(attachments ? { attachments } : {}) };
}
export async function* chunksOf(r: Reader, size = 4 * MB): AsyncGenerator<Uint8Array> { for (let i = 0; i < r.size; i += size) yield await r.read(i, Math.min(r.size, i + size)); }
export const totalSize = (fs: FileItem[]): number => fs.reduce((n, f) => n + sizeOf(f) + (f.attachments ? totalSize(f.attachments) : 0), 0);
