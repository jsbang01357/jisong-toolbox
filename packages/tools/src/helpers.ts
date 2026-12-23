import { baseName, dirName, L, stem, textFile, withKind, type FileItem, type Kind, type L10n, type OptionDef, type Options, type Support } from '@jt/core';

export const ALL: Record<'web' | 'desktop' | 'cli', Support> = { web: 'full', desktop: 'full', cli: 'full' };
export const s = (o: Options, k: string) => String(o[k] ?? ''), n = (o: Options, k: string) => Number(o[k]), b = (o: Options, k: string) => o[k] === true;
export const sel = (key: string, label: L10n, def: string, choices: [string, L10n | string][], x: Partial<OptionDef> = {}): OptionDef => ({ key, label, type: 'select', default: def, choices: choices.map(([value, l]) => ({ value, label: l })), ...x }) as OptionDef;
export const bool = (key: string, label: L10n, def: boolean, x: Partial<OptionDef> = {}): OptionDef => ({ key, label, type: 'bool', default: def, ...x }) as OptionDef;
export const num = (key: string, label: L10n, def: number, min: number, max: number, x: Partial<OptionDef> & { unit?: string; step?: number } = {}): OptionDef => ({ key, label, type: 'number', default: def, min, max, ...x }) as OptionDef;
export const text = (key: string, label: L10n, x: Partial<OptionDef> & { placeholder?: string; multiline?: boolean; default?: string; secret?: boolean } = {}): OptionDef => ({ key, label, type: 'text', default: '', ...x }) as OptionDef;
export const file = (key: string, label: L10n, accept: Kind[], x: Partial<OptionDef> = {}): OptionDef => ({ key, label, type: 'file', accept, ...x }) as OptionDef;
export const adv = { advanced: true } as const;
export const same = (k?: Kind): Kind[] => (k ? [k] : ['txt']);
export const suffix = (f: FileItem, add: string, kind: Kind = f.kind) => withKind(`${dirName(f.name)}${stem(baseName(f.name))}${add}.x`, kind);
export const outText = (f: FileItem, t: string, kind: Kind = f.kind, add = '', bom = false) => textFile(suffix(f, add, kind), t, kind, bom);
export const count = (v: number) => v.toLocaleString('en-US');
export const TEXTY: Kind[] = ['txt', 'md', 'csv', 'tsv', 'json', 'yaml', 'html'];
export { L };
