// jisong-design v1.0.0에서 복사함. 직접 고치지 말고 npm run sync:jds를 쓴다.
// CSS 클래스를 감싼 얇은 React 층. 모양은 전부 css/에 있고, 여기는 접근성 연결만 맡는다.
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ComponentProps, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import paths from './icons.json';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export type IconName = Exclude<keyof typeof paths, '$description'>;
export type Tone = 'info' | 'ok' | 'warn' | 'danger';

export function Icon({ name, size = 20, label, className }: { name: IconName; size?: number; label?: string; className?: string }) {
  return <svg className={cx('j-icon', className)} style={{ width: size, height: size }} viewBox="0 0 24 24" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}><path d={paths[name]} /></svg>;
}

type Look = { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' | 'lg'; block?: boolean };
const look = ({ variant = 'primary', size = 'md', block }: Look) => cx('j-btn', variant !== 'primary' && `j-btn--${variant}`, size !== 'md' && `j-btn--${size}`, block && 'j-btn--block');
export function Button({ variant, size, block, busy, className, disabled, ...p }: Look & { busy?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={cx(look({ variant, size, block }), className)} aria-busy={busy || undefined} disabled={disabled || busy} {...p} />;
}
export function ButtonLink({ variant, size, block, className, ...p }: Look & ComponentProps<'a'>) { return <a className={cx(look({ variant, size, block }), className)} {...p} />; }
/** 글자가 없는 버튼. label은 화면 낭독기가 읽으므로 필수다. */
export function IconButton({ icon, label, variant = 'ghost', size, className, ...p }: Look & { icon: IconName; label: string } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'>) {
  return <button type="button" className={cx(look({ variant, size }), 'j-btn--icon', className)} aria-label={label} title={label} {...p}><Icon name={icon} /></button>;
}

type FieldText = { label: ReactNode; hint?: ReactNode; error?: ReactNode };
function useField({ hint, error, required, label }: FieldText & { required?: boolean }, given?: string) {
  const auto = useId(); const id = given ?? auto;
  const describedBy = cx(hint ? `${id}-hint` : '', error ? `${id}-error` : '') || undefined;
  const wrap = (control: ReactNode) => <div className="j-field"><label className="j-field__label" htmlFor={id}>{label}{required && <span className="j-field__req" aria-hidden="true"> *</span>}</label>{control}{hint && <p className="j-field__hint" id={`${id}-hint`}>{hint}</p>}{error && <p className="j-field__error" id={`${id}-error`} role="alert">{error}</p>}</div>;
  return { wrap, control: { id, required, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined } as const };
}
export function Input({ label, hint, error, className, id, required, ...p }: FieldText & InputHTMLAttributes<HTMLInputElement>) { const f = useField({ label, hint, error, required }, id); return f.wrap(<input className={cx('j-input', className)} {...p} {...f.control} />); }
export function Textarea({ label, hint, error, className, id, required, ...p }: FieldText & TextareaHTMLAttributes<HTMLTextAreaElement>) { const f = useField({ label, hint, error, required }, id); return f.wrap(<textarea className={cx('j-textarea', className)} {...p} {...f.control} />); }
export function Select({ label, hint, error, className, id, required, ...p }: FieldText & SelectHTMLAttributes<HTMLSelectElement>) { const f = useField({ label, hint, error, required }, id); return f.wrap(<select className={cx('j-select', className)} {...p} {...f.control} />); }
export function Checkbox({ children, ...p }: InputHTMLAttributes<HTMLInputElement>) { return <label className="j-choice"><input type="checkbox" {...p} /><span>{children}</span></label>; }
export function Radio({ children, ...p }: InputHTMLAttributes<HTMLInputElement>) { return <label className="j-choice"><input type="radio" {...p} /><span>{children}</span></label>; }
export function Switch({ children, ...p }: InputHTMLAttributes<HTMLInputElement>) { return <label className="j-switch"><input type="checkbox" role="switch" {...p} /><span>{children}</span></label>; }

/** 숫자 조절. 값과 단위는 받은 그대로 보여 주고 반올림하거나 변환하지 않는다. */
export function ParameterInput({ label, unit, value, min, max, step, onValueChange, range = true, disabled }: { label: ReactNode; unit: string; value: number; min?: number; max?: number; step?: number; range?: boolean; disabled?: boolean; onValueChange: (v: number) => void }) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  return <div className="j-param"><label className="j-field__label" htmlFor={id}>{label}</label>
    <span className="j-param__value"><input id={id} className="j-input" type="number" inputMode="decimal" {...{ min, max, step, disabled }} value={draft ?? value} aria-describedby={`${id}-u`} onChange={(e) => { setDraft(e.target.value); if (e.target.value !== '' && Number.isFinite(e.target.valueAsNumber)) onValueChange(e.target.valueAsNumber); }} onBlur={() => setDraft(null)} /><span className="j-param__unit" id={`${id}-u`}>{unit}</span></span>
    {range && min !== undefined && max !== undefined && <input type="range" {...{ min, max, step, disabled, value }} aria-label={typeof label === 'string' ? `${label} (${unit})` : unit} onChange={(e) => onValueChange(e.target.valueAsNumber)} />}</div>;
}
export function DataUpload({ label, hint, onFiles, ...p }: { label: ReactNode; hint?: ReactNode; onFiles: (files: File[]) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'>) {
  const [over, setOver] = useState(false);
  return <label className="j-upload" data-over={over ? '' : undefined} onDragOver={() => setOver(true)} onDragLeave={() => setOver(false)} onDrop={() => setOver(false)}><Icon name="upload" /><strong>{label}</strong>{hint && <span className="j-field__hint">{hint}</span>}<input type="file" {...p} onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} /></label>;
}

export function Badge({ tone, children }: { tone?: Tone | 'accent'; children: ReactNode }) { return <span className={cx('j-badge', tone && `j-badge--${tone}`)}>{children}</span>; }
export function Callout({ tone = 'info', title, children }: { tone?: Tone; title?: ReactNode; children: ReactNode }) { return <div className={cx('j-callout', tone !== 'info' && `j-callout--${tone}`)} role={tone === 'danger' ? 'alert' : undefined}><Icon name={tone === 'ok' ? 'check' : tone === 'info' ? 'info' : 'alert'} />{title && <p className="j-callout__title">{title}</p>}<div>{children}</div></div>; }
export function Progress({ label, value, max = 100, text }: { label: string; value?: number; max?: number; text?: string }) { return <div className="j-progress"><div className="j-progress__head"><span>{label}</span><span>{text ?? (value === undefined ? '' : `${Math.round((value / max) * 100)}%`)}</span></div><progress aria-label={label} value={value} max={max} /></div>; }
export function Skeleton({ width = '100%', height = '1em' }: { width?: string; height?: string }) { return <span className="j-skeleton" aria-hidden="true" style={{ width, height }} />; }
export function Tooltip({ text, children }: { text: string; children: (id: string) => ReactNode }) { const id = useId(); const [off, setOff] = useState(false); return <span className="j-tip" data-dismissed={off ? '' : undefined} onKeyDown={(e) => e.key === 'Escape' && setOff(true)} onPointerLeave={() => setOff(false)} onBlur={() => setOff(false)}>{children(id)}<span className="j-tip__body" role="tooltip" id={id}>{text}</span></span>; }
export function Avatar({ name, src }: { name: string; src?: string }) { return <span className="j-avatar" role="img" aria-label={name}>{src ? <img src={src} alt="" /> : [...name].slice(0, 2).join('')}</span>; }
type StateProps = { title: ReactNode; children?: ReactNode; actions?: ReactNode };
export function EmptyState({ title, children, actions, icon = 'search' }: StateProps & { icon?: IconName }) { return <div className="j-state"><Icon name={icon} /><p className="j-state__title">{title}</p>{children && <p>{children}</p>}{actions && <div className="j-actions">{actions}</div>}</div>; }
export function ErrorState({ title, children, actions }: StateProps) { return <div className="j-state j-state--error" role="alert"><Icon name="alert" /><p className="j-state__title">{title}</p>{children && <p>{children}</p>}{actions && <div className="j-actions">{actions}</div>}</div>; }
export function LoadingState({ title = '불러오는 중' }: { title?: string }) { return <div className="j-state" role="status"><span className="j-spinner" aria-hidden="true" /><p className="j-state__title">{title}</p></div>; }

export function Tabs({ label, items, value, onChange }: { label: string; items: { id: string; label: ReactNode; content: ReactNode }[]; value?: string; onChange?: (id: string) => void }) {
  const base = useId(); const [own, setOwn] = useState(items[0]?.id); const cur = value ?? own; const list = useRef<HTMLDivElement>(null);
  const pick = (id: string) => { setOwn(id); onChange?.(id); };
  const key = (e: KeyboardEvent) => { const i = items.findIndex((t) => t.id === cur); const n = ({ ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 } as Record<string, number>)[e.key]; if (n === undefined) return; e.preventDefault(); const k = (n + items.length) % items.length; pick(items[k].id); (list.current?.children[k] as HTMLElement)?.focus(); };
  return <div><div className="j-tabs" role="tablist" aria-label={label} ref={list} onKeyDown={key}>{items.map((t) => <button key={t.id} type="button" className="j-tab" role="tab" id={`${base}-${t.id}`} aria-controls={`${base}-${t.id}-p`} aria-selected={t.id === cur} tabIndex={t.id === cur ? 0 : -1} onClick={() => pick(t.id)}>{t.label}</button>)}</div>
    {items.map((t) => <div key={t.id} className="j-tabpanel" role="tabpanel" id={`${base}-${t.id}-p`} aria-labelledby={`${base}-${t.id}`} hidden={t.id !== cur}>{t.content}</div>)}</div>;
}
/** 네이티브 dialog. 초점 가두기, Esc, 초점 되돌리기를 브라우저가 맡는다. */
export function Dialog({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null); const id = useId();
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return <dialog className="j-dialog" ref={ref} aria-labelledby={id} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}><div className="j-dialog__head"><h2 id={id}>{title}</h2><IconButton icon="close" label="닫기" onClick={() => ref.current?.close()} /></div><div className="j-dialog__body">{children}</div>{footer && <div className="j-dialog__foot">{footer}</div>}</dialog>;
}

