import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Exec } from '@jt/core';
import { CATEGORIES, findTool, searchTools, TOOLS } from '@jt/tools';
import { Ctx, queue, type AppCtx, type Engines } from './context.ts';
import { Home } from './Home.tsx';
import { useT } from './i18n.tsx';
import { CAT_ICON, Ico, IconBtn, type Name } from './icons.tsx';
import { MacApp } from './MacApp.tsx';
import type { AppPlatform } from './platform.ts';
import { History, Settings } from './Settings.tsx';
import { setState, useStore } from './store.ts';
import { ToolPage } from './ToolPage.tsx';
import { useWorkflow, WorkflowEdit, WorkflowList, WorkflowRun } from './Workflow.tsx';

const path = () => decodeURIComponent(location.hash.replace(/^#/, '') || '/');
export function App({ platform, exec, engines }: { platform: AppPlatform; exec: Exec; engines: Engines }) {
  const { x, tr, lang } = useT(); const theme = useStore((s) => s.theme); const [route, setRoute] = useState(path); const [note, setNote] = useState<{ id: number; s: string }>(); const [menu, setMenu] = useState(false); const [q, setQ] = useState(''); const main = useRef<HTMLElement>(null), find = useRef<HTMLInputElement>(null); const [seq, setSeq] = useState(0);
  const go = useCallback((p: string) => { if (path() === p) setSeq((n) => n + 1); location.hash = `#${p}`; }, []);
  const toast = useCallback((s: string) => setNote({ id: Date.now(), s }), []); const ctx = useMemo<AppCtx>(() => ({ platform, exec, engines, toast, go, queue }), [platform, exec, engines, toast, go]);
  useEffect(() => { const f = () => { setRoute(path()); setMenu(false); setQ(''); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(undefined), 5000); return () => clearTimeout(t); }, [note]);
  useEffect(() => { const d = document.documentElement; if (theme === 'system') delete d.dataset.theme; else d.dataset.theme = theme; }, [theme]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (!(e.metaKey || e.ctrlKey)) return; if (e.key === 'k') { e.preventDefault(); setMenu(true); requestAnimationFrame(() => { find.current?.focus(); find.current?.select(); }); } else if (e.key === ',') { e.preventDefault(); go('/settings'); } }; addEventListener('keydown', k); const off = platform.onMenu?.((id) => { if (id === 'open') document.querySelector<HTMLButtonElement>('[data-open]')?.click(); else if (id === 'find') { setMenu(true); find.current?.focus(); } else go(`/${id}`); }); return () => { removeEventListener('keydown', k); off?.(); }; }, [platform]);
  // 앱에서는 바깥 링크를 기본 브라우저로 넘긴다.
  useEffect(() => { if (!platform.openUrl) return; const f = (e: MouseEvent) => { const a = (e.target as HTMLElement).closest?.('a[href^="http"]') as HTMLAnchorElement | null; if (a) { e.preventDefault(); void platform.openUrl!(a.href); } }; addEventListener('click', f); return () => removeEventListener('click', f); }, [platform]);
  const [, kind, id, sub] = route.split('/'); const tool = kind === 't' ? findTool(id) : undefined; const wf = useWorkflow(kind === 'w' ? id ?? '' : '');
  const title = tool ? tr(tool.name) : kind === 'w' ? (wf.w ? tr(wf.w.name) : x('워크플로우', 'Workflows')) : kind === 'settings' ? x('설정', 'Settings') : kind === 'history' ? x('작업 기록', 'History') : kind === 'mac' && platform.macApp ? x('Mac 앱', 'Mac app') : ''; useEffect(() => { document.title = title ? `${title} · ${x('지송 툴박스', 'Jisong Toolbox')}` : x('지송 툴박스', 'Jisong Toolbox'); }, [title, lang]);
  const cur = tool?.category ?? (kind === 'c' ? id : undefined); const link = (to: string, icon: Name, label: string, on: boolean) => <li key={to}><a href={`#${to}`} aria-current={on ? 'page' : undefined}><Ico name={icon} />{label}</a></li>; const hits = q ? searchTools(q) : [];
  return <Ctx.Provider value={ctx}><a className="j-skip" href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>{x('본문으로 건너뛰기', 'Skip to content')}</a>
    <div className="j-shell"><header className="j-sidebar" data-open={menu || undefined}><a className="j-brand" href="#/"><img src="icon.svg" alt="" /><span>{x('지송 툴박스', 'Jisong Toolbox')}</span></a><span className="j-menu-btn"><IconBtn icon={menu ? 'close' : 'menu'} label={x('메뉴', 'Menu')} pressed={menu} sm={false} onClick={() => setMenu(!menu)} /></span>
      <nav aria-label={x('도구', 'Tools')}><div className="j-search jt-find"><Ico name="search" /><input ref={find} className="j-input" type="search" value={q} aria-label={x('도구 찾기', 'Find a tool')} placeholder={x('찾기 ⌘K', 'Find ⌘K')} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && hits[0] && !e.nativeEvent.isComposing) { go(`/t/${hits[0].id}`); setQ(''); } else if (e.key === 'Escape') setQ(''); }} /></div>
        {q ? <ul className="j-nav" role="status">{hits.length ? hits.slice(0, 12).map((d) => <li key={d.id}><a href={`#/t/${d.id}`} onClick={() => setQ('')}><Ico name={CAT_ICON[d.category]} />{tr(d.name)}</a></li>) : <li className="jt-muted jt-pad">{x('찾는 도구가 없습니다.', 'No tools found.')}</li>}</ul>
          : <><ul className="j-nav">{link('/', 'home', x('홈', 'Home'), route === '/')}{link('/w', 'flow', x('워크플로우', 'Workflows'), kind === 'w')}</ul><ul className="j-nav jt-cats">{CATEGORIES.map((c) => <li key={c.id}><a href={`#/c/${c.id}`} aria-current={cur === c.id && !tool ? 'page' : undefined}><Ico name={CAT_ICON[c.id]} />{tr(c.name)}</a>{cur === c.id && <ul>{TOOLS.filter((d) => d.category === c.id).map((d) => <li key={d.id}><a href={`#/t/${d.id}`} aria-current={d.id === tool?.id ? 'page' : undefined}>{tr(d.name)}</a></li>)}</ul>}</li>)}</ul><ul className="j-nav">{link('/history', 'clock', x('작업 기록', 'History'), kind === 'history')}{link('/settings', 'gear', x('설정', 'Settings'), kind === 'settings')}{platform.macApp && link('/mac', 'download', x('Mac 앱 받기', 'Get the Mac app'), kind === 'mac')}</ul></>}
        <div className="jt-lang"><button type="button" className="j-btn j-btn--ghost j-btn--sm" lang={lang === 'ko' ? 'en' : 'ko'} onClick={() => setState({ lang: lang === 'ko' ? 'en' : 'ko' })}>{lang === 'ko' ? 'English' : '한국어'}</button></div></nav></header>
      <main id="main" ref={main} tabIndex={-1} className="j-content">{tool ? <ToolPage key={tool.id + seq} def={tool} /> : kind === 'w' && wf.w ? (sub === 'edit' && wf.own ? <WorkflowEdit w={wf.w} /> : <WorkflowRun key={wf.w.id + seq} w={wf.w} own={wf.own} />) : kind === 'w' && !id ? <WorkflowList /> : kind === 'settings' ? <Settings /> : kind === 'history' ? <History /> : kind === 'mac' && platform.macApp ? <MacApp /> : <>{route !== '/' && kind !== 'c' && <p className="j-callout j-callout--warn" role="alert"><Ico name="alert" /><span>{x('없는 주소입니다. 아래에서 골라 주세요.', 'That page does not exist. Choose below.')}</span></p>}<Home key={route + seq} only={kind === 'c' ? id : undefined} /></>}</main></div>
    <div className="j-toasts" role="status" aria-live="polite">{note && <div className="j-toast" key={note.id}><span>{note.s}</span><button type="button" aria-label={x('알림 닫기', 'Dismiss')} onClick={() => setNote(undefined)}>×</button></div>}</div></Ctx.Provider>;
}
