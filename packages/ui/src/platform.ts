import type { FileItem, HostBridge } from '@jt/core';

export interface Saved { /** 사람에게 보여 줄 저장 위치. 웹에서는 비어 있다. */ dir?: string; paths: string[]; cancelled?: boolean }
export interface Dropped { files: FileItem[]; skipped: { name: string; reason: string }[]; tool?: string }
/** 웹과 macOS 앱이 다르게 하는 일만 모았다. 화면 코드는 이것만 보고 플랫폼을 구분한다. */
export interface AppPlatform {
  kind: 'web' | 'desktop';
  version: string;
  host?: HostBridge;
  /** 설치된 Pandoc 버전. 없으면 undefined. */
  pandocVersion?: string;
  save(files: FileItem[], bundle: string, ask?: boolean): Promise<Saved>;
  /** 네이티브 열기 창. 웹은 undefined이고 <input type=file>을 쓴다. */
  open?(o: { folder?: boolean; multiple?: boolean }): Promise<Dropped | undefined>;
  /** Finder에서 끌어다 놓거나 앱으로 연 파일. */
  onFiles?(cb: (d: Dropped) => void, over: (on: boolean) => void): () => void;
  reveal?(path: string): Promise<void>;
  outputDir?: { get(): Promise<string>; choose(): Promise<string | undefined>; reset(): Promise<string> };
  quickAction?: { installed(): Promise<boolean>; set(on: boolean): Promise<void> };
  /** 바깥 주소는 기본 브라우저로 연다. */
  openUrl?(url: string): Promise<void>;
  /** 웹에서만: Mac 앱을 받는 주소의 앞부분. */
  macApp?: string;
  onMenu?(cb: (id: string) => void): () => void;
}
/** GPL이라 앱을 나눠 주는 화면에는 이 링크를 함께 둔다. */
export const SOURCE_URL = 'https://github.com/jsbang01357/jisong-toolbox';
