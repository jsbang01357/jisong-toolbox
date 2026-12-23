#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { open, readFile, statfs } from 'node:fs/promises';
import { cpus, freemem, tmpdir, totalmem } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { Worker } from 'node:worker_threads';
import { TIME_LIMIT, timedOut, ToolError, type Task, type TaskResult, checkOptions, execTask, makeFile, parseWorkflow, parseGraph, planGraph, runGraph, runJob, t, textFile, type EngineSettings, type Exec, type Kind, type L10n, type Options, type ToolDef } from '@jt/core';
import { findBookframe, nodeAssets, nodeHost, nodeIo } from '@jt/engines/node.ts';
import { CATEGORIES, findGraph, findTool, getTool, GRAPHS, searchTools, TOOLS } from '@jt/tools';
import { readInputs, writeOutputs } from './files.ts';

const HELP = `지송 툴박스 명령줄. 파일은 이 컴퓨터 안에서만 처리합니다.

  jt list [검색어]                       도구 목록
  jt info <도구>                         옵션과 받는 형식
  jt run <도구> <파일·폴더…> -o <폴더>    변환 (글은 - 로 표준 입력)
  jt workflow list                       준비된 워크플로우
  jt workflow check <이름|파일.json>      실행 전 검사
  jt workflow run <이름|파일.json> <파일…> -o <폴더>
  jt workflow migrate <파일.json>         예전(v1) 워크플로우를 새 형식으로 바꿔 출력
  jt doctor                              엔진과 설치된 프로그램 점검

옵션
  -o, --out <폴더>      결과 폴더 (기본: ./jt-output). 있는 파일은 덮어쓰지 않습니다.
  --set 이름=값         도구 옵션. 여러 번 쓸 수 있습니다. 파일 옵션은 경로를 적습니다.
  --set-env 이름=변수    암호처럼 명령에 남기면 안 되는 옵션을 환경 변수에서 읽습니다.
  --input-name <이름>    표준 입력(-)을 이 이름의 파일로 읽습니다. 예: scan.pdf
  --stdout              결과 하나를 표준 출력으로 보냅니다.
  --report <파일.json>   처리한 것, 실패한 것, 주의할 것을 파일로 남깁니다. 내용은 적지 않습니다.
  --pandoc <auto|builtin|native>   문서 엔진 (기본: auto)
  --lang <ko|en>        안내 언어
  --json                결과를 JSON으로 출력
  -q, --quiet           진행 상황 숨기기
  --version             판 번호

끝날 때 돌려주는 값: 0 모두 됨 · 1 일부나 전부 실패 · 2 잘못 부름 · 130 취소
설치한 BookFrame은 JT_BOOKFRAME에 실행 파일 경로를 적거나 PATH에 두면 책 조판에 씁니다.`;

