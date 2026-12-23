// 브라우저에서 재는 성능. 다른 일이 없을 때만 믿을 수 있어 평소에는 돌지 않는다. 쓰는 법: npm run bench:web
import { expect, test } from '@playwright/test';
import { closeSync, mkdtempSync, openSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
test.skip(!process.env.JT_PERF); test.setTimeout(170_000);
const fx = (n: string) => path.join(import.meta.dirname, '../fixtures', n);
test('브라우저 성능', async ({ page }) => {
  const res: Record<string, unknown> = {}; const cdp = await page.context().newCDPSession(page); await cdp.send('Network.enable'); let bytes = 0; cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
  await page.goto('/'); await expect(page.getByPlaceholder('찾기 ⌘K', { exact: true })).toBeVisible(); await page.waitForLoadState('networkidle'); res['첫 화면'] = { ...(await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming; return { domReadyMs: Math.round(n.domContentLoadedEventEnd), paintMs: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0) }; })), kB: Math.round(bytes / 1024) };
  const time = async (name: string, id: string, file: string, done = '[data-save]') => { bytes = 0; await page.goto('/#/'); await page.goto(`/#/t/${id}`); await page.locator('[data-file]').setInputFiles(file); await expect(page.locator('#main')).toContainText(path.basename(file)); const t = Date.now(); await page.keyboard.press('ControlOrMeta+Enter'); await expect(page.locator(done).first()).toBeVisible({ timeout: 160_000 }); res[name] = { ms: Date.now() - t, downloadMB: +(bytes / 1048576).toFixed(1) }; console.log(name, JSON.stringify(res[name])); };
  await time('Markdown → Word 첫 실행(엔진 받기 포함)', 'md-to-docx', fx('golden/rich.md')); await time('Markdown → Word 다시', 'md-to-docx', fx('golden/long.md')); await time('Markdown → PDF 첫 실행(엔진 받기 포함)', 'md-to-pdf', fx('golden/rich.md')); await time('PDF → 이미지', 'pdf-to-image', fx('manuscript.pdf'));
  const dir = mkdtempSync(path.join(tmpdir(), 'jt-perf-')); try {
    for (const mb of [100, 500]) { const p = path.join(dir, `big-${mb}.csv`); const f = openSync(p, 'w'); let n = 0; for (let i = 0; n < mb * 1048576; i++) n += writeSync(f, `${i ? '' : '번호,이름,도시,값\n'}${Array.from({ length: 20000 }, (_, k) => `${i * 20000 + k},사람${k % 5000},서울특별시,${(k * 7) % 1000}.5`).join('\n')}\n`); closeSync(f); await time(`CSV → JSON ${mb}MB`, 'csv-json', p); await time(`SHA-256 ${mb}MB`, 'hash', p, '.jt-out'); if (mb === 500) { await page.goto('/#/'); await page.goto('/#/t/csv-json'); await page.locator('[data-file]').setInputFiles(p); await expect(page.locator('#main')).toContainText('big-500'); await page.keyboard.press('ControlOrMeta+Enter'); await page.waitForTimeout(2000); const t = Date.now(); await page.getByRole('button', { name: '취소', exact: true }).click(); await expect(page.getByRole('button', { name: '취소', exact: true })).toBeHidden(); res['취소 (500MB CSV를 바꾸는 중)'] = { ms: Date.now() - t }; } rmSync(p); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  if (process.env.JT_PERF !== '1') writeFileSync(path.resolve(process.env.JT_PERF!), `${JSON.stringify(res, null, 2)}\n`); console.log(JSON.stringify(res, null, 1));
});
