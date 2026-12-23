#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { Worker } from 'node:worker_threads';
import { TIME_LIMIT, timedOut, ToolError, type Task, type TaskResult, checkOptions, execTask, makeFile, parseWorkflow, planWorkflow, runJob, runWorkflow, t, textFile, type EngineSettings, type Exec, type Kind, type L10n, type Options, type ToolDef } from '@jt/core';
import { nodeAssets, nodeHost } from '@jt/engines/node.ts';
import { CATEGORIES, findTool, getTool, PRESETS, searchTools, TOOLS } from '@jt/tools';
import { readInputs, writeOutputs } from './files.ts';

const HELP = `지송 툴박스 명령줄. 파일은 이 컴퓨터 안에서만 처리합니다.

  jt list [검색어]                       도구 목록
  jt info <도구>                         옵션과 받는 형식
  jt run <도구> <파일·폴더…> -o <폴더>    변환 (글은 - 로 표준 입력)
  jt workflow list                       준비된 워크플로우
  jt workflow check <이름|파일.json>      실행 전 검사
  jt workflow run <이름|파일.json> <파일…> -o <폴더>

옵션
  -o, --out <폴더>      결과 폴더 (기본: ./jt-output). 있는 파일은 덮어쓰지 않습니다.
  --set 이름=값         도구 옵션. 여러 번 쓸 수 있습니다. 파일 옵션은 경로를 적습니다.
  --stdout              글 결과 하나를 화면으로 보냅니다.
  --pandoc <auto|builtin|native>   문서 엔진 (기본: auto)
  --lang <ko|en>        안내 언어
  --json                결과를 JSON으로 출력
  -q, --quiet           진행 상황 숨기기`;

const { values: v, positionals: a } = parseArgs({ allowPositionals: true, options: { out: { type: 'string', short: 'o' }, set: { type: 'string', multiple: true }, stdout: { type: 'boolean' }, pandoc: { type: 'string', default: 'auto' }, lang: { type: 'string', default: 'ko' }, json: { type: 'boolean' }, quiet: { type: 'boolean', short: 'q' }, help: { type: 'boolean', short: 'h' } } });
const lang = v.lang === 'en' ? 'en' : 'ko'; const tr = (x: L10n | string) => t(x, lang); const err = (x: string) => process.stderr.write(`${x}\n`);
const die = (x: string, code = 2): never => { err(x); process.exit(code); };
const kinds = (d: ToolDef) => (d.accepts === 'any' ? 'any' : d.accepts.join(', ') || '-');

