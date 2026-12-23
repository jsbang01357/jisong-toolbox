import { baseName, blobReader, kindOf, loadItem, makeFile, makeRefFile, memoryIo, REF_MIN, sizeOf, STREAM_LIMIT, wanted, type FileItem, type HostBridge } from '@jt/core';
import type { Dropped } from './platform.ts';
import { say } from './i18n.tsx';

export const MAX_FILE = STREAM_LIMIT.web;
/** 화면에 보여 줄 앞부분만 읽는다. */
export async function headOf(f: FileItem, n: number, host?: HostBridge): Promise<Uint8Array> { if (!f.ref) return f.bytes.subarray(0, n); const e = Math.min(n, f.ref.size); return f.ref.type === 'blob' ? blobReader(f.ref.blob).read(0, e) : host?.readRange ? host.readRange(f.ref.path, 0, e) : new Uint8Array(); }
/** 통째로 올린다. 화면에서 직접 읽어야 하는 작은 일에만 쓴다. */
export const whole = (f: FileItem, host?: HostBridge, limit = 200 * 1048576) => loadItem({ ...memoryIo, open: (q) => (q.ref?.type === 'path' && host?.readRange ? { size: q.ref.size, read: (a, b) => host.readRange!((q.ref as { path: string }).path, a, b) } : memoryIo.open(q)) }, f, limit);
export { kindOf, sizeOf };
export async function readFiles(list: { file: File; name: string }[], source = false): Promise<Dropped> {
  const out: Dropped = { files: [], skipped: [] };
  for (const { file, name } of list) {
    const dirs = name.split('/').slice(1, -1); if (!wanted(baseName(name), false, source) || (source && dirs.some((d) => !wanted(d, true, true)))) continue;
    if (file.size > MAX_FILE) { out.skipped.push({ name, reason: say('브라우저에서는 4GB가 넘는 파일을 열 수 없습니다. Mac 앱이나 명령줄을 써 주세요.', 'Files over 4 GB cannot be opened in the browser. Use the Mac app or the command line.') }); continue; }
    try { out.files.push(file.size > REF_MIN ? makeRefFile(name.normalize('NFC'), { type: 'blob', blob: file, size: file.size }, new Uint8Array(await file.slice(0, 4096).arrayBuffer())) : makeFile(name.normalize('NFC'), new Uint8Array(await file.arrayBuffer()))); } catch (e) { const l = (e as { l10n?: { ko: string; en: string } }).l10n; out.skipped.push({ name, reason: l ? say(l.ko, l.en) : say('파일을 읽지 못했습니다.', 'The file could not be read.') }); }
  }
  return out;
}
export const fromInput = (l: FileList, source = false) => readFiles([...l].map((file) => ({ file, name: file.webkitRelativePath || file.name })), source);
/** 끌어다 놓은 폴더 안까지 읽는다. */
export async function fromDrop(d: DataTransfer, source = false): Promise<Dropped> {
  const entries = [...d.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e); if (!entries.length) return readFiles([...d.files].map((file) => ({ file, name: file.name })), source);
  const list: { file: File; name: string }[] = [];
  const walk = async (e: FileSystemEntry): Promise<void> => {
    if (!wanted(e.name, e.isDirectory, source)) return; if (e.isFile) { const file = await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)); list.push({ file, name: e.fullPath.replace(/^\//, '') }); return; }
    const r = (e as FileSystemDirectoryEntry).createReader(); for (;;) { const part = await new Promise<FileSystemEntry[]>((ok, no) => r.readEntries(ok, no)); if (!part.length) break; for (const x of part) await walk(x); }
  };
  for (const e of entries) await walk(e); return readFiles(list.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true })), source);
}
/** 홈이나 다른 도구에서 골라 넘긴 파일. 화면을 옮길 때 한 번만 쓴다. */
let pending: FileItem[] = []; export const handOff = (f: FileItem[]) => { pending = f; }; export const takeHandOff = () => { const f = pending; pending = []; return f; };
