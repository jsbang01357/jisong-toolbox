// 끝나지 않을 수 있는 도구를 따로 돌리는 작업자. main.ts가 제한 시간을 넘기면 통째로 끝낸다.
import { parentPort, workerData } from 'node:worker_threads';
import { execTask, type AssetLoader, type Task } from '@jt/core';
import { getTool } from '@jt/tools';
const none: AssetLoader = { load: () => Promise.reject(new Error('unavailable')), baseUrl: () => '' };
parentPort!.postMessage('start');
execTask(getTool, workerData as Task, { platform: 'cli', assets: none, settings: { pandoc: 'builtin', ocr: 'tesseract' } }, () => {}, new AbortController().signal)
  .then((value) => parentPort!.postMessage({ value }), (e) => parentPort!.postMessage({ code: e.code ?? 'internal', message: e.l10n ?? { ko: String(e.message), en: String(e.message) } }));
