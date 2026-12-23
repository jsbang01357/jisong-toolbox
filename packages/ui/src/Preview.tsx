import { useEffect, useState, type ReactNode } from 'react';
import { sizeOf, decodeText, IMAGE_KINDS, MIME, runJob, TEXT_KINDS, type FileItem, type View } from '@jt/core';
import { getTool } from '@jt/tools';
import { useApp } from './context.ts';
import { useT } from './i18n.tsx';
import { headOf } from './intake.ts';

export const canPreview = (f: FileItem) => (f.ref && !TEXT_KINDS.includes(f.kind) ? f.ref.type === 'blob' && (f.kind === 'pdf' || IMAGE_KINDS.includes(f.kind)) : true) && (TEXT_KINDS.includes(f.kind) || IMAGE_KINDS.includes(f.kind) || ['pdf', 'docx', 'epub', 'xlsx', 'ico'].includes(f.kind));
const useUrl = (f: FileItem, on: boolean) => { const [u, set] = useState<string>(); useEffect(() => { if (!on) return; const x = URL.createObjectURL(f.ref?.type === 'blob' ? f.ref.blob.slice(0, f.ref.size, MIME[f.kind]) : new Blob([f.bytes as BlobPart], { type: MIME[f.kind] })); set(x); return () => URL.revokeObjectURL(x); }, [f, on]); return u; };
export const FRAME_CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:">`;
export const FRAME_CSS = 'body{font:16px/1.7 Pretendard,"Apple SD Gothic Neo",system-ui,sans-serif;margin:20px;color:#19243a;background:#fff;word-break:keep-all;overflow-wrap:break-word}table{border-collapse:collapse}td,th{border:1px solid #cdd7e6;padding:.35em .7em}pre,code{background:#f2f5fa;border-radius:4px}pre{padding:1em;overflow:auto}img{max-width:100%}blockquote{margin-left:0;padding-left:1em;border-left:3px solid #cdd7e6}';
/** 문서에서 꺼낸 HTML은 스크립트, 링크 이동, 외부 요청이 모두 막힌 틀 안에서만 보여 준다. */
export function SafeHtml({ html, title }: { html: string; title: string }) {
  const doc = /<html/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + FRAME_CSP) : `<!doctype html><head>${FRAME_CSP}<style>${FRAME_CSS}</style></head><body>${html}</body>`;
  return <iframe className="jt-frame" title={title} sandbox="" srcDoc={doc} />;
}
/** 앞부분만 잘라 읽으면 끝 글자가 깨질 수 있어 너그럽게 읽는다. */
const decodeHead = (b: Uint8Array) => { for (const e of ['utf-8', 'euc-kr']) try { return new TextDecoder(e, { fatal: true }).decode(b, { stream: true }); } catch { /* 다음 */ } return new TextDecoder().decode(b); };
export function Preview({ file }: { file: FileItem }) {
  const { x, tr } = useT(); const { exec, platform } = useApp(); const [head, setHead] = useState<Uint8Array>(); const [doc, setDoc] = useState<{ files: FileItem[]; views: View[]; error?: string }>(); const [bad, setBad] = useState(false);
  const isImg = IMAGE_KINDS.includes(file.kind) || file.kind === 'ico'; const url = useUrl(file, isImg || file.kind === 'pdf'); const viaTool = file.kind === 'docx' || file.kind === 'epub' ? 'doc-batch' : file.kind === 'xlsx' ? 'csv-preview' : undefined;
  useEffect(() => { if (!viaTool) return; const c = new AbortController(); setDoc(undefined); runJob(getTool(viaTool), [file], viaTool === 'doc-batch' ? { to: 'html' } : {}, exec, { signal: c.signal }).then((r) => { if (!c.signal.aborted) setDoc({ files: r.files, views: r.views, error: r.errors[0] && tr(r.errors[0].message) }); }, () => {}); return () => c.abort(); }, [file, viaTool]);
  useEffect(() => { let on = true; if (file.ref && TEXT_KINDS.includes(file.kind)) void headOf(file, 200_000, platform.host).then((b) => { if (on) setHead(b); }, () => {}); return () => { on = false; }; }, [file]);
  if (isImg) return bad ? <p className="jt-muted">{x('이 브라우저는 이 그림을 보여 주지 못합니다. 변환은 할 수 있습니다.', 'This browser cannot display the image, but it can still be converted.')}</p> : <div className="jt-checker"><img src={url} alt={file.name} onError={() => setBad(true)} /></div>;
  if (file.kind === 'pdf') return <iframe className="jt-frame jt-frame--tall" title={file.name} src={url} />;
  if (viaTool) return !doc ? <p className="jt-muted" role="status">{x('미리보기를 만드는 중', 'Preparing preview')}</p> : doc.error ? <p className="jt-muted">{doc.error}</p> : doc.files[0] ? <SafeHtml html={decodeText(doc.files[0].bytes).text} title={file.name} /> : <Views views={doc.views.slice(0, 1)} />;
  let text = ''; if (file.ref) text = head ? decodeHead(head) : ''; else try { text = decodeText(file.bytes.subarray(0, 200_000)).text; } catch { try { text = decodeText(file.bytes).text.slice(0, 200_000); } catch { return <p className="jt-muted">{x('글자 인코딩을 알 수 없습니다.', 'Unknown text encoding.')}</p>; } }
  if (file.kind === 'html' && !file.ref && file.bytes.length < 200_000 * 40) return <SafeHtml html={decodeText(file.bytes).text} title={file.name} />;
  return <><pre className="jt-pre" tabIndex={0}>{text || x('(내용 없음)', '(empty)')}</pre>{sizeOf(file) > 200_000 && <p className="jt-muted">{x('앞부분만 보여 줍니다. 저장한 파일에는 모두 들어 있습니다.', 'Only the beginning is shown. The saved file is complete.')}</p>}</>;
}

