// 큰 결과를 메모리 대신 브라우저의 비공개 저장 공간(OPFS)에 쓴다. 없으면 Blob 조각으로 모은다.
import { makeRefFile, memoryIo, memorySink, REF_MIN, type FileIo, type Kind, type Sink } from '@jt/core';

const DIR = 'jt-tmp';
const small = async (name: string, kind: Kind, blob: Blob) => (blob.size < REF_MIN ? { name, kind, bytes: new Uint8Array(await blob.arrayBuffer()) } : { ...makeRefFile(name, { type: 'blob', blob, size: blob.size }, new Uint8Array(await blob.slice(0, 4096).arrayBuffer())), kind });
function blobSink(name: string, kind: Kind): Sink { let parts: Blob[] = []; return { write: async (c) => { parts.push(new Blob([c as Uint8Array<ArrayBuffer>])); }, close: async () => { const b = new Blob(parts); parts = []; return small(name, kind, b); }, abort: async () => { parts = []; } }; }
async function opfsSink(session: string, name: string, kind: Kind): Promise<Sink> {
  const root = await navigator.storage.getDirectory(); const dir = await (await root.getDirectoryHandle(DIR, { create: true })).getDirectoryHandle(session, { create: true }); const id = crypto.randomUUID(); const h = await dir.getFileHandle(id, { create: true }); const w = await (h as unknown as { createSyncAccessHandle(): Promise<{ write(b: Uint8Array, o: { at: number }): number; flush(): void; close(): void }> }).createSyncAccessHandle(); let at = 0, open = true;
  const drop = async () => { if (open) w.close(); open = false; await dir.removeEntry(id).catch(() => {}); };
  return { write: async (c) => { for (let i = 0; i < c.length; ) { const n = w.write(c.subarray(i), { at }); if (!n) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' }); i += n; at += n; } }, close: async () => { w.flush(); w.close(); open = false; const f = await small(name, kind, await h.getFile()); if (!f.bytes.length || !('ref' in f)) await dir.removeEntry(id).catch(() => {}); return f; }, abort: drop };
}
/** 작업자 안에서 쓴다. session은 이 창의 이름이고, 창이 닫힌 뒤 다음에 열 때 지운다. */
export const webIo = (session: string): FileIo => ({ open: memoryIo.open, async sink(name, kind) { if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return blobSink(name, kind); try { return await opfsSink(session, name, kind); } catch { return typeof Blob === 'undefined' ? memorySink(name, kind) : blobSink(name, kind); } } });
/** 이 창의 이름을 정하고, 닫힌 창이 남긴 임시 파일을 지운다. 열려 있는 창의 것은 잠금으로 구별한다. */
export function startSession(): string {
  const id = Math.random().toString(36).slice(2, 12); if (typeof navigator === 'undefined' || !navigator.locks || !navigator.storage?.getDirectory) return id; void navigator.locks.request(`jt-${id}`, () => new Promise(() => {}));
  void (async () => { const { held = [] } = await navigator.locks.query(); const live = new Set(held.map((l) => l.name)); const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(DIR).catch(() => undefined); if (!dir) return; for await (const k of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) if (k !== id && !live.has(`jt-${k}`)) await dir.removeEntry(k, { recursive: true }).catch(() => {}); })().catch(() => {}); return id;
}
