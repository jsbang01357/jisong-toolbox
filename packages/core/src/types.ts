/** 화면과 오류 문구는 항상 한국어·영어를 함께 적는다. */
export type Lang = 'ko' | 'en';
export type L10n = { ko: string; en: string };
export const t = (s: L10n | string, lang: Lang): string => (typeof s === 'string' ? s : s[lang]);
export const L = (ko: string, en: string): L10n => ({ ko, en });

export type Kind =
  | 'md' | 'docx' | 'html' | 'epub' | 'pdf' | 'txt'
  | 'csv' | 'tsv' | 'json' | 'yaml' | 'xlsx'
  | 'png' | 'jpeg' | 'webp' | 'avif' | 'gif' | 'svg' | 'bmp' | 'heic' | 'tiff' | 'ico'
  | 'zip' | 'bib' | 'csl'
  | 'jsonl' | 'rtf' | 'odt' | 'tex' | 'adoc' | 'rst' | 'org' | 'textile' | 'xml' | 'opml' | 'typ' | 'pptx' | 'ipynb'
  | 'other';

/** 메모리에 올리지 않고 자리만 가리키는 큰 파일. 작업자에 그대로 넘길 수 있는 값만 담는다. */
export type FileRef = { type: 'blob'; blob: Blob; size: number } | { type: 'path'; path: string; size: number };

export interface FileItem {
  /** 결과 이름. 폴더 단위 작업에서는 'a/b.md'처럼 상대 경로가 된다. */
  name: string;
  bytes: Uint8Array;
  kind: Kind;
  /** 문서가 참조하는 그림 등. 다음 단계와 저장할 때 함께 움직인다. name은 문서 기준 상대 경로. */
  attachments?: FileItem[];
  /** 큰 파일은 여기에 자리만 적고 bytes는 비워 둔다. 읽을 때는 ctx.io나 loadItem을 쓴다. */
  ref?: FileRef;
}

/** 큰 파일의 일부를 읽는 통로. */
export interface Reader { size: number; read(start: number, end: number): Promise<Uint8Array> }
/** 결과를 조금씩 쓰는 통로. close가 돌려주는 파일은 bytes 대신 ref를 가질 수 있다. */
export interface Sink { write(chunk: Uint8Array): Promise<void>; close(): Promise<FileItem>; abort(): Promise<void> }
export interface FileIo { open(f: FileItem): Reader; sink(name: string, kind: Kind): Promise<Sink> }

export type Json = string | number | boolean | null;
export type OptionValue = Json | FileItem;
export type Options = Record<string, OptionValue>;

interface OptionBase { key: string; label: L10n; hint?: L10n; advanced?: boolean; showIf?: (o: Options) => boolean }
export type OptionDef = OptionBase & (
  | { type: 'select'; default: string; choices: { value: string; label: L10n | string }[] }
  | { type: 'bool'; default: boolean }
  | { type: 'number'; default: number; min?: number; max?: number; step?: number; unit?: string }
  | { type: 'text'; /** 암호처럼 화면에 가리고 어디에도 저장하지 않는 값 */ secret?: boolean; default: string; placeholder?: string; multiline?: boolean }
  | { type: 'file'; accept: Kind[] }
);

export type Category = 'document' | 'pdf' | 'image' | 'text' | 'data' | 'dev' | 'prep' | 'medical';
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
  ocr?(png: Uint8Array, langs: string[]): Promise<{ text: string; confidence: number; words?: OcrWord[] }>;
  /** 설치된 BookFrame으로 책을 조판한다. 사용자가 연결을 켠 때만 있다. */
  bookframe?(req: BookframeRequest): Promise<{ pdf: Uint8Array; report: string }>;
  /** 큰 파일을 나눠 읽고 임시 폴더에 나눠 쓴다. 데스크톱에만 있다. */
  readRange?(path: string, start: number, end: number): Promise<Uint8Array>;
  tempOpen?(name: string): Promise<{ id: number; path: string }>;
  tempWrite?(id: number, bytes: Uint8Array): Promise<void>;
  tempClose?(id: number, keep: boolean): Promise<void>;
}
/** 글자 인식으로 읽은 조각과 자리. 좌표는 왼쪽 위가 0이고 그림 크기에 대한 비율이다. */
export interface OcrWord { text: string; x: number; y: number; w: number; h: number }
export interface BookframeRequest { files: { name: string; bytes: Uint8Array }[]; config: string }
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
  io: FileIo;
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
  /** 고급 사용자나 Studio가 쓰는 도구. 홈의 간단한 목록에서는 뺀다. */
  /** 소스 폴더를 받는 도구. 읽을 때부터 .git, node_modules 같은 폴더를 건너뛰고 .gitignore는 함께 읽는다. */ source?: boolean; studio?: 'pdf' | 'document' | 'prep';
  /** 파일을 통째로 올리지 않고 나눠 처리한다. 큰 파일(ref)이 들어오면 run 대신 불린다. 정말로 나눠 처리할 때만 둔다. */
  stream?(ctx: ToolContext, inputs: FileItem[], o: Options): Promise<ToolResult | undefined>;
  run(ctx: ToolContext, inputs: FileItem[], o: Options): Promise<ToolResult>;
}

export class ToolError extends Error {
  code: string; l10n: L10n;
  constructor(code: string, l10n: L10n, cause?: unknown) { super(l10n.ko, { cause }); this.name = 'ToolError'; this.code = code; this.l10n = l10n; }
}
export const fail = (code: string, ko: string, en: string): never => { throw new ToolError(code, L(ko, en)); };
