import type { ReactNode } from 'react';
import paths from './jds/icons.json';
import type { Category } from '@jt/core';
// JDS에 없는 것만 같은 규칙(24 격자, 선 1.8)으로 더한다.
const extra = {
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.9l-5.3 2.8 1.1-5.9L3.5 9.7l5.9-.8z', folder: 'M3 6h6l2 2h10v11H3z', play: 'M7 5l12 7-12 7z', plus: 'M12 5v14M5 12h14', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6',
  document: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', pdf: 'M6 3h8l4 4v14H6zM14 3v4h4M9 17v-5h1.5a1.5 1.5 0 0 1 0 3H9', image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9v.1', text: 'M5 6V4h14v2M12 4v16M9 20h6', data: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14', dev: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16', flow: 'M4 4h6v6H4zM14 14h6v6h-6zM7 10v4a3 3 0 0 0 3 3h4', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5l3 2', prep: 'M4 6h10M4 11h7M4 16h5M17 9l1.4 3.6L22 14l-3.6 1.4L17 19l-1.4-3.6L12 14l3.6-1.4z', queue: 'M4 6h16M4 12h16M4 18h9M17 15.5v5l4-2.5z', undo: 'M8 5L3.5 9.5 8 14M4 9.5h10a5 5 0 0 1 0 10h-3', redo: 'M16 5l4.5 4.5L16 14M20 9.5H10a5 5 0 0 0 0 10h3', rotate: 'M20 11a8 8 0 1 0-2.3 6M20 4v7h-7', pause: 'M8 5v14M16 5v14', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z',
} as const;
export type Name = keyof typeof extra | Exclude<keyof typeof paths, '$description'>;
export const Ico = ({ name, size = 20, fill }: { name: Name; size?: number; fill?: boolean }) => <svg className="j-icon" style={{ width: size, height: size, fill: fill ? 'currentColor' : undefined }} viewBox="0 0 24 24" aria-hidden="true"><path d={({ ...paths, ...extra } as Record<string, string>)[name]} /></svg>;
export const CAT_ICON: Record<Category, Name> = { document: 'document', pdf: 'pdf', image: 'image', text: 'text', data: 'data', dev: 'dev', prep: 'prep' };
export function IconBtn({ icon, label, onClick, pressed, disabled, fill, sm = true }: { icon: Name; label: string; onClick: () => void; pressed?: boolean; disabled?: boolean; fill?: boolean; sm?: boolean }): ReactNode { return <button type="button" className={`j-btn j-btn--ghost j-btn--icon ${sm ? 'j-btn--sm' : ''}`} aria-label={label} title={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}><Ico name={icon} size={18} fill={fill} /></button>; }