export function Views({ views }: { views: View[] }) { return <>{views.map((v, i) => <OneView key={i} v={v} />)}</>; }
function OneView({ v }: { v: View }): ReactNode {
  const { x, tr } = useT();
  if (v.type === 'text') return <div>{v.label && <h3 className="jt-h">{tr(v.label)}</h3>}<pre className="jt-pre" tabIndex={0}>{v.text}</pre></div>;
  if (v.type === 'stats') return <dl className="j-metrics jt-metrics">{v.items.map((m, i) => <div className="j-metric" key={i}><dt>{tr(m.label)}</dt><dd>{m.value}</dd>{m.note && <dd className="jt-muted">{tr(m.note)}</dd>}</div>)}</dl>;
  if (v.type === 'html') return <SafeHtml html={v.html} title={x('미리보기', 'Preview')} />;
  if (v.type === 'table') { const more = (v.total ?? v.rows.length) - v.rows.length; return <div className="j-table-wrap jt-table" tabIndex={0} role="region" aria-label={v.label ? tr(v.label) : x('표', 'Table')}><table className="j-table">{v.label && <caption>{tr(v.label)}</caption>}<thead><tr>{v.columns.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead><tbody>{v.rows.map((r, i) => <tr key={i}>{v.columns.map((_, k) => <td key={k}>{r[k] ?? ''}</td>)}</tr>)}</tbody></table>{more > 0 && <p className="jt-muted">{x(`${more.toLocaleString()}행 더 있습니다.`, `${more.toLocaleString()} more rows.`)}</p>}</div>; }
  if (v.type === 'diff') return <div><p className="jt-diffsum"><span className="j-badge j-badge--ok">+{v.added.toLocaleString()}</span> <span className="j-badge j-badge--danger">−{v.removed.toLocaleString()}</span> {!v.added && !v.removed && x('두 글이 같습니다.', 'The texts are identical.')}</p><pre className="jt-pre jt-diff" tabIndex={0}>{v.parts.map((p, i) => (p.op === 'add' ? <ins key={i}>{p.text}</ins> : p.op === 'del' ? <del key={i}>{p.text}</del> : <span key={i}>{p.text}</span>))}</pre></div>;
  const out: ReactNode[] = []; let at = 0; v.matches.forEach((m, i) => { out.push(v.text.slice(at, m.start), <mark key={i}>{v.text.slice(m.start, m.end)}</mark>); at = m.end; }); out.push(v.text.slice(at));
  return <div><p className="jt-diffsum" role="status">{x(`${v.matches.length.toLocaleString()}곳 일치`, `${v.matches.length.toLocaleString()} matches`)}</p><pre className="jt-pre" tabIndex={0}>{out}</pre>{v.matches.some((m) => m.groups.length) && <div className="j-table-wrap jt-table" tabIndex={0}><table className="j-table"><thead><tr><th scope="col">#</th><th scope="col">{x('일치한 글', 'Match')}</th>{v.matches[0].groups.map(([k]) => <th scope="col" key={k}>{x('묶음', 'Group')} {k}</th>)}</tr></thead><tbody>{v.matches.slice(0, 100).map((m, i) => <tr key={i}><td>{i + 1}</td><td>{v.text.slice(m.start, m.end)}</td>{m.groups.map(([k, g]) => <td key={k}>{g}</td>)}</tr>)}</tbody></table></div>}</div>;
}
