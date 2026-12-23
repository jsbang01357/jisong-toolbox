import { createContext, useContext } from 'react';
import type { Exec } from '@jt/core';
import type { AppPlatform } from './platform.ts';
export interface Engines { base: string; versions: Record<string, { v: string; size: number }>; /** 오프라인용으로 엔진을 모두 받는다. 웹에만 있다. */ downloadAll?: (on: (done: number, total: number) => void) => Promise<void>; cached?: () => Promise<{ have: number; total: number }> }
export interface AppCtx { platform: AppPlatform; exec: Exec; engines: Engines; toast: (s: string) => void; go: (path: string) => void }
export const Ctx = createContext<AppCtx>(null!); export const useApp = () => useContext(Ctx);