const err = (x: string) => process.stderr.write(`${x}\n`); const die = (x: string, code = 2): never => { err(x); process.exit(code); };
declare const JT_VERSION: string;
const parse = () => parseArgs({ allowPositionals: true, options: { version: { type: 'boolean' }, out: { type: 'string', short: 'o' }, set: { type: 'string', multiple: true }, 'set-env': { type: 'string', multiple: true }, 'input-name': { type: 'string' }, report: { type: 'string' }, stdout: { type: 'boolean' }, pandoc: { type: 'string', default: 'auto' }, lang: { type: 'string', default: 'ko' }, json: { type: 'boolean' }, quiet: { type: 'boolean', short: 'q' }, help: { type: 'boolean', short: 'h' } } });
// 모르는 옵션이나 값이 빠진 옵션은 내부 오류 대신 까닭과 옵션 이름만 알린다.
const { values: v, positionals: a } = ((): ReturnType<typeof parse> => { try { return parse(); } catch (e) { const name = /'(?:-\w, )?(-[^' <,]*)/.exec((e as Error).message)?.[1] ?? ''; return die((e as { code?: string }).code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION' ? `모르는 옵션입니다: ${name}\njt --help로 옵션을 볼 수 있습니다.` : `옵션을 잘못 적었습니다: ${name}\njt --help로 쓰는 법을 볼 수 있습니다.`); } })();
if (v.version) { console.log(JT_VERSION); process.exit(0); }
const lang = v.lang === 'en' ? 'en' : 'ko'; const tr = (x: L10n | string) => t(x, lang);
const kinds = (d: ToolDef) => (d.accepts === 'any' ? 'any' : d.accepts.join(', ') || '-');

function engines(): string {
  const here = import.meta.dirname; const at = [process.env.JT_ASSETS, path.join(here, 'engines'), path.join(here, '../../../assets/engines')].find((p) => p && existsSync(path.join(p, 'pandoc.wasm.gz')));
  return at ?? die('엔진 파일을 찾지 못했습니다. npm run assets를 먼저 실행하거나 JT_ASSETS에 폴더를 지정해 주세요.');
}
function limited(task: Task, ms: number, signal: AbortSignal): Promise<TaskResult> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./limited.mjs', import.meta.url), { workerData: { task, engines: engines(), pandoc: v.pandoc } }); let timer: NodeJS.Timeout | undefined;
    const end = (f: () => void) => { clearTimeout(timer); signal.removeEventListener('abort', stop); void w.terminate(); f(); }; const stop = () => end(() => no(new DOMException('cancelled', 'AbortError'))); signal.addEventListener('abort', stop);
    w.on('error', (e) => end(() => no(e))); w.on('message', (m: 'start' | 'tick' | { value: TaskResult } | { code: string; message: L10n }) => { if (m === 'start' || m === 'tick') { clearTimeout(timer); timer = setTimeout(() => end(() => no(timedOut(ms))), ms); } else end(() => ('value' in m ? ok(m.value) : no(new ToolError(m.code, m.message)))); });
  });
}
const io = nodeIo();
function makeExec(): Exec {
  if (!['auto', 'builtin', 'native'].includes(v.pandoc!)) die('--pandoc에는 auto, builtin, native만 쓸 수 있습니다.');
  const env = { platform: 'cli' as const, assets: nodeAssets(engines()), host: nodeHost(undefined, findBookframe()), io, settings: { pandoc: v.pandoc as EngineSettings['pandoc'], ocr: 'tesseract' as const } };
  return (task, p, s) => (TIME_LIMIT[task.toolId] ? limited(task, TIME_LIMIT[task.toolId], s) : execTask(getTool, task, env, p, s));
}
async function options(d: ToolDef): Promise<Options> {
  const o: Options = {}; for (const x of v['set-env'] ?? []) { const i = x.indexOf('='); const k = x.slice(0, i), name = x.slice(i + 1); if (i < 1 || process.env[name] === undefined) die(i < 1 ? '--set-env 이름=변수 꼴로 적어 주세요.' : `환경 변수 ${name}이 없습니다.`); if (!d.options.some((q) => q.key === k)) die(`'${d.id}'에 없는 옵션입니다: ${k}`); o[k] = process.env[name]!; }
  for (const x of v.set ?? []) { const i = x.indexOf('='); if (i < 1) die(`--set 이름=값 꼴로 적어 주세요: ${x}`); const k = x.slice(0, i), val = x.slice(i + 1); const def = d.options.find((q) => q.key === k) ?? die(`'${d.id}'에 없는 옵션입니다: ${k}. jt info ${d.id}로 확인해 주세요.`); o[k] = def.type === 'file' ? makeFile(path.basename(val), new Uint8Array(await readFile(val))) : val; }
  if (v.set?.some((x) => d.options.some((q) => q.type === 'text' && q.secret && x.startsWith(`${q.key}=`)))) err('주의  암호를 --set으로 적으면 명령 기록에 남습니다. --set-env를 쓰세요.'); checkOptions(d, o); return o;
}
const ctl = new AbortController(); process.on('SIGINT', () => { if (ctl.signal.aborted) process.exit(130); ctl.abort(); err('멈추는 중…'); });
let last = ''; const progress = (f: number, m?: L10n) => { if (v.quiet || !process.stderr.isTTY) return; const s = `${String(Math.round(f * 100)).padStart(3)}% ${m ? tr(m) : ''}`; if (s !== last) process.stderr.write(`\r\x1b[K${(last = s)}`); };
async function finish(r: Awaited<ReturnType<typeof runJob>>, skipped: { path: string; reason: string }[]) {
  if (!v.quiet && process.stderr.isTTY) process.stderr.write('\r\x1b[K');
  const single = r.files.length === 1 && !r.files[0].attachments?.length;
  if (v.stdout && !single) err('--stdout은 결과 파일이 하나일 때만 됩니다. 폴더에 저장합니다.');
  const toOut = v.stdout && single; const saved = toOut || !r.files.length ? [] : await writeOutputs(v.out ?? 'jt-output', r.files);
  if (toOut) { const src = io.open(r.files[0]); for (let i = 0; i < src.size; i += 4 << 20) await new Promise<void>((ok, no) => { void src.read(i, Math.min(src.size, i + (4 << 20))).then((c) => process.stdout.write(c, (e) => (e ? no(e) : ok())), no); }); }
  if (v.report) await writeOutputs(path.dirname(path.resolve(v.report)), [textFile(path.basename(v.report), `${JSON.stringify({ version: 1, ok: !r.errors.length && !ctl.signal.aborted, cancelled: ctl.signal.aborted, ms: Math.round(r.ms), saved, errors: r.errors.map((e) => ({ file: e.file, code: e.code, message: tr(e.message) })), notes: r.notes.map((n) => ({ level: n.level, file: n.file, message: tr(n.message) })), skipped }, null, 2)}\n`, 'json')]);
  if (v.json) (toOut ? process.stderr : process.stdout).write(`${JSON.stringify({ files: saved, notes: r.notes.map((n) => ({ level: n.level, file: n.file, message: tr(n.message) })), errors: r.errors.map((e) => ({ file: e.file, code: e.code, message: tr(e.message) })), skipped, views: r.views, ms: Math.round(r.ms) }, null, 2)}\n`);
  else {
    for (const s of skipped) err(`건너뜀  ${s.path}: ${s.reason}`); for (const n of r.notes) if (!v.quiet || n.level === 'warn') err(`${n.level === 'warn' ? '주의' : '알림'}  ${n.file ? `${n.file}: ` : ''}${tr(n.message)}`); for (const e of r.errors) err(`실패  ${e.file ? `${e.file}: ` : ''}${tr(e.message)}`);
    if (!toOut) for (const w of r.views) { if (w.type === 'stats') for (const i of w.items) console.log(`${tr(i.label)}\t${i.value}`); if (w.type === 'table' && !r.files.length) for (const x of [w.columns, ...w.rows]) console.log(x.join('\t')); if (w.type === 'matches') for (const m of w.matches) console.log(`${m.start}-${m.end}\t${w.text.slice(m.start, m.end)}`); if (w.type === 'diff') process.stdout.write(w.parts.map((p) => (p.op === 'same' ? p.text : p.op === 'add' ? `{+${p.text}+}` : `[-${p.text}-]`)).join('') + '\n'); }
    for (const p of saved) console.log(p);
  }
  io.clean(); process.exit(ctl.signal.aborted ? 130 : r.errors.length ? 1 : 0);
}
async function inputs(d: ToolDef | undefined, list: string[]) {
  if (list.length === 1 && list[0] === '-') { const c: Buffer[] = []; for await (const x of process.stdin) c.push(x as Buffer); const k: Kind = d?.textInput ?? 'txt'; if (v['input-name']) return { files: [makeFile(path.basename(v['input-name']), new Uint8Array(Buffer.concat(c)))], skipped: [] }; return { files: [textFile(`input.${k}`, Buffer.concat(c).toString('utf8'), k)], skipped: [] }; }
  for (const p of list) if (!existsSync(p)) die(`파일이 없습니다: ${p}`); return readInputs(list, d?.source);
}
const lanes = (d: ToolDef) => (d.heavy ? 1 : Math.min(4, cpus().length));

