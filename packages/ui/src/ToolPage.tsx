import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { accepts, checkOptions, decodeText, defaults, runJob, sizeOf, totalSize, uniqueNames, textFile, baseName, type Exec, type FileItem, type JobOutcome, type JobProgress, type RunHooks, type L10n, type Options, type ToolDef } from '@jt/core';
import { SAMPLES } from '@jt/tools';
import { useApp } from './context.ts';
import { DropZone, FileList, useDrop } from './Files.tsx';
import { Crop } from './Crop.tsx';
import { useT } from './i18n.tsx';
import { Ico, IconBtn } from './icons.tsx';
import { takeHandOff, whole } from './intake.ts';
import { OptionForm } from './OptionForm.tsx';
import type { Dropped } from './platform.ts';
import { bundleName, Results, useSave, type Outcome } from './Results.tsx';
import { lanes } from './runner.ts';
import { addHistory, setState, toggleFavorite, touchRecent, useStore } from './store.ts';

/** 파일과 암호는 어디에도 남기지 않는다. */
const keepable = (def: ToolDef, o: Options) => noFile(Object.fromEntries(Object.entries(o).filter(([k]) => { const d = def.options.find((q) => q.key === k); return !(d?.type === 'text' && d.secret); })));
const noFile = (o: Options) => Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v !== 'object' || v === null)) as Record<string, string | number | boolean | null>;
const samePath = (a: FileItem, b: FileItem) => a.name === b.name && sizeOf(a) === sizeOf(b);

