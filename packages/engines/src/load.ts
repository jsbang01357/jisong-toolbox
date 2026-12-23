import type { AssetLoader } from '@jt/core';

/** 바이트를 새 ArrayBuffer로. WASM·Blob 등 순수 ArrayBuffer만 받는 곳에 넘길 때 쓴다. */
export const toBuffer = (b: Uint8Array): ArrayBuffer => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
export async function gunzip(b: Uint8Array): Promise<Uint8Array> {
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b; // 서버가 Content-Encoding으로 이미 풀어 준 경우
  return new Uint8Array(await new Response(new Blob([toBuffer(b)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
const modules = new Map<string, Promise<WebAssembly.Module>>();
/** 같은 worker 안에서는 WASM을 한 번만 컴파일한다. */
export function wasm(assets: AssetLoader, name: string): Promise<WebAssembly.Module> {
  let m = modules.get(name);
  if (!m) { m = assets.load(name).then((b) => WebAssembly.compile(toBuffer(b))); modules.set(name, m); m.catch(() => modules.delete(name)); }
  return m;
}
export function once<T>(make: (assets: AssetLoader) => Promise<T>): (assets: AssetLoader) => Promise<T> {
  let p: Promise<T> | undefined;
  return (a) => { p ??= make(a).catch((e) => { p = undefined; throw e; }); return p; };
}
export function toBase64(b: Uint8Array): string {
  let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(s: string): Uint8Array {
  const bin = atob(s); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out;
}
