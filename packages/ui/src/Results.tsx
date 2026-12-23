import { useState } from 'react';
import { sizeOf, accepts, baseName, formatBytes, stem, TEXT_KINDS, decodeText, type FileItem, type JobError, type Note, type View } from '@jt/core';
import { TOOLS } from '@jt/tools';
import { useApp } from './context.ts';
import { duration, useT } from './i18n.tsx';
import { Ico, IconBtn } from './icons.tsx';
import { handOff } from './intake.ts';
import { canPreview, Preview, Views } from './Preview.tsx';

export interface Outcome { files: FileItem[]; views: View[]; notes: Note[]; errors: JobError[]; ms: number; cancelled: boolean; failed?: FileItem[] }
const size = (f: FileItem): number => sizeOf(f) + (f.attachments?.reduce((n, a) => n + sizeOf(a), 0) ?? 0);
export function useSave(bundle: string) {
  const { platform, toast } = useApp(); const { x } = useT(); const [saved, setSaved] = useState<{ dir?: string; path?: string }>();
  const save = async (files: FileItem[], ask = false) => { if (!files.length) return; try { const r = await platform.save(files, bundle, ask); if (r.cancelled) return; setSaved({ dir: r.dir, path: r.paths[0] }); toast(r.dir ? x(`${r.dir}에 저장했습니다.`, `Saved to ${r.dir}.`) : x('내려받기를 시작했습니다.', 'Download started.')); return r; } catch (e) { toast(x(`저장하지 못했습니다: ${(e as Error).message ?? e}`, `Could not save: ${(e as Error).message ?? e}`)); } };
  return { save, saved, setSaved };
}
function Row({ f, open, save }: { f: FileItem; open: boolean; save: (f: FileItem[]) => void }) {
  const { x } = useT(); const [show, setShow] = useState(open); const { toast } = useApp(); const isText = TEXT_KINDS.includes(f.kind) && !f.ref && f.bytes.length < 5e6;
  return <li className="jt-file"><div className="jt-file__row"><span className="jt-file__name"><strong>{f.name}</strong><span className="jt-muted">{formatBytes(size(f))}{f.attachments?.length ? x(` · 그림 등 ${f.attachments.length}개 함께`, ` · ${f.attachments.length} attached files`) : ''}</span></span><span className="jt-file__act">
    {canPreview(f) && <button type="button" className="j-btn j-btn--ghost j-btn--sm" aria-expanded={show} onClick={() => setShow(!show)}><Ico name="eye" size={18} />{show ? x('접기', 'Hide') : x('보기', 'View')}</button>}
    {isText && <IconBtn icon="copy" label={x(`${f.name} 내용 복사`, `Copy ${f.name}`)} onClick={async () => { try { await navigator.clipboard.writeText(decodeText(f.bytes).text.replace(/^\ufeff/, '')); toast(x('복사했습니다.', 'Copied.')); } catch { toast(x('복사할 수 없습니다. 직접 골라 복사해 주세요.', 'Copy failed. Select the text and copy it.')); } }} />}
    <IconBtn icon="download" label={x(`${f.name} 저장`, `Save ${f.name}`)} onClick={() => save([f])} /></span></div>{show && <div className="jt-file__body"><Preview file={f} /></div>}</li>;
}
export function Results({ r, bundle, toolId, onRetry }: { r: Outcome; bundle: string; toolId?: string; /** 실패한 것만 다시 한다. */ onRetry?: () => void }) {
  const { x, tr, lang } = useT(); const { platform, go } = useApp(); const { save, saved } = useSave(bundle); const warns = r.notes.filter((n) => n.level === 'warn'), infos = r.notes.filter((n) => n.level === 'info'); const isReport = (v: View) => v.type === 'table' && !!v.label && /^구조 비교/.test(typeof v.label === 'string' ? v.label : v.label.ko);
  const kinds = [...new Set(r.files.map((f) => f.kind))]; const next = kinds.length ? TOOLS.filter((d) => d.id !== toolId && d.accepts !== 'any' && d.accepts.length && kinds.every((k) => accepts(d, k)) && (d.minFiles ?? 1) <= r.files.length) : []; const views = r.views.filter((v) => !isReport(v)), reports = r.views.filter(isReport);
  return <div className="jt-results">
    {r.errors.length > 0 && <div className="j-callout j-callout--danger" role="alert"><Ico name="alert" /><strong className="j-callout__title">{r.files.length ? x(`${r.errors.length}개는 처리하지 못했습니다`, `${r.errors.length} could not be processed`) : x('처리하지 못했습니다', 'Could not process')}</strong><ul className="jt-notes">{r.errors.slice(0, 50).map((e, i) => <li key={i}>{e.file && <strong>{baseName(e.file)}: </strong>}{tr(e.message)}</li>)}</ul>{onRetry && <button type="button" className="j-btn j-btn--secondary j-btn--sm" onClick={onRetry}>{x('실패한 것만 다시 하기', 'Retry failed only')}</button>}</div>}
    {warns.length > 0 && <div className="j-callout j-callout--warn"><Ico name="alert" /><strong className="j-callout__title">{x('확인해 주세요', 'Please check')}</strong><ul className="jt-notes">{warns.slice(0, 50).map((n, i) => <li key={i}>{n.file && r.files.length > 1 && <strong>{baseName(n.file)}: </strong>}{tr(n.message)}</li>)}</ul></div>}
    {r.files.length > 0 && <><div className="jt-bar"><h2 className="jt-h2">{x(`결과 ${r.files.length}개`, `${r.files.length} result${r.files.length > 1 ? 's' : ''}`)}</h2><div className="j-actions"><button type="button" className="j-btn" onClick={() => save(r.files)} data-save><Ico name="download" size={18} />{platform.kind === 'desktop' ? x('저장', 'Save') : r.files.length > 1 || r.files[0].attachments?.length ? x('모두 저장 (ZIP)', 'Save all (ZIP)') : x('저장', 'Save')}</button>{platform.kind === 'desktop' && <button type="button" className="j-btn j-btn--secondary" onClick={() => save(r.files, true)}>{x('다른 폴더에…', 'Save to…')}</button>}{saved?.path && platform.reveal && <button type="button" className="j-btn j-btn--ghost" onClick={() => platform.reveal!(saved.path!)}><Ico name="folder" size={18} />{x('Finder에서 보기', 'Show in Finder')}</button>}</div></div>
      <ul className="jt-files">{r.files.slice(0, 300).map((f, i) => <Row key={f.name + i} f={f} open={r.files.length === 1 && canPreview(f) && !['docx', 'epub', 'xlsx'].includes(f.kind) && views.every((v) => v.type === 'stats')} save={save} />)}</ul>{r.files.length > 300 && <p className="jt-muted">{x('목록에는 300개까지 보입니다. 저장하면 모두 들어 있습니다.', 'The list shows 300 files; saving includes all of them.')}</p>}</>}
    <Views views={views} />
    {next.length > 0 && <label className="jt-next"><span>{x('이 결과를 이어서 쓰기', 'Continue with this result')}</span><select className="j-select" value="" onChange={(e) => { handOff(r.files); go(`/t/${e.target.value}`); }}><option value="">{x('도구 고르기', 'Choose a tool')}</option>{next.map((d) => <option key={d.id} value={d.id}>{tr(d.name)}</option>)}</select></label>}
    {(reports.length > 0 || infos.length > 0) && <details className="jt-adv"><summary>{x('변환 기록', 'Conversion log')} <span className="jt-muted">{duration(r.ms, lang)}</span></summary><Views views={reports} />{infos.length > 0 && <ul className="jt-notes">{infos.slice(0, 100).map((n, i) => <li key={i}>{n.file && r.files.length > 1 && <strong>{baseName(n.file)}: </strong>}{tr(n.message)}</li>)}</ul>}</details>}
  </div>;
}
export const bundleName = (files: FileItem[], fallback: string) => (files.length === 1 ? stem(baseName(files[0].name)) : fallback);