function engines(): string {
  const here = import.meta.dirname; const at = [process.env.JT_ASSETS, path.join(here, 'engines'), path.join(here, '../../../assets/engines')].find((p) => p && existsSync(path.join(p, 'pandoc.wasm.gz')));
  return at ?? die('엔진 파일을 찾지 못했습니다. npm run assets를 먼저 실행하거나 JT_ASSETS에 폴더를 지정해 주세요.');
}
function limited(task: Task, ms: number, signal: AbortSignal): Promise<TaskResult> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./limited.mjs', import.meta.url), { workerData: task }); let timer: NodeJS.Timeout | undefined;
    const end = (f: () => void) => { clearTimeout(timer); signal.removeEventListener('abort', stop); void w.terminate(); f(); }; const stop = () => end(() => no(new DOMException('cancelled', 'AbortError'))); signal.addEventListener('abort', stop);
    w.on('error', (e) => end(() => no(e))); w.on('message', (m: 'start' | { value: TaskResult } | { code: string; message: L10n }) => { if (m === 'start') timer = setTimeout(() => end(() => no(timedOut(ms))), ms); else end(() => ('value' in m ? ok(m.value) : no(new ToolError(m.code, m.message)))); });
  });
}
function makeExec(): Exec {
  if (!['auto', 'builtin', 'native'].includes(v.pandoc!)) die('--pandoc에는 auto, builtin, native만 쓸 수 있습니다.');
  const env = { platform: 'cli' as const, assets: nodeAssets(engines()), host: nodeHost(), settings: { pandoc: v.pandoc as EngineSettings['pandoc'], ocr: 'tesseract' as const } };
  return (task, p, s) => (TIME_LIMIT[task.toolId] ? limited(task, TIME_LIMIT[task.toolId], s) : execTask(getTool, task, env, p, s));
}
async function options(d: ToolDef): Promise<Options> {
  const o: Options = {};
  for (const x of v.set ?? []) { const i = x.indexOf('='); if (i < 1) die(`--set 이름=값 꼴로 적어 주세요: ${x}`); const k = x.slice(0, i), val = x.slice(i + 1); const def = d.options.find((q) => q.key === k) ?? die(`'${d.id}'에 없는 옵션입니다: ${k}. jt info ${d.id}로 확인해 주세요.`); o[k] = def.type === 'file' ? makeFile(path.basename(val), new Uint8Array(await readFile(val))) : val; }
  checkOptions(d, o); return o;
}
const ctl = new AbortController(); process.on('SIGINT', () => { if (ctl.signal.aborted) process.exit(130); ctl.abort(); err('멈추는 중…'); });
let last = ''; const progress = (f: number, m?: L10n) => { if (v.quiet || !process.stderr.isTTY) return; const s = `${String(Math.round(f * 100)).padStart(3)}% ${m ? tr(m) : ''}`; if (s !== last) process.stderr.write(`\r\x1b[K${(last = s)}`); };
async function finish(r: Awaited<ReturnType<typeof runJob>>, skipped: { path: string; reason: string }[]) {
  if (!v.quiet && process.stderr.isTTY) process.stderr.write('\r\x1b[K');
  const single = r.files.length === 1 && ['md', 'txt', 'html', 'csv', 'tsv', 'json', 'yaml', 'svg'].includes(r.files[0].kind);
  if (v.stdout && !single) err('--stdout은 글 결과가 하나일 때만 됩니다. 폴더에 저장합니다.');
  const toOut = v.stdout && single; const saved = toOut || !r.files.length ? [] : await writeOutputs(v.out ?? 'jt-output', r.files);
  if (toOut) process.stdout.write(r.files[0].bytes);
  if (v.json) (toOut ? process.stderr : process.stdout).write(`${JSON.stringify({ files: saved, notes: r.notes.map((n) => ({ level: n.level, file: n.file, message: tr(n.message) })), errors: r.errors.map((e) => ({ file: e.file, code: e.code, message: tr(e.message) })), skipped, views: r.views, ms: Math.round(r.ms) }, null, 2)}\n`);
  else {
    for (const s of skipped) err(`건너뜀  ${s.path}: ${s.reason}`); for (const n of r.notes) if (!v.quiet || n.level === 'warn') err(`${n.level === 'warn' ? '주의' : '알림'}  ${n.file ? `${n.file}: ` : ''}${tr(n.message)}`); for (const e of r.errors) err(`실패  ${e.file ? `${e.file}: ` : ''}${tr(e.message)}`);
    if (!toOut) for (const w of r.views) { if (w.type === 'stats') for (const i of w.items) console.log(`${tr(i.label)}\t${i.value}`); if (w.type === 'table' && !r.files.length) for (const x of [w.columns, ...w.rows]) console.log(x.join('\t')); if (w.type === 'matches') for (const m of w.matches) console.log(`${m.start}-${m.end}\t${w.text.slice(m.start, m.end)}`); if (w.type === 'diff') process.stdout.write(w.parts.map((p) => (p.op === 'same' ? p.text : p.op === 'add' ? `{+${p.text}+}` : `[-${p.text}-]`)).join('') + '\n'); }
    for (const p of saved) console.log(p);
  }
  process.exit(ctl.signal.aborted ? 130 : r.errors.length ? 1 : 0);
}
async function inputs(d: ToolDef | undefined, list: string[]) {
  if (list.length === 1 && list[0] === '-') { const c: Buffer[] = []; for await (const x of process.stdin) c.push(x as Buffer); const k: Kind = d?.textInput ?? 'txt'; return { files: [textFile(`input.${k}`, Buffer.concat(c).toString('utf8'), k)], skipped: [] }; }
  for (const p of list) if (!existsSync(p)) die(`파일이 없습니다: ${p}`); return readInputs(list);
}
const lanes = (d: ToolDef) => (d.heavy ? 1 : Math.min(4, cpus().length));

