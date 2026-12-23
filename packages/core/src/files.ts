import { ToolError, L, type FileItem, type FileRef, type Kind } from './types.ts';

const EXT: Record<string, Kind> = {
  md: 'md', markdown: 'md', mdown: 'md', docx: 'docx', html: 'html', htm: 'html', xhtml: 'html', epub: 'epub', pdf: 'pdf',
  txt: 'txt', text: 'txt', log: 'txt', csv: 'csv', tsv: 'tsv', tab: 'tsv', json: 'json', yaml: 'yaml', yml: 'yaml', xlsx: 'xlsx', xlsm: 'xlsx',
  png: 'png', jpg: 'jpeg', jpeg: 'jpeg', webp: 'webp', avif: 'avif', gif: 'gif', svg: 'svg', bmp: 'bmp', heic: 'heic', heif: 'heic', tif: 'tiff', tiff: 'tiff', ico: 'ico',
  zip: 'zip', bib: 'bib', csl: 'csl',
  jsonl: 'jsonl', ndjson: 'jsonl', rtf: 'rtf', odt: 'odt', tex: 'tex', latex: 'tex', ltx: 'tex', adoc: 'adoc', asciidoc: 'adoc', rst: 'rst', org: 'org', textile: 'textile', xml: 'xml', nxml: 'xml', jats: 'xml', opml: 'opml', typ: 'typ', pptx: 'pptx', ipynb: 'ipynb',
};
export const MIME: Record<Kind, string> = {
  md: 'text/markdown', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', html: 'text/html', epub: 'application/epub+zip', pdf: 'application/pdf',
  txt: 'text/plain', csv: 'text/csv', tsv: 'text/tab-separated-values', json: 'application/json', yaml: 'application/yaml', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', svg: 'image/svg+xml', bmp: 'image/bmp', heic: 'image/heic', tiff: 'image/tiff', ico: 'image/x-icon',
  zip: 'application/zip', bib: 'text/plain', csl: 'application/xml',
  jsonl: 'application/x-ndjson', rtf: 'application/rtf', odt: 'application/vnd.oasis.opendocument.text', tex: 'text/plain', adoc: 'text/plain', rst: 'text/plain', org: 'text/plain', textile: 'text/plain', xml: 'application/xml', opml: 'application/xml', typ: 'text/plain', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ipynb: 'application/json', other: 'application/octet-stream',
};
export const EXTENSION: Record<Kind, string> = { ...Object.fromEntries((Object.keys(MIME) as Kind[]).map((k) => [k, k])) as Record<Kind, string>, jpeg: 'jpg', other: 'bin' };
export const TEXT_KINDS: Kind[] = ['md', 'html', 'txt', 'csv', 'tsv', 'json', 'yaml', 'svg', 'bib', 'csl', 'jsonl', 'rtf', 'tex', 'adoc', 'rst', 'org', 'textile', 'xml', 'opml', 'typ', 'ipynb'];
export const IMAGE_KINDS: Kind[] = ['png', 'jpeg', 'webp', 'avif', 'gif', 'svg', 'bmp', 'heic', 'tiff'];
/** 확장자만 바꾸면 되는 텍스트 계열. */
export const PLAIN_KINDS: Kind[] = ['txt', 'md', 'csv', 'tsv', 'json', 'yaml', 'html'];

export const baseName = (p: string) => p.replace(/\\/g, '/').split('/').pop() ?? p;
export const dirName = (p: string) => { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i + 1); };
export const stem = (p: string) => p.replace(/\.[^./\\]+$/, '');
export const extOf = (p: string) => /\.([^./\\]+)$/.exec(p)?.[1].toLowerCase() ?? '';
export const kindOf = (name: string): Kind => EXT[extOf(name)] ?? 'other';
export const withKind = (name: string, kind: Kind) => `${stem(name)}.${EXTENSION[kind]}`;

