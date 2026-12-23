import { useEffect } from 'react';
import { runGraph, type Exec, type FileItem } from '@jt/core';
import { findGraph, findTool } from '@jt/tools';
import { queue } from './context.ts';
import { say } from './i18n.tsx';
import type { AppPlatform, WatchRule } from './platform.ts';
import { lanes } from './runner.ts';
import { addHistory, getState } from './store.ts';

/** 폴더에서 온 파일을 큐에 넣고, 끝나면 정한 폴더에 저장하거나 이유를 남긴다. 어떻게 끝나든 done을 한 번 부른다. */
export async function takeFiles(watch: NonNullable<AppPlatform['watch']>, exec: Exec, rule: WatchRule, files: FileItem[]) {
  const g = getState().flows.find((k) => k.id === rule.flow) ?? findGraph(rule.flow); if (!g) { await watch.done(rule, [], say('워크플로우가 지워졌습니다.', 'The workflow was deleted.')); return; }
  const name = typeof g.name === 'string' ? g.name : say(g.name.ko, g.name.en);
  await new Promise<void>((end) => {
    let over = false; const finish = (out: FileItem[], why?: string) => { if (over) return; over = true; off(); void watch.done(rule, out, why).catch(() => {}).finally(end); };
    // 넣는 순간 구독자가 불리므로 번호를 받은 뒤에 구독한다
    const id = queue.add({ title: g.name, detail: say(`폴더에서 ${files.length}개`, `${files.length} from folder`), link: `/w/${g.id}`, run: (h) => runGraph(g, files, findTool, exec, { ...h, concurrency: lanes }),
      onDone: (r) => { if (!r.files.length) return; addHistory({ workflow: g.id, name, count: r.files.length, errors: r.errors.length, ms: r.ms, files: files.map((f) => f.name) }); finish(r.files, r.errors.length ? say(`${r.errors.length}개는 처리하지 못했습니다.`, `${r.errors.length} could not be processed.`) : undefined); } });
    const off = queue.subscribe(() => { const j = queue.jobs.find((k) => k.id === id); if (j && ['pending', 'running', 'paused'].includes(j.state)) return; const m = j?.result?.errors[0]?.message; if (j?.state === 'completed' || j?.state === 'partial') { if (!j.result?.files.length) finish([], say('나온 파일이 없습니다.', 'No files were produced.')); return; } finish([], j?.error ?? (m ? say(m.ko, m.en) : say('취소했습니다.', 'Cancelled.'))); });
  });
}
/** 앱이 폴더에서 새 파일을 알려 주면 처리한다. 어느 화면에 있든 돈다. */
export function useWatcher(platform: AppPlatform, exec: Exec) { useEffect(() => platform.watch?.onTake((rule, d) => takeFiles(platform.watch!, exec, rule, d.files)), [platform, exec]); }

/** 켜 두었으면 큐의 일이 끝날 때 알린다. 파일 이름은 적지 않는다. */
export function useNotify(platform: AppPlatform) {
  useEffect(() => { if (!platform.notify) return; const live = new Set<number>(); return queue.subscribe(() => { for (const j of queue.jobs) { if (['running', 'paused', 'pending'].includes(j.state)) { live.add(j.id); continue; } if (!live.delete(j.id) || j.state === 'cancelled' || !getState().notify) continue; const n = j.result?.files.length ?? 0; void platform.notify!(typeof j.title === 'string' ? j.title : say(j.title.ko, j.title.en), j.state === 'completed' ? say(`끝났습니다. 결과 ${n}개`, `Finished with ${n} results`) : say('처리하지 못한 파일이 있습니다.', 'Some files could not be processed.')).catch(() => {}); } }); }, [platform]);
}
