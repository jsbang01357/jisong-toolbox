import { baseName, makeFile, type FileItem } from '@jt/core';
import type { Dropped } from './platform.ts';
import { say } from './i18n.tsx';

export const MAX_FILE = 1024 ** 3;
export async function readFiles(list: { file: File; name: string }[]): Promise<Dropped> {
  const out: Dropped = { files: [], skipped: [] };
  for (const { file, name } of list) {
    if (baseName(name).startsWith('.')) continue;
    if (file.size > MAX_FILE) { out.skipped.push({ name, reason: say('1GB가 넘는 파일은 열 수 없습니다.', 'Files over 1 GB cannot be opened.') }); continue; }
    try { out.files.push(makeFile(name.normalize('NFC'), new Uint8Array(await file.arrayBuffer()))); } catch (e) { const l = (e as { l10n?: { ko: string; en: string } }).l10n; out.skipped.push({ name, reason: l ? say(l.ko, l.en) : say('파일을 읽지 못했습니다.', 'The file could not be read.') }); }
  }
  return out;
}
export const fromInput = (l: FileList) => readFiles([...l].map((file) => ({ file, name: file.webkitRelativePath || file.name })));
/** 끌어다 놓은 폴더 안까지 읽는다. */
export async function fromDrop(d: DataTransfer): Promise<Dropped> {
  const entries = [...d.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e); if (!entries.length) return readFiles([...d.files].map((file) => ({ file, name: file.name })));
  const list: { file: File; name: string }[] = [];
  const walk = async (e: FileSystemEntry): Promise<void> => {
    if (e.name.startsWith('.')) return; if (e.isFile) { const file = await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)); list.push({ file, name: e.fullPath.replace(/^\//, '') }); return; }
    const r = (e as FileSystemDirectoryEntry).createReader(); for (;;) { const part = await new Promise<FileSystemEntry[]>((ok, no) => r.readEntries(ok, no)); if (!part.length) break; for (const x of part) await walk(x); }
  };
  for (const e of entries) await walk(e); return readFiles(list.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true })));
}
/** 홈이나 다른 도구에서 골라 넘긴 파일. 화면을 옮길 때 한 번만 쓴다. */
let pending: FileItem[] = []; export const handOff = (f: FileItem[]) => { pending = f; }; export const takeHandOff = () => { const f = pending; pending = []; return f; };
