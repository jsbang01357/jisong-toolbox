import { createContext, useContext } from 'react';
import { JobQueue, type Exec } from '@jt/core';
import type { AppPlatform } from './platform.ts';
export interface Engines { base: string; versions: Record<string, { v: string; size: number }>; /** 오프라인용으로 엔진을 모두 받는다. 웹에만 있다. */ downloadAll?: (on: (done: number, total: number) => void) => Promise<void>; cached?: () => Promise<{ have: number; total: number }> }
export interface AppCtx { platform: AppPlatform; exec: Exec; engines: Engines; toast: (s: string) => void; go: (path: string) => void; queue: JobQueue }
/** 화면을 옮겨도 계속 도는 작업 큐. 창을 닫으면 사라진다. */
export const queue = new JobQueue(2);
export const Ctx = createContext<AppCtx>(null!); export const useApp = () => useContext(Ctx);
