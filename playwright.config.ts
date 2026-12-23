import { defineConfig } from '@playwright/test';
// 배포와 똑같은 헤더(CSP)로 확인하려고 wrangler로 빌드 결과를 띄운다. 설치된 Chrome을 쓰므로 브라우저를 따로 받지 않는다.
// JT_URL을 주면 배포된 주소를 시험한다.
const live = process.env.JT_URL;
export default defineConfig({
  testDir: 'tests/e2e', timeout: 60_000, fullyParallel: true, workers: 4, reporter: 'line', outputDir: 'tests/.out',
  use: { baseURL: live ?? 'http://127.0.0.1:8788', channel: 'chrome', viewport: { width: 1360, height: 900 }, locale: 'ko-KR', acceptDownloads: true },
  webServer: live ? undefined : { command: 'npx wrangler dev -c apps/web/wrangler.jsonc --ip 127.0.0.1 --port 8788', url: 'http://127.0.0.1:8788', reuseExistingServer: true, timeout: 60_000, env: { WRANGLER_SEND_METRICS: 'false' } },
});
