// 끝나지 않을 수 있는 도구를 따로 돌리는 작업자. main.ts가 제한 시간을 넘기면 통째로 끝낸다.
import { parentPort, workerData } from 'node:worker_threads';
import { execTask, type EngineSettings, type Task } from '@jt/core';
import { nodeAssets, nodeHost, nodeIo } from '@jt/engines/node.ts';
import { getTool } from '@jt/tools';
const d = workerData as { task: Task; engines: string; pandoc: EngineSettings['pandoc'] };
parentPort!.postMessage('start');
execTask(getTool, d.task, { platform: 'cli', assets: nodeAssets(d.engines), host: nodeHost(), io: nodeIo(), settings: { pandoc: d.pandoc, ocr: 'tesseract' } }, () => parentPort!.postMessage('tick'), new AbortController().signal)
  .then((value) => parentPort!.postMessage({ value }), (e) => parentPort!.postMessage({ code: e.code ?? 'internal', message: e.l10n ?? { ko: String(e.message), en: String(e.message) } }));
