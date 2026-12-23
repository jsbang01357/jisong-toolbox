import { createReadStream } from 'node:fs';
import { lstat, mkdir, open, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { makeFile, makeRefFile, REF_MIN, safeName, STREAM_LIMIT, wanted, type FileItem } from '@jt/core';

/** 폴더는 안쪽까지 훑고 상대 경로를 이름으로 쓴다. 바로가기와 숨김 파일은 따라가지 않는다. 큰 파일은 자리만 적어 두고 나눠 읽는다. */
export async function readInputs(paths: string[], source = false): Promise<{ files: FileItem[]; skipped: { path: string; reason: string }[] }> {
  const files: FileItem[] = [], skipped: { path: string; reason: string }[] = [];
  const add = async (p: string, name: string, top: boolean): Promise<void> => {
    const st = await lstat(p); if (st.isSymbolicLink() && !top) return void skipped.push({ path: p, reason: '바로가기' });
    if (st.isDirectory()) { for (const e of (await readdir(p, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) if (wanted(e.name, e.isDirectory(), source)) await add(path.join(p, e.name), `${name}/${e.name}`, false); return; }
    if (st.size > STREAM_LIMIT.cli) return void skipped.push({ path: p, reason: '64GB가 넘는 파일' });
    try { if (st.size <= REF_MIN || st.isSymbolicLink()) { files.push(makeFile(name, new Uint8Array(await readFile(p)))); return; } const h = await open(p, 'r'); try { const head = new Uint8Array(4096); await h.read(head, 0, 4096, 0); files.push(makeRefFile(name, { type: 'path', path: p, size: st.size }, head)); } finally { await h.close(); } } catch (e) { skipped.push({ path: p, reason: (e as Error).message }); }
  };
  for (const p of paths) await add(path.resolve(p), path.basename(path.resolve(p)), true);
  return { files, skipped };
}
const spread = (files: FileItem[]): FileItem[] => files.flatMap((f) => [f, ...(f.attachments ?? []).map((a) => ({ ...a, name: path.posix.join(path.posix.dirname(f.name), a.name) }))]);
/** 이미 있는 파일은 절대 덮어쓰지 않고 (2)를 붙인다. */
export async function writeOutputs(dir: string, files: FileItem[]): Promise<string[]> {
  const root = path.resolve(dir); const out: string[] = [];
  for (const f of spread(files)) {
    const target = path.join(root, safeName(f.name)); if (!target.startsWith(root + path.sep)) throw new Error(`안전하지 않은 이름: ${f.name}`); await mkdir(path.dirname(target), { recursive: true });
    const ext = path.extname(target), base = target.slice(0, target.length - ext.length);
    for (let i = 1; ; i++) { const p = i === 1 ? target : `${base} (${i})${ext}`; try { const h = await open(p, 'wx'); try { if (f.ref?.type === 'path') for await (const c of createReadStream(f.ref.path, { highWaterMark: 4 << 20 })) await h.writeFile(c as Buffer); else await h.writeFile(f.bytes); } finally { await h.close(); } out.push(p); break; } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST' || i > 999) throw e; } }
  }
  return out;
}
