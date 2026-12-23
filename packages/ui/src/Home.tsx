import { useState } from 'react';
import { accepts, type FileItem, type ToolDef } from '@jt/core';
import { CATEGORIES, findTool, PRESETS, searchTools, TOOLS } from '@jt/tools';
import { useApp } from './context.ts';
import { DropZone, FileList, useDrop } from './Files.tsx';
import { useT } from './i18n.tsx';
import { CAT_ICON, Ico } from './icons.tsx';
import { handOff, takeHandOff } from './intake.ts';
import type { Dropped } from './platform.ts';
import { useStore } from './store.ts';

export function ToolLinks({ list, onPick }: { list: ToolDef[]; onPick?: (d: ToolDef) => void }) { const { tr } = useT(); return <ul className="jt-links">{list.map((d) => <li key={d.id}><a href={`#/t/${d.id}`} onClick={() => onPick?.(d)}><Ico name={CAT_ICON[d.category]} /><span><strong>{tr(d.name)}</strong><span className="jt-muted">{tr(d.desc)}</span></span></a></li>)}</ul>; }
export function Home({ only }: { only?: string }) {
  const { x, tr } = useT(); const { toast } = useApp(); const fav = useStore((s) => s.favorites), recent = useStore((s) => s.recent), custom = useStore((s) => s.workflows); const [files, setFiles] = useState<FileItem[]>(() => takeHandOff()); const [q, setQ] = useState('');
  const add = (d: Dropped) => { if (d.skipped[0]) toast(`${d.skipped[0].name}: ${d.skipped[0].reason}`); if (d.files.length) setFiles((a) => [...a, ...d.files]); }; const over = useDrop(add);
  const pick = (l: string[]) => l.map(findTool).filter((d): d is ToolDef => !!d); const cat = CATEGORIES.find((c) => c.id === only);
  // 넣은 파일을 모두 받는 도구만, 형식을 좁게 받는 것부터 보여 준다.
  const width = (d: ToolDef) => (d.accepts === 'any' ? 99 : d.accepts.length); const fit = files.length ? TOOLS.filter((d) => files.some((f) => accepts(d, f.kind)) && files.every((f) => accepts(d, f.kind) || d.companions?.includes(f.kind)) && files.length >= (d.minFiles ?? 1)).sort((a, b) => width(a) - width(b)) : [];
  if (cat) return <><h1>{tr(cat.name)}</h1><ToolLinks list={TOOLS.filter((d) => d.category === cat.id)} /></>;
  return <div className="jt-home"><h1>{x('무엇을 할까요?', 'What do you need?')}</h1>
    <div className="j-search jt-search"><Ico name="search" /><input className="j-input" type="search" data-search value={q} onChange={(e) => setQ(e.target.value)} placeholder={x('도구 찾기. 예: 워드 마크다운, 합치기, heic', 'Find a tool, e.g. word markdown, merge, heic')} aria-label={x('도구 찾기', 'Find a tool')} onKeyDown={(e) => { if (e.key === 'Enter' && q && !e.nativeEvent.isComposing) { const d = searchTools(q)[0]; if (d) location.hash = `#/t/${d.id}`; } }} /></div>
    {q ? (() => { const r = searchTools(q); return r.length ? <ToolLinks list={r} /> : <p className="jt-muted" role="status">{x('찾는 도구가 없습니다. 다른 말로 찾아보세요.', 'No tools found. Try another word.')}</p>; })() : <>
      <DropZone onAdd={add} over={over} compact={files.length > 0} /><FileList files={files} set={setFiles} />
      {files.length > 0 ? <section><h2 className="jt-h2">{x('이 파일로 할 수 있는 일', 'What you can do with these files')}</h2>{fit.length ? <ToolLinks list={fit} onPick={() => handOff(files)} /> : <p className="jt-muted">{x('한 도구에서 함께 쓸 수 없는 파일들입니다. 형식별로 나눠 넣어 주세요.', 'No single tool accepts all of these. Add them by type.')}</p>}</section> : <>
        {fav.length > 0 && <section><h2 className="jt-h2">{x('즐겨찾기', 'Favourites')}</h2><ToolLinks list={pick(fav)} /></section>}
        {recent.length > 0 && <section><h2 className="jt-h2">{x('최근에 쓴 도구', 'Recent')}</h2><ToolLinks list={pick(recent).filter((d) => !fav.includes(d.id)).slice(0, 6)} /></section>}
        {CATEGORIES.map((c) => <section key={c.id}><h2 className="jt-h2">{tr(c.name)}</h2><ToolLinks list={TOOLS.filter((d) => d.category === c.id)} /></section>)}
        <section><h2 className="jt-h2">{x('워크플로우', 'Workflows')}</h2><ul className="jt-links">{[...custom, ...PRESETS].slice(0, 6).map((w) => <li key={w.id}><a href={`#/w/${w.id}`}><Ico name="flow" /><span><strong>{tr(w.name)}</strong>{w.description && <span className="jt-muted">{tr(w.description)}</span>}</span></a></li>)}</ul></section>
      </>}</>}
  </div>;
}
