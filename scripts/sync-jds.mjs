// 지송 디자인 시스템(JDS)의 빌드 결과를 복사한다. 원본 저장소는 읽기만 한다. 사용법: npm run sync:jds [-- 경로]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'); const src = path.resolve(process.argv[2] ?? path.join(root, '../../web/jisong-design')); const out = path.join(root, 'packages/ui/src/jds');
const { version } = JSON.parse(await readFile(path.join(src, 'package.json'), 'utf8')); const mark = `jisong-design v${version}에서 복사함. 직접 고치지 말고 npm run sync:jds를 쓴다.`;
await mkdir(out, { recursive: true });
for (const [from, to] of [['dist/jds.css', 'jds.css'], ['dist/themes/app.css', 'app.css']]) await writeFile(path.join(out, to), `/* ${mark} */\n${await readFile(path.join(src, from), 'utf8')}`);
await writeFile(path.join(out, 'react.tsx'), `// ${mark}\n${(await readFile(path.join(src, 'react/index.tsx'), 'utf8')).replace('../icons/icons.json', './icons.json')}`);
await writeFile(path.join(out, 'icons.json'), await readFile(path.join(src, 'icons/icons.json')));
console.log(`JDS ${version}`);