const has = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
/** 앞부분의 서명으로 실제 형식을 본다. 텍스트 계열은 알 수 없으므로 undefined. */
export function sniff(b: Uint8Array): Kind | 'zip-family' | undefined {
  if (has(b, [0x89, 0x50, 0x4e, 0x47])) return 'png';
  if (has(b, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (ascii(b, 0, 4) === 'GIF8') return 'gif';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
  if (ascii(b, 4, 4) === 'ftyp') { const m = ascii(b, 8, 4); if (/^avi[fs]$/.test(m)) return 'avif'; if (/^(hei[cxms]|hev[cx]|mif1|msf1)$/.test(m)) return 'heic'; }
  if (has(b, [0x42, 0x4d]) && b.length > 26 && [12, 40, 52, 56, 64, 108, 124].includes(b[14])) return 'bmp';
  if (has(b, [0x49, 0x49, 0x2a, 0]) || has(b, [0x4d, 0x4d, 0, 0x2a])) return 'tiff';
  if (has(b, [0x50, 0x4b, 3, 4]) || has(b, [0x50, 0x4b, 5, 6])) return 'zip-family';
  if (ascii(b, 0, Math.min(1024, b.length)).includes('%PDF-')) return 'pdf';
  return undefined;
}

export const sizeOf = (f: FileItem) => f.ref?.size ?? f.bytes.length;
/** 큰 파일을 메모리에 올리지 않고 항목으로 만든다. head는 형식을 확인할 앞부분(1KB 이상)이다. */
export function makeRefFile(name: string, ref: FileRef, head: Uint8Array): FileItem { return { ...makeFile(name, head), bytes: new Uint8Array(), ref }; }
/** 확장자와 내용이 다르면 그림은 실제 형식으로 바로잡고, 나머지는 이유를 알리고 멈춘다. */
export function makeFile(name: string, bytes: Uint8Array): FileItem {
  const kind = kindOf(name); const real = sniff(bytes);
  const binary: Kind[] = ['pdf', 'docx', 'xlsx', 'epub', 'zip', 'odt', 'pptx', 'png', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'tiff', 'heic'];
  if (IMAGE_KINDS.includes(kind) && kind !== 'svg' && real && IMAGE_KINDS.includes(real as Kind)) return { name, bytes, kind: real as Kind };
  if (binary.includes(kind) && bytes.length) {
    const ok = real === kind || (real === 'zip-family' && ['docx', 'xlsx', 'epub', 'zip', 'odt', 'pptx'].includes(kind));
    if (!ok) throw new ToolError('bad-signature', L(`${baseName(name)}: 확장자는 ${extOf(name).toUpperCase()}인데 내용이 다르거나 손상된 파일입니다.`, `${baseName(name)}: the content does not match its .${extOf(name)} extension, or the file is damaged.`));
  }
  return { name, bytes, kind };
}

/** UTF-8 → UTF-16(BOM) → CP949 순으로 읽는다. 옛 한글 CSV·텍스트가 깨지지 않게 한다. */
export function decodeText(b: Uint8Array): { text: string; encoding: 'utf-8' | 'utf-16' | 'cp949' } {
  if (has(b, [0xff, 0xfe])) return { text: new TextDecoder('utf-16le').decode(b), encoding: 'utf-16' };
  if (has(b, [0xfe, 0xff])) return { text: new TextDecoder('utf-16be').decode(b), encoding: 'utf-16' };
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(b), encoding: 'utf-8' }; } catch { /* 다음 */ }
  try { return { text: new TextDecoder('euc-kr', { fatal: true }).decode(b), encoding: 'cp949' }; } catch {
    throw new ToolError('encoding', L('글자 인코딩을 알 수 없습니다. UTF-8이나 CP949(EUC-KR)로 저장한 파일을 넣어 주세요.', 'Unknown text encoding. Save the file as UTF-8 or CP949 (EUC-KR).'));
  }
}
export const encodeText = (s: string, bom = false) => new TextEncoder().encode(bom ? `\ufeff${s}` : s);
export const textFile = (name: string, text: string, kind: Kind = kindOf(name), bom = false): FileItem => ({ name, kind, bytes: encodeText(text, bom) });
export const bytesOf = (d: ArrayBuffer | Uint8Array): Uint8Array => (d instanceof Uint8Array ? d : new Uint8Array(d));

/** 파일 이름에 쓸 수 없는 글자를 없애고 상위 폴더로 나가지 못하게 한다. */
export function safeName(name: string): string {
  const parts = name.replace(/\\/g, '/').split('/').map((p) => p.normalize('NFC').replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').replace(/[. ]+$/g, '').trim()).filter((p) => p && p !== '.' && p !== '..');
  return parts.join('/') || 'untitled';
}
/** 같은 이름이 겹치면 'a (2).md'처럼 번호를 붙인다. */
export function uniqueNames<T extends { name: string }>(files: T[]): T[] {
  const seen = new Set<string>();
  return files.map((f) => {
    let name = f.name; const ext = /\.[^./]+$/.exec(name)?.[0] ?? ''; const base = ext ? name.slice(0, -ext.length) : name;
    for (let i = 2; seen.has(name.toLowerCase()); i++) name = `${base} (${i})${ext}`;
    seen.add(name.toLowerCase());
    return name === f.name ? f : { ...f, name };
  });
}
export const formatBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(2)} GB`);

/** 소스 폴더에서 처음부터 읽지 않는 폴더. 내려받거나 만들어 낸 것들이다. */
export const SKIP_DIRS = new Set(['.git', '.hg', '.svn', 'node_modules', 'bower_components', 'dist', 'build', 'out', 'target', '.next', '.nuxt', '.svelte-kit', '.turbo', '.cache', '.parcel-cache', '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.tox', '.venv', 'venv', 'env', '.gradle', '.idea', '.vscode', 'coverage', '.nyc_output', 'DerivedData', 'Pods', '.terraform', '.wrangler', 'vendor', '.obsidian', '.trash']);
export const RULE_FILES = ['.gitignore', '.toolboxignore'];
/** 폴더를 훑을 때 이 이름을 읽을지. source면 규칙 파일만 예외로 읽고 만들어 낸 폴더는 건너뛴다. */
export const wanted = (name: string, dir: boolean, source: boolean) => (source ? (dir ? !SKIP_DIRS.has(name) && (!name.startsWith('.') || name === '.github') : !name.startsWith('.') || RULE_FILES.includes(name)) : !name.startsWith('.'));
