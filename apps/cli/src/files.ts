import { lstat, mkdir, open, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { flatten } from '@jt/engines';
import { makeFile, safeName, type FileItem } from '@jt/core';

const MAX = 1024 ** 3;
/** 폴더는 안쪽까지 훑고 상대 경로를 이름으로 쓴다. 바로가기와 숨김 파일은 따라가지 않는다. */
export async function readInputs(paths: string[]): Promise<{ files: FileItem[]; skipped: { path: string; reason: string }[] }> {
  const files: FileItem[] = [], skipped: { path: string; reason: string }[] = [];
  const add = async (p: string, name: string, top: boolean): Promise<void> => {
    const st = await lstat(p); if (st.isSymbolicLink() && !top) return void skipped.push({ path: p, reason: '바로가기' });
    if (st.isDirectory()) { for (const e of (await readdir(p)).sort()) if (!e.startsWith('.')) await add(path.join(p, e), `${name}/${e}`, false); return; }
    if (st.size > MAX) return void skipped.push({ path: p, reason: '1GB가 넘는 파일' });
    try { files.push(makeFile(name, new Uint8Array(await readFile(p)))); } catch (e) { skipped.push({ path: p, reason: (e as Error).message }); }
  };
  for (const p of paths) await add(path.resolve(p), path.basename(path.resolve(p)), true);
  return { files, skipped };
}
/** 이미 있는 파일은 절대 덮어쓰지 않고 (2)를 붙인다. */
export async function writeOutputs(dir: string, files: FileItem[]): Promise<string[]> {
  const root = path.resolve(dir); const out: string[] = [];
  for (const [name, bytes] of flatten(files)) {
    const target = path.join(root, safeName(name)); if (!target.startsWith(root + path.sep)) throw new Error(`안전하지 않은 이름: ${name}`); await mkdir(path.dirname(target), { recursive: true });
    const ext = path.extname(target), base = target.slice(0, target.length - ext.length);
    for (let i = 1; ; i++) { const p = i === 1 ? target : `${base} (${i})${ext}`; try { const h = await open(p, 'wx'); try { await h.writeFile(bytes); } finally { await h.close(); } out.push(p); break; } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST' || i > 999) throw e; } }
  }
  return out;
}
