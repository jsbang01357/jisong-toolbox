import { createSHA256 } from 'hash-wasm';
let h: Awaited<ReturnType<typeof createSHA256>> | undefined;
export async function sha(b: Uint8Array): Promise<string> { h ??= await createSHA256(); h.init(); h.update(b); return h.digest('hex'); }
