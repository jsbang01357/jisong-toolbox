import { useState } from 'react';
import { makeFile } from '@jt/core';
import { SAMPLE_FILES } from '@jt/tools';
import { useApp } from './context.ts';
import { useT } from './i18n.tsx';
import type { Dropped } from './platform.ts';

/** 예시는 앱과 같은 곳에 있는 파일이다. 웹은 처음 쓸 때 받고, Mac 앱에는 들어 있다. */
export async function loadSamples(names: string[]): Promise<Dropped> {
  return { files: await Promise.all(names.map(async (n) => { const r = await fetch(new URL(`samples/${SAMPLE_FILES[n]}`, document.baseURI)); if (!r.ok) throw new Error(n); return makeFile(n, new Uint8Array(await r.arrayBuffer())); })), skipped: [] };
}
export function SampleButton({ names, onAdd, id, children, solid }: { names: string[]; onAdd: (d: Dropped) => void; id?: string; children?: string; solid?: boolean }) {
  const { x } = useT(); const { toast } = useApp(); const [busy, setBusy] = useState(false);
  return <button type="button" className={`j-btn ${solid ? 'j-btn--secondary' : 'j-btn--ghost'} j-btn--sm`} data-sample={id ?? ''} disabled={busy} aria-busy={busy || undefined} onClick={async () => { setBusy(true); try { onAdd(await loadSamples(names)); } catch { toast(x('예시 파일을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.', 'Could not load the example files. Check your connection.')); } finally { setBusy(false); } }}>{children ?? x('예시 넣기', 'Try an example')}</button>;
}
