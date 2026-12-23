import { useEffect, useRef, useState } from 'react';
import { accepts, baseName, EXTENSION, formatBytes, sizeOf, totalSize, type FileItem, type ToolDef } from '@jt/core';
import { useApp } from './context.ts';
import { useT } from './i18n.tsx';
import { Ico, IconBtn } from './icons.tsx';
import { fromDrop, fromInput } from './intake.ts';
import type { Dropped } from './platform.ts';
import { canPreview, Preview } from './Preview.tsx';
import { SampleButton } from './samples.tsx';

/** 창 어디에 놓아도 받는다. 웹은 브라우저 이벤트를, 앱은 Finder 이벤트를 쓴다. */
export function useDrop(on: (d: Dropped) => void, source = false) {
  const { platform } = useApp(); const [over, setOver] = useState(false); const cb = useRef(on); cb.current = on;
  useEffect(() => {
    if (platform.onFiles) return platform.onFiles((d) => cb.current(d), setOver, source);
    let depth = 0; const has = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => { if (has(e)) { depth++; setOver(true); } }, leave = (e: DragEvent) => { if (has(e) && --depth <= 0) { depth = 0; setOver(false); } }, move = (e: DragEvent) => { if (has(e)) e.preventDefault(); };
    const drop = async (e: DragEvent) => { if (!has(e)) return; e.preventDefault(); depth = 0; setOver(false); cb.current(await fromDrop(e.dataTransfer!, source)); };
    addEventListener('dragenter', enter); addEventListener('dragleave', leave); addEventListener('dragover', move); addEventListener('drop', drop);
    return () => { removeEventListener('dragenter', enter); removeEventListener('dragleave', leave); removeEventListener('dragover', move); removeEventListener('drop', drop); };
  }, [platform, source]);
  return over;
}
export const extList = (d?: ToolDef) => (!d || d.accepts === 'any' ? undefined : [...d.accepts, ...(d.companions ?? [])].flatMap((k) => (k === 'jpeg' ? ['.jpg', '.jpeg'] : k === 'yaml' ? ['.yaml', '.yml'] : k === 'html' ? ['.html', '.htm'] : k === 'md' ? ['.md', '.markdown'] : k === 'tiff' ? ['.tif', '.tiff'] : k === 'heic' ? ['.heic', '.heif'] : [`.${EXTENSION[k]}`])).join(','));
export function DropZone({ def, onAdd, over, compact, sample, onSample = onAdd }: { def?: ToolDef; onAdd: (d: Dropped) => void; over: boolean; compact?: boolean; /** 눌러서 넣어 볼 예시 파일 */ sample?: string[]; onSample?: (d: Dropped) => void }) {
  const { x } = useT(); const { platform, toast } = useApp(); const file = useRef<HTMLInputElement>(null), dir = useRef<HTMLInputElement>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { dir.current?.setAttribute('webkitdirectory', ''); }, []);
  const run = async (p: Promise<Dropped | undefined>) => { setBusy(true); try { const r = await p; if (r) onAdd(r); } catch (e) { toast(x(`열지 못했습니다: ${(e as Error).message ?? e}`, `Could not open: ${(e as Error).message ?? e}`)); } finally { setBusy(false); } };
  const open = (folder: boolean) => { if (platform.open) void run(platform.open({ folder, multiple: true, source: def?.source })); else (folder ? dir : file).current?.click(); };
  const kinds = !def || def.accepts === 'any' ? x('모든 파일', 'Any file') : def.accepts.map((k) => EXTENSION[k].toUpperCase()).join(', ');
  return <div className={`j-upload jt-drop${compact ? ' jt-drop--sm' : ''}`} data-over={over || undefined}>
    {!compact && <Ico name="upload" size={28} />}<strong>{over ? x('여기에 놓으세요', 'Drop here') : x('파일이나 폴더를 끌어다 놓으세요', 'Drop files or folders')}</strong>{!compact && <span className="jt-muted">{kinds}</span>}
    <div className="j-actions"><button type="button" className="j-btn j-btn--secondary j-btn--sm" data-open disabled={busy} aria-busy={busy || undefined} onClick={() => open(false)}>{x('파일 고르기', 'Choose files')}</button><button type="button" className="j-btn j-btn--ghost j-btn--sm" disabled={busy} onClick={() => open(true)}><Ico name="folder" size={18} />{x('폴더 고르기', 'Choose folder')}</button>{!!sample?.length && <SampleButton names={sample} onAdd={onSample} />}</div>
    <input ref={file} type="file" multiple hidden tabIndex={-1} data-file accept={extList(def)} aria-label={x('파일 고르기', 'Choose files')} onChange={async (e) => { const i = e.target; if (i.files?.length) await run(fromInput(i.files, def?.source)); i.value = ''; }} /><input ref={dir} type="file" multiple hidden tabIndex={-1} aria-label={x('폴더 고르기', 'Choose folder')} onChange={async (e) => { const i = e.target; if (i.files?.length) await run(fromInput(i.files, def?.source)); i.value = ''; }} />
  </div>;
}
export function FileList({ files, set, def }: { files: FileItem[]; set: (f: FileItem[]) => void; def?: ToolDef }) {
  const { x } = useT(); const [show, setShow] = useState<FileItem>(); if (!files.length) return null; const order = def?.mode === 'all' && files.length > 1; const total = totalSize(files);
  const move = (i: number, d: number) => { const n = [...files]; const [f] = n.splice(i, 1); n.splice(i + d, 0, f); set(n); };
  return <div><div className="jt-bar jt-bar--sm"><span className="jt-muted" role="status">{x(`${files.length}개`, `${files.length} file${files.length > 1 ? 's' : ''}`)} · {formatBytes(total)}</span><span className="j-actions">{order && <button type="button" className="j-btn j-btn--ghost j-btn--sm" onClick={() => set([...files].sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true })))}>{x('이름순', 'Sort by name')}</button>}<button type="button" className="j-btn j-btn--ghost j-btn--sm" onClick={() => set([])}>{x('모두 빼기', 'Clear')}</button></span></div>
    <ul className="jt-files jt-files--in">{files.slice(0, 200).map((f, i) => { const side = def && !accepts(def, f.kind); const ok = !side || def.companions?.includes(f.kind); return <li className="jt-file" key={f.name + i}><div className="jt-file__row"><span className="jt-file__name"><strong title={f.name}>{baseName(f.name)}</strong><span className="jt-muted">{formatBytes(sizeOf(f))}{side && ok && x(' · 본문에 함께 넣음', ' · used by the document')}{!ok && <span className="jt-bad">{x(' · 이 도구에서 쓸 수 없는 형식', ' · not supported here')}</span>}</span></span><span className="jt-file__act">
      {order && <><IconBtn icon="up" label={x(`${baseName(f.name)} 위로`, `Move ${baseName(f.name)} up`)} disabled={!i} onClick={() => move(i, -1)} /><IconBtn icon="down" label={x(`${baseName(f.name)} 아래로`, `Move ${baseName(f.name)} down`)} disabled={i === files.length - 1} onClick={() => move(i, 1)} /></>}
      {canPreview(f) && <IconBtn icon="eye" label={x(`${baseName(f.name)} 미리보기`, `Preview ${baseName(f.name)}`)} pressed={show === f} onClick={() => setShow(show === f ? undefined : f)} />}<IconBtn icon="close" label={x(`${baseName(f.name)} 빼기`, `Remove ${baseName(f.name)}`)} onClick={() => set(files.filter((_, k) => k !== i))} /></span></div>{show === f && <div className="jt-file__body"><Preview file={f} /></div>}</li>; })}</ul>{files.length > 200 && <p className="jt-muted">{x('목록에는 200개까지 보입니다. 처리할 때는 모두 씁니다.', 'The list shows 200 files; all of them are processed.')}</p>}</div>;
}
