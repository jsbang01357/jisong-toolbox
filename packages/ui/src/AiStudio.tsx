import { useMemo, useState } from 'react';
import { accepts, baseName, checkOptions, defaults, type FileItem, type Options, type View } from '@jt/core';
import { getTool, SAMPLES } from '@jt/tools';
import { useApp } from './context.ts';
import { DropZone, FileList, useDrop } from './Files.tsx';
import { useT } from './i18n.tsx';
import { Ico } from './icons.tsx';
import { handOff, takeHandOff } from './intake.ts';
import { OptionForm } from './OptionForm.tsx';
import type { Dropped } from './platform.ts';
import { Views } from './Preview.tsx';
import { bundleName, Results, type Outcome } from './Results.tsx';
import { Tabs, useTool } from './Studio.tsx';
import { addHistory } from './store.ts';
import { Running, toolJob } from './ToolPage.tsx';

type Kind = 'docs' | 'repo' | 'vault' | 'chats'; const MAIN: Record<Kind, string> = { docs: 'ai-rag', repo: 'ai-repo', vault: 'ai-vault', chats: 'ai-chats' };
interface Look { id: string; title: string; views: View[]; error?: string }
/** 자료를 넣고, 먼저 살펴보고, 묶음으로 만드는 한 화면. 처리는 모두 기존 도구가 한다. */
export default function AiStudio() {
  const { x, tr } = useT(); const { exec, queue, toast, go } = useApp(); const [kind, setKind] = useState<Kind>('docs'); const def = getTool(MAIN[kind]); const [files, setFiles] = useState<FileItem[]>(() => takeHandOff()); const [saved, setSaved] = useState<Partial<Record<Kind, Options>>>({}); const o = saved[kind] ?? defaults(def); const [look, setLook] = useState<Look[]>([]), [out, setOut] = useState<Outcome>(); const { run, busy, prog, cancel } = useTool();
  const add = (d: Dropped) => { if (d.skipped[0]) toast(`${d.skipped[0].name}: ${d.skipped[0].reason}`); setFiles((a) => [...a, ...d.files.filter((f) => !a.some((g) => g.name === f.name))]); setLook([]); setOut(undefined); }; const over = useDrop(add, def.source); const wrong = useMemo(() => { try { checkOptions(def, o); } catch (e) { return (e as { l10n: { ko: string; en: string } }).l10n; } }, [def, o]); const ready = files.some((f) => accepts(def, f.kind)) && !wrong;
  const survey = async () => { setLook([]); const all: Look[] = []; for (const [id, title, opt] of [['ai-tokens', x('분량', 'Size'), {}], ['ai-dedupe', x('겹침과 이상한 문서', 'Duplicates and oddities'), {}], ['pii-scan', x('개인정보·비밀값 후보', 'Personal data and secrets'), {}]] as [string, string, Options][]) { const d = getTool(id); const use = files.filter((f) => accepts(d, f.kind)); if (!use.length) continue; const r = await run(d, use, opt, true); if (!r) return; all.push({ id, title, views: r.views, error: r.errors[0] && tr(r.errors[0].message) }); setLook([...all]); } };
  const make = async () => { const r = await run(def, files, o); if (r) setOut(r); }; const enqueue = () => { queue.add({ title: def.name, detail: files.length === 1 ? baseName(files[0].name) : x(`${files.length}개 파일`, `${files.length} files`), link: '/studio/ai', run: toolJob(def, files, o, exec), onDone: (r) => addHistory({ tool: def.id, count: r.files.length, errors: r.errors.length, ms: r.ms, files: files.map((f) => f.name) }) }); toast(x('작업 큐에 넣었습니다.', 'Added to the queue.')); };
  return <div className="jt-tool"><header className="jt-head"><div><h1>{x('AI 자료 준비 Studio', 'AI Preparation Studio')}</h1><p className="jt-lead">{x('문서, 코드, 노트, 대화를 AI에 넣기 좋은 묶음으로 만듭니다. AI를 부르지 않고 이 기기에서만 처리합니다.', 'Turn documents, code, notes and chats into packages for AI. No AI is called; everything runs on this device.')}</p></div></header>
    <Tabs value={kind} set={(k) => { setKind(k); setOut(undefined); setLook([]); }} label={x('자료 종류', 'Source type')} list={[['docs', x('문서와 자료', 'Documents')], ['repo', x('코드 저장소', 'Code repository')], ['vault', x('Obsidian 볼트', 'Obsidian vault')], ['chats', x('AI 대화 내보내기', 'AI chat exports')]]} />
    <div className="jt-cols jt-gap"><section className="jt-in" aria-label={x('자료와 옵션', 'Sources and options')}><p className="jt-muted">{tr(def.desc)}</p><DropZone def={def} onAdd={add} over={over} compact={files.length > 0} sample={files.length ? undefined : SAMPLES[def.id].files} /><FileList files={files} set={(f) => { setFiles(f); setLook([]); }} def={def} />
      {kind === 'docs' && files.length > 0 && <div className="jt-panel"><div className="jt-bar jt-bar--sm"><h2 className="jt-h2">{x('먼저 살펴보기', 'Look first')}</h2><button type="button" className="j-btn j-btn--secondary j-btn--sm" disabled={!!busy} onClick={() => void survey()}>{x('분량·겹침·개인정보 살펴보기', 'Check size, duplicates, personal data')}</button></div>{look.map((l) => <details key={l.id} className="jt-adv" open={l.id === 'ai-tokens'}><summary>{l.title}</summary>{l.error ? <p className="jt-bad">{l.error}</p> : <Views views={l.views} />}<button type="button" className="j-btn j-btn--ghost j-btn--sm" onClick={() => { handOff(files); go(`/t/${l.id}`); }}>{x('이 도구에서 자세히', 'Open in this tool')}</button></details>)}</div>}
      <div className="jt-panel"><h2 className="jt-h2">{x('만들 묶음', 'Package')}</h2><OptionForm key={def.id} defs={def.options} value={o} onChange={(v) => setSaved((s) => ({ ...s, [kind]: v }))} /></div>
      <div className="jt-go">{busy ? <Running p={prog} onCancel={cancel} /> : <button type="button" className="j-btn j-btn--lg j-btn--block" data-run disabled={!ready} onClick={() => void make()}>{tr(def.name)}</button>}{ready && !busy && <button type="button" className="j-btn j-btn--ghost j-btn--sm" onClick={enqueue}><Ico name="queue" size={18} />{x('작업 큐에 넣기', 'Add to queue')}</button>}{wrong && <p className="j-field__error" role="alert">{tr(wrong)}</p>}</div>{def.notice && <p className="jt-note"><Ico name="info" size={18} />{tr(def.notice)}</p>}</section>
      <section className="jt-out" aria-label={x('결과', 'Results')} aria-live="polite">{out ? <Results r={out} bundle={bundleName(files, def.id)} toolId={def.id} /> : <div className="j-state"><Ico name="prep" size={28} /><p className="j-state__title">{x('결과가 여기에 나옵니다', 'Results appear here')}</p><p>{x('원본은 바꾸지 않고 새 묶음을 만듭니다.', 'Originals are never changed; a new package is made.')}</p></div>}</section></div></div>;
}
