import { useEffect } from 'react';
import { runGraph, type Exec } from '@jt/core';
import { findGraph, findTool } from '@jt/tools';
import { queue } from './context.ts';
import { say } from './i18n.tsx';
import type { AppPlatform } from './platform.ts';
import { lanes } from './runner.ts';
import { addHistory, getState } from './store.ts';

/** 앱이 폴더에서 새 파일을 알려 주면 큐에 넣고, 끝나면 정한 폴더에 저장한다. 화면과 상관없이 돈다. */
export function useWatcher(platform: AppPlatform, exec: Exec) {
  useEffect(() => platform.watch?.onTake(async (rule, d) => {
    const g = getState().flows.find((k) => k.id === rule.flow) ?? findGraph(rule.flow); if (!g) { await platform.watch!.done(rule, [], say('워크플로우가 지워졌습니다.', 'The workflow was deleted.')); return; } if (!d.files.length) return; const name = say(typeof g.name === 'string' ? g.name : g.name.ko, typeof g.name === 'string' ? g.name : g.name.en);
    await new Promise<void>((end) => { let over = false; const off = queue.subscribe(() => { const j = queue.jobs.find((k) => k.id === id); if (!j || over || !['failed', 'cancelled'].includes(j.state)) return; over = true; off(); const m = j.result?.errors[0]?.message; void platform.watch!.done(rule, [], j.error ?? (m ? say(m.ko, m.en) : say('취소했습니다.', 'Cancelled.'))).finally(end); });
      const id = queue.add({ title: g.name, detail: say(`폴더에서 ${d.files.length}개`, `${d.files.length} from folder`), link: `/w/${g.id}`, run: (h) => runGraph(g, d.files, findTool, exec, { ...h, concurrency: lanes }), onDone: (r) => { if (!r.files.length) return; over = true; off(); addHistory({ workflow: g.id, name, count: r.files.length, errors: r.errors.length, ms: r.ms, files: d.files.map((f) => f.name) }); void platform.watch!.done(rule, r.files, r.errors[0] ? say(`${r.errors.length}개는 처리하지 못했습니다.`, `${r.errors.length} could not be processed.`) : undefined).then(() => platform.notify?.(name, say(`결과 ${r.files.length}개를 저장했습니다.`, `Saved ${r.files.length} results.`))).catch(() => {}).finally(end); } }); });
  }), [platform, exec]);
}
