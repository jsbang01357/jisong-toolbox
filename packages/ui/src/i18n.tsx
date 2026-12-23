import { t, type L10n } from '@jt/core';
import { getState, useStore } from './store.ts';
/** x('한국어', 'English')처럼 두 말을 항상 함께 적는다. 한쪽이 빠지는 일이 없다. */
export function useT() { const lang = useStore((s) => s.lang); return { lang, x: (ko: string, en: string) => (lang === 'ko' ? ko : en), tr: (s: L10n | string) => t(s, lang) }; }
export const say = (ko: string, en: string) => (getState().lang === 'ko' ? ko : en);
export const duration = (ms: number, lang: 'ko' | 'en') => (ms < 1000 ? `${Math.max(1, Math.round(ms))}ms` : lang === 'ko' ? `${(ms / 1000).toFixed(1)}초` : `${(ms / 1000).toFixed(1)}s`);
