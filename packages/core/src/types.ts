/** 화면과 오류 문구는 항상 한국어·영어를 함께 적는다. */
export type Lang = 'ko' | 'en';
export type L10n = { ko: string; en: string };
export const t = (s: L10n | string, lang: Lang): string => (typeof s === 'string' ? s : s[lang]);
export const L = (ko: string, en: string): L10n => ({ ko, en });

export type Kind =
  | 'md' | 'docx' | 'html' | 'epub' | 'pdf' | 'txt'
  | 'csv' | 'tsv' | 'json' | 'yaml' | 'xlsx'
  | 'png' | 'jpeg' | 'webp' | 'avif' | 'gif' | 'svg' | 'bmp' | 'heic' | 'tiff' | 'ico'
  | 'zip' | 'bib' | 'csl' | 'other';

export interface FileItem {
  /** 결과 이름. 폴더 단위 작업에서는 'a/b.md'처럼 상대 경로가 된다. */
  name: string;
  bytes: Uint8Array;
  kind: Kind;
  /** 문서가 참조하는 그림 등. 다음 단계와 저장할 때 함께 움직인다. name은 문서 기준 상대 경로. */
  attachments?: FileItem[];
}

export type Json = string | number | boolean | null;
export type OptionValue = Json | FileItem;
export type Options = Record<string, OptionValue>;

interface OptionBase { key: string; label: L10n; hint?: L10n; advanced?: boolean; showIf?: (o: Options) => boolean }
export type OptionDef = OptionBase & (
  | { type: 'select'; default: string; choices: { value: string; label: L10n | string }[] }
  | { type: 'bool'; default: boolean }
  | { type: 'number'; default: number; min?: number; max?: number; step?: number; unit?: string }
  | { type: 'text'; default: string; placeholder?: string; multiline?: boolean }
  | { type: 'file'; accept: Kind[] }
);

export type Category = 'document' | 'pdf' | 'image' | 'text' | 'data' | 'dev';
export type Platform = 'web' | 'desktop' | 'cli';
export type Support = 'full' | 'limited' | 'none';

/** 결과를 파일 말고 화면에서 바로 보여 줄 때 쓰는 모양. */
export type View =
  | { type: 'text'; text: string; label?: L10n }
  | { type: 'table'; columns: string[]; rows: string[][]; total?: number; label?: L10n }
  | { type: 'stats'; items: { label: L10n; value: string; note?: L10n }[] }
  | { type: 'diff'; parts: { op: 'same' | 'add' | 'del'; text: string }[]; added: number; removed: number }
  | { type: 'html'; html: string }
  | { type: 'matches'; text: string; matches: { start: number; end: number; groups: [string, string][] }[] };

export type NoteLevel = 'info' | 'warn';
export interface Note { level: NoteLevel; message: L10n; file?: string }

export interface ToolResult { files: FileItem[]; views?: View[] }

export interface AssetLoader {
  /** 압축을 푼 바이트. name은 assets/engines 안의 이름(.gz 제외). */
  load(name: string): Promise<Uint8Array>;
  /** pdf.js처럼 스스로 파일을 찾는 라이브러리에 넘길 기준 주소. */
  baseUrl(dir: string): string;
}

/** 데스크톱·CLI만 가진 능력. 웹에서는 undefined이고, 도구는 없을 때의 대체 경로를 반드시 갖는다. */
export interface HostBridge {
  pandoc?(req: NativePandocRequest): Promise<Uint8Array>;
  ocr?(png: Uint8Array, langs: string[]): Promise<{ text: string; confidence: number }>;
}
export interface NativePandocRequest {
  from: string; to: string; input: Uint8Array;
  flags: Record<string, string | number | boolean>;
  /** 옵션 이름 → 파일. bibliography, csl, reference-doc, epub-cover-image만 허용한다. */
  files: Record<string, { name: string; bytes: Uint8Array }>;
}

export interface EngineSettings { pandoc: 'auto' | 'builtin' | 'native'; ocr: 'auto' | 'tesseract' | 'native' }

export interface ToolContext {
  platform: Platform;
  assets: AssetLoader;
  host?: HostBridge;
  settings: EngineSettings;
  signal: AbortSignal;
  progress(fraction: number, message?: L10n): void;
  note(level: NoteLevel, message: L10n): void;
}

export interface ToolDef {
  id: string;
  category: Category;
  name: L10n;
  desc: L10n;
  keywords?: string;
  /** 주 입력. 빈 배열이면 파일 없이 텍스트나 옵션만으로 실행한다. */
  accepts: Kind[] | 'any';
  /** 주 입력에 딸려 갈 수 있는 파일(그림, 참고문헌). */
  companions?: Kind[];
  /** each: 파일마다 한 번, all: 모든 파일을 한 번에 */
  mode: 'each' | 'all';
  minFiles?: number;
  /** 붙여넣은 글로도 쓸 수 있으면 그 글의 종류. */
  textInput?: Kind;
  /** 입력이 바뀌면 바로 다시 계산한다. */
  live?: boolean;
  /** 전용 화면이 있는 도구. */
  panel?: 'diff' | 'crop' | 'metadata';
  options: OptionDef[];
  produces(input: Kind | undefined, o: Options): Kind[];
  engine: string;
  support: Record<Platform, Support>;
  /** 플랫폼별 제한이나 서식 손실을 미리 알린다. */
  notice?: L10n;
  /** WASM을 크게 쓰는 도구는 동시에 두 개까지만 돌린다. */
  heavy?: boolean;
  sample?: string;
  run(ctx: ToolContext, inputs: FileItem[], o: Options): Promise<ToolResult>;
}

export class ToolError extends Error {
  code: string; l10n: L10n;
  constructor(code: string, l10n: L10n, cause?: unknown) { super(l10n.ko, { cause }); this.name = 'ToolError'; this.code = code; this.l10n = l10n; }
}
export const fail = (code: string, ko: string, en: string): never => { throw new ToolError(code, L(ko, en)); };
