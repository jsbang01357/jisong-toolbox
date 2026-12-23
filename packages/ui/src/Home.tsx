import { useState } from 'react';
import { accepts, type FileItem, type ToolDef } from '@jt/core';
import { CATEGORIES, findGraph, findTool, GRAPHS, searchTools, TOOLS, HOME_SAMPLES, SAMPLE_FILES } from '@jt/tools';
import { useApp, useQueue } from './context.ts';
import { DropZone, FileList, useDrop } from './Files.tsx';
import { useT } from './i18n.tsx';
import { CAT_ICON, Ico, type Name } from './icons.tsx';
import { handOff, takeHandOff } from './intake.ts';
import type { Dropped } from './platform.ts';
import { useSave } from './Results.tsx';
import { SampleButton } from './samples.tsx';
import { useStore } from './store.ts';

const STUDIOS: [string, Name, string, string, string, string][] = [['/studio/pdf', 'pdf', 'PDF Studio', 'PDF Studio', '쪽을 보며 순서 바꾸기, 가리기, 꾸미기', 'Reorder, redact and annotate as you look'], ['/studio/doc', 'document', 'Document Studio', 'Document Studio', '마크다운으로 쓰고 Word·PDF로 내보내기', 'Write in Markdown, export to Word and PDF'], ['/w', 'flow', '자동화 Studio', 'Automation Studio', '도구를 이어 한 번에 돌리기', 'Chain tools into one run'], ['/studio/ai', 'prep', 'AI 자료 준비 Studio', 'AI Preparation Studio', '문서와 코드를 AI에 넣기 좋게 묶기', 'Package documents and code for AI']];
/** 넣은 파일로 바로 열 수 있는 Studio */ const studioFor = (f: FileItem[]) => (f.every((k) => k.kind === 'pdf') ? STUDIOS[0] : f.every((k) => ['md', 'txt', 'docx', 'odt', 'html', 'epub'].includes(k.kind)) ? STUDIOS[1] : undefined);
export function ToolLinks({ list, onPick }: { list: ToolDef[]; onPick?: (d: ToolDef) => void }) { const { tr } = useT(); return <ul className="jt-links">{list.map((d) => <li key={d.id}><a href={`#/t/${d.id}`} onClick={() => onPick?.(d)}><Ico name={CAT_ICON[d.category]} /><span><strong>{tr(d.name)}</strong><span className="jt-muted">{tr(d.desc)}</span></span></a></li>)}</ul>; }
export function Home({ only }: { only?: string }) {
  const { x, tr } = useT(); const { toast } = useApp(); const { save } = useSave(x('툴박스 예시 파일', 'Toolbox examples')); const fav = useStore((s) => s.favorites), recent = useStore((s) => s.recent), custom = useStore((s) => s.flows), history = useStore((s) => s.history); const live = useQueue().filter((j) => ['running', 'paused', 'pending'].includes(j.state)); const flows = [...new Set([...history.flatMap((h) => (h.workflow ? [h.workflow] : [])), ...custom.map((g) => g.id), 'word-md-pdf', 'phone-scans-pdf', 'papers-corpus', ...GRAPHS.map((g) => g.id)])].flatMap((id) => { const g = custom.find((k) => k.id === id) ?? findGraph(id); return g ? [g] : []; }).slice(0, 6); const [files, setFiles] = useState<FileItem[]>(() => takeHandOff()); const [q, setQ] = useState('');
  const add = (d: Dropped) => { if (d.skipped[0]) toast(`${d.skipped[0].name}: ${d.skipped[0].reason}`); if (d.files.length) setFiles((a) => [...a, ...d.files]); }; const over = useDrop(add);
  const pick = (l: string[]) => l.map(findTool).filter((d): d is ToolDef => !!d); const cat = CATEGORIES.find((c) => c.id === only);
  // 넣은 파일을 모두 받는 도구만, 형식을 좁게 받는 것부터 보여 준다.
  const width = (d: ToolDef) => (d.accepts === 'any' ? 99 : d.accepts.length); const fit = files.length ? TOOLS.filter((d) => files.some((f) => accepts(d, f.kind)) && files.every((f) => accepts(d, f.kind) || d.companions?.includes(f.kind)) && files.length >= (d.minFiles ?? 1)).sort((a, b) => width(a) - width(b)) : [];
  if (cat) return <><h1>{tr(cat.name)}</h1><ToolLinks list={TOOLS.filter((d) => d.category === cat.id)} /></>;
  return <div className="jt-home"><h1>{x('무엇을 할까요?', 'What do you need?')}</h1>
    <div className="j-search jt-search"><Ico name="search" /><input className="j-input" type="search" data-search value={q} onChange={(e) => setQ(e.target.value)} placeholder={x('도구 찾기. 예: 워드 마크다운, 합치기, heic', 'Find a tool, e.g. word markdown, merge, heic')} aria-label={x('도구 찾기', 'Find a tool')} onKeyDown={(e) => { if (e.key === 'Enter' && q && !e.nativeEvent.isComposing) { const d = searchTools(q)[0]; if (d) location.hash = `#/t/${d.id}`; } }} /></div>
    {q ? (() => { const r = searchTools(q); return r.length ? <ToolLinks list={r} /> : <p className="jt-muted" role="status">{x('찾는 도구가 없습니다. 다른 말로 찾아보세요.', 'No tools found. Try another word.')}</p>; })() : <>
      <DropZone onAdd={add} over={over} compact={files.length > 0} /><FileList files={files} set={setFiles} />
      {!files.length && <section className="jt-samples" aria-label={x('예시 파일', 'Example files')}><span className="jt-muted">{x('파일이 없으면 예시로 해 보세요', 'No file at hand? Try an example')}</span><span className="j-actions">{HOME_SAMPLES.map((s) => <SampleButton key={s.id} solid id={s.id} names={s.files} onAdd={add}>{x(s.ko, s.en)}</SampleButton>)}<SampleButton id="all" names={Object.keys(SAMPLE_FILES)} onAdd={(d) => void save(d.files)}>{x('예시 모두 저장', 'Save all examples')}</SampleButton></span></section>}
      {files.length > 0 ? <section><h2 className="jt-h2">{x('이 파일로 할 수 있는 일', 'What you can do with these files')}</h2>{(() => { const s = studioFor(files); return s && <p><a className="j-btn j-btn--secondary" href={`#${s[0]}`} onClick={() => handOff(files)}><Ico name={s[1]} size={18} />{x(`${s[2]}에서 열기`, `Open in ${s[3]}`)}</a></p>; })()}{fit.length ? <ToolLinks list={fit} onPick={() => handOff(files)} /> : <p className="jt-muted">{x('한 도구에서 함께 쓸 수 없는 파일들입니다. 형식별로 나눠 넣어 주세요.', 'No single tool accepts all of these. Add them by type.')}</p>}</section> : <>
        {live.length > 0 && <section><h2 className="jt-h2">{x('돌고 있는 작업', 'Running jobs')}</h2><ul className="jt-files">{live.slice(0, 5).map((j) => <li className="jt-file" key={j.id}><a href="#/queue"><strong>{tr(j.title)}</strong> <span className="jt-muted">{j.detail} · {j.state === 'pending' ? x('기다리는 중', 'waiting') : `${Math.round(j.progress * 100)}%`}</span></a></li>)}</ul></section>}
        <section><h2 className="jt-h2">Studio</h2><ul className="jt-links">{STUDIOS.map(([to, icon, ko, en, dko, den]) => <li key={to}><a href={`#${to}`}><Ico name={icon} /><span><strong>{x(ko, en)}</strong><span className="jt-muted">{x(dko, den)}</span></span></a></li>)}</ul></section>
        {fav.length > 0 && <section><h2 className="jt-h2">{x('즐겨찾기', 'Favourites')}</h2><ToolLinks list={pick(fav)} /></section>}
        {recent.length > 0 && <section><h2 className="jt-h2">{x('최근에 쓴 도구', 'Recent')}</h2><ToolLinks list={pick(recent).filter((d) => !fav.includes(d.id)).slice(0, 6)} /></section>}
        {CATEGORIES.map((c) => <section key={c.id}><h2 className="jt-h2">{tr(c.name)}</h2><ToolLinks list={TOOLS.filter((d) => d.category === c.id)} /></section>)}
        <section><h2 className="jt-h2">{x('워크플로우', 'Workflows')}</h2><ul className="jt-links">{flows.map((w) => <li key={w.id}><a href={`#/w/${w.id}`}><Ico name="flow" /><span><strong>{tr(w.name)}</strong>{w.description && <span className="jt-muted">{tr(w.description)}</span>}</span></a></li>)}</ul></section>
      </>}</>}
  </div>;
}
