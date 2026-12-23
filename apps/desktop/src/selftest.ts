// 실제 앱(WKWebView, 작업자, Rust 다리) 안에서 모든 도구를 돌린다. selftest 기능을 켠 빌드에서만 불린다.
import { invoke } from '@tauri-apps/api/core';
import { runJob, runWorkflow, textFile, type Exec, type FileItem, type Options } from '@jt/core';
import { findTool, getTool, PRESETS, TOOLS } from '@jt/tools';
import { getState, setState, type AppPlatform, type Dropped } from '@jt/ui';

const say = (text: string, done = false) => invoke('selftest_report', { text, done }); const T = (s: string, k = 'txt' as const, n = `input.${k}`) => textFile(n, s, k);
export async function selftest({ exec, load, platform, arch }: { arch: string; exec: Exec; load: (l: any) => Promise<Dropped>; platform: AppPlatform }) {
  let bad = 0; const all = (await load(await invoke('selftest_input'))).files; const f = (...n: string[]) => n.map((x) => all.find((q) => q.name.split('/').pop() === x) ?? (() => { throw new Error(x); })());
  const IN: Record<string, [FileItem[], Options?]> = {
    'md-to-docx': [f('manuscript.md', '그림.png', 'refs.bib')], 'md-to-html': [f('manuscript.md', '그림.png')], 'md-to-pdf': [f('manuscript.md', '그림.png', 'refs.bib')], 'md-to-epub': [f('manuscript.md', '그림.png')], 'html-to-md': [f('page.html')], 'epub-to-md': [f('book.epub')], 'pdf-ocr': [f('scan.pdf')], 'image-exif': [f('photo-gps.jpg')], 'svg-to-png': [f('icon.svg')], 'text-diff': [[T('가', 'txt', 'a.txt'), T('나', 'txt', 'b.txt')]], 'regex-test': [[T('a1')], { pattern: '\\d', replaceOn: true }], 'markdown-preview': [f('manuscript.md')], 'csv-json': [f('people-cp949.csv')], 'excel-csv': [f('people.xlsx')], 'json-yaml': [f('data.json')], 'json-format': [f('data.json')], 'csv-preview': [f('people.csv')], 'dedupe-rows': [f('people.csv')], 'table-to-markdown': [f('table.tsv')], 'tsv-csv': [f('table.tsv')], settlement: [[], { people: '가,나', expenses: '밥 가 10000' }], 'url-encode': [[T('%EA%B0%80')]], 'qr-code': [[T('가')]], base64: [[T('가')]], hash: [f('photo.png')], 'zip-create': [f('notes.txt', '그림.png')], 'zip-extract': [f('sample.zip')], 'batch-rename': [f('notes.txt')], 'image-to-pdf': [f('photo.png', 'photo-gps.jpg')], 'pdf-merge': [f('manuscript.pdf', 'scan.pdf')], 'doc-batch': [f('manuscript.docx', 'notes.txt'), { to: 'pdf' }],
  };
  const guess = (id: string): [FileItem[], Options?] => { const a = getTool(id).accepts; return a === 'any' || a.includes('txt') ? [f('notes.txt')] : a.includes('docx') ? [f('manuscript.docx')] : a.includes('pdf') ? [f('manuscript.pdf')] : [f('photo.png')]; };
  const engine = getState().engine;
  for (const e of [{ pandoc: 'builtin', ocr: 'tesseract' }, { pandoc: 'native', ocr: 'native' }] as const) {
    setState({ engine: e }); const list = e.pandoc === 'builtin' ? TOOLS : TOOLS.filter((d) => d.category === 'document' || d.id === 'pdf-ocr');
    for (const d of list) { if (e.pandoc === 'native' && !platform.pandocVersion && d.category === 'document') continue; const [i, o] = IN[d.id] ?? guess(d.id); const r = await runJob(d, i, o ?? {}, exec); const ok = !r.errors.length && (r.files.length || r.views.length); const rosetta = arch !== 'aarch64' && e.ocr === 'native' && r.errors[0]?.code === 'vision'; if (!ok && !rosetta) bad++; await say(`${ok ? 'ok  ' : rosetta ? 'warn' : 'FAIL'} ${e.pandoc.padEnd(7)} ${d.id.padEnd(20)} ${Math.round(r.ms)}ms ${r.files.map((x) => `${x.name}:${x.bytes.length}`).slice(0, 3).join(' ')} ${r.errors.map((x) => x.message.ko).join(' / ')}`); if (d.id === 'pdf-ocr' && ok) await say(`     ${JSON.stringify(new TextDecoder().decode(r.files[0]?.bytes))}`); }
  }
  setState({ engine });
  for (const n of f('p.heic', 'p.gif', 'p.bmp', 'p.tiff')) { const r = await runJob(getTool('image-convert'), [n], { format: 'png' }, exec); if (r.errors.length) bad++; await say(`${r.errors.length ? 'FAIL' : 'ok  '} decode  ${n.kind} ${r.files[0]?.bytes.length ?? r.errors[0].message.ko}`); }
  for (const [w, i] of [[0, f('manuscript.docx')], [1, f('manuscript.pdf')], [2, f('photo.png')], [3, f('people.csv')], [4, f('manuscript.md', '그림.png')]] as const) { const r = await runWorkflow(PRESETS[w], i as FileItem[], findTool, exec); if (r.errors.length) bad++; await say(`${r.errors.length ? 'FAIL' : 'ok  '} flow    ${PRESETS[w].id} ${r.files.map((x) => x.name).join(' ')}`); }
  const check = async (name: string, f: () => Promise<boolean>) => { let ok = false, why = ''; try { ok = await f(); } catch (e) { why = String(e); } if (!ok) bad++; await say(`${ok ? 'ok  ' : 'FAIL'} host    ${name} ${why}`); };
  setState({ engine: { pandoc: 'auto', ocr: 'auto' } }); await check('자동 글자 인식은 Apple 엔진이 안 되어도 읽는다', async () => { const r = await runJob(getTool('pdf-ocr'), f('scan.pdf'), {}, exec); await say(`     ${r.notes.map((n) => n.message.ko).join(' / ')}`); return !r.errors.length && new TextDecoder().decode(r.files[0].bytes).includes('환자는 어제부터'); }); setState({ engine });
  await check('고르지 않은 파일은 읽지 못한다', () => invoke('read_file', { path: '/etc/hosts' }).then(() => false, (e) => e === 'not-allowed'));
  await check('저장해도 덮어쓰지 않는다', async () => { const x = [textFile('폴더/가 나.txt', '1', 'txt')]; const a = await platform.save(x, 'b'), b = await platform.save(x, 'b'); return a.paths[0].normalize('NFC').endsWith('/폴더/가 나.txt') && b.paths[0].normalize('NFC').endsWith('/폴더/가 나 (2).txt'); });
  await check('밖으로 나가는 이름을 막는다', () => invoke<{ id: number }>('begin_save', { ask: false }).then((t) => invoke('write_file', new Uint8Array([1]), { headers: { 'x-target': String(t.id), 'x-name': encodeURIComponent('../../x.txt') } })).then(() => false, (e) => e === 'bad-name'));
  await check('https가 아닌 주소는 열지 않는다', () => invoke('open_url', { url: 'file:///etc' }).then(() => false, (e) => e === 'not-allowed'));
  await check('밖으로 접속하지 못한다', () => fetch('https://example.com/').then(() => false, () => true));
  await check('Finder에서 넘긴 파일이 화면에 뜬다', async () => /p\.heic/.test(document.body.innerText) && /manuscript\.docx/.test(document.body.innerText));
  await check('가로로 넘치지 않는다', async () => document.documentElement.scrollWidth <= innerWidth);
  await say(bad ? `SELFTEST FAILED ${bad}` : 'SELFTEST OK', true);
}