export function Running({ p, onCancel }: { p?: JobProgress; onCancel: () => void }) {
  const { x, tr } = useT(); const pct = Math.round((p?.fraction ?? 0) * 100);
  return <div className="jt-run"><div className="j-progress"><div className="j-progress__head"><span role="status">{p?.message ? tr(p.message) : x('처리하는 중', 'Processing')}{p && p.total > 1 ? ` · ${p.done}/${p.total}` : ''}</span><span>{pct}%</span></div><progress max={100} value={pct} aria-label={x('진행률', 'Progress')} /></div><button type="button" className="j-btn j-btn--secondary j-btn--sm" onClick={onCancel}>{x('취소', 'Cancel')}</button></div>;
}
/** 큐에서 돌릴 일. 실패한 파일만 다시 하면 앞에서 된 결과와 합친다. */
export const toolJob = (def: ToolDef, inputs: FileItem[], o: Options, exec: Exec, prev?: JobOutcome) => async (h: RunHooks): Promise<JobOutcome> => { const r = await runJob(def, inputs, o, exec, { signal: h.signal, gate: h.gate, priority: h.priority, concurrency: lanes(def), onProgress: h.onProgress }); const all: JobOutcome = prev ? { ...r, files: uniqueNames([...prev.files, ...r.files]), views: [...prev.views, ...r.views], notes: [...prev.notes, ...r.notes] } : r; return r.failed?.length ? { ...all, retry: toolJob(def, r.failed, o, exec, all) } : all; };
export function ToolPage({ def }: { def: ToolDef }) {
  const { x, tr, lang } = useT(); const { exec, toast, platform, queue } = useApp(); const fav = useStore((s) => s.favorites.includes(def.id)), stored = useStore((s) => s.saved[def.id]), autoSave = useStore((s) => s.autoSave);
  const [files, setFiles] = useState<FileItem[]>(() => takeHandOff()); const [text, setText] = useState(''), [text2, setText2] = useState(''); const isDiff = def.panel === 'diff';
  const [o, setO] = useState<Options>(() => { try { return checkOptions(def, stored ?? {}); } catch { return defaults(def); } });
  const [out, setOut] = useState<Outcome>(); const [prog, setProg] = useState<JobProgress>(); const [busy, setBusy] = useState(false); const [known, setKnown] = useState<Record<string, string>>({}); const ctl = useRef<AbortController>(undefined); const top = useRef<HTMLDivElement>(null);
  const noInput = def.accepts !== 'any' && !def.accepts.length; const { save } = useSave(bundleName(files, def.id));
  const add = useCallback(async (d: Dropped) => {
    if (d.skipped.length) toast(d.skipped.length === 1 ? `${d.skipped[0].name}: ${d.skipped[0].reason}` : x(`${d.skipped.length}개 파일을 열지 못했습니다. ${d.skipped[0].reason}`, `${d.skipped.length} files could not be opened. ${d.skipped[0].reason}`));
    // 폴더를 통째로 넣으면 관계없는 파일이 섞이므로, 쓸 수 있는 것이 있으면 나머지는 뺀다.
    const use = d.files.filter((f) => accepts(def, f.kind) || def.companions?.includes(f.kind)); const list = use.length ? use : d.files; if (use.length && use.length < d.files.length) toast(x(`이 도구에서 쓸 수 있는 ${use.length}개만 넣었습니다.`, `Added the ${use.length} files this tool can use.`));
    if (isDiff) { const t = await Promise.all(list.slice(0, 2).map(async (f) => { try { return decodeText((await whole(f, platform.host, 50 * 1048576)).bytes).text; } catch (e) { toast((e as Error).message); return ''; } })); if (t.length === 2) { setText(t[0]); setText2(t[1]); } else if (t[0] !== undefined) setText((a) => { if (!a) return t[0]; setText2(t[0]); return a; }); return; }
    setFiles((a) => [...a, ...list.filter((f) => !a.some((g) => samePath(f, g)))]);
  }, [def, lang]);
  const sample = SAMPLES[def.id]; const fill = () => { if (sample?.set) setO((v) => ({ ...v, ...sample.set })); }; const addSample = (d: Dropped) => { fill(); void add(d); };
  const over = useDrop(add, def.source);
  useEffect(() => { touchRecent(def.id); return () => ctl.current?.abort(); }, [def.id]);

  const inputs = useMemo<FileItem[]>(() => (isDiff ? [textFile('input.txt', text), textFile('input_2.txt', text2)] : files.length ? files : text && def.textInput ? [textFile(`input.${def.textInput}`, text, def.textInput)] : []), [files, text, text2, def]);
  const invalid = useMemo<L10n | undefined>(() => { try { checkOptions(def, o); return undefined; } catch (e) { return (e as { l10n: L10n }).l10n; } }, [o, def]);
  const ready = !invalid && (noInput || (isDiff ? !!(text || text2) : inputs.some((f) => accepts(def, f.kind)) && inputs.length >= (def.minFiles ?? 1)));
  const go = useCallback(async (quiet = false) => {
    ctl.current?.abort(); const c = new AbortController(); ctl.current = c; setBusy(true); setProg(undefined); if (!quiet) setOut(undefined);
    try {
      const r = await runJob(def, inputs, o, exec, { signal: c.signal, concurrency: lanes(def), onProgress: (p) => { if (ctl.current === c) setProg(p); } }); if (ctl.current !== c) return;
      if (c.signal.aborted) { if (!quiet) toast(x('취소했습니다.', 'Cancelled.')); return; } setOut(r);
      if (!quiet) { addHistory({ tool: def.id, count: r.files.length, errors: r.errors.length, ms: r.ms, files: inputs.map((f) => f.name) }); if (platform.kind === 'desktop' && autoSave && r.files.length) void save(r.files); if (matchMedia('(max-width: 1100px)').matches) requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })); }
    } catch (e) { if (!c.signal.aborted) toast((e as Error).message); } finally { if (ctl.current === c) { setBusy(false); setProg(undefined); } }
  }, [def, inputs, o, exec, autoSave, lang]);
  const again = async () => { const prev = out; if (!prev?.failed) return; const c = new AbortController(); ctl.current = c; setBusy(true); setProg(undefined); try { const r = await runJob(def, prev.failed, o, exec, { signal: c.signal, concurrency: lanes(def), onProgress: (p) => { if (ctl.current === c) setProg(p); } }); if (ctl.current !== c || c.signal.aborted) return; setOut({ ...r, files: uniqueNames([...prev.files, ...r.files]), views: [...prev.views, ...r.views], notes: [...prev.notes, ...r.notes], ms: prev.ms + r.ms }); } catch (e) { if (!c.signal.aborted) toast((e as Error).message); } finally { if (ctl.current === c) { setBusy(false); setProg(undefined); } } };
  const enqueue = () => { queue.add({ title: def.name, detail: inputs.length === 1 ? baseName(inputs[0].name) : x(`${inputs.length}개 파일`, `${inputs.length} files`), link: `/t/${def.id}`, run: toolJob(def, inputs, o, exec), onDone: (r) => { addHistory({ tool: def.id, count: r.files.length, errors: r.errors.length, ms: r.ms, files: inputs.map((f) => f.name) }); if (platform.kind === 'desktop' && autoSave && r.files.length) void save(r.files); } }); toast(x('작업 큐에 넣었습니다. 다른 화면으로 가도 계속 돕니다.', 'Added to the queue. It keeps running while you work elsewhere.')); };
  const cancel = () => ctl.current?.abort();
  // 가벼운 도구는 입력이 바뀔 때마다 바로 다시 계산한다. 큰 파일은 직접 누를 때만 돌린다.
  const live = !!def.live && totalSize(inputs) < 2_000_000;
  useEffect(() => { if (!live) return; if (!ready) { ctl.current?.abort(); setOut(undefined); return; } const t = setTimeout(() => void go(true), 250); return () => clearTimeout(t); }, [live, ready, inputs, o]);
  useEffect(() => { if (!live) setOut(undefined); }, [inputs]);
  // 메타데이터: 지금 값을 읽어 빈칸 안내로 보여 준다.
  useEffect(() => { if (def.panel !== 'metadata') return; setKnown({}); const f = files.find((q) => accepts(def, q.kind)); if (!f) return; const c = new AbortController(); runJob(def, [f], { action: 'view' }, exec, { signal: c.signal }).then((r) => { const v = r.views[0]; if (!c.signal.aborted && v?.type === 'table') setKnown(Object.fromEntries(v.rows.map(([k, y]) => [k, y]))); }, () => {}); return () => c.abort(); }, [files, def]);
  useEffect(() => { const k = (e: KeyboardEvent) => { const m = e.metaKey || e.ctrlKey; if (m && e.key === 'Enter' && ready && !busy) { e.preventDefault(); void go(); } else if (e.key === 'Escape' && busy) cancel(); else if (m && e.key === 's') { e.preventDefault(); if (out?.files.length) void save(out.files); } else if (m && e.key === 'o' && !noInput) { e.preventDefault(); document.querySelector<HTMLButtonElement>('[data-open]')?.click(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [go, ready, busy, out]);

  const defs = def.panel === 'metadata' ? def.options.map((d) => (d.type === 'text' && known[d.key] ? { ...d, placeholder: known[d.key] } : d)) : def.options; const changed = JSON.stringify(keepable(def, o)) !== JSON.stringify(keepable(def, checkSafe(def, stored))); const crop = def.panel === 'crop' ? files.find((f) => accepts(def, f.kind)) : undefined; const limited = def.support[platform.kind] === 'limited';
  return <div className="jt-tool">
    <header className="jt-head"><div><h1>{tr(def.name)}</h1><p className="jt-lead">{tr(def.desc)}</p></div><IconBtn icon="star" fill={fav} pressed={fav} sm={false} label={fav ? x('즐겨찾기에서 빼기', 'Remove from favourites') : x('즐겨찾기에 넣기', 'Add to favourites')} onClick={() => toggleFavorite(def.id)} /></header>
    <div className="jt-cols"><section className="jt-in" aria-label={x('입력과 옵션', 'Input and options')}>
      {isDiff ? <div className="jt-two">{([[text, setText, x('원본', 'Before')], [text2, setText2, x('고친 글', 'After')]] as const).map(([v, s, l], i) => <div className="j-field" key={i}><label className="j-field__label" htmlFor={`d${i}`}>{l}</label><textarea id={`d${i}`} className="j-textarea jt-text" value={v} onChange={(e) => s(e.target.value)} spellCheck={false} /></div>)}<DropZone def={def} onAdd={add} over={over} compact sample={text || text2 ? undefined : sample?.files} onSample={addSample} /></div>
        : !noInput && <>{def.textInput && !files.length && <div className="j-field"><div className="jt-bar jt-bar--sm"><label className="j-field__label" htmlFor="jt-text">{x('글', 'Text')}</label>{def.sample && !text && <button type="button" className="j-btn j-btn--ghost j-btn--sm" onClick={() => { fill(); setText(def.sample!); }}>{x('예시 글 넣기', 'Try example text')}</button>}{text && <button type="button" className="j-btn j-btn--ghost j-btn--sm" onClick={() => setText('')}>{x('지우기', 'Clear')}</button>}</div><textarea id="jt-text" className="j-textarea jt-text" value={text} onChange={(e) => setText(e.target.value)} placeholder={x('여기에 붙여 넣으세요', 'Paste here')} spellCheck={false} autoFocus /></div>}
          {!text && <DropZone def={def} onAdd={add} over={over} compact={!!def.textInput || files.length > 0} sample={files.length ? undefined : sample?.files} onSample={addSample} />}<FileList files={files} set={setFiles} def={def} /></>}
      {crop && <Crop file={crop} o={o} set={setO} />}
      {def.options.length > 0 && <div className="jt-panel"><div className="jt-bar jt-bar--sm"><h2 className="jt-h2">{x('옵션', 'Options')}</h2><span className="j-actions">{noInput && sample?.set && <button type="button" className="j-btn j-btn--ghost j-btn--sm" data-sample onClick={fill}>{x('예시 넣기', 'Try an example')}</button>}{changed && <button type="button" className="j-btn j-btn--ghost j-btn--sm" onClick={() => { setState((s) => ({ saved: { ...s.saved, [def.id]: keepable(def, o) } })); toast(x('이 설정으로 시작하도록 저장했습니다.', 'Saved as the default for this tool.')); }}>{x('기본값으로 저장', 'Save as default')}</button>}{(changed || stored) && <button type="button" className="j-btn j-btn--ghost j-btn--sm" onClick={() => { setO(defaults(def)); setState((s) => { const { [def.id]: _, ...rest } = s.saved; return { saved: rest }; }); }}>{x('처음으로', 'Reset')}</button>}</span></div><OptionForm defs={defs} value={o} onChange={setO} /></div>}
      <div className="jt-go">{busy && !live ? <Running p={prog} onCancel={cancel} /> : !live && <button type="button" className="j-btn j-btn--lg j-btn--block" disabled={!ready} onClick={() => void go()} data-run>{x('실행', 'Run')}<kbd>{navigator.platform.startsWith('Mac') ? '⌘↵' : 'Ctrl ↵'}</kbd></button>}{!live && !busy && ready && !noInput && <button type="button" className="j-btn j-btn--ghost j-btn--sm" onClick={enqueue}><Ico name="queue" size={18} />{x('작업 큐에 넣기', 'Add to queue')}</button>}{invalid && <p className="j-field__error" role="alert">{tr(invalid)}</p>}</div>
      {def.notice && <p className="jt-note"><Ico name="info" size={18} />{tr(def.notice)}</p>}{limited && platform.kind === 'web' && def.category !== 'image' && <p className="jt-note"><Ico name="info" size={18} />{x('이 도구의 일부 기능은 Mac 앱이나 명령줄에서만 됩니다. 쓸 수 없는 것을 고르면 까닭을 알려 드립니다.', 'Some features need the Mac app or the command line. You will be told if you choose one of them.')}</p>}{limited && platform.kind === 'web' && def.category === 'image' && <p className="jt-note"><Ico name="info" size={18} />{x('HEIC, GIF, BMP, TIFF는 브라우저가 지원하는 만큼 읽습니다. HEIC는 Safari나 Mac 앱에서 열립니다.', 'HEIC, GIF, BMP and TIFF depend on your browser. HEIC opens in Safari and the Mac app.')}</p>}
    </section>
    <section className="jt-out" ref={top} aria-label={x('결과', 'Results')} aria-live="polite" aria-busy={busy}>{out ? <Results r={out} bundle={bundleName(inputs, def.id)} toolId={def.id} onRetry={out.failed?.length && !busy ? () => void again() : undefined} /> : <div className="j-state"><Ico name={busy ? 'clock' : 'shield'} size={28} /><p className="j-state__title">{busy ? x('처리하는 중', 'Processing') : x('결과가 여기에 나옵니다', 'Results appear here')}</p><p>{platform.kind === 'desktop' ? x('파일은 이 Mac 안에서만 처리합니다. 원본은 바꾸지 않습니다.', 'Files are processed on this Mac only. Originals are never changed.') : x('파일은 이 브라우저 안에서만 처리하고 서버로 보내지 않습니다.', 'Files are processed inside this browser and never uploaded.')}</p></div>}</section></div>
  </div>;
}
function checkSafe(def: ToolDef, s?: Record<string, string | number | boolean | null>): Options { try { return checkOptions(def, s ?? {}); } catch { return defaults(def); } }