export type Column<T> = { key: string; header: ReactNode; cell: (row: T) => ReactNode; numeric?: boolean };
export function DataTable<T>({ caption, columns, rows, rowKey, empty = '표시할 자료가 없습니다.' }: { caption: ReactNode; columns: Column<T>[]; rows: T[]; rowKey: (row: T, i: number) => string | number; empty?: ReactNode }) {
  return <div className="j-table-wrap" tabIndex={0} role="region" aria-label={typeof caption === 'string' ? caption : undefined}><table className="j-table"><caption>{caption}</caption><thead><tr>{columns.map((c) => <th key={c.key} scope="col" className={c.numeric ? 'j-num' : undefined}>{c.header}</th>)}</tr></thead><tbody>{rows.length ? rows.map((r, i) => <tr key={rowKey(r, i)}>{columns.map((c) => <td key={c.key} className={c.numeric ? 'j-num' : undefined}>{c.cell(r)}</td>)}</tr>) : <tr><td colSpan={columns.length}>{empty}</td></tr>}</tbody></table></div>;
}
export function Metrics({ items }: { items: { label: ReactNode; value: ReactNode; unit?: string; note?: ReactNode }[] }) { return <dl className="j-metrics">{items.map((m, i) => <div className="j-metric" key={i}><dt>{m.label}</dt><dd>{m.value}{m.unit && <small>{m.unit}</small>}</dd>{m.note && <dd className="j-metric__note">{m.note}</dd>}</div>)}</dl>; }
export function ChartContainer({ title, description, children, table }: { title: ReactNode; description?: ReactNode; children: ReactNode; table?: ReactNode }) { return <figure className="j-chart"><figcaption>{title}{description && <small>{description}</small>}</figcaption><div className="j-chart__plot">{children}</div>{table && <details><summary>표로 보기</summary>{table}</details>}</figure>; }
export function Panel({ title, actions, children, as: As = 'section' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; as?: 'section' | 'div' | 'article' }) { return <As className="j-panel">{(title || actions) && <div className="j-panel__head">{title && <h2>{title}</h2>}{actions}</div>}{children}</As>; }
export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) { return <nav className="j-breadcrumb" aria-label="현재 위치"><ol>{items.map((c, i) => <li key={i}>{c.href && i < items.length - 1 ? <a href={c.href}>{c.label}</a> : <span aria-current="page">{c.label}</span>}</li>)}</ol></nav>; }
export function CodeBlock({ code, label = '코드' }: { code: string; label?: string }) { const [done, setDone] = useState(false); return <div className="j-code"><pre tabIndex={0} aria-label={label}><code>{code}</code></pre><Button className="j-code__copy" size="sm" variant="secondary" onClick={() => navigator.clipboard.writeText(code).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}><span aria-live="polite">{done ? '복사함' : '복사'}</span></Button></div>; }
