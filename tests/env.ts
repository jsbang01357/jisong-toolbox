import { readFileSync } from 'node:fs';
import path from 'node:path';
import { execTask, makeFile, runJob, textFile, type EngineSettings, type Exec, type FileItem, type HostBridge, type Kind, type Options } from '@jt/core';
import { nodeAssets } from '@jt/engines/node.ts';
import { getTool } from '@jt/tools';

export const root = path.resolve(import.meta.dirname, '..');
export const assets = nodeAssets(path.join(root, 'assets/engines'));
export const fixture = (n: string): FileItem => makeFile(n, new Uint8Array(readFileSync(path.join(root, 'tests/fixtures', n))));
export const makeExec = (settings: Partial<EngineSettings> = {}, host?: HostBridge): Exec => (task, p, s) => execTask(getTool, task, { platform: 'cli', assets, host, settings: { pandoc: 'builtin', ocr: 'tesseract', ...settings } }, p, s);
export const exec = makeExec();
export const run = (id: string, files: FileItem[], o: Options = {}, e: Exec = exec) => runJob(getTool(id), files, o, e);
/** 실패하면 이유를 그대로 보여 준다. */
export async function ok(id: string, files: FileItem[], o: Options = {}, e: Exec = exec) { const r = await run(id, files, o, e); if (r.errors.length) throw new Error(`${id}: ${r.errors.map((x) => `${x.file} ${x.message.ko}`).join(' / ')}`); return r; }
export const txt = (f: FileItem) => new TextDecoder().decode(f.bytes);
export const str = (t: string, kind: Kind = 'txt', name = `input.${kind}`) => textFile(name, t, kind);
export const koNotes = (r: { notes: { message: { ko: string } }[] }) => r.notes.map((n) => n.message.ko).join('\n');