const [cmd, ...rest] = a;
try {
  if (v.help || !cmd) { console.log(HELP); process.exit(cmd || v.help ? 0 : 2); }
  if (cmd === 'list') { const l = rest.length ? searchTools(rest.join(' ')) : TOOLS; if (v.json) console.log(JSON.stringify(l.map((d) => ({ id: d.id, category: d.category, name: d.name, accepts: d.accepts, desc: d.desc })), null, 2)); else for (const c of CATEGORIES) { const x = l.filter((d) => d.category === c.id); if (x.length) console.log(`\n${tr(c.name)}\n${x.map((d) => `  ${d.id.padEnd(20)} ${tr(d.name)}`).join('\n')}`); } }
  else if (cmd === 'info') { const d = findTool(rest[0]) ?? die(`없는 도구입니다: ${rest[0] ?? ''}`); console.log(`${tr(d.name)} (${d.id})\n${tr(d.desc)}\n받는 형식: ${kinds(d)}${d.notice ? `\n참고: ${tr(d.notice)}` : ''}\n`); for (const o of d.options) console.log(`  ${o.key.padEnd(14)} ${tr(o.label)}${o.type === 'select' ? ` [${o.choices.map((c) => c.value || '""').join(' | ')}]` : o.type === 'number' ? ` [${o.min ?? ''}–${o.max ?? ''}]` : ` [${o.type}]`}${'default' in o && o.default !== '' ? ` 기본 ${o.default}` : ''}`); }
  else if (cmd === 'run') { const d = findTool(rest[0]) ?? die(`없는 도구입니다: ${rest[0] ?? ''}`); const o = await options(d); const i = await inputs(d, rest.slice(1)); await finish(await runJob(d, i.files, o, makeExec(), { signal: ctl.signal, concurrency: lanes(d), onProgress: (p) => progress(p.fraction, p.message) }), i.skipped); }
  else if (cmd === 'workflow') {
    const [sub, name, ...files] = rest; if (sub === 'list') { if (v.json) console.log(JSON.stringify(GRAPHS.map((g) => ({ id: g.id, name: g.name, description: g.description })), null, 2)); else for (const g of GRAPHS) console.log(`  ${g.id.padEnd(24)} ${tr(g.name)}${g.description ? `\n${' '.repeat(27)}${tr(g.description)}` : ''}`); process.exit(0); }
    if (!['check', 'run', 'migrate'].includes(sub) || !name) die(HELP); const load = async () => parseGraph(await readFile(name, 'utf8'), parseWorkflow); if (sub === 'migrate') { const j = await readFile(name, 'utf8'); const g = parseGraph(j, (x) => parseWorkflow(x)); if ((JSON.parse(j) as { version?: number }).version === 2) err('이미 새 형식입니다.'); console.log(JSON.stringify(g, null, 2)); process.exit(0); }
    const g = findGraph(name) ?? (existsSync(name) ? await load() : die(`없는 워크플로우입니다: ${name}. jt workflow list로 확인해 주세요.`)); const label = (id: string) => { const n = g.nodes.find((k) => k.id === id)!; return n.type === 'tool' ? n.tool : n.type; };
    const plan = planGraph(g, findTool); if (plan.issues.length) die(plan.issues.map((i) => `${i.step ? `[${i.step}] ` : ''}${tr(i.message)}`).join('\n'), 1);
    if (sub === 'check') { if (v.json) console.log(JSON.stringify({ ok: true, accepts: plan.accepts, layers: plan.layers }, null, 2)); else { console.log(`이상 없음. 받는 형식: ${plan.accepts === 'any' ? 'any' : plan.accepts.join(', ')}`); for (const [i, l] of plan.layers.entries()) for (const id of l) console.log(`  ${String(i + 1).padStart(2)}  ${id.padEnd(10)} ${label(id)}`); } }
    else { const i = await inputs(undefined, files); let shown = ''; await finish(await runGraph(g, i.files, findTool, makeExec(), { signal: ctl.signal, concurrency: lanes, onProgress: (p) => { progress(p.fraction, p.message); const now = Object.entries(p.nodes).filter(([, n]) => n.state === 'running').map(([id]) => label(id)).join(', '); if (now && now !== shown && !v.quiet && !process.stderr.isTTY) err(`단계  ${(shown = now)}`); } }), i.skipped); }
  } else if (cmd === 'doctor') {
    const dir = engines(), host = nodeHost(), book = findBookframe(), fs = await statfs(tmpdir()); const rows: [string, string, boolean][] = [['Node.js', process.versions.node, Number(process.versions.node.split('.')[0]) >= 22]];
    for (const f of ['pandoc.wasm', 'typst.wasm']) { const p = path.join(dir, `${f}.gz`); let ok = existsSync(p); if (ok) { const h = await open(p, 'r'); const b = Buffer.alloc(2); await h.read(b, 0, 2, 0); await h.close(); ok = b[0] === 0x1f && b[1] === 0x8b; } rows.push([`엔진 ${f}`, ok ? '있음' : '없거나 손상됨', ok]); }
    rows.push(['설치된 Pandoc', host?.pandoc ? '연결됨' : '없음 (내장 엔진 사용)', true], ['BookFrame', book ?? '연결 안 됨 (책 조판은 원고 묶음까지만)', true], ['메모리', `${Math.round(totalmem() / 2 ** 30)}GB 중 ${(freemem() / 2 ** 30).toFixed(1)}GB 비어 있음`, true], ['임시 폴더 여유', `${Math.round((fs.bavail * fs.bsize) / 2 ** 30)}GB`, fs.bavail * fs.bsize > 2 ** 30], ['도구', `${TOOLS.length}개`, true], ['워크플로우', `${GRAPHS.length}개`, GRAPHS.every((g) => !planGraph(g, findTool).issues.length)]);
    if (v.json) console.log(JSON.stringify(rows.map(([name, value, ok]) => ({ name, value, ok })), null, 2)); else for (const [k, val, ok] of rows) console.log(`${ok ? '  ' : '✗ '}${k}: ${val}`); process.exit(rows.every((r) => r[2]) ? 0 : 1);
  } else die(`모르는 명령입니다: ${cmd}\n\n${HELP}`);
} catch (e) { die((e as { l10n?: L10n }).l10n ? tr((e as { l10n: L10n }).l10n) : (e as Error).message, 1); }