const [cmd, ...rest] = a;
try {
  if (v.help || !cmd) { console.log(HELP); process.exit(cmd || v.help ? 0 : 2); }
  if (cmd === 'list') { const l = rest.length ? searchTools(rest.join(' ')) : TOOLS; if (v.json) console.log(JSON.stringify(l.map((d) => ({ id: d.id, category: d.category, name: d.name, accepts: d.accepts, desc: d.desc })), null, 2)); else for (const c of CATEGORIES) { const x = l.filter((d) => d.category === c.id); if (x.length) console.log(`\n${tr(c.name)}\n${x.map((d) => `  ${d.id.padEnd(20)} ${tr(d.name)}`).join('\n')}`); } }
  else if (cmd === 'info') { const d = findTool(rest[0]) ?? die(`없는 도구입니다: ${rest[0] ?? ''}`); console.log(`${tr(d.name)} (${d.id})\n${tr(d.desc)}\n받는 형식: ${kinds(d)}${d.notice ? `\n참고: ${tr(d.notice)}` : ''}\n`); for (const o of d.options) console.log(`  ${o.key.padEnd(14)} ${tr(o.label)}${o.type === 'select' ? ` [${o.choices.map((c) => c.value || '""').join(' | ')}]` : o.type === 'number' ? ` [${o.min ?? ''}–${o.max ?? ''}]` : ` [${o.type}]`}${'default' in o && o.default !== '' ? ` 기본 ${o.default}` : ''}`); }
  else if (cmd === 'run') { const d = findTool(rest[0]) ?? die(`없는 도구입니다: ${rest[0] ?? ''}`); const o = await options(d); const i = await inputs(d, rest.slice(1)); await finish(await runJob(d, i.files, o, makeExec(), { signal: ctl.signal, concurrency: lanes(d), onProgress: (p) => progress(p.fraction, p.message) }), i.skipped); }
  else if (cmd === 'workflow') {
    const [sub, name, ...files] = rest; if (sub === 'list') { for (const w of PRESETS) console.log(`  ${w.id.padEnd(22)} ${tr(w.name)}\n${' '.repeat(25)}${w.steps.map((s) => s.tool).join(' → ')}`); process.exit(0); }
    if (!['check', 'run'].includes(sub) || !name) die(HELP); const wf = PRESETS.find((w) => w.id === name) ?? (existsSync(name) ? parseWorkflow(await readFile(name, 'utf8')) : die(`없는 워크플로우입니다: ${name}`));
    const plan = planWorkflow(wf, findTool); if (plan.issues.length) die(plan.issues.map((i) => `${i.step ? `[${i.step}] ` : ''}${tr(i.message)}`).join('\n'), 1);
    if (sub === 'check') { console.log(`이상 없음. 받는 형식: ${plan.accepts === 'any' ? 'any' : plan.accepts.join(', ')}`); for (const s of wf.steps) console.log(`  ${s.id.padEnd(10)} ${s.tool} → ${plan.kinds[s.id].join(', ') || '-'}`); }
    else { const i = await inputs(undefined, files); await finish(await runWorkflow(wf, i.files, findTool, makeExec(), { signal: ctl.signal, concurrency: lanes, onProgress: (p) => progress(p.fraction, p.message) }), i.skipped); }
  } else die(`모르는 명령입니다: ${cmd}\n\n${HELP}`);
} catch (e) { die((e as { l10n?: L10n }).l10n ? tr((e as { l10n: L10n }).l10n) : (e as Error).message, 1); }
