import exifr from 'exifr';
import { describe, expect, it } from 'vitest';
import { execTask, type FileItem, type ToolContext } from '@jt/core';
import { decodeImage, peekSize, readMeta } from '@jt/engines';
import { assets, fixture, koNotes, ok, run, txt } from '../env.ts';
const ctx = { assets, platform: 'cli', settings: { pandoc: 'builtin', ocr: 'tesseract' }, signal: new AbortController().signal, progress() {}, note() {} } as unknown as ToolContext;
const size = (f: FileItem) => { const s = peekSize(f.bytes, f.kind)!; return [s.width, s.height]; }; const px = async (f: FileItem) => (await decodeImage(ctx, f)).px;
const gps = fixture('photo-gps.jpg'), photo = fixture('photo.png'), logo = fixture('logo-alpha.png');

describe('이미지', () => {
  it.each(['png', 'jpeg', 'webp', 'avif'])('%s로 바꾸고 다시 읽는다', async (format) => {
    const r = await ok('image-convert', [photo, logo, fixture('icon.svg')], { format }); expect(r.files).toHaveLength(3); const a = await px(photo), b = await px(r.files[0]); expect([b.width, b.height]).toEqual([a.width, a.height]);
    let d = 0; for (let i = 0; i < a.data.length; i++) d += Math.abs(a.data[i] - b.data[i]); expect(d / a.data.length).toBeLessThan(6);
    const l = await px(r.files[1]); if (format === 'jpeg') { expect([...l.data.subarray(0, 4)].every((v) => v > 245)).toBe(true); } else expect(l.data[3]).toBe(0);
  });
  it('회전 정보를 화소에 반영하고 EXIF를 지운다', async () => { const [w, h] = size(gps); const r = await ok('image-convert', [gps], { format: 'jpeg' }); expect(size(r.files[0])).toEqual([h, w]); expect(await exifr.parse(r.files[0].bytes.slice().buffer).catch(() => undefined)).toBeUndefined(); });
  it('압축', async () => { const r = await ok('image-compress', [photo, logo]); r.files.forEach((f, i) => expect(f.bytes.length).toBeLessThanOrEqual([photo, logo][i].bytes.length)); expect([...(await px(r.files[1])).data]).toEqual([...(await px(logo)).data]); });
  it('크기 조절', async () => { const [w, h] = size(photo); expect(size((await ok('image-resize', [photo], { width: 100, height: 100 })).files[0])).toEqual([Math.round(w * Math.min(100 / w, 100 / h)), Math.round(h * Math.min(100 / w, 100 / h))]); expect(size((await ok('image-resize', [photo], { by: 'exact', width: 40, height: 30 })).files[0])).toEqual([40, 30]); expect(size((await ok('image-resize', [photo], { by: 'fit', width: 9000, height: 9000 })).files[0])).toEqual([w, h]); });
  it('EXIF를 보고 화소 손실 없이 지운다', async () => {
    const v = await ok('image-exif', [gps], { action: 'view' }); expect(v.files).toEqual([]); expect(JSON.stringify(v.views)).toMatch(/TestPhone/); expect(koNotes(v)).toContain('위치');
    const r = await ok('image-exif', [gps]); const x = await exifr.parse(r.files[0].bytes.slice().buffer, { gps: true }).catch(() => ({})); expect(JSON.stringify(x ?? {})).not.toMatch(/TestPhone|latitude/); expect(readMeta(r.files[0].bytes, 'jpeg').orientation).toBe(6); expect([...(await px(r.files[0])).data.subarray(0, 4000)]).toEqual([...(await px(gps)).data.subarray(0, 4000)]);
  });
  it('SVG를 그린다', async () => { const r = await ok('svg-to-png', [fixture('icon.svg')], { by: 'width', width: 200 }); expect(size(r.files[0])[0]).toBe(200); const e = await ok('svg-to-png', [{ name: 'e.svg', kind: 'svg', bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="10" height="10"><image xlink:href="file:///etc/passwd" width="10" height="10"/></svg>') }]); expect((await px(e.files[0])).data.every((v) => v === 0)).toBe(true); });
  it('크롭', async () => { const [w, h] = size(photo); expect(size((await ok('image-crop', [photo], { x: 25, y: 25, w: 50, h: 50 })).files[0])).toEqual([Math.round(w / 2), Math.round(h / 2)]); const s = size((await ok('image-crop', [photo], { ratio: '1:1' })).files[0]); expect(s[0]).toBe(s[1]); });
  it('파비콘 묶음', async () => { const r = await ok('favicon', [logo]); const n = r.files.map((f) => f.name.split('/').at(-1)); for (const k of ['favicon.ico', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'site.webmanifest']) expect(n).toContain(k); const ico = r.files.find((f) => f.kind === 'ico')!.bytes; expect([ico[2], ico[4]]).toEqual([1, 3]); expect(() => JSON.parse(txt(r.files.find((f) => f.name.endsWith('webmanifest'))!))).not.toThrow(); });
  it('깨진 그림과 지나치게 큰 그림을 막는다', async () => { expect((await run('image-convert', [{ ...photo, bytes: photo.bytes.slice(0, 500) }])).errors).toHaveLength(1); const huge = photo.bytes.slice(); new DataView(huge.buffer).setUint32(16, 60000); new DataView(huge.buffer).setUint32(20, 60000); expect((await run('image-convert', [{ ...photo, bytes: huge }])).errors[0].message.ko).toMatch(/너무 큽|큰/); });
});
void execTask;
